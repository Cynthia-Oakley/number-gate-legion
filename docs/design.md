# 《数字门军团》（number-gate-legion）设计文档

- 状态：现行有效（v0.3.0，替换 v0.2.x 单一重锤/单一兵种/单 Boss 段规则）
- 作者：项目维护者 + Kimi Code 协作
- 相关数值公式与实测仿真报告见 `docs/balance.md`；参数唯一真相源（SSOT）为 `src/config/balance.ts` 与 `src/config/levels.ts`。

## 1. Intent & Why

复刻微信买量广告里的「数字门跑酷射击」副玩法本体，做成真正公平、练了能赢、完全开源的网页游戏。三条核心还原原则：

1. 玩家小队只左右移动，纵向自动向前推进（等价于门和敌人迎面走来）。
2. 箭只向正前方直飞，不自动索敌拐弯，站位即瞄准，火力不会被侧边敌人吸走（否则会打不到数字门/石柱目标）。
3. 支持兵阶自动守恒合成与高血量敌方单位，解决规模膨胀下画面放不下、数值崩坏的问题。

v0.3.0 针对试玩反馈解决「关卡只是数值乘常数所以玩法完全没变、每关 4 段全是清小兵→单 Boss 循环太单调、Boss 与小兵种类少、随机只体现在生命数值上、没有无尽模式、不同兵子弹颜色效果一样」：

- 用**关卡主题 + 四类段模板 + Boss 数量与类型组合 + 兵种比例**承担结构差异，而不是把每个数同乘一个常数。
- Boss 扩为 5 类、同屏最多 2 只组合；红兵扩为 4 个兵种；武器门扩为 4 种弹种。
- 随机用于 Boss 数量/类型组合/延迟、段模板顺序与段数、兵种混编比例和门阵内容；种子规则分模式管理（关卡固定可复盘、无尽每局换新种子）。

所有人物与 Boss 均为基础几何体拼装占位，不做三国题材人设；代码 MIT，零外部商业素材。

## 2. 坐标、移动与输入

- 坐标系：Three.js 右手系，相机在队伍后方朝 `+Z` 看（`+Y` 向上），故**屏幕左 = 世界 `+X`、屏幕右 = 世界 `-X`、正前方 = `+Z`**。
- 玩家输入只控制横向：左右拖动、`A/D`、`←/→`；`W/S`、`↑/↓`、纵向拖动以及输入里的 `dz` 一律不产生纵向位移。
- 横向位移按 `controls.moveSpeed` 限速并夹在 `bounds.minX..maxX`（屏幕向右输入对应世界负 X）；锚点位于 `freeze` 冰面上时横移速度乘 `bossKinds.freeze.moveMul`。
- `controls.autoAdvance` 开启时 `anchorZ` 按 `autoAdvanceSpeed` 自动增加；Boss 段存活期间受当前段固定停线里程 `anchorHoldZ = playerHoldZ` 上限钳制（停线只依赖固定里程常数，不引用 Boss 动态坐标）。
- 石柱不阻挡玩家锚点前进；蓝兵个体不穿模石柱：当石柱正挡在蓝兵与其阵型槽位的连线上时，蓝兵先**侧向滑出柱体宽度**再追向槽位（修复旧版顶死在柱背、与锚点脱节漏吃门的问题）。UI 按钮/HUD 卡片不触发拖拽指针捕获。

## 3. 数字门系统、四弹种武器门与互斥

门定义 `GateDef`：`kind` 区分 `'unit'`（单位门）与 `'weapon'`（武器门），可选 `groupId` 互斥组，可选 `projectileKind`（`'arrow' | 'fire' | 'ice' | 'pierce'`）。

- **加法门 `+N`**（`kind:'unit', op:'add'`）：一级兵当量 `E` 增加 `N`（`E` 定义见第 5 节），超编自动守恒合成。
- **乘法门 `×m`**（`kind:'unit', op:'mul'`）：队伍总当量精确乘以 `m`（金色牌面）。
- **武器门（弹种门）**（`kind:'weapon'`）：`weaponLevel += value`（不增减人数当量），拾取判定半宽 `gate.weaponHalfWidth`（加宽方便横移拾取）。若定义了 `projectileKind`，同时把当前弹种切换为 `world.weaponKind = projectileKind`；若未定义 `projectileKind` 则只升级不切弹种。
  - 牌面标签（`gateLabel` 统一 SSOT）：弓 `弓+N`、烈焰 `烈焰+N`、寒冰 `寒冰+N`、穿透 `穿透+N`，缺省弹种显示 `弓+N`。
  - 牌体与门带颜色按弹种区分（弓绿、烈焰橙红、寒冰蓝、穿透紫），便于一眼挑选弹种。
  - 摆放位置由生成器统一放在抉择门排之间的行间隙候选位，并过滤与已放置门（含微门链）触发矩形重叠的候选位，保证同屏任何两扇门的触发矩形两两不相交（不会因想吃抉择门被挤着同时吃武器门而强制切弹种）。
