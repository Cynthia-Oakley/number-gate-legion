# 《数字门军团》v0.3.0 设计稿：多 Boss 与五类首领、多兵种与弹种、流程随机、无尽模式与弹幕特效

- 状态：已并入建造者审查结论（技术口径全部闭合），待维护者批准开工
- 日期：2027-01-01
- 目标版本：`v0.3.0`（玩法多样化大版本，minor bump）
- 现行规则落地后同步 SSOT 文档：`docs/design.md`、`docs/balance.md`、`docs/architecture.md`（数值参数只写 `src/config/`，文档不维护第二份手抄参数表）

## 1. 背景与维护者已拍板的边界

维护者指出 v0.2.0 关卡只是数值同乘常数、玩法无差异；局内固定“清兵 → 1 Boss”四段循环；小兵与子弹外观单一；随机只用在数值而没用在结构；缺少无尽模式。

已拍板边界（不可由实现者改动）：
1. **Boss 池 5 种**：原有重锤 `hammer` + **冲撞 `charger`、灼烧地板 `burn`、冻结控制 `freeze`、弹幕/落石 `meteor`**。
2. **同屏 Boss 最多 2 只**（Boss 战随机 1 只或 2 只组合，双 Boss 为上限）。
3. **关卡模式固定关卡种子可复盘**（第 N 关每次重打一致）；**无尽模式每次开局/重开随机新种子**。
4. **弹种装备门 + 兵阶配色 + 3 种敌方新兵种（盾兵 `shield`、冲锋兵 `rusher`、投矛兵 `thrower`）**。
5. **无尽模式**与关卡模式在菜单并列切换进入。
- 操作约束保持不变：纯左右移动（只消费 `dx`）、自动前推（纵向输入 `dz` 忽略）、直线向前平行射箭不索敌；任何新 Boss 技能与敌方兵种都必须可靠地靠横向走位应对。

## 2. 方案选型与权衡（Approaches）

- **Boss 多类型（选定 A）**：统一 `BossState` + `kind: BossKind` 字段 + 共享 `approach / windup / active / recover` 骨架，分支处理各类型细节；地面持续/延迟效果统一进 `world.hazards` 数组（火池/冰面/落石共用生命周期池）。备选（多态子类继承）不符合现有对象数组轻架构，舍弃。
- **敌方多兵种（选定 A）**：红兵 SoA 增 `rkind: Uint8Array` 与 `rslow: Float32Array`（寒冰减速剩余秒数），渲染拆 **4 个 `InstancedMesh`**（近战、盾兵、冲锋兵、投矛兵各一套专属几何拼装），只多 3 个 draw call；敌方远程投射物用独立 SoA 红色投射物池直线飞行不追踪。
- **多 Boss 可躲性保障**：采用**高压动作互斥令牌**（同时最多 1 只 Boss 处于 `windup` 或 `active`）+ 地面火/冰覆盖率上限，保证 2 Boss 轮番压上且持续地形叠加制造组合走位，而不出现无解双圈同时锁死。

## 3. 数据结构、兵/弹种参数与守恒口径

### 3.1 枚举与字段
- `export type BossKind = 'hammer' | 'charger' | 'burn' | 'freeze' | 'meteor';`
- `export const RED_KIND = { melee: 0, shield: 1, rusher: 2, thrower: 3 } as const;` `export type RedKindCode = 0 | 1 | 2 | 3;`
- `export type ProjectileKind = 'arrow' | 'fire' | 'ice' | 'pierce';` 及 `PROJECTILE_CODE: Record<ProjectileKind, number>`（`arrow:0, fire:1, ice:2, pierce:3`）与反向映射。
- `export type SegmentKind = 'supply' | 'ambush' | 'boss' | 'elite';`
- `export type RunMode = 'levels' | 'endless';`

`BossState`：
- 保留共有字段 `id, x, z, hp, maxHp, wave, timer, lockX, lockZ, slamDamage, elapsed, reinforceTimer, reinforceBudget`；
- `state: 'approach' | 'windup' | 'active' | 'recover'`（`active` 用于冲撞 Boss 的往返冲撞期与 meteor Boss 的多波发射期；hammer/burn/freeze 为 `windup` 到点直接结算进 `recover`）；
- `kind: BossKind`、`phaseCount: number`（技能内部波次/趟数计数）、`reinforceBudget`（本只 Boss 分摊到的单次增援预算，0 表示不刷）。

`SegmentDef`：
- 新增 `kind: SegmentKind`、`endZ: number`（无 Boss 段完成里程线，有 Boss 段等于 `bossTriggerZ`）、`bosses: BossSpawnDef[]`（替代旧单一 `boss` 字段；无 Boss 段为空数组 `[]`）；保留 `index, zStart, bossTriggerZ, playerHoldZ, gates, pillars, mobs, slamDamage`。
- `BossSpawnDef`：`{ kind: BossKind; x: number; z: number; hp: number; escort: number; reinforceBudget: number; initialDelay?: number }`。

`MobGroupDef`：新增 `rkind?: RedKindCode`（缺省按 `RED_KIND.melee`）。

`World` 新增/调整字段：
- 红兵：`readonly rkind: Uint8Array`、`readonly rslow: Float32Array`（全部纳入 `compactReds` 与 `squad.ts` 收集/写回）。
- 敌方投射物（SoA）：`ex, ez, evx, evz, eage, edmg`（Float32Array）与 `enemyShotCount`（容量 `limits.maxEnemyShots` 默认 `400`，预分配带安全余量），压缩用 `compactEnemyShots(dead)`。
- 地面区域：`readonly hazards: HazardState[]` 与 `nextHazardId` 自增；`HazardState = { id, kind: 'burn'|'freeze'|'meteor', x, z, radius, remaining, tickTimer }`。
- 弹种与箭：`weaponKind: ProjectileKind = 'arrow'`（默认普通弓）；箭新增 `akind: Uint8Array`（存弹种编码）与 `atier: Uint16Array`（存发射者兵阶）与 `apierce: Uint8Array`（剩余可穿透目标数），全部纳入 `compactArrows`。
- `World` 持久化存储：`readonly curve: LevelCurveConfig`、`readonly runMode: RunMode`、`readonly theme?: LevelTheme`（关卡模式存本关主题方便预览/调试，非必需字段可空）——修正如实审查指出的“构造函数局部 `curve` 未存到类字段”问题。
- `bossesKilled`：沿用 `World` 顶层字段 `bossesKilled`（不另建 `stats.bossKills`）。**真实击杀计数在 `combat.ts` 的 `cleanupDeadBosses` 里每移除一只 HP≤0 Boss 执行 `world.bossesKilled++`**，`segments.ts` 不再按段手工固定加数（修掉双 Boss 段只记 1 的口径错误）。
- `stats` 新增：`hazardLostPower: number`（地形/落石致死蓝兵当量，与 `powerLostSlam` 同口径累加 `K^(btier-1)`）与 `hazardLostCount: number`（致死槽位数）。`slamLost/powerLostSlam` 继续只统计重锤 `hammer` 锤击伤害导致的损失（Boss 技能若调用统一扣血函数可按来源区分：hammer 锤击与 meteor 落石分别计——**简化统一口径**：重锤 `slam` 保持计 `slamLost/powerLostSlam`；火池、冰面相关的后续击杀若有伤害为火池计入 `hazardLostPower/Count`，落石 meteor 爆炸击杀计入 `hazardLostPower/Count`；冲撞脉冲击杀计入 `slamLost` 还是 hazard？定为**冲撞脉冲也计入 `slamLost/powerLostSlam` 视为 Boss 技能冲撞伤害**，文档明确写清归类）。**所有 Boss/hazard 扣蓝兵血绝不调用 `recordDamage()`**（`recordDamage` 只统计蓝方对敌方造成的输出 DPS）。

