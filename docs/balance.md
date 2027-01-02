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
- **虚弱窗口承伤加成**：蓝箭命中 Boss（`combat.ts` `hitKind === 2`）时，若 `boss.state === 'recover' && boss.hasActed` 则本箭有效伤害 `effDmg = dmg * boss.recoverDamageMul`（否则 `effDmg = dmg`），`actual = min(boss.hp, effDmg)` 计入统计。`hasActed` 初始 `false`，完成任意一次 `windup` 后永久为 `true`（故延迟 Boss 开场休眠 recover 不吃加成）。
- **灼烧火带 `burn`（v0.5.0 单块 1/3 矩形 + 预热期 + 固定伤害）**：进入 `windup` 时立即生成一块矩形危害物，道路宽 `roadWidth = maxX - minX`，`laneCount` 等分后单份宽 `laneW = roadWidth / laneCount`：
  ```
  halfW = laneW / 2,  halfD = burn.zoneDepth / 2
  x = minX + (lane + 0.5) * laneW   （lane ∈ {0..laneCount-1} 由 world.rng() 抽取）
  z = lockZ（= 进入 windup 时的 anchorZ）
  warmup = windupDuration           （当前前摇秒数，狂暴缩短前摇时 warmup 同步缩短）
  remaining = warmup + burn.duration
  damage = boss.slamDamage * burn.damageMul   （生成时快照的每跳固定伤害）
  ```
  `warmup > 0` 时 `warmup` 与 `remaining` 同步减 `dt` 但不推进 `tickTimer`、不造成任何伤害；`warmup` 耗尽后每 `tickInterval` 秒对火带内蓝兵结算一次 `h.damage`。点包含判定对矩形用 `|x-h.x| ≤ halfW && |z-h.z| ≤ halfD`（`hazardDistance` 返回到矩形边界的欧氏距离）。每次生成新火带前先删除场上所有旧 `kind === 'burn'` 危害物 → **全场同时最多 1 块火带、另外 (laneCount-1)/laneCount 路面完全无火、无跨轮相位错开叠伤**。同帧并集结算仍保留作为防御兜底（多片同时到点也只扣一次最大伤害）。面积上限仍用 `area = 4*halfW*halfD` 检查 `area / (roadWidth * burn.windowDepth) ≤ burn.maxCoverage`。
- **冰面 `freeze`**：不直接扣血，面积覆盖上限用 `freeze.maxCoverage` 保护（`patchCount` 与容量匹配，`minDist/maxDist` 进配置）；只减速（见 3 节与 `design.md`）。
- **落石 `meteor`（整数波数 + 锁点散布 + 同帧去重）**：进入 `active` 后按整数波数发射：
  ```
  while phaseCount < waveCount and elapsedActive + 1e-9 >= phaseCount * interval:
      spawnWave(); phaseCount += 1
  ```
  第 1 波在进入 `active` 后立即发出，之后每 `interval` 秒一波，精确 `waveCount` 波 × `perWave` 颗。横向坐标 `hx = clamp(lockX + (rng-0.5)*spreadX, minX+radius, maxX-radius)`（**锁定 `lockX` 而非实时 `anchorX`**），纵向 `hz = lockZ + (rng-0.5)*spreadZ`。倒计时 `remaining`（初值 `fallTime`）归零时爆炸：同一帧所有到期落石放入同一个并集伤害结算，对每个蓝兵只扣**覆盖到它的当帧落石中最大的单颗伤害** `max(damage_i)`（防多圈交界瞬秒），死亡当量只计一次并按伤害来源归属写入各落石 `meteorBurst.killed`。`active` 结束进入独立恢复 `meteor.recover`。

## 5. 多 Boss 血量/份额拆分、组合规则与曲线缩放

### 5.1 多 Boss HP、份额拆分与入场软校准公式
- 静态基础生成 HP `bossSpawnHp(baseHp, kindMul, n, isElite, curve)`：
  ```
  HP0 = max(1, round(baseHp * kindMul * (n === 2 ? dualBossHpMul : 1) * (isElite ? eliteBossHpMul : 1)))
  ```
  其中 `kindMul = curve.bossKindHpMul[kind]`。双 Boss 时单只 HP 乘 `dualBossHpMul`，`elite` 再乘 `eliteBossHpMul`。
