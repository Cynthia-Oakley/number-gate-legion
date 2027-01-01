# 数值模型与平衡手册（docs/balance.md）

本文解释 v0.3.1（含灼烧 Boss 机制修正）的数值公式、平衡定律与双模式仿真报告。**所有可运行参数的唯一真相源（SSOT）是 `src/config/balance.ts`（战斗与上限参数）和 `src/config/levels.ts`（`LEVEL_CURVE` 关卡/无尽曲线与 `LEVEL_THEMES` 主题池）**。本文不维护第二份完整参数手抄表；第 9 节表格为固定种子实测报告数据（附样本量、种子范围与 95% Wilson 置信区间），改动参数后请重跑 `npm run sim` 更新。

## 1. 核心账本：当量 `E`、兵阶 `tier` 与兵种权重 `hpMul`

设全局合并比 `K = tier.mergeK`（默认 3），兵阶 `t`（整数 `≥1`）：

### 蓝兵（`squad.ts`）
- 单兵最大生命 `maxBlueHp(t) = archer.hp * K^(t-1)`；单支箭基础伤害 `archer.damage * K^(t-1)`（再乘武器/弹种乘区，见第 3 节）；近战反击 `blueMeleeBaseDamage * K^(t-1)`。
- 蓝方一级兵当量 `blueEquivalent = E = Σ K^(btier_i - 1)`（HUD 大数字显示的“总战力”即 `E`）。
- **守恒定律 1（规模—品阶守恒）**：`K` 个 tier `t` 蓝兵与 `1` 个 tier `t+1` 蓝兵的总生命与基础总伤害严格相等。只有模型槽位数超过 `limits.blueSlotCap` 才按同 tier `K 合 1` 收敛，并继承参与者平均 `hpRatio`（残血合并按 `avgHpRatio` 继承，不凭空回满血）。
- `+N` 使 `E` 精确增加 `N`；`×m` 使 `E` 精确乘 `m`；加兵成本用 `distributeBudgetCanonical(n, K)`（base-`K` 进制 `n = Σ d_t K^(t-1)` 拆成 `O(log_K n)` 个批次）与带权重 `count` 桶合并，**不物化 `n` 个对象**，逻辑当量可以滚到 K/M/B 甚至更大而渲染槽位恒 ≤ `blueSlotCap`（默认 160）。

### 红兵（含兵种 `hpMul` 权重）
- 兵种 `rkind` 的血量预算倍率 `hpMul(rkind) = cfg.redKinds[key].hpMul`（melee/rusher/thrower 为 1，shield 为 2，参数以 `balance.ts` 为准）。
- 红兵单兵最大生命 `maxRedHp(t, rkind) = red.baseHp * hpMul(rkind) * K^(t-1)`；红方当量 `redEquivalent = Σ K^(rtier_i - 1) * hpMul(rkind_i)`。
- 桶键为 `${rkind}:${tier}`（带权重 `count`），不同 `rkind` 之间绝不合并，同桶 `K 合 1` 守恒该 `rkind` 的 `redEquivalent`。
- **超 `redSlotCap` 进位压缩纯守恒**：合并后超出模型槽位上限时，对各桶做自下而上的满 `K` 进位（`floor(W/K)` 进高一阶、`W%K` 留本阶，其中 `W` 为该 tier 权重模型数），不执行“不足 `K` 也提前合成高阶”的非 `K` 兜底——因此压缩前后 `redEquivalent` 不增不减（守恒测试锁定）。
- `spawnRedGroupBudget(budget, rkind)`：先取 `tierBudget = floor(budget / hpMul)` 再 `distributeBudgetCanonical(tierBudget, K)` 生成批次，若各组 `budget` 能被 `hpMul` 整除（见 5.3 生成器对齐），刷入后该组贡献的 `redEquivalent` **精确等于 `budget`**（关卡测试在 `World` 中实刷验证）。
- 场上模型槽位硬上限：蓝 `limits.blueSlotCap`（160）、红 `limits.redSlotCap`（180）、敌红矛 `limits.maxEnemyShots`、地面危害 `limits.maxHazards`、在飞蓝箭 `arrow.maxActive`。

