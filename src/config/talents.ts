export type TalentRarity = 'common' | 'rare' | 'epic';

export type TalentTag = 'survival' | 'mobility' | 'offense' | 'projectile' | 'proc' | 'crit';

export interface TalentDef {
  id: string;
  name: string;
  short: string;
  rarity: TalentRarity;
  tag: TalentTag;
  maxStacks: number;
  requires?: string;
  color: string;
  tip: string;
}

export interface TalentBalanceConfig {
  offerCount: number;
  rarityWeights: { common: number; rare: number; epic: number };
  shield: {
    absorbRatio: number;
    basePoolFlat: number;
    poolPerEPerStack: number;
    regenDelay: number;
    regenFractionPerSec: number;
  };
  shieldPulse: {
    radius: number;
    damageMulPerStack: number;
    refundRatio: number;
    cooldown: number;
  };
  armor: { reductionPerStack: number; maxReduction: number };
  medic: { healPerSecRatioPerStack: number; instantHealRatioOnPick: number };
  attackSpeed: { perStack: number };
  moveSpeed: { perStack: number };
  iceWalker: { resistPerStack: number };
  powerShots: { damageMulPerStack: number };
  crit: {
    baseChance: number;
    chancePerStack: number;
    maxChance: number;
    baseMul: number;
    mulPerStack: number;
  };
  fan: { angleStepRad: number; sideDamageRatio: number };
  eliteSalvo: { minTier: number; extraDamageRatio: number };
  pierce: { extraPerStack: number };
  chain: { procChance: number; baseTargets: number; damageRatio: number; radius: number };
  blast: {
    procChance: number;
    baseRadius: number;
    radiusPerStack: number;
    baseRatio: number;
    ratioPerStack: number;
  };
  execute: { hpThresholdRatio: number; damageMulPerStack: number };
  frenzy: { capPerStack: number; duration: number; attackSpeedPerFrenzy: number };
  supply: { addPowerRatio: number; healRatio: number };
}

export interface RunModifiers {
  damageMul: number;
  attackSpeedMul: number;
  moveSpeedMul: number;
  iceResist: number;
  critChance: number;
  critMul: number;
  damageTakenMul: number;
  shieldAbsorbRatio: number;
  healPerSecRatio: number;
  shieldEnabled: boolean;
  shieldMaxFlat: number;
  shieldPoolPerE: number;
  fanStacks: number;
  eliteSalvoStacks: number;
  extraPierce: number;
  chainStacks: number;
  blastStacks: number;
  executeStacks: number;
  frenzyCardStacks: number;
  shieldPulseStacks: number;
}

export const TALENT_BALANCE: TalentBalanceConfig = {
  offerCount: 3,
  rarityWeights: { common: 56, rare: 35, epic: 9 },
  shield: {
    absorbRatio: 0.65,
    basePoolFlat: 30,
    poolPerEPerStack: 1.5,
    regenDelay: 4,
    regenFractionPerSec: 0.3,
  },
  shieldPulse: {
    radius: 8.5,
    damageMulPerStack: 3.2,
    refundRatio: 0.35,
    cooldown: 2.5,
  },
  armor: { reductionPerStack: 0.1, maxReduction: 0.5 },
  medic: { healPerSecRatioPerStack: 0.04, instantHealRatioOnPick: 1 },
  attackSpeed: { perStack: 0.2 },
  moveSpeed: { perStack: 0.18 },
  iceWalker: { resistPerStack: 0.6 },
  powerShots: { damageMulPerStack: 0.2 },
  crit: { baseChance: 0.05, chancePerStack: 0.12, maxChance: 0.65, baseMul: 1.8, mulPerStack: 0.6 },
  fan: { angleStepRad: 0.11, sideDamageRatio: 0.32 },
  eliteSalvo: { minTier: 2, extraDamageRatio: 0.55 },
  pierce: { extraPerStack: 1 },
  chain: { procChance: 0.22, baseTargets: 1, damageRatio: 0.5, radius: 6 },
  blast: {
    procChance: 0.2,
    baseRadius: 1.8,
    radiusPerStack: 0.5,
    baseRatio: 0.3,
    ratioPerStack: 0.1,
  },
  execute: { hpThresholdRatio: 0.35, damageMulPerStack: 0.5 },
  frenzy: { capPerStack: 10, duration: 4.5, attackSpeedPerFrenzy: 0.03 },
  supply: { addPowerRatio: 0.15, healRatio: 0.25 },
};

