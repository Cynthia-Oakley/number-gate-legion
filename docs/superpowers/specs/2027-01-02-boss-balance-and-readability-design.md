# Boss 平衡、组合克制与可读性升级设计（v0.5.0）

日期：2027-01-02 · 目标版本：`0.5.0`（minor：玩法规则与手感升级）

## 1. 背景与目标

玩家实测反馈与代码核查确认五个痛点：

1. **灼烧地板 Boss 无解感强**：当前即使 v0.3.1 改为最大生命 24%/跳慢烧，高阶兵与低阶兵站满跳数同样必死，合成升阶收益被抹掉；多片圆盘散布在玩家周围且跨轮火池相位错开会重复扣血，玩家体感「没地方躲」。
2. **落石 Boss 惩罚移动**：落石横向中心逐波取实时 `world.anchorX`，玩家缓慢横移甩不掉；一轮 4 波 × 3 = 12 颗、半径 1.9、预警仅 1.05s，重叠圈同帧结算可瞬间清空一片有生力量。
3. **双 Boss 组合失控**：`levelGen` 第二只 Boss 只乘 `distinctKindBias` 不排除同种，区域压制型 Boss（`burn`、`meteor`）可与彼此或同种叠加；高压互斥令牌只管 `windup/active`，不管地面残留危害物。实测第 4 关 `burn+meteor` 占双 Boss 段 17.1%，第 5 关 15.6%。
4. **Boss 血量忽秒忽刮**：静态 `bossHpFor` 与玩家实际 DPS 完全脱钩（第 4 关玩家峰值战力均值可达 34.8 万而 Boss HP 仅几千），无尽模式前 3 段 HP 不涨（固定 450）而 `slamDamage` 按 `3.2^(idx-1)` 暴涨，形成「玩家秒 Boss / Boss 秒玩家」错位。
5. **保留并放大好设计**：玩家明确喜欢「冻结 + 重锤」（单体可解、组合有化学反应），应通过精选连招权重保留放大，而非把 Boss 全削成木桩。

## 2. 外部设计依据（调研摘要）

- **Mike Stout《Enemy Attacks and Telegraphing》**（Game Developer）：Avoidance 体系下每个敌人问两个问题——「你能躲开我的伤害吗？」「你能打到我吗？」。前者要求预警清晰、范围准确、反应窗口足够；后者要求技能后有可输出的后摇/虚弱窗口（post-attack vulnerability）。
- **战斗遭遇设计实践（The Level Design Book / Boss Design）**：遭遇难度来自精选机制的互补叠加，而不是把两个同类型高压区域封锁（area denial）简单叠满；随机池应配禁忌规则（forbidden combinations / threat budget）与权重调优，而非均匀抽签。
- **Horde / 数字门品类经验**：橡皮筋式动态难度若按 1:1 同步玩家战力会惩罚玩家吃门成长（「变强白变」），应采用**限幅的部分校准（bounded partial adaptation）**，让玩家变强依然明显更快击杀，同时避免极端数值差导致 Boss 战被跳过。

## 3. 方案决策记录

经与用户确认（AskUserQuestion）：
- 范围选 **「平衡 + 手感全套升级」**：点名削弱 + 组合黑名单 + 血量平滑 + 虚弱窗口与预警可读性 + 精选 Boss 组合权重。
- 灼烧伤害选 **「高阶兵明显更抗烧」**：取消最大生命百分比扣血，改为快照固定伤害（随关卡 `slamDamage` 乘固定系数缩放），高阶兵凭 HP 上限抗烧。
- 执行方式：用户已明确指示直接改善项目并发版，本轮确认范围后由主 Agent 按 TDD 直接实施，完成后跑全量仿真与浏览器验收、PR、Release、Pages 部署。

## 4. 详细设计

### 4.1 灼烧 Boss（`burn`）重做：单块 1/3 矩形火带 + 固定伤害

- **区域几何**：`HazardState` 增加可选 `halfW?: number; halfD?: number`（有则为矩形，否则按圆）和 `warmup?: number`（剩余预热秒数）。
  - 道路横向分 `bk.burn.laneCount = 3` 等份（路宽 18 → 每份宽 6）。每次施放用 `world.rng()` 随机选第 `lane ∈ {0,1,2}` 份，中心 X = `minX + (lane + 0.5) * (roadWidth / laneCount)`，`halfW = roadWidth / (2 * laneCount)`，中心 Z = `boss.lockZ`（`lockZ` 在 windup 开始时锁定为 `world.anchorZ`），`halfD = bk.burn.zoneDepth / 2`（`zoneDepth: 12`）。
  - **另外 2/3 路面完全无火**；同段只会有一只 `burn`（组合规则保证），全场任意时刻最多 1 块 burn 危害物：新 burn 预警生成时移除场上所有旧 `kind === 'burn'` 危害物，从根上消除跨轮相位错开叠伤。