## 2. 数字门临界、互斥与顺序公式

比较加法门 `+k` 与乘法门 `×m`（当前 `E`）：
- `×m` 优于 `+k` 的条件：`mE > E + k` ⇒ 临界当量 `E* = k / (m - 1)`。`E < E*` 选加法，`E > E*` 选乘法。
- 先加后乘 `m(E+k)` 比先乘后加多 `k(m-1)`。
- 两列互斥抉择门（`columnsX` 两列共享 `groupId`）把 `×m` 与 `+k` 放在同排不同 X 上，让玩家横向站位做真实取舍；`supply` 段把抉择排数 +1 并提高 `mulChance` 与武器门扇数。

## 3. 四弹种武器乘区与理论/实测 DPS

武器等级 `w`（吃武器门 `value` 累加）提供：
1. 单箭伤害倍率 `weapon.damageMul^w`；
2. 平行箭流数 `streamCount(w) = min(maxStreams, 1 + floor(w / streamsEveryLevels))`。

当前弹种 `kind = world.weaponKind` 提供 `kind.damageMul` 乘区与命中特效。单箭伤害快照（`updateBlueShooting` 发射瞬间写入 `admg`）：
```
dmg(kind, tier, w) = archer.damage * K^(tier-1) * weapon.damageMul^w * weaponKinds[kind].damageMul
```
面板理论总 DPS（`world.getTheoreticalDps()`）：
```
DPS_theory(E, w, kind) = E * archer.damage * weapon.damageMul^w * weaponKinds[kind].damageMul * streamCount(w) / archer.fireInterval
```
- 单兵位于冰面内时冷却递减速率乘 `freeze.shootRateMul`（等效射速变慢），离开冰面立即恢复。
- 弹种特效换算（参数见 `balance.ts` 的 `weaponKinds`）：
  - `fire`：溅射伤害 `splash = dmg * fire.splashRatio`，半径 `fire.splashRadius`（不含主目标，不连锁）→ 对密集红群总输出倍增，对单体 Boss 为 `dmg`（溅射不作用于 Boss/石柱）。
  - `ice`：减速时长 `ice.slowDuration` 秒，期间红兵移速 `* ice.slowMul`、近战/投矛冷却速率 `* ice.slowMeleeMul`。
  - `pierce`：总可命中目标数最多 `pierce.pierceMaxTargets`（`apierce` 初始为 `pierceMaxTargets - 1` 次穿透额外名额），命中任意类型目标都扣 1 次名额。

## 4. 近战、兵种克制、红矛与危害伤害公式

- **近战单体互殴**：红兵贴身 `meleeRange` 内每 `attackInterval` 秒打最近 1 个蓝兵 `red.damageBase * kcfg.damageMul * K^(rtier-1)`；蓝兵按 `blueDamageInterval` 反击 `K^(btier-1) * blueMeleeBaseDamage`。投矛兵（`thrower`）跳过近战攻击，只投矛。
- **盾兵箭减伤**：蓝箭命中 `rkind === shield` 时实际扣血为 `dmg * redKinds.shield.arrowTakenMul`（近战与溅射扣血不走 `arrowTakenMul`）。
- **红矛投射物**：投矛瞬间速度 `(tx/len, tz/len) * red.enemyShotSpeed` 直飞，单矛伤害 `edmg = red.enemyShotDamageBase * K^(rtier-1)`；命中蓝兵扣 `edmg` 真实 HP，命中存活石柱 AABB 直接销毁（石柱掩体挡矛），寿命 `enemyShotLife` 秒。

### 五类 Boss 与危害伤害模型
- **锤击**：`windup` 开始锁定 `(lockX, lockZ)`、半径 `boss.slamRadius`，结算时对圈内蓝兵各扣 `boss.slamDamage * bossKinds.hammer.slamDamageMul`。
- **冲撞三角波与相位脉冲**：`active` 已进行时间 `elapsedActive = activeDuration - timer`，周期 `T = 2 * span / speed`：
  ```
  phase = elapsedActive mod T
  off   = phase < T/2 ? phase * speed : (T - phase) * speed
  boss.z = lockZ - 1 + clamp(off, 0, span),  boss.x = lockX
  ```
  脉冲伤害次数用 `expectedPulses = min(128, floor(elapsedActive / max(0.05, pulseInterval)))` 追平 `phaseCount`，大步长（如无头仿真慢帧 `dt`）不漏脉冲。单次脉冲对满足 `|bx - lockX| ≤ width/2` 且 `|bz - boss.z| ≤ bodyRadius + 0.8` 的蓝兵扣 `dmg = boss.slamDamage * charger.damageMul` 真实伤害（计入 `powerLostSlam`）。