### 3.2 红兵兵种属性与预算守恒（整数 `hpMul` 保证严格守恒）
兵种数值参数在 `BALANCE.redKinds`：
- `melee`：`hpMul = 1`、`speedMul = 1`、`damageMul = 1`、`arrowTakenMul = 1`。
- `shield`（盾兵）：`hpMul = 2`（正整数！）、`speedMul = 0.72`、`damageMul = 0.9`、`arrowTakenMul = 0.55`（箭从正面打盾兵伤害乘 0.55；蓝兵近战反击不受盾减伤）。
- `rusher`（冲锋兵）：`hpMul = 1`、`speedMul = 2.2`（激活追踪时倍率；驻守未激活不加速）、`damageMul = 1.2`、`arrowTakenMul = 1`。
- `thrower`（投矛兵）：`hpMul = 1`、`speedMul = 0.85`、`damageMul = 1`（不使用）、`arrowTakenMul = 1`，外加 `throwerStopRange = 22`、`throwerRetreatDist = 9`、`throwerRetreatSpeedMul = 0.8`、`throwInterval = 2.4s`、`throwRange = 26`。

最大生命与预算守恒：
- `maxRedHp(tier, rkind, cfg) = cfg.red.baseHp * hpMul(rkind) * tierFactor(tier, K)`。
- `spawnRedGroupBudget(world, cx, cz, budget, rkind, cols, spacing, activationRange, engaged)`：先算该兵种可承载的 tier 当量预算 `tierBudget = Math.floor(budget / hpMul(rkind))`（余数由生成器层保证为 0，见下），再对 `tierBudget` 调 `distributeBudgetCanonical` 拆成各 tier 个数，生成 `rtier = part.tier`、`rkind = 指定兵种`、`rmaxhp = maxRedHp(...)`、`rhp = rmaxhp` 的兵；若合并超上限按同 `(rkind, tier)` 桶守恒合并。因为 `budget` 总能被 `hpMul` 整除（生成器保证），**无损生成后的红兵当量 `redEquivalent(world) = Σ tierFactor(rtier[i]) * hpMul(rkind[i])` 精确等于累计投入的 `budget`**（跨组、合并后均严格守恒，测试锁定！）。
- **生成器整除对齐规则**：`levelGen` 用 `splitIntegerBudget` 切分各兵种预算后，除 `melee` 组外每组预算向下取整到该组 `hpMul` 的倍数，所有被舍去的零头全部累加到最后一个 `melee` 组的预算上，保证：`每组预算 % hpMul === 0` 且 `Σ 各组预算 === 目标总预算` 精确成立。生成器预算守恒测试断言 `sum(budget) === totalBudget` 且刷出后（未战斗前）`redEquivalent` 精确相等。
- Boss 护卫 `escort` 与 Boss 战增援 `reinforceBudget` 的刷兵统一默认用 `melee` 兵种（`hpMul=1`），不与普通 mob 组主题兵种混合。

合并规则（`squad.ts` 红兵桶）：
- `RedUnitRecord` 同样引入 `count: number` 权重字段与蓝兵一致的 base-K 进位算术压缩（杜绝逐单位循环），桶键改为复合键 `key = rkind * 1024 + tier`（不同兵种、不同 tier 绝不合并到一起！）。
- 同桶 `K` 合 1 时：新 `hpRatio` 按各记录 `count` 加权平均；新 `rslow` 取参与者最大值（合并保留减速效果，不悄悄清零也不凭空延长超上限——取最大值即可）；兵种 `rkind` 与 `tier+1` 由桶键决定；写回按 `count` 展开且总槽位数 ≤ `redSlotCap`。`rslow` 在 `compactReds` 同步压紧。
- `rslow` 与寒冰效果：红兵 `rslow > 0` 时移动速度乘 `ice.slowMul`（默认 `0.4`），近战冷却 `rcool` 递减速度乘 `iceSlowMeleeMul`（默认 `0.5`），每 tick `rslow` 递减 `dt`（到 ≤0 恢复全速）。