- **门组互斥**：同一 `groupId` 的门按数组升序检测，任一蓝兵槽位中心落入触发矩形即触发一次并销毁，同 `groupId` 其余门**立即同 tick 失效**，最多生效一扇。无 `groupId` 的微门链不设互斥，可连续扫吃。
- **箭与门**：所有门（含武器门）都不挡箭；只有蓝兵触碰才触发门。

## 4. 直线平行箭与四弹种命中效果

- 每个存活蓝兵槽位按 `archer.fireInterval` 冷却开火（冷却递减率：该兵在冰面内为 `freeze.shootRateMul`，冰面外为 1；正前方没有敌人也照常发射）。
- 每次发射 `weaponStreamCount(w)` 支平行直箭，速度严格 `(0, +arrowSpeed)`（`vx = 0`），按 `weapon.streamSpacing` 对称排开。
- 发射瞬间把伤害与弹种写进箭的平行数组快照：`admg = archer.damage * K^(atier-1) * weapon.damageMul^weaponLevel * weaponKinds[kind].damageMul`，并写入 `akind`（弹种码）、`atier`（兵阶）、`apierce`（穿透剩余额外次数）。**在飞箭锁定发射时的弹种与兵阶**，中途换弹种门只影响之后射出的箭。
- 连续线段扫掠检测红兵圆、Boss 圆与石柱 AABB，命中本 tick 路径上最早的一个目标。弹种效果：
  - **弓 `arrow`**：标准直射，命中即消失（无穿透次数时）。
  - **烈焰 `fire`**：对主目标造成全额 `admg`，并对以主目标位置为中心 `splashRadius` 半径内的**其它**存活红兵造成 `admg * splashRatio` 溅射伤害（**排除主目标不双倍扣血、溅射不连锁再溅射**）。
  - **寒冰 `ice`**：对主目标扣血后写入 `rslow = iceCfg.slowDuration` 秒减速时间；带 `rslow` 的红兵移动速度乘 `iceCfg.slowMul`、近战/投矛冷却速率乘 `slowMeleeMul`，`rslow` 每秒衰减归零，被减速的红兵模型染冰蓝色。
  - **穿透 `pierce`**：发射时 `apierce = pierceMaxTargets - 1`；每次命中任意目标（含石柱和 Boss）扣血后，若 `apierce > 0` 则减 1 次并沿飞行方向推出目标背面（石柱按 `depth`、Boss 按直径、红兵按命中直径外推），本 tick 不再对该目标二次求交；名额耗尽才回收。箭矢在渲染上按 `projectileColor(kind, tier)` 逐实例着色并随兵阶/弹种改变粗细，不同弹种颜色与效果一眼可辨。

## 5. 兵阶守恒合成、四种红兵与红矛投射物

- 全局合并比 `K = tier.mergeK`。蓝兵一级兵当量 `E = Σ K^(btier_i - 1)`；蓝兵单兵最大生命 `archer.hp * K^(tier-1)`。
- **红兵兵种 `rkind`**（`RED_KIND` 枚举码）：近战 `melee(0)`、盾兵 `shield(1)`、冲锋兵 `rusher(2)`、投矛兵 `thrower(3)`，各有配置 `hpMul / speedMul / damageMul / arrowTakenMul`：
  - 盾兵血量预算倍率 `hpMul = 2`、推进略慢、**受箭伤害乘 `arrowTakenMul` 减伤**，正面顶阵吸收箭雨。
  - 冲锋兵高移动倍率 `speedMul` 快速突进冲阵，血量 `hpMul = 1`。
  - 投矛兵在远距离 `throwerStopRange` 停下保持距离（过近按 `throwerRetreatDist` 后撤），每隔 `throwInterval` 向蓝兵投掷**红矛投射物**，**近战时不触发近战互殴攻击**。
- **兵种守恒合成**：红兵按复合桶键 `${rkind}:${tier}` 分桶合并——**不同兵种之间绝不合并**，合并后 `rkind` 保留，`rslow` 取桶内最大值、`hpRatio` 按参与者数量加权平均；红兵单兵 HP `maxRedHp(tier, cfg, rkind) = red.baseHp * hpMul(rkind) * K^(tier-1)`，红方当量 `redEquivalent = Σ K^(rtier-1) * hpMul(rkind)`。
  - `spawnRedGroupBudget(..., rkind)` 先按 `floor(budget / hpMul)` 拆 tier 预算，生成器保证预算能被 `hpMul` 整除（见第 8 节对齐规则），因此刷入后的 `redEquivalent` 精确等于投入预算。
  - 只有模型槽位数超过 `redSlotCap` 时才做同桶 `K 合 1` 及自下而上纯 base-`K` 进位压缩（`floor(W/K)` 进高一阶、`W%K` 留本阶），**不做“不足 K 也合成”的凭空增当量兜底**；蓝兵同理受 `blueSlotCap` 硬上限约束。
  - 蓝兵 `+N` 在未超 `blueSlotCap` 时逐个补 Lv1 模型（肉眼见扩军），超上限才用 base-`K` 进制拆批与守恒进位；复杂度 `O(log_K n)` 不随逻辑人数线性爆炸。