- 入场实时软校准（v0.5.0，`segments.ts` 的 `spawnSegmentBosses` 调 `levelGen.ts` 的 `adaptBossHp`）：段定义携带生成时的参考理论 DPS `seg.expectedDps`，实际 spawn 瞬间取 `world.getTheoreticalDps()` 作为 `currentDps`：
  ```
  factor = clamp((max(0, currentDps) / expectedDps) ** boss.hpAdaptAlpha,
                 boss.hpAdaptMinFactor, boss.hpAdaptMaxFactor)
  HP_final = max(1, round(HP0 * factor))   （expectedDps 缺省或非有限时 factor = 1）
  ```
  效果：玩家战力比预期高 4 倍时 HP 只乘 `4^0.6 ≈ 2.3`（击杀依然明显更快），高到极端倍数时被上限 `hpAdaptMaxFactor` 截住避免 0.1 秒跳过 Boss 战；低于预期的弱局 HP 最低降到 `hpAdaptMinFactor` 倍，避免无限刮痧超时。
- `splitBossShares(total, count)`：正整数均分，`base = floor(total/count)`，余数 `rem = total - base*count` 分给前 `rem` 个份额 `+1`，**保证 `Σ shares === total` 精确且任意两份差 ≤ 1**。`escort` 与 `reinforceBudget` 都按此分摊到各只 Boss；第二只 `initialDelay = curve.secondBossDelay`。

### 5.1b 双 Boss 配对黑名单与精选连招权重（`pickSecondBossKind`）
选第 2 只 Boss 时先按 `theme.bossWeights[k] * (k === first ? 1 : theme.distinctKindBias)` 得基础权重，再经规则过滤：
- `!curve.allowSameKindPair && k === first` → 权重 0（双 Boss 必异种）。
- `k` 与 `first` 均属于 `curve.bossDenialKinds`（默认 `['burn','meteor']`）且数量超过 `curve.maxDenialBossesPerSegment`（默认 1）→ 权重 0（`灼烧+落石` 与两个 AOE 叠加概率恒为 0）。
- 其余候选权重乘 `curve.bossPairWeightMul[bossPairKey(first, k)]`（`bossPairKey` 对两个名字排序后拼接保证对称；默认 `freeze+hammer` ×4、`charger+freeze` ×2.5、`charger+hammer` ×2）。
- 若过滤后总权重为 0（极端自定义配置兜底），返回首个非第 1 只且非 denial 的种类。

### 5.2 兵种预算 `hpMul` 整除对齐
设某组非近战兵原始分到的预算为 `b`，`hpMul` 为整数 `≥1`，对齐后 `a = b - (b % hpMul)`；把所有非近战组舍去的余量 `Σ(b - a)` 加进近战组（`hpMul = 1`）：
- 每组 `a` 均为 `hpMul` 整数倍 → 该组刷入后 `redEquivalent` 贡献精确为 `a`。
- 所有组 `a` 之和 `= 原各组预算之和` → 段总投入预算守恒（Boss 段满足 `Σ m.budget + Σ boss.escort === redBudgetFor`）。

