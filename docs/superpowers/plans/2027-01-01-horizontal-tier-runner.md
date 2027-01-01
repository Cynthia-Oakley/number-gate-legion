# Horizontal Tier-Runner v0.2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把《数字门军团》改造成纯横向操控、自动向前推进、正前方直线齐射，带守恒兵阶合成、装备武器乘区、高血量带血条红兵与多关卡×分段自相似循环的 v0.2.0，并用五档机器人仿真给出胜率矩阵。

**Architecture:** 模拟层保持纯 TypeScript、基于 TypedArray 的槽位池（蓝兵新增 `btier/bhp/bmelee`，红兵新增 `rtier/rmaxhp`）加确定性 PRNG。兵力当量 `E = Σ K^(tier-1)` 与场上模型数解耦：超编自动做 `mergeK` 合 1（单兵伤害与最大生命按 `K^(tier-1)` 缩放，严格守恒）。关卡计划统一由 `SegmentDef[]` 表达，手写静态关卡与程序化关卡生成器产出同一类型，`segments.ts` 状态机驱动里程推进、Boss 停线、段间整备与镜头后回收。渲染用单套士兵几何体 + `InstancedMesh` 缩放与逐实例颜色区分兵阶。

**Tech Stack:** TypeScript (strict) + Three.js + Vite；Vitest（node 环境）；Biome；npm。

**Spec:** `docs/superpowers/specs/2027-01-01-horizontal-tier-runner-design.md`（与本计划同 PR 入库，实现前先读）。

## Global Constraints

- 包管理器只用 `npm`，Node `>=22`；不新增任何运行时依赖。
- `src/sim/` 严禁 import `'three'`、严禁访问 `window`/`document`/`localStorage`、严禁裸调 `Math.random()`（只用 `src/sim/rng.ts` 注入 PRNG）。
- 所有数值参数只写 `src/config/balance.ts`（手感/战斗/上限/武器）与 `src/config/levels.ts`（关卡曲线/排布），模拟系统代码内不写魔法数值。
- 坐标约定：相机在玩家后方朝 `+Z` 看，**屏幕左 = 世界 `+X`，屏幕右 = 世界 `-X`**；蓝兵箭沿 `(0, +arrowSpeed)` 直飞。
- 玩家只做横向控制：任何输入 `dz` 均不产生纵向位移；纵向由 `controls.autoAdvanceSpeed` 自动前推，且受 Boss 存活时的固定停线里程 `anchorHoldZ` 约束（不引用 Boss 动态坐标，杜绝循环参照）。
- 门家族只有 `+N`（add）、`×m`（mul）与装备门（`kind: 'weapon'`），不做 `-`/`÷` 门投放；`groupId` 同组互斥，不设 `groupId` 的微门链可连吃。
- 跨关不继承战力：`startLevel(level)` 使用本关标准 `E0(level)` 与 `w0(level)` 完整重置 World 与视觉层；同关重开默认用固定 `levelSeed(level)`。
- 逻辑兵力当量 `E` 永不受旧 1500 人数上限截断；场上蓝模型数 ≤ `limits.blueSlotCap`、红模型数 ≤ `limits.redSlotCap`。
- 用户硬性要求：**任何子代理模型只用 `kimi-for-coding/k3.2-flash`，禁用 K3**。
- Git 遵守 AGENTS.md：每 PR 走 `<type>/<desc>` 短分支 → CI `check` 绿 → Squash 合并并删分支 → 从 `main` 切下一分支；`CHANGELOG.md` 更新 `[Unreleased]`，发版时归档 `## [0.2.0] - 2027-01-01` 并 `npm pkg set version=0.2.0`。版权红线不变（参考视频与抽帧不入库，`npm run check:credits` 须通过）。

## Review Focus

1. **路缘红圈封死**：Boss 锁玩家脚下红圈且玩家已被推到路缘 `minX`/`maxX` 时，若 `slamRadius + 安全余量 >= 桥面半宽` 将永远无法横移逃出——必须保证 `bounds` 半宽 > `slamRadius + slamMargin` 且 Boss 红圈测试覆盖 `lockX` 接近左右路缘的情形。测试放 Task 4。
2. **宽阵型同 tick 双吃互斥门**：多个蓝兵槽位同 tick 分别碰到同 `groupId` 左右门时只能生效排序最前的一扇，其余立即 `alive = false` 且不发事件。测试放 Task 3。
3. **连乘大当量丢精度或超槽**：连续多次吃 `×3`（`E` 破百万/亿）后模型数仍 ≤ `blueSlotCap`、`E` 精确等于整数预期、无 `NaN`/`Infinity`。测试放 Task 2。
4. **多组红兵并发突破全局槽位**：同屏多组高预算红兵合并入池超过 `redSlotCap` 时，必须全局守恒合并使模型数 ≤ cap 且无损总血量当量严格等于总投放预算。测试放 Task 2。
5. **长跑跑出桥面与垃圾堆积**：`anchorZ` 超过初始 260 单位（如到第 20 关或跑 300 单位）时桥面/缝线/背景仍包裹玩家、镜头后方旧门柱从 `world.gates`/`world.pillars` 回收、重开后无残留网格。测试放 Task 5（模拟层回收断言）与 Task 6 浏览器实测。

---

## 文件结构与任务-PR 映射

- PR 1（分支 `feat/lateral-straight-combat`）：Task 1（配置/类型/World 血量与槽位上限基础）、Task 2（横向移动 + 直线平行箭基础）、Task 3（近战按 HP 单体互殴 + Boss 新 FSM 与真伤锤击）、Task 4（`segments.ts` 固定计划段状态机替代 `waves.ts`、输入一维化、渲染与 HUD 适配编译与试玩）。
- PR 2（分支 `feat/tier-merge-weapon-gates`）：Task 5（兵阶守恒合并/进制预算分配模块 `squad.ts` 与全量接入）、Task 6（三类门 + `groupId` 互斥 + 武器乘区接入 `gates.ts`）、Task 7（兵阶几何缩放配色、装备门外观、高阶红兵血条标签池、Boss/门独立资源释放修复）。
- PR 3（分支 `feat/multi-level-loop`）：Task 8（`levelGen.ts` 自相似关卡计划生成器与固定 `levelSeed`）、Task 9（`Game.startLevel/nextLevel/backToMenu`、选关菜单、下一关/重玩本关/返回菜单结算流、`localStorage` 最高通关、HUD 大数与段进度指标）。
- PR 4（分支 `feat/balance-sim-v020`）：Task 10（`src/sim/ai.ts` 五档机器人、重写仿真脚本与胜率矩阵跑批校准）、Task 11（平衡性质测试、文档/CHANGELOG/版本收口、`v0.2.0` 发布与线上浏览器黑盒验收）。

注：Task 编号按全计划连续编号（1–11），PR 边界在上方已标明。每个 Task 结束必须 `npm run lint && npm run test && npm run build` 全绿并提交；每个 PR 最后一个 Task 额外执行 push + `gh pr create` + CI 绿后 squash 合并 + 本地切回最新 `main`。

---

### Task 1: 基础配置、类型与 World 血量/槽位容器扩展

**Files:**
- Modify: `src/config/balance.ts`
- Modify: `src/sim/types.ts`
- Modify: `src/sim/world.ts`
- Modify: `src/render/GameRenderer.ts`（仅先把 `BALANCE.limits.blue/red` 引用改为新槽位常量以便编译）
- Test: `tests/helpers.ts`、`tests/squad-base.test.ts`（新建）