- **红矛投射物（`systems/enemyShots.ts`）**：独立 SoA 池（`ex/ez/evx/evz/eage/edmg`，上限 `limits.maxEnemyShots`），每 tick 用连续线段同时检测存活石柱 AABB 与蓝兵圆：先碰石柱则红矛被石柱挡下销毁（**石柱是挡红矛掩体**）；命中蓝兵则扣发射时伤害 `edmg`（投矛时按 `red.enemyShotDamageBase * K^(rtier-1)` 计算）并销毁红矛；飞行超 `enemyShotLife` 自动回收。段结束 `clearCombatField()` 统一清空。
- 视觉与血条：兵阶越高体型越大、颜色按兵阶调色板变化；`tier ≥ 2` 红兵头顶显示真实剩余 HP 标签；Boss 按类型（`hammer/charger/burn/freeze/meteor`）有不同几何配色 rig 与大号 HP/血条标签。

## 6. 五类 Boss、双 Boss 同屏、互斥令牌与狂暴增援

`BossState` 带 `kind`、`phaseCount` 与 `hasActed`（初始 `false`，每次完成 `windup` 进入 `recover` 或 `active` 时置 `true`），FSM 状态为 `approach | windup | active | recover`（带 `initialDelay` 的延迟 Boss 初始置于 `recover` 态以 `timer = initialDelay` 倒计时休眠，`hasActed=false` 故**不算虚弱**；一触发段 Boss 生成即全部 push 进 `world.bosses`——延迟期也可被箭射中，第一只先死时 `world.bosses` 非空不会误判段完成）。同屏最多 **2 只 Boss**。