- **火池 `burn`（v0.3.1 改为 DoT 慢烧并防重叠叠伤）**：灼烧 Boss `windup` 后撒布 `burn.patchCount` 个火池，随后进入独立恢复间隔 `burn.recover`（长于公共 `recover`，出手频率更低）。火池持续 `burn.duration` 秒，灼烧按各火池 `tickTimer` 到点触发，对落在本轮所有到点火池**并集**内的每个蓝兵**只结算一次**伤害（重叠火池不重复扣血）：
  ```
  每跳伤害 = maxBlueHp(tier) * burn.hpTickRatio   （maxBlueHp(tier) = archer.hp * K^(tier-1)）
  ```
  `hpTickRatio` 为小于 0.5 的比例系数（参数值以 `src/config/balance.ts` 为准），**不再随关卡 `slamDamage` 指数放大、不会一跳秒低阶兵**；满血兵要连续站在火里约 `1/hpTickRatio` 跳才会烧死，及时拉出火池只损失少量比例生命。覆盖率上限仍用面积比公式约束，当前 `burn.maxCoverage` 已下调：
  ```
  Σ(π * radius²) + π * newRadius²  满足  area / (roadWidth * burn.windowDepth) ≤ burn.maxCoverage
  ```
  不满足时 `addHazard` 拒绝加入（返回 `null`），确保路面留有可站空间。
- **冰面 `freeze`**：不直接扣血，面积覆盖上限用 `freeze.maxCoverage` 同样保护；只减速（见 3 节与 `design.md`）。
- **落石 `meteor`**：进入 `active` 立即发射第 1 波，之后每隔 `interval` 秒发射一波（`dueWaves = min(64, 1 + floor(elapsedActive / max(0.05, interval)))` 按相位计数补发；当 `elapsedActive` 到达 `activeDuration` 整倍数时该时刻波次计入，当前默认参数 `activeDuration=1.8, interval=0.6` 一轮为 `t=0, 0.6, 1.2, 1.8` 共 4 波），每波发射 `perWave` 颗预警圆盘。预警圆盘初始 `remaining = meteor.fallTime`，每 tick 减 `dt`，归零时爆炸对半径 `meteor.radius` 内蓝兵扣 `boss.slamDamage * meteor.damageMul` 并移除。

## 5. 多 Boss 血量/份额拆分、预算对齐与关卡自相似缩放

### 5.1 多 Boss HP 与份额拆分公式（`levelGen.ts`）
- `bossSpawnHp(baseHp, kindMul, n, isElite, curve)`：
  ```
  HP = max(1, round(baseHp * kindMul * (n === 2 ? dualBossHpMul : 1) * (isElite ? eliteBossHpMul : 1)))
  ```
  其中 `kindMul = curve.bossKindHpMul[kind]`。两只 Boss 时单只 HP 乘 `dualBossHpMul` 折扣，避免双 Boss 总血量直接翻倍秒杀；`elite` 再乘 `eliteBossHpMul`。
- `splitBossShares(total, count)`：正整数均分，`base = floor(total/count)`，余数 `rem = total - base*count` 分给前 `rem` 个份额 `+1`，**保证 `Σ shares === total` 精确且任意两份差 ≤ 1**。`escort` 与 `reinforceBudget` 都按此分摊到各只 Boss；第二只 `initialDelay = curve.secondBossDelay`。

