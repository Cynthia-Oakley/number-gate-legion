# v0.3.0 Gameplay Variety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留纯横向移动 + 自动前推 + 直线平行箭核心的前提下，实现 5 种 Boss（重锤/冲撞/灼烧/冻结/弹幕落石）且同屏最多 2 只组合随机、3 种敌方新兵种（盾/冲/投矛）与红矛投射物、4 种弹种武器门与弹种×兵阶子弹配色特效、段模板池与 6 类关卡主题、随机多 Boss/流程种子，以及并列于关卡模式的无尽模式，并用仿真给出关卡胜率与无尽生存指标后发布 v0.3.0。

**Architecture:** 纯 TS 模拟层继续用 SoA TypedArray 池（红兵新增 `rkind/rslow`，箭新增 `akind/atier/apierce`，敌方投射物独立 SoA 池）加轻量对象数组 `hazards`。蓝兵与红兵超编合并统一为带 `count` 权重的桶记录 base-K 进位压缩（红兵桶键为 `rkind*1024 + tier` 严格同兵种同阶合并）。多 Boss 共享 `approach/windup/active/recover` 骨架并由 `boss.ts` 的高压互斥令牌限制同时最多 1 只 Boss 在 `windup`/`active`；地面火池/冰面/落石统一由 `hazards.ts` 生命周期驱动。关卡由主题配方生成固定种子 `SegmentDef[]`；无尽模式通过 `World.ensureSegmentPlan` 惰性追加由 `levelGen` 生成的段，两个流程共用同一 `segments.ts` 状态机。渲染用多组 `InstancedMesh`（红兵 4 类、蓝兵 1 类、子弹/敌矛/三类 hazard）与池化 Boss rig 保持低 draw call。

**Tech Stack:** TypeScript strict + Three.js + Vite；Vitest（node 环境）；Biome；npm。

**Spec:** `docs/superpowers/specs/2027-01-01-v030-gameplay-variety-design.md`（已批准，实施前必读；参数 SSOT 为 `src/config/balance.ts` 与 `src/config/levels.ts`）。

## Global Constraints

- 包管理器只用 `npm`，Node `>=22`；不新增任何运行时依赖。
- `src/sim/` 严禁 `import 'three'`、严禁 `window`/`document`/`localStorage`、严禁裸调 `Math.random()`（只用 `src/sim/rng.ts` 的 PRNG）。无尽每次开局的随机种子在 UI 层（`src/game.ts`）生成注入，不进 sim。
- 坐标约定：相机朝 `+Z` 看，屏幕左 = 世界 `+X`、屏幕右 = 世界 `-X`、正前方 = `+Z`；蓝兵箭速度严格 `(0, arrowSpeed)`；玩家横向输入只消费 `dx`，`dz` 不产生纵向移动。
- 所有数值参数写 `src/config/balance.ts` 与 `src/config/levels.ts`，`src/sim` 系统文件内禁止写平衡魔法数字。
- 同屏 Boss 数 ≤ 2（`world.bosses.length <= 2`）；同时处于 `windup` 或 `active` 的 Boss 数 ≤ 1（高压互斥令牌，仅在 `approach → windup` 跃迁检查，进入 `active` 不再二次检查）。
- 蓝模型槽位数恒 ≤ `limits.blueSlotCap`（默认 160），红模型槽位数恒 ≤ `limits.redSlotCap`（默认 180）；`E = Σ K^(btier-1)` 不受模型上限截断；`+N`/`×m`/合并严格守恒；敌方 `redEquivalent` 按 `Σ tierFactor * hpMul` 计量且生成预算整除对齐 `hpMul`。
- 随机流隔离：关卡与无尽段布局生成使用独立 `createRng(hashCombine(baseSeed, segIndex))`，不消耗 `world.rng`；Boss 战中动态 hazard 位置用 `world.rng`。
- Boss/地形/红矛扣蓝兵血**不得**调用 `recordDamage()`（它只统计蓝方输出 DPS）。蓝方击杀计数只在 `combat.ts` 的 `cleanupDeadBosses` 里 `world.bossesKilled++`，`segments.ts` 不手工加 Boss 数。
- 版权：不引入参考视频/抽帧/外部商业模型贴图音频，所有新模型仍为基础几何体代码拼装；`npm run check:credits` 必须通过。自研游戏实机截图允许更新 `docs/screenshots/gameplay.jpg`。
- Git 与发版遵循 AGENTS.md：从最新 `main` 切短分支 → 小步 TDD commit（每个 Task 末 `npm run lint && npm run test && npm run build` 全绿）→ push PR（填模板）→ CI `check` 绿 → Squash 合并并删远端分支 → 切回最新 `main` 开始下一 PR。PR 合并与推 tag 发版已获用户本会话明确授权（用户批准选项含直接发布 v0.3.0）。
- 子代理硬约束：**任何派出的子代理 `model` 一律为 `kimi-for-coding/k3.2-flash`，禁止 K3**。
- 文档同步：玩法变更写 `CHANGELOG.md` `[Unreleased]`，PR4 归档 `## [0.3.0] - 2027-01-01` 并 `npm pkg set version=0.3.0`（同步 `package-lock.json`）。改规则同步 `docs/design.md`、改公式同步 `docs/balance.md`（数值表只放实测报告，参数值不在文档手抄维护第二份表）。

## Review Focus

1. **延迟入列误判段通过**：双 Boss 段若第二只有 `initialDelay`，第一只在延迟期被打死时不能出现 `bosses.length === 0` 导致段提前完成或提前胜利 → 所有段 Boss 生成瞬间全部入列 `world.bosses`（休眠期 Boss 可被箭射中），测试放 Task 3 与 Task 7。
2. **大步长漏脉冲与地形封死路面**：`dt` 较大（如仿真慢帧/自定义步长 0.2s）时冲撞脉冲或弹幕波次不能漏结算；多片火池/冰面面积覆盖不能超过上限把玩家困死 → 相位计数 `floor(elapsedActive / interval)` 结算与覆盖率上限测试，放 Task 2、Task 3。
3. **穿透重复扣同一目标 / 溅射回头炸主目标**：穿透箭连续 tick 重复打同一目标会秒杀 Boss/柱；火溅射若含主目标会双倍扣主目标血 → 穿透命中后沿方向推出目标背面并扣次数、溅射排除主目标测试，放 Task 6。
4. **跨段残留红矛/火池与跨兵种误合并**：Boss 死进 1 秒整备期玩家被空中残留红矛或火池烧死，或 melee 与 shield 合并后兵种丢失 → `clearCombatField` 同时清红兵/红矛/hazards 测试（Task 4/7）与复合桶键合并测试（Task 4）。
5. **无尽双重指数与开局秒杀**：无尽武器门 `value` 若乘段指数会使 `weaponLevel` 引发 `damageMul^w` 超指数膨胀；或第 1/2 段直接出双 Boss/精英秒杀玩家 → 武器门 `value` 恒 `1`、前 2 段单 Boss 禁 elite、每 6 段强制 `supply` 的生成器测试，放 Task 8 与 Task 9。

---

## 文件结构与任务-PR 映射

- **PR 1 `feat/boss-archetypes-hazards`**：Task 1（类型枚举、新配置字段、World 新 SoA/对象池与压缩同步基础）→ Task 2（`hazards.ts` 地面区域与灼烧/冰冻减速/落石爆炸接入）→ Task 3（五类 Boss FSM + 高压互斥令牌 + 多 Boss 入列与击杀计数修正 + Boss/hazard/红道渲染与标签池扩容 + 浏览器试玩合并 PR1）。
- **PR 2 `feat/red-kinds-projectile-kinds`**：Task 4（红兵兵种字段接入守恒合成 `squad.ts`：`hpMul`、复合桶、`count` 权重）→ Task 5（盾/冲/投矛行为与敌方红矛投射物系统 + 寒冰 `rslow` 减速）→ Task 6（四弹种武器门切换与标签、溅射/减速/穿透命中逻辑、`arrowHit`、四兵种 InstancedMesh、子弹逐实例颜色粗细、弹种武器门外观、HUD 适配与试玩合并 PR2）。
- **PR 3 `feat/themes-endless-mode`**：Task 7（`SegmentDef` 定稿 `kind/endZ/bosses` 替换旧 `boss`、`segments.ts` 四类段状态机与 `clearCombatField` 衔接安全测试）→ Task 8（`LEVEL_THEMES` 六主题、段模板池与 Boss 数量/兵种/预算对齐生成器、可变段数关卡生成）→ Task 9（无尽 `generateEndlessSegment` 惰性生成与 `World.ensureSegmentPlan`、菜单模式切换/主题预览/无尽最佳纪录与结算流、`localStorage` 与试玩合并 PR3）。
- **PR 4 `feat/sim-v030-release`**：Task 10（`ai.ts` 全危险规避与 `dangerCostAtX`、`runHeadlessLevel` 支持 `runMode`、双矩阵仿真脚本与参数校准、CI 区间测试）→ Task 11（文档/README/AGENTS/CHANGELOG/版本 `0.3.0`/新截图收口、`k3.2-flash` 终审与 Important 修复、合并 PR4、tag/Release `v0.3.0`、线上 Pages 真实鼠标黑盒验收）。

---

### Task 1: v0.3.0 枚举类型、配置分区与 World 新数据容器

**Files:**
- Modify: `src/sim/types.ts`
- Modify: `src/config/balance.ts`
- Modify: `src/sim/world.ts`
- Modify: `src/sim/systems/squad.ts`（仅调整 `maxRedHp` 签名兼容第三参；其它红兵逻辑 Task 4 做）
- Test: `tests/v030-base.test.ts`（新建）

**Interfaces:**
- Produces（后续全部 Task 直接引用，不再改动枚举名）：
  - `types.ts`：
    - `export type BossKind = 'hammer' | 'charger' | 'burn' | 'freeze' | 'meteor';`
    - `export const RED_KIND = { melee: 0, shield: 1, rusher: 2, thrower: 3 } as const; export type RedKindCode = (typeof RED_KIND)[keyof typeof RED_KIND];`
    - `export type ProjectileKind = 'arrow' | 'fire' | 'ice' | 'pierce';`
    - `export const PROJECTILE_CODE = { arrow: 0, fire: 1, ice: 2, pierce: 3 } as const;`
    - `export const PROJECTILE_FROM_CODE: ProjectileKind[] = ['arrow', 'fire', 'ice', 'pierce'];`
    - `export type SegmentKind = 'supply' | 'ambush' | 'boss' | 'elite';`
    - `export type RunMode = 'levels' | 'endless';`
    - `export type BossStateKind = 'approach' | 'windup' | 'active' | 'recover';`
    - `export interface BossSpawnDef { kind: BossKind; x: number; z: number; hp: number; escort: number; reinforceBudget: number; initialDelay?: number }`
    - `export interface HazardState { id: number; kind: 'burn' | 'freeze' | 'meteor'; x: number; z: number; radius: number; remaining: number; tickTimer: number }`
    - `BossState`：`state` 类型改为 `BossStateKind`；新增 `kind: BossKind; phaseCount: number;`（`BossState` 其余字段保留）。
    - `SegmentDef` 过渡期：新增 `bosses?: BossSpawnDef[]; kind?: SegmentKind; endZ?: number;`（旧 `boss` 暂时保留到 Task 7 一次性切换为必填 `bosses`/`kind`/`endZ` 并删 `boss`）。
    - `MobGroupDef` 新增 `rkind?: RedKindCode;`。
    - `GateDef` 新增 `projectileKind?: ProjectileKind;`。
    - `SimEvent` 新增 `{ type: 'arrowHit'; x: number; z: number; kind: ProjectileKind }` 与 `{ type: 'meteorBurst'; x: number; z: number; radius: number; killed: number }`。
  - `balance.ts` 新增字段（全部带默认值，不删改旧键值，除了 Boss `windup` 仍为 1.2 等）：
    - `limits` 增加 `maxHazards: number`（48）、`maxEnemyShots: number`（400）。
    - `red` 增加 `enemyShotSpeed: number`（15）、`enemyShotDamageBase: number`（2.5）、`enemyShotHitRadius: number`（0.35）、`enemyShotLife: number`（3.0）。
    - `redKinds: Record<'melee' | 'shield' | 'rusher' | 'thrower', { hpMul: number; speedMul: number; damageMul: number; arrowTakenMul: number }>`：melee `{1,1,1,1}`、shield `{2,0.72,0.9,0.55}`、rusher `{1,2.2,1.2,1}`、thrower `{1,0.85,1,1}`；另加 `red.throwerStopRange = 22`、`red.throwerRetreatDist = 9`、`red.throwerRetreatSpeedMul = 0.8`、`red.throwInterval = 2.4`、`red.throwRange = 26`、`red.throwLeash = 4`。
    - `boss` 增加 `bossTriggerDist: number`（默认 `12.5`）。
    - `bossKinds`：
      - `hammer: { slamDamageMul: number }`（`1`）
      - `charger: { windup: number; activeDuration: number; width: number; span: number; backPad: number; frontPad: number; speed: number; pulseInterval: number; damageMul: number }`（`1.05, 2.4, 3.2, 19, 3, 2, 26, 0.25, 0.22`）
      - `burn: { windup: number; patchCount: number; radius: number; duration: number; tickInterval: number; damageMul: number; maxCoverage: number; minDist: number; maxDist: number }`（`0.65, 4, 3.0, 5.0, 0.5, 0.18, 0.42, 2.8, 8.0`）
      - `freeze: { windup: number; patchCount: number; radius: number; duration: number; maxCoverage: number; moveMul: number; shootRateMul: number }`（`0.65, 5, 3.4, 4.5, 0.45, 0.65, 0.35`）
      - `meteor: { windup: number; activeDuration: number; interval: number; perWave: number; radius: number; fallTime: number; damageMul: number; spreadX: number; spreadZ: number }`（`0.4, 2.0, 0.42, 4, 2.1, 0.85, 0.5, 12, 8`）
    - `weaponKinds: { arrow: { damageMul: number }; fire: { damageMul: number; splashRadius: number; splashRatio: number }; ice: { damageMul: number; slowDuration: number; slowMul: number; slowMeleeMul: number }; pierce: { damageMul: number; pierceMaxTargets: number } }`（`arrow:1.0`、`fire:{0.95, 2.2, 0.45}`、`ice:{0.85, 1.8, 0.4, 0.5}`、`pierce:{1.15, 3}`）。
  - `World`：
    - 新字段：`readonly rkind: Uint8Array; readonly rslow: Float32Array; readonly akind: Uint8Array; readonly atier: Uint16Array; readonly apierce: Uint8Array; readonly ex: Float32Array; readonly ez: Float32Array; readonly evx: Float32Array; readonly evz: Float32Array; readonly eage: Float32Array; readonly edmg: Float32Array; enemyShotCount = 0; readonly hazards: HazardState[] = []; nextHazardId = 1; weaponKind: ProjectileKind = 'arrow'; readonly runMode: RunMode; readonly curve: LevelCurveConfig;`
    - `WorldOptions` 增 `runMode?: RunMode`（默认 `'levels'`）；构造器把实际使用的 `curve` 存到 `this.curve`、`runMode` 存到 `this.runMode`（`levelConfig` 直传分支 `this.curve = optionsOrLevel` 不可用所以走参数或默认 `LEVEL_CURVE`——当首参为 `LevelConfig` 时 `this.curve` 取 `LEVEL_CURVE`）。
    - `WorldStats` 增 `hazardLostPower: number; hazardLostCount: number`（初始 0）。
    - 数组预分配：红池容量 `redSlotCap + POOL_MARGIN`（已够）、箭池 `maxActive`、敌方投射物池 `maxEnemyShots`（精确容量即可）。
    - `compactReds` 增压缩 `rkind`、`rslow`；`compactArrows` 增压缩 `akind`、`atier`、`apierce`；新增 `compactEnemyShots(dead: Uint8Array): void` 压紧全部 `ex..edmg` 并重设 `enemyShotCount`。
    - `spawnRedGroup`/`spawnRedGroupExact` 生成的新兵写 `rkind[i] = RED_KIND.melee`、`rslow[i] = 0`；`spawnBlue` 不写 `akind`（那是箭的）；`spawnBoss` 构造对象补 `kind: 'hammer' as BossKind`（Task 3 改为参数传入）、`phaseCount: 0`（Task 3 同时把签名扩为 `spawnBoss(x, z, hp, wave, slamDamage, reinforceBudget, kind: BossKind = 'hammer', initialDelay = 0)`——本 Task 直接把这个最终签名定下来并让旧 5/6 参调用照常工作！`initialDelay > 0` 时 `state='recover', timer=initialDelay, reinforceTimer=Math.max(reinforceInterval, initialDelay+1)`）。
    - 新增方法 `clearCombatField(): void`：调用 `this.clearReds()`、`this.enemyShotCount = 0`、`this.hazards.length = 0`。
  - `squad.ts`：`maxRedHp(tier: number, cfg: BalanceConfig, rkind: RedKindCode = RED_KIND.melee): number` 改为 `cfg.red.baseHp * cfg.redKinds[rkindNameOf(rkind)].hpMul * tierFactor(tier, cfg.tier.mergeK)`（注意第 3 参默认 melee，`hpMul` 在 melee=1 时旧测试数值不变；导出辅助 `redKindKey(rkind: RedKindCode): 'melee'|'shield'|'rusher'|'thrower'` 供全仓库映射 `rkind` 数字到键名）。现有 `redEquivalent` 本 Task 暂改为同样乘 `hpMul` 但 `spawnRedGroup` 默认 melee 所以旧测试不受影响（Task 4 做 `spawnRedGroupBudget` 的除 hpMul 预算对齐与非 melee 守恒测试）。