### 3.3 弹种与武器门规则
`GateDef` 增加可选 `projectileKind?: ProjectileKind`：
- 缺省 `undefined` 的武器门吃到时**只升 `weaponLevel` 不改变当前弹种**；显式给了 `projectileKind` 的武器门吃到时 `weaponLevel += value` 并把 `world.weaponKind` 设为该弹种（切弹种不丢武器等级）。生成器为武器池生成的每扇武器门都显式写 `projectileKind`（普通弓门写 `'arrow'`）。
- `gateLabel(g)` 对武器门按弹种给标签：`arrow → 弓+N`、`fire → 烈焰+N`、`ice → 寒冰+N`、`pierce → 穿透+N`（缺省按 `弓+N`）；渲染牌体颜色分别对应蓝青、橙红、冰蓝、紫金色（视觉外观与标签一致）。
- 在飞箭归属锁定：发射瞬间把当前 `world.weaponKind` 编码写入 `akind[k]`、射手兵阶写入 `atier[k]`、剩余穿透次数写入 `apierce[k]`（非穿透弹写 `0` 或 `1` 约定：非穿透弹写 `0` 表示命中 1 个即消失；穿透弹写 `pierce.pierceMaxTargets - 1` 表示额外可再穿过的目标数）。之后吃到新武器门只影响后续发射的箭，已飞出的箭按各自 `akind/atier` 结算与上色。
- 各弹种命中效果（参数在 `BALANCE.weaponKinds`）：
  - `arrow`：对主目标造成 `admg` 伤害即消失（非穿透）。
  - `fire`：主目标吃 `admg`（发射时 `admg` 已乘 `fire.damageMul`，默认 `0.95`）一次；若主目标是红兵，额外对主目标周围 `splashRadius`（默认 `2.2`）内**其它**存活红兵造成 `admg * splashRatio`（默认 `0.45`）溅射伤害（主目标绝不再吃自己的溅射；溅射伤害计入 `recordDamage` 蓝方输出统计与 `redKilled` 回收；溅射不触发连锁溅射）。箭本体随后消失。
  - `ice`：主目标吃 `admg`（发射时乘 `ice.damageMul` 默认 `0.85`），若主目标是红兵设其 `rslow = ice.slowDuration`（默认 `1.8s`）；箭消失。
  - `pierce`：单箭伤害 `admg` 已乘 `pierce.damageMul`（默认 `1.15`）；可命中红兵、Boss、石柱，**每命中任一目标消耗 1 点穿透名额**（Boss 算 1、石柱也算 1）；消耗后若 `apierce > 0`：把 `apierce--`，并将箭位置沿飞行方向推到目标背面之外（红兵/Boss 圆推出 `hitRadius*2 + 0.06`，石柱按 AABB 深度 `depth + 0.1` 推出背面），**本 tick 该箭不再做第二次求交**，下一 tick 从目标后方继续直飞；若 `apierce === 0`（或未穿透）则命中后正常回收消失。同一支箭物理上不会重复命中同一目标。
- `arrowHit` 事件：每次蓝箭命中目标产生轻量事件或合并计数——为避免高火力下事件爆量，规定 `arrowHit` 事件带 `{ type: 'arrowHit'; x: number; z: number; kind: ProjectileKind }` 但**每 tick 最多发前 12 条**（渲染火花足够密集且无事件风暴）。

### 3.4 地面区域 `hazards` 与敌方投射物细节
- `limits` 增加 `maxHazards`（默认 `48`）。新增 hazard 时若池已满，淘汰数组中最早（下标最小）的 hazard。
- `burn`：`remaining` 初值 `burnDuration`；`tickTimer` 初值 `burnTickInterval`（**首跳在间隔后，不生成瞬烫**）；每 `tickTimer <= 0` 重置为 `burnTickInterval` 并对圆内每个蓝兵扣 `burnDamage`（来源参数），若有蓝兵死亡逐个发 `mobDie { faction:'blue' }` 事件并累计 `hazardLostPower/Count`、压缩蓝槽；多片火池重叠时各火池独立计时各扣各的（重叠交集更痛，玩家自然绕开）。`remaining <= 0` 移除。
- `freeze`：`remaining` 初值 `freezeDuration`，到点移除；存在期间不做伤害事件，仅在 `movement` 和 `combat` 查询某位置是否在任一 freeze 圆内：锚点在冰内则当次横向移动步长乘 `freezeMoveMul`（默认 `0.65`）；蓝兵槽位在冰内则 `bcool` 每 tick 递减量乘 `freezeShootRateMul`（默认 `0.35`）——离开冰面即刻恢复正常速率。查询用轻量循环（hazards ≤ 48）或先过滤 freeze 列表，开销可忽略。
- `meteor`：`remaining` 为落地倒计时（初值 `meteorFallTime`），每 tick 减 `dt`；到 `<= 0` 时爆炸：对圆内蓝兵扣 `meteorDamage`，统计死亡进 `hazardLostPower/Count`、发 `mobDie` 蓝兵事件并**发出 `{ type: 'meteorBurst'; x, z, radius, killed }` 事件**供渲染爆点与音效，然后移除该 hazard。
- `clearCombatField(world)`（在 `World` 或 `segments.ts` 导出纯函数并在段完成处统一调用）：同时把 `redCount = 0`（用 `compactReds` 全清或直接清零并重置计数器一致状态——提供 `world.clearReds()` 已置 `redCount=0`，此处一并 `world.enemyShotCount = 0`、`world.hazards.length = 0`），杜绝 Boss 死后整备期被残留红矛或火池阴死。
- 敌方投射物（`enemyShots`）：
  - 投矛兵发射时解算方向：瞄准玩家锚点附近的蓝兵目标（取最近一只存活蓝兵位置，或锚点 `(anchorX, anchorZ)` 作为基准加小确定性散布）发射，方向向量归一化后乘 `enemyShotSpeed`（默认 `15` 世界单位/秒），写入 `ex/ez/evx/evz/eage=0`，单矛伤害快照 `edmg = red.enemyShotDamageBase * tierFactor(rtier, K)`（`enemyShotDamageBase` 在 `BALANCE.red` 配置，默认如 `2.5`，随 tier 缩放保证高段不抛光）。
  - 每 tick 更新：线段 `(x0,z0)→(x1,z1)` 先对存活石柱 AABB 求交（红矛撞石柱被挡住消失，不扣石柱 HP——石柱是玩家躲红矛的掩体！），再对蓝兵圆（`enemyShotHitRadius` 默认 `0.35`）求交，取**交点参数 `t` 最小**的最早命中结算：命中蓝兵扣 `edmg` 真实伤害并消失（不发蓝方 DPS，死亡计入 `meleeLost/powerLostMelee` 还是 hazard？定为计入 `stats.meleeLost/powerLostMelee` 并注明远程投射物减员归“战斗接触损失”，或更清晰归 `hazardLost`？选定归入 **`hazardLostPower/Count` 并改 HUD 标签为「陷阱/飞矛损失」**——更合理不让近战统计虚高！写文档统一）。无命中则 `age += dt`，超过 `enemyShotLife`（默认 `3.0s`）回收。满池时新投掷请求直接丢弃（不挤掉在飞矛）。

## 4. Boss 状态机、五类行为与互斥令牌