- **重锤 `hammer`**：`approach` 横纵向向玩家靠拢，进入 `windup` 时锁定 `(lockX = anchorX, lockZ = anchorZ)` 画红圈；`windup` 倒计时结束对圈内每个蓝兵造成 `boss.slamDamage * hammer.slamDamageMul` 真实伤害（高阶兵凭高 HP 可扛）后进 `recover`。`recover` 硬直期横向以 `chaseXSpeed * 1.25` 向 `anchorX` 追身便于输出。
- **冲撞 `charger`**：进入 `windup` 时锁定纵向车道中心 `lockX`（夹在路缘安全内）与 `lockZ = anchorZ`，显示纵向红道预警；`windup` 后进入 `active` 持续 `activeDuration` 秒，沿 `[lockZ - 1, lockZ - 1 + span]` 以 `speed` 做三角波往返冲撞，`boss.x = lockX`；按相位计数 `floor(elapsedActive / pulseInterval)` 结算冲撞脉冲伤害（大步长不漏脉冲），对横向处于 `|bx - lockX| ≤ width/2` 且纵向接近 Boss 本体的蓝兵扣血。玩家只需横移出红道即可躲开。
- **灼烧地板 `burn`（v0.5.0 单块 1/3 火带 + 固定伤害）**：进入 `windup` 瞬间锁定 `lockZ = anchorZ` 并**立即生成一块矩形预警火带**（`halfW/halfD` 矩形危害物，`warmup = windupDuration` 等于当前实际前摇、狂暴缩短前摇时同步缩短，`remaining = warmup + burn.duration`）：道路横向分 `burn.laneCount`（3）等份，用确定性 `world.rng()` 随机选第 `lane ∈ {0,1,2}` 份，`x = minX + (lane+0.5)*laneW`、`halfW = laneW/2`（宽恰为路面 1/3）、`z = lockZ`、`halfD = zoneDepth/2`。`warmup > 0` 期间地面画琥珀色预警框且**不扣血不推进 tickTimer**；`warmup` 归零后点燃（净燃烧 `duration` 秒），每 `tickInterval` 秒对火带内蓝兵扣**固定快照伤害 `h.damage = slamDamage * burn.damageMul`**（**不再按最大生命百分比扣血**——高阶兵凭 HP 上限明显更抗烧，1 阶兵更怕火）。每次生成新火带会先移除场上全部旧 `burn` 危害物，**全场任意时刻最多 1 块火带**（另外 2/3 路面永远无火，也不存在跨轮相位错开叠伤）。随后 Boss 进入独立较长的 `burn.recover` 恢复。手动测试直接置 `windup`（`phaseCount=0`）结束时兜底立即生成无预热火带。
- **冻结控制 `freeze`**：`windup` 后撒布 `patchCount` 个冰面圆盘（`kind:'freeze'`，受 `freeze.maxCoverage` 上限保护，持续 `duration` 秒）：冰面本身**不直接扣血**，站在冰面上的蓝兵射速乘 `freeze.shootRateMul`、锚点横移乘 `freeze.moveMul`，离开冰面立即恢复。
- **落石 `meteor`（v0.5.0 锁点轰炸 + 整数波数 + 同帧防爆叠）**：`windup` 锁定 `lockX = anchorX`、`lockZ = anchorZ` 后进入 `active`：当 `elapsedActive + 1e-9 >= phaseCount * interval` 且 `phaseCount < waveCount` 时发射对应波（显式整数波数 `waveCount`、每波 `perWave` 颗，消除浮点除法波数误差），`active` 结束后进入独立 `meteor.recover` 而非公共恢复。每颗落石横向围绕 **`boss.lockX`（前摇锁定位置，不再取实时 `anchorX`）** 在 `spreadX` 内散布、纵向围绕 `lockZ` 在 `spreadZ` 内散布——玩家横移离开锁定轰炸区即可躲开整轮。每颗地面预警圆盘外圈固定半径、内圈深红圆盘随 `1 - remaining/fallTime` 放大直至爆炸；倒计时 `fallTime` 归零时对 `radius` 内蓝兵扣快照固定伤害 `slamDamage * meteor.damageMul`，**同一帧到期的多颗重叠落石对同一蓝兵只结算一次最大伤害**，当帧死亡数归属到对应爆炸并发 `meteorBurst` 事件。
- **虚弱输出窗口（`hasActed` + `recoverDamageMul`）**：Boss 完成前摇出招后的 `recover`（`state === 'recover' && hasActed`）为虚弱期，蓝箭命中时有效伤害乘 `boss.recoverDamageMul`；渲染对虚弱 Boss 身体材质 `emissive` 给金色发光（受击白闪优先），HUD 单 Boss 显示「虚弱!」、双 Boss 有任一只虚弱时显示「双 Boss·虚弱窗口」，初始延迟休眠显示「准备中」。Boss 入场血量还会按 `spawnSegmentBosses` 时刻的 `world.getTheoreticalDps()` 与段 `expectedDps` 做有限幅软校准（见 `balance.md` 5.3）。
- **组合黑名单与精选连招权重**：生成双 Boss 的第 2 只时走 `pickSecondBossKind`：`!curve.allowSameKindPair` 时同种候选权重置 0；两只均属于 `curve.bossDenialKinds` 且总数超过 `curve.maxDenialBossesPerSegment` 时该区域压制候选权重置 0；其余候选乘 `curve.bossPairWeightMul[bossPairKey(a,b)]`（默认 `'freeze+hammer'` 权重 ×4 等）。普通双 Boss 段、`elite` 段、关底与无尽双 Boss 段统一生效，模拟层 FSM 本身仍支持任意两两组合（互斥令牌不变量对 10 种配对均成立）。
- **高压互斥令牌（双 Boss 轮流高压出手）**：任意时刻最多 **1 只** Boss 处于 `windup` 或 `active`。`boss.ts` 在 `approach → windup` 转换前检查本帧是否已有其它 Boss 高压中（含本帧前面已转换的 Boss，局部 `busy` 立即置位）；不满足时保持 `approach` 等待。`windup → active` **不再二次检查**（令牌在进入 `windup` 时已锁定），避免与冲撞/落石状态机死锁。
- **狂暴计时**：Boss 存活超过 `boss.enrageSeconds` 后新一次 `windup` 时长缩短（`windupDuration` 乘 `enrageWindupFactor`），杜绝无限拉锯平局。
- **持续红兵增援**：每只 Boss 携带各自 `reinforceBudget`（生成器把该段 `reinforceTotal` 按份额精确分摊到各只 Boss 上）与 `reinforceTimer`，每 `reinforceInterval` 秒刷一组近战红兵（默认兵种 `melee` 预算守恒）追击玩家，受 `redSlotCap` 约束。
- **真实击杀计数**：Boss 死亡在 `combat.ts` 的 `cleanupDeadBosses` 中逐只从 `world.bosses` 移除、`bossesKilled++` 并发 `bossDie` 事件；`segments.ts` 不重复加数。

## 7. 四类段模板与统一段状态机

