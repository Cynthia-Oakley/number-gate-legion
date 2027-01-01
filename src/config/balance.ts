export interface BalanceConfig {
  archer: {
    hp: number;
    damage: number;
    fireInterval: number;
    range: number;
    coneHalfAngleDeg: number;
    hitRadius: number;
  };
  arrow: {
    speed: number;
    maxActive: number;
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
    anchorRadius: number;
    soldierRadius: number;
  };
  gate: {
    halfWidth: number;
    halfDepth: number;
    overlapPadX: number;
    overlapPadZ: number;
  };
  red: {
    hp: number;
    speed: number;
    activationRange: number;
    meleeRange: number;
    firstHitDelay: number;
    attackInterval: number;
    hitRadius: number;
    guardLeash: number;
  };
  boss: {
    speed: number;
    slamTriggerDist: number;
    slamRadius: number;
    windup: number;
    recover: number;
    bodyRadius: number;
  };
  wave: {
    clearThreshold: number;
    intermission: number;
  };
  limits: {
    blue: number;
    red: number;
  };
}

export const BALANCE: BalanceConfig = {
  archer: { hp: 1, damage: 1, fireInterval: 0.5, range: 38, coneHalfAngleDeg: 14, hitRadius: 0.3 },
  arrow: { speed: 45, maxActive: 4000 },
  squad: { spacingX: 0.65, spacingZ: 0.6, maxWidth: 9, followSpeed: 11, jitter: 0.15 },
  controls: { moveSpeed: 12, autoAdvance: false, autoAdvanceSpeed: 3.0 },
  collision: { anchorRadius: 1.0, soldierRadius: 0.25 },
  gate: { halfWidth: 1.2, halfDepth: 0.35, overlapPadX: 0.2, overlapPadZ: 0.35 },
  red: {
    hp: 1,
    speed: 2.2,
    activationRange: 45,
    meleeRange: 0.7,
    firstHitDelay: 0.4,
    attackInterval: 0.8,
    hitRadius: 0.3,
    guardLeash: 5.5,
  },
  boss: {
    speed: 4.4,
    slamTriggerDist: 5.0,
    slamRadius: 6.8,
    windup: 1.15,
    recover: 1.2,
    bodyRadius: 1.5,
  },
  wave: { clearThreshold: 10, intermission: 1.5 },
  limits: { blue: 1500, red: 3000 },
};
