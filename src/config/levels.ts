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
  bossHpBase: 450,
  redBudgetBase: 32,
  reinforceBudgetBase: 28,
  slamDamageBase: 12,
  bossEscortShare: 0.35,
  mobGroupWeights: [0.6, 0.4],
  columnsX: [5.8, 0, -5.8],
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
};
