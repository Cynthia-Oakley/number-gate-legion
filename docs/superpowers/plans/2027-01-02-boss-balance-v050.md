# Boss Balance & Readability (v0.5.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 重做灼烧与落石 Boss 使其单体与组合均可解，消除双 AOE 组合与 Boss 血量秒杀/刮痧两极分化，加入虚弱输出窗口与预警可读性，发版 v0.5.0。

**Architecture:** 所有数值留在 `src/config/balance.ts` 与 `src/config/levels.ts`；确定性规则与伤害结算在纯 TS 的 `src/sim/`（危害物矩形/warmup 支持在 `hazards.ts`，FSM 在 `boss.ts`，配对与血量公式在 `levelGen.ts`，入场软缩放在 `segments.ts`）；表现层消费 `HazardState` 新字段与 `BossState.hasActed`。

**Tech Stack:** TypeScript strict、Three.js、Vitest、Biome、npm。

**Spec:** `docs/superpowers/specs/2027-01-02-boss-balance-and-readability-design.md`

## Global Constraints

- `src/sim/` 严禁 import `three` 或访问 `window/document`，随机只用 `world.rng()`。
- 新增数值必须进 `BALANCE` 或 `LEVEL_CURVE`，不得在 `src/sim/` 写死平衡魔法数（浮点容差 `1e-9` 除外）。
- 每改一处先写失败测试（RED）再实现（GREEN），小步 commit。
- 每个 Task 结束前跑对应 vitest 与 `npm run typecheck`；交付前 `npm run lint && npm run test && npm run build && npm run check:credits` 全过。
- 分支：`feat/boss-balance-v050`；PR 标题 Conventional Commits，Squash Merge，版本 `0.5.0`，tag `v0.5.0`。

## Review Focus

1. 矩形火带边缘判定与屏幕左右方向（屏幕左=世界 +X）：测试直接断言世界坐标区间 `[minX+i*w, minX+(i+1)*w]`，文案只写「道路横向 1/3 三选一」不绑定左右手方向。
2. `warmup` 与 `remaining` 同帧递减导致燃烧净时长缩水：测试断言点燃后净燃烧时间为 `duration`（误差在一个 tick dt 内）。
3. 第二只 Boss 初始延迟 `recover` 被误标为虚弱：测试显式断言 `hasActed === false` 时无加成。
4. `adaptBossHp` 在 `currentDps = 0` 或极大值时不产生 `0/NaN`：测试边界 0、Infinity 安全处理。
5. `addHazard` 满上限不挤掉 burn 时，meteor 生成循环不能死循环：测试 hazards 满上限时 updateBosses 正常推进。

---

### Task 1: 配置与类型契约扩展（burn 矩形/warmup、meteor waveCount/recover、boss recoverDamageMul、curve 组合与期望 DPS 参数）

**Files:**
- Modify: `src/config/balance.ts`、`src/config/levels.ts`、`src/sim/types.ts`、`src/sim/world.ts`
- Test: `tests/boss-balance-config.test.ts`（新建）

- [ ] 写失败测试：断言新配置字段存在且类型正确、`burn.hpTickRatio` 不存在、`BossState.hasActed` 初始为 `false`、HazardState 支持可选 `halfW/halfD/warmup`。
- [ ] 跑 `npx vitest run tests/boss-balance-config.test.ts` 确认失败。
- [ ] 更新配置接口与默认值、`HazardState`、`BossState`、`SegmentDef.expectedDps`、`spawnBoss` 初始化 `hasActed: false`。
- [ ] 跑测试与 `npm run typecheck`（预期其余旧引用暂有编译错，随 Task 2–4 收口）。
- [ ] Commit `feat: 扩展 Boss 平衡与区域危害物配置契约`。

### Task 2: 灼烧 1/3 矩形火带与固定伤害、落石锁点波次与同帧防爆叠

