# 技术架构（docs/architecture.md）

## 1. 总体分层：模拟与渲染彻底分离

```
┌────────────────────────── Browser / UI ──────────────────────────┐
│  src/ui/        DOM 菜单（选关）、HUD、暂停、胜负面板、血条标签池、 │
│                 大数格式化(format.ts)、本地进度存储(progress.ts)   │
│  src/render/    Three.js 场景、相机、InstancedMesh 矩阵/颜色同步、 │
│                 无限桥面与水墨背景跟随、特效池、门牌 CanvasTexture  │
│  src/audio/     Web Audio API 程序化音效合成与限频混音             │
└───────────────▲───────────────────────────────▲──────────────────┘
                │ 只读 world 状态 + drainEvents() 取 SimEvent[]
┌───────────────┴───────────────────────────────┴──────────────────┐
│  src/sim/       纯 TypeScript、确定性模拟层（严禁 import 'three'） │
│    world.ts     World、SoA 平行数组池、WorldOptions、tick(dt) 入口  │
│    levelGen.ts  多关卡×分段关卡计划生成器、levelSeed、曲线公式      │
│    ai.ts        五档确定性机器人策略与无头仿真封装（供 sim 与测试） │
│    rng.ts       可注入种子 PRNG；geometry.ts 线段/AABB 相交与推出   │
│    systems/     movement, gates, combat, boss, segments, squad     │
│  src/config/    balance.ts（战斗数值）、levels.ts（LEVEL_CURVE）    │
└──────────────────────────────────────────────────────────────────┘
```

- `src/sim/` 不依赖 `three`、`window`、`document`、`localStorage`，也不裸调 `Math.random()`；本地存档仅在 `src/ui/progress.ts`（注入 storage 接口）与 `src/game.ts`（try/catch 读取 `window.localStorage`）处理。
- 浏览器主循环固定逻辑步长 `FIXED_DT = 1/60s`（accumulator 上限 0.1s 防补帧螺旋），无头仿真默认 `dt = 1/30s`（连续线段碰撞保证不隧穿）。

## 2. SoA 平行数组与兵阶槽位池

为兼容 Three.js `InstancedMesh` 高吞吐写入并支持兵阶，场上每个可见模型 = 一个活跃槽位（下标 `[0, count)`）：

- **蓝兵**：`bx/bz/bcool`（Float32Array）+ `btier`（Uint16Array，兵阶 ≥1）+ `bhp`（Float32Array，当前生命）+ `bmelee`（近战冷却）。`blueCount` 是**场上模型槽位数**（≤ `limits.blueSlotCap`），不是逻辑当量；逻辑一级兵当量由 `squad.blueEquivalent(world)` 即 `Σ K^(btier-1)` 计算。
- **红兵**：`rx/rz/rcool/rhp` + `rmaxhp`（Float32Array）+ `rtier`（Uint16Array）+ `ruid/rengaged/rhomeX/rhomeZ/ractivation/rguard`。`redCount` ≤ `limits.redSlotCap`。
- **箭矢**：`ax/az/vx/vz/age` + `admg`（发射瞬间快照的单箭伤害，含兵阶与武器乘区）。v0.1 的索敌目标 ID 数组与预约 Map 已全部移除。
- **TypedArray 预分配容量**：池长度取 `limits.*SlotCap + POOL_MARGIN`（余量仅用于加兵缓冲保护；所有公开加兵/合并函数保证返回后槽位数严格 ≤ 上限）。`compactBlues/dead`、`compactReds`、`compactArrows` 原地顺序压紧所有平行数组（测试 `tests/squad-base.test.ts` 锁定一一对应）。

### 守恒合成模块（`systems/squad.ts`）
纯函数按 tier 桶收集记录（`BlueUnitRecord`/`RedUnitRecord`），在桶上执行 `K 合 1`（同 tier 取 K 个，新血量为 `maxHp(t+1) * avgRatio`），直到记录条数 ≤ cap 后一次性写回 `World` 平行数组。无循环中移位索引错乱，且大规模 `+n` 先经 `distributeBudgetCanonical` 做 base-K 进制拆批。

## 2.1 单 tick 固定执行顺序（`World.tick`）