**Interfaces:**
- Consumes: 现有 `BALANCE`、`World`。
- Produces（后续 Task 依赖的确切形状）:
  - `BalanceConfig` 新字段结构（替换旧 `coneHalfAngleDeg`、`wave`、`limits.blue/red`、`anchorRadius` 等废弃项）：
    - `archer: { hp: number; damage: number; fireInterval: number; range: number; hitRadius: number }`（`hp` 即 Lv1 蓝兵血 `hp1`，默认 `4`；`damage=1`、`fireInterval=0.5`、`range=38`、`hitRadius=0.3`）
    - `arrow: { speed: number; maxActive: number }`（`speed=45`、`maxActive=3000`）
    - `tier: { mergeK: number; maxSafeTier: number }`（默认 `3`、`30`）
    - `weapon: { damageMul: number; streamsEveryLevels: number; maxStreams: number; streamSpacing: number }`（默认 `1.25`、`3`、`5`、`0.75`）
    - `squad: { spacingX: number; spacingZ: number; maxWidth: number; followSpeed: number; jitter: number }`（`maxWidth=7.0`）
    - `controls: { moveSpeed: number; autoAdvance: boolean; autoAdvanceSpeed: number }`（`moveSpeed=14`、`autoAdvance=true`、`autoAdvanceSpeed=7`）
    - `collision: { soldierRadius: number }`（`0.25`）
    - `gate: { halfWidth: number; halfDepth: number; overlapPadX: number; overlapPadZ: number }`（`halfWidth=1.2, halfDepth=0.35, overlapPadX=0.25, overlapPadZ=0.35`）
    - `red: { baseHp: number; speed: number; activationRange: number; meleeRange: number; firstHitDelay: number; attackInterval: number; hitRadius: number; guardLeash: number; damageBase: number; blueDamageInterval: number; blueMeleeBaseDamage: number }`（`baseHp=3`、`damageBase=1`、`blueDamageInterval=0.5`、`blueMeleeBaseDamage=1`，其余沿用现有合理默认）
    - `boss: { speed: number; chaseXSpeed: number; standoffDist: number; slamTriggerDist: number; slamRadius: number; windup: number; recover: number; bodyRadius: number; slamDamageBase: number }`（`speed=5`、`chaseXSpeed=6`、`standoffDist=12`、`slamTriggerDist=12.5`、`slamRadius=5.6`、`windup=1.2`、`recover=1.2`、`bodyRadius=1.9`、`slamDamageBase=8`）
    - `limits: { blueSlotCap: number; redSlotCap: number }`（默认 `160`、`180`）
  - `types.ts`：
    - `GateKind = 'unit' | 'weapon'`；`GateDef` 增 `kind: GateKind`（必填，关卡构造统一写 `'unit'`）与 `groupId?: number`；`GateOp` 保留 `'add' | 'sub' | 'mul'` 但正式关卡只用 `add`/`mul`。
    - `BossState` 增 `slamDamage: number`。
    - `MobGroupDef` 增 `budget: number`（PR1 生成时 `budget === count` 且每兵 tier=1；PR2 改为当量预算）。
    - 新 `SegmentDef`：
      ```ts
      export interface SegmentDef {
        index: number;
        zStart: number;
        bossTriggerZ: number;
        playerHoldZ: number;
        gates: GateDef[];
        pillars: PillarDef[];
        mobs: MobGroupDef[];
        boss: { x: number; z: number; hp: number; escort: number };
        slamDamage: number;
      }
      ```
    - `LevelConfig` 改为：`{ name: string; initialBlue: number; anchorStart: { x: number; z: number }; bounds: { minX: number; maxX: number }; segments: SegmentDef[] }`（删除 `minZ/maxAnchorZ/gates/pillars/mobGroups/firstBoss/maxWaves/bossHpBase/bossHpGrowth/waveEscort/waveSupplyOffsets`）。
    - `SimEvent` 中 `waveStart` 改为 `{ type: 'segmentStart'; segment: number }`（`gameOver/gate/shoot/mobDie/pillarHit/pillarBreak/slam/bossDie` 保留）。
  - `World` 新增/调整公开字段与方法：
    - `readonly rmaxhp: Float32Array`、`readonly rtier: Uint16Array`；蓝兵 `readonly btier: Uint16Array`、`readonly bhp: Float32Array`、`readonly bmelee: Float32Array`；箭 `readonly admg: Float32Array`（移除 `aresUid` 与 `redReservations`）。
    - `weaponLevel: number`（默认 `0`，PR3 由关卡公式初始化）、`anchorHoldZ: number | null = null`（Boss 战停线，移动系统只读它）。
    - `currentSegment = 1`、`segmentPhase: 'approach' | 'boss' | 'intermission' = 'approach'`、`segmentTimer = 0`、`bossesKilled = 0`；删除旧 `wave`/`waveState`/`waveTimer`。
    - `stats`：`peakBlue` 保留（模型峰值），新增 `peakEquivalent: number`、`powerLostMelee: number`、`powerLostSlam: number`、`weaponGained: number`；旧 `gateGain` 改记录当量增益。
    - `level: LevelConfig`（新形状），`spawnBoss(x: number, z: number, hp: number, segment: number, slamDamage: number): BossState`（多带一个 slamDamage 参数；`wave` 字段填段号）。`spawnRedGroup(...)` 暂保持原参数签名但内部把 `rhp[i] = rmaxhp[i] = config.red.baseHp`、`rtier[i] = 1`；`spawnBlue(n, originX?, originZ?)` 内部 `btier=1, bhp=maxHp`；`compactBlues`/`compactReds`/`compactArrows` 同步压缩所有新数组。

- [ ] **Step 1: 先写失败测试**

在 `tests/squad-base.test.ts` 写：
- `makeTestLevel`（更新 `tests/helpers.ts` 返回新 `LevelConfig`：`segments: []`、`bounds: { minX: -9, maxX: 9 }` 等）构造空段关卡，`expect(w.config.limits.blueSlotCap).toBe(160)`。
- 调用 `w.spawnBlue(5, 0, 0)` 断言 `w.bhp` 前 5 项等于 `w.config.archer.hp`、`w.btier` 全为 1；`w.spawnRedGroup(0, 10, 3, 3, 1, 40, false)` 断言 `rhp[i] === rmaxhp[i] === w.config.red.baseHp` 且 `rtier[i] === 1`。
- 杀死部分蓝/红后调用 `compactBlues`/`compactReds`（或通过后续 tick 触发）断言新平行数组长度同步收敛且无错位（测试中用自定义 `btier/rhp` 值验证压缩后一一对应）。
- 配置断言 `w.config.boss.slamRadius + 1.5 < (w.level.bounds.maxX - w.level.bounds.minX) / 2`（路缘红圈可逃脱不等式）。

- [ ] **Step 2: 运行确认 RED**

Run: `npx vitest run tests/squad-base.test.ts`
Expected: 编译失败 / 断言失败（新字段不存在）。

- [ ] **Step 3: 实现配置、`types.ts`、`world.ts` 与新 `LEVEL_1` 兼容导出**

- `src/config/levels.ts` 本 Task 先写静态 `LEVEL_1`（`segments` 手写 4 个段作为 PR1/PR2 过渡关卡，`bounds.minX=-9, maxX=9`，`initialBlue=6`，第 4 段后胜利；微门链与 `3`/`799` 柱分布参照原关卡但 Z 按段 `zStart` 排布，列位置满足列间距与 `maxWidth` 规则），PR3 再换成生成器输出。导出名保持 `LEVEL_1: LevelConfig`。
- `GameRenderer.ts` 本步仅把 `limits.blue` 改为 `limits.blueSlotCap`、`limits.red` 改为 `limits.redSlotCap` 保证 tsc 通过（`World` 暂时删除 `wave/waveState/waveTimer` 后 `hud.ts`/`waves.ts`/`scripts/bot.ts` 的引用在本 Task 一并清理：删除 `src/sim/systems/waves.ts`，`world.ts` 暂不接段控制器但保留 `updateBosses` 驱动首段 Boss 以便单测跑通，`hud.ts` 中波次行先显示 `第 ${world.currentSegment}/${world.level.segments.length} 段`，`scripts/bot.ts` 与 `tests/balance-sim.test.ts` 若暂时引用旧关卡字段，在本 Task 同步改为构造新 `World` 的最小兼容版本，使测试与 build 全绿）。
- `compactBlues/Reds/Arrows` 为原地压缩写数组，确保所有平行数组同步。

- [ ] **Step 4: 验证通过并提交**

Run: `npm run lint && npm run test && npm run build`
Expected: 全绿。提交：
`git add -A && git commit -m "refactor: 建立槽位血量与分段关卡数据结构基础"`

---

### Task 2: 纯横向输入、自动推进与一维拖拽缓冲

**Files:**
- Modify: `src/input.ts`
- Modify: `src/sim/systems/movement.ts`
- Modify: `src/game.ts`（`consume` 调用保持签名）
- Test: `tests/input.test.ts`、`tests/movement.test.ts`（替代 `movement-gates.test.ts` 的移动部分，后者门部分留 Task 3/6）

**Interfaces:**
- Consumes: `World.anchorX/anchorZ`、`config.controls.{moveSpeed, autoAdvance, autoAdvanceSpeed}`、`world.anchorHoldZ: number | null`。
- Produces:
  - `computeKeyDirection(keys: ReadonlySet<string>, dt: number, speed: number): InputCommand`（仅 `KeyA/ArrowLeft` → `dx=+speed*dt`，`KeyD/ArrowRight` → `dx=-speed*dt`；`dz` 恒为 `0`；`W/S/↑/↓` 无效果）。
  - `pointerDeltaToWorld(dxPx: number, viewportHeightPx: number, worldHeightSpan = 24): InputCommand`（返回 `{ dx: -dxPx * (worldHeightSpan / viewportHeightPx), dz: 0 }`；非有限输入返回 `{dx:0,dz:0}`）。
  - `PointerBuffer`：`push(dxPx: number, viewportHeightPx: number, worldHeightSpan?: number): void`、`drain(dt: number, speed: number): InputCommand`（只返回 `{dx, dz:0}`）、`isEmpty()`、`clear()`；内部只有标量 `dx`，上限仍 `MAX_POINTER_BUFFER_WORLD = 12`。
  - `InputController.consume` 返回合并后的 `{ dx, dz: 0 }`。`shouldStartDrag` 与 `shouldHandleRestartKey` 不变。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/input.test.ts` 重写断言：
- `W`、`W+D` 返回 `dz === 0`；`A` 给正 `dx`（屏幕左=+X），`D` 给负 `dx`（屏幕右=-X），单步绝对值 `= speed*dt`。
- `pointerDeltaToWorld(80, 800, 24)` 返回 `dx < 0, dz === 0`。
- 快甩一维缓冲：连续 `push` 后多次 `drain(1/60, 14)` 总横向位移保留 ≥80% 且单 tick 不超 `14/60`；`push` 不再接受 `dy` 参数。

`tests/movement.test.ts`：
- 给定 `input { dx: 0, dz: 50 }` 跑 60 tick，`anchorZ` 仅按 `autoAdvanceSpeed*dt*60` 前进（`dz` 被完全忽略）。
- 设置 `world.anchorHoldZ = anchorZ + 1` 后跑 120 tick，`anchorZ <= anchorHoldZ + 1e-6`；解除（置 `null`）后继续推进。
- 放置存活石柱挡在正前方：`anchorZ` 不被石柱停住（允许继续前推超过石柱 Z），但蓝兵槽位坐标不与石柱 AABB 重叠。

Run: `npx vitest run tests/input.test.ts tests/movement.test.ts` → 预期 FAIL。

- [ ] **Step 2: 实现一维输入与移动系统**

- `movement.ts`：`dx` 限幅 `moveSpeed*dt`；`anchorX` 夹在 `[bounds.minX, bounds.maxX]`；`nextZ = world.anchorZ + (config.controls.autoAdvance ? config.controls.autoAdvanceSpeed * dt : 0)`，若 `world.anchorHoldZ !== null` 则 `nextZ = Math.min(nextZ, world.anchorHoldZ)`。删除 `pushOutOfAlivePillars` 对锚点的调用（保留蓝兵个体对石柱的碰撞推出）。
- `input.ts` 实现上述签名与一维 `PointerBuffer`；同步更新 `tests/ui-input-guard.test.ts` 若引用了旧签名（守卫函数签名未变应直接过）。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 改为纯横向输入与自动向前推进并忽略纵向指令"`

---

### Task 3: 直线平行箭射击（去索敌/预约）与武器伤害载体

**Files:**
- Modify: `src/sim/systems/combat.ts`
- Modify: `src/sim/world.ts`（`compactArrows` 去掉 `aresUid`/`redReservations`）
- Test: `tests/combat.test.ts`（重写射击相关测试）