`SegmentDef` 定稿字段：`{ kind, index, zStart, endZ, bossTriggerZ, playerHoldZ, gates, pillars, mobs, bosses, slamDamage, expectedDps? }`（`expectedDps` 为生成时按曲线写入的参考理论 DPS，供入场软校准使用；手写测试段缺省时不缩放）（不再有旧 `boss` 单对象字段）。

四类段模板（`SegmentKind = 'supply' | 'ambush' | 'boss' | 'elite'`）：

| 类型 | Boss | 门阵与奖励 | 红兵构成 |
|---|---|---|---|
| `supply` 补给丰收 | 无（`bosses: []`） | 抉择门排 +1（4 排紧凑）、乘法概率 `min(0.7, theme.mulChance + 0.15)`、更多弹种武器门、微门链 | 仅 1 组少量近战红兵（`redBudget * curve.supplyMobScale`），或极少 |
| `ambush` 多兵种伏击 | 无（`bosses: []`） | 较少抉择排（`choiceRowsPerSegment - 1`）+ 微门链 + 石柱 | 多兵种混编多组，总 mob 预算乘 `curve.ambushMobMul` |
| `boss` 常规首领 | 1 或 2 只（按主题 `singleBossChance` 抽） | 标准抉择排 + 微门链 + 武器门 | 普通 mob 组 + Boss 护卫 `escort` |
| `elite` 精英双首领 | 固定 2 只，HP 乘 `eliteBossHpMul`、增援乘 `eliteReinforceMul` | 标准抉择排 + 石柱守奖励 | 普通 mob 组 + 双份护卫预算分摊 |

统一段状态机（`src/sim/systems/segments.ts`，`segments.ts` 顶部通过 `world.ensureSegmentPlan(world.currentSegment)` 取段计划）：

1. `approach`：`anchorHoldZ = null`。
   - `seg.bosses.length > 0` 且 `anchorZ >= seg.bossTriggerZ`：调用 `spawnSegmentBosses` 把 `seg.bosses` **全部入列** `world.bosses` 并生成各自 `escort`（melee 兵种），置 `segmentPhase = 'boss'`、`anchorHoldZ = seg.playerHoldZ` 并夹 `anchorZ`。
   - `seg.bosses.length === 0`（非 Boss 段）且 `anchorZ >= seg.endZ`：调 `world.clearCombatField()`（**同时清空红兵、红矛 `enemyShotCount` 与全部地面 `hazards`**）→ 进入 `intermission`（`segmentTimer = segment.intermissionSeconds`、`anchorHoldZ = null`）。
2. `boss`：保持 `anchorHoldZ = seg.playerHoldZ` 停线；当 `world.bosses.length === 0`（所有段 Boss 已入列且全部阵亡）→ `clearCombatField()` 清干净；仅当 `world.runMode === 'levels'` 且 `currentSegment >= world.level.segments.length` 且 `blueCount > 0` 判 `victory` 并发 `gameOver(true)`；否则（**含无尽模式任意段**）进入 `intermission`，**并在蓝兵存活时调用 `offerTalents(world)` 发放三选一天赋选项**。
3. `intermission`：`anchorHoldZ = null` 继续自动前推，**只按 `segmentTimer -= dt` 倒数、不重复检查 `anchorZ` 过线**（防连跳段）；计时 `<= 0` 时 `currentSegment += 1`，通过 `world.ensureSegmentPlan(currentSegment)` 取/生成下一段计划，`world.loadSegmentContent(next)` 实例化下一段门/柱/`rkind` 红兵组，状态置回 `approach`。
4. 前后衔接安全间距：所有段长统一 `L = curve.segmentLength = curve.endlessSegmentLength`（参数值见 `levels.ts`），`bossTriggerZ = endZ = zStart + L - curve.bossEngageOffset`。不等式 `endZ + autoAdvanceSpeed * intermissionSeconds + 3 < 下一段 zStart + 12` 由测试锁定，保证整备前推后玩家仍在下一段首道门/柱**后方**，绝不漏刷到背后或连跳。镜头后沿按 `segment.despawnBehind` 回收旧门柱防内存/实例堆积。

## 7.5 局内三选一天赋构筑与护盾/减伤体系（v0.6.0）

