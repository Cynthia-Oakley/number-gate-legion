# 《数字门军团》v0.2.0 设计稿：横向自动推进、直射弹幕与兵阶合成循环体系

- 状态：已批准并实现（维护者于 2027-01-01 批准，v0.2.0 已落地；实现中以实测校准的参数值以 `src/config/` 为准，另新增狂暴/持续红兵增援防平局机制见 `docs/design.md` 与 `docs/balance.md`）
- 日期：2027-01-01
- 目标版本：`v0.2.0`（新里程碑 bump minor）

## 1. 背景与用户确认的方向

针对 v0.1.x 的试玩反馈，维护者提出 5 项核心问题并确认了改造方向：

1. **只左右移动**：参考视频主角始终停留在画面下方同一高度，靠左右移动选门躲锤，纵向由自动前进驱动（门迎面走来）。抽帧已证实。
2. **自动向前 / 门迎面而来**：等价于玩家以恒定速度自动前推 + 相机跟随（横向-only 控制）。
3. **只向前直线攻击**：不索敌、不自动瞄准敌人；站位即瞄准，避免被旁边红兵吸走火力打不到数字门/石柱。
4. **重开按钮点击无效**：已在 `v0.1.1`（PR #8）独立修复并发布。
5. **数值自迭代循环与合并升级（维护者已拍板的四个关键分叉）**：
   - 关卡模式：**多关卡推进 + 局内分段循环**（第 N 关由若干循环段组成，通关进下一关，失败重打本关）。
   - 膨胀处理：**兵阶合成 + 等级成长**（场上模型设硬上限，超编自动合成更高兵阶；敌方高轮次刷高等级高血量、带血条的红兵）。合并靠自动超编触发，不设单独合并门。
   - 门运算：**加法 `+N` + 乘法 `×m` + 捡装备/升级门**（不做 `-`/`÷` 门）。
   - 跨关基线：**每关标准配置独立开局**（不继承上一关残兵与武器；初始 `E0(lvl)`、`w0(lvl)` 按关卡公式缩放，连打到第 N 关与菜单直接选第 N 关开局状态完全一致，重打本关恢复本关标准初始配置）。
   - 门互斥：**同组互斥（`groupId`）**——同一排左右/三选一的门绑定同一 `groupId`，任一蓝兵踩中其中一扇，其余同组未触发的门立即失效消失；长串微门链不设 `groupId`，允许连续扫吃。

### 外部查证依据（机制同源，仅借鉴玩法规则，不复制美术）
- Last War 广告副玩法：多路间左右引导小队、小队自动开火、数字门、数字血条路障、拾取武器升级（MMO Culture 评测与参考视频抽帧一致）。
- Mob Control：纯左右滑动操控，无上下移动与手动瞄准；门数值决定规模成长；关卡固定布局让失败可学习。

## 2. 目标 / 非目标 / 反目标

### Goals
- 玩家只做横向决策（左右拖动、A/D、←/→），纵向自动推进；所有蓝兵只向正前方（+Z）持续发射平行直箭。
- 兵阶合成严格守恒、数学可证明；逻辑总兵力当量 `E` 可滚到 `K / M / B` 乃至更大，而场上蓝/红模型数量永不超过硬上限，吃门收益永不因人数上限被截断。
- 引入武器装备乘区（单箭伤害提升 + 多重平行箭）与乘法门、加法门、装备门，形成“人数/兵阶 × 武器装备”双成长乘区。
- 关卡可无限选关/推进（第 1、2、3… N 关），每关内分段循环迭代难度；敌方红兵升级为带真实 HP 与头顶血条的高阶红兵。
- 自相似指数缩放使第 1 关与第 50 关有稳定的相对难度结构；无头仿真输出“挂机 / 瞎打 / 贪心门奴 / 普通玩家 / 认真玩家”五档跨关卡胜率矩阵。

### Non-goals
- 仍用方块/圆柱/圆锥/球等纯几何占位形象，不引入外部商业模型或三国皮肤。
- 不做 SLG 城建、抽卡、付费与广告 SDK；不做 `-`/`÷` 减益门；不做跨关属性继承。