`phase !== 'playing'` 直接返回（结束后世界冻结）：

1. `updateMovement`：仅消费 `input.dx`（限速 `moveSpeed*dt`、夹 `[minX,maxX]`），`anchorZ` 按 `autoAdvanceSpeed*dt` 自动前推并受 `world.anchorHoldZ` 上限钳制；蓝兵槽位按阵型偏移跟随并对石柱做个体推出。
2. `updateGates`：按数组升序检测门触发（武器门用加宽 `weaponHalfWidth` 判定），结算 `add`/`mul`/`weapon`，同 `groupId` 其余门立即置 `alive=false`，产生 `gate` 事件。
3. `updateCombat`：
   - `updateRedMovement`（警戒激活、追人/驻守 leash、近战圈停步）
   - `updateBlueShooting`（直线平行箭 `vx=0`，写 `admg`）
   - `updateArrows`（连续线段扫掠命中最早目标一次，扣 `admg`、石柱破拆、`cleanupDeadBosses` 移除 HP≤0 Boss 并发 `bossDie`）
   - `updateMelee`（按 HP 单体互殴、累计当量损失、压缩死亡槽位）
4. 若 `blueCount > 0`：`updateBosses`（`boss.elapsed` 递增；持续红兵增援计时与刷怪；`approach` 横纵逼近与触发 windup、`windup` 倒计时真实伤害锤击、`recover` 横向追身）。
5. `updateSegments`（`phase === 'playing'` 时）：段状态机 `approach → boss → intermission` 推进（到达 `bossTriggerZ` 生成当前段唯一 Boss、设置/解除 `anchorHoldZ` 停线；观察到段 Boss 死亡时 `bossesKilled++`、清残红兵、非末段进间歇或末段判 `victory`；计时结束后加载下一段内容）；镜头后沿旧门柱回收。
6. `flushTickDamage`：聚合本 tick 伤害进环形缓冲（`getRecentDps` 用），并更新 `peakEquivalent`。
7. 若 `blueCount <= 0 && phase === 'playing'`：置 `defeat` 并发一次 `gameOver(false)`（同 tick 已 victory 则不会进入此分支覆盖胜利）。

事件生命周期：`tick` 内累积进 `world.events`；调用方每 tick 后调用 `drainEvents()` 取走清空（浏览器主循环跨多个 substep 汇总成 `frameEvents` 交渲染与音频）。

## 3. 关卡生成、World 构造与重开契约

- `src/config/levels.ts` 定义 `LevelCurveConfig` 与 `LEVEL_CURVE`；`src/sim/levelGen.ts` 的 `generateLevelConfig(level, seed, curve)` 返回实例化的 `LevelConfig`（含完整 `segments: SegmentDef[]`）。
- 两套 `World` 构造调用方式：
  - `new World({ level, seed, config, curve, levelConfig })`（`WorldOptions`）：正式游戏与仿真主路径。未传 `levelConfig` 时调用 `generateLevelConfig` 并用 `levelSeed(level)` 作默认种子；初始兵力用 `initialBluePower` 经 `spawnBlueCanonicalPower` 做 base-K 进制当量分配，初始 `weaponLevel = initialWeaponLevel(level)`。
  - `new World(levelConfig, seed, config)`（兼容位置参数）：用于单元测试直接注入 `makeTestLevel` 手写空段/自定义段关卡；初始蓝兵按 `initialBlue` 只数生成，`weaponLevel` 从 0 开始，不自动锁 Boss 停线（空段时 `updateSegments` 直接放行）。
- `Game`（`src/game.ts`）管理 `currentLevel` 与 `maxClearedLevel`：
  - `startLevel(level, seed?)`：重建 `World`（默认 `levelSeed(level)`），调 `renderer.resetVisuals()`、`labels.clear()`、`input.clear()`、清计时器并置 `mode = 'playing'`。
  - `restart()` = `startLevel(currentLevel)`（同种子布局复现）；`nextLevel()` = `startLevel(currentLevel + 1)`；`backToMenu()` 重置预览世界并置 `mode = 'menu'`；`selectMenuDelta(d)` 仅菜单下切关并重建预览世界。
  - 检测到 `world.phase === 'victory'` 跳转到 `over` 时更新 `maxClearedLevel` 并经 `progress.saveMaxCleared` 持久化。