### 4.1 触发与令牌（统一规则）
- `updateBosses(dt, world)` 开始时计算局部变量 `let highPressureBusy = world.bosses.some(b => b.state === 'windup' || b.state === 'active')`。
- 每只存活 Boss 每 tick：`boss.elapsed += dt`；增援计时 `reinforceTimer` 递减（注意：`reinforceBudget === 0` 的 Boss 不刷增援，只重置计时器或不减均可，统一不减避免无意义计数）。
- **`approach` 分支（5 类 Boss 共用的进入 `windup` 判据）**：横向以 `chaseXSpeed` 向 `world.anchorX` 靠拢、纵向朝 `min(boss.z, anchorZ + standoffDist)` 逼近（受存活石柱推出），随后**若 `!highPressureBusy` 且 `Math.abs(boss.z - world.anchorZ) <= bossTriggerDist`（`bossTriggerDist` 为配置项，默认同 `slamTriggerDist` 12.5）则触发进入 `windup`，并立即把局部 `highPressureBusy = true`**（保证同一 tick 内后遍历到的另一只 `approach` Boss 也不会跟着进 `windup`）。burn/freeze/charger/meteor 与 hammer 全部走这一条统一触发距离与距离公式，不会出现某类型永远触发不了的问题。
- **`windup` → `active` 或 `recover` 不再二次检查令牌**：已在 `windup` 的 Boss 按自己倒计时推进到底后直接转 `active`（charger/meteor）或结算后转 `recover`（hammer/burn/freeze），杜绝两个同 tick 状态交错导致的卡死。由此可单测严格断言：**任意时刻 `world.bosses.filter(b => b.state === 'windup' || b.state === 'active').length <= 1`**。
- 狂暴计时 `boss.elapsed >= bcfg.enrageSeconds` 后：新一次 `windup` 的前摇时长统一乘 `enrageWindupFactor`（对 5 类 Boss 的 `windup` 都生效；`active` 时长不缩）。
- `recover`：通用硬直倒计时（`recover` 秒，或 `initialDelay` 注入时初始 `timer` 更长），横向向 `anchorX` 以 `chaseXSpeed * 1.25` 靠拢，倒计时结束回 `approach`。

### 4.2 各 `kind` 细节（所有系数在 `BALANCE.bossKinds`）
1. **`hammer`（重锤）**：沿用现有逻辑：`windup` 锁 `(anchorX, anchorZ)`，`timer` 到 0 对圆半径 `slamRadius` 内蓝兵扣 `boss.slamDamage`，统计 `slamLost/powerLostSlam` 并发 `slam` 事件（`state` 转 `recover`）。
2. **`charger`（冲撞）**：
   - `windup`（时长 `chargerWindup` 默认 `1.05s`，可被狂暴缩短）：锁定 `lockX = clamp(anchorX, minX + chargeMargin, maxX - chargeMargin)` 与 `lockZ = anchorZ`（锁点时不准改）。预警为纵向红道，渲染区间固定为 `z ∈ [lockZ - chargeBackPad(3), lockZ + chargeSpan(19) + chargeFrontPad(2)]`、横向宽 `chargeWidth`（默认 `3.2`）。
   - `active`（时长 `chargeDuration` 默认 `2.4s`）：`elapsedActive = chargeDuration - boss.timer`。纵向位置用三角波纯函数：在 `[lockZ - 1, lockZ + chargeSpan]` 区间内按速度 `chargeSpeed`（默认 `26`）往返折返（用 `period = 2 * span / chargeSpeed`，`phase = (elapsedActive + initialPhaseOffset) % period` 三角波计算 `boss.z`；`initialPhaseOffset` 取 0，固定 `lockX` 不动）。`boss.timer` 每次过 `chargePulseInterval`（默认 `0.25s`）用累计脉冲计时（可借助 `phaseCount` 或把 `timer` 单独倒数并用另一个字段？避免字段混用：用 `phaseCount` 记录已结算脉冲序号，理论脉冲序号 `expectedPulse = floor(elapsedActive / chargePulseInterval)`，当 `expectedPulse > boss.phaseCount` 时触发一次脉冲并令 `boss.phaseCount = expectedPulse`——纯函数相位计数、与 tick 大小无关、不丢脉冲！推荐全用此法做周期脉冲）。脉冲对满足 `|bx - lockX| <= chargeWidth/2` 且 `|bz - boss.z| <= bodyRadius + 0.8` 的蓝兵扣 `boss.slamDamage * chargeDamageMul`（默认 `0.22`），死兵计 `slamLost/powerLostSlam` 并发 `mobDie` 蓝兵事件（不重复刷 slam 全屏特效，冲撞粒子可发一个轻量事件或不发）。`timer` 减到 0 进入 `recover`。
3. **`burn`（灼烧）**：
   - `windup`（`burnWindup` 默认 `0.65s`）锁 `lockX/lockZ`；结束生成 `burnPatchCount`（默认 `4`）个火池 hazards：每个火池用 `world.rng` 抽极角与距离（距 `(lockX, lockZ)` 距离 `2.8..8.0`），`x` 夹在 `[minX + burnRadius, maxX - burnRadius]`、`z` 夹在 `[lockZ - 4, lockZ + 8]`（火池 `radius = burnRadius` 默认 `3.0`）；与已有存活 burn 火池圆心距 `< radius * 1.2` 的候选重抽最多 8 次，放不下就少放；放置前估算当前所有 burn 火池圆面积总和不超过 `bounds` 宽度 × `burnWindowDepth(20)` × `maxBurnCoverage`（默认 `0.42`），超上限则停止继续生成。然后转 `recover`。
   - `burnDamage = boss.slamDamage * burnDamageMul`（默认 `0.18` 每跳）。
4. **`freeze`（冻结）**：
   - 同 burn 生成 `freezePatchCount`（默认 `5`）个 `kind:'freeze'` hazards（`radius = freezeRadius` 默认 `3.4`、`freezeDuration` 默认 `4.5s`），生成位置约束与面积上限 `maxFreezeCoverage`（默认 `0.45`，与火池分开各自独立上限）相同机制。冰面自身不扣血，减速参数见 3.4 节。转 `recover`。
5. **`meteor`（弹幕/落石）**：
   - `windup`（`meteorWindup` 默认 `0.4s`）锁 `lockX/lockZ` 后起手势；转 `active`（时长 `meteorActiveDuration` 默认 `2.0s`），用 `phaseCount` 波次序号记录已发射波数：理论应发射波数 `dueWaves = 1 + floor(elapsedActive / meteorInterval)`（`meteorInterval` 默认 `0.42s`），当 `dueWaves > phaseCount` 时发射 `(dueWaves - phaseCount)` 波（单 tick 最多补 2 波防积压），每波生成 `meteorPerWave`（默认 `4`）个 `kind:'meteor'` hazards：位置 `(clamp(anchorX + (rng()-0.5)*meteorSpreadX(12)), lockZ + (rng()-0.5)*meteorSpreadZ(8))`，`radius = meteorRadius`（默认 `2.1`），`remaining = meteorFallTime`（默认 `0.85s`）落地倒计时。`phaseCount` 更新为已发射波数。`active` 计时结束转 `recover`。
   - meteor 爆炸伤害 `meteorDamage = boss.slamDamage * meteorDamageMul`（默认 `0.5`）。

## 5. 多 Boss 生成公式、段计划与 `initialDelay`