export const RARITY_META: Record<TalentRarity, { label: string; color: string }> = {
  common: { label: '普通', color: '#3b82f6' },
  rare: { label: '稀有', color: '#8b5cf6' },
  epic: { label: '史诗', color: '#f59e0b' },
};

export const TAG_LABEL: Record<TalentTag, string> = {
  survival: '生存护盾',
  mobility: '机动走位',
  offense: '攻击强化',
  projectile: '弹幕形态',
  proc: '特效触发',
  crit: '暴击流派',
};

export const TALENT_DEFS: TalentDef[] = [
  {
    id: 'shield_wall',
    name: '能量护盾',
    short: '护盾',
    rarity: 'rare',
    tag: 'survival',
    maxStacks: 5,
    color: '#38bdf8',
    tip: '护盾替全队分担大部分伤害，脱战几秒后自动回满；配合「战地急救」或高阶兵站场更稳。',
  },
  {
    id: 'shield_pulse',
    name: '破盾震波',
    short: '震波',
    rarity: 'epic',
    tag: 'survival',
    maxStacks: 3,
    requires: 'shield_wall',
    color: '#0ea5e9',
    tip: '护盾流核心输出：大胆用护盾吃下一波攻击，破盾瞬间反炸周围红兵并回一口盾。',
  },
  {
    id: 'iron_armor',
    name: '精钢铁甲',
    short: '铁甲',
    rarity: 'common',
    tag: 'survival',
    maxStacks: 4,
    color: '#64748b',
    tip: '减少所有类型受到的伤害（锤击、冲撞、灼烧、落石、近战、红矛全部生效），前期越早拿收益越稳。',
  },
  {
    id: 'field_medic',
    name: '战地急救',
    short: '急救',
    rarity: 'common',
    tag: 'survival',
    maxStacks: 4,
    color: '#22c55e',
    tip: '选中立刻全队回满血救急，之后持续回血保住残血兵，减少每段滚雪球减员。',
  },
  {
    id: 'attack_speed',
    name: '急速箭袋',
    short: '攻速',
    rarity: 'common',
    tag: 'offense',
    maxStacks: 5,
    color: '#eab308',
    tip: '所有蓝兵射得更快，叠高后能更快打穿 Boss 与盾兵前排。',
  },
  {
    id: 'move_speed',
    name: '疾风战靴',
    short: '移速',
    rarity: 'common',
    tag: 'mobility',
    maxStacks: 4,
    color: '#14b8a6',
    tip: '横移更快，躲锤圈/跨出灼烧 1/3 火带更轻松，也更容易在门前微调吃到想要的门。',
  },
  {
    id: 'ice_walker',
    name: '踏冰者',
    short: '踏冰',
    rarity: 'rare',
    tag: 'mobility',
    maxStacks: 2,
    color: '#06b6d4',
    tip: '专门克制「冻结 Boss + 重锤」组合：叠满两层完全无视冰面移速与射速惩罚。',
  },
  {
    id: 'power_shots',
    name: '强攻重矢',
    short: '强攻',
    rarity: 'common',
    tag: 'offense',
    maxStacks: 5,
    color: '#ef4444',
    tip: '朴实无华的稳定伤害提升，对所有兵阶、所有弹种都生效。',
  },
  {
    id: 'crit_chance',
    name: '精准暴击',
    short: '暴击',
    rarity: 'rare',
    tag: 'crit',
    maxStacks: 4,
    color: '#f97316',
    tip: '提升暴击率，暴击命中会跳出金黄色大数字；搭配「致命重击」收益翻倍。',
  },
  {
    id: 'crit_damage',
    name: '致命重击',
    short: '暴伤',
    rarity: 'rare',
    tag: 'crit',
    maxStacks: 3,
    color: '#ea580c',
    tip: '提高暴击时的伤害倍率，配合「精准暴击」把输出拉高一个档次。',
  },
  {
    id: 'fan_spread',
    name: '扇面散射',
    short: '散射',
    rarity: 'epic',
    tag: 'projectile',
    maxStacks: 3,
    color: '#d946ef',
    tip: '额外射出左右斜向扇形箭雨，专门清理正前方打不到的两侧红群，视觉上告别死板直线箭。',
  },
  {
    id: 'elite_salvo',
    name: '精锐齐射',
    short: '齐射',
    rarity: 'rare',
    tag: 'projectile',
    maxStacks: 2,
    color: '#2563eb',
    tip: '高阶兵每次多射平行箭，缓解合并升阶后箭幕变稀的问题，鼓励攒高阶兵团。',
  },
  {
    id: 'pierce_aura',
    name: '贯穿力场',
    short: '穿透',
    rarity: 'rare',
    tag: 'projectile',
    maxStacks: 2,
    color: '#9333ea',
    tip: '所有蓝箭都能额外穿透敌人，射穿前排兵潮直取后排投矛兵与 Boss。',
  },
  {
    id: 'chain_bolt',
    name: '连锁闪电',
    short: '闪电',
    rarity: 'epic',
    tag: 'proc',
    maxStacks: 3,
    color: '#a855f7',
    tip: '一箭射中引发连锁闪电在兵群里跳跃，清密集兵潮效率极高。',
  },
  {
    id: 'blast_rounds',
    name: '爆裂弹头',
    short: '爆裂',
    rarity: 'epic',
    tag: 'proc',
    maxStacks: 3,
    color: '#dc2626',
    tip: '箭矢命中概率引发小范围爆炸，配合攻速或扇面散射触发频率更高。',
  },
  {
    id: 'execute',
    name: '斩杀律动',
    short: '斩杀',
    rarity: 'rare',
    tag: 'offense',
    maxStacks: 3,
    color: '#b91c1c',
    tip: '对残血红兵和残血 Boss 大幅增伤，专门加快 Boss 战收尾、减少狂暴风险。',
  },
  {
    id: 'frenzy',
    name: '战斗狂热',
    short: '狂热',
    rarity: 'rare',
    tag: 'offense',
    maxStacks: 3,
    color: '#e11d48',
    tip: '杀红兵叠攻速，先清一波小兵攒满狂热再集火 Boss 手感极佳；要和攻速/穿透搭配。',
  },
  {
    id: 'supply',
    name: '军需补给',
    short: '补给',
    rarity: 'common',
    tag: 'survival',
    maxStacks: 9999,
    color: '#16a34a',
    tip: '随时能选的稳健保底卡：立刻补兵并回血，不知道选什么选它也不亏。',
  },
];