- [ ] **Step 1: 写失败测试**

`tests/v030-base.test.ts`：
- 配置检查：`cfg.redKinds.shield.hpMul === 2`（整数）、`cfg.bossKinds.charger.width > 0`、`cfg.weaponKinds.pierce.pierceMaxTargets === 3`、`limits.maxHazards >= 16`。
- `maxRedHp(2, cfg, RED_KIND.shield)` 等于 `2 * maxRedHp(2, cfg, RED_KIND.melee)`。
- `World` 新数组同步压缩：手动填 4 个红兵的 `rkind`（含 `RED_KIND.shield`）与 `rslow`，用 `compactReds` 去掉其中 1 个，断言存活项的 `rkind/rslow` 按顺序一一对应；`akind/atier/apierce` 在 `compactArrows` 后同步；手动写 `enemyShotCount` 与 `ex/edmg` 后 `compactEnemyShots` 正确压紧。
- `spawnBoss(0, 10, 100, 1, 10, 0, 'charger', 0.8)` 生成 `kind === 'charger'`、`state === 'recover'`、`timer` 接近 `0.8` 且 `phaseCount === 0`。
- `clearCombatField()` 一次调用后 `redCount === 0`、`enemyShotCount === 0`、`hazards.length === 0`；`runMode` 默认 `'levels'`，`new World({ runMode: 'endless' })` 的 `runMode === 'endless'` 且 `curve` 等于 `LEVEL_CURVE`。

- [ ] **Step 2: 运行确认 RED**

Run: `npx vitest run tests/v030-base.test.ts`
Expected: FAIL（导出符号/字段不存在）。

- [ ] **Step 3: 实现上述类型、配置与 World 容器**

检查 `boss.ts`、`combat.ts` 中原引用 `boss.state` 的比较字符串 `'approach'/'windup'/'recover'` 与新 `BossStateKind` 类型兼容；`spawnBoss` 旧调用方（`segments.ts`、测试）全部兼容。跑 `npm run format`。

- [ ] **Step 4: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 建立 v0.3.0 五类首领、兵种与弹种数据基础"`

---

### Task 2: 地面区域 `hazards.ts`（灼烧、冰面减速、落石爆炸）与覆盖上限

**Files:**
- Create: `src/sim/systems/hazards.ts`
- Modify: `src/sim/systems/movement.ts`（冰面内锚点横向减速）
- Modify: `src/sim/systems/combat.ts`（冰面内蓝兵射击冷却流逝速率；`rslow` 本 Task 先加每 tick 自然递减逻辑也可放 Task 5，统一放 Task 5 处理红兵减速避免重复）
- Modify: `src/sim/world.ts`（`tick` 在 `updateBosses` 后、`updateSegments` 前插入 `updateHazards(dt, this)`）
- Test: `tests/hazards.test.ts`（新建）

**Interfaces:**
- Produces:
  - `export function addHazard(world: World, def: Omit<HazardState, 'id'>): HazardState | null`（若 `kind === 'burn'`，计算当前全部 burn 面积和与新增面积，若 `(existingArea + def.radius²π) / ( (maxX-minX) * BURN_WINDOW_DEPTH ) > burn.maxCoverage` 则返回 `null` 不放置；`BURN_WINDOW_DEPTH` 参数放 `BALANCE.bossKinds.burn.windowDepth` 默认 `20` 并补入 Task 1 配置或本 Task 补配置；freeze 同理用 `maxCoverage` 与独立面积检查。通过后若 `hazards.length >= limits.maxHazards` 用 `shift()` 淘汰最老一个再放入，分配 `id = world.nextHazardId++`）。
  - `export function isPointInHazard(world: World, x: number, z: number, kind: 'burn' | 'freeze'): boolean`（检查存活期内的对应种类 hazard 圆覆盖）。
  - `export function updateHazards(dt: number, world: World): void`：
    - `burn`：`remaining -= dt`；`tickTimer -= dt`，到 `<= 0` 时 `tickTimer += tickInterval`（防大步长漏跳：用 while 补跳但单次最多补 4 跳或按 `while (tickTimer <= 0)` 循环结算），对圆内蓝兵扣 `world` 该火池对应伤害（伤害值存哪？**在 `HazardState` 加可选字段 `damage?: number` 与 `moveMul?: number; shootRateMul?: number`**——在 Task 1 的 `HazardState` 补 `damage: number`（fire/meteor 固定每次伤害，freeze 为 0），本 Task 直接把 `damage` 设为必填字段并修正 `HazardState` 接口，同时把 `damage: 0` 补进 `addHazard` 调用方默认值：`addHazard` 的入参 `Omit<HazardState, 'id'>` 要求调用方显式传 `damage`），跳死统计 `stats.hazardLostPower += K^(btier-1)`、`stats.hazardLostCount++` 并发 `mobDie` 蓝兵事件，压缩蓝兵槽位。**绝不调用 `recordDamage()`**。
    - `meteor`：`remaining -= dt`，到 `<= 0` 时爆炸：对圆内蓝兵扣 `h.damage`，死兵统计进 `hazardLostPower/hazardLostCount` 并发蓝兵 `mobDie` 事件，推 `{ type: 'meteorBurst', x: h.x, z: h.z, radius: h.radius, killed }` 事件并移除 hazard。
    - `freeze`：只减 `remaining`（到点移除），减速效果通过 `isPointInHazard` 被 movement/combat 查询生效。
    - 统一在末尾清理 `remaining <= 0` 的 hazard（原地压缩 `hazards` 数组）。注意蓝兵本 tick 若在 `updateHazards` 中死光，`World.tick` 原有 `blueCount <= 0` 判 `defeat` 分支正常生效。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/hazards.test.ts`（用 `makeTestLevel()` 空段、`makeTestConfig` 关 `autoAdvance` 或按需开启）：
1. `addHazard` 创建 burn 且 `tickTimer = tickInterval` 首跳不瞬烫；tick 少于首跳间隔时蓝兵不掉血，超过后扣 `h.damage` 且不改变 `getRecentDps()`（验证没误调 `recordDamage`）。
2. 站在 burn 圈外的不掉血；多片 burn 重叠时按各自计时扣血（构造两片重叠验证交集蓝兵扣 2 份）。
3. 覆盖率上限：`maxCoverage` 设很小（如 `0.05`）时连续 `addHazard` 放入有限片后返回 `null`，不会无限铺满。
4. `freeze` hazard 内：蓝兵射击冷却消耗变慢（比较同 tick 数下 `bcool` 递减量 < 圈外蓝兵）、锚点横向 `dx` 位移步长变小；离开冰面范围后恢复正常移速。
5. `meteor` hazard 在 `remaining` 倒计时到 0 时对圈内蓝兵扣 `damage`、移除 hazard、发出 `meteorBurst` 事件（`killed` 数正确）且蓝兵死亡计入 `hazardLostPower/hazardLostCount`。

Run: `npx vitest run tests/hazards.test.ts` → FAIL。

- [ ] **Step 2: 实现 `hazards.ts` 与 movement/combat 冰面查询接入**

`HazardState` 补 `damage: number`（同步更新 `tests/v030-base.test.ts` 若手工构造了 hazard 字面量——该测试用 `as HazardState` 或补 `damage:0` 保持编译）。`movement.ts` 计算横向 `dx` 前先判 `isPointInHazard(world, world.anchorX, world.anchorZ, 'freeze')`，为真则 `maxStep *= cfg.bossKinds.freeze.moveMul`；`combat.ts` 蓝兵射击 `bcool[i] -= dt * (isPointInHazard(world, bx[i], bz[i], 'freeze') ? cfg.bossKinds.freeze.shootRateMul : 1)`（或在 combat 顶部预收集 freeze hazards 数组避免循环内重复 filter 分配，要求零闭包数组分配：用内层简单 for 循环判断坐标点是否在任何 freeze 圆内导出轻量函数 `pointInFreeze(world, x, z)` 纯循环返回布尔值，零分配）。`hazards.ts` 所有查询函数都不在热循环里 `filter/map` 分配新数组（用原地 for 循环和原地压缩数组）。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 实现地面灼烧冰面减速与落石延迟爆炸区域系统"`

---

### Task 3: 五类 Boss 状态机、互斥令牌、多 Boss 生成与首领视觉

**Files:**
- Modify: `src/sim/systems/boss.ts`（整体重写为分 kind 状态机）
- Modify: `src/sim/systems/combat.ts`（`cleanupDeadBosses` 中 `world.bossesKilled++`）
- Modify: `src/sim/systems/segments.ts`（`spawnSegmentBoss` 支持多 Boss 列表与兼容旧 `seg.boss`；删除手工 `world.bossesKilled++`）
- Modify: `src/render/geometryFactory.ts`（`createBossRig(kind: BossKind = 'hammer')` 扩展类型与配色/装饰，返回 `BossRig` 增加 `kind: BossKind`）
- Modify: `src/render/GameRenderer.ts`（多 Boss rig、5 种外观、`charger` 车道红条池、3 类 hazard InstancedMesh 池、预警圆池扩到 8、Boss 警告显示逻辑）
- Modify: `src/ui/hud.ts`（Boss 栏多 Boss 文案 `2 只 · 总血`，新增详情行「地形/飞矛损失」或先把 hazard 详情行字段在 Task 5 后完善，本步先保编译）
- Test: `tests/boss-kinds.test.ts`（新建）、`tests/render-factory.test.ts`（补 Boss kind 配色区分断言，先 RED）