### 5.1 Boss 血量与预算拆分公式
- 基础段 Boss 基准血 `base = bossHpFor(levelOrEndless, segmentIndex, ...)`（见第 6 节关卡/无尽曲线）。
- 单只 Boss HP：`round(base * bossKindHpMul[kind] * (bossCount === 2 ? dualBossHpMul : 1) * (isElite ? eliteBossHpMul : 1))`。配置初值：`bossKindHpMul` 全 `1`（仿真校准），`dualBossHpMul = 0.72`，`eliteBossHpMul = 1.2`。倍率只作为初值，由仿真胜率矩阵校准。
- `escort`（开局护卫总预算）与单轮总增援预算 `R`：**按 Boss 只数分摊、总和守恒不翻倍**（elite 段总护卫/增援可乘 `eliteReinforceMul` 如 `1.25` 后在配置里明示）：第 `i` 只（`i=0..n-1`）用整数分摊 `share_i`（前 `rem` 只各多 1 保证 `Σ share_i === 总预算` 精确成立），各自写进 `BossSpawnDef.escort` 和 `BossSpawnDef.reinforceBudget`。因此同屏 2 Boss 不会把红兵增援流翻倍冲爆，且玩家优先击杀一只后，场上增援流立即减少一半（集火减压力策略！）。
- Boss 生成（`segments.ts` `spawnSegmentBosses(world, seg)`）：
  - 在 `approach` 到达 `bossTriggerZ` 时，遍历 `seg.bosses` **一次性把全部 Boss 都 `push` 进 `world.bosses`**（绝不延迟到点再 push）。
  - `initialDelay` 的实现：若 `spawn.initialDelay > 0`，将该 Boss `state` 设为 `'recover'`、`timer = initialDelay`（休眠站桩在原地当靶子，正常被蓝兵箭射中扣血掉血，但 `recover` 期间不追人也不触发 windup；为避免它一上来就在 delay 里刷增援，`reinforceTimer` 初值设为 `max(bcfg.reinforceInterval, initialDelay + 1)`）。第 2 只 Boss 位置放在第一只 Boss 旁边偏移（如 `x` 错开 `±3.5` 但都在路面内），避免两只叠在同一个点。
  - 开局护卫 `escort` 按每只 Boss 携带的 `escort` 份额在该 Boss 附近用 `spawnRedGroupBudget(..., rkind: RED_KIND.melee)` 生成。段生成 Boss 同时把 `world.bosses` 数量恒保证 ≤ `bossCount`（`<= 2`）。
  - 段完成判据：`segmentPhase === 'boss'` 且 `world.bosses.length === 0`（所有段 Boss 已入列且全部死亡）→ 调 `clearCombatField` 清干净（红兵、红矛、hazards 全清）→ 末段（仅关卡模式）判 `victory`；无尽模式或关卡非末段进 `intermission`。

### 5.2 段类型与非 Boss 段状态机
`SegmentKind`：
- `'supply'`（补给丰收段，`bosses: []`）：多排 `groupId` 抉择门（行数与乘法门概率偏高）+ 微门链 + 较多弹种武器门，少量零散红兵（或不刷红兵让补给段纯粹——定：补给段只放 **0 或极少量 1 组小普通红兵**，参数在主题配置 `supplyMobScale` 默认 `0.15`）。无 Boss，`bossTriggerZ` 与 `endZ` 同普通段计算。
- `'ambush'`（多兵种伏击段，`bosses: []`）：多组不同 `rkind` 的红兵按主题 `redKindWeights` 拆组生成（每组单兵种 `rkind`）+ 少量加法门/武器门 + 低血小石柱/高血柱守奖励。无 Boss。
- `'boss'`（常规首领段，`bosses.length` 为 1 或 2）：按权重抽 1 只或 2 只（默认 `singleBossChance` 在主题配置，默认 `0.65`；无尽第 3 段后单独参数），Boss 类型按主题 `bossWeights` 抽（2 只时第二只按不同 kind 加权偏置 `distinctKindBias` 默认 `2.0`——不同 kind 权重乘 2，同 kind 不乘，可同种但少见）。
- `'elite'`（精英双首领段，`bosses.length = 2`）：固定 2 只 Boss，`isElite = true` 公式乘 `eliteBossHpMul` 与 `eliteReinforceMul`，路旁多放高血石柱守乘法门/武器大奖。

段 Z 坐标与非 Boss 段推进规则（关卡与无尽共用同一 `segments.ts` 逻辑）：
- 所有段固定段长 `L`（关卡模式用 `curve.segmentLength`，无尽模式用 `curve.endlessSegmentLength`），第 `s` 段 `zStart(s) = (s - 1) * L`；`bossTriggerZ = zStart + L - curve.bossEngageOffset`；`playerHoldZ = bossTriggerZ`；非 Boss 段 `endZ = bossTriggerZ`（与 Boss 段触发线同一里程位置！）。所有段内门/柱/怪的布局偏移都放在 `[zStart + 10, bossTriggerZ - 5]` 窗口内，保证不超段界。
- `segments.ts` 段状态机：
  - `approach`：`anchorHoldZ = null`。若本段 `seg.bosses.length > 0`：当 `anchorZ >= seg.bossTriggerZ` 时调用 `spawnSegmentBosses`、进入 `'boss'`、设 `anchorHoldZ = seg.playerHoldZ` 并夹 `anchorZ`。若本段 `seg.bosses.length === 0`（非 Boss 段）：当 `anchorZ >= seg.endZ` 时调 `clearCombatField(world)` 并进入 `'intermission'`（`segmentTimer = intermissionSeconds`）。**兜底防连跳**：进入 `intermission` 的触发只在 `approach` 分支，且每个段只触发一次状态迁移。
  - `boss`：保持 `anchorHoldZ = seg.playerHoldZ`；当 `world.bosses.length === 0` 时调 `clearCombatField(world)`：若为关卡模式最后一段 → `phase = 'victory'` 发 `gameOver(true)`；否则进入 `intermission`（`timer = intermissionSeconds`、`anchorHoldZ = null`）。**无尽模式永不进入 victory 分支**。
  - `intermission`：`anchorHoldZ = null`（自动前推继续，速度 `autoAdvanceSpeed`），只按 `segmentTimer -= dt` 倒数；`timer <= 0` 时 `currentSegment += 1`，调用 `ensureSegmentLoaded(world, currentSegment)` 加载下一段（关卡模式取 `level.segments[currentSegment - 1]`，无尽模式若该段尚未生成则用 `generateEndlessSegment` 生成并 push 到 `level.segments` 再实例化内容），状态置 `'approach'`。**切换条件只看计时器，不重复检查 `anchorZ` 过线**，保证绝不跳段。