**Interfaces:**
- Consumes: `World.arrowCount/ax/az/vx/vz/age/admg`、`config.archer.{damage, fireInterval, range}`、`config.arrow.{speed, maxActive}`、`weaponStreamCount`（本 Task 先在 `combat.ts` 或 `src/sim/systems/weapon.ts` 导出纯函数 `weaponStreamCount(level: number, cfg: BalanceConfig): number`，返回 `min(maxStreams, 1 + floor(max(0, level) / streamsEveryLevels))`）。
- Produces:
  - `updateBlueShooting(dt: number, world: World): void`：每个存活蓝兵 `bcool <= 0` 时开火，`bcool = fireInterval`；发射 `weaponStreamCount(world.weaponLevel, world.config)` 支箭，横向偏移 `(s - (n-1)/2) * cfg.weapon.streamSpacing`，`vx = 0`、`vz = arrowSpeed`，单箭伤害快照 `admg = archer.damage * world.config.tier.mergeK ** ((world.btier[i] ?? 1) - 1) * cfg.weapon.damageMul ** world.weaponLevel`（PR1 `btier` 全 1、`weaponLevel=0` 时即 `archer.damage`）；正前方无目标也照常发射。超出 `maxActive` 时本 tick 剩余箭丢弃且冷却照常重置。
  - `updateArrows(dt: number, world: World): void`：直线推进（保留通用 `vx/vz` 线段求交），对红兵圆（半径用 `config.red.hitRadius`，不加魔法数 `+0.06`）、Boss 圆（`bodyRadius`）、石柱 AABB 求最早 `t`，只结算最近一个目标：扣血 `min(hp, admg)` 记入 `recordDamage(actual)`；红兵死计入 `stats.redKilled`，Boss 死由 `cleanupDeadBosses` 回收并推进 `stats`/`bossesKilled` 与 `bossDie` 事件，石柱归零置 `alive=false` 并发 `pillarBreak`。箭无命中时超过 `range / arrow.speed` 秒消失。性能优化：先按 `Math.abs(world.rx[r] - ax[a]) <= rHitRadius` 与纵向包围盒快速过滤再调用 `segmentCircleT`。

- [ ] **Step 1: 写失败测试并跑 RED**

在 `tests/combat.test.ts` 写（测试用 `makeTestLevel()`、`makeTestConfig(c => { c.controls.autoAdvance = false; })`，并清空 `w.bosses.length = 0`）：
1. **不吸火直线穿透门**：蓝兵在 `x=0` 前方 `z=6` 摆 1 只存活红兵（偏开 `x=3` 另放一只红兵），断言射击时 `vx === 0` 全部成立；蓝兵站在红兵侧方 `x = 3` 而红兵在 `x = 0`（偏离列线）时，射出的箭不会拐弯命中该红兵（红兵存活，`redCount` 不变）。
2. **门不挡箭**：在蓝兵与红兵之间放一扇 `alive=true` 的门（z 在红兵之前），跑足够 tick 后红兵死亡、门仍 `alive=true`。
3. **正前方无目标也发射**：前方空无一物，`updateBlueShooting` 后 `arrowCount > 0` 且所有 `vx` 为 0；箭飞行超过 `range` 后自动清理。
4. **命中先后与伤害诚实**：蓝兵对齐两根一前一后的石柱（近柱 `hp=3`、远柱 `hp=5`），近柱碎裂前远柱 `hp` 不减少；每支箭只命中一个目标即消失。

Run: `npx vitest run tests/combat.test.ts` → 预期 FAIL。

- [ ] **Step 2: 实现直线射击与箭碰撞**

删除 `acquireTarget`、`isTargetVisible`、`Candidate`、预约 Map 逻辑；保留近战/红兵移动函数暂留原位（Task 4 改近战伤害公式）。`world.ts` 清理 `releaseRedReservation` 及相关调用。注意 `tests/balance-sim.test.ts` 若引用旧 `scripts/bot.ts` 行为导致失败，同步最小调整 `scripts/bot.ts` 使其只输出横向 `dx`（`dz: 0`）即可先通过编译（机器人在 Task 10 全面重写，旧 balance 测试允许在本 PR 最后 Task 替换新目标前暂时收窄）。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 改为正前方直线平行箭并移除索敌预约机制"`

---

### Task 4: HP 近战单体互殴、Boss 新缠斗 FSM 与段控制器 `segments.ts`

**Files:**
- Modify: `src/sim/systems/combat.ts`（`updateMelee`、`updateRedMovement`）
- Modify: `src/sim/systems/boss.ts`（重写 FSM）
- Create: `src/sim/systems/segments.ts`（替代并删除 `src/sim/systems/waves.ts`）
- Modify: `src/sim/world.ts`（接入 `updateSegments`；`spawnBoss` 接 `slamDamage`；`tick` 顺序）
- Modify: `tests/boss-waves.test.ts`（重写为 `tests/boss-segments.test.ts` 或原文件重写）及 `tests/combat.test.ts` 近战测试

**Interfaces:**
- Consumes: `SegmentDef`（Task 1）、`world.anchorHoldZ`、`config.boss.*`、`config.red.*`。
- Produces:
  - `updateRedMovement(dt, world)`：未激活红兵在锚点距家 `homeDist <= ractivation` 或距锚点 ≤2 时激活；激活后向 `(anchorX, anchorZ)` 追踪，若已在某蓝兵 `meleeRange` 内则停止移动（不贴身重叠），驻守兵仍受 `guardLeash` 约束。
  - `updateMelee(dt, world)`：用蓝兵空间网格；红兵 `rcool` 只在贴身有蓝兵时递减，到点找 **1 个最近蓝兵**扣 `config.red.damageBase * K^(rtier[i]-1)` 伤害并重置 `rcool = config.red.attackInterval`；蓝兵各自 `bmelee` 冷却到点时找 `meleeRange` 内 1 个最近红兵扣 `K^(btier[j]-1) * config.red.blueMeleeBaseDamage` 伤害并重置 `bmelee = config.red.blueDamageInterval`。蓝兵死按 `bhp <= 0` 回收并累加 `stats.powerLostMelee += K^(btier-1)`（模型数另在 HUD 换算显示，或同时记 `stats.meleeLost` 槽位数）；红兵死计入 `redKilled` 并发 `mobDie` 事件。
  - `updateBosses(dt, world)`：
    - `approach`：横向以 `chaseXSpeed` 朝 `anchorX` 靠拢，纵向朝 `Math.min(boss.z, world.anchorZ + standoffDist)` 以 `speed` 逼近；受存活石柱 `pushCircleOutOfAabb` 推出；当 `Math.abs(boss.z - world.anchorZ) <= slamTriggerDist` 时进入 `windup`，`timer = windup`，`lockX = anchorX`、`lockZ = anchorZ`。
    - `windup`：`timer -= dt`；到 0 时对 `hypot(bx - lockX, bz - lockZ) <= slamRadius` 的蓝兵扣 `boss.slamDamage`（真实伤害减 `bhp`），统计 `bhp <= 0` 的槽位清除并累计 `stats.powerLostSlam` 与 `killed`，发 `{ type: 'slam', x, z, radius, killed }`，进入 `recover`（`timer = recover`）。
    - `recover`：倒计时结束回 `approach`。
  - `updateSegments(dt: number, world: World): void` 状态机（`world.level.segments` 按下标 `currentSegment - 1` 读取）：
    - `world.currentSegment` 从 1 开始，构造时实例化第 1 段（`spawnSegmentContent(world, seg)` 把 `seg.gates`/`seg.pillars`/`seg.mobs` 加进 `world.gates`/`world.pillars`/红兵池，发 `{ type: 'segmentStart', segment: s }`）。注意 `world.pillars` 初始为空，门/柱用递增唯一 `id`。
    - `approach`：`world.anchorHoldZ = null`；当 `world.anchorZ >= seg.bossTriggerZ` 时生成 `seg.boss`（调 `spawnBoss(seg.boss.x, seg.boss.z, seg.boss.hp, seg.index, seg.slamDamage)`，并按 `seg.boss.escort` 用 `spawnRedGroup` 在 Boss 后方生成护卫），设 `segmentPhase = 'boss'` 并令 `world.anchorHoldZ = seg.playerHoldZ`（同时把本 tick `anchorZ` 立即夹到 `<= playerHoldZ`）。
    - `boss`：保持 `world.anchorHoldZ = seg.playerHoldZ`；当 `world.bosses.length === 0`（且已生成过 Boss 进入此分支）：`bossesKilled++`；若 `currentSegment >= level.segments.length`：清空剩余红兵、`world.phase = 'victory'`、发 `{ type: 'gameOver', victory: true }`；否则清空剩余红兵（`clearReds` 辅助函数），设 `segmentPhase = 'intermission'`、`segmentTimer = curve.intermissionSeconds`（放 `BALANCE.segmentIntermissionSeconds` 或 `config` 新字段 `segment: { intermissionSeconds: number; despawnBehind: number }` 加到 `BalanceConfig`，默认 `intermissionSeconds = 1.0`、`despawnBehind = 22`——**必须放 balance.ts 不写死**）。
    - `intermission`：`world.anchorHoldZ = null`，`segmentTimer -= dt`；到 ≤0 时 `currentSegment++`、生成新段内容、`segmentPhase = 'approach'`。
    - 每 tick 末尾回收身后垃圾：从 `world.gates` 与 `world.pillars` 数组中原地移除 `z < world.anchorZ - config.segment.despawnBehind` 的项。
  - `World` 公开方法 `clearReds(): void`（把全部红槽位标记死亡并 `compactReds`，不刷 `mobDie` 特效事件）与 `loadSegmentContent(seg: SegmentDef): void`。`tick` 顺序固定：`updateMovement` → `updateSegments`（控制停线与生成）→ `updateGates` → `updateCombat`（含 `cleanupDeadBosses`）→ `updateBosses`（`blueCount > 0` 时）→ 检测失败 `blueCount === 0`（若同 tick 胜利优先于失败：关底 Boss 死判 victory 后 `phase !== 'playing'`，失败分支不再覆盖 victory）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/combat.test.ts` 近战新增：
- Lv1 蓝兵 `bhp` 初始为 `hp1`（默认 4），红兵近战攻击一次后蓝兵未死但 `bhp` 减少 `red.damageBase`，红兵本身不因接触立刻死亡；冷却归零且仍贴身才打第二次。
`tests/boss-segments.test.ts`：
- Boss 在 `approach` 纵向逼近但不小于 `standoffDist` 太远/不死锁：`boss.z - anchorZ` 收敛到 ≤ `slamTriggerDist` 并进入 `windup`；`windup` 期间红圈 `lockX/lockZ` 锁定不变。
- **纯横向躲锤**：Boss `windup` 触发后输入纯横向 `dx`（`dz = 0`）持续 `(slamRadius + 1) / moveSpeed` 秒，`slam` 事件 `killed === 0`（圈内无滞留兵时）。
- **红圈锤真实伤害与兵阶红利**：圈内满血 Lv1 兵（`bhp=hp1=4`）在 `slamDamage >= 4` 时死亡；把槽位 `btier[i]` 设为 3（`maxHp = hp1*9=36`）并把 `bhp` 设为 36 再挨同样一锤，兵不死且 `bhp` 减少 `slamDamage`。
- **路缘锁定测试（Review Focus #1）**：分别令 `anchorX = bounds.minX + 0.2` 与 `bounds.maxX - 0.2` 触发 `windup` 并把 `lockX = anchorX`，随后朝路内侧横移，验证在 `windup` 结束前能到达 `|bx - lockX| > slamRadius`（不被路缘锁死）。
- **段落推进闭环**：第 1 段 Boss 死后 `clearReds` 清掉残余红兵并进入 `intermission`（期间 `anchorHoldZ === null` 可继续前推），计时结束后 `currentSegment === 2` 且生成第 2 段门柱；最后一关段 Boss 死后 `phase === 'victory'`、红兵清空；蓝兵全灭时 `phase === 'defeat'`。
- **镜头后回收**：`anchorZ` 推进超过 `zStart + despawnBehind + 30` 后，早期段落在身后的未吃 `gate.z` 均 ≥ `anchorZ - despawnBehind` 或已被消费，`world.gates.length` 有界不随里程线性膨胀。

Run: `npx vitest run tests/combat.test.ts tests/boss-segments.test.ts` → 预期 FAIL。

- [ ] **Step 2: 实现上述近战、Boss 与段控制器**

`BalanceConfig` 补 `segment: { intermissionSeconds: number; despawnBehind: number }` 默认 `{ intermissionSeconds: 1.0, despawnBehind: 22 }`。删除 `waves.ts`；更新 `scripts/bot.ts` 与 `tests/balance-sim.test.ts` 使引用适配（旧 balance 测试可替换为“基准关当前固定配置下默认 smart 横向控制器能击杀第 1 段 Boss 或存活满 30 秒且指令无 NaN”过渡测试，最终 PR4 重写完整胜率断言）。

- [ ] **Step 3: 浏览器试玩前准备 + 验证提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 实现血量近战、横向躲锤 Boss FSM 与分段里程推进状态机"`

