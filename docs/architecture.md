# 技术架构（docs/architecture.md）

## 1. 总体分层：模拟与渲染彻底分离

```
┌────────────────────────── Browser / UI ──────────────────────────┐
│  src/ui/        DOM 菜单（关卡/无尽模式切换、选关、主题预览、    │
│                 图鉴教程弹窗）、HUD、暂停、胜负面板、标签池、      │
│                 大数格式化(format.ts)、进度与无尽纪录/种子         │
│                 进度存档(progress.ts)与图鉴数据(guideData.ts)      │
│  src/render/    Three.js 场景、相机、多 InstancedMesh 矩阵/颜色、  │
│                 无限桥面与水墨背景跟随、粒子特效池、预警/车道池、  │
│                 门牌 CanvasTexture                               │
│  src/audio/     Web Audio API 程序化音效合成与限频混音             │
└───────────────▲───────────────────────────────▲──────────────────┘
                │ 只读 world 状态 + drainEvents() 取 SimEvent[]
┌───────────────┴───────────────────────────────┴──────────────────┐
│  src/sim/       纯 TypeScript、确定性模拟层（严禁 import 'three'） │
│    world.ts     World、SoA 平行数组池、WorldOptions、tick(dt)、    │
│                 ensureSegmentPlan 无尽惰性段计划                  │
│    levelGen.ts  六主题关卡计划、四类段共享构建器、无尽段生成器、   │
│                 levelSeed/hashCombine 与门/Boss/兵种公式          │
│    ai.ts        五档危险规避机器人、dangerCostAtX、无头仿真封装    │
│    rng.ts       可注入种子 PRNG；geometry.ts 线段/圆/AABB 相交     │
│    systems/     movement, gates, combat, enemyShots, boss,        │
│                 hazards, segments, squad, talents, blueDamage     │
│  src/config/    balance.ts（战斗数值）、levels.ts（LEVEL_CURVE 与  │
│                 LEVEL_THEMES）                                    │
└──────────────────────────────────────────────────────────────────┘
```

- `src/sim/` 不依赖 `three`、`window`、`document`、`localStorage`，也不裸调 `Math.random()`。本地存档与随机局种子生成放在 `src/ui/progress.ts`（storage 接口注入，`generateRunSeed` 允许注入随机源）与 `src/game.ts`（try/catch 读写 `window.localStorage`），由 `Game` 把种子注入 `new World({ seed })`。
- 依赖方向无环：`world.ts` import `levelGen.ts`（`generateLevelConfig` / `generateEndlessSegment`）；`levelGen.ts` 只 import `config`、`rng`、`systems/squad`（纯函数 `redHpMul`）与 `types`，**不反向 import `World`**。
- 浏览器主循环固定逻辑步长 `FIXED_DT = 1/60s`（accumulator 上限 0.1s 防补帧螺旋），无头仿真默认 `dt = 1/30s`（连续线段扫掠碰撞不隧穿、Boss 脉冲/波次用相位计数不漏）。

## 2. SoA 平行数组与对象池

场上每个可见单位模型 = 一个活跃槽位（下标 `[0, count)`）：