### Anti-goals
- 合并偷偷掉当量或战力；跨组刷怪突破红兵模型上限或丢失总预算。
- 因自动前推撞墙卡死、Boss 提前跨段追击叠加、或残血怪/残门卡死段落推进。
- 同一排互斥门被宽队伍同 tick 两头通吃。
- 无限循环到高关卡后所有人（含瞎打）都必胜或都必败。

## 3. 方案选型与权衡（Approaches）

- 移动模型：**玩家 `anchorZ` 以 `autoAdvanceSpeed` 前进 + 相机固定偏移跟随**（对比“玩家 Z 锁定 + 全世界平移”，二者相对运动完全等价，本方案完整保留现有相机、粒子与坐标约定）。
- 兵力表示：**离散兵阶 `tier` + `mergeK` 守恒合成槽位**（对比“纯标量 N + 随机抽样模型显示”，本方案保留合成升阶视觉爽感与高阶兵抗 AOE 的真实收益，且数学严格守恒）。

## 4. 坐标、移动与实体生命周期

- 坐标约定不变：相机在玩家后方朝 `+Z` 看；屏幕左 = 世界 `+X`，屏幕右 = 世界 `-X`；正前方 = `+Z`。
- `InputCommand` 中移动系统只消费 `dx`，完全忽略 `dz`；`input.ts` 中 `W/S`、`↑/↓`、纵向拖动不再产生有效位移，`PointerBuffer` 只缓冲一维 X（保留容量上限防快甩丢失）。
- 玩家 `anchorX` 夹在 `[minX, maxX]`；玩家 `anchorZ` 按 `autoAdvanceSpeed * dt` 自动前推（受第 5 节 Boss 交战固定停线钳制）。
- **石柱（数字路障）**：不阻挡玩家 `anchorZ` 推进；蓝兵个体位置仍受存活石柱碰撞推出（视觉上从两侧绕行，不穿模），石柱本身**挡箭**：被直线箭命中才掉 `hp`，HP 归零碎裂。设计意图：石柱摆在某些高价值门链正前方时，不射碎或绕开它，你的直射火力会被石柱持续分流吸收。

### 段的生成、激活与跨段回收（唯一状态源：`currentSegment`）
- 开局由关卡生成器一次性生成**纯数据关卡计划**（确定性 PRNG，包含全部段的门位置与分组、石柱、红兵预算分配、Boss 参数、里程区间），但**只在实体激活阶段把对应段实体实例化进 `World`**。
- **段号 `s`（`1 ≤ s ≤ segmentsPerLevel`）由唯一状态变量 `world.currentSegment` 维护**：初始为 `1`；当第 `s` 段 Boss 死亡后，段进入短暂整备推进（`intermission` 或直接放行推进 `segmentAdvanceDelay` 秒），玩家里程 `anchorZ` 推进跨过 `zStart(s+1)` 时 `currentSegment` 变为 `s+1` 并实例化第 `s+1` 段内容（若第 `s` 段内容因玩家提前推进尚未全部生成，统一以“进入第 `s` 段里程即生成第 `s` 段门/柱/红兵，且当前段 Boss 只在该段里程触发点激活”为准）。
- 简化且严格无重叠的时序规则（选定此规则，消除歧义）：
  1. 第 `s` 段里程起点 `zStart(s)`，玩家推进到达 `zStart(s)` 时，一次性生成第 `s` 段的门（含 `groupId`）、石柱、红兵群，并推进 `world.currentSegment = s`；第 `s` 段的 Boss **在玩家推进到 `bossTriggerZ(s) = zStart(s+1) - bossEngageOffset`（关底段则为固定关底 Boss 战里程）时生成**，未激活前 `world.bosses` 中绝不包含后续段 Boss。
  2. 第 `s` 段 Boss 存活期间，`world.anchorZ` 被钳制不超过 `playerHoldZ(s) = bossTriggerZ(s) + holdAdvance`（一个固定里程常数，不依赖 Boss 当前坐标，杜绝循环参照）。
  3. 第 `s` 段 Boss 死亡：非关底段清除该段残余红兵（避免追入下一段造成叠加），放行 `anchorZ` 继续前推；镜头后沿之外（`z < anchorZ - despawnBehind`）的未吃门、石柱与门组残骸由模拟层回收数组（渲染层同步销毁并 `dispose()` 不再使用的独立几何/材质，共享缓存除外），杜绝跨段垃圾堆积。
  4. `world.bosses` 同一时刻最多只有 1 只当前段 Boss（前置测试断言 `bosses.length <= 1`）。