### 触发、冻结与选择协议
- 纯数据字段在 `World`：`talentStacks`（各 id 层数）、`pendingTalentChoices`（待选 id 数组，0 或 `offerCount`（3）个，候选不足时取剩余全部唯一项）、`mods`（由 `computeRunModifiers` 算出的缓存修正器）、`blueShield` 与计时器字段；数值参数 SSOT 在 `src/config/talents.ts` 的 `TALENT_BALANCE` / `TALENT_DEFS`。
- **模拟层冻结**：`World.tick` 在 `phase !== 'playing'` 或 `pendingTalentChoices.length > 0` 时直接早退返回——世界时间 `time`、移动、战斗、危害物与段计时全部原地冻结，但 `phase` 仍为 `'playing'`。
- `world.chooseTalent(id)` → `chooseTalentInWorld`：仅当 `id` 在 `pendingTalentChoices` 中才成功（否则返回 false 状态不变）：层数 +1 → 重算 `mods` → 执行选卡即时效果（`field_medic` 全队回满、`shield_wall` 补满盾并置回盾计时满档、`supply` 立即按当前 E 比例 `spawnBlue` 补兵并回血）→ 清空 `pendingTalentChoices` 并发 `talentPicked` 事件。
- 抽卡 `rollTalentChoices`：候选为满足「未满级 + 前置 `requires` 已持有」的天赋定义；先按稀有度权重 `rarityWeights` 选桶再桶内均匀抽，桶空退全剩余池，取满 `offerCount` 个**互不相同 id**（用 `world.rng` 确定性 PRNG）。候选数 ≤ `offerCount` 时直接返回全部候选（因此全满级只剩 `supply` 时返回单张补给卡）。
- UI：`game.ts` 主循环每帧调用 `hud.syncTalentPicker(world)`，根据选项签名（id + 目标层数）去重渲染 `.ng-talent-overlay` 卡片（稀有度色边框、稀有度徽章、`[1]` 键位角标、层数进度与 `describeTalent` 效果文案）；卡片真实按钮点击调回调，键盘 `1/2/3`（含小键盘 `Numpad1..3`）经纯函数 `talentIndexFromKeyCode` 映射后走 `game.chooseTalentByIndex`。天赋打开时 `Esc/P` 不切换普通暂停避免多层状态冲突，`R` 可重开并清理弹窗。左上 `syncTalentSideWidgets` 绘制护盾进度条与已拿天赋胶囊（title 悬停显示当前层数描述）。

### 护盾、减伤与生命回复
- 统一入口 `systems/blueDamage.ts` 的 `damageBlue(world, b, rawDmg)`：`dmg = max(0, rawDmg) * mods.damageTakenMul`；若 `blueShield > 0`，护盾吸收 `min(blueShield, dmg * shieldAbsorbRatio)` 并清零 `shieldNoHitTimer`；剩余 `dmg` 扣到 `bhp[b]`。`boss.ts`（锤击圆、冲撞脉冲）、`hazards.ts`（火带与落石并集）、`enemyShots.ts`（红矛）与 `combat.ts`（近战）全部 6 处蓝兵扣血统一改走该入口。
- 护盾上限 `effectiveShieldMax = shieldEnabled ? basePoolFlat + blueEquivalent * shieldPoolPerE : 0`；`updateTalents(dt)` 每帧推进 `shieldNoHitTimer`，超过 `regenDelay` 后按 `maxShield * regenFractionPerSec * dt` 回盾（上限截断）。
- **破盾震波**：`damageBlue` 使 `blueShield` 从 >0 归零的瞬间同步触发 `triggerShieldBreakPulse`（冷却 `cooldown` 秒内不重复触发）：对 `anchor` 半径 `radius` 内红兵扣 `当前段 slamDamage * damageMulPerStack * stacks`、记录伤害与击杀（统一 `compactReds` 压紧、计 `redKilled`、发 `mobDie`），返还 `maxShield * refundRatio` 护盾并发 `shieldPulse` 事件。

### 射击、命中与触发特效接入（`combat.ts`）
- `updateBlueShooting` 分两遍：第一遍所有蓝兵先走冷却（`bcool` 递减乘 `effectiveAttackSpeed(world) = attackSpeedMul * (1 + frenzyCount * frenzyPerFrenzy)`，在冰面再乘 `iceShootFactor`）并发射**正中主直箭流**（单箭伤害乘 `mods.damageMul`、穿透数为弹种穿透 + `extraPierce`），标记本 tick 已发射模型；第二遍仅对已发射模型补发**精锐齐射**（tier ≥ `minTier` 额外平行箭）与**扇面散射**斜箭（`vx = sin(±j*angleStep)*speed, vz = cos(...)*speed`，伤害乘 `sideDamageRatio`）——池满 `arrow.maxActive` 时主箭永远优先。
- `movement.ts` 横移 `maxStep` 乘 `mods.moveSpeedMul` 且冰面因子用 `iceMoveFactor`（按 `iceResist` 抵消退速比例）。
- `updateArrows`：命中红兵/Boss 时先掷暴击（`world.rng() < mods.critChance` 则乘 `critMul`，`arrowHit` 事件带 `crit: true` 与 `value` 实际伤害供渲染金色跳字），并检查斩杀（目标 HP ≤ `maxHp * threshold` 时乘 `1 + damageMulPerStack * stacks`）；命中红兵后按概率触发**连锁闪电**（在目标周围 `radius` 内选最近 `baseTargets + stacks` 个未选红兵顺序链跳扣血，标记 `deadRedScratch` 但不递归触发闪电，逐跳发 `chainLightning` 线段事件）与**爆裂弹头**（半径内其它红兵受溅射并发 `blastBurst`）——红兵死亡统一在 `updateArrows` 末尾 `compactReds(deadRedScratch)` 压紧，与既有火溅射同机制。
- 战斗狂热在 `updateTalents` 用 `stats.redKilled` 差值追踪（天然覆盖箭杀、近战、溅射、闪电、破盾波所有击杀来源），击杀刷新 `frenzyTimer`，超时清零。

