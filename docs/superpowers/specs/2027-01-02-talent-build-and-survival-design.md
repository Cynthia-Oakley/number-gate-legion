# v0.6.0 天赋构筑与军团生存设计（解决「玩一会就腻」）

日期：2027-01-02 · 目标版本：`0.6.0`（minor：新增局内构筑玩法）

## 1. 问题诊断与设计依据

玩家反馈「这些游戏玩一会就觉得没意思了」，并明确要求天赋里加入**攻速、护盾、移动速度**等生存/机动能力（此前全偏攻击或根本没有）。结合代码核查与外部调研，根因与对策：

1. **打赢 Boss 零奖励，高潮被跳过**：`segments.ts` Boss 全灭只清场推进。改为**每个含 Boss 的段全灭时（非最终关底胜利）触发一次三选一天赋**，给每局明确的「打 Boss → 变强选构筑」节奏。
2. **选门与成长公式固定、跨局无差异**：门仍保留 `+N/×m` 算术乐趣，但在其上叠加**局内 Roguelite 天赋构筑**——不同天赋叠层与组合让每局长出不同 Build。外部调研（*Archero*/*Survivor.io* 的局内三选一、*Mob Control* 从纯数字门转向流派收集的 [Naavik 拆解](https://naavik.co/deep-dives/evolution-of-hybridcasual-deepdive/)、[Roguelite 构筑多样性论文](https://www.theseus.fi/bitstream/10024/886802/2/Hannula_Rama.pdf)）一致指向「技能协同与多流派 Build」是重玩动力核心。
3. **纯攻击天赋会变成站撸互秒**：按用户要求，卡池约 1/3 是**生存与护盾**（能量护盾、破盾震波、精钢铁甲、战地急救）、约 1/6 是**移速与攻速**（疾风战靴、急速箭袋、踏冰者冰抗），配合输出暴击、弹幕形态与独立触发的特效卡，形成护盾反击、疾风暴击、弹幕火力、冰面抗压等多种 Build，并能主动克制「冻结+重锤」组合。
4. **合并升阶后弹幕变稀、箭全是死板直线**：新增「精锐齐射」（高阶兵额外平行箭）与「扇面散射」（小角度斜箭，`vx != 0` 复用现有线段扫掠碰撞），让 Build 能显著改变弹幕形态；暴击命中与连锁闪电、爆炸、破盾震波提供强烈视觉反馈。

## 2. 非目标（Non-goals）

- 本轮**不做局外永久数值科技树**（避免永久属性膨胀破坏刚调好的平衡与开源版公平性）；仅将构筑图鉴与已拿天赋实时展示做完整。后续若要局外解锁起始流派可独立迭代。
- 不改「只左右横移、自动前进、正前方主箭直飞、K=3 守恒合成」核心规则。
- 天赋卡**不与特定武器门弹种强绑定**（因为吃任意武器门会全局换弹种，强绑弹种会导致换门后废掉一半天赋）；所有卡对当前任意弹种通用，或独立触发额外特效。
- 零外部美术/音频素材（UI 卡片、CSS 徽章、Three.js 粒子/扩散环/折线闪电与 Web Audio 合成音效全部程序生成）。

## 3. 核心机制与接口契约

### 3.1 三选一触发与模拟层冻结协议

- `World` 新字段：
  - `talentStacks: Record<string, number>`（各天赋当前层数，初始 `{}`）
  - `pendingTalentChoices: TalentOffer[]`（待选选项数组，正常为空或长度 `3`，每项 `{ id, rarity }` 或直接用 `TalentDef` 的纯数据快照 `{ id, name, rarity, tag, short, color, currentStacks, maxStacks }`——直接用 id 数组 `pendingTalentChoices: string[]` 更轻，UI 与文案函数按 id 查定义与描述，层数从 `talentStacks` 读）
  - `mods: RunModifiers`（由 `computeRunModifiers(talentStacks, balance, curve)` 纯函数算出的缓存修正器）
  - 护盾与状态字段：`blueShield = 0`、`shieldNoHitTimer = 0`（距上次护盾承伤秒数）、`shieldPulseCooldown = 0`、`frenzyCount = 0`、`frenzyTimer = 0`、`private lastRedKilledForFrenzy = 0`；配置 `talentBalance: TalentBalanceConfig`（构造参数 `talentBalance` 可覆盖，默认 `TALENT_BALANCE`）。
- 触发点：`updateSegments` 中 `segmentPhase === 'boss'` 且 `world.bosses.length === 0` 清场后，若不是关卡最终胜利分支且 `world.blueCount > 0` → `enterIntermission(world)` 并调用 `offerTalents(world)`（`world.pendingTalentChoices = rollTalentChoices(world)`，发 `SimEvent { type: 'talentOffer' }`）。
- **冻结**：`world.tick` 开头（`if (this.phase !== 'playing') return;` 之后）加：
  `if (this.pendingTalentChoices.length > 0) return;`
  世界时间、位置、敌人、Boss、箭与计时器原地冻结，`phase` 保持 `'playing'`（不触发暂停遮罩 DOM，由专属天赋选择弹窗接管）。
- **选择 API**：`world.chooseTalent(id: string): boolean`：仅当 `id` 在 `pendingTalentChoices` 中返回 true——`talentStacks[id] = (talentStacks[id] ?? 0) + 1`，立即执行选卡即时效果（如「战地急救」选卡全队回满血、「能量护盾」选卡立即补满盾、「军需补给」立即补兵回血），重算 `world.mods = computeRunModifiers(...)`，清空 `pendingTalentChoices`，发 `SimEvent { type: 'talentPicked', id }`。非法 id 或不在待选列表返回 false 且状态不变。

### 3.2 抽卡规则（确定性 `world.rng()`）

- 候选池：所有 `TALENT_DEFS` 中满足 `当前层数 < maxStacks` 且（若有 `requires` 则 `talentStacks[requires] > 0`）的卡，外加无限层的通用兜底卡 `supply`（`军需补给`）。
- 先按稀有度权重（普通/稀有/史诗可配）抽稀有度桶，在桶内非空且未在本轮已抽集合中的卡均匀随机选一张；若该稀有度桶候选已空则退到全候选池随机。抽取直到凑满 3 个**互不相同 id** 的选项（候选足够时不会重复）。
- `rollTalentChoices(world, rng = world.rng)` 为纯函数可单测：测试可验证满级卡不出现、`requires` 前置未满足不出现 `shield_pulse`、任意随机种子下恒返回 3 个不同 id。

### 3.3 伤害统一入口（护盾与减伤 100% 覆盖）

新建 `src/sim/systems/blueDamage.ts`：
```
damageBlue(world, b, rawDmg):
  dmg = max(0, rawDmg) * world.mods.damageTakenMul
  若 blueShield > 0：absorbed = min(blueShield, dmg * absorbRatio)；blueShield -= absorbed；dmg -= absorbed；shieldNoHitTimer = 0
  world.bhp[b] -= dmg
```
替换全部 6 处蓝兵扣血调用：`boss.ts` 锤击圆与冲撞脉冲、`hazards.ts` 并集灼烧/落石、`enemyShots.ts` 红矛、`combat.ts` 近战红兵伤害。任何天赋减伤与护盾都不会漏某种伤害类型。

护盾模型（团队护盾池）：
- 未持有 `shield_wall` 时最大护盾为 0；持有后 `maxShield = shieldBaseFlat + 当前蓝方E * shieldPoolPerE * stacks`（随军团当量成长，高关卡不贬值）。
- 承伤时护盾吸收 `absorbRatio`（默认 65%，剩余 35% 落到兵血）直至池空；`shieldNoHitTimer` 超过 `regenDelay`（4s）未承盾伤后，每秒回复 `maxShield * regenFractionPerSec`（0.3）。
- **破盾震波 `shield_pulse`**：当帧内 `blueShield` 由 `>0` 掉到 `0` 且 `shield_pulse` 已持有且冷却结束 → 以 `(anchorX, anchorZ)` 为中心、半径 `radius` 内所有红兵造成 `当前段 slamDamage * damageMulOfSlam` 伤害（统一压紧死红兵、计 `redKilled`、发 `mobDie`），并发 `shieldPulse` 事件，随后返还 `refundRatio` 护盾；冷却 `cooldown` 秒。

### 3.4 卡池（18 张，全部读配置 `TALENT_BALANCE`）

| id | 名称 | 稀有度 | 标签 | maxStacks | 每级/规则摘要（精确参数进 `TALENT_BALANCE`） |
|---|---|---|---|---:|---|
| `shield_wall` | 能量护盾 | rare | 生存 | 5 | 开启/扩充团队护盾池并立即补满（基础固定盾 + 按 E 比例盾），65% 承伤由盾吸收，脱战自动回盾 |
| `shield_pulse` | 破盾震波 | epic | 生存 | 3 | **前置 `shield_wall`**：护盾被打碎时释放范围冲击波伤红兵、返还部分盾（每层伤害系数更高） |
| `iron_armor` | 精钢铁甲 | common | 生存 | 4 | 所受全部伤害降低（每层 +10% 线性减伤，总减伤上限 50%） |
| `field_medic` | 战地急救 | common | 生存 | 4 | 每秒回复蓝兵最大生命（每层 +4%/s），且选卡立即全队回满血 |
| `attack_speed` | 急速箭袋 | common | 攻速 | 5 | 蓝兵攻速每层 +20%（`attackSpeedMul` 加算，最高 2 倍） |
| `move_speed` | 疾风战靴 | common | 机动 | 4 | 横向移动速度每层 +18%（线性加算） |
| `ice_walker` | 踏冰者 | rare | 机动 | 2 | 冰面减速抗性每层 +60%（同时作用于横移减速与冰面射速降低，2 层免疫冰面） |
| `power_shots` | 强攻重矢 | common | 输出 | 5 | 蓝箭基础伤害每层 +20% |
| `crit_chance` | 精准暴击 | rare | 暴击 | 4 | 暴击率每层 +12%（基础暴击率 5%，上限 65%），暴击伤害默认 1.8 倍并飘黄色暴击跳字 |
| `crit_damage` | 致命重击 | rare | 暴击 | 3 | 暴击伤害倍率每层 +0.6（基础 1.8） |
| `fan_spread` | 扇面散射 | epic | 弹幕 | 3 | 每次射击额外射左右各 `stacks` 支小角度斜箭（角度间隔 ~6.3°，斜箭伤害为单箭 32%），形成扇形弹幕 |
| `elite_salvo` | 精锐齐射 | rare | 弹幕 | 2 | `tier ≥ 2` 的高阶兵每次射击额外发射 `stacks` 支平行箭（每支伤害 55%），合成升阶弹幕不再变稀 |
| `pierce_aura` | 贯穿力场 | rare | 弹幕 | 2 | 所有蓝箭额外穿透目标数 +`stacks`（叠在弹种穿透数上） |
| `chain_bolt` | 连锁闪电 | epic | 特效 | 3 | 蓝箭命中红兵时 `22%` 概率弹射闪电至周围最多 `1+stacks` 个其它红兵（半径 6 内按距离从近到远选，伤害为单箭 50%，不递归触发闪电），发 `chainLightning` 线段事件 |
| `blast_rounds` | 爆裂弹头 | epic | 特效 | 3 | 蓝箭命中红兵时 `20%` 概率小范围爆炸，对半径内其它红兵造成范围伤害（半径 `1.8+0.5*stacks`、伤害比例 `0.3+0.1*stacks`），发 `blastBurst` 事件 |
| `execute` | 斩杀律动 | rare | 输出 | 3 | 对生命低于 35% 的红兵与 Boss，蓝箭伤害额外乘 `1 + 0.5*stacks` |
| `frenzy` | 战斗狂热 | rare | 攻速 | 3 | 击杀红兵叠狂热层（每击杀叠 1 层，上限 `10*stacks` 层，持续 4.5s 击杀刷新），每层狂热 +3% 攻速（与 `attackSpeedMul` 乘算） |
| `supply` | 军需补给 | common | 生存 | 9999 | 无限兜底卡：立即获得相当于当前一级兵当量 `15%` 的兵力增援并回复全队 25% 生命 |

### 3.5 特效与渲染/音效（纯表现消费事件与状态）

- `SimEvent` 新增：`talentOffer`、`talentPicked { id }`、`chainLightning { x1, z1, x2, z2 }`、`blastBurst { x, z, radius }`、`shieldPulse { x, z, radius }`；`arrowHit` 增加可选 `crit?: boolean`。
- `GameRenderer`：
  - 消费 `chainLightning`：在两点间生成短暂（0.22s）亮青色/金黄色 `THREE.Line` 折线（池化复用 ~24 条 `THREE.Line` 对象池，不用每次 new/dispose）并在命中点画粒子点，不调用重型几何释放（从场景移除并复用 buffer 属性 `setPositions`）。最简单稳妥：池化固定点数（如 5 段折线）`THREE.Line` 预分配 `BufferGeometry` + `Float32BufferAttribute`，每帧写位置、`needsUpdate = true`，超时 `visible = false`。
  - `blastBurst` 与 `shieldPulse` 复用现有 `spawnRing` 与 `spawnBurst`（橙黄爆炸环 / 蓝青护盾波环）。
  - `arrowHit` 带 `crit` 时加一撮金黄色粒子并在 `(x, z)` 弹出一个**池化浮动伤害数字 Sprite**（固定 20 个 `THREE.Sprite` 池循环复用，材质各自独立 map 指向按字符串缓存的 `CanvasTexture`（上限 ~160 张共享纹理 LRU 清空重建，普通伤害数字缓存如 `12`/`48`/`1.2k` 复用率高）；显示黄色大字向上飘 0.7s 渐隐，非暴击普通命中不弹数字避免满屏文字卡顿）。
  - **军团护盾视觉**：新增一个跟随方阵的半透明蓝色圆盘环/护盾气泡 mesh（`TorusGeometry` 躺平或薄圆柱透明蓝面），仅当 `world.blueShield > 1` 时显示在蓝方阵脚下/外围并随护盾比例脉冲亮度，玩家一眼看出「护盾还在」。
- 音效 `SoundSystem.playEvents`：消费 `talentOffer`（清脆号角上行三音）、`talentPicked`（欢快和弦琶音）、`shieldPulse`（低频能量波 + 噪声）、`chainLightning`（短促电火花高频噪声/方波，限制每帧最多 3 次防爆音）。全部纯 Web Audio 合成。

### 3.6 UI/HUD/图鉴/键盘守卫

- `HudCallbacks` 增 `onChooseTalent: (id: string) => void`。HUD 提供 `syncTalentPicker(world)`（在主循环每帧调用，内部比对当前 `world.pendingTalentChoices` 引用/id 串与已渲染签名避免每帧重建 DOM）和 `hideTalentPicker()`：
  - 打开全屏遮罩 `.ng-talent-overlay`（z-index 60，高于图鉴 50）：标题「战术天赋三选一」、副标题「按 1 / 2 / 3 或点击卡片，选择后立即继续战斗」，三张卡片含稀有度色条与徽章、`[1]` 快捷键角标、类型标签、当前 `Lv.x → Lv.x+1`、效果描述（调用 `src/config/talents.ts` 纯函数 `describeTalent(id, targetStacks, tb, b, curve)` 动态插值）、若是叠层卡显示「当前已有 N 层」。卡片真实 `<button>` 点击触发 `onChooseTalent`。
- `game.ts`：
  - 主循环在渲染后调 `hud.syncTalentPicker(world)`（或 tick 后立即调，保证及时弹出）；玩家点击卡片或按 `1/2/3` → `chooseTalentByIndex(idx)` → `world.chooseTalent(id)` 成功 → `sound.unlock()`（音效已解锁则直接播）、`hud.hideTalentPicker()`。
  - 键盘守卫：`pendingTalentChoices.length > 0` 时优先拦截 `1/2/3`（数字行 `Digit1..3` 与小键盘 `Numpad1..3`）消费选择；按 `R` 允许重开（重开时 `startLevel` 强制 `hideTalentPicker()`）；`Esc`/`P` 在此窗口不执行普通暂停切换（避免多层暂停状态错乱），图鉴按钮若被点则先选完天赋再开？简单处理：天赋窗口打开时右上角「玩法说明」按钮仍在更高或同级层，为避免遮挡冲突把天赋层设 `z-index: 55`（低于图鉴 50? 高于图鉴则点不到右上角按钮——右上角 `.ng-right-tools` z-index 20 < 55，天赋遮罩盖住右上角，玩家专心三选一即可，图鉴在菜单/暂停随时可看）。若天赋窗口开着按 `P`/`Esc` 忽略，`R` 重开可用。
  - 新增 **HUD 已选天赋摘要行**：在左上或右上信息区加一条 `.ng-talent-chips`（仅当有已拿天赋时显示），把 `talentStacks` 非 0 的天赋渲染成小胶囊 chip：`短名 Lv.x`（配天赋色边框），玩家随时看到自己组出的 Build；护盾存在时在其上方/下方加一条细蓝护盾条 `护盾 xx/xx`（也可并入详细数值或主行，做成小进度条直观）。暂停面板也加一行当前天赋汇总文本（可选，有 chips 行已够）。
- 图鉴 `guideData.ts` 新增第 5 个页签 **`talents`（「天赋构筑」）**：intro 说明触发规则（清完 Boss 段三选一、叠层、前置联动、选卡时世界冻结）、稀有度、流派搭配建议；正文条目含全部 18 张卡各一张卡（badge 用对应稀有度色，标题写卡名 + 稀有度与上限，bullets 用 `describeTalent` 当前满/1 级数值 + 机制说明 + 实战要点），以及「护盾与减伤是怎么结算的」「攻速与移速在哪生效」两张机制总览卡。更新 `tests/guide.test.ts` 页签顺序断言为 5 页签与关键词/无 undefined/NaN 检查。

### 3.7 仿真 Bot 自动选卡与平衡护栏

- `src/sim/ai.ts`：
  - 导出 `pickBotTalent(world, bot): string`：从 `world.pendingTalentChoices` 按 bot 画像打分选最高：
    - `smart`/`casual`：基础分 + 协同加分。给护盾卡好分数（`shield_wall` 基础高分），生存卡总数超过 4 层后降低 `iron_armor`/`field_medic` 权重避免全点肉导致超时；`chain_bolt`、`attack_speed`、`elite_salvo`、`fan_spread`、`power_shots`、`crit_chance` 给较高分，`ice_walker` 在冰原主题权重提高，有护盾时 `shield_pulse` 高分。用确定性 `world.rng` 破平分。
    - `greedy`：只按纯攻击牌面优先（`power_shots`/`attack_speed`/`crit_chance`/`execute`），生存分低。
    - `random`/`idle`：均匀随机选一个。
  - `runHeadlessLevel` 主循环内、`world.tick` 之前：`while (world.pendingTalentChoices.length > 0) world.chooseTalent(pickBotTalent(world, options.bot));` 保证无头仿真绝不卡在选择态。`HeadlessResult` 增加 `talentPicks: number`（总选卡次数）供 sim 脚本核对每局选卡频率合理（关卡约 2~6 次）。
- 数值护栏目标：加天赋后 `smart` 胜率保持高但不全卡死，Boss TTK 中位数仍在合理区间（约 4~16s，不被扇形箭+攻速瞬间全屏秒 Boss）；若 Boss 掉得太快，调低对 Boss 有效的扇形箭比例或配合 Boss HP 曲线微调，重跑 30 seeds 更新文档胜率表与 CI 区间。扇形斜箭与平行箭分配 `arrow.maxActive` 时**优先主直箭**（主直箭循环先跑完再跑斜箭/额外箭），保证极端满池时主火力不被挤占。

## 4. 验收标准

1. 全部新机制有单测（`tests/talents.test.ts` 覆盖触发冻结、`chooseTalent` 校验、抽卡去重/前置/满级排除/兜底、每张功能卡的实际数值效果：攻速、移速、护盾吸收与回盾/破盾波、减伤对锤/矛/火全生效、回血上限、冰抗 2 层全免、扇形斜箭 vx≠0、精锐齐射 tier≥2 多箭、穿透增加、闪电链邻近扣血不递归、爆炸范围伤害、斩杀阈值、狂热击杀叠攻速、补给兜底）。
2. 仿真：无头五档 bot 自动选卡跑完不卡死，模型与箭池安全、无 NaN；CI 梯度测试按新实测更新且仍满足「挂机全 0%、认真显著高于瞎打、无尽生存梯度」。
3. UI/浏览器：真实点击 Boss 打完或模拟触发到天赋弹窗，点卡片与按数字键 1/2/3 都能选卡继续；打开天赋时世界冻结；重开/回菜单正确清理弹窗；图鉴新增第 5 页签「天赋构筑」18 张卡数值正常显示。
4. `npm run lint && npm run test && npm run build && npm run check:credits` 全过，文档（CHANGELOG 归档 0.6.0、README、design、balance、architecture、AGENTS）同步，PR 合并、打 tag `v0.6.0`、Release 与 Pages 部署成功并线上复验。