---

### Task 5: PR1 渲染/HUD/音效适配、真实浏览器试玩与合并 PR1

**Files:**
- Modify: `src/render/GameRenderer.ts`、`src/render/geometryFactory.ts`
- Modify: `src/ui/hud.ts`、`src/audio/sound.ts`（若处理 `waveStart` 事件名）
- Modify: `src/game.ts`、`CHANGELOG.md`

**Interfaces:**
- Consumes: Task 1–4 的 `World`/`SimEvent`。
- Produces（供 PR2/PR3 复用）：
  - `GameRenderer` 桥面/路缘/缝线/地面/水墨背景全部跟随 `world.anchorZ`（桥面宽改为 `maxX - minX + 4` 或固定 ≥22 以覆盖 `[-9,9]` 加边沿；桥中心 `z = anchorZ + 60`，缝线按 `anchorZ` 取整周期循环排布，远山背景组按 `anchorZ` 平移保持相对位置不变，保证无限里程永远在路上）。可用纯函数 `computeWorldAnchors(anchorZ: number)` 导出或内聚私有方法。
  - `GameRenderer` 中门/石柱/Boss 网格移除时：门共享的 `BoxGeometry`/`PlaneGeometry` 提为实例级共享字段只创建一次，`resetVisuals` 与移除时释放每门独立 `Material`（纹理走缓存不销毁），石柱移除 `mesh.geometry.dispose()`/`material.dispose()`，修复重开资源泄漏。
  - `Game.startLevel(level: number, seed?: number): void`：创建新 `World`、重置渲染与标签、清输入、设 `mode = 'playing'`；`restart()` 调 `this.startLevel(this.currentLevel, this.world.seed)`（`currentLevel` 字段 PR3 接选关）。`SoundSystem` 支持 `'segmentStart'`（或忽略该事件不报错）。
  - HUD 不引用已删除字段，显示当前段、蓝模型数与 Boss 血。

- [ ] **Step 1: 更新 `hud.ts`/`sound.ts`/`GameRenderer.ts`/`game.ts` 并跑全绿**

Run: `npm run lint && npm run test && npm run build`
Expected: 全绿（`render-factory.test.ts` 仍通过）。

- [ ] **Step 2: 启动本地 Vite，用真实浏览器（chrome-devtools MCP）黑盒试玩 PR1**

实测：点「开始战斗」→ 横向拖动与 `A/D` 移动且纵向自动前进 → 箭只向正前方直飞不斜飞 → 遇见 Boss 停线、红圈横移可躲开 → 死亡后真实鼠标点击六边形按钮能重开。

- [ ] **Step 3: CHANGELOG 追加 Unreleased、提交、PR、CI 合并**

`CHANGELOG.md` `[Unreleased]` 加 `### Changed`/`### Fixed` 条目（横向自动推进、直线箭、HP 近战与真伤锤击、无边界桥面跟随）。
Commit → push `feat/lateral-straight-combat` → `gh pr create`（填模板）→ `gh pr checks --watch` → `gh pr merge --squash --delete-branch` → `git checkout main && git pull origin main`。

---

### Task 6: 兵阶守恒合成、当量账本与红兵预算分配（PR2 起）

在新分支 `feat/tier-merge-weapon-gates`（从最新 `main` 切）执行。

**Files:**
- Create: `src/sim/systems/squad.ts`
- Modify: `src/sim/world.ts`（槽位增兵/扣兵/合并入口、`blueEquivalent` getter、`stats`）
- Test: `tests/squad-conservation.test.ts`（新建）