- **提前预警（warmup）**：burn 在 `windup` 结束时进入 `active`（时长 = 点燃前预警? 不需要——直接在**进入 windup 那一刻**生成矩形 hazard，`warmup = windupDuration(world, boss)`，`remaining = warmup + duration`），让玩家在整个前摇期间就能看到是哪 1/3 区域要烧！`boss.ts` windup 结束时不再重复生成，只切 `recover`（`bk.burn.recover`）。狂暴缩短 `windup` 时 `warmup` 同步缩短（预警期始终等于实际前摇，所见即所得）。
  - `updateHazards`：burn 的 `warmup` 先随 `dt` 递减；`warmup > 0` 时不推进 `tickTimer`、不扣血；`remaining` 每帧正常递减，`remaining <= 0` 时移除（总寿命 = `warmup + duration`，故点燃后净燃烧时长精确为 `duration`）。
  - `isPointInHazard` 支持矩形（`|x-h.x| <= halfW && |z-h.z| <= halfD`），导出 `hazardDistance(h, x, z)`（点到危害物边界的距离：圆为 `max(0, hypot-r)`，矩形为 `hypot(max(0,|dx|-halfW), max(0,|dz|-halfD))`）供 AI 与测试复用。
- **固定伤害**：删除 `hpTickRatio` 字段，burn 伤害快照写入 `h.damage = boss.slamDamage * bk.burn.damageMul`（生成 hazard 时写入）。跳伤结算改为 `world.bhp[b] -= h.damage`（不再调用 `maxBlueHp` 按比例扣）。同帧多块 burn 并集去重逻辑保留作为防御兜底。
- `BALANCE.bossKinds.burn` 新初值（仿真后定稿）：
  `windup: 1.15, recover: 3.2, laneCount: 3, zoneDepth: 12, duration: 3.2, tickInterval: 0.75, damageMul: 0.2, maxCoverage: 0.26, windowDepth: 20`。
- 覆盖率公式 `addHazard` 对 burn 用矩形面积 `4 * halfW * halfD`（72）计算，天然 ≤ `maxCoverage`；`patchCount/radius/hpTickRatio/minDist/maxDist` 从 burn 配置移除。freeze 的 `minDist: 2.6, maxDist: 8.4` 收进配置，并把 `freeze.patchCount` 修正为 `4`（与 `maxCoverage: 0.45` 真实可放容量一致，消除「写 5 实放 4」的暗坑）。

### 4.2 落石 Boss（`meteor`）削弱：锁点轰炸 + 整数波数 + 同帧防爆叠

- **锁定轰炸中心**：横向围绕前摇锁定的 `boss.lockX`（而非实时 `world.anchorX`），纵向围绕 `boss.lockZ`。玩家横移离开锁定区即可躲开整轮落石。
- **整数波数**：配置新增 `waveCount` 与 `recover`，波数不再用 `activeDuration / interval` 浮点推算（修掉潜在多打一波问题）。`active` 期间当 `elapsedActive + 1e-9 >= boss.phaseCount * interval` 且 `boss.phaseCount < waveCount` 时发射对应波。
- 新参数初值：
  `windup: 0.9, activeDuration: 1.2, interval: 0.55, waveCount: 3, perWave: 2, radius: 1.7, fallTime: 1.35, damageMul: 0.28, spreadX: 11, spreadZ: 6, recover: 2.3`。
  一轮共 6 颗（原 12 颗），单颗伤害降为 `slamDamage * 0.28`（原 0.32），预警 1.35s（原 1.05s），一轮循环 `0.9 + 1.2 + 2.3 ≈ 4.4s`（原约 3.85s）。
- **同帧重叠爆炸去重**：`updateHazards` 对同一帧到期的全部 meteor hazard 收集列表，对每个蓝兵求「是否落在任一爆炸圆内」，命中则只扣一次当帧爆炸伤害（取各爆炸最大值 `max(damage)` 或单值——取**最大单颗伤害 `maxDmg`**，不同位置差数帧爆炸仍各自结算，只有严格同帧重叠才防瞬秒叠加）。保留逐个死兵统计 `hazardLostCount/hazardLostPower` 与 `meteorBurst` 事件（事件 `killed` 传当颗实际贡献或 0，视觉粒子不受影响）。
- `hazards.ts` 在 `maxHazards` 满时不再无差别 `shift()` 挤掉 burn 矩形：若场上已有 `burn` 而新增的是非 burn hazard 且满上限，直接返回 `null` 拒绝新增，保住玩家脚下的安全区规则稳定。