**Interfaces:**
- Consumes: Task 1–2 的 `BossKind`、`HazardState`、`addHazard`、`compactBlues` 等。
- Produces:
  - `World.spawnBoss(x, z, hp, wave, slamDamage, reinforceBudget = 0, kind: BossKind = 'hammer', initialDelay = 0): BossState`（Task 1 已定好签名，本 Task 确认 behavior：`initialDelay > 0` → `state = 'recover', timer = initialDelay`；否则 `'approach'`；`kind` 写入 `boss.kind`，`phaseCount = 0`）。
  - `segments.ts` 内部 `spawnSegmentBosses(world: World, seg: SegmentDef): void`（导出供测试或仅内部）：取 `const list = seg.bosses ?? (seg.boss ? [ { kind: 'hammer' as BossKind, x: seg.boss.x, z: seg.boss.z, hp: seg.boss.hp, escort: seg.boss.escort, reinforceBudget: seg.boss.reinforceBudget ?? 0 } ] : [])`；**循环内一次性把所有 `list` 项都 `world.spawnBoss(...)` 入列**（含带 `initialDelay` 的项，入列后 `state='recover', timer=initialDelay`）；每只的护卫 `escort` 用 `spawnRedGroupBudget`（`melee`）在该 Boss 附近生成。段完成条件：`seg.bosses ? seg.bosses.length > 0 && world.bosses.length === 0 : world.bosses.length === 0`（即只有存在 Boss 段 Boss 且全灭才进段完成；本 Task 非 Boss 段正式改造在 Task 7，若 `list.length === 0` 则保留旧触发逻辑到 Task 7，避免 PR1 段逻辑提前变）。
  - `cleanupDeadBosses` 每移除一只 Boss 执行 `world.bossesKilled++`（在发 `bossDie` 事件处一并做）；`segments.ts` 删掉 `world.bossesKilled++` 固定加 1。
  - `boss.ts`：
    - 伤害辅助内部函数 `damageBlueInRadius(world, cx, cz, radius, damage, sink: 'slam' | 'hazard'): number` 与 `damageBlueIf(world, predicate, damage, sink)`（原地标死 + `compactBlues` 一次压缩；`sink === 'slam'` 累加 `slamLost/powerLostSlam`，`sink === 'hazard'` 累加 `hazardLostPower/hazardLostCount`；均不调用 `recordDamage`；蓝兵死亡发 `mobDie` 仅对非 `slam` 一次性大事件可选——保持 hammer `slam` 只发 `slam` 事件不逐个发蓝 `mobDie`（与现有一致），其余脉冲/冰火不发蓝 `mobDie` 风暴，直接压缩减少槽位，hazards.ts 统一该口径：核对 Task 2 若发过蓝 `mobDie` 数量 ≤ 少量也可，统一以 `hazards.ts` 本 Task 顺带对齐为准并在 ledger 记录）。
    - `highPressureBusy` 令牌：`updateBosses` 开头 `let highPressureBusy = false;` 先扫描 `world.bosses` 是否存在 `state === 'windup' || state === 'active'` 设为 true；主循环按 `world.bosses` 顺序：进入 `approach` 判据 `!highPressureBusy && Math.abs(boss.z - world.anchorZ) <= bcfg.bossTriggerDist` 通过时设对应 `kind` 的 `windup` 时长并**把 `highPressureBusy = true`**。已在 `windup` 的转 `active` 或 `recover` 不再检查令牌。严格保证 `windup|active` 的 Boss 数 ≤ 1。
    - 周期波次/脉冲统一用 `elapsedActive = activeDuration - boss.timer`（或初值减当前 timer）和 `expected = Math.floor(elapsedActive / interval)` 与 `boss.phaseCount` 对比补发（单次 while 上限如 8 次防异常大 dt 卡循环，但常规 dt≤0.2 全部补到）。`charger` 的纵向 `boss.z` 用三角波纯函数（周期 `2*span/speed`）由 `elapsedActive` 算出，不依赖上一 tick 位置累加。
    - burn/freeze 生成位置：用 `world.rng()` 在半径 `[minDist, maxDist]` 抽距离与角度，夹到路面范围内并拒绝与已有同种 hazard 圆心距 `< radius * 1.2` 重叠（最多重抽 8 次）；调用 `addHazard`（其内部已做覆盖率上限检查）放置；`damage` 字段 burn 传 `slamDamage * burn.damageMul`、freeze 传 0。meteor 落点 `(clamp(anchorX + (rng-0.5)*spreadX), lockZ + (rng-0.5)*spreadZ)` 生成 `meteor` hazards（`damage = slamDamage * meteor.damageMul`，`tickTimer = 0`）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/boss-kinds.test.ts`：
1. **互斥令牌不变量**：放 2 只不同 kind Boss（覆盖 10 种两两组合或抽 5 组代表性组合如 hammer+burn、charger+meteor、freeze+charger 等）同时激活跑 60s 模拟，每 tick 断言 `world.bosses.filter(b => b.state === 'windup' || b.state === 'active').length <= 1` 且 `world.bosses.length <= 2`。
2. **冲撞躲避**：生成 1 只 `charger` 进入 windup 后锁 `lockX`，`windup` 与 `active` 全程玩家把锚点横移到 `|anchorX - lockX| > chargeWidth`（用输入 dx 推过去并保持），断言冲撞期蓝兵不因冲撞损血；另一只不挪窝留在圈道中的对照蓝兵在脉冲下掉血（用两批分开放置或分两次跑对照）。再验证大步长 `dt = 0.2` 跑完 `activeDuration` 相位推进正常进入 `recover` 不死循环。
3. **灼烧与冻结技能触发**：`burn` Boss 进入 windup 到点后 `world.hazards` 出现 `kind === 'burn'` 项且面积占比不超上限；`freeze` Boss 到点后出现 `kind === 'freeze'` 项。
4. **落石多波**：`meteor` Boss 走完 `windup` 进 `active` 期间波次发射产生若干 `meteor` hazards，经过 `meteorFallTime` 后出现 `meteorBurst` 事件且 hazards 回落清理。
5. **双 Boss 延迟与全灭判定（Review Focus #1）**：构造 `seg.bosses` 为 2 只（第 2 只 `initialDelay = 2.0`）的 Boss 段，玩家推进到 `bossTriggerZ` 触发后**立即断言 `world.bosses.length === 2`**；把第 1 只 `hp = 0` tick 两帧 → 第 2 只仍在 `world.bosses` 且段未结束、蓝方未胜利；第 2 只延迟结束后能进入 windup；把第 2 只也打死 → 段才结束且 `world.bossesKilled === 2`（验证计数为 2 而非 1）。
6. `render-factory.test.ts` 增加 `createBossRig('charger').kind === 'charger'`、`createBossRig('burn')` 与 `createBossRig('freeze')` 的 `bodyMaterials[0].color.getHex()` 不同。

Run: `npx vitest run tests/boss-kinds.test.ts tests/render-factory.test.ts` → FAIL。

- [ ] **Step 2: 实现 Boss 系统与渲染**

`createBossRig(kind: BossKind = 'hammer'): BossRig`：5 种配色与装饰几何（charger 铁灰红甲+撞角尖锥、burn 熔岩橙红、freeze 冰蓝白、meteor 深灰金），默认 `'hammer'` 保持原几何与配色（旧测试 `createBossRig()` 不破）。`GameRenderer`：
- `bossRigs` entry 存 `kind`；创建时调 `createBossRig(b.kind)`；`bossRigs` 移除用现有 `disposeTree` 释放；`boss.state` 锤子动画只对 `kind === 'hammer'`（其它 kind 也转一点 pivot 作为施法摆动即可）。
- 预警圆池从 4 扩到 8。
- 新增车道条带池 `chargeLanes: THREE.Mesh[]`（4 个 `PlaneGeometry(1,1)` 平铺 mesh），`charger` 处于 `windup`/`active` 时按 `lockX` 与 `[lockZ - backPad, lockZ + span + frontPad]` 摆位缩放显示（`windup` 半透明红、`active` 亮橙红），不用时 `visible = false`。
- 新增 3 个 `InstancedMesh`（burn 橙圆盘、freeze 冰蓝圆盘、meteor 红小圆盘，几何 `CircleGeometry(1, 24)`、材质 `transparent: true, opacity: 0.38/0.45/0.5, depthWrite: false`），每帧遍历 `world.hazards` 按 `kind` 分池写入矩阵（缩放 `radius`）与 `count`，不重建对象。`resetVisuals()` 把这 3 个池 `count = 0`、车道条带隐藏、`bossRigs` 正常清理。
- `hud.ts` Boss 栏：`world.bosses.length >= 2` 显示 `双 Boss · ${Math.ceil(bossHp)}`；`stateMap` 补 `active: '冲撞/连发'`。确认多 Boss 标签 `labels.ts` 已按 Map id 循环支持（检查 `project(b.x, 6.6, b.z)` 两只接近重叠时可把高度按 boss index 微调 `6.6 + idx * 1.5` 避免两只数字叠在一起，小改进顺手做并浏览器截图确认）。

- [ ] **Step 3: 全量检查、浏览器试玩与合并 PR1**

Run: `npm run lint && npm run test && npm run build` → 全绿。
启动本地 Vite（新端口如 5201 避免与残留冲突）用 chrome-devtools MCP 隔离上下文真实点击「开始战斗」，用动态 `import('/src/sim/ai.ts')` 或手动摆位触发双 Boss 或新 kind Boss 画面截图肉眼确认 2 只 Boss 血条、预警红道与火池/冰面圆盘显示正常，且无 console 报错。`CHANGELOG.md` `[Unreleased]` 写新增五类 Boss 条目。
Commit → push → `gh pr create` → 等 CI 绿（循环等 checks 注册后再 `--watch`）→ `gh pr merge --squash --delete-branch` → `git checkout main && git pull origin main`。

---

### Task 4: 红兵兵种守恒合成与权重桶（`squad.ts`）

**Files:**
- Modify: `src/sim/systems/squad.ts`
- Test: `tests/red-kinds-conservation.test.ts`（新建）

**Interfaces:**
- Consumes: `RED_KIND`、`RedKindCode`、`redKindKey`（Task 1）、`BALANCE.redKinds`（`hpMul` 全正整数：melee 1、shield 2、rusher 1、thrower 1）。
- Produces:
  - `maxRedHp(tier: number, cfg: BalanceConfig, rkind: RedKindCode = RED_KIND.melee): number`（Task 1 已定义）：`cfg.red.baseHp * hpMul(rkind) * tierFactor(tier, K)`。
  - `redEquivalent(world: World): number`：`Σ tierFactor(rtier[i]) * hpMulOf(world.rkind[i])`（表示该池红兵折算成一级 melee 红兵 HP 当量的值，与下方预算投放严格对账）。
  - `RedUnitRecord` 增加 `count: number`（桶内权重份数）；`collectRed`/`writeRed`/`reduceRed` 改造与蓝兵同款的**带权重记录 + base-K 逐级进位算术压缩**（复用思想或抽公共内部函数，不复制出两套易漂移的进位逻辑），且**桶键为 `rkind * 1024 + tier`**（同一桶内保证同 `rkind` 同 `tier`；桶键解析回 `rkind = Math.floor(key / 1024)`、`tier = key % 1024`，`tier` 上限 <1024 自然满足，或者更稳妥用字符串 key `${rkind}:${tier}`？**用 `rkind * 4096 + tier` 整数键并在注释说明 tier <4096 约定，或直接 Map<string,...>——红兵桶数极少（≤ 4兵种 × ~20tier = 80 桶），直接用字符串 `${rkind}:${tier}` 最直观绝无位宽假设！选定字符串桶键 `${rkind}:${tier}`，解析用 `split(':').map(Number)`）。合并时：新 `hpRatio` 按 `count` 加权平均，新 `rslow` 取参与记录最大值，`rkind` 不变、`rtier` 为合并后 tier，`writeRed` 按 `count` 展开写 `rkind` 与 `rslow`（`rslow` 数组值取整到浮点一致）。
  - `spawnRedGroupBudget(world, cx, cz, budget, cols, spacing, activationRange, engaged, rkind: RedKindCode = RED_KIND.melee): void`（第 9 参可选默认 melee 保持旧调用不破）：计算 `hpMul = cfg.redKinds[redKindKey(rkind)].hpMul`，`tierBudget = Math.floor(budget / hpMul)`（调用方保证 `budget % hpMul === 0`，若有余数则余数折算为 `tier=1` 补足对应等价——更简单严格：**当 `budget % hpMul !== 0` 时把 `budget` 减去余数 `rem` 拆 `tierBudget`，剩余 `rem` 个当量不足一只该兵种 Lv1 的血量，为保证 `redEquivalent` 仍精确等于输入 `budget`，余数部分用 `melee` 补足？不行跨兵种对账乱。直接规定函数契约：`budget` 必须为 `hpMul` 整数倍，非整数倍时自动向下对齐并在文档/注释注明调用方先对齐（测试只对齐后的预算断言精确守恒）**，本 Task 同时对非整倍数做防御不崩溃）。对 `tierBudget` 调 `distributeBudgetCanonical` 生成对应 `tier` 且 `rkind` 为该兵种的记录加入桶，做超编守恒收敛后写回。
  - `spawnRedGroupExact`（World 的 `spawnRedGroup` 默认 Lv1 精确只数语义不变）默认 `rkind = melee` 并写 `rslow = 0`；支持 `spawnRedGroup` 第 8 个可选参数 `rkind: RedKindCode = RED_KIND.melee` 方便测试指定兵种（World 方法同步加末尾可选参）。
  - `compactReds` 已支持 `rkind/rslow`（Task 1 做），这里验证 `reduceRed` 后 `rslow` 与 `rkind` 不丢。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/red-kinds-conservation.test.ts`：
1. `spawnRedGroupBudget(w, 0, 10, 100, 6, 0.6, 30, false, RED_KIND.shield)`（100 为偶数整除 hpMul=2）：刷完未战斗时 `redEquivalent(w)` 精确为 `100`（每兵 `rhp === rmaxhp` 且 `rmaxhp` 等于 `maxRedHp(rtier, cfg, RED_KIND.shield)`，所有兵 `rkind === RED_KIND.shield`）；若 100 换 melee 刷，当量也精确为 `100`。
2. 多兵种并发合并守恒：分 12 组交替刷 `budget = 200` 的 shield 与 `budget = 100` 的 melee（`redSlotCap` 设小如 `20` 强制超编合并），断言 `redCount <= 20` 且 `redEquivalent(w)` 精确等于累计总预算 `12 组之和`；任意两个同存槽位若 `rkind` 或 `tier` 不同不检查，但断言合并后存活兵所有 `rkind` 均为合法枚举值 0..3，且从未把 shield 的 tier 合到 melee 头上（用两组不同颜色可分辨方式：分别刷盾兵大预算后单独 melee 少量兵并手工 `enforceRedSlotCap` 触发超编，断言盾兵合并后 `rkind` 仍全为 shield）。
3. 大预算红兵合并复杂度：`spawnRedGroupBudget` 一次刷 `budget = 10_000_000`（melee 和 shield 各测一次，shield 传偶数如 `10_000_000`）耗时 `< 50ms`（Vitest `it` timeout 设 20000ms），`redEquivalent` 精确等于输入 budget，`redCount <= redSlotCap`。
4. `rslow` 与 `rkind` 在 `compactReds` 和超编合并后保留：设置部分红兵 `rslow = 1.5` 并触发合并，合并后同 tier 兵 `rslow` 为参与最大值的合理值且没有 `NaN`。

Run: `npx vitest run tests/red-kinds-conservation.test.ts` → FAIL。