## 4. 渲染与表现层要点

- **兵阶颜色与体型**：`blueMesh`/`redMesh` 材质基色为 `0xffffff`，每帧 `setMatrixAt`（`tierVisualScale(tier)` 缩放）与 `setColorAt`（`blueTierColor`/`redTierColor` 调色板），标记 `instanceColor.needsUpdate = true`。
- **门牌**：门 `BoxGeometry` 与 `PlaneGeometry` 实例级共享，文字标签统一调用 `sim/systems/gates.ts` 的 `gateLabel(g)`（SSOT 不两处拼字符串）；CanvasTexture 按颜色与标签缓存、字号按字符数自适应。武器门牌体为青绿色并按 `weaponHalfWidth / halfWidth` 横向缩放匹配拾取判定宽度。
- **无限跑道与水墨背景**：桥面、两侧路缘、缝线池（按 `anchorZ` 整周期平铺）、地面与远山背景组每帧相对 `world.anchorZ` 定位，跑多远都不会跑出断桥。
- **标签池**：石柱数字与 Boss 血条用 `Map<id, Element>` 按存活集合增删；高阶红兵（`tier≥2`）HP 小标签用固定 36 个预创建 DOM 池就近分配，杜绝每帧创建 DOM。
- **资源释放**：`syncGates/syncPillars/syncBosses/resetVisuals` 移除对象时释放非共享几何/材质（门共享几何与缓存纹理不随单门销毁；门纹理与共享几何在 `dispose()` 释放）。
- 坐标约定不变：相机朝 `+Z` 看，屏幕左 = 世界 `+X`、屏幕右 = 世界 `-X`（`tests/input.test.ts` 锁定左 A 为 `+dx`、右 D 为 `-dx`、右拖 `dxPx>0` 为负 `dx`）。

## 5. 目录结构约定

```
number-gate-legion/
├── .github/                 # ci.yml（check + deploy Pages）与 PR 模板
├── public/                  # 公共资源（新增第三方素材须先登记 CREDITS.md）
├── scripts/
│   └── sim-balance.ts       # 多关卡×五档策略无头仿真矩阵（npm run sim）
├── src/
│   ├── config/              # balance.ts（战斗参数）、levels.ts（LEVEL_CURVE 曲线配置）
│   ├── sim/                 # 纯 TS 模拟层
│   │   ├── world.ts         # SoA 池、WorldOptions、tick
│   │   ├── levelGen.ts      # 自相似关卡计划生成器、levelSeed 等公式
│   │   ├── ai.ts            # 五档机器人与 runHeadlessLevel
│   │   └── systems/         # movement, gates, combat, boss, segments, squad
│   ├── render/              # GameRenderer, geometryFactory, inkTexture
│   ├── ui/                  # hud.ts, labels.ts, format.ts, progress.ts, styles.css
│   ├── audio/sound.ts       # Web Audio 合成音效
│   ├── input.ts             # 一维横向输入与防 UI 捕获守卫
│   ├── game.ts              # 主循环与 startLevel/nextLevel/backToMenu
│   └── main.ts              # 入口（仅 DEV 挂载 window.__game）
├── tests/                   # Vitest 单测与固定种子仿真回归
├── docs/                    # design.md, balance.md, architecture.md, screenshots/
├── CHANGELOG.md / AGENTS.md / README.md / CONTRIBUTING.md / CREDITS.md / LICENSE
```

## 6. 测试与 CI 策略

- `npm run lint`（Biome）+ `npm run check:credits`（版权与素材登记检查）+ `npm run test`（Vitest，含守恒、互斥、直线箭、近战 HP、Boss 躲锤/狂暴/增援、生成器不变量与固定种子胜率梯度断言）+ `npm run build`（tsc + Vite）。
- 所有 PR 必须 CI `check` 绿并 Squash 合并进 `main`；`main` push 自动部署 GitHub Pages（生产 `base = '/number-gate-legion/'`）。浏览器交付前必须做真实鼠标/键盘点击与拖拽的黑盒验收（不用 JS `.click()` 代替鼠标以覆盖指针捕获路径）。