**Interfaces:**
- Consumes: `World` 槽位数组 `bx/bz/bcool/btier/bhp/bmelee` 与 `rx/.../rtier/rhp/rmaxhp`。
- Produces（纯函数与 World 辅助，供 `gates.ts`/`segments.ts`/`sim` 使用）：
  - `tierFactor(tier: number, mergeK: number): number` → `mergeK ** (Math.max(1, tier) - 1)`（`tier` 非有限时按 1）。
  - `maxBlueHp(tier: number, cfg: BalanceConfig): number` → `cfg.archer.hp * tierFactor(tier, cfg.tier.mergeK)`。
  - `blueEquivalent(world: World): number` → `Σ tierFactor(btier[i], K)`（`i < blueCount`）。`World` 添加 `get blueEquivalent(): number` 委托它。
  - `redEquivalent(world: World): number` → `Σ tierFactor(rtier[i], K)`。
  - `distributeBudgetCanonical(budget: number, mergeK: number): Array<{ tier: number; count: number }>`：非负整数预算做 base-`K` 拆分（循环 `b = Math.floor(budget)`，`tier=1` 起取 `digit = b % K`，`digit > 0` 则 push `{tier, count: digit}`，`b = Math.floor(b / K)`，`tier++`），返回严格满足 `Σ count*K^(tier-1) === budget` 且每项 `count ∈ [1, K-1]`。
  - `addBluePower(world: World, amount: number, originX?: number, originZ?: number): number`：取非负整数 `n = max(0, floor(amount))`，加入 `n` 个 `tier=1`、满血 Lv1 新兵（均匀散布在门位附近 ±1.2 内，用 `world.rng`），随后 `enforceBlueSlotCap(world)`，返回实际增加当量（调用前后 `blueEquivalent` 差值严格为 `n`）。
  - `multiplyBluePower(world: World, factor: number): void`：正整数 `m = max(1, floor(factor))`，为每个现有槽位复制 `m-1` 个同 `tier`、同血量比例（`bhp / maxBlueHp(tier, cfg)`）的新兵，然后 `enforceBlueSlotCap(world)`；保证若复制前无损则合并后 `E` 精确乘 `m`。
  - `enforceBlueSlotCap(world: World): void`：当 `blueCount > cfg.limits.blueSlotCap` 循环合并：在 `count[tier] >= mergeK` 的 tier 中选数量最多者（并列取最小 tier；若所有 tier 均 `< mergeK` 仍超槽的极端兜底则直接取最小非空 tier 执行一次合并并测试覆盖该分支行为），按槽位升序取前 `mergeK` 个同 tier 兵，血量比例继承（新 `hp = maxBlueHp(t+1) * clamp(avg(hp_i / maxHp_i), 0.05, 1)`），移除旧槽并压紧数组，直到槽位数 ≤ `blueSlotCap`。更新 `stats.peakEquivalent = max(peakEquivalent, E)`。
  - `spawnRedGroupBudget(world: World, cx: number, cz: number, budget: number, cols: number, spacing: number, activationRange: number, engaged: boolean): void`：用 `distributeBudgetCanonical` 生成各 tier 红兵（`rtier = tier`，`rmaxhp = rhp = config.red.baseHp * tierFactor(tier, K)`），并入全局红池后调用 `enforceRedSlotCap(world)`。
  - `enforceRedSlotCap(world: World): void`：与蓝兵同规则的全局 k 合 1 守恒合并（压缩所有红兵平行数组），使 `redCount <= cfg.limits.redSlotCap`。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/squad-conservation.test.ts`：
1. `distributeBudgetCanonical` 对 `budget ∈ {0, 1, 2, 3, 7, 26, 1000, 99999}` 与 `K=3` 精确满足 `Σ count*K^(t-1) === budget` 且 `count` 在 `1..2`。
2. `addBluePower` 在 `blueSlotCap = 20`、`mergeK = 3` 下连加 500 次 `+7`：`E` 精确为 `500*7 = 3500`（整数精度 `toBe`），`blueCount <= 20`，`maxHp` 对应兵阶满足公式。
3. **连乘不截断（Review Focus #3）**：`E=10` 起连吃 12 次 `×3`，断言 `E` 精确为 `10 * 3^12`（> 旧 1500 上限），模型数恒 ≤ `blueSlotCap`，无 `NaN`。
4. 合并残血继承：造 3 个半血 Lv1 兵合成 1 个 Lv2 兵后 `hp < maxBlueHp(2)` 且血量比例约为 `0.5`。
5. **红兵多组全局超槽守恒（Review Focus #4）**：分 10 组各刷 `budget = 300`（总预算 3000），在 `redSlotCap = 30` 下每刷完一组都断言 `redCount <= 30`，全部刷完且未战斗时 `redEquivalent === 3000` 且 `Σ rmaxhp / red.baseHp === 3000`（整数当量精确或 `<1e-6` 浮点误差）。

Run: `npx vitest run tests/squad-conservation.test.ts` → FAIL。

- [ ] **Step 2: 实现 `squad.ts` 与 World 集成**

注意 TypedArray 容量按 `limits.blueSlotCap`/`redSlotCap` 预分配不够装“先加后合并”的瞬时溢出：容量按 `Math.max(2048, cap * 4)` 预分配（蓝池瞬时容量常量放 `World` 顶部 `POOL_BUFFER_CAPACITY` 并注释说明仅作合并前临时缓冲，场上存活数永远 ≤ cap），或 `addBluePower` 分批加入边加边合并（更省内存！**选定分批循环加入：每加一批立即检查超 cap 就合并**，瞬时数组长度永不超过 `cap + mergeK`）。数组容量预分配为 `cap + mergeK + 8` 即可严格封顶。红池同理。`spawnBlue(n, ...)` 保留为调用 `addBluePower(world, n, originX, originZ)` 的薄封装（但注意 `n` 当量而不是原始模型只数——更新旧测试期望值或提供 `spawnBlueModels` 测试辅助；推荐 `spawnBlue(n, ...)` 直接走 `addBluePower` 并更新 Task 1 测试注释：当 n ≤ cap 时二者一致，全过）。`spawnRedGroup` 的 `count` 参数改调 `spawnRedGroupBudget`（`budget = count`）。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿（若有旧测试把红兵当 1 血看待失败，更新该测试按 `red.baseHp` 计算所需箭数）。
`git add -A && git commit -m "feat: 实现守恒兵阶合成与红兵进制预算全局容量控制"`

---

### Task 7: 三类门（加/乘/装备）与 `groupId` 互斥、武器乘区接入

**Files:**
- Modify: `src/sim/systems/gates.ts`
- Modify: `src/sim/systems/combat.ts`（若武器射流逻辑需导出给测试与 HUD）
- Modify: `src/sim/systems/segments.ts`（红兵组改调 `spawnRedGroupBudget` 传 `budget`，Boss 护卫也按 `budget`）
- Test: `tests/gates-weapon.test.ts`（新建）与更新 `tests/movement-gates.test.ts`

**Interfaces:**
- Consumes: `addBluePower`、`multiplyBluePower`、`spawnRedGroupBudget`、`weaponStreamCount`（Task 3）。
- Produces:
  - `computeGateResult(count: number, op: GateOp, value: number): number`：纯函数 `'add'` 为 `count+value`，`'mul'` 为 `count*value`，`'sub'` 为 `max(0, count-value)`；对非有限/负 value 做有限保护；返回值不乘 `maxBlue` 上限。`gateLabel(g)` 对 `kind === 'weapon'` 返回 `武器+${g.value}`（或紧凑 `弓+${value}`，选定 `'武+'` 过长则 `+N武`？中文清晰：`武器+1` 在 2.3 宽门牌上字偏小，统一用 `武+${g.value}` 或图标+`+${g.value}`——选定标签字符串 `武器+${g.value}`，渲染字号按长度自适应已有逻辑），对 `add` 正数 `+N`、负数 `-N`（绝不出现 `+-`）、`mul` `×m`、`sub` `-N`。
  - `updateGates(world: World): void`：按下标升序遍历 `world.gates`，跳过 `!alive`；任一蓝兵槽位中心重叠门矩形（`|bx-g.x| <= halfWidth+padX` 且 `|bz-g.z| <= halfDepth+padZ`）即触发：
    - `kind === 'weapon'`：`world.weaponLevel += value`，`stats.weaponGained += value`，发 `{ type: 'gate', x, z, label: gateLabel(g), added: 0 }`（`added: 0` 表示非人数，渲染可据 `kind` 或新增事件字段？给事件加 `kind: GateKind` 可选字段更清晰：`{ type: 'gate'; x; z; label; added; kind: GateKind }`）。
    - `kind === 'unit'` 且 `op === 'add'`：`world.addBluePower(value, g.x, g.z)`，`delta = world.blueEquivalent - before`。
    - `kind === 'unit'` 且 `op === 'mul'`：`world.multiplyBluePower(value)`，`delta = world.blueEquivalent - before`。
    - 若 `g.groupId !== undefined`：把 `world.gates` 中所有其它 `alive && groupId === g.groupId` 的门立即设 `alive = false`（同 tick 后续循环跳过它们，不发额外事件）。
    - `g.alive = false`，当 `delta !== 0` 更新 `stats.gateGain`（只累计正增兵或净值按原规则正增部分），发 `gate` 事件。
- `segments.ts` 中 `mobs` 与 Boss 护卫生成改调 `spawnRedGroupBudget(world, cx, cz, budget, ...)`（`MobGroupDef.budget` 已由 Task 1 加好）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/gates-weapon.test.ts`（测试用 `autoAdvance=false`）：
1. **同组互斥（Review Focus #2）**：放两扇 `groupId: 7` 的门在左 `x=2`（`add +10`）和右 `x=-2`（`mul ×3`），故意摆宽阵型/两个槽位使同 tick 两扇都重叠：只结算数组序靠前那扇，另一扇 `alive === false`，`gate` 事件只出现 1 次；不同 `groupId` 或无 `groupId` 两扇同 tick 可先后生效。
2. `add` 不被 1500 截断：蓝兵模型槽位在 cap 内，`+100000` 后 `E` 精确增加 100000 且 `blueCount <= blueSlotCap`。
3. `mul ×3` 在 `E=120` 时执行后 `E` 精确为 `360`，模型数仍 ≤ cap。
4. 武器门：接触 `kind:'weapon', value:1` 的门后 `weaponLevel` 加 1、人数当量 `E` 不变；`weaponStreamCount` 在 `weaponLevel = 0, 2, 3, 6` 下分别返回 `1, 1, 2, 3`（默认参数下），且发射的箭 `vx` 全为 0、相邻平行箭横向间距等于 `streamSpacing`。
5. `gateLabel` 边界：`{op:'add', value:-3}` 标签为 `'-3'` 而非 `+-3`。

Run: `npx vitest run tests/gates-weapon.test.ts` → FAIL。

- [ ] **Step 2: 实现 `gates.ts`、事件字段与 `segments.ts` 预算接入**

同步在 `GameRenderer.consumeEvents` 里让 `gate` 事件对 `kind === 'weapon'` 渲染金色/青色光环（不报错）；`SoundSystem` 对 `gate` 事件照常播音效。更新 `tests/movement-gates.test.ts` 中旧 `computeGateCount` 引用为 `computeGateResult` 与新签名。

- [ ] **Step 3: 验证并提交**

Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 接入加减乘武器三类门互斥逻辑与装备多重箭乘区"`

---

### Task 8: PR2 兵阶视觉、装备门外观、高阶红兵血条标签、试玩与合并 PR2

**Files:**
- Modify: `src/render/geometryFactory.ts`
- Modify: `src/render/GameRenderer.ts`
- Modify: `src/ui/labels.ts`
- Modify: `src/ui/hud.ts`
- Test: `tests/render-factory.test.ts`

**Interfaces:**
- Consumes: `world.btier/weaponLevel/blueEquivalent/rtier/rhp/rmaxhp`、`gate.kind`。
- Produces:
  - `geometryFactory.ts` 纯函数（供测试与渲染）：`tierVisualScale(tier: number): number`（`min(1.85, 1 + 0.2 * (tier - 1))`，下限 1）、`blueTierColor(tier: number): number` 与 `redTierColor(tier: number): number`（返回调色板 hex 数，Lv1 为 `FACTION_COLORS.blue`/`red`，高阶颜色随 tier 改变且相邻常见档位可区分，高 tier 超出表长循环或封顶）。
  - `GameRenderer`：蓝/红 `InstancedMesh` 材质主色设为白色（`0xffffff`）以让 `setColorAt` 呈现真实兵阶色，容量按 `blueSlotCap`/`redSlotCap`（或 `cap + mergeK`）；每帧按 `btier`/`rtier` 写 `scale` 与 `color`（`instanceColor.needsUpdate = true`）。装备门（`kind === 'weapon'`）牌体用青/翡翠色（`0x12b5a5`），单位乘法门用金黄色或亮蓝区分（配置色板），标签文字复用自适应字号。`gate` 事件对武器门发金色环。
  - `WorldLabels`：新增固定池 `RED_HP_POOL_SIZE = 36` 个预创建 DOM 元素（不反复 create/remove），每帧挑选 `rtier[i] >= 2 && rhp[i] > 0` 中距锚点最近的最多 36 个红兵，显示 `Math.ceil(rhp[i])` 小字（带血条或描边白字），位置 `project(rx[i], 1.5 * tierVisualScale(rtier[i]), rz[i])`；其余池元素 `display = 'none'`。`clear()` 隐藏所有池元素。
  - `hud.ts` 左上/面板先用纯文本接入新指标：`蓝方当量兵力` 显示 `Math.round(world.blueEquivalent)`、`模型 ${world.blueCount}/${world.config.limits.blueSlotCap} · 武器 Lv.${world.weaponLevel}`（`E` 的 K/M/B 格式化函数 `formatPower(n: number): string` 本 Task 写在 `src/ui/format.ts` 并单测：`< 10000` 原整数，`>=1e4` 用 `K`，`>=1e6` 用 `M`，`>=1e9` 用 `B`，保留至多 2 位小数去尾零）。

