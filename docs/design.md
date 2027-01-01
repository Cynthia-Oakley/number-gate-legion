# 《数字门军团》（number-gate-legion）设计文档

- 状态：现行有效（v0.2.0 已更新，与 v0.1.x 二维索敌版规则完全替换）
- 作者：项目维护者 + Kimi Code 协作
- 相关数值公式见 `docs/balance.md`；参数唯一真相源（SSOT）为 `src/config/balance.ts` 与 `src/config/levels.ts`。

## 1. Intent & Why

复刻微信买量广告里的「数字门跑酷射击」副玩法本体，做成真正公平、练了能赢、完全开源的网页游戏。针对广告原视频抽帧与玩家反馈确定三条核心还原原则：

1. 玩家小队只左右移动，纵向自动向前推进（等价于门和敌人迎面走来）。
2. 箭只向正前方直飞，不自动索敌拐弯，站位即瞄准，火力不会被侧边敌人吸走。
3. 支持多关卡推进与局内循环迭代，配合兵阶自动合成升级与高血带血条敌方单位，解决无限膨胀下画面放不下、数值崩坏的问题。

所有人物均为基础几何体（方块、圆柱、球、圆锥）拼装占位，不做三国题材人设；代码 MIT，零外部商业素材。

## 2. 坐标、移动与输入

- 坐标系：Three.js 右手系，相机在队伍后方朝 `+Z` 看（`+Y` 向上），故**屏幕左 = 世界 `+X`、屏幕右 = 世界 `-X`、正前方 = `+Z`**。
- 玩家输入只控制横向：左右拖动、`A/D`、`←/→`；`W/S`、`↑/↓`、纵向拖动以及输入里的 `dz` 一律不产生纵向位移。
- 横向位移按 `controls.moveSpeed` 限速并夹在 `bounds.minX..maxX`（屏幕向右输入对应世界负 X）。
- `controls.autoAdvance` 开启时 `anchorZ` 按 `autoAdvanceSpeed` 自动增加；Boss 存活期间受当前段固定停线里程 `anchorHoldZ = playerHoldZ` 上限钳制（停线只依赖固定里程常数，不引用 Boss 动态坐标）。
- 石柱不阻挡玩家锚点前进；蓝兵个体与石柱做碰撞推出（从两侧绕行）。快甩横向位移通过一维 `PointerBuffer`（容量上限常量 `MAX_POINTER_BUFFER_WORLD`）限速消化不丢失；UI 按钮/HUD 卡片不触发拖拽指针捕获。

## 3. 数字门系统与互斥

门定义 `GateDef`：`kind` 区分 `'unit'`（单位门）与 `'weapon'`（装备门），可选 `groupId` 指定互斥组。

- **加法门 `+N`**（`kind:'unit', op:'add'`）：一级兵当量 `E` 增加 `N`。超编时自动触发守恒合成，**没有 1500 人数截断**。
- **乘法门 `×m`**（`kind:'unit', op:'mul'`）：队伍总当量精确乘以 `m`（实现为现有兵按 `m` 份复制后走守恒超编合成），金色牌面。
- **武器门 `武器+N`**（`kind:'weapon'`）：不增减人数当量，`weaponLevel += N`。牌体为青绿色、拾取判定半宽 `gate.weaponHalfWidth`（大于普通门且渲染宽度同步放大），宽于普通门方便横向路过拾取。
- **门组互斥**：同一 `groupId` 的门为左右/三选一抉择组；按数组升序检测，每扇门需任一蓝兵槽位中心落入门矩形触发一次并销毁。当某扇带 `groupId` 的门触发时，同组其余仍存活的门**立即同 tick 失效**，最多生效一扇。无 `groupId` 的微门链不设互斥，可连续扫吃。
- **箭与门**：所有门（含武器门）都不挡箭；只有蓝兵触碰才触发门。

## 4. 直线平行箭与武器装备乘区