## 5. 直线射击、兵阶合成、装备与战斗公式

### 5.1 直射弹幕（删除索敌与预约）
- 删除 `acquireTarget`、锥角索敌与 `redReservations` 防过杀预约。蓝兵存活即按 `fireInterval` 冷却持续开火（正前方无目标也照常发射，箭飞到射程尽头消失）。
- 每个蓝兵开火时发射 `streamCount(w)` 支**平行直箭**：速度严格为 `(0, arrowSpeed)`，多支平行箭以射手 `bx` 为中心按 `streamSpacing` 等距排开。
- 箭每 tick 用运动线段对红兵（圆）、Boss（圆）、存活石柱（AABB）求最早交点 `t`，**只命中路径上的第一个目标**并消失，造成 `arrowDamage(tier, w)`。门（含装备门）与装备拾取物**不挡箭**。

### 5.2 兵阶合成与当量 `E`
- 参数 `mergeK`（默认 `3`），蓝兵 `hp1`（默认 `4`），基础箭伤 `dmg1 = archer.damage`（默认 `1`）。
- 蓝兵槽位数组存 `{ tier, hp, bcool }`（渲染位置仍按槽位索引存于 `bx/bz`），场上槽位数即蓝兵模型数。
  - 单兵最大生命：`maxHp(t) = hp1 * mergeK^(t-1)`（浮点或安全整数均可，取整规则统一 `Math.round` 但合并继承血量比例以避免凭空回血清账：`mergeHpRatio` 继承时新 `hp = maxHp(t+1) * avgHpRatio`）。
  - 单兵 tier 伤害系数：`tierDamageFactor(t) = mergeK^(t-1)`。
  - 单支箭伤害：`arrowDamage(tier, w) = dmg1 * mergeK^(tier-1) * weaponDamageMul^w`。
  - 一级兵当量 `E = Σ tierDamageFactor(tier_i)`（整数运算，严格无浮点误差）；当全队血量未损时 `E` 也是总承伤当量（除以 `hp1` 的比例）。
- **吃门**：
  - `add N`（`+N`）：加入 `N` 个满血 `tier=1` 新兵，`E` 精确增加 `N`；随后做超编合并。
  - `mul m`（`×m`）：为现有每个槽位兵复制 `m-1` 个同 `tier`、同血量比例的新兵加入，随后超编合并；合并前总当量精确变为 `m * E_before`。
- **超编守恒合并算法**：当 `slots.length > blueSlotCap`（默认 `160`）时循环：在数量 ≥ `mergeK` 的 tier 中选**当前数量最多的最低 tier**（平局取更小 tier），移除 `mergeK` 个该 tier 兵（优先合并 `hp/maxHp` 比例最高者，或固定从头部移除保证确定性——规定固定按槽位索引升序取前 `mergeK` 个参与，保证种子确定性），生成 `1` 个 `tier+1` 兵，血量取这 `mergeK` 个兵血量之和除以 `mergeK` 再折算到 `maxHp(t+1)` 的比例（即总 HP 守恒近似，浮点误差 <1e-9）；若所有 tier 数量均 `< mergeK` 但 `slots.length > blueSlotCap`（仅在天文数字当量余数下理论出现），把最低非空 tier 的全部兵与其相邻上一 tier 补齐到 `mergeK` 或归入一个已有低阶兵升阶（代码中写死确定性兜底并测试覆盖；对 `E ≤ 1e18` 测试保证只走严格守恒分支）。
- **理论 DPS（不含命中/过杀折损）**：`DPS_theory` 按逐兵公式累加（与是否已合并解耦）：
  由于单兵 `arrowDamage(tier, w)` 恰好正比于 `mergeK^(tier-1)`，未损失命中时全队 DPS 严格为：
  `DPS_theory = (E * dmg1 * weaponDamageMul^w * streamCount(w)) / fireInterval`。
  注意 `streamCount(w)` 的平行箭对单体 Boss 只有落在 Boss 半径内的流数能命中，这是横向站位的收益而非公式矛盾。