- [ ] **Step 2: 实现 `squad.ts` 红兵权重桶与兵种预算**

写回 `World` 平行数组时把 `rslow` 一并写回。确保 `spawnRedGroupExact` 调用内部精确生成路径时也写 `rkind` 与 `rslow = 0`。现有 `tests/squad-conservation.test.ts` 与 `squad-base.test.ts` 默认 melee 行为保持不变并跑通。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 实现按兵种隔离的红兵预算守恒与权重桶合并"`

---

### Task 5: 盾/冲/投矛行为、敌方红矛投射物与红兵减速（`rslow`）

**Files:**
- Create: `src/sim/systems/enemyShots.ts`
- Modify: `src/sim/systems/combat.ts`
- Modify: `src/sim/world.ts`（`tick` 接入 `updateEnemyShots`）
- Test: `tests/enemy-kinds.test.ts`（新建）

**Interfaces:**
- Consumes: `RED_KIND`、`redKindKey`、Task 4 的 `rkind/rslow` 槽位支持、`World.enemyShots` SoA 字段与 `compactEnemyShots`、`edmg`。
- Produces:
  - `spawnEnemyShot(world: World, x: number, z: number, vx: number, vz: number, damage: number): boolean`（池满 `enemyShotCount >= limits.maxEnemyShots` 返回 false 不写；否则写入第 `enemyShotCount++` 项 `ex/ez/evx/evz/eage=0/edmg=damage` 返回 true）。
  - `updateEnemyShots(dt: number, world: World): void`：每颗投射物线段 `(x0,z0)→(x1,z1)`：
    1. 先求与所有 `alive` 石柱 AABB 的最小 `t` 记为 `pillarT`（若石柱命中则投射物被挡下消失、**不扣石柱 HP**）；
    2. 对所有未死蓝兵（`bhp > 0`）圆（半径 `cfg.red.enemyShotHitRadius`）求交，取最小 `t`；若蓝兵 `tBlue` 存在且（无 `pillarT` 或 `tBlue <= pillarT`），命中该蓝兵：扣 `bhp -= edmg`、不调用 `recordDamage()`、若死计入 `stats.hazardLostPower += K^(btier-1)` 与 `stats.hazardLostCount++` 并发 `mobDie` 蓝兵事件（蓝死也可发粒子事件，数量受单发限制自然不多；压缩 `compactBlues`），投射物消失；否则若被石柱挡住或被标记消失则消失；若 `eage += dt >= cfg.red.enemyShotLife` 也消失。用 `compactEnemyShots` 一次性压紧投射物池。
  - `World.tick` 调用顺序：`movement → gates → updateCombat → updateEnemyShots → updateBosses → updateHazards → updateSegments → flushTickDamage → defeat 判定`（所有子步前检查 `phase === 'playing'`，一旦 `blueCount <= 0` 后续伤害循环不崩）。
  - `combat.ts` 兵种与减速：
    - `updateRedMovement`：`rkind === thrower` 时若已激活（激活规则同其它兵 `rengaged`）：距锚点距离 `dist > cfg.red.throwerStopRange` 向锚点靠近（速度 `red.speed * thrower.speedMul`）；`dist < cfg.red.throwerRetreatDist` 时向远离玩家方向以 `red.speed * cfg.red.throwerRetreatSpeedMul` 后退，且不越过 `rhomeZ + cfg.red.throwLeash`（后方上限）与 `rhomeZ - guardLeash`、横向夹路面 `[minX+0.3, maxX-0.3]`；中间距离段原地停住准备投掷。其它兵种正常追踪，`rusher` 在 `rengaged === 1` 时速度乘 `rusher.speedMul`（驻守未激活不加速），所有兵种 `rslow[i] > 0` 时移动步长再乘 `cfg.weaponKinds.ice.slowMul`（减速与兵种速度叠乘）。
    - `updateMelee`：红兵攻击循环**跳过 `rkind === thrower` 的红兵**（投矛兵不近战出手）；投矛兵 `rcool` 作投掷冷却用——为避免与近战共用混乱，投矛兵的 `rcool` 专用于投掷倒计时（`updateRedMovement` 或 `updateEnemyShots` 里给投矛兵 `rcool -= dt`，到 `<= 0` 且激活、距锚点 `<= cfg.red.throwRange` 时投掷一支朝当前最近蓝兵位置 `(bx, bz)` 解算方向的投射物，`rcool = cfg.red.throwInterval`；近战循环跳过 `thrower` 因此不会乱动它的 `rcool`）。蓝兵近战反击循环保持不变（贴身可反击投矛兵）。
    - `rslow` 每 tick 在 `updateRedMovement` 开头对所有存活红兵递减 `rslow[i] = Math.max(0, rslow[i] - dt)`；`rslow > 0` 的红兵近战 `rcool` 递减速度乘 `ice.slowMeleeMul`（或直接用 `rcool -= dt * (rslow > 0 ? ice.slowMeleeMul : 1)`）。
    - 盾兵挡箭：`updateArrows` 命中 `hitKind === 1`（红兵）时，若 `world.rkind[r] === RED_KIND.shield` 则对该红兵造成 `dmg * cfg.redKinds.shield.arrowTakenMul`（近战蓝兵反击 `updateMelee` 不乘此系数——正常近战伤害）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/enemy-kinds.test.ts`：
1. 盾兵中箭减伤：同距离同列各放 1 只 melee 与 1 只 shield（分开两局对照）挨一发同 `admg` 的箭，`shield` 实际掉的 HP 是 `melee` 的 `arrowTakenMul`（约 0.55）；蓝兵贴身近战反击盾兵伤害不减。
2. 冲锋兵更快：同距离激活两只 rusher 与 melee（`rkind` 分别设为 `rusher` 与 `melee`，`rengaged=1`），跑 1 秒 rusher 朝锚点移动距离显著大于 melee；`rslow` 设为正值后两者都变慢。
3. 投矛兵保持距离且投出可见红矛：放投矛兵距锚点 12 单位，跑 3 秒，`world.enemyShotCount` 曾出现 > 0（或统计期间投出过 `spawnEnemyShot` 事件——直接断言过程中 `enemyShotCount` 峰值 > 0 且投矛兵未贴到 `meleeRange` 内近战打人），且投矛兵在 `updateMelee` 中不主动近战扣蓝兵 HP（隔开无投射物直接命中的测试场景用 `enemyShotDamageBase` 临时设 0 验证近战不扣血）。
4. 红矛可被横移躲开且会被石柱挡住：`spawnEnemyShot` 直接生成一颗朝 `(0, 0)` 飞的投射物（`vx=0, vz=-15` 从 `(0, 10)` 发出）：
   - 蓝兵钉在 `(0,0)` 不动 → 命中掉 `edmg` 血；
   - 蓝兵钉在 `(3,0)` 横移让开（或原本就在 `(3,0)`）→ 不掉血、投射物寿尽消失；
   - 蓝兵在 `(0,0)`、中间 `(0,5)` 放一根存活石柱 → 红矛撞柱消失，蓝兵不掉血且石柱 `hp` 不变。
5. `updateEnemyShots` 杀死的蓝兵不污染 `getRecentDps()`（输出 DPS 仍为 0）。

Run: `npx vitest run tests/enemy-kinds.test.ts` → FAIL。

- [ ] **Step 2: 实现 `enemyShots.ts` 与 `combat.ts` 兵种分支**

注意 `compactBlues` 在 `updateEnemyShots` 中死亡发生时只压紧一次（先标记 `deadBlueScratch` 数组或局部临时 Uint8Array，循环完统一 `compactBlues`），避免在遍历蓝兵下标时边杀边错位。`World.clearCombatField` 已有清 `enemyShotCount`。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 实现盾兵减伤冲锋加速与投矛兵远程红矛投射物"`

---

### Task 6: 四弹种武器门、命中特效与子弹/兵种视觉升级

**Files:**
- Modify: `src/sim/systems/gates.ts`（武器门切弹种与 `gateLabel` 弹种标签）
- Modify: `src/sim/systems/combat.ts`（射击写 `akind/atier/apierce` 与弹种伤害倍率；命中溅射/减速/穿透与 `arrowHit` 事件）
- Modify: `src/render/geometryFactory.ts`（`projectileColor(kind, tier)`、`createRedSoldierGeometry(kind)`）
- Modify: `src/render/GameRenderer.ts`（4 个红兵 InstancedMesh 替换原单个 `redMesh`、enemyShotMesh、arrowMesh 逐实例颜色与缩放、弹种色命中粒子、武器门按弹种配色、arrowHit 消费）
- Modify: `src/ui/hud.ts`（左上副行显示弹种中文名 + `Lv` + 详情「陷阱/飞矛损失」行）
- Modify: `src/sim/ai.ts`（确保在 Task 10 升级危险 AI 前不因 `weaponKind` 或新 Boss `active` 状态报错/死循环；`stateMap` 若引用补齐）
- Test: `tests/projectile-kinds.test.ts`（新建）、`tests/render-factory.test.ts`（补 `projectileColor` 区分断言）