- 每个存活蓝兵槽位按 `archer.fireInterval` 冷却持续开火（正前方没有敌人也照常发射）。
- 每次发射 `streamCount(w)` 支平行直箭，速度严格 `(0, arrowSpeed)`；多支箭以射手 `bx` 为中心按 `weapon.streamSpacing` 对称排开。`streamCount(w)` 每 `weapon.streamsEveryLevels` 级多 1 支，封顶 `weapon.maxStreams`。
- 单支箭伤害快照 `admg` 在发射瞬间计算：基础伤害 × `mergeK^(tier-1)`（兵阶系数）× `weaponDamageMul^weaponLevel`（装备乘区）。
- 箭沿直线飞行，用连续线段扫掠检测红兵圆、Boss 圆与石柱 AABB，**只命中路径上的第一个目标**即消失（命中扣真实 HP 并计入近 3 秒实测 DPS），超出射程自动回收。

## 5. 兵阶合成与高阶敌方单位

- 全局合并比 `K = tier.mergeK`（默认 3）。兵阶 `t ≥ 1` 的兵：
  - 生命上限 `maxHp(t) = hp1 * K^(t-1)`（蓝 `hp1 = archer.hp`，红 `baseHp = red.baseHp`）；
  - 单支箭/近战 tier 伤害系数 `K^(t-1)`。
  - 一级兵当量 `E = Σ K^(btier_i - 1)`（HUD 大数字显示的“总兵力”就是 `E`）。
- **严格守恒**：`K` 个 tier `t` 兵与 `1` 个 tier `t+1` 兵的总伤害和总生命严格相等。只有槽位记录条数超过 `blueSlotCap` / `redSlotCap` 时才执行同 tier 的 `K 合 1` 超编收敛，并继承参与者的平均血量比例（残血合并不会凭空回满血）。
- **两种红兵生成入口分离**：`spawnRedGroupExact` 精确生成 `count` 只 Lv1 红兵（测试与定点构造用）；`spawnRedGroupBudget` 按一级红兵 HP 当量预算 `budget` 用 base-`K` 进制拆成各 tier 个数生成，超全局槽位再合并。蓝兵大批量加当量时，未超容量直接补 Lv1 模型保证“扩军肉眼可见”；一旦超容量先用 base-`K` 进制把新增当量拆成 `O(log n)` 个批次，复杂度不随逻辑人数线性爆炸。
- 视觉与血条：兵阶越高模型缩放越大（`tierVisualScale` 封顶）、颜色按兵阶调色板变化（蓝方 Lv1 鲜蓝→紫→青/金，红方 Lv1 浅红→深红）；`tier ≥ 2` 的红兵头顶用固定池 DOM 标签（最多 36 个，就近优先）显示真实剩余 HP 整数；Boss 显示大号 HP 数字与血条。

## 6. 近战与大锤 Boss

### 近战（按 HP 单体互殴，不做 1:1 同归于尽）
- 红兵向玩家锚点追踪（驻守兵受激活半径与 `guardLeash` 约束），进入 `meleeRange` 后停止前进避免重叠。
- 红兵冷却 `attackInterval` 到点时对最近 **1 个**蓝兵扣 `damageBase * K^(rtier-1)` 伤害；蓝兵按各自 `blueDamageInterval` 对 `meleeRange` 内最近 1 个红兵造成反击伤害。HP ≤ 0 才死亡回收。