- 旧 `config.limits.blue` 不再用于截断 `E`；`blueSlotCap` 只约束模型槽位数。配置校验门 `value` 为正有限数；`gateLabel` 对负 `add` 输出 `-N` 避免 `+-N`。

### 5.3 武器装备乘区（装备门）
- `GateDef` 扩展 `kind: 'unit' | 'weapon'`（默认 `'unit'`）与可选 `groupId?: number`；`GateOp` 仍为 `'add' | 'sub' | 'mul'`（`sub` 类型保留兼容，正式关卡不投放）。装备门 `kind: 'weapon'` 用 `value` 表示增加的武器等级（通常 `1`）。
- 蓝兵接触装备门：门消失，`weaponLevel += value`，不改变 `E`。
- `streamCount(w) = min(maxStreams, 1 + floor(w / streamsEveryLevels))`（默认 `streamsEveryLevels = 3`、`maxStreams = 5`），单箭伤害乘 `weaponDamageMul^w`（默认 `weaponDamageMul = 1.25`）。

### 5.4 红兵高阶模型、血条与近战单体互殴
- 红兵槽位并行数组维护 `rx/rz/rhp/rmaxhp/rtier/rcool/ruid/rengaged/rhomeX/rhomeZ/ractivation/rguard`。
- `maxHp` 公式：`redMaxHp(t) = redBaseHp * mergeK^(t-1)`（默认 `redBaseHp = 3`）；红兵当量定义为 `redPower = Σ K^(rtier_i - 1)`。
- **预算精确分配与全局槽位收敛**：段的总红兵预算 `redBudget(lvl, s)`（整数一级红兵当量）由生成器切分给该段的各 mob group（切分权重配置化，各组预算之和严格等于 `redBudget`）。单组按预算 `b` 用 base-`K` 进制拆分为各 tier 个数（精确满足 `Σ count_t * K^(t-1) = b`，每个 tier 个数 ∈ `0..K-1`，无“额外 HP 零头”）。新组刷出时并入全局红兵数组后，若全局红兵模型数 `> redSlotCap`（默认 `180`），与蓝兵完全相同的超编守恒合并算法对全局红兵池执行 k 合 1（同样继承血量比例），使场上红兵模型数恒 ≤ `redSlotCap` 且**当前存活红兵 `maxHp` 总和在无损时恒等于已投放当量 × `redBaseHp`**（若合并前部分兵已掉血，用血量比例继承而非额外造血）。
- **近战单体结算（非 AoE）**：红兵每次 `attackInterval` 冷却结束时，对 `meleeRange` 内**距离最近的 1 个蓝兵槽位**造成 `redDamage(rtier)`（`redDamageBase * K^(rtier-1)`）伤害；蓝兵在自身 `blueMeleeInterval` 冷却时对 `meleeRange` 内最近的 1 个红兵造成 `meleeDamage(tier) = tierDamageFactor(tier) * baseMeleeDamage`（默认 `baseMeleeDamage = archer.damage`）。死亡按 `hp <= 0` 回收压缩槽位，空间查询复用网格。严格不一次打一片，交换比随模型数线性变化。
- 红兵视觉与标签：体型随 tier 适度放大并变色（浅红→深红）；`tier >= 2` 的红兵由受限标签池（如最多 32–40 个 DOM 标签，优先分配距离玩家最近的高阶红兵）显示剩余 HP 整数（或头顶血条+数字），Boss 保留大号真实 HP 数字标签。