### 4.3 Boss 组合规则与精选连招权重

`LEVEL_CURVE` 新增：
- `bossDenialKinds: BossKind[]`（默认 `['burn', 'meteor']`，区域压制型）
- `maxDenialBossesPerSegment: number`（默认 `1`）
- `allowSameKindPair: boolean`（默认 `false`，双 Boss 必异种）
- `bossPairWeightMul: Record<string, number>`（对称键 `bossPairKey(a,b)` 用固定顺序连接，初值 `{ 'freeze+hammer': 4, 'charger+freeze': 2.5, 'charger+hammer': 2 }`）

`levelGen.ts` 导出纯函数 `pickSecondBossKind(first, weights, curve, rng)`：对候选 `k`，若 `!allowSameKindPair && k === first` 权重置 0；若 `first` 与 `k` 均为 denial 且 `maxDenialBossesPerSegment <= 1` 权重置 0；否则乘 `distinctKindBias * (bossPairWeightMul[bossPairKey(first,k)] ?? 1)` 再按 `theme.bossWeights[k]` 加权抽取。若全部权重为 0 的极端自定义配置兜底选非 denial 的首个可用种类。作用于普通双 Boss 段、`elite` 强制双 Boss 段与无尽双 Boss 段（`duo` 主题末段同样生效）。直接测试 `w.spawnBoss` 手动构造 10 种组合的 `boss-kinds.test.ts` 互斥令牌测试不受影响（模拟层仍支持任意配对，是关卡生成器主动避免坏组合）。

### 4.4 Boss 血量平滑：有限幅软校准 + 无尽曲线对齐

- `SegmentDef` 增加 `expectedDps: number`：由 `levelGen.ts` 生成段内容时按配置期望战力曲线写入（关卡模式 `expectedDpsBase * expectedDpsLevelGrowth^(level-1) * expectedDpsSegmentGrowth^(seg-1)`；无尽 `endlessExpectedDpsBase * endlessExpectedDpsGrowth^(idx-1)`）。初值通过离线仿真中位 DPS 拟合校准，写入 `LEVEL_CURVE`。
- `BALANCE.boss` 新增：`hpAdaptAlpha: 0.55`、`hpAdaptMinFactor: 0.7`、`hpAdaptMaxFactor: 5`。
- `levelGen.ts` 导出纯函数 `adaptBossHp(baseHp, currentDps, expectedDps, bossCfg)`：
  `factor = clamp((max(0,currentDps)/max(1,expectedDps)) ** hpAdaptAlpha, minFactor, maxFactor)`，返回 `max(1, round(baseHp * factor))`。
  - 10 倍战力差 → `×3.55`；100 倍战力差 → 夹在 `×5`；极弱局最低 `×0.7`。保留滚雪球爽感但大幅压缩秒杀/刮痧方差。
- `spawnSegmentBosses` 在真正生成 Boss 时用 `world.getTheoreticalDps()` 作为 `currentDps` 对每个 `seg.bosses[i]` 应用 `adaptBossHp`（无尽模式同样生效，因为取的是入场时刻实时 DPS）。
- 无尽曲线对齐：`LEVEL_CURVE.endlessSlamGrowth` 从 `3.2` 降到与血量增长同量级的值（初值 `1.85` 待仿真调），`endlessBossGrowth` 初值 `1.85`、`endlessBossHpRampStartIndex: 1`（HP 从第 1 段起即 `bossHpBase * growth^(idx-1)` 平滑增长，不再前 3 段死平第 4 段跳 3 倍）。

### 4.5 虚弱输出窗口（Vulnerability Window）

- `BossState` 增加 `hasActed: boolean`（`spawnBoss` 初始 `false`；Boss 每次完成 `windup` 离开前摇进入 `recover` 或 `active` 时置 `true`）。这样第二只 Boss 开场 `initialDelay` 的站立不算虚弱，防止白嫖。
- `BALANCE.boss.recoverDamageMul: 1.35`。`combat.ts` 箭命中 Boss（`hitKind === 2`）时，若 `boss.state === 'recover' && boss.hasActed` 则有效伤害乘 `recoverDamageMul`（`actual = min(hp, effDmg)` 计入 `recordDamage`/`bossDamage`）。
- HUD Boss 状态：`b0.state === 'recover' && b0.hasActed` 显示「虚弱!」（双 Boss 时任意一只满足即提示「双 Boss · 虚弱窗口」），硬直普通延迟显示「准备中」。
- 渲染：虚弱中的 Boss 身体材质 `emissive` 显示柔和金色呼吸光（`0x6e5314` 附近随时间正弦变化，受击闪白优先），给玩家明确「现在集火有加成」的视觉信号。