### Boss FSM 与狂暴、增援
- 每段只有 1 只当前段 Boss（`world.bosses.length ≤ 1`）。Boss 血条数字即真实 HP。
- `approach`：横向以 `chaseXSpeed` 朝 `anchorX` 靠拢，纵向向 `min(boss.z, anchorZ + standoffDist)` 逼近（受存活石柱碰撞推出）；当与玩家锚点纵向距离 `|boss.z - anchorZ| ≤ slamTriggerDist` 时进入 `windup`。
- `windup`：红圈锁点固定为锁点瞬间玩家锚点 `(lockX = anchorX, lockZ = anchorZ)` 不再跟随；持续前摇后结算砸地：圈内蓝兵各扣 `boss.slamDamage` 真实伤害（Lv1 一击致命，高阶兵因血厚可残血扛住）。
- `recover`：硬直持续 `recover` 秒，期间 Boss **横向以 `chaseXSpeed * 1.25` 向 `anchorX` 靠拢**（方便玩家躲完锤回头输出时直线箭命中），随后回到 `approach`。
- **狂暴（防无限拉锯）**：`boss.elapsed ≥ enrageSeconds` 后，新一次举锤的前摇时长缩短为 `windup * enrageWindupFactor`。
- **持续红兵增援（还原广告 Boss 背后的人海）**：Boss 携带 `reinforceBudget`（随关卡/段按公式缩放，正式关卡非零；单测默认 0 关闭）和独立 `reinforceTimer`；每 `reinforceInterval` 秒在玩家与 Boss 之间、Boss 横向位置生成一组横向铺开的红兵（`reinforceCols`/`reinforceSpacing` 参数化、立即追击玩家），经全局守恒合并受 `redSlotCap` 约束。

## 7. 分段循环、多关卡与胜负

- 一关由 `curve.segmentsPerLevel`（默认 4）个段组成，每段数据统一为 `SegmentDef`（里程区间、门柱怪计划、Boss 参数、锤击伤害）。
- 段状态机 `segments.ts`（`world.currentSegment` 与 `world.segmentPhase` 为唯一状态源）：
  1. `approach`：自动前推，`anchorHoldZ = null`；到达 `seg.bossTriggerZ` 时生成该段 Boss 与护卫，进入 `boss`，停线 `anchorHoldZ = seg.playerHoldZ` 并立即夹住 `anchorZ`。
  2. `boss`：保持停线，直到 Boss 被击杀。`bossesKilled++` 并清理场上残余红兵；若为最后一段且 `blueCount > 0` → 立即 `victory`（清空残敌，不卡关）；否则进入 `intermission`（计时 `segment.intermissionSeconds`），放行推进。
  3. `intermission`：计时结束后 `currentSegment += 1`、实例化下一段门/柱/红兵内容并回到 `approach`。
- 镜头后沿回收：每 tick 从 `world.gates` 和 `world.pillars` 移除 `z < anchorZ - segment.despawnBehind` 的对象，渲染层同步销毁并释放非共享材质/几何资源，长里程下数组与显存均有界。
- **关卡与重开**：
  - 菜单自由选关（`level ≥ 1`，不锁死），显示 `localStorage` 记录的最高通关关卡。
  - 每关用 `levelSeed(level)` 作为默认种子（门阵/怪物布局固定，重玩同一关布局完全一致便于复盘）。
  - 每关独立标准开局：`initialBluePower(level)`（按 `levelGrowth^(level-1)` 缩放的初始当量，用 base-K 进制分配成初始兵阶槽位）与 `initialWeaponLevel(level)`，不继承上一关残兵或武器。
  - 失败 `blueCount <= 0`（若同帧已 victory 则不覆盖）。胜利界面提供「下一关」（主按钮）、蓝色六边形「重玩本关」与「返回菜单」；失败界面提供六边形重开与「返回菜单」。

## 8. 界面与视听

- 左上卡片：一级兵当量兵力（K/M/B 格式化）、当前关卡与段进度 `第 L 关 · 段 s/S`、场上模型数/上限与武器等级。
- 右上数值面板：理论 DPS（含装备乘区）、近 3 秒实测 DPS、Boss 状态与总血，可展开查看吃门当量增益、近战/锤击当量损失、击杀红兵与 FPS。
- 开始菜单、暂停、灰度失败墨带 + 蓝色六边形重开按钮、金色胜利缎带 + 统计卡片；全程序化 Canvas 水墨纹理、CanvasTexture 门牌（字号随字符数自适应）与 Web Audio 合成音效。