const BY_ID = new Map<string, TalentDef>(TALENT_DEFS.map((d) => [d.id, d]));

export function getTalentDef(id: string): TalentDef {
  const d = BY_ID.get(id);
  if (!d) throw new Error(`unknown talent id: ${id}`);
  return d;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function computeRunModifiers(
  stacks: Readonly<Record<string, number>>,
  tb: TalentBalanceConfig = TALENT_BALANCE,
): RunModifiers {
  const s = (id: string) => Math.max(0, stacks[id] ?? 0);
  const shieldStacks = s('shield_wall');
  return {
    damageMul: 1 + tb.powerShots.damageMulPerStack * s('power_shots'),
    attackSpeedMul: 1 + tb.attackSpeed.perStack * s('attack_speed'),
    moveSpeedMul: 1 + tb.moveSpeed.perStack * s('move_speed'),
    iceResist: Math.min(1, tb.iceWalker.resistPerStack * s('ice_walker')),
    critChance: Math.min(
      tb.crit.maxChance,
      tb.crit.baseChance + tb.crit.chancePerStack * s('crit_chance'),
    ),
    critMul: tb.crit.baseMul + tb.crit.mulPerStack * s('crit_damage'),
    damageTakenMul: Math.max(
      1 - tb.armor.maxReduction,
      1 - tb.armor.reductionPerStack * s('iron_armor'),
    ),
    shieldAbsorbRatio: tb.shield.absorbRatio,
    healPerSecRatio: tb.medic.healPerSecRatioPerStack * s('field_medic'),
    shieldEnabled: shieldStacks > 0,
    shieldMaxFlat: shieldStacks > 0 ? tb.shield.basePoolFlat : 0,
    shieldPoolPerE: shieldStacks > 0 ? tb.shield.poolPerEPerStack * shieldStacks : 0,
    fanStacks: s('fan_spread'),
    eliteSalvoStacks: s('elite_salvo'),
    extraPierce: tb.pierce.extraPerStack * s('pierce_aura'),
    chainStacks: s('chain_bolt'),
    blastStacks: s('blast_rounds'),
    executeStacks: s('execute'),
    frenzyCardStacks: s('frenzy'),
    shieldPulseStacks: s('shield_pulse'),
  };
}

/** 纯文案：描述「选到第 targetStacks 层时」的效果，所有数值实时读配置。 */
export function describeTalent(
  id: string,
  targetStacks: number,
  tb: TalentBalanceConfig = TALENT_BALANCE,
): string {
  const n = Math.max(1, Math.floor(targetStacks));
  switch (id) {
    case 'shield_wall':
      return `开启/扩充团队护盾池：护盾上限 = ${tb.shield.basePoolFlat} + 当前总当量 E × ${Number((tb.shield.poolPerEPerStack * n).toFixed(2))}（第 ${n} 层立即补满盾）。蓝兵受伤时护盾承担 ${pct(tb.shield.absorbRatio)}，连续 ${tb.shield.regenDelay}s 不破盾后每秒回复最大护盾的 ${pct(tb.shield.regenFractionPerSec)}。`;
    case 'shield_pulse':
      return `护盾流联动（需已持有「能量护盾」）：护盾被打空的瞬间向周围爆发冲击波，对半径 ${tb.shieldPulse.radius} 内红兵造成当前关卡锤伤 × ${Number((tb.shieldPulse.damageMulPerStack * n).toFixed(1))} 的范围伤害，并立即返还 ${pct(tb.shieldPulse.refundRatio)} 最大护盾（触发冷却 ${tb.shieldPulse.cooldown}s）。`;
    case 'iron_armor':
      return `全队受到的所有伤害（锤击/冲撞/灼烧/落石/近战/红矛）降低 ${pct(Math.min(tb.armor.maxReduction, tb.armor.reductionPerStack * n))}（本卡提供减伤上限 ${pct(tb.armor.maxReduction)}）。`;
    case 'field_medic':
      return `选中立即将全队蓝兵血量回满！此后每秒回复每名存活蓝兵最大生命的 ${pct(tb.medic.healPerSecRatioPerStack * n)}，让残血兵持续恢复。`;
    case 'attack_speed':
      return `蓝兵攻击速度提升至基础的 ${pct(1 + tb.attackSpeed.perStack * n)}（每层 +${pct(tb.attackSpeed.perStack)}，本卡共 ${n} 层），射击冷却更短、箭雨更密。`;
    case 'move_speed':
      return `你的横向移动速度提升至基础的 ${pct(1 + tb.moveSpeed.perStack * n)}（每层 +${pct(tb.moveSpeed.perStack)}），躲锤圈/离开火带/抢门更灵活。`;
    case 'ice_walker':
      return n >= 2
        ? `完全免疫冰面减速：站在冰面上横移速度与射速都不受任何影响（抗性 ${pct(Math.min(1, tb.iceWalker.resistPerStack * n))}）。`
        : `获得 ${pct(Math.min(1, tb.iceWalker.resistPerStack * n))} 的冰面减速抗性：冰面上的移速与射速惩罚减少 ${pct(Math.min(1, tb.iceWalker.resistPerStack * n))}。`;
    case 'power_shots':
      return `所有蓝箭伤害提升 ${pct(tb.powerShots.damageMulPerStack * n)}（总伤害倍率 ×${Number((1 + tb.powerShots.damageMulPerStack * n).toFixed(2))}），对所有弹种与兵阶生效。`;
    case 'crit_chance':
      return `蓝箭暴击率提升至 ${pct(Math.min(tb.crit.maxChance, tb.crit.baseChance + tb.crit.chancePerStack * n))}（基础 ${pct(tb.crit.baseChance)}），暴击时造成 ${tb.crit.baseMul} 倍基础暴伤（可被「致命重击」提高），命中跳黄色大数字。`;
    case 'crit_damage':
      return `暴击伤害倍率提升至 ${Number((tb.crit.baseMul + tb.crit.mulPerStack * n).toFixed(2))} 倍（基础 ${tb.crit.baseMul} 倍，每层 +${tb.crit.mulPerStack} 倍）。`;
    case 'fan_spread':
      return `每次射击在正中箭流之外，额外射出左右各 ${n} 支小角度扇形斜箭（共多 ${2 * n} 支斜箭，相邻角度间隔约 ${Math.round(tb.fan.angleStepRad * (180 / Math.PI))}°），斜箭伤害为单箭的 ${pct(tb.fan.sideDamageRatio)}，专清两侧兵潮。`;
    case 'elite_salvo':
      return `所有 ${tb.eliteSalvo.minTier} 阶及以上的高阶蓝兵每次射击额外发射 ${n} 支平行重箭（每支伤害为单箭的 ${pct(tb.eliteSalvo.extraDamageRatio)}），让合并升阶后的军团弹幕更密集。`;
    case 'pierce_aura':
      return `所有蓝箭额外获得穿透 ${tb.pierce.extraPerStack * n} 个目标的能力（普通箭也能穿人，穿透弹更穿得多），更容易越过前排与护卫打到后排。`;
    case 'chain_bolt':
      return `蓝箭命中红兵时有 ${pct(tb.chain.procChance)} 概率释放闪电链：向目标周围半径 ${tb.chain.radius} 内最近的 ${tb.chain.baseTargets + n} 个其它红兵弹射（第 ${n} 层），造成单箭 ${pct(tb.chain.damageRatio)} 的闪电伤害（弹射伤害不会再次触发闪电）。`;
    case 'blast_rounds': {
      const r = Number((tb.blast.baseRadius + tb.blast.radiusPerStack * n).toFixed(2));
      const ratio = pct(tb.blast.baseRatio + tb.blast.ratioPerStack * n);
      return `蓝箭命中红兵时有 ${pct(tb.blast.procChance)} 概率引发小爆炸，对半径 ${r} 范围内的其它红兵造成单箭 ${ratio} 的溅射伤害。`;
    }
    case 'execute':
      return `蓝箭命中当前生命低于 ${pct(tb.execute.hpThresholdRatio)} 的红兵或 Boss 时，伤害额外乘以 ${Number((1 + tb.execute.damageMulPerStack * n).toFixed(2))} 倍，快速收割残血目标与 Boss 收尾。`;
    case 'frenzy': {
      const cap = tb.frenzy.capPerStack * n;
      return `击杀红兵叠「狂热」层数（每杀 1 个叠 1 层，本卡最多叠 ${cap} 层），每层狂热提供 +${pct(tb.frenzy.attackSpeedPerFrenzy)} 攻速（满层约 +${pct(cap * tb.frenzy.attackSpeedPerFrenzy)} 攻速）；击杀会刷新 ${tb.frenzy.duration}s 持续时间，断档清零。`;
    }
    case 'supply':
      return `立即可选的保底补给：立刻获得相当于当前一级兵当量 E ${pct(tb.supply.addPowerRatio)} 的兵力增援，并使全队蓝兵回复最大生命的 ${pct(tb.supply.healRatio)}。无叠加上限。`;
    default:
      return '';
  }
}