### 5.2 兵种预算 `hpMul` 整除对齐
设某组非近战兵原始分到的预算为 `b`，`hpMul` 为整数 `≥1`，对齐后 `a = b - (b % hpMul)`；把所有非近战组舍去的余量 `Σ(b - a)` 加进近战组（`hpMul = 1`）：
- 每组 `a` 均为 `hpMul` 整数倍 → 该组刷入后 `redEquivalent` 贡献精确为 `a`。
- 所有组 `a` 之和 `= 原各组预算之和` → 段总投入预算守恒（Boss 段满足 `Σ m.budget + Σ boss.escort === redBudgetFor`）。

### 5.3 关卡模式自相似缩放律
设关卡公共因子 `FL(lvl) = levelGrowth^(lvl-1)`，段因子 `FS(s) = segmentGrowth^(s-1)`：
- Boss 基础 HP `bossHpFor = round(bossHpBase * FL * FS)`（再经 5.1 的 `bossSpawnHp`）。
- 段红兵总预算 `redBudgetFor = round(redBudgetBase * FL * FS)`；`mobTotal = totalRedBudget - escortTotal`（非 Boss 段按 `supplyMobScale` 或 `ambushMobMul` 缩放）。
- 增援基础预算 `reinforceBudgetFor = round(reinforceBudgetBase * FL * FS)`。
- 初始一级兵当量 `E0 = round(initialEBase * FL)`；`+N` 门面值只乘 **`FL`**（`gateAddScale`，不叠 `FS`）；石柱 HP 乘 `FL`（第 1 关保留 3 与 799 的精确比例）。
- 玩法差异主要由第 8 节主题与段结构承担，`FL` 只保证跨关基础量级匹配。

## 6. 纯横向可躲避不等式与防无限拉锯

- 大锤安全躲避条件：`moveSpeed * (windup - reactionDelay) > slamRadius + 余量`（含蓝兵阵型半宽余量），且 `slamRadius + 余量 < bounds` 半宽 9（当前参数满足并有路缘 `x=±8.8` 双向测试）。
- 冲撞道躲避条件：纯横向 `moveSpeed` 可在 `charger.windup` 内从 `|x - lockX| ≤ width/2` 走出车道半宽（车道比锤圈窄很多，红道清晰可见）。
- 冰面只减速不扣血，火池有覆盖率上限，落石圈半径小且分散——不会形成全路面无解覆盖。
- **防无限平局三件套**：每只 Boss 独立持续红兵增援（按 `reinforceInterval` 刷近战兵消耗挂机/低输出玩家）、Boss 存活超 `enrageSeconds` 后新一次前摇缩短（`windup * enrageWindupFactor`）、`recover` 横向追身便于输出。Boss 段 `anchorHoldZ` 停线让玩家必须击杀 Boss 才能推进（非 Boss 段虽能整备推进，但 Boss 段全清不完就走不了）。

## 7. 无尽模式缩放公式与防超指数原则

无尽独立指数因子 `ES(idx) = curve.endlessGrowth^(idx - 1)`（`idx` 为无尽段号 `1..∞`）：

| 项目 | 无尽缩放公式 | 防失控原则 |
|---|---|---|
| Boss 基础 HP | `bossHpBase * endlessBossGrowth^max(0, idx - endlessBossHpRampStartIndex)`（再乘 `bossSpawnHp` 的 dual/elite 系数） | 用 `endlessBossGrowth` 与红兵预算 `ES` 解耦，前 `endlessBossHpRampStartIndex` 段斜坡平缓，中后段 Boss 血量足以活过前摇放出技能 |
| 红兵 mob 预算与增援预算 | `round(redBudgetBase * ES)`、`round(reinforceBudgetBase * ES)` | 按 `ES` 缩放，经 5.2 对齐守恒 |
| `slamDamage`（驱动锤击/冲撞/火池/落石伤害） | `round(slamDamageBase * endlessSlamGrowth^(idx-1))` | 使高段 Boss 技能与地面危害对高兵阶血量仍有威胁 |
| `+N` 门与微门链面值 | 乘 `endlessAddGrowth^(idx-1)` | 独立控制线性补兵跟量 |
| 石柱 HP | 乘 `ES` | 高段石柱不脆化秒碎 |
| 武器门 `value` | **恒为 `curve.weaponGateValue`（= 1），绝不乘任何段指数** | 防止 `weapon.damageMul^w` 叠加在段指数上形成**双重指数超指数爆炸** |
| 无尽武器门数量与门种结构 | 每段武器门数固定 `endlessWeaponGates`；`endlessRightMulGate=false` 关闭每段保底非互斥 `×2` 右柱门（改为普通 `+N` 奖励门）；抉择乘法门概率 `endlessMulChance` | 抑制每段稳定 `×2` 复利滚出天文当量，使生存曲线可被数值曲线约束 |