**Interfaces:**
- Consumes: `PROJECTILE_CODE`、`PROJECTILE_FROM_CODE`、`ProjectileKind`、`BALANCE.weaponKinds`（Task 1），`akind/atier/apierce`（Task 1）。
- Produces:
  - `gateLabel`：当 `kind === 'weapon'` 时按 `projectileKind ?? 'arrow'` 输出 `弓+N`、`烈焰+N`、`寒冰+N`、`穿透+N`（不带 `projectileKind` 的旧武器门测试断言若写 `武器+1` 需在本 Task 同步更新该旧测试期望为 `弓+1`，ledger 记录该标签升级）。
  - `gates.ts` 武器门结算：`world.weaponLevel += gain`；若 `g.projectileKind` 已定义（`!== undefined`）则 `world.weaponKind = g.projectileKind`；若 `undefined` 则保持当前弹种不变。`gate` 事件的 `kind` 仍为 `'weapon'`。
  - `updateBlueShooting`：每支箭写 `admg = archer.damage * tierFactor(btier) * weapon.damageMul^w * weaponKinds[kind].damageMul`（注意：`admg` 已乘弹种 `damageMul`，后续命中结算直接用 `admg` 不重复乘），`akind[k] = PROJECTILE_CODE[world.weaponKind]`、`atier[k] = world.btier[i] || 1`、`apierce[k] = world.weaponKind === 'pierce' ? weaponKinds.pierce.pierceMaxTargets - 1 : 0`。`weapon.damageMul`（原武器升级乘区 1.25^w）与 `weaponKinds` 的子倍率是两层不同配置，保留原武器等级乘区。
  - `updateArrows` 命中红兵/ Boss/石柱后按 `PROJECTILE_FROM_CODE[world.akind[a]]` 分支（用局部 `kindCode` 分支 switch 更快）：
    - 主目标正常结算 `dmg`（盾兵箭减伤已在 Task 5 处理；穿透箭打盾兵同样享受盾减伤）。
    - `fire`：若主目标是红兵（`hitKind === 1`），遍历其它红兵 `r2 !== hitIndex && !deadRed[r2] && rhp > 0`，距离主目标死前位置 `(hitX, hitZ)` ≤ `splashRadius` 的扣 `dmg * splashRatio`（**注意主目标 `rhp` 已扣过直接伤害，遍历排除 `r2 === hitIndex`**，溅射杀死的红兵也计入 `stats.redKilled` 并发 `mobDie` 红兵事件与 `recordDamage(actual)`），不连锁触发新溅射。非穿透消失。
    - `ice`：若 `hitKind === 1` 给 `world.rslow[hitIndex] = weaponKinds.ice.slowDuration`。非穿透消失。
    - `pierce`：命中即消耗 1 次机会（本支箭已有 `apierce` = 剩余额外穿透次数）。若 `apierce > 0`：`apierce--`，并把箭坐标推到目标背面外侧（圆目标沿 `(vx,vz)` 单位方向前进 `(radius*2 + 0.06)`；石柱沿方向前进 `pillar.depth + 0.12` 或推到 AABB 背面外侧 +0.06），**本次循环继续下一支箭（`continue`）不再做寿命判断以外的处理**；若 `apierce === 0` 则 `deadArrow = 1`。
    - `arrowHit` 事件：每次命中目标推一条 `{ type: 'arrowHit', x: 命中点x, z: 命中点z, kind }` 到 `world.events`，但**每个 tick 累计发出的 `arrowHit` 不超过 12 条**（计数器在 `updateArrows` 开头设 0）。
  - `projectileColor(kind: ProjectileKind, tier: number): number`（`geometryFactory.ts` 纯函数）：
    - 基础色：`arrow → 0x9fdcff`（亮天蓝白）、`fire → 0xff6426`、`ice → 0x4de3ff`、`pierce → 0xc06bff`；`tier > 1` 时通过把 `THREE.Color` lerp 向亮色（如白/金）或调 HSL 明度实现随 tier 递增更亮更偏金的平滑梯度（纯函数返回 hex number，测试断言 4 个弹种在 tier=1 时颜色互不相同，且同弹种 tier 5 的亮度 `getHSL().l` 大于 tier 1）。
  - `createRedSoldierGeometry(kind: RedKindCode = RED_KIND.melee): THREE.BufferGeometry`：
    - melee：复用现有红兵几何拼装（抽成 `createRedSoldierGeometry(RED_KIND.melee)` 与旧 `createSoldierGeometry('red')` 兼容——保留旧函数签名不变做委托或并存）。
    - shield：宽身盒 + 前方（`z` 正方向侧还是 `-z` 侧？红兵面朝玩家即 `-Z` 方向——现有红兵 `dummy.rotation.set(0, Math.PI, 0)` 绕 Y 转 π 所以模型局部 `+Z` 朝前对应玩家！确认 `GameRenderer` 里红兵 `rotation.y = Math.PI` → 局部 `+Z` 旋转后指向世界 `-Z`（玩家方向），所以盾牌放在局部 `z = +0.25` 处面朝玩家！）放大盾牌盒 `BoxGeometry(0.62, 0.72, 0.1)` 置于身前，一眼认出盾兵。
    - rusher：尖锥大帽/前倾身体 + 较长矛尖锥向前。
    - thrower：圆筒帽 + 高举斜出的长矛。
  - `GameRenderer` 改造：
    - 删除原单一 `this.redMesh`，换成 `redMeshes: Record<RedKindCode 对应键, THREE.InstancedMesh>`（或长度为 4 的 `redMeshes: THREE.InstancedMesh[]` 按下标 `rkind` 直接索引最方便：`private readonly redMeshes: THREE.InstancedMesh[]` 按 `RED_KIND.melee..thrower` 顺序建 4 个 InstancedMesh，每个容量 `BALANCE.limits.redSlotCap`，材质白基底，共 4 个 draw call）。每帧先把 4 个 `mesh.count = 0`，遍历 `i < world.redCount` 得 `k = world.rkind[i]`，往第 `k` 个 Mesh 的 `slot = mesh.count++` 写矩阵（`tierVisualScale`）与颜色（`rslow[i] > 0` 用冰蓝色 `0x7fe8ff` 覆盖，否则 `redTierColor(rtier)`），最后 4 个 Mesh 各自 `instanceMatrix.needsUpdate = true` 与 `instanceColor.needsUpdate = true`。`resetVisuals`/`dispose` 同步处理这 4 个 Mesh。
    - 新增 `enemyShotMesh`（`BoxGeometry(0.16, 0.16, 0.85)` 红色/橙色 MeshBasic）容量 `maxEnemyShots`，每帧遍历 `enemyShotCount` 写位置与朝向（`atan2(evz, evx)` 或保持朝向速度向量：`dummy.rotation.set(0, Math.atan2(world.evx[a], world.evz[a]), 0)` 与蓝箭同公式）后更新矩阵。
    - `arrowMesh` 每帧按 `PROJECTILE_FROM_CODE[world.akind[i]]` 调 `projectileColor(kind, world.atier[i])` 写 `setColorAt`，缩放按 `atier` 与 `pierce` 加长加粗（如长度 `1 + 0.1*(tier-1)`、宽度 `1 + 0.08*(tier-1)`，`pierce` 宽度再 ×1.4）；设 `instanceColor.needsUpdate = true`。
    - `consumeEvents` 处理 `'arrowHit'`（喷 3 颗 `projectileColor(ev.kind, 1)` 色小火花，小速度短寿命）与 `'meteorBurst'`（喷 24 颗橙红/石色粒子 + 光圈 + 轻震屏）；武器门 `syncGates` 牌体颜色按 `projectileKind` 映射（arrow `0x1591ff`、fire `0xf05a28`、ice `0x27b8f0`、pierce `0x8b46d9` 或紫金色 `0xb8860b` 配金字）且 `makeGateTexture` 颜色 key 传对应配色键避免纹理错配。
  - `hud.ts`：`peakEl` 显示弹种中文简称（导出纯函数 `projectileShortName(kind: ProjectileKind): string` 在 `format.ts`：`'弓' | '烈焰' | '寒冰' | '穿透'`）+ ` Lv.${weaponLevel}`，如 `模型 24/160 · 烈焰 Lv.5`；详细区 entries 增加一行 `hazardLost`（标签 `地形/飞矛损失` 显示 `formatPower(world.stats.hazardLostPower)`）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/projectile-kinds.test.ts`：
1. `gateLabel` 四种弹种标签分别为 `弓+1`、`烈焰+1`、`寒冰+1`、`穿透+1`（并同步改 `tests/gates-weapon.test.ts` 旧 `武器+1` 断言为新标签，先跑 RED 确认新断言失败）。
2. 切弹种不掉等级与 undefined 保持：先吃 `projectileKind:'fire'` 的 `value:2` 门 → `weaponKind==='fire'`、`weaponLevel===2`；再吃显式 `projectileKind:'ice'` 门 → 变 `'ice'` 且等级再加；再吃无 `projectileKind` 武器门 → 等级加但 `weaponKind` 仍为 `'ice'`；再吃显式 `'arrow'` 门 → 切回普通弓。
3. **在飞箭锁定弹种**：`weaponKind = 'fire'` 射出一支箭后把 `world.weaponKind` 改成 `'ice'`，该在飞箭仍按 fire 结算溅射（可用 `akind` 直接断言或在命中时验证溅射发生而冰减速没发生）。
4. **烈焰溅射不伤主目标两次（Review Focus #3）**：放一只厚血主红兵 `rhp=100` 在 `(0, 10)`，旁边 `(0.8, 10)` 放一只次红兵 `rhp=100`；用 1 支箭命中主目标后断言主目标只减少 `admg`（没被溅射重复扣），次红兵减少 `admg * splashRatio`（且 `getRecentDps` 包含溅射伤害）。距离远的第三只不受伤。
5. **寒冰减速与恢复**：ice 箭命中红兵后 `rslow > 0`、移动变慢；继续模拟超过 `slowDuration` 且不再被射中（设 `bcool` 很大）后 `rslow` 归零速度恢复。
6. **穿透箭不穿重复打同一目标（Review Focus #3）**：穿透等级拉满设 `pierceMaxTargets = 3`，放两只厚血红兵一前一后同列 `(0, 6)` 与 `(0, 10)`（隔开足够远或近），发射 1 支 `akind` 为 pierce 的箭：跑足够 tick 后第一只和第二只各只被这支箭扣一次血（用关射击只发 1 支箭的方式：`w.bcool[0]=0` 射出后立即 `fireInterval=9999`），若第一只没死则其 HP 只减少单箭伤害 1 次而不是每 tick 连续扣；同时断言第二只也受到了伤害（穿透成功）。再测 `pierceMaxTargets = 1` 时第一只挨打后箭消失打不到第二只。
7. `projectileColor` 四种弹种互不相同且高兵阶亮度更高。

Run: `npx vitest run tests/projectile-kinds.test.ts tests/render-factory.test.ts` → FAIL。

- [ ] **Step 2: 实现弹种逻辑与渲染**

穿透箭位置推进务必保证下一 tick 线段起点已在目标碰撞体外（圆目标推到 `t` 交点处再沿飞行方向前进 `2*hitRadius + 0.08`，石柱推到交点后沿飞行方向前进 `pillar.depth + 0.2` 稳妥越过整块石柱厚度，注释写明穿透箭越过该柱本体只结算一次）。溅射遍历红兵时 `recordDamage` 按 `Math.min(rhp[r2], splashDmg)` 累加避免虚报溢出伤害。改完跑全套测试更新 `tests/gates-weapon.test.ts` 中受新标签影响的旧断言。

- [ ] **Step 3: 浏览器实测（4 兵种、弹种子弹颜色、红矛飞行）并合并 PR2**

`npm run lint && npm run test && npm run build` 全绿后启动本地 Vite，在 chrome-devtools 隔离上下文开页实测：使用真实点击进游戏，通过游戏接口在 dev 下构造或自然推进到含盾兵/投矛兵和火/冰弹种的画面，截图确认：4 种红兵外观可区分、红矛为红色投射物可见、火/冰/穿透箭颜色与粗细不同、武器门牌文字颜色对应，且无 JS 报错。更新 `CHANGELOG.md` `[Unreleased]`。
Commit → push → PR → CI 绿 → Squash 合并 → 回最新 `main`。

---

### Task 7: `SegmentDef` 定稿与四类段状态机（PR3）

从最新 `main` 切分支 `feat/themes-endless-mode`。

**Files:**
- Modify: `src/sim/types.ts`（`SegmentDef` 改为必填 `kind: SegmentKind; endZ: number; bosses: BossSpawnDef[]` 并删除旧 `boss` 字段）
- Modify: `src/sim/systems/segments.ts`（重写段状态机与 `ensureSegmentLoaded`）
- Modify: `src/sim/world.ts`（新增 `ensureSegmentPlan(index: number): SegmentDef | undefined` 方法供段状态机取计划；本 Task 无尽生成分支可先在 Task 9 补实现，但方法签名先定义，关卡模式直接返回 `this.level.segments[index-1]`）
- Modify: `src/sim/levelGen.ts`（先适配返回带 `kind/bosses/endZ` 的新 `SegmentDef` 让 tsc 过，Task 8 再写主题模板池）
- Modify: `src/ui/hud.ts`（`world.level.segments.length` 继续作分母兼容）
- Test: `tests/segment-types.test.ts`（新建）、更新 `tests/boss-segments.test.ts` 中手工构造 `makeSegment` 的 `SegmentDef` 字面量

**Interfaces:**
- Consumes: `SegmentKind`、`BossSpawnDef`、`clearCombatField`（World 方法）、`generateLevelConfig`（Task 8 扩展签名）。
- Produces:
  - `SegmentDef` 最终形状：`{ kind: SegmentKind; index: number; zStart: number; endZ: number; bossTriggerZ: number; playerHoldZ: number; gates: GateDef[]; pillars: PillarDef[]; mobs: MobGroupDef[]; bosses: BossSpawnDef[]; slamDamage: number }`。
  - `World.ensureSegmentPlan(index: number): SegmentDef | undefined`（方法）：若 `index < 1` 返回 undefined；若 `this.runMode === 'endless'`：当 `this.level.segments.length < index` 时调用 `levelGen` 的 `generateEndlessSegment(index, this.levelSeedValue, this.curve, this.config)` 并 `this.level.segments.push(seg)`（若已存在直接复用不重复 push），返回 `this.level.segments[index - 1]`；若 `this.runMode === 'levels'`：直接返回 `this.level.segments[index - 1]`。`segments.ts` 顶部通过 `world.ensureSegmentPlan(world.currentSegment)` 取当前段（若 undefined 保持现有安全返回不动）。
  - `segments.ts` 状态机规则（严格按 Spec §5.2）：
    - `compactBehind` 只在非 intermission 或门柱清理需要时照旧（保持门柱不堆积）。
    - `approach`：`anchorHoldZ = null`；若 `seg.bosses.length > 0` 且 `world.anchorZ >= seg.bossTriggerZ` → `spawnSegmentBosses(world, seg)`（内部只调 `world.spawnBoss` 入列 `seg.bosses` 全部项 + 生成各自 `escort` melee 护卫，注意 `world.spawnBoss` 第 6 参传 `spawn.reinforceBudget`、第 7 参传 `spawn.kind`、第 8 参传 `spawn.initialDelay ?? 0`）→ `segmentPhase = 'boss'`、`anchorHoldZ = seg.playerHoldZ`、`anchorZ = Math.min(anchorZ, seg.playerHoldZ)`。若 `seg.bosses.length === 0` 且 `world.anchorZ >= seg.endZ` → `world.clearCombatField()` → `segmentPhase = 'intermission'`、`segmentTimer = config.segment.intermissionSeconds`、`anchorHoldZ = null`。
    - `boss`：保持 `anchorHoldZ` 停线；当 `world.bosses.length === 0` → `world.clearCombatField()` → 若 `world.runMode === 'levels' && world.currentSegment >= world.level.segments.length` → `phase = 'victory'` 并发 `gameOver(true)`（前提 `blueCount > 0`）；否则进 `intermission`（`timer = intermissionSeconds`、`anchorHoldZ = null`）。**无尽模式即使 Boss 全灭也永远只进 `intermission` 不判 victory**。
    - `intermission`：`anchorHoldZ = null`；只 `segmentTimer -= dt`，到 `<= 0` 时 `currentSegment += 1`、`const next = world.ensureSegmentPlan(world.currentSegment)`、若 `next` 存在则 `world.loadSegmentContent(next)`、置 `segmentPhase = 'approach'`（若没有 next 则停住保持 approach 不再刷）。`loadSegmentContent` 不变（只实例化 gates/pillars/mobs，mobs 在 Task 8 按 `m.rkind` 传入 `spawnRedGroupBudget` 第 9 参！**本 Task 顺便把 `loadSegmentContent` 的 `spawnRedGroupBudget` 调用第 9 参改为 `m.rkind ?? RED_KIND.melee`**）。
    - Boss 击杀计数已在 `combat.ts` `cleanupDeadBosses` 里逐只加（Task 3 完成），`segments.ts` 不做任何加数。

- [ ] **Step 1: 先更新测试辅助构造并写新失败测试（RED）**

更新 `tests/boss-segments.test.ts` 的 `makeSegment` 返回完整新 `SegmentDef`（`kind: 'boss'`、`endZ = bossTriggerZ`、`bosses: [{ kind:'hammer', x:0, z:bossTriggerZ+14, hp, escort, reinforceBudget: 0 }]`，并把原引用 `seg.boss.hp` 等改为 `seg.bosses[0]`）；补旧测试里写 `bossTriggerZ`/`endZ` 的自定义赋值同步。
新建 `tests/segment-types.test.ts`：
1. `supply`（`bosses: []`, `endZ = zStart + 40`）：玩家自动推进到 `anchorZ >= endZ` 后进入 `intermission` 且清掉残余红兵与红矛与 hazards（事先往 `world.hazards` 放 1 个火池、`enemyShotCount` 塞 1 支验证被清空）；计时结束后进入下一段且**下一段首门位置 `z` 大于切换瞬间玩家 `anchorZ`（验证 Review Focus：整备推进后下一段内容刷在玩家前方而不是背后）**。
2. `boss` 段两 Boss 全灭前不结束、全灭后清 hazards 进 `intermission`；末段 Boss 段全灭且蓝兵存活才 victory（关卡模式）。
3. `runMode: 'endless'` 下：末段（任意段）Boss 全灭也只进 `intermission` 继续推进下一段、永不判 victory；推进到远超初始 `level.segments.length` 的段号（如 10 段）时 `world.ensureSegmentPlan` 已被调用扩展段计划数组（Task 9 前先 mock 或允许 `ensureSegmentPlan` 在无尽模式暂用关卡模式 fallback 生成器占位？为纯 TDD：本 Task 在 `World.ensureSegmentPlan` 里无尽分支先通过传入或默认 `generateEndlessSegment`——把 `generateEndlessSegment` 的最小骨架签名在 Task 7 定义并本 Task 给出简易实现，Task 9 再完善权重与里程碑规则写测试扩充！这样无跨 Task 占位返工，测试只断言无限追加段且 `zStart` 连续 `(s-1)*L`）。
4. `loadSegmentContent` 传入 `mobs` 带 `rkind: RED_KIND.shield` 时生成的红兵 `rkind` 全为 `shield`（锁 Task 4/7 第 9 参接通）。

Run: `npx vitest run tests/segment-types.test.ts tests/boss-segments.test.ts` → FAIL。

- [ ] **Step 2: 实现段状态机、`ensureSegmentPlan` 与 `generateEndlessSegment` 签名骨架**

`generateEndlessSegment(index: number, baseSeed: number, curve: LevelCurveConfig, config?: BalanceConfig): SegmentDef` 本 Task 实现基础确定性版本（`zStart = (index-1) * curve.endlessSegmentLength`，`L` 与关卡段长统一设 `curve.segmentLength = 110`、`bossEngageOffset = 22` 检查是否需改配置值：若改 `curve.segmentLength` 会影响现有 `level-gen.test.ts` 偏移假设，检查现有测试只断言 `p.z < bossTriggerZ - margin` 和 `g.z` 在 `[zStart, bossTriggerZ)`，当前偏移 `micro` 16..37、choice 46/58/70、bossTriggerZ 若 L=110 & offset 22 则为 88，均满足！改 L=110、offset=22 并把 `weaponSlots`/`mob` 偏移核对 `< 83` 内即可）；Task 9 再写全它的权重/里程碑测试驱动细节。`World.ensureSegmentPlan` 无尽分支调用它并 push。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 重构四类段状态机并支持无 Boss 段与无尽段衔接"`

