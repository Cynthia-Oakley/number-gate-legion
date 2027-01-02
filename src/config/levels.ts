import type { BossKind, ProjectileKind, SegmentKind } from '../sim/types';

export type { LevelConfig } from '../sim/types';

// 坐标约定：相机位于队伍后方朝 +Z 观察（+Y 向上），右手系下屏幕左方为世界 +X，屏幕右方为世界 -X。
export interface LevelCurveConfig {
  segmentsPerLevel: number;
  segmentLength: number;
  endlessSegmentLength: number;
  bossEngageOffset: number;
  engageClearMargin: number;
  levelGrowth: number;
  segmentGrowth: number;
  initialEBase: number;
  initialWeaponBase: number;
  initialWeaponPerLevel: number;
  bossHpBase: number;
  bossHpLevelGrowth: number;
  bossHpSegmentGrowth: number;
  redBudgetBase: number;
  reinforceBudgetBase: number;
  slamDamageBase: number;
  bossEscortShare: number;
  mobGroupWeights: number[];
  columnsX: number[];
  choiceRowsPerSegment: number;
  choiceRowStartOffset: number;
  choiceRowSpacing: number;
  gateAddPool: number[];
  gateMulPool: number[];
  mulChance: number;
  weaponGatesPerSegment: number;
  weaponGateValue: number;
  microChainOffsetX: number;
  microGatesPerChain: number;
  microGateSpacing: number;
  microGateValue: number;
  pillarLowHp: number;
  pillarHighHp: number;
  bossStandoffSpawnDist: number;
  dualBossHpMul: number;
  eliteBossHpMul: number;
  eliteReinforceMul: number;
  endlessGrowth: number;
  endlessBossGrowth: number;
  endlessBossHpRampStartIndex: number;
  endlessInitialBlue: number;
  endlessAddGrowth: number;
  endlessSlamGrowth: number;
  endlessBaseSingleChance: number;
  endlessSingleChanceDecay: number;
  endlessMinSingleChance: number;
  endlessAmbushWeight: number;
  endlessBossWeight: number;
  endlessEliteWeight: number;
  endlessEliteMinIndex: number;
  endlessMulChance: number;
  endlessWeaponGates: number;
  endlessRightMulGate: boolean;
  endlessSingleBossChance: number;
  milestoneSegments: number;
  themeSpanSegments: number;
  supplyMobScale: number;
  ambushMobMul: number;
  secondBossDelay: number;
  bossKindHpMul: Record<BossKind, number>;
  bossDenialKinds: BossKind[];
  maxDenialBossesPerSegment: number;
  allowSameKindPair: boolean;
  bossPairWeightMul: Record<string, number>;
  expectedDpsBase: number;
  expectedDpsLevelGrowth: number;
  expectedDpsSegmentGrowth: number;
  endlessExpectedDpsBase: number;
  endlessExpectedDpsGrowth: number;
}

export interface LevelTheme {
  id: string;
  name: string;
  description: string;
  minSegments: number;
  maxSegments: number;
  segmentWeights: Record<SegmentKind, number>;
  bossWeights: Record<BossKind, number>;
  redKindWeights: { melee: number; shield: number; rusher: number; thrower: number };
  singleBossChance: number;
  distinctKindBias: number;
  mulChance: number;
  weaponKinds: ProjectileKind[];
}

export const LEVEL_CURVE: LevelCurveConfig = {
  segmentsPerLevel: 4,
  segmentLength: 110,
  endlessSegmentLength: 110,
  bossEngageOffset: 22,
  engageClearMargin: 8,
  levelGrowth: 1.6,
  segmentGrowth: 1.65,
  initialEBase: 8,
  initialWeaponBase: 0,
  initialWeaponPerLevel: 0,
  bossHpBase: 850,
  bossHpLevelGrowth: 1.6,
  bossHpSegmentGrowth: 8.2,
  redBudgetBase: 32,
  reinforceBudgetBase: 28,
  slamDamageBase: 12,
  bossEscortShare: 0.35,
  mobGroupWeights: [0.6, 0.4],
  columnsX: [-4.8, 4.8],
  choiceRowsPerSegment: 3,
  choiceRowStartOffset: 46,
  choiceRowSpacing: 12,
  gateAddPool: [1, 2, 5, 10],
  gateMulPool: [2, 3],
  mulChance: 0.25,
  weaponGatesPerSegment: 2,
  weaponGateValue: 1,
  microChainOffsetX: 6.4,
  microGatesPerChain: 8,
  microGateSpacing: 3.0,
  microGateValue: 1,
  pillarLowHp: 3,
  pillarHighHp: 799,
  bossStandoffSpawnDist: 14,
  dualBossHpMul: 0.6,
  eliteBossHpMul: 1.15,
  eliteReinforceMul: 1.2,
  endlessGrowth: 2.72,
  endlessBossGrowth: 2.25,
  endlessBossHpRampStartIndex: 1,
  endlessInitialBlue: 24,
  endlessAddGrowth: 1.35,
  endlessSlamGrowth: 2.03,
  endlessBaseSingleChance: 0.65,
  endlessSingleChanceDecay: 0.02,
  endlessMinSingleChance: 0.3,
  endlessAmbushWeight: 3,
  endlessBossWeight: 5,
  endlessEliteWeight: 2,
  endlessEliteMinIndex: 6,
  endlessMulChance: 0.14,
  endlessWeaponGates: 1,
  endlessRightMulGate: false,
  endlessSingleBossChance: 0.62,
  milestoneSegments: 6,
  themeSpanSegments: 4,
  supplyMobScale: 0.15,
  ambushMobMul: 1.25,
  secondBossDelay: 0.7,
  bossKindHpMul: { hammer: 1, charger: 1, burn: 1, freeze: 1, meteor: 1 },
  bossDenialKinds: ['burn', 'meteor'],
  maxDenialBossesPerSegment: 1,
  allowSameKindPair: false,
  bossPairWeightMul: { 'freeze+hammer': 4, 'charger+freeze': 2.5, 'charger+hammer': 2 },
  expectedDpsBase: 150,
  expectedDpsLevelGrowth: 1.6,
  expectedDpsSegmentGrowth: 8.2,
  endlessExpectedDpsBase: 340,
  endlessExpectedDpsGrowth: 2.09,
};