- 段计划 `zStart(idx) = (idx - 1) * curve.endlessSegmentLength`，`bossTriggerZ = endZ = zStart + endlessSegmentLength - bossEngageOffset`，与关卡段结构完全共用 `buildSegmentContent`（DRY，规则不漂移）。
- 无尽没有胜利终点，生存深度指标为坚持段数、击败 Boss 数与存活秒数；打满 `--endless-max-seconds`（默认 300s）未死的局计 `timeout=true` 并列入平均段数统计、同时单列「打满限时未死」局数（生存指标是下限估计）。

## 8. 五档机器人与危险感知评分模型

代码：`src/sim/ai.ts`（`createBot` / `dangerCostAtX` / `runHeadlessLevel`）与 `scripts/sim-balance.ts`。步长默认 `dt = 1/30s`（连续线段扫掠不隧穿、Boss 相位计数不漏脉冲/波次），关卡默认限时 `200s`、无尽默认 `300s`；超时不算胜利。

`dangerCostAtX(world, x)` 返回站位综合危险分（不含门收益，越小越安全）：
- 火池内与 `burn.hpTickRatio` 成正比的中等罚分（与 DoT 强度匹配，避免过度绕火丢输出）加剩余时间小项；落石圈内按 `(1 - remaining/fallTime + 0.3)` 紧迫度给重分、外圈平滑过渡罚分（减少左右横跳）；冰面轻度罚分（`12` 量级）。为避免“锚点在池外但两侧兵站池里”，按当前蓝兵数与 `spacingX` 估计阵型半宽 `fp`（封顶），在 `x - fp, x, x + fp` 三点取平均。
- 大锤 `windup` 圈内重罚；冲撞 `windup/active` 纵向红道内重罚；锚点周围红兵密度惩罚（上限封顶防淹没其它项）；对每颗在飞红矛沿速度方向前看 `tLook = 0.45s` 的线段做投影距离预测，命中半径内加罚并设总上限。

站位评分（`bestScoredX`，`smart` 取 25 个均匀采样点+当前 X+门 X+Boss X 候选，`casual` 取 9 个加噪声）：
```
score(x) = gateBenefitAtX(world, x) - dangerWeight * dangerCostAtX(world, x) - alignWeight * |x - targetBoss.x| - travel * |x - anchorX| (+ noise)
```
其中 `gateBenefitAtX` 按武器边际 DPS 倍率增益（含 `weaponStreamCount` 变化与低级武器加成）、`+N` 相对增益 `value/E`、`×m` 相对增益 `m-1` 计算，按 `groupId` 取组内最优避免重复计互斥门，并对横向距离与前方距离衰减；`targetBoss` 取当前 HP 最低的 Boss（集火快速减员双 Boss）。

五档画像：
- `idle`：永远 `dx = 0`；`random`：0.3–1.2s 换随机目标点纯乱走。
- `greedy`：优先牌面 `value` 最大的 `unit` 门（含 `+10` 压过 `×3`），不主动选武器门；大锤/冲撞预警慢半拍躲（0.55–1.1s），当前位置危险过高时挪向低危险点。
- `casual`：躲锤反应 0.2–0.8s 延迟、余量较小；每 0.25–0.8s 才重算一次目标点并加随机噪声，`dangerWeight` 低，会忍受部分危险吃门（模拟普通玩家）。
- `smart`：躲锤/躲冲撞道反应 0.03–0.07s（在 `reactionDelay` 反应延迟内机器人不执行紧急躲避，模拟真实反应时间；`casual`/`greedy` 因此更常在延迟中吃到锤边/冲撞）且选两侧 `dangerCostAtX` 更低的一侧圈外站位（等前摇结束再回，不提前走回圈），非紧急前摇用候选评分平滑绕开持续火池/落石/红矛，高 `dangerWeight` 并优先贴近残血 Boss 列射击。