### 5.5 Boss 缠斗状态机与纯横向躲锤（无循环参照）
- Boss 字段：`x, z, hp, maxHp, wave(段号), state('approach'|'windup'|'recover'), timer, lockX, lockZ`。Boss 仅受存活石柱推出（保留不穿柱规则）；生成器保证 Boss 交战区域内（`z ∈ [playerHoldZ(s) - 8, bossTriggerZ(s) + 18]`）不摆放石柱，从结构上排除卡柱死锁。
- 距离参数与约束（实现与测试共同锁定）：
  - `standoffDist`：Boss 在 `approach` 状态的纵向停靠距离（相对玩家 `anchorZ` 前方），默认 `standoffDist = 12`。
  - `slamTriggerDist`：触发举锤的**Boss 与玩家锚点纵向距离**阈值（唯一判据，不用最近蓝兵距离以免阵型变深导致口径漂移），默认 `slamTriggerDist = 12.5`（满足 `slamTriggerDist >= standoffDist`，Boss 逼近到 `standoffDist` 附近即可触发举锤）。
  - 两者必须满足 `slamTriggerDist >= standoffDist` 且 `standoffDist < archer.range * 0.7`（保证 Boss 在交战距离内始终处于蓝兵直射射程内）。`playerHoldZ(s)`（固定里程常数）与 Boss 位置无相互依赖：Boss 初始生成在 `bossTriggerZ(s) + standoffDist + 6` 处，`approach` 时纵向向 `min(boss.z, anchorZ + standoffDist)` 移动（朝玩家逼近到 `standoffDist` 距离后保持），横向以 `bossChaseXSpeed` 追踪 `anchorX`；当 `|boss.z - anchorZ| <= slamTriggerDist` 进入 `windup`（持续 `windup` 秒），锁点固定为锁点瞬间玩家锚点 `(anchorX, anchorZ)`。玩家只需横向跑出 `slamRadius`：安全条件 `moveSpeed * (windup - reactionDelay) > slamRadius`（如 `moveSpeed = 14`、`windup = 1.2`、`slamRadius = 7.0` 时，反应 0.25s 横移 13.3 > 7 稳躲；反应 0.8s 横移 5.6 < 7 挨锤）。
  - `recover` 持续 `recover` 秒后回到 `approach` 循环，直到 Boss HP ≤ 0 死亡。
- 锤击伤害：落点半径 `slamRadius` 内每个蓝兵扣 `slamDamage(lvl, s)` 点 HP（真实伤害扣血，不是代码直接判死标记；对满血 Lv1 兵 `hp1 = 4`，第 1 关 `slamDamage` 配为 ≥4 使其致命，而高阶兵因 `maxHp = hp1 * K^(t-1)` 能硬扛一锤残血，体现兵阶合成的生存红利）。

## 6. 多关卡推进 + 局内分段循环与门互斥

### 6.1 关卡独立标准开局（维护者拍板）
- `level` 为任意 ≥1 整数，菜单与胜利界面均可切换/进入任意 ≥1 关（不锁死选关；`localStorage` 仅记录 `maxClearedLevel` 作为荣誉展示与菜单默认关记忆）。
- 每关初始状态由关卡公式给出（SSOT 参数在 `levels.ts`）：
  - 初始一级兵当量 `E0(lvl) = round(initialEBase * levelGrowth^(lvl-1))`（与敌方 HP 预算同用 `levelGrowth`，保证第 1 段第一扇门吃到前初始 DPS 已匹配本关敌人体量；生成时用 `mergeK` 进制分配这些 `E0` 当量成初始槽位兵）。
  - 初始武器等级 `w0(lvl) = floor(initialWeaponBase + initialWeaponPerLevel * (lvl - 1))`（默认 `initialWeaponPerLevel = 0`，初始武器主要由段内装备门拾取成长；配置留有接口）。
  - 初始位置 `anchorStart` 固定在每关起点；`startLevel(level, seed)` 完整重置 `World`、渲染池、标签池、输入与计时器，不继承上一关任何战力状态。