### 5.3 关卡缩放律与 Boss HP 独立段曲线
设关卡公共因子 `FL(lvl) = levelGrowth^(lvl-1)`，通用段因子 `FS(s) = segmentGrowth^(s-1)`：
- Boss 静态基础 HP（v0.5.0 起独立曲线）：`bossHpFor = round(bossHpBase * bossHpLevelGrowth^(lvl-1) * bossHpSegmentGrowth^(seg-1))`，再经 `bossSpawnHp` 与 `adaptBossHp`。
- **为什么 Boss HP 段增长必须独立于 `segmentGrowth`**：实测机器人进场吃门后，Boss 出场时刻玩家理论 DPS 的经验拟合约为 `153 × 1.61^(lvl-1) × 8.2^(seg-1)`（每段吃 3 排抉择门，乘法门复利 + 武器门升流使段内 DPS 约按 8.2 倍复利），而 `segmentGrowth`（1.65）同时驱动红兵预算与 `slamDamage`，不能为追 DPS 把红兵/锤伤也放大 8 倍。因此 Boss HP 用独立 `bossHpSegmentGrowth`（配平值 8.2）对齐玩家复利增速，红兵与 `slamDamage` 仍用 `FL * FS`。
- 参考 DPS `expectedDps` 同理由 `expectedDpsBase * expectedDpsLevelGrowth^(lvl-1) * expectedDpsSegmentGrowth^(seg-1)` 计算（参数与拟合曲线一致），使常态下 `currentDps / expectedDps ≈ 1`、软校准只修正运气方差。
- 段红兵总预算 `redBudgetFor = round(redBudgetBase * FL * FS)`；增援基础预算 `reinforceBudgetFor = round(reinforceBudgetBase * FL * FS)`；`slamDamage = round(slamDamageBase * FL * FS)`。
- 初始一级兵当量 `E0 = round(initialEBase * FL)`；`+N` 门面值只乘 **`FL`**；石柱 HP 乘 `FL`。

### 5.4 天赋构筑修正与护盾公式（v0.6.0）

- 修正器由层数表 `stacks` 经纯函数 `computeRunModifiers(stacks, tb)` 计算（`tb = TALENT_BALANCE`）：
  - 单箭伤害额外乘区：`damageMul = 1 + powerShots.damageMulPerStack * stacks.power_shots`（加算层内线性，避免叠层指数失控）。
  - 攻速：`attackSpeedMul = 1 + attackSpeed.perStack * stacks.attack_speed`，狂热额外乘算：`effectiveAttackSpeed = attackSpeedMul * (1 + frenzyCount * frenzy.attackSpeedPerFrenzy)`，其中 `frenzyCount` 由击杀数差值累加并封顶 `frenzy.capPerStack * frenzyCardStacks`。
  - 移速：`moveSpeedMul = 1 + moveSpeed.perStack * stacks.move_speed`；冰面修正因子 `iceFactor(base) = base + (1 - base) * iceResist`，`iceResist = min(1, iceWalker.resistPerStack * stacks.ice_walker)`（2 层 `0.6*2 = 1` 时完全免疫冰面）。
  - 减伤：`damageTakenMul = max(1 - armor.maxReduction, 1 - armor.reductionPerStack * stacks.iron_armor)`（线性加算减伤但封顶 `maxReduction`）。
- 统一承伤：`dmg = rawDmg * damageTakenMul`；护盾吸收 `absorbed = min(blueShield, dmg * shieldAbsorbRatio)`，蓝兵实扣 `dmg - absorbed`。
- 护盾上限与回复：`maxShield = shieldEnabled ? shield.basePoolFlat + blueEquivalent(E) * shield.poolPerEPerStack * stacks.shield_wall : 0`——与当前总当量 E 挂钩使护盾池随军团成长，高关卡不贬值；`shieldNoHitTimer ≥ shield.regenDelay` 时每秒回 `maxShield * shield.regenFractionPerSec`。
- 对 Boss TTK 的影响：扇面斜箭与闪电/爆裂/暴击提高了对群与部分对 Boss 输出，实测 Boss 击杀时长中位数由 v0.5.0 的 7.1–11.4s 变为 **6.0–10.7s**（仍远在 4~20s CI 健康窗口内），`<2.5s` 秒杀占比约 1%～14%，正常能看到 Boss 技能循环。

## 6. 纯横向可躲避不等式与防无限拉锯

