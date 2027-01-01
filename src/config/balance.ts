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
  weaponKinds: {
    arrow: { damageMul: number };
    fire: { damageMul: number; splashRadius: number; splashRatio: number };
    ice: { damageMul: number; slowDuration: number; slowMul: number; slowMeleeMul: number };
    pierce: { damageMul: number; pierceMaxTargets: number };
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
    enemyShotSpeed: number;
    enemyShotDamageBase: number;
    enemyShotHitRadius: number;
    enemyShotLife: number;
    throwerStopRange: number;
    throwerRetreatDist: number;
    throwerRetreatSpeedMul: number;
    throwInterval: number;
    throwRange: number;
    throwLeash: number;
  };
  redKinds: {
    melee: { hpMul: number; speedMul: number; damageMul: number; arrowTakenMul: number };
    shield: { hpMul: number; speedMul: number; damageMul: number; arrowTakenMul: number };
    rusher: { hpMul: number; speedMul: number; damageMul: number; arrowTakenMul: number };
    thrower: { hpMul: number; speedMul: number; damageMul: number; arrowTakenMul: number };
  };
  boss: {
    speed: number;
    chaseXSpeed: number;
    standoffDist: number;
    slamTriggerDist: number;
    bossTriggerDist: number;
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
  bossKinds: {
    hammer: { slamDamageMul: number };
    charger: {
      windup: number;
      activeDuration: number;
      width: number;
      span: number;
      backPad: number;
      frontPad: number;
      speed: number;
      pulseInterval: number;
      damageMul: number;
    };
    burn: {
      windup: number;
      recover: number;
      patchCount: number;
      radius: number;
      duration: number;
      tickInterval: number;
      hpTickRatio: number;
      maxCoverage: number;
      minDist: number;
      maxDist: number;
      windowDepth: number;
    };
    freeze: {
      windup: number;
      patchCount: number;
      radius: number;
      duration: number;
      maxCoverage: number;
      moveMul: number;
      shootRateMul: number;
    };
    meteor: {
      windup: number;
      activeDuration: number;
      interval: number;
      perWave: number;
      radius: number;
      fallTime: number;
      damageMul: number;
      spreadX: number;
      spreadZ: number;
    };
  };
  segment: {
    intermissionSeconds: number;
    despawnBehind: number;
  };
  limits: {
    blueSlotCap: number;
    redSlotCap: number;
    maxHazards: number;
    maxEnemyShots: number;
  };
}

export const BALANCE: BalanceConfig = {
  archer: { hp: 4, damage: 1, fireInterval: 0.5, range: 38, hitRadius: 0.3 },
  arrow: { speed: 45, maxActive: 3000 },
  tier: { mergeK: 3, maxSafeTier: 30 },
  weapon: { damageMul: 1.25, streamsEveryLevels: 3, maxStreams: 5, streamSpacing: 0.75 },
  weaponKinds: {
    arrow: { damageMul: 1.0 },
    fire: { damageMul: 0.95, splashRadius: 2.2, splashRatio: 0.45 },
    ice: { damageMul: 0.85, slowDuration: 1.8, slowMul: 0.4, slowMeleeMul: 0.5 },
    pierce: { damageMul: 1.15, pierceMaxTargets: 3 },
  },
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
    enemyShotSpeed: 15,
    enemyShotDamageBase: 2.5,
    enemyShotHitRadius: 0.35,
    enemyShotLife: 3.0,
    throwerStopRange: 22,
    throwerRetreatDist: 9,
    throwerRetreatSpeedMul: 0.8,
    throwInterval: 2.4,
    throwRange: 26,
    throwLeash: 4,
  },
  redKinds: {
    melee: { hpMul: 1, speedMul: 1, damageMul: 1, arrowTakenMul: 1 },
    shield: { hpMul: 2, speedMul: 0.72, damageMul: 0.9, arrowTakenMul: 0.55 },
    rusher: { hpMul: 1, speedMul: 2.2, damageMul: 1.2, arrowTakenMul: 1 },
    thrower: { hpMul: 1, speedMul: 0.85, damageMul: 1, arrowTakenMul: 1 },
  },
  boss: {
    speed: 5,
    chaseXSpeed: 8,
    standoffDist: 12,
    slamTriggerDist: 12.5,
    bossTriggerDist: 12.5,
    slamRadius: 6.2,
    windup: 1.2,
    recover: 1.6,
    bodyRadius: 2.2,
    slamDamageBase: 12,
    enrageSeconds: 20,
    enrageWindupFactor: 0.55,
    reinforceInterval: 3.6,
    reinforceCols: 9,
    reinforceSpacing: 0.8,
  },
  bossKinds: {
    hammer: { slamDamageMul: 1 },
    charger: {
      windup: 1.05,
      activeDuration: 2.4,
      width: 3.2,
      span: 19,
      backPad: 3,
      frontPad: 2,
      speed: 26,
      pulseInterval: 0.25,
      damageMul: 0.22,
    },
    burn: {
      windup: 0.85,
      recover: 2.6,
      patchCount: 3,
      radius: 2.5,
      duration: 3.5,
      tickInterval: 0.6,
      hpTickRatio: 0.24,
      maxCoverage: 0.26,
      minDist: 3.0,
      maxDist: 8.5,
      windowDepth: 20,
    },
    freeze: {
      windup: 0.65,
      patchCount: 5,
      radius: 3.4,
      duration: 4.5,
      maxCoverage: 0.45,
      moveMul: 0.65,
      shootRateMul: 0.35,
    },
    meteor: {
      windup: 0.45,
      activeDuration: 1.8,
      interval: 0.6,
      perWave: 3,
      radius: 1.9,
      fallTime: 1.05,
      damageMul: 0.32,
      spreadX: 15,
      spreadZ: 8,
    },
  },
  segment: { intermissionSeconds: 1.0, despawnBehind: 22 },
  limits: { blueSlotCap: 160, redSlotCap: 180, maxHazards: 48, maxEnemyShots: 400 },
};