## 9. 实测双矩阵报告（v0.3.0 正式校准结果）

运行命令：`npm run sim -- --seeds 30`（关卡 seed `1001..1030` 共 30 个、每格 30 局；无尽 seed `5001..5030` 共 30 个、每格 30 局；关卡限时 200s、无尽限时 300s、步长 `1/30s`）。以下数字为该命令实测原样记录（参数值 SSOT 在 `src/config/`）。

**全局护栏实测**：六关全部 900 局关卡仿真 **0 超时**（无靠超时判负或平局）；全部关卡+无尽 1050 局中蓝模型峰值最大 **160**（上限 160）、红模型峰值最大 **73**（上限 180），非有限 `anchor/E` 帧数 **0**。

### 9.1 关卡模式胜率矩阵（第 1–6 关对应六主题，30 seeds，v0.3.1 灼烧修正后实测）

| 关卡（主题） | idle 胜率（95% Wilson CI） | random 胜率（CI） | greedy 胜率（CI） | casual 胜率（CI） | smart 胜率（CI） | `smart − random` | 胜局均时 / 平均击杀 Boss（smart） |
|---|---:|---:|---:|---:|---:|---:|---|
| 第 1 关（初阵试炼） | 0.0% | 6.7%（1.8–21.3%） | 83.3%（66.4–92.7%） | 100.0%（88.6–100%） | **100.0%（88.6–100%）** | +93.3pp | 46.7s / 3.00 |
| 第 2 关（铁盾冲锋） | 0.0% | 30.0%（16.7–47.9%） | 83.3%（66.4–92.7%） | 100.0%（88.6–100%） | **100.0%（88.6–100%）** | +70.0pp | 55.9s / 4.10 |
| 第 3 关（冰原冻土） | 0.0% | 36.7%（21.9–54.5%） | 30.0%（16.7–47.9%） | 93.3%（78.7–98.2%） | **93.3%（78.7–98.2%）** | +56.6pp | 59.3s / 4.77 |
| 第 4 关（烈焰灼土） | 0.0% | 40.0%（24.6–57.7%） | 50.0%（33.2–66.8%） | 96.7%（83.3–99.4%） | **90.0%（74.4–96.5%）** | +50.0pp | 54.5s / 4.60 |
| 第 5 关（落石枪林） | 0.0% | 30.0%（16.7–47.9%） | 46.7%（30.2–63.9%） | 86.7%（70.3–94.7%） | **76.7%（59.1–88.2%）** | +46.7pp | 54.6s / 3.77 |
| 第 6 关（双雄争霸） | 0.0% | 23.3%（11.8–40.9%） | 53.3%（36.1–69.8%） | 90.0%（74.4–96.5%） | **90.0%（74.4–96.5%）** | +66.7pp | 70.6s / 7.97 |

各关全部 5 档的「终局 E 中位 / 平均峰值 E / 平均击杀 Boss 数 / 胜局均时」（超时全 0，直接从 `sim-balance.ts` 输出整理）：