- **蓝兵**：`bx/bz/bcool/bhp/bmelee`（Float32Array）+ `btier`（Uint16Array）。`blueCount` 是模型槽位数（≤ `limits.blueSlotCap`），逻辑当量 `squad.blueEquivalent(world) = Σ K^(btier-1)`。蓝兵全局状态：`weaponLevel`、`weaponKind`。
- **红兵**：`rx/rz/rcool/rhp/rmaxhp/rhomeX/rhomeZ/ractivation`（Float32Array）+ `rtier`（Uint16Array）+ `rkind`（Uint8Array，`RED_KIND` 枚举码）+ `rslow`（Float32Array，寒冰减速剩余秒数）+ `ruid/rengaged/rguard`（Int32/Uint8Array）。`redCount` ≤ `limits.redSlotCap`。
- **蓝方箭矢**：`ax/az/vx/vz/age/admg`（Float32Array）+ `akind`（Uint8Array 弹种码）+ `atier`（Uint16Array 发射兵阶）+ `apierce`（Uint8Array 剩余穿透次数）。容量 `arrow.maxActive`。
- **敌方红矛投射物**：`ex/ez/evx/evz/eage/edmg`（Float32Array）+ `enemyShotCount`，容量 `limits.maxEnemyShots`。
- **Boss 对象池**：`bosses: BossState[]`（字段 `kind: BossKind`、`phaseCount`、`hasActed`、位置/HP/`state`/`timer`/`lockX`/`lockZ`/`slamDamage`/`elapsed`/`reinforceTimer`/`reinforceBudget`/`wave`），同屏 ≤2 只由段计划保证。
- **地面危害**：`hazards: HazardState[]`（`kind: 'burn' | 'freeze' | 'meteor'`、`x/z/radius/remaining/tickTimer/damage/id`，可选 `halfW/halfD` 矩形尺寸与 `warmup` 预热秒数）+ `nextHazardId`；上限 `limits.maxHazards`（满上限时非 burn 新增拒绝以保护灼烧火带），面积覆盖率上限由 `addHazard` 保护（矩形面积取 `4*halfW*halfD`）。
- **TypedArray 预分配与原地压紧**：蓝/红/箭池容量取对应上限 + `POOL_MARGIN`；`compactBlues/dead`、`compactReds`（同步压紧 `rkind`、`rslow` 等全部红兵数组）、`compactArrows`（同步 `akind/atier/apierce`）、`compactEnemyShots` 原地顺序压紧一一对应。

### 守恒合成模块（`systems/squad.ts`）
蓝兵按 `tier` 分桶（`BlueUnitRecord`），红兵按**复合桶键 `${rkind}:${tier}`** 分桶（`RedUnitRecord` 带 `count` 权重、`rkind`、`rslow`）。在桶上执行 `K 合 1`（继承 `count` 加权平均 `hpRatio`），超 `cap` 时自下而上纯 base-`K` 进位压缩，最后一次性写回 `World` 平行数组。`spawnRedGroupBudget` 第 9 参 `rkind` 指定本组兵种，先按 `floor(budget / hpMul)` 折 tier 预算。

## 2.1 单 tick 固定执行顺序（`World.tick`）

`phase !== 'playing'` 直接返回：

0. 天赋冻结守卫：`pendingTalentChoices.length > 0` 时 `World.tick` 直接早退（世界时间、所有模拟系统全部冻结），由 UI 调用 `world.chooseTalent` 消费后恢复。
1. `updateMovement`：消费 `input.dx`（限速 `moveSpeed*dt` 与冰面 `moveMul`、夹 `[minX,maxX]`），`anchorZ` 自动前推并受 `anchorHoldZ` 钳制；蓝兵按阵型偏移跟随，**被石柱正挡时经 `steerTargetAroundPillars` 侧向滑出柱宽再追槽位**，并对石柱做个体碰撞推出。
2. `updateGates`：检测门触发（武器门用 `weaponHalfWidth`），结算 `add`/`mul` 与武器门（`weaponLevel` 增加，`projectileKind !== undefined` 时切 `weaponKind`），同 `groupId` 其余门立即 `alive=false`，发 `gate` 事件。
3. `updateCombat`：
   - `updateRedMovement`：更新 `rslow` 衰减，按 `rkind` 分支（投矛兵保持距离开火投红矛不进近战、冲锋/盾兵按兵种速度追人/驻守 leash），写 `rng` 战斗流消耗确定。
   - `updateBlueShooting`：写 `admg/akind/atier/apierce` 与弹种伤害乘区，直线 `(0, arrowSpeed)` 发射平行箭。
   - `updateArrows`：线段扫掠最早命中（红兵盾减伤/火溅射排主目标/冰写 `rslow`），穿透名额扣减并推出目标背面继续飞；每 tick `arrowHit` 事件最多发 12 条防刷屏；`cleanupDeadBosses` 移除 HP≤0 Boss、`bossesKilled++`、发 `bossDie`；压紧死红/死箭。
   - `updateMelee`：非投矛红兵与蓝兵按 HP 冷却单体互殴。