### 6.2 自相似难度迭代公式
定义 `FL(lvl) = levelGrowth^(lvl-1)`，`FS(s) = segmentGrowth^(s-1)`：
- 关底与各段 Boss HP：`bossHp(lvl, s) = round(bossHpBase * levelGrowth^(lvl-1) * segmentGrowth^(s-1))`。
- 每段红兵总当量预算：`redBudget(lvl, s) = round(redBudgetBase * levelGrowth^(lvl-1) * segmentGrowth^(s-1))`。
- 蓝兵 `+N` 门面值缩放：`gateAddScale(lvl, s) = levelGrowth^(lvl-1) * segmentGrowth^(s-1)`（各门面值 = `round(baseValue * gateAddScale)`），`×m` 门的 `m` 倍率保持离散档位（如 `2` 或 `3`），段内乘法门数量/位置按配置权重生成，装备门投放数量由 `weaponGatesPerSegment` 决定。
- 由于初始 `E0(lvl)`、`+N` 门面值、`redBudget(lvl, s)` 与 `bossHp(lvl, s)` 的关卡指数统一使用同一个 `levelGrowth`，从第 1 关到第 N 关在段内数学上只差一个公共比例因子 `FL(lvl)`，相对难度（血量/供给比）理论上对 `lvl` 不变，只在段间由 `segmentGrowth` 制造局内爬坡；这为高关卡胜率稳定提供了可证明的结构基础（实装后以仿真测试验证）。
- 每段门阵内容：多排带 `groupId` 的二选一/三选一抉择门（左/中/右列，列心 X 坐标间距满足 `columnSpacing >= squadMaxWidth + 2*gateHalfWidth + margin`，且 `squad.maxWidth` 收窄至默认 `7.5` 单位），穿插不带 `groupId` 的连续微门链（`+1` 链等）、数字石柱（左低血 `3` 型石柱守微门链、右高血 `799` 型缩放石柱守高倍乘法门/武器箱大奖）以及 `weaponGatesPerSegment` 个装备门。
- **门组互斥规则（`groupId`）**：
  - 仅当门定义了非空 `groupId` 时启用互斥。`updateGates` 按 `gates` 数组下标升序逐门检测触发；某门被蓝兵任一槽位重叠触发后，立即结算该门，并将 `gates` 中所有 `groupId` 相同且仍 `alive` 的其他门一次性置为 `alive = false`（同 tick 后续索引不再触发它们）。其余未同组门正常按规则判定。
  - 渲染层每帧依据 `gate.alive` 同步门模型显隐/移除（被互斥淘汰的门做快速淡出或直接移除，不弹加人数字）；音效与浮字只对真正生效的门触发。

### 6.3 关卡种子与胜利条件
- 同关默认固定种子：`levelSeed(level, baseSeed = 默认常数) = hashCombine(baseSeed, level)`，重玩本关与失败重开均用同一 `levelSeed`，门阵布局完全可复盘；仿真可显式传入不同外部种子测泛化。
- 胜利条件：第 `segmentsPerLevel`（默认 `4`）段关底 Boss 死亡且 `blueCount > 0` → 立即 `victory`（残余红兵清空，不卡关）。
- 失败条件：蓝方槽位数归零 → `defeat`。

## 7. 操作、UI、渲染与存档改动

- 输入：只响应左右拖动与 `A/D`、`←/→`；忽略 `dz` 移动；保留 `v0.1.1` 已修好的按钮防指针捕获逻辑与重开快捷键规则。
- 菜单：关卡选择器（`- 第 X 关 +`）、规则简述更新（左右移动自动前推、箭只向前直线射所以站位即瞄准、蓝门加人/金乘门翻倍、武器门升级装备与多重箭、超编自动合成升阶抗锤），「开始战斗」按钮。
- HUD：左上显示一级兵当量总兵力 `E`（`12.3K / 4.56M / 7.8B` 格式化，小于 10000 显示原整数）、场上模型数 `slots/blueSlotCap`、最高兵阶 `Lv.X`、武器等级 `w` 与平行箭流数；右上显示理论 DPS（装备乘区公式值）与实测近 3 秒 DPS、Boss HP/状态、`第 L 关 · 段 s/S`；详细项保留当量增损与击杀统计。
- 结算：胜利显示「第 X 关 通关」+「下一关」主按钮 +「重玩本关」次按钮；失败保留灰度与「失败」墨带、蓝色六边形重开本关按钮 +「返回菜单」次按钮。所有按钮均通过 `startLevel` 干净重置且不继承上一关残兵。

## 8. 无头仿真与胜率验证

- `src/sim/ai.ts`（纯 TS，只用注入 `World` 的种子 RNG 或独立注入的 RNG，保证确定性）实现 5 档 bot，只输出横向 `dx`：
  1. `idle`：完全不动。
  2. `random`（**瞎打**）：用注入 PRNG 每隔 0.3–1.2s 随机选一个横向目标位置乱走，不看门、不看红圈、不对齐 Boss。
  3. `greedy`（贪心门奴）：只按牌面数字绝对值大小选门（会误判 `+99` 优于 `×2`），不躲红圈、不主动对齐 Boss。
  4. `casual`：带 ~0.25s 反应延迟横向躲红圈，优先吃净增益高的加人/乘法门与武器门，Boss 战往 Boss 正下方横向对齐输出。
  5. `smart`：按边际理论 DPS 收益比较门（含 `×m` vs `+k` 临界 `E* = k/(m-1)` 与武器乘区），快速躲红圈（如 0.05s 反应），主动对齐 Boss 与可速破低血石柱，绕开高血硬墙。