## 8. 六类关卡主题、兵种预算守恒与双模式规则

### 6 主题与可变段数（`src/config/levels.ts` 的 `LEVEL_THEMES`）

`themeForLevel(level)`：第 1 关固定 `themes[0]`（`intro`），`level ≥ 2` 返回 `themes[1 + ((level - 2) % (themes.length - 1))]`（即第 2–6 关依次对应其余 5 个主题且互不相同，第 7 关起循环但布局种子不同）。

1. `intro`「初阵试炼」：固定 `4` 段（`minSegments=maxSegments=4`），全部段 Boss 强制**单只重锤**（`bosses.length ≤ 1`），近战兵为主少量盾兵，武器池纯 `arrow`。
2. `shieldCharge`「铁盾冲锋」：盾兵与冲锋兵比例高，`ambush` 权重大，Boss 偏 `hammer/charger`，武器池 `['arrow','pierce']`，段数区间 `4..6`。
3. `frost`「冰原冻土」：`freeze` Boss 权重最高，冰面控制多，武器池 `['ice','arrow']`，段数 `4..6`。
4. `ember`「烈焰灼土」：`burn` Boss 权重最高，火池灼烧多，武器池 `['fire','pierce']`，段数 `4..6`。
5. `meteorVolley`「落石枪林」：`meteor` Boss 权重最高 + 投矛兵比例高，武器池 `['pierce','ice']`，段数 `4..6`。
6. `duo`「双雄争霸」：`elite` 段权重高、`singleBossChance` 低（双 Boss 多）、5 类 Boss 池均衡、全弹种武器池，段数 `5..7`，关底固定 `elite`；其余非教学关关底固定 `'boss'`。所有关最后一段必有 ≥1 Boss。

生成器关键规则（`src/sim/levelGen.ts` 的 `buildSegmentContent` 被关卡与无尽共用）：

- 布局随机流使用独立 `createRng(hashCombine(seed, salt))`，与 `world.rng` 战斗随机流隔离。
- 门阵：两列抉择列 `columnsX`（对称 ±值，不在 `x=0` 设免费列），左路 `microChainOffsetX` 微门链与链前低血小柱（第 1 关 `3` 血），另一侧高血柱（第 1 关 `799`）后守非互斥奖励门；所有门 `z` 落在段窗口内，石柱避开 Boss 停线交战区；武器门全部显式写 `projectileKind`（从主题 `weaponKinds` 池抽取）且 `value = curve.weaponGateValue`（恒 `1`）。
- **兵种预算守恒与 `hpMul` 整除**：非近战兵种（shield/rusher/thrower）先按主题 `redKindWeights` 用 `splitIntegerBudget`（最大余数法）分预算，再各自向下对齐到 `hpMul` 整数倍（`b - (b % hpMul)`），对齐舍去的全部余量加回 `melee`（`hpMul=1`）。因此 `Σ 各组 budget` 精确等于目标 mob 预算、每组 `budget % hpMul === 0`，运行时刷入 `redEquivalent` 精确守恒。每组建一个 `MobGroupDef`（写 `rkind` 与 `budget`），段加载时第 9 参把 `m.rkind` 传给 `spawnRedGroupBudget`。Boss 段的 `escortTotal` 用 `splitBossShares(escortTotal, n)` 整数精确分摊到各只 Boss 的 `escort`，各只 `reinforceBudget` 同理分摊 `reinforceTotal`（双 Boss 每轮合计增援预算守恒）。
- 第 2 只 Boss 设 `initialDelay = curve.secondBossDelay`，横向位置与第 1 只错开（如 `±3.2`）避免重叠；第 2 只类型经 `pickSecondBossKind` 过滤黑名单并应用精选连招权重。

### 双模式、种子与无尽规则