---

### Task 8: 六类关卡主题、段模板池与 Boss 数量/组合生成器

**Files:**
- Modify: `src/config/levels.ts`（`LevelTheme` 接口、`LEVEL_THEMES` 六个主题、`LevelCurveConfig` 扩充 Boss 生成/无尽参数与 `segmentLength=110`/`bossEngageOffset=22` 校准）
- Modify: `src/sim/levelGen.ts`（`themeForLevel`、`generateLevelConfig` 按主题生成段模板与多 Boss/兵种比例/可变段数；`splitIntegerBudget` 保留导出复用）
- Test: `tests/level-themes.test.ts`（新建）、更新 `tests/level-gen.test.ts` 兼容字段

**Interfaces:**
- Consumes: `SegmentKind`、`BossKind`、`RedKindCode` 及 `RED_KIND`、`ProjectileKind`、`splitIntegerBudget`。
- Produces:
  - `LevelTheme` 字段：
    - `id: string; name: string; description: string;`
    - `minSegments: number; maxSegments: number;`
    - `segmentWeights: Record<SegmentKind, number>`（`'supply' | 'ambush' | 'boss' | 'elite'`）；
    - `bossWeights: Record<BossKind, number>`（5 种 Boss 权重）；
    - `redKindWeights: { melee: number; shield: number; rusher: number; thrower: number }`；
    - `singleBossChance: number`（`boss` 段抽 1 只概率，2 只概率为 `1 - singleBossChance`）；
    - `distinctKindBias: number`（2 Boss 时不同 kind 权重乘数，默认 2.0）；
    - `mulChance: number`（抉择门排出现乘法门概率）；
    - `weaponKinds: ProjectileKind[]`（本主题弹种武器池，生成器循环或随机从中抽弹种给武器门显式写 `projectileKind`）。
  - `LEVEL_THEMES` 6 项（顺序固定）：
    1. `intro`（第 1 关教学：`bossWeights` 几乎全 hammer 如 `{hammer: 10, charger: 0, burn: 0, freeze: 0, meteor: 0}` 或留 0 权重不抽新 Boss 保证教学纯粹，`segmentWeights` 以 `ambush`/`boss` 为主少量 supply，`minSegments: 4, maxSegments: 4`（第 1 关固定 4 段便于新手稳定预期，也可 4..4；用户说每关只有 4 个小关单调——第 1 关保持 4 段教学，第 2–6 关及循环主题全部 4–6 或 5–7 随机段数），`redKindWeights` 以 melee 为主少量 shield，`weaponKinds: ['arrow']` 或含少量 arrow/fire——第 1 关 `weaponKinds: ['arrow']` 保持清爽，且第 1 关 Boss 强制全部 1 只）。
    2. `shieldCharge`「铁盾冲锋」：`minSegments: 4, maxSegments: 6`，`ambush` 权重高，`redKindWeights` shield/rusher 高，`bossWeights` hammer/charger 为主，`weaponKinds: ['arrow', 'pierce']`。
    3. `frost`「冰原冻土」：`freeze` Boss 权重最高，`weaponKinds: ['ice', 'arrow']`，段数 4–6。
    4. `ember`「烈焰灼土」：`burn` Boss 权重最高，`weaponKinds: ['fire', 'pierce']`，段数 4–6。
    5. `meteorVolley`「落石枪林」：`meteor` Boss 权重最高、`redKindWeights` thrower 高，`weaponKinds: ['pierce', 'ice']`，段数 4–6。
    6. `duo`「双雄争霸」：`elite` 段权重显著、`singleBossChance` 低（0.2）、Boss 5 池均衡，`weaponKinds: ['fire', 'ice', 'pierce', 'arrow']`，段数 5–7。
  - `themeForLevel(level: number, themes: LevelTheme[] = LEVEL_THEMES): LevelTheme`：第 1 关返回 `themes[0]`；`level >= 2` 返回 `themes[1 + ((level - 2) % (themes.length - 1))]`。
  - `LevelCurveConfig` 新增/调整：`dualBossHpMul`（0.72）、`eliteBossHpMul`（1.2）、`eliteReinforceMul`（1.2）、`endlessSegmentLength`（110）、`endlessGrowth`（1.26 初值）、`milestoneSegments`（6）、`themeSpanSegments`（4），并把 `segmentLength` 定为 `110`、`bossEngageOffset` 定为 `22`。
  - 生成公式与辅助纯函数（在 `levelGen.ts` 导出供测试）：
    - `bossSpawnHp(baseHp: number, kindMul: number, bossCount: number, isElite: boolean, curve: LevelCurveConfig): number` → `max(1, round(baseHp * kindMul * (bossCount===2 ? curve.dualBossHpMul : 1) * (isElite ? curve.eliteBossHpMul : 1)))`。
    - `splitBossShares(total: number, count: number): number[]`（正整数拆分：`base = floor(total/count)`，余数 `total - base*count` 依次分给前 `rem` 个 `+1`，保证 `Σ === total` 精确）。
    - Boss 类型权重抽取辅助 `pickWeightedKind<T extends string>(weights: Record<T, number>, rng: () => number): T`（纯确定性，总权重 ≤0 时取第一项）。
  - `generateLevelConfig(level, seed, curve)` 新流程：
    - 用布局种子流 `createRng(hashSeed(seed, 0xA11CE))`（新增内部 `hashCombine(a, b)` 纯函数导出在 `levelGen.ts` 供无尽也复用，避免直接用 `createRng(seed)` 让结构随机与种子低位模式简单相关）。
    - 主题 = `themeForLevel(lvl)`，`segCount = minSegments + floor(rng()*(maxSegments - minSegments + 1))`。
    - 每段 `s`（`zStart = (s-1)*curve.segmentLength`、`bossTriggerZ = zStart + curve.segmentLength - curve.bossEngageOffset`、`playerHoldZ = bossTriggerZ`、`endZ = bossTriggerZ`）：
      - 段 `kind`：前 `segCount - 1` 段按主题 `segmentWeights` 加权抽（第 1 关若抽不到 boss 也可，保证变化；第 1 关 supply 段也不超权重），**最后一段强制**：第 1 关为 `'boss'`（1 只重锤），其他关为 `'boss'` 或 `'elite'`（按主题权重在二里抽或固定 `'elite'` 对 duo 主题，其余非 duo 关底固定 `'boss'` 带随机 1–2 只）。
      - 门阵布局：所有门 `z` 严格在 `[zStart + 12, bossTriggerZ - 6]` 内（含微门链起始偏移适配新 `bossTriggerZ = zStart + 88`：微链 8 门间距 3.0 从 `zStart + 16` 到 `+37`、低血小柱在 `zStart + 10` 满足 `< bossTriggerZ - engageClearMargin(8)` 即 `< zStart+80`、高血柱 `zStart + 10` 后大奖门 `zStart + 22`；抉择排改为 3 排放 `zStart + 46, 58, 70`（用 `choiceRowStartOffset=46, choiceRowSpacing=12`，全部 `< zStart+82` 满足 `< bossTriggerZ - 5 = 83` ✓）；武器门位置 `[start-5=41, start+5=51, start+2*spacing-5=65]` 均不与门排重叠且 `< 83` ✓！正好和现有偏移兼容无需大改！）。`supply` 段：抉择排数 +1（在窗口允许范围内最多放 4 排间距稍密或增加武器门数量）且 `mulChance` 按主题提高 `+0.15` 封顶 0.7，`weaponGatesPerSegment` 增加 1–2 扇；非 Boss 段 `mobs` 红兵预算乘 `curve.supplyMobScale`（补配置默认 `0.15`，supply 用；ambush 用 `1.3` 伏击增强系数配置 `ambushMobMul` 默认 `1.25`）。
      - Boss 段/精英段 Boss 列表 `bosses: BossSpawnDef[]`：
        - 数量：`elite` 或关底 duo 强制 2；第 1 关强制 1；其他按 `rng() < theme.singleBossChance ? 1 : 2` 抽。
        - 类型：第 1 关全部 `'hammer'`；其他按 `theme.bossWeights` 抽第 1 只；若第 2 只需要抽，对 `bossWeights` 中 `kind !== 第1只kind` 的权重乘 `theme.distinctKindBias` 再抽（保证组合多样性）。
        - HP 用 `bossSpawnHp(bossHpFor(lvl, s, curve), bossKindHpMul(kind)（从 LEVEL_CURVE 新增 `bossKindHpMul: Record<BossKind, number>` 默认全 1）, bossCount, isElite, curve)`。
        - 总护卫预算 `escortTotal = round(totalRedBudget * curve.bossEscortShare * (isElite ? curve.eliteReinforceMul : 1))`，总增援预算 `reinforceTotal = round(reinforceBaseTotal * (isElite ? curve.eliteReinforceMul : 1))`（`reinforceBaseTotal = Math.round(curve.reinforceBudgetBase * FL * FS)`，**注意增援总预算是“单轮两只合计预算”**——按 `splitBossShares` 分摊给各只 Boss 后每只的 `reinforceBudget` 存在 `BossSpawnDef.reinforceBudget` 里，这样两只合计每轮增援 = `reinforceTotal` 守恒）。护卫同理用 `splitBossShares(escortTotal, n)` 分摊到每个 `BossSpawnDef.escort`（总和精确 = `escortTotal`）。
        - `initialDelay`：第 2 只 Boss 设 `initialDelay = 0.7`（读配置 `curve.secondBossDelay` 默认 `0.7`），第 1 只 `initialDelay = 0`（或不写 undefined）；第 2 只位置 `x` 偏移 `+3.2` 或 `-3.2`（夹路面内）避免重叠。
      - 普通 mob 红兵组（非 Boss 段的 mobs 与 Boss 段的 mobs 都用）：总 mob 预算切分成 4 兵种（`theme.redKindWeights` 权重切分 `splitIntegerBudget`），然后按 `hpMul`（melee/shield/rusher/thrower 的 `hpMul` 分别为 1/2/1/1）对齐：非 melee 组预算向下取整到 `hpMul` 倍数，舍去零头全部加到 `melee` 组预算；**为保持各组整数守恒断言：对齐后再把 melee 组放在最后或重新分配顺序保证总和精确相等**（因为非 melee 组只减少整数且全部加到 melee，总和仍精确不变且每组都能整除各自 hpMul ✓）。每组只创建对应 `rkind` 的 `MobGroupDef`（预算 >0 才建组），`m.rkind` 写入枚举值、`m.budget` 为对齐后预算。坐标分散在段内 `[zStart+30, bossTriggerZ-14]` 范围。
      - 武器门全部显式写 `projectileKind`（从 `theme.weaponKinds` 抽取，`kind: 'weapon'`，`value = curve.weaponGateValue` 固定 1）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/level-themes.test.ts`：
1. `themeForLevel(1).id === 'intro'`，`themeForLevel(2).id !== themeForLevel(3).id`，前 6 关主题 id 互不相同；同 `level` 同种子两次 `generateLevelConfig` `toEqual`。
2. 段数可变与收尾：第 2–6 关生成的 `segments.length` 在对应主题 `[minSegments, maxSegments]` 内且对第 2–6 关遍历多个 level 至少出现两种不同段数；每关最后一段 `bosses.length >= 1`（末段必有 Boss）；第 1 关所有段 `bosses.length <= 1`（新手保护）。
3. Boss 主题差异真实存在：统计第 2、3、4、5 关生成的 Boss `kind` 集合——第 3 关含 `'freeze'`、第 4 关含 `'burn'`、第 5 关含 `'meteor'`（权重最高设计应自然出现，或用更高样本如多几个 level 或固定种子确认断言不死板：测试用固定种子如 `seed=777` 生成并先跑脚本确认包含关系再写断言，避免断言一个随机种子恰好没抽中的组合）；至少前 6 关中存在包含 `bosses.length === 2` 的段。
4. 预算整除与总和守恒：对每个段，`Σ m.budget + Σ boss.escort` 与目标总红预算一致（计算口径在测试里与生成器公式一致断言，或直接断言每组 `budget % hpMul(rkind) === 0` 且把生成的 `m.budget` 求和为整数正值，以及把各组 `budget` 喂给 `spawnRedGroupBudget` 刷进 World 后（Boss 未生成时）`world.redEquivalent === sumMobBudget` 严格精确成立！用后者直接验证运行时预算守恒闭环，不依赖手算公式，更稳！）。
5. 所有门 `z` 满足 `zStart <= g.z < seg.bossTriggerZ`、石柱 `p.z < seg.bossTriggerZ - curve.engageClearMargin`、门在路面范围内；所有武器门 `projectileKind` 均为非空 `ProjectileKind` 且武器门 `value` 均为 `1`。
6. 生成器安全间距不变量：`endZ + cfg.controls.autoAdvanceSpeed * cfg.segment.intermissionSeconds + 3 < nextSeg.zStart + 12` 对所有相邻段成立（Review Focus #2/5 衔接不背后刷怪测试）。

Run: `npx vitest run tests/level-themes.test.ts tests/level-gen.test.ts` → FAIL。

- [ ] **Step 2: 实现主题与生成器并更新 `tests/level-gen.test.ts`**

更新 `tests/level-gen.test.ts` 里旧 `seg.boss` 引用改为 `seg.bosses` 聚合计算（第 2 条缩放公式测试改调 `bossHpFor`/`redBudgetFor` 公式本身仍有效；预算和断言改为对齐后守恒断言）。跑全套测试确保 `level-gen`、仿真冒烟等兼容（仿真胜率测试在 Task 10 重写校准前可能因新 Boss 数值未配平失败——**处理办法**：本 Task 跑全套测试时若 `tests/balance-sim.test.ts` 的固定胜率断言因结构改动暂时失败，在 ledger 记 Ruling：将 `tests/balance-sim.test.ts` 中依赖精确胜率区间的两条测试在本 PR 暂时改为“关卡与无尽结构可运行、胜率介于 0 与 1、无 NaN 不超时大面积爆发”的宽护栏，Task 10 校准完成后恢复严格胜率梯度断言——确保每个 PR CI 绿且不阻塞内容 PR！预先记录此 Ruling 合规）。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 添加六类关卡主题与多 Boss 兵种段模板生成器"`