### 4.6 地面预警可读性渲染

- **灼烧矩形**：`GameRenderer` 把 burn 危害物拆成两个 InstancedMesh：
  - `burnHazardMesh` 改为 `PlaneGeometry(1,1).rotateX(-π/2)`（橙色实心半透明 `0xff5a1f`，opacity 0.45），仅渲染 `warmup <= 0` 的燃烧矩形，`scale.set(h.halfW*2, 1, h.halfD*2)`。
  - 新增 `burnWarnMesh`（琥珀色 `0xffb020`），仅渲染 `warmup > 0` 的预警矩形，`opacity` 以高频脉冲（如 `0.25 + 0.15*sin(t*25)`）提示即将点燃。
- **落石内圈扩散倒计时**：保留外层固定半径浅红圆盘 `meteorHazardMesh`（opacity 降至 0.22），新增 `meteorInnerMesh`（深红 `0xff2020`、opacity 0.55），半径按进度 `p = clamp(1 - h.remaining / fallTime, 0.05, 1)` 放大为 `h.radius * p`——内圈涨满外圈即爆炸，直观读出剩余时间。

### 4.7 图鉴、AI 与仿真同步

- `ai.ts` `hazardCostNear`：改用 `hazardDistance(h, x, z)` 计算点到危害物边界距离；burn 按 `warmup > 0` 给预警规避成本（促使 smart bot 提前走出 1/3 火带）和点燃后成本（基于固定伤害与当前剩余寿命），不再引用 `hpTickRatio`；meteor 成本适配新半径与 `fallTime`。
- `guideData.ts` 更新五 Boss 通用规则（异种、区域压制最多 1 只、精选连招、虚弱窗口承伤倍率、血量有限校准说明）与 burn/meteor 卡片；全部数字从配置插值，不留 `hpTickRatio` 或 `v0.3.1` 字样。
- `sim-balance.ts` 与 `HeadlessResult`：新增每只 Boss 从 spawn 到死亡的存活时长列表 `bossTtks`（被击杀的 Boss），sim 脚本输出各关 `smart`/`casual` 的 Boss TTK 中位数、P10/P90 与秒杀率（TTK < 2.5s 占比）以及禁忌组合计数为 0 校验；据此调参并更新 `docs/balance.md` 与 `README.md` 胜率表。

## 5. 非目标（Non-goals）

- 不改动玩家箭「只向正前方直飞、不自动追踪 Boss」的核心手感。
- 不改兵阶守恒合并 K=3、四弹种机制、石柱双阻挡机制。
- 不新增第三方美术/音频素材（全部用 Three.js 基础几何体与材质发光表达，`CREDITS.md` 无需新增条目）。
- 不改 GitHub 仓库可见性（当前已是 Public + MIT，本次只把代码与文档质量对齐到开源标准）。

## 6. 验收标准

1. 仿真关卡生成（≥2000 seeds 覆盖 1–6 关与无尽 1–40 段）：`burn+meteor` 组合出现次数 = 0；同种双 Boss = 0；每只双 Boss 段至多 1 只 denial Boss；`freeze+hammer` 权重提升生效。
2. 灼烧单元测试：任何时刻全场 burn 危害物 ≤ 1 且为矩形，面积占道路对应 1/3 宽；预警期 0 伤害；另外 2/3 区域全程 0 伤害；每跳扣固定 `damage`（与兵阶无关），同 maxHp 不同 tier 扣绝对值相同。
3. 落石单元测试：一轮波数严格等于 `waveCount`、总颗数 `waveCount*perWave`；玩家中途大幅横移后落点仍围绕锁定 `lockX`；同帧重叠爆炸只扣一次血。
4. 血量与虚弱测试：`adaptBossHp` 公式与上下限 clamp 正确；出招后 `recover` 伤害为 `1.35` 倍、初始延迟 `recover` 无加成。
5. 仿真梯度：idle 胜率 ≈ 0%，smart 胜率明显高于 random（各关 smart ≥ 75% 附近），`smart` 与 `random` 差值保持 ≥ 35–50 个百分点，无尽 `smart`/`casual` 平均坚持段数显著高于 `random`；Boss 秒杀率（TTK<2.5s）显著低于改版前。
6. `npm run lint && npm run test && npm run build && npm run check:credits` 全过；浏览器真实打开生产构建/线上站点验证菜单、图鉴四页签新文案、Boss 战（灼烧 1/3 火带预警→燃烧、虚弱提示）渲染正常无报错。