| 关卡 | 统计项 | idle | random | greedy | casual | smart |
|---|---|---:|---:|---:|---:|---:|
| 第 1 关 | 胜局均时 | -（0 胜） | 41.2s | 54.5s | 45.8s | 46.7s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 8 | 0 / 39 | 268 / 550 | 3395 / 27548 | 3438 / 27893 |
|  | 平均击杀 Boss | 0.00 | 0.10 | 2.60 | 3.00 | 3.00 |
| 第 2 关 | 胜局均时 | -（0 胜） | 49.3s | 60.7s | 55.2s | 55.9s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 13 | 0 / 538 | 755 / 6214 | 18615 / 176296 | 20156 / 186528 |
|  | 平均击杀 Boss | 0.00 | 1.00 | 3.43 | 4.10 | 4.10 |
| 第 3 关 | 胜局均时 | -（0 胜） | 64.0s | 65.1s | 58.1s | 59.3s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 20 | 0 / 2068 | 0 / 1101 | 32400 / 239922 | 35259 / 242338 |
|  | 平均击杀 Boss | 0.00 | 1.73 | 1.73 | 4.80 | 4.77 |
| 第 4 关 | 胜局均时 | -（0 胜） | 57.3s | 61.3s | 57.0s | 54.5s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 33 | 0 / 4270 | 209 / 1855 | 46536 / 389878 | 55166 / 348360 |
|  | 平均击杀 Boss | 0.00 | 1.97 | 2.93 | 4.97 | 4.60 |
| 第 5 关 | 胜局均时 | -（0 胜） | 60.5s | 62.4s | 57.7s | 54.6s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 52 | 0 / 4260 | 0 / 2872 | 58513 / 573735 | 25417 / 574345 |
|  | 平均击杀 Boss | 0.00 | 1.70 | 2.53 | 4.43 | 3.77 |
| 第 6 关 | 胜局均时 | -（0 胜） | 74.6s | 84.3s | 70.3s | 70.6s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 84 | 0 / 85008 | 2734 / 10434 | 915289 / 26501485 | 861279 / 42172752 |
|  | 平均击杀 Boss | 0.00 | 2.23 | 4.73 | 8.03 | 7.97 |

### 9.2 六主题 Boss 类型与段类型分布（跨 30 种子聚合，证明不是数值乘常数）

| 关卡 | 平均段数/关 | Boss 类型分布（按 Boss 只数占比） | 段类型分布 | 双 Boss 段均值（个/关） |
|---|---:|---|---|---:|
| 第 1 关 | 4.00 | `hammer` 100.0%（共 90 只） | `ambush` 21.7% / `boss` 75.0% / `supply` 3.3% | 0.00 |
| 第 2 关 | 5.03 | `charger` 39.8%, `hammer` 38.2%, `meteor` 10.6%, `burn` 5.7%, `freeze` 5.7%（共 123 只） | `ambush` 23.8% / `supply` 12.6% / `boss` 52.3% / `elite` 11.3% | 0.90 |
| 第 3 关 | 5.03 | `freeze` 67.3%, `hammer` 11.5%, `charger` 9.0%, `burn` 6.4%, `meteor` 5.8%（共 156 只） | `ambush` 11.9% / `supply` 12.6% / `boss` 57.6% / `elite` 17.9% | 1.40 |
| 第 4 关 | 5.03 | `burn` 66.0%, `hammer` 11.5%, `meteor` 10.3%, `freeze` 6.4%, `charger` 5.8%（共 156 只） | `ambush` 11.9% / `supply` 12.6% / `boss` 57.6% / `elite` 17.9% | 1.40 |
| 第 5 关 | 5.03 | `meteor` 73.4%, `burn` 7.8%, `hammer` 7.8%, `freeze` 5.8%, `charger` 5.2%（共 154 只） | `ambush` 13.2% / `supply` 12.6% / `boss` 55.6% / `elite` 18.5% | 1.40 |
| 第 6 关 | 6.03 | `meteor` 23.3%, `burn` 21.9%, `hammer` 20.4%, `freeze` 20.4%, `charger` 14.1%（共 270 只） | `ambush` 11.0% / `supply` 7.7% / `elite` 60.8% / `boss` 20.4% | 4.10 |

### 9.3 无尽模式生存矩阵（5 bot × 30 seeds，seed `5001..5030`，限时 300s）

| 机器人 | 平均坚持段数 | 中位段数 | 最大到达段数 | 平均击败 Boss 数 | 平均存活秒数 | 打满限时未死局数 | 模型峰值（蓝/红） |
|---|---:|---:|---:|---:|---:|---:|---|
| idle 挂机不动 | 2.87 | 2.0 | 5 | 0.5 | 44.7s | 0 / 30 | 4 / 40 |
| random 瞎打乱走 | 5.23 | 5.0 | 11 | 2.4 | 75.4s | 0 / 30 | 160 / 29 |
| greedy 只认牌面 | 8.17 | 8.5 | 13 | 4.7 | 178.0s | 2 / 30 | 160 / 129 |
| casual 普通玩家 | 13.80 | 13.0 | 26 | 9.0 | 196.6s | 4 / 30 | 160 / 33 |
| smart 认真玩家 | 13.43 | 13.5 | 26 | 8.9 | 203.0s | 6 / 30 | 160 / 49 |