- `npm run sim` 输出矩阵：**关卡（默认 1、2、3、5、10、20）× 5 档 bot × N 种子（默认 40）**，列：胜率、平均时长、平均击败 Boss 段数、终局 `E` 中位/最大、平均武器等级、峰值蓝/红模型数（验证 ≤ cap）、异常数值计数。
- `tests/balance-sim.test.ts` 锁性质不锁死小数：
  - 第 1 关 `smart` 胜率 ≥ 85% 或经校准后的高区间、`idle` 胜率 = 0、`random` 胜率显著低于 `smart`（差值 ≥ 25 个百分点），档位整体满足难度梯度（允许个别小样本重叠由 CI 种子固定保证确定性）。
  - 第 5、20 关自相似迭代下 `smart` 胜率保持非平凡区间且明显高于 `random`/`greedy`，验证“无限循环不崩”。
  - 守恒不变量：`+N`/`×m`/超编合并序列后 `E` 精确等于预期；全局红兵刷怪后存活 `maxHp` 总当量（无损时）精确等于投放预算，模型数 ≤ `redSlotCap`；蓝模型数恒 ≤ `blueSlotCap`。
  - 门互斥：同 `groupId` 两扇门在一帧内最多生效一扇，另一扇 `alive === false`；不同 `groupId` 与无 `groupId` 微门链不受影响。

## 9. 工程流程与拆分 PR 计划

遵循 AGENTS.md 的 GitHub Flow 与文档 SSOT；如需派发子代理，模型一律用 `kimi-for-coding/k3.2-flash`（用户硬性要求，禁止 K3）。分 4 个顺序 PR：

1. `feat/lateral-straight-combat`：横向-only 自动推进、一维 X 输入缓冲、直线平行箭（去索敌/预约）、近战按 HP 单体互殴（含 `rmaxhp`）、Boss 固定停线缠斗与纯横向躲锤、真实伤害锤击；更新对应单测。
2. `feat/tier-merge-weapon-gates`：兵阶守恒合成与槽位收敛、`add/mul/weapon` 门、装备乘区（多重平行箭）、红兵 tier 预算分配与全局合并、`groupId` 门互斥、高阶红兵血条标签与兵阶几何体外观区分。
3. `feat/multi-level-loop`：关卡×段流式计划生成器（自相似公式）、段激活/里程放行与旧门柱回收、`startLevel` 标准独立开局与 `levelSeed`、选关 UI、胜利「下一关/重玩本关」与失败「返回菜单」结算流、`localStorage` 最高通关记录与 HUD 大数格式化。
4. `feat/balance-sim-v020`：五档机器人（含瞎打）与多关卡胜率矩阵仿真、参数校准、平衡性质测试、更新 `README.md`、`docs/design.md`、`docs/balance.md`、`docs/architecture.md`、`CHANGELOG.md`（归档 `[0.2.0]`，`package.json` 版本 `0.2.0`）、发版 `v0.2.0`、线上 GitHub Pages 真实浏览器黑盒实测（横向拖动、直射击柱、吃门/武器门、点按钮重开两次、下一关）。

## 10. 留给建造者的自由裁量与已定默认参数初值

- 建造者自行决定：内部私有函数命名、兵阶几何拼装细节、标签 DOM 复用池实现方式、Canvas 武器图标具体绘制样式（不改变公式与契约即可）。
- 默认参数初值（只写进 `src/config/balance.ts` 与 `src/config/levels.ts`，文档后续不维护第二份手抄表）：`mergeK = 3`、`blueSlotCap = 160`、`redSlotCap = 180`、`segmentsPerLevel = 4`、`autoAdvanceSpeed = 7`、`moveSpeed = 14`、`standoffDist = 12`、`slamTriggerDist = 12.5`、`squad.maxWidth = 7.5`、`fireInterval = 0.5s`、`weaponDamageMul = 1.25`、`streamsEveryLevels = 3`、`maxStreams = 5`、`hp1 = 4`、`redBaseHp = 3`、`redDamageBase = 1`。