- [ ] **Step 1: 先写纯函数测试**

`tests/render-factory.test.ts` 增断言 `tierVisualScale(1)===1`、`tierVisualScale(10) <= 1.85`、`blueTierColor(1) === FACTION_COLORS.blue`、`blueTierColor(2) !== blueTierColor(1)`；新建 `tests/format.test.ts` 测 `formatPower(9999) === '9999'`、`formatPower(12500) === '12.5K'`、`formatPower(3_400_000) === '3.4M'`。

Run: `npx vitest run tests/render-factory.test.ts tests/format.test.ts` → FAIL。

- [ ] **Step 2: 实现视觉/标签/HUD 与浏览器实测后合并 PR2**

实现上述代码，跑 `npm run lint && npm run test && npm run build` → 全绿。
用本地 Vite + 真实浏览器实测：装备门青色显示 `武器+1`、碰到后 `weaponLevel` 增加、平行箭数量在达到 3 级时变 2 支；高阶红兵头顶出现 HP 数字；吃多个 `×2` 或 `+N` 导致超 160 槽时触发合并且模型不爆屏；按钮真实点击正常。
更新 `CHANGELOG.md` `[Unreleased]` → 提交 → push → `gh pr create` → CI 绿 → squash 合并 → 回最新 `main`。

---

### Task 9: 自相似关卡生成器 `levelGen.ts` 与关卡循环生成（PR3 起）

从最新 `main` 切分支 `feat/multi-level-loop`。

**Files:**
- Create: `src/sim/levelGen.ts`
- Modify: `src/config/levels.ts`
- Modify: `src/sim/world.ts`（构造函数支持 `levelNumber` 或配置注入）
- Test: `tests/level-gen.test.ts`

**Interfaces:**
- Consumes: `LEVEL_CURVE`、`createRng`、`SegmentDef`、`LevelConfig`。
- Produces:
  - `LevelCurveConfig` 与 `LEVEL_CURVE`（在 `src/config/levels.ts`）：
    - `segmentsPerLevel: number`（4）、`segmentLength: number`（130）
    - `levelGrowth: number`（关卡公共指数因子 `FL(lvl) = levelGrowth^(lvl-1)`，默认 `1.75` 初值待校准）
    - `segmentGrowth: number`（段因子 `FS(s) = segmentGrowth^(s-1)`，默认 `1.32` 初值待校准）
    - `bossEngageOffset: number`（`bossTriggerZ(s)` 相对段尾偏移，默认 `26`；`playerHoldZ = bossTriggerZ`）
    - `initialEBase: number`（默认 `8`）、`initialWeaponBase: number`（`0`）、`initialWeaponPerLevel: number`（`0`）
    - `bossHpBase: number`（默认 `800` 初值待校准）、`redBudgetBase: number`（默认 `36` 初值待校准）
    - `bossEscortShare: number`（Boss 护卫占总红预算比例，默认 `0.35`）
    - `mobGroupWeights: number[]`（普通红兵组切分权重，默认 `[0.6, 0.4]`，归一化后各组预算之和精确等于扣除护卫预算后的段红预算）
    - `columnsX: number[]`（三列世界 X，默认 `[5.8, 0, -5.8]`）
    - `choiceRowsPerSegment: number`（默认 `3`）、`choiceRowStartOffset: number`（段内首排门相对 `zStart` 偏移，默认 `14`）、`choiceRowSpacing: number`（默认 `16`）
    - `gateAddPool: number[]`（基础加法门面值，默认 `[1, 3, 5, 10, 20]`）、`gateMulPool: number[]`（默认 `[2, 3]`）、`mulChance: number`（默认 `0.35`）
    - `weaponGatesPerSegment: number`（默认 `2`）、`weaponGateValue: number`（默认 `1`）
    - `microChainOffsetX: number`（微门链世界 X，默认 `6.4`）、`microGatesPerChain: number`（默认 `10`）、`microGateSpacing: number`（默认 `3.2`）、`microGateValue: number`（基础值，默认 `1`）
    - `pillarLowHp: number`（默认 `3`）、`pillarHighHp: number`（默认 `799`）、`pillarHpScaleWithLevel: boolean`（默认 `false` 保持标志性数字 3/799；参数化在配置里）
    - `bossHpFor(level: number, segment: number, curve: LevelCurveConfig): number` → `round(bossHpBase * levelGrowth^(level-1) * segmentGrowth^(segment-1))`
    - `slamDamageFor(level: number, segment: number, cfg: BalanceConfig, curve: LevelCurveConfig): number` → `round(boss.slamDamageBase * levelGrowth^(level-1) * segmentGrowth^(segment-1))`（调用方在 `levelGen.ts` 内读取 `BALANCE.boss.slamDamageBase` 或传 config）
    - `redBudgetFor(level: number, segment: number, curve: LevelCurveConfig): number` → `round(redBudgetBase * levelGrowth^(level-1) * segmentGrowth^(segment-1))`
  - `levelGen.ts` 纯函数：
    - `levelSeed(level: number, baseSeed = 20270101): number`（`>>> 0` 混合整数 hash，确定性）。
    - `initialBluePower(level: number, curve: LevelCurveConfig): number` → `round(initialEBase * levelGrowth^(level-1))`。
    - `initialWeaponLevel(level: number, curve: LevelCurveConfig): number` → `floor(initialWeaponBase + initialWeaponPerLevel * (level - 1))`。
    - `gateAddScale(level: number, segment: number, curve: LevelCurveConfig): number` → `levelGrowth^(level-1) * segmentGrowth^(segment-1)`。
    - `generateLevelConfig(level: number, seed: number, curve: LevelCurveConfig): LevelConfig`：构造完整 `LevelConfig`（`name: 第 ${level} 关`、4 个段、`bounds: { minX: -9, maxX: 9 }`、`anchorStart: { x: 0, z: 2 }`、`initialBlue` 字段由 `initialBluePower(level, curve)` 填（语义改为初始当量，类型注释写明））：
      - 每段 `s`：`zStart = (s-1) * segmentLength`，`bossTriggerZ = s * segmentLength - bossEngageOffset`，`playerHoldZ = bossTriggerZ`。
      - `s` 段 `choiceRowsPerSegment` 排三选一抉择门：每列 `x = columnsX[c]`，门绑定 `groupId = segUniqueGroupCounter++`；同组三门中随机选一门为 `mul`（概率 `mulChance` 或按权重使每排 0–1 个乘法门，配置 `mulChance` 控制该排是否出现乘法门以及放在哪一列，其余两列为 `add`），`add` 面值 = `max(1, round(抽 gateAddPool * gateAddScale))`，`mul` 倍率从 `gateMulPool` 抽。
      - 微门链：在 `microChainOffsetX` 列铺 `microGatesPerChain` 扇不带 `groupId` 的 `add` 门（面值 = `max(1, round(microGateValue * gateAddScale))`），链前放 `pillarLowHp`（3）低血小石柱（居中挡在该列门前 `z = zStart + ...`）以及另一路大奖位放 `pillarHighHp`（799）高血柱并在其后放 `mul` 或武器大奖门（不带 groupId 或独立 groupId 均可，使其成为高风险高回报支线）。
      - 装备门：`weaponGatesPerSegment` 扇 `kind: 'weapon'` 门（独立或带互斥 `groupId` 放在抉择排附近但不能与坏门同组导致吃了就亏，选独立无 groupId 靠玩家横向走位拾取，或在门阵间隙中列与边路交叉放）。
      - **Boss 交战区净空约束**：每段 `pillars` 的 `z` 全部 `< seg.bossTriggerZ - engageClearMargin`（`engageClearMargin = 8` 放配置），确保 Boss 追击/停线区域内没有任何石柱卡 Boss 或挡死直射弹道。
      - 红兵 `mobs`：总预算 = `redBudgetFor(level, s, curve)`，`escort = round(total * bossEscortShare)`，剩余预算按 `mobGroupWeights` 归一切分成整数（最大余数法保证各组之和精确等于目标整数预算），写入各 `MobGroupDef.budget`；`boss` 字段填 `{ x: 0, z: bossTriggerZ + 18, hp: bossHpFor(...), escort }`（`boss.z` 是绝对生成位置，需在玩家射程内由 approach 自行逼近）、`slamDamage: slamDamageFor(...)`。
  - `LEVEL_1` 改为 `generateLevelConfig(1, levelSeed(1), LEVEL_CURVE)`（或 `LEVEL_1` 仅作默认曲线示例，由 `World` 统一调用 `generateLevelConfig`）。

- [ ] **Step 1: 写失败测试并跑 RED**

`tests/level-gen.test.ts`：
1. 确定性：`generateLevelConfig(5, levelSeed(5), LEVEL_CURVE)` 两次 `toEqual` 完全一致；不同 `level` 的 `levelSeed` 不同。
2. 自相似缩放：`bossHpFor(1,1)`、`redBudgetFor(1,1)` 与 `bossHpFor(L,s)` 的比值严格等于 `levelGrowth^(L-1)*segmentGrowth^(s-1)`（±1 取整误差内）；`initialBluePower(L)` 同比缩放；`level` 与 `level`+1 的第 1 段门面值池缩放因子一致。
3. 生成器不变量（对 `level ∈ [1, 2, 5, 20, 100]` 全部成立）：
   - `segments.length === curve.segmentsPerLevel`；同组 `groupId` 的门在 `x` 坐标上属于不同列，同一 `groupId` 门数量 ≥2（抉择组）；
   - 所有 `kind: 'weapon'` 门不与单位加减门混在同一 `groupId`；
   - 每段所有石柱满足 `p.z < seg.bossTriggerZ - margin`（Boss 区净空）且所有门/柱满足 `seg.zStart <= z < seg.bossTriggerZ`（段里程内，不越界到下一关 Boss 区）；
   - `bounds.minX <= 门/柱 X <= bounds.maxX`。
