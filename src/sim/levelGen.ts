import { BALANCE, type BalanceConfig } from '../config/balance';
import type { LevelCurveConfig } from '../config/levels';
import { createRng } from './rng';
import type { GateDef, LevelConfig, MobGroupDef, PillarDef, SegmentDef } from './types';

export function levelSeed(level: number, baseSeed = 20270101): number {
  const safe = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  let h = (baseSeed ^ Math.imul(safe, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function growthFactor(level: number, segment: number, curve: LevelCurveConfig): number {
  return (
    curve.levelGrowth ** (Math.max(1, level) - 1) *
    curve.segmentGrowth ** (Math.max(1, segment) - 1)
  );
}

export function gateAddScale(level: number, _segment: number, curve: LevelCurveConfig): number {
  return curve.levelGrowth ** (Math.max(1, level) - 1);
}

export function initialBluePower(level: number, curve: LevelCurveConfig): number {
  return Math.max(
    1,
    Math.round(curve.initialEBase * curve.levelGrowth ** (Math.max(1, level) - 1)),
  );
}

export function initialWeaponLevel(level: number, curve: LevelCurveConfig): number {
  return Math.max(
    0,
    Math.floor(curve.initialWeaponBase + curve.initialWeaponPerLevel * (Math.max(1, level) - 1)),
  );
}

export function bossHpFor(level: number, segment: number, curve: LevelCurveConfig): number {
  return Math.max(1, Math.round(curve.bossHpBase * growthFactor(level, segment, curve)));
}

export function redBudgetFor(level: number, segment: number, curve: LevelCurveConfig): number {
  return Math.max(1, Math.round(curve.redBudgetBase * growthFactor(level, segment, curve)));
}

export function reinforceBudgetFor(
  level: number,
  segment: number,
  curve: LevelCurveConfig,
): number {
  return Math.max(1, Math.round(curve.reinforceBudgetBase * growthFactor(level, segment, curve)));
}

export function slamDamageFor(level: number, segment: number, curve: LevelCurveConfig): number {
  return Math.max(1, Math.round(curve.slamDamageBase * growthFactor(level, segment, curve)));
}

export function splitIntegerBudget(total: number, weights: number[]): number[] {
  const t = Math.max(0, Math.round(total));
  const sumW = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (t === 0 || sumW <= 0 || weights.length === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (t * Math.max(0, w)) / sumW);
  const floors = raw.map((x) => Math.floor(x));
  let rem = t - floors.reduce((s, x) => s + x, 0);
  const order = raw
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  let k = 0;
  while (rem > 0) {
    floors[order[k % order.length].i] += 1;
    rem--;
    k++;
  }
  return floors;
}

export function generateLevelConfig(
  level: number,
  seed: number,
  curve: LevelCurveConfig,
): LevelConfig {
  const lvl = Math.max(1, Math.floor(level));
  const rng = createRng(seed);
  const segments: SegmentDef[] = [];
  let gateId = 1;
  let pillarId = 1;
  let mobId = 1;
  const columns = curve.columnsX.length >= 2 ? curve.columnsX : [5.8, 0, -5.8];
  const segCount = Math.max(1, Math.floor(curve.segmentsPerLevel));

  for (let s = 1; s <= segCount; s++) {
    const zStart = (s - 1) * curve.segmentLength;
    const bossTriggerZ = zStart + curve.segmentLength - curve.bossEngageOffset;
    const playerHoldZ = bossTriggerZ;
    const addScale = gateAddScale(lvl, s, curve);
    const gates: GateDef[] = [];
    const pillars: PillarDef[] = [];
    const mobs: MobGroupDef[] = [];

    // 左路（世界 +X）微门链：不设 groupId 可连续扫吃，链前低血小石柱
    const chainX = Math.min(Math.max(curve.microChainOffsetX, -7.5), 7.5);
    for (let i = 0; i < curve.microGatesPerChain; i++) {
      const gz = zStart + 16 + i * curve.microGateSpacing;
      if (gz >= bossTriggerZ - 4) break;
      gates.push({
        id: gateId++,
        x: chainX,
        z: gz,
        kind: 'unit',
        op: 'add',
        value: Math.max(1, Math.round(curve.microGateValue * addScale)),
        color: 'blue',
      });
    }
    const pillarLevelMul = curve.levelGrowth ** (lvl - 1);
    pillars.push({
      id: pillarId++,
      x: chainX,
      z: zStart + 10,
      width: 3.4,
      depth: 1.2,
      hp: Math.max(1, Math.round(curve.pillarLowHp * pillarLevelMul)),
    });

    // 右路（世界 -X）高血 799 型石柱与高回报门（第 1 关严格为 3 / 799，高关卡按公共因子缩放）
    const rightX = Math.min(Math.max(columns[columns.length - 1] ?? -5.8, -7.5), 7.5);
    pillars.push({
      id: pillarId++,
      x: rightX,
      z: zStart + 10,
      width: 4.4,
      depth: 1.2,
      hp: Math.max(1, Math.round(curve.pillarHighHp * pillarLevelMul)),
    });
    gates.push({
      id: gateId++,
      x: rightX,
      z: zStart + 22,
      kind: 'unit',
      op: 'mul',
      value: curve.gateMulPool[0] ?? 2,
      color: 'yellow',
    });

    // 抉择门排：同排共享 groupId 互斥
    for (let r = 0; r < curve.choiceRowsPerSegment; r++) {
      const gz = zStart + curve.choiceRowStartOffset + r * curve.choiceRowSpacing;
      if (gz >= bossTriggerZ - 5) break;
      const groupId = s * 1000 + r * 10 + 1;
      const hasMul = rng() < curve.mulChance;
      const mulCol = hasMul ? Math.floor(rng() * columns.length) : -1;
      for (let c = 0; c < columns.length; c++) {
        const gx = columns[c];
        if (c === mulCol) {
          const mulVal = curve.gateMulPool[Math.floor(rng() * curve.gateMulPool.length)] ?? 2;
          gates.push({
            id: gateId++,
            x: gx,
            z: gz,
            kind: 'unit',
            op: 'mul',
            value: mulVal,
            color: 'yellow',
            groupId,
          });
        } else {
          const baseVal = curve.gateAddPool[Math.floor(rng() * curve.gateAddPool.length)] ?? 5;
          gates.push({
            id: gateId++,
            x: gx,
            z: gz,
            kind: 'unit',
            op: 'add',
            value: Math.max(1, Math.round(baseVal * addScale)),
            color: 'blue',
            groupId,
          });
        }
      }
    }

    // 装备武器门：独立无 groupId，穿插在排与排之间供横向走位拾取
    const weaponSlots = [
      { x: 2.4, zOff: curve.choiceRowStartOffset - 5 },
      { x: -2.4, zOff: curve.choiceRowStartOffset + 5 },
      { x: 0, zOff: curve.choiceRowStartOffset + curve.choiceRowSpacing * 2 - 5 },
    ];
    for (let w = 0; w < Math.min(curve.weaponGatesPerSegment, weaponSlots.length); w++) {
      const gz = zStart + weaponSlots[w].zOff;
      if (gz >= bossTriggerZ - 5) continue;
      gates.push({
        id: gateId++,
        x: weaponSlots[w].x,
        z: gz,
        kind: 'weapon',
        op: 'add',
        value: curve.weaponGateValue,
        color: 'blue',
      });
    }

    // 红兵预算切分：先扣 Boss 护卫当量，再按权重组内切分，最大余数法保证总和精确
    const totalRedBudget = redBudgetFor(lvl, s, curve);
    const escortBudget = Math.min(
      totalRedBudget,
      Math.round(totalRedBudget * curve.bossEscortShare),
    );
    const mobTotal = totalRedBudget - escortBudget;
    const parts = splitIntegerBudget(mobTotal, curve.mobGroupWeights);
    const groupPositions = [
      { cx: -2.6, cz: zStart + 32 },
      { cx: 2.6, cz: zStart + 73 },
      { cx: 0, cz: zStart + 34 },
    ];
    for (let m = 0; m < parts.length; m++) {
      if (parts[m] <= 0) continue;
      const pos = groupPositions[m % groupPositions.length];
      mobs.push({
        id: mobId++,
        cx: pos.cx,
        cz: pos.cz,
        count: parts[m],
        budget: parts[m],
        cols: 6,
        spacing: 0.65,
        activationRange: 24,
      });
    }

    segments.push({
      kind: 'boss',
      index: s,
      zStart,
      endZ: bossTriggerZ,
      bossTriggerZ,
      playerHoldZ,
      gates,
      pillars,
      mobs,
      bosses: [
        {
          kind: 'hammer',
          x: 0,
          z: bossTriggerZ + curve.bossStandoffSpawnDist,
          hp: bossHpFor(lvl, s, curve),
          escort: escortBudget,
          reinforceBudget: reinforceBudgetFor(lvl, s, curve),
        },
      ],
      slamDamage: slamDamageFor(lvl, s, curve),
    });
  }

  return {
    name: `第 ${lvl} 关`,
    initialBlue: initialBluePower(lvl, curve),
    anchorStart: { x: 0, z: 2 },
    bounds: { minX: -9, maxX: 9 },
    segments,
  };
}

export function generateEndlessSegment(
  index: number,
  baseSeed: number,
  curve: LevelCurveConfig,
  _config: BalanceConfig = BALANCE,
): SegmentDef {
  const idx = Math.max(1, Math.floor(index));
  const L = curve.endlessSegmentLength;
  const zStart = (idx - 1) * L;
  const bossTriggerZ = zStart + L - curve.bossEngageOffset;
  const rng = createRng((baseSeed ^ Math.imul(idx, 0x9e3779b1)) >>> 0);
  const leftX = curve.columnsX[0] ?? 5.8;
  const rightX = curve.columnsX[curve.columnsX.length - 1] ?? -5.8;
  const addBase = curve.gateAddPool[Math.floor(rng() * curve.gateAddPool.length)] ?? 5;
  const addValue = Math.max(1, Math.round(addBase * curve.levelGrowth ** Math.floor(idx / 2)));
  return {
    kind: 'boss',
    index: idx,
    zStart,
    endZ: bossTriggerZ,
    bossTriggerZ,
    playerHoldZ: bossTriggerZ,
    gates: [
      { id: 1, x: leftX, z: zStart + 12, kind: 'unit', op: 'add', value: addValue, color: 'blue' },
      { id: 2, x: rightX, z: zStart + 16, kind: 'unit', op: 'mul', value: 2, color: 'yellow' },
    ],
    pillars: [],
    mobs: [],
    bosses: [
      {
        kind: 'hammer',
        x: 0,
        z: bossTriggerZ + curve.bossStandoffSpawnDist,
        hp: Math.max(1, Math.round(curve.bossHpBase * 1.18 ** (idx - 1))),
        escort: 0,
        reinforceBudget: Math.max(1, Math.round(curve.reinforceBudgetBase * 1.12 ** (idx - 1))),
      },
    ],
    slamDamage: Math.max(1, Math.round(curve.slamDamageBase * 1.1 ** (idx - 1))),
  };
}