4. `updateEnemyShots`：红矛线段同时检测石柱 AABB 与蓝兵圆（石柱优先挡下销毁），命中扣 `edmg` 并记录 `hazardLostPower/Count`，压紧红矛池。
5. `updateBosses`（仅 `blueCount > 0 && phase === 'playing'`）：`elapsed` 与增援计时；`approach` 逼近并检查**高压互斥令牌**（本帧无其它 Boss 在 `windup/active` 才转 `windup` 并立即置 `highPressureBusy`，burn 在此刻生成带 `warmup` 的矩形火带）→ 五类 Boss `windup`/`active`（冲撞相位脉冲、落石按整数 `waveCount` 补波）/`recover` 横向追身；完成 `windup` 时置 `hasActed = true`。
6. `updateHazards`：火带 `warmup` 倒计时归零后按 `tickTimer` 结算固定伤害 `h.damage`、冰面到期清理、落石 `remaining ≤ 0` 收集为当帧爆炸列表——`applyUnionAreaDamage` 对并集内蓝兵只扣一次最大伤害并按归属发 `meteorBurst` 事件。
6.5 `updateTalents`（护盾回盾与延迟计时、生命回复、破盾冷却、狂热计时与击杀差值叠层）；破盾震波在 `blueDamage.damageBlue` 扣穿护盾瞬间同步结算。随后 7. `updateSegments`（仅 `phase === 'playing'`）：通过 `world.ensureSegmentPlan(world.currentSegment)` 取段计划，执行 `approach`（Boss 段触发全入列 / 非 Boss 段过 `endZ` 清场进间歇）、`boss`（全灭清场，仅关卡末段判 `victory`，其余进间歇并 `offerTalents` 发放三选一，无尽永不 victory）、`intermission`（只倒数计时切下一段并 `loadSegmentContent`）状态机；非间歇时回收镜头后 `despawnBehind` 之外旧门柱。
8. `flushTickDamage`：伤害环形缓冲与 `peakEquivalent` 更新。
9. 若 `blueCount <= 0 && phase === 'playing'`：置 `defeat` 并发一次 `gameOver(false)`（已 victory 不会被覆盖）。

事件生命周期：`tick` 累积进 `world.events`；调用方每 tick（或每 substep 汇总）`drainEvents()` 取走交 `sound` 与渲染粒子池。

## 3. 关卡/无尽生成、`ensureSegmentPlan` 与 `Game` 契约

- `SegmentDef` 统一形状：`{ kind, index, zStart, endZ, bossTriggerZ, playerHoldZ, gates, pillars, mobs, bosses, slamDamage, expectedDps? }`（Boss 段生成时写入参考 DPS，`spawnSegmentBosses` 用 `adaptBossHp` 按实时理论 DPS 软校准 HP）。`MobGroupDef` 带可选 `rkind`，`GateDef` 带可选 `projectileKind`（武器门显式写入）。
- `World.ensureSegmentPlan(index: number): SegmentDef | undefined`：
  - `index < 1` 或非有限数返回 `undefined`。
  - `runMode === 'endless'`：当 `this.level.segments.length < index` 时循环调用 `generateEndlessSegment(nextIndex, this.levelSeedValue, this.curve, this.config)` 逐个 `push` 补齐中间所有段（避免跳号空洞，已存在直接复用不重复 push），返回 `segments[index - 1]`。
  - `runMode === 'levels'`：直接返回 `this.level.segments[index - 1]`。
- 两种构造：
  - `new World({ level, seed, config, curve, levelConfig, runMode })`：正式游戏与仿真主路径。未传 `levelConfig` 时，`runMode === 'levels'` 用 `generateLevelConfig`（初始当量 `initialBluePower`、初始武器 `initialWeaponLevel`）；`runMode === 'endless'` 构造无尽元信息（`name: '无尽模式'`、初始当量 `curve.endlessInitialBlue` 经 `spawnBlueCanonicalPower`）并预生成第 1、2 段无尽段。
  - `new World(levelConfig, seed, config)`（位置参数）：测试注入自定义 `SegmentDef[]` 用，`runMode` 默认为 `'levels'`。