- **前后衔接安全不等式（写进生成器测试）**：下一段 `zStart_next = zStart_cur + L`，首内容偏移最小 `minContentOffset`（默认 10），要求 `endZ_cur + autoAdvanceSpeed * intermissionSeconds + 3 < zStart_next + minContentOffset`——代入数值：`bossTriggerZ = zStart + 88`（若 L=110、bossEngageOffset=22），整备推进 `11 * 1.0 = 11` → 玩家在 `zStart + 99`；下一段 `zStart_next = zStart + 110`、首内容 ≥ `zStart + 120`，安全余量 21 单位！用统一 `segmentLength = 110`、`bossEngageOffset = 22`（同时重排门/链偏移使所有门柱都落在 `< bossTriggerZ - 5` 且 `< zStart + 10` 之后）保证该不等式在所有段类型成立，并由测试断言锁定。Boss 初始生成位置 `z = bossTriggerZ + bossStandoffSpawnDist`（默认 `14`）仍在玩家前方射程内。

## 6. 关卡主题、自相似缩放与无尽模式

### 6.1 关卡主题与曲线缩放
- `src/config/levels.ts` 定义 `LevelTheme` 与 `LEVEL_THEMES`（含 `id, name, description, segmentWeights: Record<SegmentKind, number>, bossWeights: Record<BossKind, number>, redKindWeights: Record<'melee'|'shield'|'rusher'|'thrower', number>, mulChance, weaponKinds: ProjectileKind[]`）：
  1. 第 1 关固定 `intro`「初阵试炼」：重锤为主（`bossWeights` 重锤占主导）、普通近战兵为主、门与石柱保留 `3` 血小柱与 `799` 高柱致敬构图，段数区间 `4..5`；**第 1 关所有 Boss 段最多 1 只 Boss（关底固定 1 只重锤）**，让第 1 关仍是可靠的新手教学关。
  2. 第 2 关 `shieldCharge`「铁盾冲锋」：`ambush` 权重高、`redKindWeights` 盾/冲占比高、`bossWeights` 偏 hammer/charger，段数区间 `4..6`。
  3. 第 3 关 `frost`「冰原冻土」：`freeze` Boss 权重最高，冰面控制多，武器池偏 `ice`/`arrow`，段数 `4..6`。
  4. 第 4 关 `ember`「烈焰灼土」：`burn` Boss 权重最高，火池灼烧多，武器池偏 `fire`/`pierce`，段数 `4..6`。
  5. 第 5 关 `meteorVolley`「落石枪林」：`meteor` Boss 权重最高 + 投矛兵比例高，武器池偏 `pierce`/`ice`（穿透清投矛），段数 `4..6`。
  6. 第 6 关 `duo`「双雄争霸」：`elite` 段权重高、双 Boss 概率高（`singleBossChance` 低如 `0.2`），Boss 全 5 池组合，段数 `5..6`。
  - 第 `lvl >= 2` 关主题 = `LEVEL_THEMES[1 + ((lvl - 2) % (LEVEL_THEMES.length - 1))]`（2–6 关各不相同，第 7 关起循环主题但段布局与组合由种子不同）。第 1 关固定用 `LEVEL_THEMES[0]`。
- **段数由种子抽取**：`segCount = minSegments + floor(rng() * (maxSegments - minSegments + 1))`（写入 `LevelConfig` 的 `segments.length` 即为实际段数）。生成器保证最后一段强制 `'boss'` 或 `'elite'`（带 Boss 决战收尾；第 1 关末段为单重锤 Boss）。
- 关卡模式数值缩放（保留跨关不崩、但主题与结构承担玩法差异）：
  - 第 `lvl` 关公共因子 `FL(lvl) = levelGrowth^(lvl-1)`，段因子 `FS(s) = segmentGrowth^(s-1)`：Boss 基础 HP、红兵当量总预算、增援基础预算、初始 `E0(lvl)`、石柱 HP 乘 `FL*FS`（与 v0.2 相同公式），`+N` 门面值只乘 `FL(lvl)`（不叠 `FS`），武器门 `value` 固定为 `curve.weaponGateValue`（默认 `1`，不按指数放大！）。

### 6.2 无尽模式生成与难度公式
- `generateEndlessSegment(index, baseSeed, curve, modeParams)`（纯函数，内部用独立 `createRng(hashCombine(baseSeed, index))` 布局种子流，**不消耗 `world.rng` 战斗随机流**）：
  - `zStart = (index - 1) * curve.endlessSegmentLength`（`endlessSegmentLength` 默认与 `segmentLength` 相同或独立配置，统一为 `110`），`bossTriggerZ`/`endZ`/`playerHoldZ` 同 5.2 公式。
  - **缩放因子**：只乘 `ES = endlessGrowth^(index - 1)`（独立参数 `endlessGrowth` 如 `1.26` 初值由仿真校准，**不叠 `segmentGrowth` 也不叠 `levelGrowth`**）：Boss 基础 HP、红兵总预算、增援基础预算、石柱 HP 乘 `ES`；`+N` 门面值乘 `ES`（`+N` 线性增长保证补给跟得上线性当量，因为 `×m` 在无尽中也存在——具体 `+N` 是否随 `ES` 线性缩放由仿真校准：为避免乘区滚爆，`+N` 在无尽中也只乘 `endlessAddGrowth^(index-1)` 或 `ES`，初值用 `ES` 跑仿真验证 `smart` 生存段数在健康区间再定）；**武器门 `value` 恒为 `curve.weaponGateValue = 1` 绝不乘 `ES`**（防止 `damageMul^w` 超指数膨胀），每段武器门扇数固定为 `weaponGatesPerSegment`（不随段数增长，玩家靠走位取舍拾取）。
  - 段类型抽取：每 `milestoneSegments`（默认 `6`）段时——若 `index % milestoneSegments === 0` **强制为 `supply` 补给丰收段**；第 1、2 段禁 `elite` 且强制单 Boss（`boss` 段只抽 1 只）；第 3 段起按无尽权重池抽 `ambush / boss / elite`（含补给由里程碑承担或给小权重）。Boss 类型全 5 池按主题漂移权重抽（每 `themeSpanSegments` 如 `4` 段轮换一次参考主题影响 Boss 权重，让无尽环境每隔几段换风格）。