---

### Task 9: 无尽生成规则、菜单模式切换、最佳纪录与结算流

**Files:**
- Modify: `src/sim/levelGen.ts`（完善 `generateEndlessSegment` 的里程碑强制补给、前 2 段保护、独立权重池、武器门 value 恒定与 `ES` 缩放）
- Modify: `src/ui/progress.ts`（无尽最佳纪录与运行种子生成纯函数）
- Modify: `src/game.ts`（`startEndlessRun`、`runMode` 菜单状态、`restart` 分模式行为、`nextLevel` 关卡限定、无尽最佳更新）
- Modify: `src/ui/hud.ts`、`src/ui/styles.css`（菜单模式切换按钮组、主题预览与无尽最佳展示、无尽 HUD 行与结算文案）
- Test: `tests/endless.test.ts`（新建）

**Interfaces:**
- Consumes: `themeForLevel`、Task 8 主题与生成器辅助、`World.ensureSegmentPlan`（Task 7 已调用 `generateEndlessSegment`）。
- Produces:
  - `generateEndlessSegment(index, baseSeed, curve, config = BALANCE): SegmentDef`：
    - 布局独立流 `rng = createRng(hashCombine(baseSeed, index))`；`L = curve.endlessSegmentLength`（与关卡 `segmentLength` 同值 110 以便统一偏移，直接用 `L` 计算 `zStart/bossTriggerZ/endZ/playerHoldZ` 同 Task 8 公式）；`ES = curve.endlessGrowth ** (index - 1)`。
    - 段类型：若 `index % curve.milestoneSegments === 0`（如第 6、12、18 段）→ **强制 `'supply'`**；若 `index <= 2` → 在第 `1` 段固定 `'supply'` 或 `'ambush'` 轻松起步（定：第 1 段 `'supply'` 补给起步、第 2 段 `'ambush'` 或单 Boss `'boss'` 按权重——为严格可测**定第 1 段 `'supply'`，第 2 段 `'ambush'`**，前两段都不出 Boss 或只出单 Boss？Review Focus 5 要求“第 1、2 段强制单 Boss 无 elite”——若第 1 段 supply 无 Boss 同样满足“无 elite 无双 Boss”，测试断言写“第 1、2 段 `kind !== 'elite'` 且 `bosses.length <= 1`”，满足规则；为让无尽开局也有仗打：第 1 段 `'ambush'`、第 2 段单 Boss `'boss'`，每 6 段强制 `'supply'` 补给，让无尽节奏是张弛交替！选定：**第 1 段强制 `'ambush'`、第 2 段强制 `'boss'`（单 Boss），`index % milestoneSegments === 0` 强制 `'supply'`**，第 3 段起（非里程碑）按无尽段权重 `{ ambush: 3, boss: 5, elite: index >= 6 ? 2 : 0 }` 抽）。
    - Boss 数量：第 1–2 段 `bossCount <= 1`；第 3 段起 `boss` 段单/双按 `singleBossChance` 随段数变化（如 `max(0.3, 0.65 - 0.02*(index-2))`，写进曲线参数 `endlessBaseSingleChance` 与斜率或直接代码内读 curve 配置项），`elite` 段 2 只；Boss 类型按当前参考主题 `LEVEL_THEMES[1 + (Math.floor((index-1) / curve.themeSpanSegments) % (LEVEL_THEMES.length - 1))]` 的 `bossWeights` 漂移抽取（全 5 池类型都能随主题段出现）。
    - 数值缩放：用 `ES` 替代 `FL*FS` 计算 `bossHp`（`round(curve.bossHpBase * ES * kindMul * dual/elite 系数)`——注意无尽 `baseHp` 用 `curve.bossHpBase` 不用 `bossHpFor` 的 `levelGrowth` 幂！写成独立公式 `endlessBossHpBase(level1Base, index, curve)` 或在生成函数里直接 `curve.bossHpBase * ES`），红兵预算与增援基础预算同乘 `ES`，石柱 HP 乘 `ES`，`+N` 门面值乘 `curve.endlessAddGrowth ? ...` 或直接 `ES`（初值 `+N` 乘 `ES`，由仿真看 `smart` 无尽生存段数调整 `endlessGrowth`）；**武器门 `value` 恒为 `curve.weaponGateValue`（1）绝不乘 `ES`**。
    - 复用 Task 8 内部段装配函数（DRY：把 Task 8 的单段构建抽成内部 `buildSegmentFromParams(params)` 供关卡生成与无尽生成共用，避免两套门阵代码漂移！）。
  - `progress.ts`：
    - `loadEndlessBest(storage): { bestSegment: number; bestBossKills: number }`（读 key `ngl:endlessBestSegment` / `ngl:endlessBestBossKills`，解析容错与异常回退 `{0, 0}`）、`saveEndlessBest(storage, bestSegment: number, bestBossKills: number): void`（分别取现有值与新值 max 后写入？取 max 放 `Game` 调纯函数 `nextEndlessBest(prev, segment, bossKills)` 再 `save` 简单清晰；提供 `nextEndlessBest` 纯函数返回两个分别 max 的对象）。
    - `generateRunSeed(randomValues?: () => number): number`（纯函数可测：默认用 `Math.random` 仅在 `src/ui/progress.ts` UI 工具文件生成 uint32 正整数种子——检查 AGENTS 红线只禁 `src/sim/` 用 `Math.random()`，`src/ui` 生成种子允许！测试传入假随机序列断言输出为确定 uint32 整数）。
  - `Game`（`src/game.ts`）：
    - 新增 `private runMode: RunMode = 'levels'`（菜单当前选模式），`startLevel(level, seed?, runMode: RunMode = 'levels')`：设 `this.runMode = runMode`、`this.currentLevel = runMode === 'endless' ? 1 : max(1, floor(level))`；构造 `new World({ level: this.currentLevel, runMode, seed: seed ?? (runMode === 'endless' ? generateRunSeed() : levelSeed(this.currentLevel)) })` 并完整 reset（同现有 `startLevel` 其余重置）。
    - `startEndlessRun(seed?: number): void`：`this.startLevel(1, seed ?? generateRunSeed(), 'endless')`。
    - `restart()`：若 `this.world.runMode === 'endless'`（或当前模式）调 `startEndlessRun()`（新随机种子）；否则 `startLevel(this.currentLevel, levelSeed(this.currentLevel), 'levels')`。
    - `nextLevel()`：若 `this.runMode === 'levels'` 才执行。
    - `selectRunMode(mode: RunMode)`（菜单回调 `onSelectRunMode` 调用）：设 `this.runMode = mode`，若在菜单则 `resetPreviewWorld()`（无尽预览用固定演示种子或当前随机构建 `new World({ level: 1, runMode: mode, seed: ... })`）。
    - 无尽最佳纪录：`constructor` 载入 `this.endlessBest = loadEndlessBest(this.safeStorage())`；在 `loop` 里当 `mode` 从 playing 变为 `over` 时若 `world.phase === 'defeat' && world.runMode === 'endless'`：更新 `this.endlessBest = nextEndlessBest(this.endlessBest, world.currentSegment, world.bossesKilled)` 并 `saveEndlessBest(...)`（只在该跳变执行一次）。
    - 暴露给 `Hud.update` 的上下文：扩展 `hud.update` 第 6 个可选参数为对象或传 `maxClearedLevel` 保持第 5 参，第 6 参传 `hudExtra: { runMode: RunMode; themeName: string; endlessBest: { bestSegment: number; bestBossKills: number } }`（避免参数越列越长——定义接口 `HudExtra` 并让第 6 参可选带默认值，更新 `game.ts` 调用处；测试无直接调 hud 不受影响）。
  - `Hud`：
    - 菜单卡 `menuCard` 顶部标题下插模式切换行 `runModeRow`：两个按钮「关卡挑战」「无尽模式」（点击调 `onSelectRunMode('levels' | 'endless')`），选中态加 `.active` 样式高亮（CSS 加 `.ng-btn-small.active` 蓝底白字）。
    - 关卡选择器 `selector` 在 `runMode === 'endless'` 时 `style.display = 'none'`；无尽信息行（新建 div）在无尽时显示「无尽模式 · 每局随机地图与 Boss」+「最佳：第 X 段 · 击败 Boss Y 只」；关卡模式显示主题名小字（`主题：${themeName}`，由 `themeForLevel(world.levelNumber)` 提供中文名）。
    - HUD 左上 `waveEl`：无尽模式显示 `无尽 · 第 ${world.currentSegment} 段 · Boss ${world.bossesKilled}`；关卡模式照旧 `第 L 关 · 段 s/S`。
    - 胜利按钮 `endNextBtn`：无尽永不胜利，但防御性 `endNextBtn.style.display = win && runMode !== 'endless' ? 'block' : 'none'`。
    - 失败文案 `endLevelLine`：无尽显示 `坚持到第 ${world.currentSegment} 段 · 击败 Boss ${world.bossesKilled} 只 · 用时 ${runDuration.toFixed(1)}s`（破纪录时在 `endHint` 前加小字提示或直接拼到 `endLevelLine` 尾部加 ` ★新纪录`？不用 emoji 用 `[新纪录]` 文本），`endHint` 在无尽显示 `点六边形换一局新随机 · 或按 R`。`endStats` 在失败也显示两格数据（坚持段数 / 击杀 Boss）或把信息放在 `endLevelLine` 即可（保持失败原有简洁风格，放 `endLevelLine`）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/endless.test.ts`：
1. 无尽生成规则（Review Focus #5）：对 `baseSeed = 555` 生成 index 1..20 段：
   - index 1 为 `'ambush'`、index 2 为 `'boss'` 且 `bosses.length === 1`；第 1、2 段绝无 `elite` 且 `bosses.length <= 1`；
   - index 6、12、18 强制 `kind === 'supply'` 且 `bosses.length === 0`；
   - 所有段（含 index 10）武器门 `value === curve.weaponGateValue`（恒 1 不吃 `ES` 缩放）；Boss HP 随 index 总体上升（index 10 段 Boss 基准血高于 index 3）；
   - 同 `baseSeed` 两次生成序列完全一致，不同 `baseSeed` 生成的 Boss 组合/类型序列不完全相同（至少一个 index 的 bosses 签名不同）。
2. `World` 无尽长推不判胜利且计划自动增长：`new World({ runMode: 'endless', seed: 4321 })` 推进模拟（可用循环设置 `world.anchorZ` 与秒死 Boss 模拟连续通关段——手动 `w.bosses.forEach(b => b.hp = 0)` + tick 过 15 段），断言 `w.phase === 'playing'`（从未 `victory`）、`w.currentSegment >= 10` 且 `w.level.segments.length >= w.currentSegment`（计划惰性追加成功）且 `zStart` 严格递增连续（相邻 `zStart` 差等于 `curve.endlessSegmentLength`）。注意模拟中推进前清场无残留蓝兵全灭：给蓝兵无限血或每 tick 补满 `bhp` 防止测试中途被打死干扰“未 victory”验证。
3. `progress.ts` 新函数：`nextEndlessBest({bestSegment:5,bestBossKills:9}, 4, 12)` 返回 `{bestSegment:5, bestBossKills:12}`；`loadEndlessBest`/`saveEndlessBest` 往返一致且抛异常 storage 返回 `{0,0}` 不抛错；`generateRunSeed(() => 0.5)` 返回有限非负整数 uint32。

Run: `npx vitest run tests/endless.test.ts` → FAIL。

- [ ] **Step 2: 实现上述生成规则、UI 与存档接口**

确认 `Game` 菜单切换 `runMode` 时按钮文字与 `.active` 类正确切换，无尽下选关器隐藏。跑 `npm run lint && npm run test && npm run build` 全绿（同样按 Task 8 的 Ruling 处理未校准的胜率区间测试宽护栏）。

- [ ] **Step 3: 浏览器全流程实测（关卡固定种子复盘 vs 无尽换种子随机）并合并 PR3**

本地 Vite + chrome-devtools 隔离上下文用真实点击验证：
1. 菜单点「无尽模式」→ 显示最佳纪录初始 0 且选关器隐藏 → 点开始进无尽 → HUD 显示 `无尽 · 第 1 段` → 强制失败（或玩到失败）后点六边形重开两次，确认两次开局段内容/种子不同（无 `__game` 的生产思路在本地 dev 可读 seed 对比，确认两次 seed 不同）；
2. 切回「关卡挑战」→ 选第 3 关看到主题名 `冰原冻土` → 开始 → 重开后两次段 1 Boss 类型与门位置完全一致（固定种子）；
3. 按钮真实点击均响应，无 JS 报错。
更新 `CHANGELOG.md` `[Unreleased]` → Commit → push → PR → CI 绿 → Squash 合并 → 回最新 `main`。

---

### Task 10: 五档危险规避机器人、双矩阵仿真校准与 CI 回归（PR4）

从最新 `main` 切分支 `feat/sim-v030-release`。

**Files:**
- Modify: `src/sim/ai.ts`（危险感知与站位选择、`runHeadlessLevel` 支持 `runMode` 与新增指标字段）
- Modify: `scripts/sim-balance.ts`（输出关卡胜率矩阵 + 无尽生存矩阵 + Boss 类型分布）
- Modify: `src/config/balance.ts`、`src/config/levels.ts`（仅按仿真结果校准参数数值，不改守恒与物理规则）
- Test: `tests/balance-sim.test.ts`（恢复并扩展严格梯度断言）

**Interfaces:**
- Produces:
  - `dangerCostAtX(world: World, x: number): number`（导出纯函数，返回站在横向位置 `x` 的综合危险分，越小越安全，不含门收益）：
    - 统计当前存活 hazards（burn 内给较大罚分、freeze 内给轻度罚分、meteor 按剩余落地时间越短罚分越重：权重 `(1 - remaining / fallTime + 0.3)`）；
    - Boss `windup` 红圈（hammer）：按距 `lockX` 横向距离与圈半径判定重罚；`charger` 在 `windup`/`active`：按 `|x - lockX| <= chargeWidth/2 + pad` 给重罚；
    - 近身红兵密度惩罚（在 `(x, anchorZ)` 附近 `3.5` 内红兵数量越多越高罚）；
    - 敌方投射物弹道预测：对每颗在飞 `enemyShots`（`ex, ez, evx, evz`）计算沿当前速度方向再飞 `tLook = 0.45s` 的线段，若与 `(x, anchorZ)` 横向距离小于 `hitRadius + 0.6` 且正在朝玩家靠近则加罚分。
  - `runHeadlessLevel`（在 `src/sim/ai.ts`）：`HeadlessOptions` 增 `runMode?: RunMode`（默认 `'levels'`）；`new World({ level, runMode, seed, config, curve })`；`HeadlessResult` 增 `maxEquivalent`（峰值当量）与 `nonFiniteTicks`（出现非有限 anchor/E 次数，正常应为 0）字段（保留原有 `timeout` 等全部字段）。
  - 机器人行为更新（保持五档画像）：
    - `idle` 仍 `dx:0`、`random` 仍纯随机横走、`greedy` 仍牌面值最大门 + 弱危险规避（仅当前位置 `dangerCostAtX > threshold` 且足以威胁时才向低风险侧挪）；
    - `casual`/`smart` 的站位选择统一改为在候选横向位置集合（覆盖当前 X、Boss 位置、前方候选门列位置及若干均分路宽采样点如 17 个采样点 `[minX+0.5, maxX-0.5]`）评分：`score = gateBenefitAtX(world, x) - dangerWeight * dangerCostAtX(world, x)`：
      - `dangerCostAtX` 里对不可停留区（如风圈/冲撞道/火池核心）给大额基础分，避免采样点只选到“没那么痛但仍站在火里”的位置——在 `dangerCostAtX` 中对 burn/meteor/冲锋道直接给高额固定基础危险分（如 100 起）确保机器人优先离开危险区到 0 危险区。
      - `smart` 危险权重高、红圈反应快（0.03–0.07s，沿用 `dodge` 保持逻辑兼容 burn/freeze 等非 Boss 预警区域——直接把 `dodge` 保留给 windup 大锤/冲撞快速躲避，其余持续危险用候选采样 `dangerCostAtX` 平滑绕开，二者结合不要互相覆盖：先算 `dodge` 紧急前摇避让，若非紧急前摇则用候选评分站位；`casual` 反应延迟随机 0.2–1.0s 沿用）。`casual` 候选点减少或评分加噪声模拟普通玩家不精确。
  - `scripts/sim-balance.ts`：
    - 第一部分「关卡模式胜率矩阵」：默认 `--levels` 为 `[1,2,3,4,5,6]`（六主题）× 5 bot × `--seeds`（默认 30），输出胜率、胜局均时、超时数、平均击杀 Boss 数、终局 E 中位、模型峰值、CPU 与全局非有限计数；并打印各关实际抽到的 Boss 类型分布汇总（用于证明不同主题 Boss 构成不同）。
    - 第二部分「无尽模式生存矩阵」：5 bot × `--seeds` 个不同种子（如 `5001 + i`），报告**平均坚持段数、中位坚持段数、平均击败 Boss 数、平均存活秒数、最大到达段数**；无尽 `maxSeconds` 默认如 `300`（到限时仍未死的局记 `survivedCap` 存活满限标记，不把 timeout 当失败抹掉生存深度——报告里把超时存活局也列入平均段数统计并单列“打满限时未死”局数，说明无尽 survival 指标是下限估计；若多数 `smart` 打满限时未死，适当调高无尽 `endlessGrowth` 或延长时间到 300–400s 让曲线能区分梯度）。

- [ ] **Step 1: 先写 `dangerCostAtX` 与双模式仿真的基础断言（RED）**

`tests/balance-sim.test.ts` 新增（先写基础功能 RED，校准后补严格数值区间）：
1. `dangerCostAtX`：在一条火池中心 `x` 的 `dangerCostAtX` 显著大于无火安全点 `x + 6`；在大锤 windup 红圈 `lockX` 处的 cost 大于圈外点；冲撞 Boss windup 时在 `lockX` 处 cost 高。
2. `runHeadlessLevel({ bot: 'random', level: 1, runMode: 'endless', seed: 5001, maxSeconds: 60 })` 能运行，`phase` 不为 `'victory'`，`maxBlueModelsSeen <= cap`、`maxRedModelsSeen <= cap`、`nonFiniteTicks === 0`。

Run: `npx vitest run tests/balance-sim.test.ts` → FAIL（`dangerCostAtX` 未导出等）。

- [ ] **Step 2: 实现 AI 危险规避并跑首轮双矩阵仿真**

运行 `npx tsx scripts/sim-balance.ts --seeds 20` 记录首轮关卡胜率矩阵与无尽生存矩阵实测数字（写到工作区外的 `/tmp/sim-v03-first.txt` 便于对比，不入库临时文件）。

- [ ] **Step 3: 迭代校准参数直到满足体验梯度与双模式目标**

只改 `src/config/balance.ts` 与 `src/config/levels.ts` 中的参数值（如 Boss HP 系数、`dualBossHpMul`、`segmentGrowth`/`levelGrowth`/`endlessGrowth`、武器门数量与弹种池、兵种比例、火/冰/冲撞/meteor 伤害与半径等）：
- 关卡模式目标：第 1 关 `idle = 0`、`random` 低（≤20%）、`smart` 胜率 ≥80%、不同主题关 `smart` 胜率保持在非平凡区间（如 50%–100% 且整体高于 `random` 至少 30 个百分点），超时率整体很低（不普遍靠超时判负）。
- 无尽模式目标：生存段数均值梯度明显——`idle` 与 `random` 平均坚持段数远低于 `smart`（如 `smart` 平均坚持段数 ≥ `random` 平均的 2 倍且差值 ≥ 3 段，具体实测校准后定），且不同 bot 之间可区分（不全部第 1–2 段秒灭，也不全部无限刷满上限）；红模型峰值 ≤ `redSlotCap`、蓝模型峰值 ≤ `blueSlotCap`。
- 把校准后的最终 30 种子完整矩阵实测数字记入 `docs/balance.md` 与 README，并把固定种子子集的梯度断言写回 `tests/balance-sim.test.ts` 替换临时宽护栏（保留 `timeout: 60000` 保证 CI 稳定）。

- [ ] **Step 4: 全量检查通过并提交**

Run: `npm run format && npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 完成多主题关卡与无尽模式仿真配平及危险规避 AI"`