4. 直接 `new World({ level: 20, seed: levelSeed(20) })` 开局 `blueEquivalent === initialBluePower(20, curve)` 且场上蓝模型数 ≤ `blueSlotCap`、所有兵当量之和精确等于该值。

Run: `npx vitest run tests/level-gen.test.ts` → FAIL。

- [ ] **Step 2: 实现生成器并改造 World 构造**

`WorldOptions`：`{ level?: number; seed?: number; config?: BalanceConfig; curve?: LevelCurveConfig; levelConfig?: LevelConfig }`。
- 传 `levelConfig`（测试手写关卡）时直接用它并令 `levelNumber = 1`、`seed` 默认 `12345`；否则 `level = max(1, floor(options.level ?? 1))`、`seed = options.seed ?? levelSeed(level)`，`levelConfig = generateLevelConfig(level, seed, curve)`。
- `World` 存 `levelNumber: number`、`levelSeedValue: number`（`this.seed` 保持外部种子原值供重开复现）、`initialWeaponLevel` 设 `this.weaponLevel`，初始蓝兵不按旧 `spawnBlue(initialBlue)` 均匀撒随机数（会导致少量槽位），改：取目标当量 `E0 = initialBluePower(level, curve)`，用 `distributeBudgetCanonical(E0, mergeK)` 直接生成对应 tier 的初始槽位兵（总数 `<= blueSlotCap`，无损），摆在锚点附近阵型中——这比“先塞 E0 个 Lv1 再合并”更干净且初始兵阶比例标准！注意 PR2 `addBluePower` 逻辑与初始发放独立。
- `levels.ts` 导出 `LEVEL_CURVE` 和 `DEFAULT_LEVEL = 1`（保留 `LEVEL_1` 导出兼容现有默认参数引用或清理全部引用）。

- [ ] **Step 3: 更新受影响的旧测试并全绿提交**

`tests/helpers.ts` 的 `makeTestLevel` 可直接基于 `generateLevelConfig(1, 1, LEVEL_CURVE)` 覆写（保留 `segments` 或清空再填测试段），确保全套测试通过。
Run: `npm run lint && npm run test && npm run build` → 全绿。
`git add -A && git commit -m "feat: 实现自相似多关卡分段计划生成器与标准独立开局"`

---

### Task 10: 选关/下一关/重玩流程、`localStorage`、HUD 大数与整段回收渲染验证

**Files:**
- Modify: `src/game.ts`
- Modify: `src/ui/hud.ts`、`src/ui/styles.css`
- Modify: `src/ui/labels.ts`（确认重开/切关清理 pillar/boss/red 标签）
- Modify: `src/main.ts`（若有种子参数）
- Test: `tests/storage.test.ts`（新建，`localStorage` 读写封装放纯函数 + 存储接口注入）

**Interfaces:**
- Consumes: `generateLevelConfig`、`levelSeed`、`WorldOptions`、`formatPower`（Task 8 的 `src/ui/format.ts`）。
- Produces:
  - 存档辅助 `src/ui/progress.ts`（纯 TS 可测）：`loadMaxCleared(storage: Pick<Storage, 'getItem'>, key = 'ngl:maxClearedLevel'): number`（解析失败/异常/负数均回退 0，捕获隐私模式异常）、`saveMaxCleared(storage: Pick<Storage,'setItem'> | null, level: number, key?): void`（静默容错），`recordLevelVictory` 纯函数 `nextMaxCleared(prev: number, clearedLevel: number): number`（返回 `max(prev, clearedLevel)`）。`Game` 中访问 `localStorage` 用 `try/catch` 包裹后调上述函数。
  - `Game` 公开方法：
    - `startLevel(level: number): void`：令 `level = max(1, Math.floor(level))`，`this.currentLevel = level`；`this.world = new World({ level, seed: levelSeed(level) })`；清理 `renderer.resetVisuals()`、`labels.clear()`、`input.clear()`、`accumulator = 0`、`runDuration = 0`、`mode = 'playing'`、`lastNow = performance.now()`。
    - `restart(): void`：调 `startLevel(this.currentLevel)`（固定关卡种子，布局完全复现）。
    - `nextLevel(): void`：若 `mode === 'over' && world.phase === 'victory'`（或任何时刻调用均可），调 `startLevel(this.currentLevel + 1)`。
    - `backToMenu(): void`：重置当前关世界但 `mode = 'menu'`，显示菜单。
    - `setMenuLevel(level: number): void`：在 `mode === 'menu'` 下切换预览关卡 `this.currentLevel = max(1, level)` 并重建预览 `world`（菜单背景也好看）。
  - `HudCallbacks` 扩展：`onStart(level?: number)` 或保持 `onStart: () => void`（`Game` 用 `currentLevel` 开局）并新增 `onPrevLevel: () => void`、`onNextMenuLevel: () => void`（或传数值 `onSelectDelta(delta: number): void`）、`onNextLevel: () => void`、`onRetryLevel: () => void`、`onBackToMenu: () => void`。
    - 菜单：关卡选择器按钮 `-` `第 X 关` `+`（显示 `最高通关：Y 关` 若 >0）、说明文案更新（左右拖动或 A/D 自动前进；箭只向正前方直射；蓝门加人/金门 ×m 翻倍；武器门升级多重箭；超编自动升阶抗锤），「开始战斗」按钮（启动 `currentLevel`）。
    - 胜利结算：墨带文字「大破敌军」，统计上方或副标题加 `第 ${level} 关 通关`，按钮区放主按钮「下一关」（调 `onNextLevel`）与次按钮「重玩本关」（调 `onRestart`），另加小按钮「返回菜单」。
    - 失败结算：保留灰度墨带「失败」与六边形重开按钮（点击调 `onRestart`），下方增加普通按钮「返回菜单」（调 `onBackToMenu`）。所有按钮均在 `.ng-overlay` 内，`shouldStartDrag` 已保护其点击不被拖拽捕获。
    - HUD 左上：`E` 格式化（`formatPower`）、`模型 X/cap · 武器 Lv.w`、最高兵阶（遍历或缓存 `maxBlueTier`）；右上：`理论 DPS`（`E * archer.damage * damageMul^w * weaponStreamCount(w, cfg) / fireInterval` 用 `world.getTheoreticalDps()` 方法在 `World` 实现并测试）与 `实测 DPS（近3秒）`、Boss 状态/总血、`第 L 关 · 段 s/S`；详细项改为 `吃门当量增益`、`近战损失当量`、`锤击损失当量`、`击杀红兵`、`FPS`。
  - `GameRenderer`：重置/切关时旧 `gate`/`pillar`/`boss` 对象完全清理（Task 5 已做 dispose），大地板与远山跟随持续有效。

- [ ] **Step 1: 写失败测试（progress 纯函数 + World 切关重置）并跑 RED**

`tests/storage.test.ts`：`nextMaxCleared(3, 2) === 3`、`nextMaxCleared(0, 1) === 1`；模拟抛异常 storage 调 `loadMaxCleared` 返回 0 不抛错；存 `"-5"` 或 `"abc"` 返回 0；`saveMaxCleared` 写入 `"4"` 后 `loadMaxCleared` 读到 `4`。
`World` 层测试：构造 `new World({ level: 4 })` 推进一段后验证 `currentSegment`、新开 `new World({ level: 4 })` 初始 `weaponLevel` 与 `blueEquivalent` 完全回到标准配置（证明不继承）。

Run: `npx vitest run tests/storage.test.ts` → FAIL。

- [ ] **Step 2: 实现 `progress.ts`、`Game`、`Hud`、CSS**

实现后跑 `npm run lint && npm run test && npm run build` → 全绿。

- [ ] **Step 3: 浏览器全流程实测并合并 PR3**

启动本地 Vite，用真实浏览器（CDP 鼠标点击，不用 `.click()` JS 代替）验证：
1. 菜单 `- / +` 切关到第 5 关 → 点开始战斗 → HUD 显示第 5 关且初始 `E` 已按关卡缩放。
2. 左右拖动使队伍横向移动、纵向自动前推，箭直线向前；触发胜利（可通过正常打或只读确认状态机后用正常战斗打第 1 关）后点「下一关」进入第 `L+1` 关且体力/武器重置为该关标准配置；点「重玩本关」布局与初始一致。
3. 失败后真实点击六边形重开两次都成功，点「返回菜单」回菜单不卡死；`localStorage` 记录了最高通关关数。
更新 `CHANGELOG.md` → 提交 → push → `gh pr create` → CI 绿 → squash 合并 → 回最新 `main`。

---

### Task 11: 五档机器人仿真、参数校准与 `v0.2.0` 发版（PR4）

从最新 `main` 切分支 `feat/balance-sim-v020`。

**Files:**
- Create: `src/sim/ai.ts`
- Modify: `scripts/sim-balance.ts`、`scripts/bot.ts`（改为薄转发或直接删除并让引用改指 `src/sim/ai.ts`——选直接重写 `scripts/bot.ts` 为 re-export 薄封装以保持旧 import 路径兼容，内部逻辑全部来自 `src/sim/ai.ts`）
- Test: `tests/balance-sim.test.ts`（重写为性质与梯度测试）
- Modify: `src/config/levels.ts`、`src/config/balance.ts`（仅根据仿真结果校准参数初值）
- Modify: `README.md`、`docs/design.md`、`docs/balance.md`、`docs/architecture.md`、`AGENTS.md`（若目录/命令清单变化）、`CHANGELOG.md`、`package.json`