- `World` 动态段供给：`segments.ts` 的 `ensureSegmentLoaded(world, segIndex)` 在关卡模式直接读已生成的 `world.level.segments[segIndex-1]`；无尽模式若 `world.level.segments.length < segIndex` 则调用 `generateEndlessSegment` 生成并 push 进 `world.level.segments`（数组动态增长，单局段数有限故内存有界；段推进 `despawnBehind` 机制只清对象池里的门/柱，不删 `level.segments` 计划小对象，单局几十段计划对象内存极小）。
- 无尽胜利条件：永不判 `victory`（末段分支不触发，所有 Boss 段清完进 `intermission` 继续下一段），只有 `blueCount <= 0` 时 `defeat`。

## 7. 游戏流程、UI 与存档接口（统一函数名）

- `Game` 公开接口统一为（不并存多个别名）：
  - `startLevel(level: number, seed?: number, runMode?: RunMode): void`（默认 `runMode = 'levels'`；关卡模式默认 `seed = levelSeed(level)` 固定，显式传 seed 时用传入 seed）。
  - `startEndlessRun(seed?: number): void`：生成或采用传入种子 `s`（未传时 UI 层用 `crypto.getRandomValues` 或 `Date.now` 混合生成 uint32 随机种子——只在 `game.ts` UI 层做，`src/sim/` 不碰非确定性源），调 `this.startLevel(1, s, 'endless')`。
  - `restart()`：关卡模式 `startLevel(currentLevel)`（固定 `levelSeed` 重打本关）；无尽模式 `startEndlessRun()`（**新随机种子**，符合拍板）。
  - `nextLevel()`：仅关卡模式生效 `startLevel(currentLevel + 1)`；无尽模式无「下一关」按钮。
  - `backToMenu()` 与菜单预览：菜单选「关卡挑战」显示选关器并预览第 `currentLevel` 关（固定种子），显示主题名；选「无尽模式」隐藏关卡加减器，显示无尽最佳纪录。
- 菜单回调 `HudCallbacks` 增加 `onSelectRunMode: (mode: RunMode) => void`；`Game` 存 `runMode: RunMode`（菜单当前选中模式，默认 `'levels'`）。
- HUD 显示：
  - 关卡模式：`第 L 关 · 段 s/S`（`S = world.level.segments.length` 为实际段数）；主题名可显示在波次行下方小字或菜单预览。
  - 无尽模式：`无尽 · 第 s 段 · 已击败 Boss ${world.bossesKilled}`。
  - 左上副行继续显示 `模型 X/cap · 武器 Lv.w`，把武器弹种写进武器标签或数值行（如 `模型 X/160 · 烈焰 Lv.5`，弹种中文名映射统一函数）。右上 Boss 栏：若 `bosses.length === 2` 显示 `双 Boss: HP1+HP2` 或 `两只 · 总血`（如 `2 只 · ${Math.ceil(totalHp)}`），1 只显示 `状态 / HP`，无 Boss 显示当前段提示。
  - 详细数值区增一行「地形/飞矛损失当量」（显示 `hazardLostPower`），保留近战/锤击/吃门增益/FPS。
- 结算界面：
  - 胜利（仅关卡模式）：同 v0.2（`大破敌军`、下一关、六边形重玩本关、返回菜单）。
  - 失败：`失败` 墨带下显示行区分模式：关卡模式 `第 L 关 · 止步第 s 段 · 击败 Boss ${bossesKilled} 只 · 用时 Ts`；无尽模式 `无尽挑战 · 坚持到第 ${currentSegment} 段 · 击败 Boss ${bossesKilled} 只` + 若破纪录显示「新纪录！」徽标 + 本局种子号（小字，供手动复盘输 seed 重开，不提供复杂 UI）。按钮：六边形重开（无尽模式点它开新随机局）+「再来一局」/「返回菜单」（六边形已是重开，可再放文字按钮「换种子再来」更清晰：无尽失败时显示主按钮「换种子再来一局」和六边形快捷重开同时存在或把文字提示写清「点六边形换一局新的随机」——选定：六边形按钮保持唯一重开入口，提示文案在无尽模式改为「点击换一局新随机 · 或按 R」，并附「返回菜单」按钮，界面最干净）。
- `localStorage` 存档扩展（`src/ui/progress.ts`）：
  - 沿用 `ngl:maxClearedLevel`；
  - 新增 `ngl:endlessBestSegment`（最高坚持段数）与 `ngl:endlessBestBossKills`（最高击败 Boss 数）：提供 `loadEndlessBest(storage)` / `saveEndlessBest(storage, segment, bossKills)`（两条记录分别取 max 或同局记录？简单明确：**按坚持段数作为主纪录，同时保存该最好局或独立最大 Boss 击杀数取各自 max**——定：段数与 Boss 数各自取历史最大分别存取，读取函数返回 `{ bestSegment, bestBossKills }`，异常回退 `{0, 0}`）。每次无尽失败结算时更新保存一次（在 `loop` 检测到 phase 从 playing 转 over 的同一时机更新，只执行一次不每帧写存储）。

## 8. 渲染实现要点（与现有代码对齐）