export const LEVEL_THEMES: LevelTheme[] = [
  {
    id: 'intro',
    name: '初阵试炼',
    description: '近战红兵与大锤 Boss 教学，单 Boss 压力，纯弓入门',
    minSegments: 4,
    maxSegments: 4,
    segmentWeights: { supply: 0.06, ambush: 0.38, boss: 0.56, elite: 0 },
    bossWeights: { hammer: 10, charger: 0, burn: 0, freeze: 0, meteor: 0 },
    redKindWeights: { melee: 0.88, shield: 0.12, rusher: 0, thrower: 0 },
    singleBossChance: 1,
    distinctKindBias: 2,
    mulChance: 0.25,
    weaponKinds: ['arrow'],
  },
  {
    id: 'shieldCharge',
    name: '铁盾冲锋',
    description: '盾兵与冲锋兵混编伏击，重锤与冲撞 Boss 轮番压迫',
    minSegments: 4,
    maxSegments: 6,
    segmentWeights: { supply: 0.14, ambush: 0.38, boss: 0.38, elite: 0.1 },
    bossWeights: { hammer: 4, charger: 5, burn: 0.5, freeze: 0.5, meteor: 1 },
    redKindWeights: { melee: 0.35, shield: 0.32, rusher: 0.33, thrower: 0 },
    singleBossChance: 0.68,
    distinctKindBias: 2,
    mulChance: 0.25,
    weaponKinds: ['arrow', 'pierce'],
  },
  {
    id: 'frost',
    name: '冰原冻土',
    description: '冻结控制 Boss 铺设减速冰面，寒冰弹种反制群敌',
    minSegments: 4,
    maxSegments: 6,
    segmentWeights: { supply: 0.14, ambush: 0.28, boss: 0.44, elite: 0.14 },
    bossWeights: { hammer: 1, charger: 1, burn: 0.5, freeze: 7, meteor: 0.5 },
    redKindWeights: { melee: 0.45, shield: 0.2, rusher: 0.25, thrower: 0.1 },
    singleBossChance: 0.62,
    distinctKindBias: 2,
    mulChance: 0.24,
    weaponKinds: ['ice', 'arrow'],
  },
  {
    id: 'ember',
    name: '烈焰灼土',
    description: '灼烧 Boss 火池封锁走位，烈焰与穿透弹种清场',
    minSegments: 4,
    maxSegments: 6,
    segmentWeights: { supply: 0.14, ambush: 0.28, boss: 0.44, elite: 0.14 },
    bossWeights: { hammer: 1, charger: 0.8, burn: 7, freeze: 0.3, meteor: 0.9 },
    redKindWeights: { melee: 0.42, shield: 0.25, rusher: 0.23, thrower: 0.1 },
    singleBossChance: 0.62,
    distinctKindBias: 2,
    mulChance: 0.24,
    weaponKinds: ['fire', 'pierce'],
  },
  {
    id: 'meteorVolley',
    name: '落石枪林',
    description: '弹幕落石连波轰炸与投矛兵齐射，穿透箭破阵',
    minSegments: 4,
    maxSegments: 6,
    segmentWeights: { supply: 0.14, ambush: 0.3, boss: 0.42, elite: 0.14 },
    bossWeights: { hammer: 0.6, charger: 0.6, burn: 0.8, freeze: 0.4, meteor: 7 },
    redKindWeights: { melee: 0.28, shield: 0.16, rusher: 0.16, thrower: 0.4 },
    singleBossChance: 0.62,
    distinctKindBias: 2,
    mulChance: 0.24,
    weaponKinds: ['pierce', 'ice'],
  },
  {
    id: 'duo',
    name: '双雄争霸',
    description: '高频精英双 Boss 组合与全兵种混战，全弹种武器池',
    minSegments: 5,
    maxSegments: 7,
    segmentWeights: { supply: 0.1, ambush: 0.18, boss: 0.3, elite: 0.42 },
    bossWeights: { hammer: 2, charger: 2, burn: 2, freeze: 2, meteor: 2 },
    redKindWeights: { melee: 0.3, shield: 0.24, rusher: 0.23, thrower: 0.23 },
    singleBossChance: 0.2,
    distinctKindBias: 2,
    mulChance: 0.28,
    weaponKinds: ['fire', 'ice', 'pierce', 'arrow'],
  },
];