**Files:**
- Modify: `src/sim/systems/hazards.ts`、`src/sim/systems/boss.ts`、`src/sim/ai.ts`
- Test: `tests/hazards.test.ts`（更新）、`tests/burn-zone.test.ts`（新建）、`tests/meteor.test.ts`（新建）

**Interfaces:**
- Produces: `isPointInHazard(world, x, z, kind)`（支持矩形）、`hazardDistance(h, x, z): number`（点到危害物边界距离）。

- [ ] 写失败测试覆盖 Spec 4.1/4.2 全部断言（单块 1/3 矩形、warmup 0 伤害、2/3 区域安全、固定伤害与兵阶无关、旧火被新火替换、meteor 锁定 lockX 不追实时 anchorX、精确 `waveCount` 波数、同帧重叠爆炸只扣一次、maxHazards 满不挤掉 burn）。
- [ ] 跑新测试确认 RED。
- [ ] 实现 `hazards.ts`（矩形面积/距离/包含、`warmup` 倒计时、burn 用 `h.damage` 固定扣血、meteor 同帧 max 单颗伤害并集去重、满上限保护 burn）与 `boss.ts`（burn 进 windup 时立即生成预警矩形并锁 `lockX/lockZ`，windup 结束只切 `recover(burn.recover)`；meteor 按 `waveCount` 循环、`recover` 用 `meteor.recover`、所有完成 windup 的 Boss 置 `hasActed = true`）。
- [ ] 更新 `ai.ts` `hazardCostNear` 使用 `hazardDistance` 与新 burn 成本。
- [ ] 跑 `tests/hazards.test.ts tests/burn-zone.test.ts tests/meteor.test.ts tests/boss-kinds.test.ts` 全绿。
- [ ] Commit `feat: 灼烧改为单块三分之一固定伤害火带并削弱落石`。

### Task 3: 组合黑名单、精选连招权重、血量软校准与虚弱窗口伤害

**Files:**
- Modify: `src/sim/levelGen.ts`、`src/sim/systems/segments.ts`、`src/sim/systems/combat.ts`
- Test: `tests/boss-pairing.test.ts`（新建）、`tests/boss-hp-expose.test.ts`（新建）

**Interfaces:**
- Produces: `bossPairKey(a: BossKind, b: BossKind): string`、`pickSecondBossKind(first: BossKind, weights: Record<BossKind, number>, curve: LevelCurveConfig, rng: () => number): BossKind`、`adaptBossHp(baseHp: number, currentDps: number, expectedDps: number, bossCfg: BalanceConfig['boss']): number`、`expectedDpsForSegment(level: number, segment: number, curve: LevelCurveConfig): number` 与无尽对应 helper。

- [ ] 写失败测试（≥2000 seeds 双 Boss 异种、denial 数 ≤1、`burn+meteor` = 0、连招权重提升；`adaptBossHp` clamp 与 `currentDps=0` 安全；`spawnSegmentBosses` 软缩放；箭对虚弱 recover 1.35 倍、初始延迟 recover 1 倍）。
- [ ] 确认 RED 后实现四处代码。
- [ ] 跑相关测试全绿并 Commit `feat: 加入双Boss组合约束、血量有限软校准与虚弱窗口`。

### Task 4: 渲染与 HUD 表现（灼烧预警/燃烧双矩形网格、落石内圈倒计时、虚弱发光与 HUD 文案）

**Files:**
- Modify: `src/render/GameRenderer.ts`、`src/ui/hud.ts`、`src/ui/labels.ts`（如需）
- Test: `tests/render-factory.test.ts` 或 `tests/boss-hud-label.test.ts`（按需最小验证）