- **关卡挑战（`runMode = 'levels'`）**：`levelSeed(level)` 固定种子，同关重开布局、Boss 组合与门位完全一致可复盘；默认用 `levelSeed(level)`，显式传 `seed` 时用传入种子。胜利「下一关」进入 `currentLevel + 1`；`localStorage` 记录最高通关关卡。
- **无尽模式（`runMode = 'endless'`）**：菜单与「关卡挑战」并列切换；进入无尽时选关器隐藏、显示无尽说明与最佳纪录。每次开始与每次重开（六边形按钮或按 R）都在 UI/Game 层用 `generateRunSeed()` 生成**新的随机 uint32 种子**注入 `World`，`src/sim` 内不调用 `Math.random()`。
  - 初始兵力取 `curve.endlessInitialBlue`；段计划初始生成前两段，之后由 `World.ensureSegmentPlan(index)` 在数组不足时调用 `generateEndlessSegment(index, levelSeedValue, curve, config)` 连续补齐 push（不重复 push，`zStart` 严格按 `endlessSegmentLength` 等距连续）。
  - 段类型规则：第 1 段强制 `'ambush'`（开局有仗打但无 Boss 拦截）、第 2 段强制单 Boss `'boss'`（保护期），`index % curve.milestoneSegments === 0`（第 6、12、18… 段）强制 `'supply'` 补给段，其余段按无尽权重 `{ambush, boss, elite}` 抽取（`elite` 在 `index ≥ endlessEliteMinIndex` 才启用）。第 1–2 段 `kind !== 'elite'` 且 `bosses.length ≤ 1`；后续 Boss 段单/双按随段数递减的单 Boss 概率曲线抽取（带下限），`elite` 固定双 Boss。
  - Boss 类型权重参考主题随段号按 `themeSpanSegments` 漂移轮换，让无尽每隔几段换环境风格。
  - **无尽永不判 `victory`**，只有蓝兵全灭 `blueCount <= 0` 判 `defeat`。HUD 显示 `无尽 · 第 s 段 · Boss N`。
  - **最佳纪录**：`localStorage` 键 `ngl:endlessBestSegment` 与 `ngl:endlessBestBossKills`；只在主循环 `mode` 从 `playing` 跳变为 `over` 且 `world.phase === 'defeat' && runMode === 'endless'` 时更新一次（`nextEndlessBest` 各项取 max 后 `saveEndlessBest` 写入），破纪录时结算行尾显示 `[新纪录]`，失败文案显示坚持段数、击杀 Boss 数、用时和「点六边形换一局新随机 · 或按 R」，「下一关」按钮在无尽隐藏。

## 9. 界面与视听

- 菜单：标题下「关卡挑战 / 无尽模式」双按钮（选中态 `.active` 蓝底白字）、选关器（无尽隐藏）、关卡模式主题名预览小字与最高通关提示、无尽模式最佳纪录卡；三条操作提示卡（横向选门、直线箭与弹种、躲危险区）。
- 左上卡片：一级兵当量兵力（K/M/B 格式化）、关卡模式 `第 L 关 · 段 s/S`（无尽 `无尽 · 第 s 段 · Boss N`）、`整备中` 后缀、模型槽位/上限与当前弹种名 `Lv.w`。
- 右上数值面板：理论 DPS（含装备与当前弹种乘区）、近 3 秒实测 DPS、Boss 状态与总血（双 Boss 显示 `双 Boss · 总血`），展开详情含吃门增益、近战/锤击损失、火冰落石飞矛损失（`hazardLostPower`）、击杀红兵与 FPS。
- 内置「图鉴与新手教程」面板：主菜单提供入口按钮，右上工具栏常驻「玩法说明」按钮，覆盖层 `ng-guide-overlay` 以最高层级叠在菜单/暂停/结算面板之上。四个页签分别为**新手教程**（操作、面板读法、选门临界、合成与 Boss 规则、双模式与进阶技巧）、**我方单位**（弓手、守恒升阶、武器等级与四弹种、发射快照与绕柱跟随）、**敌方单位**（四兵种与红矛掩体、合并与减速识别、五类 Boss 机制与打法）、**中立单位**（加乘门、互斥与微门链、四色武器门规则、石柱双向阻挡与绕行）。条目内容数据集中在 `src/ui/guideData.ts` 的 `buildGuideTabs(cfg, curve)` 纯函数中，通过插值实时读取 `BALANCE` 与 `LEVEL_CURVE` 数值（带自动化单测校验四页签完整性、无 undefined/NaN 与改参同步）。交互规则：战斗中打开自动 `pause()`，图鉴打开期间拦截 `R`/`P` 快捷键，`Esc` 或关闭按钮只关闭图鉴；从战斗自动暂停打开时关闭图鉴后仍停留在暂停菜单，由玩家确认「继续战斗」后恢复。
- 粒子与表现：弹种命中 `arrowHit` 按弹种颜色生成粒子、落石爆炸 `meteorBurst` 发爆炸粒子；预警红圈、冲撞红道、火池/冰面/落石预警圆盘各自池化渲染，不每帧新建几何体。
