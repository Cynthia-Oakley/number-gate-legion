import { BALANCE, type BalanceConfig } from '../config/balance';
import { LEVEL_CURVE, type LevelCurveConfig } from '../config/levels';
import {
  describeTalent,
  getTalentDef,
  RARITY_META,
  TAG_LABEL,
  TALENT_BALANCE,
  TALENT_DEFS,
  type TalentBalanceConfig,
} from '../config/talents';

export type GuideTabId = 'tutorial' | 'ally' | 'enemy' | 'neutral' | 'talents';

export type BadgeShape = 'round' | 'square' | 'triangle' | 'diamond';

export interface GuideBadge {
  text: string;
  bg: string;
  shape?: BadgeShape;
}

export interface GuideEntry {
  id: string;
  title: string;
  subtitle?: string;
  badge: GuideBadge;
  bullets: string[];
  tip?: string;
}

export interface GuideTab {
  id: GuideTabId;
  label: string;
  intro: string;
  entries: GuideEntry[];
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const sec = (v: number): string => `${Number(v.toFixed(2))}s`;

export function buildGuideTabs(
  cfg: BalanceConfig = BALANCE,
  curve: LevelCurveConfig = LEVEL_CURVE,
  tb: TalentBalanceConfig = TALENT_BALANCE,
): GuideTab[] {
  const K = cfg.tier.mergeK;
  const blueCap = cfg.limits.blueSlotCap;
  const redCap = cfg.limits.redSlotCap;
  const b = cfg.boss;
  const bk = cfg.bossKinds;
  const wk = cfg.weaponKinds;
  const firePct = pct(wk.fire.splashRatio);
  const meteorWaves = Math.max(0, Math.floor(bk.meteor.waveCount));
  const burnLanePct = pct(1 / Math.max(1, bk.burn.laneCount));
  const denialNames = curve.bossDenialKinds
    .map((k) => (k === 'burn' ? '灼烧' : k === 'meteor' ? '落石' : k === 'freeze' ? '冻结' : k))
    .join('、');

  const tutorial: GuideTab = {
    id: 'tutorial',
    label: '新手教程',
    intro:
      '只左右横移、队伍自动向前冲、箭只向正前方直飞。先花 1 分钟看懂规则，再上手吃门扩军打 Boss。',
    entries: [
      {
        id: 'tut-quickstart',
        title: '30 秒快速上手（三步循环）',
        subtitle: '核心一句话：左右走位选门扩军，把队伍横移到目标正后方对齐直线箭',
        badge: { text: '入门', bg: '#1685f5', shape: 'round' },
        bullets: [
          '第 1 步 · 横移：只控制左右移动，队伍会自动向正前方推进，你不需要（也不能）前后移动。',
          '第 2 步 · 吃门扩军：吃蓝色加法门 +N 增加兵力、金色乘法门 ×m 放大全队总战力；看到红色危险圈/红道就横移躲开。',
          '第 3 步 · 集火 Boss：Boss 段会停线交战，把队伍横移到 Boss 正后方，让平行直箭全部射中 Boss；所有 Boss 被消灭后才算过完这一段。',
        ],
        tip: '箭不自动追踪敌人，站位就是瞄准。站着不动时你的箭不会拐弯去打斜后方的敌人。',
      },
      {
        id: 'tut-controls',
        title: '操作与快捷键一览',
        subtitle: '鼠标、触屏、键盘都能玩',
        badge: { text: '操作', bg: '#475569', shape: 'square' },
        bullets: [
          '鼠标左键/单指按住左右拖动：横向移动队伍（左右拖动方向与屏幕一致）。',
          '键盘 A/D 或 ← / →：左移 / 右移；W / S 与 ↑ / ↓ 不会影响移动。',
          `Esc 或 P：暂停与继续；R（大小写均可）：重开（关卡模式同布局重开，无尽模式换新随机种子重开）。`,
          '打开本图鉴：点主菜单「图鉴与新手教程」或右上角「玩法说明」。战斗中打开会自动暂停，按 Esc 或点「关闭说明」返回。',
        ],
      },
      {
        id: 'tut-hud',
        title: '数值面板怎么看',
        subtitle: '大数字不是人头数，而是“一级兵当量”',
        badge: { text: '面板', bg: '#0ea5e9', shape: 'round' },
        bullets: [
          `左上大数字 = 蓝方一级兵当量 E：把全队折算成一级小兵的总量（合并升阶不会改变它）。`,
          `模型 ${blueCap} 槽位：显示当前蓝兵模型数/上限（上限来自配置 blueSlotCap = ${blueCap}），超上限会自动升阶合并。`,
          '模型行末尾显示当前弹种（如「弓」「烈焰」）与武器等级 Lv.w；上方波次行显示当前关卡/段数或无尽坚持段数与已杀 Boss 数。',
          '右上理论 DPS（含装备）：按当前兵力与武器等级估算的理想总输出；实测 DPS（近3秒）：最近 3 秒实际造成的伤害，差距大说明箭打偏了或被墙挡住了。',
          '详细数值展开可看：吃门增兵收益、近战损失、锤击/冲撞损失、火冰落石飞矛损失与击杀红兵数。',
        ],
      },
      {
        id: 'tut-gate-math',
        title: '选门心法：什么时候加人，什么时候翻倍',
        subtitle: '学会算临界当量，收益差距非常大',
        badge: { text: '+N/×m', bg: '#d97706', shape: 'square' },
        bullets: [
          '当前总当量为 E 时，比较加法门 +k 与乘法门 ×m：当 E < k/(m-1)（这个数叫临界当量）选加法门，E > 临界值选乘法门。',
          '举例：E=5 时，+10 让战力变 15，×2 只变 10，选 +10；E=20 时，+10 变 30，×2 变 40，选 ×2。',
          '同一排只能吃一扇：抉择门带互斥规则，吃到任意一扇，同排其他门立即消失，所以提前把队伍对准想要的那列。',
          '连续多扇门若能依次吃到，“先吃加法门再加乘法门”永远比反过来多赚（先加后乘）。',
          '武器门同理：兵少时 +1 武器升级很香；队伍已很庞大时，高倍率乘法门收益可能更高，自己权衡。',
        ],
      },
      {
        id: 'tut-merge-survive',
        title: '兵阶合成与生存能力',
        subtitle: `为什么人多了不会挤满屏幕，也不亏战力`,
        badge: { text: `K=${K}`, bg: '#1d4ed8', shape: 'diamond' },
        bullets: [
          `守恒升阶：满 ${K} 个同级兵合成 1 个更高阶兵，单兵血量和单箭伤害都乘 K（基础倍率 K=${K}），总当量严格不变。`,
          `只有蓝兵模型超过 ${blueCap} 上限才自动合并；所以前期你会看到队伍变宽变厚，后期模型变少但每个兵更大、更强。`,
          '残血合并按比例继承血量（不会把残血全变满血）。高阶兵血量很厚，中一发锤击只会掉血而不一定死，低级兵则可能一击致命。',
          '红兵也一样按兵种和兵阶合并（不同兵种互不合并）。合并是提升单体强度的主要途径。',
        ],
      },
      {
        id: 'tut-boss-rules',
        title: '打 Boss 通用规则：双 Boss、虚弱窗口、组合与狂暴',
        subtitle: '躲招之后抓虚弱输出；组合有黑名单保护，拖太久会狂暴',
        badge: { text: 'Boss', bg: '#b91c1c', shape: 'round' },
        bullets: [
          `同屏最多 2 只 Boss${curve.allowSameKindPair ? '。' : '，且双 Boss 必为不同类型；'}带延迟登场的第二只 Boss 会先站着「准备」（可被射击但无虚弱加成），必须全部打死才过段。`,
          `组合黑名单：${denialNames}属于区域压制型技能，同屏最多 ${curve.maxDenialBossesPerSegment} 只，不会出现灼烧+落石这类双 AOE 无解局；「重锤+冻结」「重锤+冲撞」等互补连招则更常成对登场（各自可解、配合有压力）。`,
          `虚弱窗口：Boss 放完一轮大招后的恢复硬直会全身泛金光、HUD 显示「虚弱!」，此时你的箭伤害为正常的 ${b.recoverDamageMul} 倍！闪开技能后把队伍拉回 Boss 正后方集火是最高效打法。`,
          `高压互斥与血量校准：任意时刻最多 1 只 Boss 处于前摇或大招期；Boss 入场血量会根据你的当前火力在有限区间内做校准（下限 ${b.hpAdaptMinFactor} 倍、上限 ${b.hpAdaptMaxFactor} 倍），减少「秒蒸发」与「纯刮痧」两极分化，但吃门变强依然明显打得更快。`,
          `狂暴与增援：Boss 存活超过 ${sec(b.enrageSeconds)} 进入狂暴，前摇缩短为 ${pct(b.enrageWindupFactor)}；每隔约 ${sec(b.reinforceInterval)} 刷一波近战红兵增援，别光顾 Boss 不管小兵。`,
        ],
      },
      {
        id: 'tut-modes',
        title: '关卡挑战与无尽模式区别',
        subtitle: '两种模式在菜单顶部一键切换',
        badge: { text: '模式', bg: '#7c3aed', shape: 'square' },
        bullets: [
          '关卡挑战：自由加减选关（看菜单显示的主题预览），每关固定种子（固定种子 = 同一关每次开局与重开门位、Boss 组合完全一致，方便复盘练习），最后一波 Boss 全灭即胜利，可点「下一关」继续并自动记录最高通关关卡。',
          `无尽模式：每局地图与 Boss 组合随机；第 1 段固定多兵种伏击起步、第 2 段固定单只 Boss、每隔 ${curve.milestoneSegments} 段强制给一段补给丰收段（里程碑段，如第 ${curve.milestoneSegments}、${curve.milestoneSegments * 2} 段），前 2 段不会出精英双 Boss。`,
          '无尽模式永不通关，目标是尽可能坚持到更高段数、击败更多 Boss；每次开始与每次重开都会换新的随机种子，靠操作而不是背板。',
          '无尽最佳纪录自动保存在本地浏览器，结算时刷新纪录会显示 [新纪录]。',
        ],
      },
      {
        id: 'tut-tips-loop',
        title: '实战进阶小贴士',
        subtitle: '从广告级“看起来难”变成“稳定能赢”',
        badge: { text: '技巧', bg: '#059669', shape: 'triangle' },
        bullets: [
          '打柱子还是绕柱子：石柱同时挡我方箭和敌方红矛。想射柱后的门或 Boss，绕开柱子的 X 位置比硬拆 799 高血柱更快（除非就是要拆柱）。',
          '红矛来袭可躲到石柱侧后当掩体；投矛兵近身也不肉搏（只会边退边投矛）：用穿透箭越过前排点杀它，或躲到石柱后借柱子挡住红矛。',
          'Boss 前摇预警期间锁定的位置不再移动，前摇快结束时它锁哪你不在哪就安全；前摇结束后到下次预警前是安全输出窗口。',
          '开局前 2 段优先攒基础兵力和 1–2 级武器，别为了贪一个大门冲进密集红兵堆或火池里。',
        ],
      },
    ],
  };

  const ally: GuideTab = {
    id: 'ally',
    label: '我方单位',
    intro:
      '我方只有一种基础战斗单位——蓝色弓手小队，靠“数量（当量 E）× 兵阶 × 武器等级 × 弹种”四个乘区变强。',
    entries: [
      {
        id: 'ally-archer',
        title: '蓝方弓手（基础作战单位）',
        subtitle: '造型：蓝色方块身体 + 圆头；模型大小和色调随兵阶变化',
        badge: { text: '兵', bg: '#1685f5', shape: 'square' },
        bullets: [
          `生命上限：一级兵 ${cfg.archer.hp} HP，每升 1 阶生命乘 K（K=${K}）；受击扣真实 HP，归零才阵亡（不是一碰就没）。`,
          `射击：每隔 ${sec(cfg.archer.fireInterval)} 朝正前方射出平行箭，射程 ${cfg.archer.range}；箭速只朝前（速度向量无横向分量），绝不自动索敌拐弯。`,
          `近战反击：贴身有红兵时按冷却对最近 1 个红兵做近战反击（基础反击伤害随兵阶乘 K 放大）。`,
          '本体占位：蓝兵只被石柱挡路不穿模，敌方单位不与蓝兵碰撞挤位，只通过近战圈互相攻击。',
        ],
        tip: '站位即瞄准：让横排蓝兵的正前方避开石柱与边角，对准 Boss 或红兵纵列，命中率最高。',
      },
      {
        id: 'ally-tier-merge',
        title: '兵阶与守恒升阶机制',
        subtitle: '人多不爆屏，越合越强',
        badge: { text: `↑${K}`, bg: '#2563eb', shape: 'diamond' },
        bullets: [
          `每 K 个同级兵合成 1 个高 1 阶的兵（K=${K}）：高阶兵单兵最大生命 = 基础生命 × K^(阶-1)，箭伤与近战伤害也按 K^(阶-1) 放大。`,
          `一级兵当量 E = 所有蓝兵 Σ K^(阶-1)：合并前后 E 完全不变，加法门和乘法门对你的战力承诺不会打折扣。`,
          `蓝兵模型槽位上限 ${blueCap}：未满时吃 +N 逐个补新模型（队伍肉眼变宽）；超上限自动升阶合并，超巨型当量也能装下。`,
          '合并血量继承：新合并出的大兵继承参与者的平均血量百分比，残兵合并前可以先避战养一养。',
        ],
      },
      {
        id: 'ally-weapon-level',
        title: '武器等级 Lv.w 与多重平行箭',
        subtitle: '右上角“理论 DPS”随武器等级加速上涨的原因',
        badge: { text: 'Lv', bg: '#0891b2', shape: 'square' },
        bullets: [
          `吃任意武器门都会提升武器等级 w（关卡与无尽中默认每扇门加 ${curve.weaponGateValue} 级），不会重置或降低。`,
          `单箭伤害乘区：每级让单箭基础伤害乘 ${cfg.weapon.damageMul}（即当前倍率为 ${cfg.weapon.damageMul}^w）。`,
          `平行箭流数：每 ${cfg.weapon.streamsEveryLevels} 级多 1 条平行箭流，最多 ${cfg.weapon.maxStreams} 条，按固定间距并排射出。`,
          `开关影响：切换弹种只换弹种效果与单箭弹种倍率，不改变武器等级 w；每关开局武器等级按关卡初始配置重新计算（无尽从初始值起步）。`,
        ],
      },
      {
        id: 'ally-proj-arrow',
        title: '弹种一：弓（标准直箭）',
        subtitle: '初始默认弹种 · 青蓝/暖金色细箭',
        badge: { text: '弓', bg: '#2f8f9d', shape: 'square' },
        bullets: [
          `弹种伤害系数：${wk.arrow.damageMul}（即无额外增伤也无损，100% 基础伤害）。`,
          '无花哨特效，射速稳定、伤害直给；命中单个目标后箭即消失。',
          '吃「弓+N」武器门切回弓弹种并升武器等级，适合打单体 Boss 稳定输出。',
        ],
        tip: '通用保底弹种，没有短板，适合瞄准精确的玩家。',
      },
      {
        id: 'ally-proj-fire',
        title: '弹种二：烈焰（范围溅射）',
        subtitle: '弹种伤害系数略降，靠溅射清群怪',
        badge: { text: '焰', bg: '#ff6426', shape: 'round' },
        bullets: [
          `弹种伤害系数：${wk.fire.damageMul}。`,
          `命中红兵时，主目标吃全额箭伤，周围 ${wk.fire.splashRadius} 半径内的其他红兵吃 ${firePct} 溅射伤害（溅射不打主目标本身、也不连锁触发）。`,
          '子弹颜色为橙红色，命中时有橙色溅射粒子；溅射只对红兵群生效，对单个 Boss 只是普通单箭伤害。',
        ],
        tip: '最适合打密集红兵潮和伏击段；遇到单个大 Boss 时伤害略低于纯弓，可通过武器门灵活切换。',
      },
      {
        id: 'ally-proj-ice',
        title: '弹种三：寒冰（减速控制）',
        subtitle: '降低敌方移速与出手频率',
        badge: { text: '冰', bg: '#1cb5d9', shape: 'square' },
        bullets: [
          `弹种伤害系数：${wk.ice.damageMul}（略低，用控制换生存）。`,
          `命中红兵使其减速 ${sec(wk.ice.slowDuration)}：期间移速乘 ${wk.ice.slowMul}，近战攻击与投矛冷却速度乘 ${wk.ice.slowMeleeMul}。`,
          '被减速的红兵外观变成冰蓝色，很好辨认；冰蓝/冰白色箭矢一眼可辨。',
        ],
        tip: '对付冲锋兵突进和大群近战贴身特别有效；注意它只减速敌方单位，跟敌方冻结 Boss 的冰面（减速我方）是两回事。',
      },
      {
        id: 'ally-proj-pierce',
        title: '弹种四：穿透（一箭多杀）',
        subtitle: '穿透弹种系数高，专破纵列与掩体',
        badge: { text: '穿', bg: '#9333ea', shape: 'diamond' },
        bullets: [
          `弹种伤害系数：${wk.pierce.damageMul}（四弹种里单箭系数最高）。`,
          `一支箭最多连续命中 ${wk.pierce.pierceMaxTargets} 个目标：每命中 1 个目标扣血后扣 1 次穿透名额并越过目标背面继续直飞。`,
          `穿透对红兵、Boss、石柱一视同仁（打中石柱也会消耗 1 次穿透次数），每个目标只被同一支箭扣一次血。`,
        ],
        tip: '站位对准一排红兵或门柱直线时收益最大；也是点掉后排投矛兵和穿盾兵的利器。',
      },
      {
        id: 'ally-snapshot-follow',
        title: '在飞箭快照与阵型跟随细节',
        subtitle: '换弹种不会让半空中的旧箭变效果',
        badge: { text: '细节', bg: '#334155', shape: 'round' },
        bullets: [
          '发射快照：每支箭射出那一刻就记录了它的伤害、弹种、兵阶和剩余穿透次数；之后再吃武器门换弹种，只影响之后新射出的箭。',
          `阵型：蓝兵围绕你的锚点排成紧凑方阵（阵型宽度上限约 ${cfg.squad.maxWidth}），自动跟随移动；人多时方阵横向更宽，更容易擦到门也更容易蹭到危害边缘。`,
          '绕柱保护：蓝兵被前方石柱正挡路线时，会先侧向滑出柱宽再追队伍，不会卡在柱后漏吃前面的门。',
        ],
      },
    ],
  };

  const enemy: GuideTab = {
    id: 'enemy',
    label: '敌方单位',
    intro:
      '敌方包括 4 类地面红兵与 5 类首领 Boss。记住每种的外形、招牌技能和克制方法，就能有的放矢。',
    entries: [
      {
        id: 'enemy-melee',
        title: '近战红兵（基础近战兵）',
        subtitle: '红色小人，数量最多的基础敌人',
        badge: { text: '近', bg: '#dc2626', shape: 'square' },
        bullets: [
          `血量为一级基础红血 × K^(阶-1)，推进速度中等；苏醒后朝玩家锚点追击，驻守红兵在离出生地过远时会被拴住不追（驻守范围限制）。`,
          `贴身到近战距离后每 ${sec(cfg.red.attackInterval)} 对最近的 1 个蓝兵造成固定近战伤害（伤害随兵阶乘 K 放大）。`,
          '高阶近战兵血量厚、近战伤害也高，头顶会出现白底数字标签显示剩余真实 HP。',
        ],
        tip: '平行箭对齐纵列直射能高效成片收割；被贴身时用阵型厚度与近战反击硬吃少量交换。',
      },
      {
        id: 'enemy-shield',
        title: '盾兵（前排抗箭坦克）',
        subtitle: '外形带盾牌块、颜色偏深，占双份血量预算',
        badge: { text: '盾', bg: '#991b1b', shape: 'square' },
        bullets: [
          `高血量权重：血量预算倍率 hpMul = ${cfg.redKinds.shield.hpMul}（同样预算下个数更少但每个更耐打），移动速度稍慢（速度倍率 ${cfg.redKinds.shield.speedMul}）。`,
          `受箭减伤：被蓝箭射中时受到的伤害乘 ${cfg.redKinds.shield.arrowTakenMul}（比近战兵吃箭更硬）。`,
          '合并规则：盾兵只和盾兵合并，不会和普通近战兵合并。',
        ],
        tip: '正面硬射效率低：用穿透箭直接串过它打后排、用烈焰溅射烧周围兵，或横移绕开盾兵正面锋线。',
      },
      {
        id: 'enemy-rusher',
        title: '冲锋兵（高速突进兵）',
        subtitle: '冲得最快的一类红兵',
        badge: { text: '冲', bg: '#ea580c', shape: 'triangle' },
        bullets: [
          `移动速度倍率 ${cfg.redKinds.rusher.speedMul}（约为普通近战兵的 ${cfg.redKinds.rusher.speedMul} 倍），很容易从侧翼斜插冲进你的方阵。`,
          `血量预算倍率与普通兵相同（hpMul = ${cfg.redKinds.rusher.hpMul}），近战伤害倍率 ${cfg.redKinds.rusher.damageMul}。`,
          '外形为尖锥感较强的红色单位，跑起来阵型比其他红兵散得快。',
        ],
        tip: '寒冰弹减速或提前横移拉开距离风筝它，别被它从侧面切成两段阵型；优先点掉冲在最前的几只。',
      },
      {
        id: 'enemy-thrower',
        title: '投矛兵（远程红矛投射）',
        subtitle: '红色带长矛外观，保持距离投掷，不近战肉搏',
        badge: { text: '矛', bg: '#7f1d1d', shape: 'diamond' },
        bullets: [
          `战斗方式：靠近到约 ${cfg.red.throwerStopRange} 距离就停下（贴得太近还会后退保持距离），每隔约 ${sec(cfg.red.throwInterval)} 向你的蓝兵投掷红矛；投矛兵不进行近战互殴。`,
          '红矛投射物：沿抛出方向直飞（有飞行寿命上限），命中蓝兵按投掷者兵阶造成真实伤害并扣血。',
          '掩体规则：红矛会被仍然存活的石柱挡住——飞到石柱上的红矛直接消失，石柱就是你的盾牌！',
        ],
        tip: '躲在石柱后方/侧后方可白嫖挡矛（但注意石柱也会挡你的蓝箭！）；或用穿透弹越过前排点杀投矛兵。',
      },
      {
        id: 'enemy-red-merge-slow',
        title: '敌方兵阶、标签与减速识别',
        subtitle: '读懂红兵头顶数字和颜色变化',
        badge: { text: '识敌', bg: '#dc2626', shape: 'round' },
        bullets: [
          `敌方模型同样受槽位上限（红 ≤ ${redCap}）与守恒合并约束，按「兵种 + 兵阶」分桶合并，不会出现近战变盾兵的情况。`,
          `只有兵阶 ≥ 2 的红兵头顶才显示白色描边 HP 数字标签（就近优先显示，数量有池上限）；兵阶越高体型越大、颜色越深红。`,
          '被你的寒冰弹减速的红兵会暂时变成亮冰蓝色；敌方增援兵由 Boss 战中持续刷出，别只顾 Boss 完全不管身后包围。',
        ],
      },
      {
        id: 'boss-hammer',
        title: '首领 1：重锤 Boss（红圈锤击）',
        subtitle: '经典守门员 · 紫黑重锤与金棕甲',
        badge: { text: '锤', bg: '#7c3aed', shape: 'round' },
        bullets: [
          `预警：前摇 ${sec(b.windup)}（进入前摇瞬间锁定圆心，不再跟随你移动），红色圆圈半径 ${b.slamRadius}。`,
          `伤害：砸地对圆圈内每个蓝兵造成 Boss 当前锤伤的真实伤害（基础锤伤随关卡/段缩放），低级兵通常一击致命，高阶兵可硬扛掉血。`,
          '虚弱窗口：砸完进入恢复硬直（公共恢复约 ' +
            sec(b.recover) +
            ` 秒），泛金光期间承伤 ×${b.recoverDamageMul}，是回身集火的最佳窗口。`,
        ],
        tip: '前摇一开始立刻纯左右横移跑出红圈，站在圈外等锤子落地再回身输出——千万不要在圈边来回试探。',
      },
      {
        id: 'boss-charger',
        title: '首领 2：冲撞 Boss（纵向红道冲锋）',
        subtitle: '铁灰红甲带头顶尖锥撞角',
        badge: { text: '撞', bg: '#b91c1c', shape: 'square' },
        bullets: [
          `预警：前摇 ${sec(bk.charger.windup)}，锁定一条纵向红色车道（宽 ${bk.charger.width}），车道位置锁定后不再横移。`,
          `冲撞：前摇结束后持续 ${sec(bk.charger.activeDuration)}，在固定 X 位置沿纵向红道来回高速冲撞（速度 ${bk.charger.speed}），对车道内贴身蓝兵按间隔扣冲击伤害。`,
          '车道范围：红道会显示在地面，纵向覆盖范围相当长，往前后跑很难跑出车道。',
        ],
        tip: '看到红道直接横移离开这条 X 走廊！红道外随便你怎么站输出，等它冲完回硬直再打。',
      },
      {
        id: 'boss-burn',
        title: '首领 3：灼烧地板 Boss（单块 1/3 火带）',
        subtitle: `熔岩橙红造型 · 只占道路 ${burnLanePct}，高阶兵抗烧`,
        badge: { text: '火', bg: '#ea580c', shape: 'round' },
        bullets: [
          `提前预警：前摇 ${sec(bk.burn.windup)} 一开始就在地面亮起琥珀色预警框——道路横向三等分（每段宽为路面的 ${burnLanePct}）中随机选中一段，给你整个前摇时间走出该段。`,
          `燃烧范围：预警结束才点燃，只烧这一块宽 1/${bk.burn.laneCount}、纵深 ${bk.burn.zoneDepth} 的矩形火带（净燃烧 ${sec(bk.burn.duration)}），另外两段路面全程无火！新预警会直接替换未熄的旧火，全场最多一块火带，绝不重叠多扣。`,
          `固定伤害抗烧：点燃后每 ${sec(bk.burn.tickInterval)} 烧一次，每跳扣固定伤害（基础锤伤快照 × ${bk.burn.damageMul}），不再按最大生命百分比扣！1 阶小兵怕火，高阶兵血厚能硬扛多跳。出招后恢复 ${sec(bk.burn.recover)} 进入虚弱窗口（承伤 ×${b.recoverDamageMul}）。`,
        ],
        tip: '前摇亮起哪段琥珀框就往另外两段横移，框外完全无火。队伍合成出 3 阶以上高阶兵后，偶尔蹭一下火也不会像 1 阶小兵那样快速减员。',
      },
      {
        id: 'boss-freeze',
        title: '首领 4：冻结控制 Boss（冰面减速场）',
        subtitle: '冰蓝白造型 · 不直接扣血的控制型首领',
        badge: { text: '冻', bg: '#38bdf8', shape: 'round' },
        bullets: [
          `施放：前摇 ${sec(bk.freeze.windup)} 撒布 ${bk.freeze.patchCount} 片冰蓝圆盘（半径 ${bk.freeze.radius}），持续 ${sec(bk.freeze.duration)}，冰面总面积受覆盖率上限约束。`,
          `效果：冰面本身完全不扣血！站在冰面上的蓝兵射速变为正常的 ${pct(bk.freeze.shootRateMul)}、你的横向移动速度变为 ${pct(bk.freeze.moveMul)}。`,
          '恢复：一旦离开冰面圆盘，射速与移动速度立刻恢复正常。它常和重锤搭档出场：踩冰移速慢时更难跑出红圈，所以落冰瞬间就优先挪到干净地面。',
        ],
        tip: '冻结期硬站冰里输出会掉很多 DPS：把队伍横移出一小步离开冰盘就能恢复满速射击；若搭档是重锤，务必给锤圈留出走位余量。',
      },
      {
        id: 'boss-meteor',
        title: '首领 5：落石 Boss（锁定区多波轰炸）',
        subtitle: '深灰金配色 · 锁定轰炸区，离开原位就能躲',
        badge: { text: '石', bg: '#6b7280', shape: 'triangle' },
        bullets: [
          `施放：前摇 ${sec(bk.meteor.windup)} 锁定你当前位置为轰炸中心，随后连发 ${meteorWaves} 波落石（每隔 ${sec(bk.meteor.interval)} 一波、每波 ${bk.meteor.perWave} 颗，一轮共 ${meteorWaves * bk.meteor.perWave} 颗），随后进入 ${sec(bk.meteor.recover)} 的虚弱恢复。`,
          `落点不追人：所有落点围绕「前摇锁定时的位置」横向 ±${Number((bk.meteor.spreadX / 2).toFixed(2))}、纵向 ±${Number((bk.meteor.spreadZ / 2).toFixed(2))} 散布——开始轰炸后你横移走开，后续波次仍砸在老地方，不会跟着人跑。`,
          `预警与伤害：每颗落石红圈倒计时 ${sec(bk.meteor.fallTime)}（内圈深红圆盘涨满外圈即爆炸，半径 ${bk.meteor.radius}），造成锤伤 ×${bk.meteor.damageMul} 的固定伤害；同一帧重叠爆炸只结算一次最大伤害。`,
        ],
        tip: '前摇结束锁定位置后就朝干净方向果断横移出红圈群，不要原地左右小幅抖动；等这轮石头落完再回身吃它的虚弱输出窗口。',
      },
    ],
  };

  const neutral: GuideTab = {
    id: 'neutral',
    label: '中立单位',
    intro:
      '中立物件（门、石柱）不属于哪一方，靠触碰或碰撞规则与双方互动：门帮你扩军，石柱既挡箭也能当掩体。',
    entries: [
      {
        id: 'gate-add',
        title: '加法门 +N（蓝色数字牌）',
        subtitle: '最直接的扩军来源',
        badge: { text: '+N', bg: '#1685f5', shape: 'square' },
        bullets: [
          '效果：让你的蓝方一级兵当量 E 精确增加 N（牌面写几就加几，受全局一致公式缩放）。',
          `补兵方式：场上模型未满 ${blueCap} 时直接增加新的小兵模型；超上限时自动折算成更高兵阶模型，总当量一分不少。`,
          '不挡箭：所有门牌对双方箭矢都是透明的，只有你的蓝兵碰到门才会触发。',
        ],
      },
      {
        id: 'gate-mul',
        title: '乘法门 ×m（金色数字牌）',
        subtitle: '滚雪球的核心放大器',
        badge: { text: '×m', bg: '#d97706', shape: 'square' },
        bullets: [
          '效果：把你当前全队一级兵当量直接乘以 m（如 ×2 翻倍、×3 三倍），超出模型槽位自动守恒升阶。',
          '适用时机：队伍基数大时吃乘法门收益爆炸；队伍还很小时先看临界当量公式，小基数下吃加法门更划算。',
          '金色非互斥大奖门：部分乘法门单独藏在高血石柱后方且无互斥组，可以配合前面的抉择门连续吃到。',
        ],
      },
      {
        id: 'gate-group-micro',
        title: '抉择门组与微门链',
        subtitle: '同排互斥 vs 连续扫吃',
        badge: { text: '互斥', bg: '#1e40af', shape: 'square' },
        bullets: [
          '抉择门互斥：同一排并排的几扇门属于同一互斥组（groupId），你的任意蓝兵碰到其中一扇，整排其他门立刻全部消失，所以只会生效一扇。',
          '微门链（左路一串小蓝门）：没有互斥组的连续小加法门，可以一路扫过去连吃多扇积少成多，链前通常有一根低血小石柱守着。',
          '防误吃保护：所有武器门都摆放在抉择门排之间的安全间隙，触发范围与抉择门不重叠——你想吃抉择门时不会被挤着连带吃掉旁边的武器门。',
        ],
      },
      {
        id: 'gate-weapon',
        title: '四色武器门（弹种门）识别与规则',
        subtitle: '宽门牌，四种颜色对应四种弹种',
        badge: { text: '武', bg: '#0f766e', shape: 'square' },
        bullets: [
          '识别与牌面：弓门「弓+N」、烈焰门「烈焰+N」、寒冰门「寒冰+N」、穿透门「穿透+N」，门体颜色与对应子弹颜色一致，文字取自同一套标签函数。',
          `拾取手感：武器门牌面宽、拾取判定半宽为 ${cfg.gate.weaponHalfWidth}（比普通门更宽），方便横移路过顺手吃到。`,
          `效果与面值：武器门不增减人数，吃后同时把武器等级提升面值并切换为对应弹种；当前配置面值固定为 ${curve.weaponGateValue}。`,
          '无尽防膨胀规则：无尽模式里武器门面值恒为上述固定值、绝不随段数指数放大，武器门数量也每段固定，避免后期伤害倍率爆炸导致Boss出场即蒸发。',
        ],
        tip: '切弹种前看一眼牌面颜色：如果你正要集火单体 Boss，别把顺手的穿透或烈焰换成低单箭系数的寒冰。',
      },
      {
        id: 'neutral-pillar',
        title: '石柱（低血小柱与高血大柱）',
        subtitle: '既挡蓝箭也挡红矛的路面障碍物',
        badge: { text: '柱', bg: '#8a8478', shape: 'square' },
        bullets: [
          `血量显示：灰色方块石柱正中写着它的真实剩余 HP——低血小柱（第 1 关基础 ${curve.pillarLowHp} 血）守微门链，高血大柱（第 1 关经典 ${curve.pillarHighHp} 血）后藏乘法门大奖；高关卡石柱血量随关卡公式缩放。`,
          '双向挡箭：蓝箭射到石柱上会被石柱挡住并扣石柱耐久（破柱有碎裂粒子与事件），敌方投矛兵的红矛同样会被石柱挡住销毁！',
          '碰撞规则：石柱不阻挡你的队伍锚点前进（你可以直接穿过柱位继续前推），但单个蓝兵模型不会穿模石柱（会自动侧向绕开）。',
          '打柱策略：想用箭拆高血 799 型柱要花费不少集火时间，多数情况下横移绕过柱子、直接吃柱后或侧面的门效率更高。',
        ],
        tip: '投矛兵多的段落（如落石枪林主题），石柱是天然掩体：把石柱放在你与投矛兵之间，红矛全被柱子吃掉，蓝箭只从柱间空隙穿过去。',
      },
    ],
  };

  const talents: GuideTab = {
    id: 'talents',
    label: '天赋构筑',
    intro:
      '每清完一个含 Boss 的段会触发「三选一天赋」，世界冻结等你选。18 张卡覆盖输出暴击、护盾生存、攻速与移速机动、弹幕形态与触发特效，可叠层升级并组合出不同流派。',
    entries: [
      {
        id: 'talent-rules',
        title: '天赋获取规则：Boss 段奖励三选一',
        subtitle: '打 Boss 掉构筑机会，选卡时世界完全冻结',
        badge: { text: '规则', bg: '#7c3aed', shape: 'round' },
        bullets: [
          `触发时机：每清完一个含有 Boss 的段（关底最终通关胜利除外）会弹出天赋三选一；关底决战胜利前，每清完一个含 Boss 的段就能拿 1 次（一关通常能拿 2～5 次），无尽模式每清一个 Boss 段都能选。`,
          `叠层与满级：同名卡可重复选来升级（Lv.1 → Lv.2…），达到该卡最大层数后自动从卡池移除；有前置要求的卡（如「破盾震波」需先拿「能量护盾」）在未满足前置时不会出现。`,
          '稀有度与操作：卡片分普通（蓝）、稀有（紫）、史诗（金）三档稀有度；弹出时战斗世界完全暂停计时与移动，用鼠标点击卡片或按键盘数字键 1 / 2 / 3 选择，选完立即继续战斗。',
          '左上角构筑栏：已拿到的天赋会以彩色胶囊显示简称与等级（鼠标悬停看当前等级效果）；有了能量护盾后左上还会出现蓝色护盾条。',
        ],
        tip: '别只堆一种属性：纯堆输出遇到高压 Boss 容易被减员，拿 1~2 张生存/护盾或移速卡能大幅提高中后期容错率。',
      },
      {
        id: 'talent-shield-rules',
        title: '护盾、减伤与回血的结算方式',
        subtitle: '团队护盾池优先吸收伤害，破盾有联动',
        badge: { text: '盾', bg: '#0284c7', shape: 'square' },
        bullets: [
          `能量护盾：拥有「能量护盾」后生成团队共享护盾池，上限随你的军团总当量 E 成长。蓝兵受到任何伤害时，护盾先承担 ${pct(tb.shield.absorbRatio)}（剩余部分落到兵血），盾空后伤害才全额扣血。`,
          `自动回盾：护盾最后一次承伤起经过 ${tb.shield.regenDelay}s 未再承盾伤，每秒自动回复最大护盾的 ${pct(tb.shield.regenFractionPerSec)}。战斗世界冻结选卡时不会掉血也不回盾。`,
          `统一减伤：「精钢铁甲」按乘区上限降低所有来源对蓝兵的伤害（锤击/冲撞/火带/落石/近战/红矛全部生效，减伤上限 ${pct(tb.armor.maxReduction)}），与护盾同时存在时先减伤再由护盾分担。`,
          '破盾震波联动：护盾被一次伤害打空的瞬间触发范围冲击波炸伤周围红兵并回一口盾（有短冷却防连续刷）。所以护盾流不是怂——破盾本身也是你的武器！',
        ],
        tip: '想要坦度选「能量护盾 + 精钢铁甲」，想又肉又能打选「能量护盾 + 破盾震波」，怕丢兵选「战地急救」持续回血。',
      },
      ...TALENT_DEFS.map((d) => {
        const rar = RARITY_META[d.rarity];
        const refLv = d.maxStacks >= 999 ? 1 : Math.min(d.maxStacks, 3);
        const bullets = [
          `1 级效果：${describeTalent(d.id, 1, tb)}`,
          d.maxStacks >= 999
            ? '叠加上限：不限次数，任何已选卡满级或候选不足时都可能作为保底出现。'
            : `${refLv} 层参考：${describeTalent(d.id, refLv, tb)}`,
        ];
        if (d.requires) {
          bullets.push(
            `前置联动：需要先在本局拿到过「${getTalentDef(d.requires).name}」，否则不会出现在三选一中。`,
          );
        }
        return {
          id: `talent-${d.id}`,
          title: `${d.name}（${rar.label}）`,
          subtitle: `${TAG_LABEL[d.tag]} · 最大层数 ${d.maxStacks >= 999 ? '不限' : `${d.maxStacks} 层`}`,
          badge: {
            text: d.short,
            bg: d.color,
            shape: (d.rarity === 'epic'
              ? 'diamond'
              : d.rarity === 'rare'
                ? 'square'
                : 'round') as GuideEntry['badge']['shape'],
          },
          bullets,
          tip: d.tip,
        };
      }),
    ],
  };

  return [tutorial, ally, enemy, neutral, talents];
}