- 大锤安全躲避条件：`moveSpeed * (windup - reactionDelay) > slamRadius + 余量`（含蓝兵阵型半宽余量），且 `slamRadius + 余量 < bounds` 半宽 9（含路缘双向测试）。
- 冲撞道躲避条件：纯横向 `moveSpeed` 可在 `charger.windup` 内走出车道半宽。
- 灼烧火带可躲避硬保证：**任意时刻最多一块火带且横向宽度严格为路面的 `1/laneCount`**（当前 1/3），预警持续整个前摇（预热期 0 伤害），剩余 `2/laneCount`（当前 2/3）路面完全无火；`maxDenialBossesPerSegment = 1` 保证灼烧不会与落石或其它区域压制 Boss 同屏。
- 落石可躲避硬保证：落点围绕锁定 `lockX` 而非实时位置，玩家横移离开锁定中心 ±`spreadX/2` 区域即不再受后续波次威胁；单颗预警 `fallTime` 充足且同帧重叠只结算一次。
- **防无限平局三件套**：每只 Boss 独立持续红兵增援、`enrageSeconds` 后前摇缩短、虚弱窗口加速集火；Boss 段 `anchorHoldZ` 停线让玩家必须击杀 Boss 才能推进。

## 7. 无尽模式缩放公式与防超指数原则

无尽红兵预算因子 `ES(idx) = curve.endlessGrowth^(idx - 1)`（`idx` 为无尽段号 `1..∞`）：

| 项目 | 无尽缩放公式 | 防失控原则 |
|---|---|---|
| Boss 静态基础 HP | `bossHpBase * endlessBossGrowth^max(0, idx - endlessBossHpRampStartIndex)`（再乘 dual/elite 与 `adaptBossHp` 软校准，参考 `endlessExpectedDpsBase * endlessExpectedDpsGrowth^(idx-1)`） | `endlessBossHpRampStartIndex = 1` 从第 1 段起平滑指数增长，`endlessBossGrowth` 对齐玩家无尽 DPS 经验增速（拟合约 2.09/段），消除旧版前 3 段死平后跳 3 倍的跳变 |
| 红兵 mob 预算与增援预算 | `round(redBudgetBase * ES)`、`round(reinforceBudgetBase * ES)` | `endlessGrowth` 需跟上玩家无尽 DPS 增速（否则后段红兵刚刷出即被秒、无法近身造成任何威胁），经 5.2 对齐守恒并受 `redSlotCap` 上限压缩 |
| `slamDamage`（驱动锤击/冲撞/落石/灼烧快照伤害） | `round(slamDamageBase * endlessSlamGrowth^(idx-1))` | 温和增长，配合落石锁点/灼烧固定伤害使高段仍有威胁但不靠全屏百分比蒸发 |
| `+N` 门与微门链面值 | 乘 `endlessAddGrowth^(idx-1)` | 独立控制线性补兵跟量 |
| 石柱 HP | 乘 `ES` | 高段石柱不脆化秒碎 |
| 武器门 `value` | **恒为 `curve.weaponGateValue`（= 1）** | 防止 `weapon.damageMul^w` 叠加在段指数上形成双重指数爆炸 |
| 无尽武器门数量与门种结构 | 每段武器门数固定 `endlessWeaponGates`；`endlessRightMulGate=false`；乘法门概率 `endlessMulChance` | 抑制稳定 `×2` 复利滚出天文当量 |

- 段计划 `zStart(idx) = (idx - 1) * curve.endlessSegmentLength`，`bossTriggerZ = endZ = zStart + endlessSegmentLength - bossEngageOffset`，与关卡段结构完全共用 `buildSegmentContent`（DRY）。
- 无尽没有胜利终点，生存深度指标为坚持段数、击败 Boss 数与存活秒数；打满 `--endless-max-seconds`（默认 300s）未死的局计 `timeout=true` 并单列「打满限时未死」局数。

## 8. 五档机器人与危险感知评分模型

代码：`src/sim/ai.ts`（`createBot` / `dangerCostAtX` / `runHeadlessLevel`）与 `scripts/sim-balance.ts`。步长默认 `dt = 1/30s`（连续线段扫掠不隧穿、Boss 相位计数不漏脉冲/波次），关卡默认限时 `200s`、无尽默认 `300s`；超时不算胜利。