- `Game`（`src/game.ts`）公开契约（`window.__game` 仅 DEV 暴露）：
  - 字段：`runMode`（菜单当前模式，初值 `'levels'`）、`endlessBest: EndlessBest`、`endlessNewRecord`。
  - `startLevel(level, seed?, runMode: RunMode = 'levels')`：设 `this.runMode = runMode`，关卡模式 `currentLevel = max(1, floor(level))`、无尽 `currentLevel = 1`；种子 `seed ?? (runMode === 'endless' ? generateRunSeed() : levelSeed(currentLevel))`；重建 `World` 并 reset 渲染/标签/输入/计时，置 `mode = 'playing'`。
  - `startEndlessRun(seed?)` = `startLevel(1, seed ?? generateRunSeed(), 'endless')`。
  - `restart()`：`world.runMode === 'endless'` 或当前 `runMode === 'endless'` 时调 `startEndlessRun()`（换新随机种子），否则 `startLevel(currentLevel, levelSeed(currentLevel), 'levels')`（固定种子复盘）。
  - `nextLevel()`：仅 `runMode === 'levels' && world.runMode === 'levels'` 时切 `currentLevel + 1`。
  - 图鉴状态：字段 `guideOpen`（配套 `openGuide()`/`closeGuide()`/`isGuideOpen()`，回调 `onOpenGuide`/`onCloseGuide`）。`openGuide` 在 `playing` 时先 `pause()` 再置 `guideOpen = true` 并 `hud.setGuideOpen(true)`；`closeGuide` 只关图鉴清输入，不自动恢复暂停态。`onKeyDown` 顶部检查 `guideOpen`：打开时只响应 `Esc` 关闭并吞掉其它快捷键（含 `R`/`P`）。`startLevel` 开始新局会强制重置 `guideOpen = false` 并关闭弹窗。
  - `selectRunMode(mode)`（菜单回调 `onSelectRunMode`）：更新菜单 `runMode`，菜单态下 `resetPreviewWorld()`（无尽预览用固定演示种子构建无尽预览世界，不消耗最佳纪录）。
  - 纪录持久化：主循环 `mode` 从 `playing` 跳到 `over` 时：关卡胜利更新 `ngl:maxClearedLevel`；无尽失败更新 `endlessBest = nextEndlessBest(...)` 并写 `ngl:endlessBestSegment` / `ngl:endlessBestBossKills`（只在该跳变写一次），`endlessNewRecord` 传给 `Hud.update` 第 6 参 `HudExtra`（`{ runMode, themeName, endlessBest, endlessNewRecord? }`）。
  - `progress.ts` 纯函数：`loadEndlessBest` / `saveEndlessBest` / `nextEndlessBest` / `generateRunSeed(randomValues?)` / `loadMaxCleared` / `saveMaxCleared` / `nextMaxCleared`（全部 try/catch 降级）。

## 4. 渲染与表现层要点

- **兵阶与兵种外观**：`blueMesh` 1 个 InstancedMesh；红兵改为 **`redMeshes` 4 个 InstancedMesh**（按 `RED_KIND` 0..3 对应近战/盾/冲锋/投矛独立几何 `createRedSoldierGeometry(kind)`），每帧按 `rkind` 分发矩阵（`tierVisualScale` 缩放）和颜色（兵阶调色板；`rslow > 0` 覆盖冰蓝 `0x7fe8ff`）。
- **子弹视觉**：`arrowMesh` 逐实例颜色 `projectileColor(kind, tier)` 与随兵阶/弹种缩放；`enemyShotMesh` 画在飞红矛池。
- **五类 Boss rig 与预警池**：`createBossRig(kind)` 按 `boss.kind` 缓存不同几何/配色 rig（移除时 `disposeTree` 释放）；预警红圈池扩到 8 个；冲撞车道 `chargeLanes` 4 个平面 mesh（`windup` 半透明红、`active` 亮红，闲置 `visible = false`）；地面危害 `InstancedMesh`：burn 拆为实心燃烧矩形 `burnHazardMesh` 与脉动琥珀预警矩形 `burnWarnMesh`（`warmup > 0`），freeze 冰蓝圆盘，meteor 外圈固定半径圆盘 `meteorHazardMesh` 加内圈扩散倒计时圆盘 `meteorInnerMesh`（透明不 depthWrite），每帧遍历 `world.hazards` 写矩阵与 count；虚弱 Boss（`recover && hasActed`）材质 `emissive` 给金色发光。
- **门牌**：文字统一调 `gateLabel(g)`；武器门按 `projectileKind` 选颜色与标签（`弓/烈焰/寒冰/穿透`），CanvasTexture 缓存复用；宽牌按 `weaponHalfWidth / halfWidth` 缩放。
- **天赋与触发特效池**：`chainLines` 24 条复用 `THREE.Line` 折线（BufferAttribute 原位写点不重建几何）、`floatSprites` 20 个暴击黄字 Sprite 池（`floatTexCache` 缓存 CanvasTexture 并在 `dispose` 释放）、`shieldBubble` 半透明蓝色圆柱护盾罩跟随方阵并按剩余盾比例调透明度；HUD 侧 `.ng-talent-overlay`（z-index 60）三选一弹窗由 `hud.syncTalentPicker` 按签名去重更新。：渲染消费 `frameEvents` 中的 `arrowHit`（按 `kind` 弹种颜色溅点，每 tick 模拟已限流）与 `meteorBurst`（落石爆炸环），只表现不影响逻辑命中。
- **标签与资源释放**：Boss/石柱标签 Map 按存活增删，双 Boss 标签高度错开；高阶红兵标签固定池；`syncBosses`/`resetVisuals` 清理 boss rig 并把所有新池（`enemyShotMesh`、hazard 盘、`chargeLanes`、预警圈）复位，共享几何与缓存纹理统一在 `dispose()` 释放。
- 坐标约定不变：相机朝 `+Z` 看，屏幕左 = 世界 `+X`、屏幕右 = 世界 `-X`。

