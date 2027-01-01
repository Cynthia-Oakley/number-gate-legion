export interface BalanceConfig {
  archer: {
    hp: number;
    damage: number;
    fireInterval: number;
    range: number;
    hitRadius: number;
  };
  arrow: {
    speed: number;
    maxActive: number;
  };
  tier: {
    mergeK: number;
    maxSafeTier: number;
  };
  weapon: {
    damageMul: number;
    streamsEveryLevels: number;
    maxStreams: number;
    streamSpacing: number;
  };
  squad: {
    spacingX: number;
    spacingZ: number;
    maxWidth: number;
    followSpeed: number;
    jitter: number;
  };
  controls: {
    moveSpeed: number;
    autoAdvance: boolean;
    autoAdvanceSpeed: number;
  };
  collision: {
    soldierRadius: number;
  };
  gate: {
    halfWidth: number;
    halfDepth: number;
    overlapPadX: number;
    overlapPadZ: number;
    weaponHalfWidth: number;
  };
  red: {
    baseHp: number;
    speed: number;
    activationRange: number;
    meleeRange: number;
    firstHitDelay: number;
    attackInterval: number;
    hitRadius: number;
    guardLeash: number;
    damageBase: number;
    blueDamageInterval: number;
    blueMeleeBaseDamage: number;
  };
  boss: {
    speed: number;
    chaseXSpeed: number;
    standoffDist: number;
    slamTriggerDist: number;
    slamRadius: number;
    windup: number;
    recover: number;
    bodyRadius: number;
    slamDamageBase: number;
    enrageSeconds: number;
    enrageWindupFactor: number;
    reinforceInterval: number;
    reinforceCols: number;
    reinforceSpacing: number;
  };
  segment: {
    intermissionSeconds: number;
    despawnBehind: number;
  };
  limits: {
    blueSlotCap: number;
    redSlotCap: number;
  };
}

export const BALANCE: BalanceConfig = {
  archer: { hp: 4, damage: 1, fireInterval: 0.5, range: 38, hitRadius: 0.3 },
  arrow: { speed: 45, maxActive: 3000 },
  tier: { mergeK: 3, maxSafeTier: 30 },
  weapon: { damageMul: 1.25, streamsEveryLevels: 3, maxStreams: 5, streamSpacing: 0.75 },
  squad: { spacingX: 0.65, spacingZ: 0.6, maxWidth: 7.0, followSpeed: 14, jitter: 0.12 },
  controls: { moveSpeed: 14, autoAdvance: true, autoAdvanceSpeed: 11 },
  collision: { soldierRadius: 0.25 },
  gate: {
    halfWidth: 1.2,
    halfDepth: 0.35,
    overlapPadX: 0.25,
    overlapPadZ: 0.35,
    weaponHalfWidth: 2.0,
  },
  red: {
    baseHp: 3,
    speed: 3.2,
    activationRange: 28,
    meleeRange: 0.75,
    firstHitDelay: 0.4,
    attackInterval: 0.8,
    hitRadius: 0.32,
    guardLeash: 5.5,
    damageBase: 1,
    blueDamageInterval: 0.5,
    blueMeleeBaseDamage: 1,
  },
  boss: {
    speed: 5,
    chaseXSpeed: 8,
    standoffDist: 12,
    slamTriggerDist: 12.5,
    slamRadius: 6.2,
    windup: 1.2,
    recover: 1.6,
    bodyRadius: 2.2,
    slamDamageBase: 8,
    enrageSeconds: 20,
    enrageWindupFactor: 0.55,
    reinforceInterval: 3.6,
    reinforceCols: 9,
    reinforceSpacing: 0.8,
  },
  segment: { intermissionSeconds: 1.0, despawnBehind: 22 },
  limits: { blueSlotCap: 160, redSlotCap: 180 },
};