`dangerCostAtX(world, x)` 返回站位综合危险分（不含门收益，越小越安全）：
- 危害距离统一用 `hazardDistance(h, x, z)`（点到矩形或圆边界的距离，天然支持 1/3 矩形火带）：灼烧预警期（`warmup > 0`）带内给预警罚分促使 AI 提前走出即将点燃的一段，点燃后带内给高额持续罚分；落石圈内按 `(1 - remaining/fallTime + 0.3)` 紧迫度给重分、外圈平滑过渡罚分；冰面轻度罚分。为避免“锚点在池外但两侧兵站池里”，按当前蓝兵数与 `spacingX` 估计阵型半宽 `fp`（封顶），在 `x - fp, x, x + fp` 三点取平均。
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

## 9. 实测双矩阵与 Boss TTK 报告（v0.6.0 天赋构筑版正式结果）

运行命令：`npm run sim -- --seeds 30`（关卡 seed `1001..1030` 共 30 个、每格 30 局；无尽 seed `5001..5030` 共 30 个、每格 30 局；关卡限时 200s、无尽限时 300s、步长 `1/30s`）。无头机器人按各自画像自动三选一天赋。以下数字为该命令实测原样整理（参数值 SSOT 在 `src/config/`）。

**全局护栏实测**：全部 1050 局蓝模型峰值最大 **160**（上限 160）、红模型峰值最大 **152**（上限 180），非有限 `anchor/E` 帧数 **0**；关卡 900 局仅 `random` 有 3 局与 `greedy` 有 34 局 200s 超时，`smart` 六关合计 **0 超时**（smart 每关胜局平均选天赋 2.0～3.8 次）。

### 9.1 关卡模式胜率矩阵（30 seeds，v0.6.0 实测）

| 关卡（主题） | idle 胜率 | random 胜率（95% Wilson CI） | greedy 胜率（CI） | casual 胜率（CI） | smart 胜率（CI） | `smart − random` | smart 胜局均时 / 平均击杀 Boss |
|---|---:|---:|---:|---:|---:|---:|---|
| 第 1 关（初阵试炼） | 0.0% | 0.0%（0.0–11.4%） | 26.7%（14.2–44.4%） | 90.0%（74.4–96.5%） | **100.0%（88.6–100.0%）** | +100.0pp | 69.5s / 3.00 |
| 第 2 关（铁盾冲锋） | 0.0% | 13.3%（5.3–29.7%） | 46.7%（30.2–63.9%） | 100.0%（88.6–100.0%） | **100.0%（88.6–100.0%）** | +86.7pp | 79.1s / 4.10 |
| 第 3 关（冰原冻土） | 0.0% | 16.7%（7.3–33.6%） | 23.3%（11.8–40.9%） | 93.3%（78.7–98.2%） | **100.0%（88.6–100.0%）** | +83.3pp | 86.8s / 5.20 |
| 第 4 关（烈焰灼土） | 0.0% | 10.0%（3.5–25.6%） | 43.3%（27.4–60.8%） | 100.0%（88.6–100.0%） | **100.0%（88.6–100.0%）** | +90.0pp | 76.9s / 5.20 |
| 第 5 关（落石枪林） | 0.0% | 20.0%（9.5–37.3%） | 50.0%（33.2–66.8%） | 100.0%（88.6–100.0%） | **96.7%（83.3–99.4%）** | +76.7pp | 78.5s / 5.00 |
| 第 6 关（双雄争霸） | 0.0% | 10.0%（3.5–25.6%） | 6.7%（1.8–21.3%） | 93.3%（78.7–98.2%） | **96.7%（83.3–99.4%）** | +86.7pp | 102.9s / 8.70 |

各关全部 5 档详细统计（直接从 `sim-balance.ts` 输出整理）：