- Boss rig：`geometryFactory.ts` 的 `createBossRig(kind?: BossKind)` 按 5 种 Boss 返回不同配色材质与头顶装饰（锤 / 撞角尖锥 / 火盆 / 冰晶 / 投石背架），`BossRig` 返回 `{ group, hammerPivot, bodyMaterials, kind }`；`GameRenderer.bossRigs` 的 entry 记录 `kind` 并在同 id kind 不变时复用。警告圈池从 4 扩到 8（重锤 windup 圆）。
- Boss 冲撞红道渲染：`charger` 在 `windup`/`active` 时画一条纵向矩形条带（池化 4 条 `PlaneGeometry` Mesh，位置中心 `((lockX), (z0+z1)/2)`、scale X 为 `chargeWidth`、Z 为道宽长度），`windup` 半透明红、`active` 高亮橙红；普通矩形放在 `(x = lockX, z = midZ)`。
- 地面 hazards 渲染：burn、freeze 各用一个 `InstancedMesh`（`CircleGeometry(1, 24)` 平铺 `rotation.x = -PI/2`，`MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false })` 橙色/冰蓝色），meteor 用红色预警小圆盘 `InstancedMesh`（随 `remaining / meteorFallTime` 放大收缩提示落地紧迫度）——3 个 InstancedMesh 池容量各设 `limits.maxHazards`（48），每帧写入矩阵设 `count`，无每帧对象创建。
- 敌方兵种 4 个 `InstancedMesh`（`meleeMesh/shieldMesh/rusherMesh/throwerMesh`）：`geometryFactory.ts` 提供 `createRedSoldierGeometry(kind: RedKindCode)` 返回合并几何（盾兵带前大盾盒、冲锋兵带长尖锥前倾造型、投矛兵带高举长矛与不同帽型）；每个 Mesh 容量 `redSlotCap`，材质白基底 + `setColorAt`（`redTierColor(rtier)`，若 `rslow[i] > 0` 混合冰蓝色）与 `tierVisualScale`，每帧按 `rkind` 分发写入各自 `count`（4 个 draw call 总实例 ≤ `redCount` ≤ `redSlotCap`）。
- 敌方投射物 `enemyShotMesh`：`BoxGeometry(0.16, 0.16, 0.8)` 红色/橙红 `InstancedMesh` 容量 `maxEnemyShots`，旋转朝 `(vx, vz)` 方向。
- 子弹 `arrowMesh`：现状已是白色 `MeshBasicMaterial`（审查确认），补上渲染循环中 `arrowMesh.setColorAt(i, color)` 与 `arrowMesh.instanceColor.needsUpdate = true`；颜色由纯函数 `projectileColor(kind: ProjectileKind, tier: number): number`（放 `geometryFactory.ts` 可单测）给出——`arrow` 天蓝白→高阶亮青金、`fire` 橙红→高阶金橙、`ice` 冰蓝→高阶晶蓝紫、`pierce` 紫→高阶亮紫金的亮度梯度；缩放按 `atier` 放大箭身长度与宽度（高阶更粗更长，`pierce` 箭更长）。消费 `arrowHit` 事件从粒子池喷对应弹种颜色的小火花（限制每帧粒子数在现有 `MAX_PARTICLES` 内循环覆盖），`meteorBurst` 喷大红橙爆炸粒子并轻微震屏。
- 重开/切关/失败结算：`GameRenderer.resetVisuals()` 把新加的 4 个红兵 InstancedMesh、`arrowMesh` 颜色、`enemyShotMesh`、hazard 网格、`bossRigs`、charger 车道条带全部清零 `count = 0` 或移除并释放独立资源，绝不残留上局画面。

## 9. 无头仿真与验收标准

- `src/sim/ai.ts` 危险感知扩展：对候选横向位置 `x` 计算 `dangerCost(world, x)`：
  - 大锤 `windup` 红圈（含剩余前摇紧迫度权重）；
  - 冲撞 Boss `windup/active` 纵向红道 `[lockX - chargeWidth/2 - margin, lockX + chargeWidth/2 + margin]` 内重罚；
  - `burn` 火池覆盖位置持续负分（`smart` 高权重绕开，`casual` 中等，`greedy` 低权重只在贴脸危险才动，`random`/`idle` 不计）；
  - `freeze` 冰面轻度负分（玩家绕开冰面避免射速降低）；
  - `meteor` 未落地预警小圈负分；
  - 近身红兵密度与**迎面飞来的敌方投射物**（`ex/ez/evx/evz` 按当前速度与时间预测 0.5s 后是否撞向候选 `x`）惩罚。
  - 机器人各档只通过改变反应时间、危险权重、门收益权重来区分水平，不写 cheats。
- `npm run sim` 输出两个矩阵：
  1. **关卡模式胜率矩阵**（关卡 `1, 2, 3, 4, 5, 6` 六主题 × 5 档 bot × 30 seeds）：胜率、胜局均时、平均击杀 Boss 数、超时数、终局当量、模型峰值；另打印每关 Boss 类型分布统计，证明不同关 Boss 与结构确实不同（不是换常数）。
  2. **无尽模式生存矩阵**（`mode: 'endless'`，每局种子 `seedBase + i` 模拟每局随机，5 档 bot × 30 seeds）：**平均坚持段数、中位坚持段数、平均击败 Boss 数、平均存活时间、最大到达段数**。CI 测试断言：
     - 关卡 1–6 `smart` 胜率保持在合理区间（如 ≥ 0.6 且高于 `random` 至少 0.4）、`idle` 低胜率（全 0 或接近 0）、无超时大面积出现；
     - 无尽模式生存深度梯度：`smart` 平均坚持段数 > `casual`（或接近，固定种子下锁定合理关系）且显著高于 `random` 与 `idle`（差值阈值按实测校准后写入），所有 bot 模型数 ≤ cap、无 NaN。
- 所有参数配平只通过改 `src/config/balance.ts`、`src/config/levels.ts` 完成，不改守恒与物理规则硬凑胜率。

## 10. 工程流程、拆 PR 与子代理约束

- 遵守 AGENTS.md：MIT、无外部素材、`check:credits` 通过、GitHub Flow（短分支 + PR + CI 绿 + Squash 合并删分支）、SSOT 文档同步。派出的任何子代理模型一律 `kimi-for-coding/k3.2-flash`（用户硬性指定）。
- 4 个顺序 PR 计划：
  1. `feat/boss-archetypes-hazards`：BossState/SegmentDef 多 Boss 结构、`World` 持久化 `curve/runMode`、`hazards` 与 `clearCombatField`、五种 Boss FSM 与互斥令牌、多 Boss 渲染（5 种 rig、红道与 hazard InstancedMesh、多血条）、单测（先红后绿）与旧测试迁移。
  2. `feat/red-kinds-projectile-kinds`：红兵 `rkind/rslow` 同兵种守恒预算与桶合并、4 兵种 InstancedMesh、投矛与敌方投射物池（含石柱掩体）、四弹种武器门（标签/配色/切弹种）、四弹种效果（溅射/减速/穿透）与 `arrowHit` 事件、兵阶+弹种子弹配色与尺寸、单测。
  3. `feat/themes-endless-mode`：`SegmentKind` 段模板池（supply/ambush/boss/elite）、6 主题 `LEVEL_THEMES` 与可变段数关卡生成、无尽动态段生成（含里程碑强制补给与前 2 段保护）与 `ensureSegmentLoaded`、菜单关卡/无尽切换、主题预览、无尽最佳纪录与种子结算流、单测与浏览器试玩。
  4. `feat/sim-v030-release`：五档机器人危险规避升级、关卡胜率矩阵与无尽生存矩阵仿真校准、固定种子 CI 区间测试、设计/数值/架构/README/AGENTS/CHANGELOG 文档同步与版本 `0.3.0`、独立 `k3.2-flash` 终审与修复、发版 `v0.3.0` 与线上 Pages 真实鼠标黑盒验收。

## 11. 留给建造者的自由裁量

- Boss 各装饰小几何件的精确坐标偏移、材质 roughness/emissive 色调微调、音效频率数值、DOM 标签偏移像素等纯表现细节由实现者选定（不改变本稿公式、状态契约与接口名称）。
- 配置默认数值为初值，最终由第 4 PR 的仿真矩阵实测校准后写回 `src/config/`，文档报告同步为实测输出。