读数结论（直接回答“瞎打胜率/生存多少、灼烧削弱后的平衡表现”）：
- **关卡模式**：完全挂机六关胜率全为 0%；瞎打乱走胜率在 6.7%–40.0%（终局 E 中位均为 0，靠少数幸运门组合过关）；认真玩家 `smart` 胜率在 76.7%–100%（第 4 关烈焰灼土 `smart` 90.0%、`casual` 96.7%，不再被火池大面积蒸发），每一关都比瞎打高 **46.7–93.3 个百分点**，胜局均时约 46.7–70.6 秒、无超时平局。
- **无尽模式**：`idle` 平均 2.87 段、`random` 平均 5.23 段（最大 11 段）；走位熟练的 `casual` 与 `smart` 平均分别为 13.80 与 13.43 段（最大均达 26 段），约为 `random` 的 **2.6 倍**（差 **8 段以上**）。说明：火池改成可承受的 DoT 慢烧后，两个熟练档在无尽均值的差距进入 30 种子样本噪声范围内（中位数 13.0 与 13.5 接近，打满 300s 限时分别有 4 局与 6 局），因此生存指标重点看熟练档整体远高于 `idle/random`，不再强求两个熟练档点估计严格单调。
- 全部 1050 局中蓝模型峰值 **160**（上限 160）、红模型峰值 **129**（上限 180），非有限帧数 **0**。

### 9.4 CI 固定种子回归测试断言区间（`tests/balance-sim.test.ts`）

为防止后续改参数导致难度退化，CI 用下列固定种子小样本断言锁定结构区间（全部 `timeout: 60000`）：
1. 第 1 关 seed `1001..1020`（20 局）：`idle = 0`、`random ≤ 0.20`、`smart ≥ 0.90`、`smart - random ≥ 0.65`（火池危险分测试阈值同步调整为内点比安全点高 >40）。
2. 第 1–6 关各 12 种子（seed `1001..1012`）：每关 `smart ≥ 0.75` 且 `smart - random ≥ 0.30`；六关平均 `idle ≤ 0.05`，平均 `smart - random ≥ 0.35`。
3. 六主题 Boss 结构：第 1 关 100% `hammer` 且单段 Boss ≤1；第 3 关 `freeze` 占比 >40%；第 4 关 `burn` >40%；第 5 关 `meteor` >40%；第 6 关 20 种子双 Boss 段数 >30。
4. 无尽 12 种子（`5001..5012`）：`random` 平均段数 ≥ `idle + 1.5`，`casual > random + 3`，`smart > random + 3` 且 `min(smart, casual) > random + 4`，`smart ≥ 2 * random` 且差 ≥ 4 段，`smart` 打满限时局数 < 6；全部无尽局 `phase !== 'victory'`、`nonFiniteTicks === 0`、模型峰值不破 cap。
5. 另有 `dangerCostAtX` 火/锤/冲撞危险性对比、红兵预算守恒、互斥、多 Boss 互斥令牌与延迟入列等独立单测。

## 10. 渲染容量与子弹配色说明

- 蓝兵 1 个 `InstancedMesh`（材质白底 `setColorAt` 兵阶调色板），红兵 **4 个按 `rkind` 分桶的 `InstancedMesh`**（`createRedSoldierGeometry(kind)` 四兵种造型可区分；被寒冰减速 `rslow > 0` 的红兵实例色覆盖为冰蓝 `0x7fe8ff`）。
- 蓝箭 1 个 `InstancedMesh` 逐实例颜色 `projectileColor(kind, tier)`：弓青蓝→暖金、烈焰橙红→金黄、寒冰亮青→冰白、穿透紫→粉紫，并随兵阶与弹种做实例缩放；武器门牌体颜色按 `projectileKind` 匹配。上限全部读取 `BALANCE.limits`，重开/切关 `resetVisuals` 清空实例计数与非共享资源。