| 关卡 | 统计项 | idle | random | greedy | casual | smart |
|---|---|---:|---:|---:|---:|---:|
| 第 1 关 | 胜局均时 | - | - | 75.7s | 64.4s | 69.5s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 8 | 0 / 38 | 0 / 434 | 2668 / 26745 | 2826 / 27408 |
|  | 平均击杀 Boss / 平均天赋次数 | 0 / 0.0 | 0 / 0.0 | 1.60 / 1.3 | 2.83 / 1.9 | 3.00 / 2.0 |
| 第 2 关 | 胜局均时 | - | 83.8s | 87.6s | 79.5s | 79.1s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 13 | 0 / 463 | 496 / 6116 | 18090 / 167334 | 20148 / 176179 |
|  | 平均击杀 Boss / 平均天赋次数 | 0.03 / 0.0 | 0.83 / 0.4 | 2.63 / 1.5 | 4.10 / 2.2 | 4.10 / 2.2 |
| 第 3 关 | 胜局均时 | - | 99.1s | 124.9s | 84.6s | 86.8s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 20 | 0 / 881 | 0 / 1337 | 32875 / 234593 | 33539 / 243810 |
|  | 平均击杀 Boss / 平均天赋次数 | 0.00 / 0.0 | 1.13 / 0.7 | 1.83 / 0.9 | 4.90 / 2.6 | 5.20 / 2.8 |
| 第 4 关 | 胜局均时 | - | 79.2s | 105.2s | 75.6s | 76.9s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 33 | 0 / 1184 | 243 / 1936 | 58062 / 373990 | 55249 / 385902 |
|  | 平均击杀 Boss / 平均天赋次数 | 0.00 / 0.0 | 0.93 / 0.5 | 3.50 / 2.0 | 5.20 / 2.8 | 5.20 / 2.8 |
| 第 5 关 | 胜局均时 | - | 129.8s | 113.0s | 79.1s | 78.5s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 52 | 0 / 4329 | 1471 / 3638 | 85833 / 500078 | 76045 / 632465 |
|  | 平均击杀 Boss / 平均天赋次数 | 0.00 / 0.0 | 1.77 / 1.0 | 3.73 / 2.1 | 5.13 / 2.7 | 5.00 / 2.7 |
| 第 6 关 | 胜局均时 | - | 141.8s | 101.1s | 101.1s | 102.9s |
|  | 终局 E 中位 / 平均峰值 E | 0 / 84 | 0 / 6670 | 2247 / 9825 | 795710 / 39732620 | 842938 / 41965879 |
|  | 平均击杀 Boss / 平均天赋次数 | 0.03 / 0.0 | 2.27 / 1.1 | 4.57 / 2.4 | 8.47 / 3.7 | 8.70 / 3.8 |

### 9.2 Boss 存活时长（TTK）收敛指标（`smart` 档）

| 关卡 | TTK P10 | TTK 中位数 | TTK P90 | `<2.5s` 秒杀占比 |
|---|---:|---:|---:|---:|
| 第 1 关 | 5.07s | 10.65s | 14.53s | 2.2% |
| 第 2 关 | 3.10s | 6.57s | 15.10s | 4.9% |
| 第 3 关 | 3.10s | 7.95s | 15.53s | 5.1% |
| 第 4 关 | 2.27s | 6.00s | 11.83s | 11.5% |
| 第 5 关 | 2.97s | 7.48s | 13.60s | 7.3% |
| 第 6 关 | 2.30s | 6.07s | 15.60s | 14.2% |

六主题 Boss 类型与段类型分布与 v0.5.0 组合规则相同（`levelGen` 未改动，种子段结构分布一致）：
第 1 关纯 `hammer`（90 只）；第 2 关 `charger` 41.5% / `hammer` 37.4%；第 3 关 `freeze` 57.1%；第 4 关 `burn` 51.9%；第 5 关 `meteor` 56.5%；第 6 关 `freeze` 26.7% / `hammer` 21.5% / `charger` 20.4% / `meteor` 18.5% / `burn` 13.0%（双 Boss 段均值 4.10 个/关）。所有关卡 `burn+meteor` 与同种双 Boss 依然恒为 0。

### 9.3 无尽模式生存矩阵（5 bot × 30 seeds，seed `5001..5030`，限时 300s）