## 5. 目录结构约定

```
number-gate-legion/
├── .github/                 # ci.yml（check + deploy Pages）与 PR 模板
├── public/                  # 公共资源（新增第三方素材须先登记 CREDITS.md）
├── scripts/
│   └── sim-balance.ts       # 六主题关卡胜率 + Boss 分布 + 无尽生存双矩阵仿真
├── src/
│   ├── config/              # balance.ts（战斗参数）、levels.ts（LEVEL_CURVE、LEVEL_THEMES）
│   ├── sim/                 # 纯 TS 确定性模拟层
│   │   ├── world.ts         # SoA 池、WorldOptions、ensureSegmentPlan、tick
│   │   ├── levelGen.ts      # 六主题/四类段共享构建器、无尽段生成器、种子与预算公式
│   │   ├── ai.ts            # dangerCostAtX、五档危险规避机器人、runHeadlessLevel
│   │   └── systems/         # movement, gates, combat, enemyShots, boss, hazards, segments, squad
│   ├── render/              # GameRenderer, geometryFactory, inkTexture
│   ├── ui/                  # hud.ts, guideData.ts（图鉴文案与配置插值）, labels.ts, format.ts, progress.ts, styles.css
│   ├── audio/sound.ts       # Web Audio 合成音效
│   ├── input.ts             # 一维横向输入与防 UI 捕获守卫
│   ├── game.ts              # 主循环、双模式 startLevel/startEndlessRun/restart/纪录
│   └── main.ts              # 入口（仅 DEV 挂载 window.__game）
├── tests/                   # Vitest 单测与固定种子仿真回归（24 个测试文件）
├── docs/                    # design.md, balance.md, architecture.md, screenshots/, superpowers/
├── CHANGELOG.md / AGENTS.md / README.md / CONTRIBUTING.md / CREDITS.md / LICENSE
```

## 6. 测试与 CI 策略

- `npm run lint`（Biome）+ `npm run check:credits` + `npm run test`（Vitest：守恒与兵种桶隔离、四弹种与在飞箭锁定、穿透/溅射规则、红矛挡柱、五 Boss FSM 与互斥令牌、四类段衔接与无尽不 victory、六主题与无尽生成不变量、蓝兵绕柱、`dangerCostAtX` 与双模式固定种子严格梯度断言）+ `npm run build`（`tsc --noEmit` + Vite）+ `npm run typecheck`。
- 所有 PR 必须 CI `check` 绿并 Squash 合并进 `main`；`main` push 自动部署 GitHub Pages（生产 `base = '/number-gate-legion/'`）。浏览器交付前必须在全新隔离上下文用真实鼠标/键盘做黑盒验收（不依赖生产环境的 `__game`）。