**Interfaces:**
- Produces:
  - `BotKind = 'idle' | 'random' | 'greedy' | 'casual' | 'smart'`。
  - `createBot(kind: BotKind, seed = 1): (world: World, dt?: number) => InputCommand`（纯 TS 状态闭包，内部用 `createRng(seed)` 的确定性 PRNG；只返回 `{ dx, dz: 0 }`，`|dx| <= moveSpeed * dt`）：
    - `idle`：恒 `{dx: 0, dz: 0}`。
    - `random`（瞎打）：维护 `targetX` 与下次换目标倒计时（每次换目标时用 PRNG 抽 `0.3–1.2s` 间隔与 `[minX+0.5, maxX-0.5]` 内随机 `targetX`），每 tick 朝 `targetX` 以最大横向速度移动。
    - `greedy`（贪心门奴）：在 `anchorZ` 前方 `lookahead = 45` 内的存活 `kind === 'unit'` 门里挑**牌面 `value` 数值最大**的一扇（`+20` 胜过 `×3` 因为 20 > 3，复现广告玩家直觉误判），横向朝该门 `x` 走；不看红圈、不主动对齐 Boss（Boss 战若无门在射程内则原地停 `dx=0`）。
    - `casual`：参数 `reactionDelay = 0.25`、`margin = 1.6`；优先横向躲红圈（见 Boss `windup` 起算 `seenFor >= reactionDelay` 时朝路内侧安全侧移动到 `|x - lockX| >= slamRadius + margin` 的目标 X），否则朝前方最近的可选门组中预估收益最高的一扇（`unit` 门估算 `add` 用 `value` 当量增益、`mul` 用 `E*(m-1)` 增益；`weapon` 门折算成战力增益）或武器门移动；Boss 战非躲圈时横向对齐 `boss.x`。
    - `smart`：`reactionDelay = 0.05`、`margin = 2.2`；躲红圈优先级最高（选离当前 X 更近的安全侧且仍在 `[minX+0.5, maxX-0.5]` 内的安全点）；吃门按对理论 DPS 的真实边际增益排序（用 `addBluePower`/`mul` 等价公式在本地纯函数估算新 `E`，结合当前 `w` 算 `ΔDPS`；遇到同排互斥门只考虑其中最优者，且考虑走到该门的距离代价 `|gx - ax| / moveSpeed` 避免为了远的小门漏掉近的大倍率门）；Boss 战非躲圈时精确对齐 `boss.x` 以让最多的平行箭命中 Boss 本体；高血 `799` 石柱挡路时若绕到侧列收益更高则走侧列。
  - `runHeadlessLevel(opts: { bot: BotKind; level: number; seed: number; maxSeconds?: number; tickDt?: number }): HeadlessResult`：默认 `tickDt = 1/30`（连续碰撞保证不隧穿，模拟速度翻倍），`maxSeconds = 240`；每 tick `world.tick(dt, bot(world, dt)); world.drainEvents();`，同时记录 `maxBlueModelsSeen` 与 `maxRedModelsSeen` 峰值。返回 `{ bot, level, seed, phase, timeSeconds, segmentReached, bossesKilled, endEquivalent, weaponLevel, maxBlueModelsSeen, maxRedModelsSeen, cpuMs }`。
  - `scripts/sim-balance.ts`：解析 `--seeds`（默认 24）、`--max-seconds`（默认 240），对关卡列表 `[1, 2, 3, 5, 10, 20]`（可用 `--levels` 逗号覆盖）× 5 档 bot × seeds 跑矩阵，控制台输出每张表的胜率、胜局均时、平均击杀 Boss 数、平均存活时长、终局 E 中位数/均值、平均武器等级、全场最大蓝/红模型数峰值、CPU 均值。
  - `World.getTheoreticalDps(): number`（在 Task 10 或本 Task 实现均可，测试锁定公式一致性）。

- [ ] **Step 1: 先写机器人输出合法性与守恒断言测试并跑 RED**

`tests/balance-sim.test.ts`（注意 Vitest 5 用 `it(name, fn, timeoutMs)` 第三参设显式超时）：
- 5 档 bot 在任意采样 tick 返回的 `cmd.dz === 0`、`Number.isFinite(cmd.dx)` 且 `|cmd.dx| <= cfg.controls.moveSpeed * dt + 1e-6`（给 2000ms 超时）。
- `World` 长跑（如第 1 关用 `random` 跑 120s）全程每 10 tick 断言 `blueCount <= blueSlotCap`、`redCount <= redSlotCap`、`blueEquivalent` 有限非负，并满足可躲避不等式 `slamRadius + 1.5 < (maxX - minX)/2`（1000ms 超时）。

Run: `npx vitest run tests/balance-sim.test.ts` → FAIL（`src/sim/ai.ts` 尚未创建）。

- [ ] **Step 2: 实现 `ai.ts` 与仿真脚本并实测首跑胜率**

运行 `npm run lint` 修格式，`npx vitest run tests/balance-sim.test.ts` 跑通基础断言；然后运行 `npm run sim -- --seeds 24` 记录真实胜率矩阵输出。

- [ ] **Step 3: 迭代校准参数直至满足目标胜率梯度与跨关卡稳定性**

按实测结果调整 `LEVEL_CURVE`（`bossHpBase`、`redBudgetBase`、`levelGrowth`、`segmentGrowth`、门面值池/乘法概率/装备门数、`bossEscortShare` 等）与必要时的 `BALANCE`（如 `slamRadius`、`windup`、`slamDamageBase`），**不要改守恒公式硬凑胜率**：
- 目标梯度（第 1 关，固定外部种子集如 1001..）：
  - `idle` 胜率 `= 0%`；
  - `random`（瞎打）胜率 `< 25%` 且比 `smart` 低至少 25 个百分点；
  - `smart` 胜率 `>= 85%`；
  - `casual` 胜率落在 `[0.4, 0.98]` 或明显介于瞎打与认真之间；`greedy` 胜率 `< smart`（不高于 smart 5 个百分点以上）。
- 跨关卡自相似（第 5、10、20 关，各 16 种子子集测试断言）：`smart` 胜率保持在 `[0.4, 1]` 非平凡区间且高于 `random`（差距 ≥ 20 个百分点），证明高关卡不崩成全员必胜/全灭。
- 校准完成后把最终 `npm run sim` 输出表（关卡 × bot 胜率矩阵）写进 `docs/balance.md` 并注明测试固定种子范围（参数表本身只指向 `src/config/`，符合 SSOT）。
- 把校准后的梯度断言固化到 `tests/balance-sim.test.ts`（CI 用种子集固定、样本量 12–20 使单文件总耗时控制在 20 秒内，每个 `it` 显式传 timeout 如 `30000`）。

- [ ] **Step 4: 全量测试与文档收口、本地浏览器验收**

- 更新 `docs/design.md`（玩法规则改横向自动推进+直线箭+兵阶+装备+互斥门+多关卡段循环；移除三国与旧二维索敌描述）、`docs/balance.md`（新公式：守恒合成、K 进制预算、武器乘区与理论 DPS、近战 HP 交换、纯横向可躲避不等式 `slamRadius + margin < 半宽`、自相似公共指数 `levelGrowth` 定律、防过杀预约移除后的重叠命中说明）、`docs/architecture.md`（`squad.ts`、`levelGen.ts`、`segments.ts`、`ai.ts` 模块与 `SegmentDef` 数据流、WorldOptions）、`README.md`（操作改左右控制、新玩法特性、仿真命令与在线地址）、`AGENTS.md`（目录速查如新增文件需要则同步）。
- `package.json` `npm pkg set version=0.2.0`；`CHANGELOG.md` 将 `[Unreleased]` 内容整理归档为 `## [0.2.0] - 2027-01-01`（分 Added/Changed/Fixed 写清对用户的价值），上方留空 `## [Unreleased]`。
- 把设计稿 `docs/superpowers/specs/...` 与计划 `docs/superpowers/plans/...` 随本 PR（或 Task 1 所在 PR——若尚未提交，在本 PR 一并 `git add docs/superpowers`）入库，**绝不添加 `/tmp/ng-ref-frames` 或参考视频截图**。运行 `npm run check:credits` 确认版权检查通过。
- Run: `npm run lint && npm run test && npm run build && npm run check:credits` → 全绿。
- 本地 Vite + 真实浏览器（无 `__game` 强依赖的正常操作）完成一次从开局到击败至少 1 个 Boss 的横向移动/躲锤/吃门流程截图（自研游戏画面可替换 `docs/screenshots/gameplay.jpg`，截图前确认游戏内无 `window.__game` 注入字样）。

- [ ] **Step 5: PR4 合并、发版 `v0.2.0` 与线上 Pages 真实黑盒验收**

Commit → push `feat/balance-sim-v020` → `gh pr create` → `gh pr checks --watch` → `gh pr merge --squash --delete-branch` → `git checkout main && git pull origin main`。
打 tag 并发 Release：
`git tag v0.2.0 && git push origin v0.2.0 && gh release create v0.2.0 --title "v0.2.0 横向直射与兵阶合成循环版" --notes "<本次新特性与胜率摘要>"`。
等 `gh run list --branch main` 最新 push 的 CI + deploy 全部 success 后，用真实浏览器打开 `https://cynthia-oakley.github.io/number-gate-legion/`（确认生产环境无 `__game`）实测：开始战斗、真实鼠标横向拖动队伍、直线箭射石柱/红兵、死亡后真实点击六边形重开两次、切关按钮，零 console error。

---

## Self-Review 记录

- **Spec 覆盖**：横向-only 自动推进（Task 2）、直线平行箭去索敌（Task 3）、HP 近战与真伤锤击与 Boss 缠斗（Task 4）、兵阶守恒合成与红兵预算（Task 6）、三类门+互斥+武器乘区（Task 7）、兵阶外观与红兵血条（Task 8）、多关卡×分段生成与标准独立开局（Task 9）、选关/下一关/localStorage/HUD（Task 10）、五档 bot 含瞎打胜率与发布（Task 11）。重开按钮 bug 已在 v0.1.1 先修，且每个 Task 保持 `shouldStartDrag` 不被破坏。
- **类型一致性**：`SegmentDef`、`GateDef.kind/groupId`、`WorldOptions`、`weaponStreamCount`、`distributeBudgetCanonical`、`addBluePower`/`multiplyBluePower`、`spawnRedGroupBudget`、`levelSeed`/`initialBluePower`/`initialWeaponLevel`/`generateLevelConfig` 名称在各 Task 前后一致；`waves.ts` 在 Task 4 删除并由 `segments.ts` 接替。
- **比例控制**：计划只给签名、配置默认值、测试断言与算法要点，不复写完整实现代码。