| 机器人 | 平均坚持段数 | 中位段数 | 最大到达段数 | 平均击败 Boss 数 | 平均存活秒数 | 打满限时未死局数 | 模型峰值（蓝/红） |
|---|---:|---:|---:|---:|---:|---:|---|
| idle 挂机不动 | 2.00 | 2.0 | 2 | 0.0 | 25.0s | 0 / 30 | 4 / 23 |
| random 瞎打乱走 | 3.63 | 3.0 | 9 | 1.2 | 53.2s | 0 / 30 | 160 / 59 |
| greedy 只认牌面 | 5.57 | 5.0 | 13 | 2.7 | 88.9s | 0 / 30 | 160 / 77 |
| casual 普通玩家 | 17.60 | 17.0 | 27 | 12.8 | 241.1s | 6 / 30 | 160 / 152 |
| smart 认真玩家 | 16.50 | 15.0 | 26 | 12.2 | 228.3s | 6 / 30 | 160 / 136 |

读数结论（回答“瞎打胜率/生存多少、加天赋后难度是否崩坏”）：
- **关卡模式**：天赋构筑让玩家更爽（对群闪电/爆裂/扇形与高阶齐射清兵快很多），但双 Boss 组合黑名单与血量软校准保住了 Boss 战节奏：认真玩家胜率 96.7%～100%（领先瞎打 **76.7～100pp**），瞎打乱走胜率仍只有 **0%～20%**，Boss 击杀时长中位数保持在 **6.0～10.7s** 不变成秒木桩。
- **无尽模式**：天赋让熟练档上限更高（最大坚持 26～27 段），但将无尽红兵/锤伤/血量参数同步配平后，平均坚持段数维持在约 **16.5～17.6 段**（仅 20% 局打满 300s，而不是人手无敌）。`casual` 与 `smart` 点估计接近（相差在 30 seeds 样本噪声内），均约为 `random`（3.63 段）的 **4.5～4.9 倍**。

### 9.4 CI 固定种子回归测试断言区间（`tests/balance-sim.test.ts`）

CI 用下列固定种子小样本断言锁定结构区间（全部 `timeout: 60000`）：
1. 第 1 关 seed `1001..1020`（20 局）：`idle = 0`、`random ≤ 0.20`、`smart ≥ 0.90`、`smart - random ≥ 0.65`。
2. 第 1–6 关各 12 种子（seed `1001..1012`）：每关 `smart ≥ 0.75` 且 `smart - random ≥ 0.30`；六关平均 `idle ≤ 0.05`，平均 `smart - random ≥ 0.35`。
3. 六主题 Boss 结构：第 1 关 100% `hammer` 且单段 Boss ≤1；第 3 关 `freeze` 占比 >40%；第 4 关 `burn` >40%；第 5 关 `meteor` >40%；第 6 关 20 种子双 Boss 段数 >30。
4. 无尽 12 种子（`5001..5012`）：`random` 平均段数 ≥ `idle + 1.5`，`casual > random + 3`，`smart > random + 3` 且 `min(smart, casual) > random + 4`，`smart ≥ 2 * random` 且差 ≥ 4 段，`smart` 打满限时局数 < 6；全部无尽局 `phase !== 'victory'`、`nonFiniteTicks === 0`、模型峰值不破 cap。
5. Boss TTK 收敛与组合黑名单测试（第 2–5 关各 6 种子 `smart` TTK 中位数在 `[4s, 20s]`、秒杀占比 `< 0.25`、`burn+meteor` 与同种双 Boss 为 0），以及 `talents.test.ts` 18 张天赋卡与抽卡/冻结/统一承伤专项单测。

## 10. 渲染容量与子弹配色说明

- 蓝兵 1 个 `InstancedMesh`（材质白底 `setColorAt` 兵阶调色板），红兵 **4 个按 `rkind` 分桶的 `InstancedMesh`**（`createRedSoldierGeometry(kind)` 四兵种造型可区分；被寒冰减速 `rslow > 0` 的红兵实例色覆盖为冰蓝 `0x7fe8ff`）。
- 蓝箭 1 个 `InstancedMesh` 逐实例颜色 `projectileColor(kind, tier)`：弓青蓝→暖金、烈焰橙红→金黄、寒冰亮青→冰白、穿透紫→粉紫，并随兵阶与弹种做实例缩放；武器门牌体颜色按 `projectileKind` 匹配。上限全部读取 `BALANCE.limits`，重开/切关 `resetVisuals` 清空实例计数与非共享资源。