---

### Task 11: 文档、版本 `0.3.0`、全分支终审、发版与线上黑盒验收

**Files:**
- Modify: `README.md`、`docs/design.md`、`docs/balance.md`、`docs/architecture.md`、`AGENTS.md`（目录速查补 `hazards.ts`、`enemyShots.ts` 与关卡主题/无尽模块说明）、`CHANGELOG.md`、`package.json` 与 `package-lock.json`、`docs/screenshots/gameplay.jpg`（自研新截图）
- Read-only review by subagent（不修改代码）

- [ ] **Step 1: 同步全部文档与 SSOT 原则**

- `docs/design.md`：更新为 v0.3.0 规则（5 类 Boss 招式与互斥令牌与狂暴、同屏 ≤2 Boss 与延迟入列/分摊预算、4 兵种属性与红矛掩体规则、`rkind` 守恒合成、4 弹种切换与穿透/溅射/减速、4 类段模板与 6 主题与可变段数、关卡固定种子 vs 无尽随机种子、无尽每 6 段强制补给与前 2 段保护、无尽最佳纪录、子弹弹种×兵阶配色特效）。
- `docs/balance.md`：更新公式（多 Boss HP 与份额拆分公式、`redEquivalent` 与 `hpMul` 整除对齐守恒、弹种乘区叠乘公式 `archer.damage * K^(t-1) * damageMul^w * kind.damageMul`、冲撞三角波与相位脉冲公式、地面 hazard 持续时间/跳伤/覆盖率上限公式、无尽 `ES = endlessGrowth^(s-1)` 缩放且武器门 value 恒 1 的防超指数原则），写入第 10 步实测的关卡胜率表与无尽生存表（含种子范围、样本量、超时统计）与 CI 固定种子断言区间。
- `docs/architecture.md`：更新 SoA 新数组、模块职责（`hazards.ts`、`enemyShots.ts`、多兵种/多 Boss `InstancedMesh` 池）、`World.ensureSegmentPlan` 惰性无尽段加载、tick 顺序（movement → gates → combat → enemyShots → bosses → hazards → segments）、渲染池列表与释放。
- `README.md`：新特性列表、模式玩法说明、操作与模式说明、双矩阵结果摘要表、新截图；版本状态改 `v0.3.0`。
- `AGENTS.md`：第 3 节目录速查补充新增的模拟模块职责一句话（保持 SSOT 规则不变）。
- `CHANGELOG.md`：整理 `[Unreleased]` 为 `## [0.3.0] - 2027-01-01`（Added/Changed/Fixed 清晰分组，去掉 PR 开发期重复碎句合并成完整用户价值条目），上方留空 `## [Unreleased]`。
- `npm pkg set version=0.3.0` 并运行 `npm install --package-lock-only --ignore-scripts` 同步 lock。

- [ ] **Step 2: 本地全量验证与新截图、浏览器试玩核心闭环**

Run: `npm run lint && npm run check:credits && npm run test && npm run build && npm run typecheck` → 全绿。
启动本地 Vite，用 chrome-devtools 隔离上下文真实鼠标点击与横向拖动，玩到含双 Boss 或新兵种与不同弹种子弹的画面，截自研游戏截图覆盖 `docs/screenshots/gameplay.jpg`（截图前停住当前渲染帧不遮挡 UI），肉眼 Read 截图确认清晰且非失败弹窗、无参考视频内容混入。

- [ ] **Step 3: 独立 `k3.2-flash` 全分支终审与 Important 修复（合并前）**

运行 superpowers review-package 脚本生成 `v0.2.0` tag 到 HEAD 的 diff 包与台账目录（新建本次计划对应的 sdd workspace/ledger 并在执行全程记录 Rulings）。
派 `Agent`（`subagent_type: "explore"`、`model: "kimi-for-coding/k3.2-flash"`）只读终审，附 Plan Review Focus、Spec 路径、ledger 路径与 Rulings。
- Re-grade：Critical/Important 在 PR4 分支上由我本人按 TDD（先 RED 后 GREEN）一次修完并跑全套测试；Minor 全部记台账 `Final: minor (deferred)` 并在最终回复完整列出；Declined to judge 每条给 `Final: Ruling`。
- 若修复影响 `npm run sim` 结果，重跑仿真并同步 README 与 `docs/balance.md` 的报告表数值（保证文档与实测一致）。
- 终审干净后删除本计划的 `.superpowers/sdd/<plan>` 工作区目录（已收集所有 Ruling 与 minor 记录）。

- [ ] **Step 4: 提交合并 PR4、发版 `v0.3.0` 与线上 Pages 黑盒验收**

提交 → push `feat/sim-v030-release` → `gh pr create` → CI `check` 绿 → `gh pr merge --squash --delete-branch` → `git checkout main && git pull origin main`。
打 tag 与 Release：`git tag v0.3.0 && git push origin v0.3.0 && gh release create v0.3.0 --title "v0.3.0 多首领多兵种与无尽模式版" --notes "<特性清单与胜率/生存摘要>"`。
用 `gh run watch` 等 `main` 最新 push 的 CI `check` 与 `deploy` 全 success 后，在**独立的全新隔离浏览器上下文**打开 `https://cynthia-oakley.github.io/number-gate-legion/`（不干扰用户正在玩的标签页，结束后只关自己开的页面）：
- 确认 `window.__game` 不存在（无生产调试钩子）；
- 真实鼠标点击切到「无尽模式」点开始 → 进入无尽 HUD；切回关卡挑战点开始 → 横向拖动或键盘横向移动、直线箭向前、子弹颜色/新兵种正常显示；
- 零页面 JS 报错；清理本地启动的 Vite 开发服务器进程，确认 `git status` 干净、`main` 与 `origin/main` 同步。

---

## Self-Review 记录

- **Spec 覆盖**：5 Boss 与互斥令牌（Task 3）、hazards 火/冰/落石（Task 2）、多 Boss 延迟入列与预算分摊（Task 3/7/8）、4 兵种与红矛掩体（Task 4/5）、4 弹种与在飞箭锁定/子弹配色特效（Task 6）、4 类段与 6 主题可变段数（Task 8）、关卡固定种子与无尽随机种子/每 6 段补给/前 2 段保护/无尽纪录（Task 9）、五档危险 AI 与关卡胜率+无尽生存双仿真（Task 10）、文档/版本/终审/线上验收（Task 11）。
- **类型与签名一致性**：`maxRedHp(tier, cfg, rkind?)` 第 3 参顺序全局一致；`spawnRedGroupBudget(..., rkind?)` 第 9 参全局一致；`spawnBoss(..., kind = 'hammer', initialDelay = 0)` 第 7、8 参一致；`generateEndlessSegment(index, baseSeed, curve, config?)` 在 Task 7 与 9 一致；`startEndlessRun(seed?)`、`HudExtra` 接口在 Task 9 与后续一致；`SegmentDef` 在 Task 7 一次性切必填字段并更新测试构造器。
- **比例控制**：计划给出精确签名、字段名、配置初值与测试断言，不复写完整实现代码。