- [ ] 修改渲染池与同步逻辑：burn 拆 `burnHazardMesh`（矩形实心，warmup≤0）与 `burnWarnMesh`（矩形脉冲琥珀，warmup>0）；meteor 加 `meteorInnerMesh` 按 `1 - remaining/fallTime` 缩放；`dispose`/`reset` 处同步清理 count=0。虚弱 Boss emissive 金色呼吸（hit flash 优先）。
- [ ] HUD 单 Boss `recover && hasActed` 显示「虚弱!」、初始延迟显示「准备中」；双 Boss 有虚弱时显示提示。
- [ ] 跑 `npm run build` 与全量测试确认无类型/渲染回归。
- [ ] Commit `feat: 渲染灼烧预警条带、落石倒计时内圈与Boss虚弱反馈`。

### Task 5: 图鉴文案同步与 `guide.test.ts` 更新

**Files:**
- Modify: `src/ui/guideData.ts`
- Test: `tests/guide.test.ts`

- [ ] 先改 `guide.test.ts`：删除 `hpTickRatio` 断言，改为 `damageMul`、1/3、`laneCount`、`warmup`/预警、`waveCount`、`fallTime`、`recoverDamageMul` 文案与改参同步断言。
- [ ] 改 `guideData.ts`：Boss 通用规则卡补组合黑名单/精选连招/虚弱窗口/血量有限校准；burn、meteor、freeze 卡片全部按新机制与新配置插值重写，去掉 `v0.3.1` 字样。
- [ ] `npx vitest run tests/guide.test.ts` 通过后 Commit `feat: 同步内置图鉴到新Boss机制与数值`。

### Task 6: Boss TTK 仿真统计、全量数值调参与基准更新

**Files:**
- Modify: `src/sim/ai.ts`（`HeadlessResult.bossTtks`）、`scripts/sim-balance.ts`
- Modify（按仿真结果）: `src/config/balance.ts`、`src/config/levels.ts`
- Test: `tests/balance-sim.test.ts`

- [ ] 在 `ai.ts` 记录每只死亡 Boss 存活秒数到 `bossTtks`；`sim-balance.ts` 输出各关 smart/casual Boss TTK 中位数、P10/P90、秒杀率（TTK < 2.5s）及配对黑名单违例数。
- [ ] 跑 `npm run sim -- --seeds 40` 观察胜率梯度与 TTK 分布，迭代调 `bossHpBase`、`damageMul`、`recoverDamageMul`、期望 DPS 曲线参数、无尽增长参数，直到满足 Spec 第 6 节第 5 条且 Boss TTK 分布收敛（秒杀率显著下降、中位 TTK 落在有来有回区间）。
- [ ] 更新 `tests/balance-sim.test.ts` 阈值断言（含 TTK 或组合黑名单不变量）并跑通。
- [ ] Commit `feat: 完成v0.5.0数值仿真配平与Boss击杀时长收敛`。

### Task 7: 文档、CHANGELOG、版本 0.5.0 与发布上线验收

**Files:**
- Modify: `CHANGELOG.md`、`package.json`、`package-lock.json`、`README.md`、`docs/design.md`、`docs/balance.md`、`docs/architecture.md`、`AGENTS.md`（若速查描述变化）

- [ ] 同步全部文档与新胜率/TTK 表（清掉 `v0.3.0/v0.3.1` 过期字样与旧 burn 公式），CHANGELOG 归档 `0.5.0`（日期 `2027-01-02`），版本号 `0.5.0`。
- [ ] 跑 `npm run lint && npm run test && npm run build && npm run check:credits` 全过。
- [ ] 启动 `vite preview` 用桌面浏览器工具真实打开：菜单正常、图鉴四页签文案含新数值无 `undefined/NaN`、进入关卡跑通 Boss 战、灼烧 1/3 预警与虚弱表现正常、控制台 0 报错，截图人工检查。
- [ ] 推送分支、提 PR（含模板与仿真前后对比表）、等 CI 全绿后 Squash 合并、打 tag `v0.5.0` 并创建 GitHub Release、确认 Pages 工作流成功且线上 CDN bundle 为新构建、线上隔离上下文复验通过。
