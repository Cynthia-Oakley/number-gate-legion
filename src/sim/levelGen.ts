import { BALANCE, type BalanceConfig } from '../config/balance';
import { LEVEL_THEMES, type LevelCurveConfig, type LevelTheme } from '../config/levels';
import { createRng } from './rng';
import { redHpMul } from './systems/squad';
import {
  type BossKind,
  type BossSpawnDef,
  type GateDef,
  type LevelConfig,
  type MobGroupDef,
  type PillarDef,
  type ProjectileKind,
  RED_KIND,
  type RedKindCode,
  type SegmentDef,
  type SegmentKind,
} from './types';

export function levelSeed(level: number, baseSeed = 20270101): number {
  const safe = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  let h = (baseSeed ^ Math.imul(safe, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function hashCombine(a: number, b: number): number {
  let h = (Math.imul(a >>> 0, 0x9e3779b1) ^ Math.imul(b >>> 0, 0x85ebca6b)) >>> 0;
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
  return Math.max(
    1,
    Math.round(
      curve.bossHpBase *
        curve.bossHpLevelGrowth ** (Math.max(1, level) - 1) *
        curve.bossHpSegmentGrowth ** (Math.max(1, segment) - 1),
    ),
  );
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

export function themeForLevel(level: number, themes: LevelTheme[] = LEVEL_THEMES): LevelTheme {
  const lvl = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  if (themes.length <= 1) return themes[0];
  if (lvl <= 1) return themes[0];
  return themes[1 + ((lvl - 2) % (themes.length - 1))];
}

export function pickWeightedKind<T extends string>(
  weights: Record<T, number>,
  rng: () => number,
): T {
  const entries = Object.entries(weights) as [T, number][];
  const sum = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  if (entries.length === 0) throw new Error('pickWeightedKind: empty weights');
  if (sum <= 0) return entries[0][0];
  let r = rng() * sum;
  for (const [k, w] of entries) {
    r -= Math.max(0, w);
    if (r < 0) return k;
  }
  return entries[entries.length - 1][0];
}

export function splitBossShares(total: number, count: number): number[] {
  const t = Math.max(0, Math.floor(total));
  const n = Math.max(1, Math.floor(count));
  const base = Math.floor(t / n);
  const rem = t - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}

export function bossSpawnHp(
  baseHp: number,
  kindMul: number,
  bossCount: number,
  isElite: boolean,
  curve: LevelCurveConfig,
): number {
  const dualMul = bossCount === 2 ? curve.dualBossHpMul : 1;
  const eliteMul = isElite ? curve.eliteBossHpMul : 1;
  return Math.max(1, Math.round(baseHp * kindMul * dualMul * eliteMul));
}

export function bossPairKey(a: BossKind, b: BossKind): string {
  return [a, b].sort().join('+');
}

export function pickSecondBossKind(
  first: BossKind,
  weights: Record<BossKind, number>,
  curve: LevelCurveConfig,
  rng: () => number,
): BossKind {
  const denialSet = new Set(curve.bossDenialKinds);
  const candidates = { ...weights };
  for (const k of Object.keys(candidates) as BossKind[]) {
    const sameForbidden = !curve.allowSameKindPair && k === first;
    const denialCount = (denialSet.has(first) ? 1 : 0) + (denialSet.has(k) ? 1 : 0);
    const overDenial = denialCount > curve.maxDenialBossesPerSegment;
    if (sameForbidden || overDenial) {
      candidates[k] = 0;
    } else {
      candidates[k] = weights[k] * (curve.bossPairWeightMul[bossPairKey(first, k)] ?? 1);
    }
  }
  const sum = (Object.values(candidates) as number[]).reduce((s, w) => s + Math.max(0, w), 0);
  if (sum > 0) return pickWeightedKind(candidates, rng);
  const fallback = (Object.keys(weights) as BossKind[]).find(
    (k) => k !== first && !denialSet.has(k),
  );
  return fallback ?? 'hammer';
}

export function expectedDpsForSegment(
  level: number,
  segment: number,
  curve: LevelCurveConfig,
): number {
  return Math.max(
    1,
    curve.expectedDpsBase *
      curve.expectedDpsLevelGrowth ** (Math.max(1, level) - 1) *
      curve.expectedDpsSegmentGrowth ** (Math.max(1, segment) - 1),
  );
}

export function endlessExpectedDpsForSegment(index: number, curve: LevelCurveConfig): number {
  return Math.max(
    1,
    curve.endlessExpectedDpsBase * curve.endlessExpectedDpsGrowth ** (Math.max(1, index) - 1),
  );
}

export function adaptBossHp(
  baseHp: number,
  currentDps: number,
  expectedDps: number,
  bossCfg: BalanceConfig['boss'],
): number {
  if (!Number.isFinite(currentDps) || !(expectedDps > 0) || !Number.isFinite(expectedDps)) {
    return Math.max(1, Math.round(Number.isFinite(baseHp) ? baseHp : 1));
  }
  const rawFactor = (Math.max(0, currentDps) / expectedDps) ** bossCfg.hpAdaptAlpha;
  const factor = Math.min(bossCfg.hpAdaptMaxFactor, Math.max(bossCfg.hpAdaptMinFactor, rawFactor));
  return Math.max(1, Math.round(baseHp * factor));
}

export interface SegmentBuildContext {
  kind: SegmentKind;
  index: number;
  zStart: number;
  length: number;
  curve: LevelCurveConfig;
  theme: LevelTheme;
  rng: () => number;
  baseHp: number;
  baseRedBudget: number;
  baseReinforce: number;
  slamDamage: number;
  addScale: number;
  pillarScale: number;
  forceSingleBoss: boolean;
  singleChanceOverride?: number;
  mulChanceOverride?: number;
  weaponGatesOverride?: number;
  rightMulGate?: boolean;
  isIntro: boolean;
  finale: 'hammer' | 'boss' | 'elite' | null;
  idSalt: number;
  level?: number;
  isEndless?: boolean;
}

export function buildSegmentContent(ctx: SegmentBuildContext): SegmentDef {
  const { curve, theme, rng, kind, zStart, index } = ctx;
  const bossTriggerZ = zStart + ctx.length - curve.bossEngageOffset;
  const playerHoldZ = bossTriggerZ;
  const endZ = bossTriggerZ;
  const isBossSegment = kind === 'boss' || kind === 'elite';
  const isElite = kind === 'elite';
  const gates: GateDef[] = [];
  const pillars: PillarDef[] = [];
  const mobs: MobGroupDef[] = [];
  let gateId = ctx.idSalt * 100000 + index * 200 + 1;
  let pillarId = ctx.idSalt * 10000 + index * 50 + 1;
  let mobId = ctx.idSalt * 10000 + index * 50 + 1;
  const columns = curve.columnsX.length >= 2 ? curve.columnsX : [5.8, 0, -5.8];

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
      value: Math.max(1, Math.round(curve.microGateValue * ctx.addScale)),
      color: 'blue',
    });
  }
  pillars.push({
    id: pillarId++,
    x: chainX,
    z: zStart + 10,
    width: 3.4,
    depth: 1.2,
    hp: Math.max(1, Math.round(curve.pillarLowHp * ctx.pillarScale)),
  });

  const negCols = columns.filter((c) => c < 0);
  const rightX = Math.min(Math.max(negCols[negCols.length - 1] ?? -5.8, -7.5), 7.5);
  pillars.push({
    id: pillarId++,
    x: rightX,
    z: zStart + 10,
    width: 4.4,
    depth: 1.2,
    hp: Math.max(1, Math.round(curve.pillarHighHp * ctx.pillarScale)),
  });
  const useRightMul = ctx.rightMulGate ?? true;
  gates.push({
    id: gateId++,
    x: rightX,
    z: zStart + 22,
    kind: 'unit',
    op: useRightMul ? 'mul' : 'add',
    value: useRightMul
      ? (curve.gateMulPool[0] ?? 2)
      : Math.max(1, Math.round(curve.gateAddPool[2] ?? 5) * ctx.addScale * 0.5),
    color: useRightMul ? 'yellow' : 'blue',
  });

  const baseRows =
    kind === 'ambush' ? Math.max(1, curve.choiceRowsPerSegment - 1) : curve.choiceRowsPerSegment;
  const rowCount = kind === 'supply' ? baseRows + 1 : baseRows;
  const rowStart = kind === 'supply' ? curve.choiceRowStartOffset - 6 : curve.choiceRowStartOffset;
  const rowSpacing = kind === 'supply' ? 10 : curve.choiceRowSpacing;
  const baseMc = ctx.mulChanceOverride ?? theme.mulChance;
  const mulChance = kind === 'supply' ? Math.min(0.7, baseMc + 0.15) : baseMc;
  for (let r = 0; r < rowCount; r++) {
    const gz = zStart + rowStart + r * rowSpacing;
    if (gz >= bossTriggerZ - 5) break;
    const groupId = ctx.idSalt * 1000000 + index * 1000 + r * 10 + 1;
    const hasMul = rng() < mulChance;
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
          value: Math.max(1, Math.round(baseVal * ctx.addScale)),
          color: 'blue',
          groupId,
        });
      }
    }
  }

  const rxUnitTrig = BALANCE.gate.halfWidth + BALANCE.gate.overlapPadX;
  const rxWeaponTrig = BALANCE.gate.weaponHalfWidth + BALANCE.gate.overlapPadX;
  const rzTrig = BALANCE.gate.halfDepth + BALANCE.gate.overlapPadZ;
  const weaponGapOffsets: number[] = [rowStart - rowSpacing * 0.5];
  for (let r = 0; r < rowCount - 1; r++) {
    weaponGapOffsets.push(rowStart + r * rowSpacing + rowSpacing * 0.5);
  }
  const weaponGapXs = [-3.4, 3.4, -4.8, 4.8, -2.8];
  const weaponBase = ctx.weaponGatesOverride ?? curve.weaponGatesPerSegment;
  const weaponCount = Math.min(
    weaponGapOffsets.length,
    weaponBase + (ctx.weaponGatesOverride !== undefined ? 0 : kind === 'supply' ? 2 : 0),
  );
  for (let w = 0; w < weaponCount; w++) {
    const gz = zStart + weaponGapOffsets[w];
    const gx = weaponGapXs[w % weaponGapXs.length];
    if (gz >= bossTriggerZ - 5 || gz <= zStart + 8) continue;
    const overlapsOther = gates.some((u) => {
      const uRx = u.kind === 'weapon' ? rxWeaponTrig : rxUnitTrig;
      return Math.abs(u.z - gz) < 2 * rzTrig + 0.8 && Math.abs(u.x - gx) < uRx + rxWeaponTrig + 0.4;
    });
    if (overlapsOther) continue;
    const pkind: ProjectileKind =
      theme.weaponKinds[Math.floor(rng() * theme.weaponKinds.length)] ??
      theme.weaponKinds[0] ??
      'arrow';
    gates.push({
      id: gateId++,
      x: gx,
      z: gz,
      kind: 'weapon',
      op: 'add',
      value: curve.weaponGateValue,
      color: 'blue',
      projectileKind: pkind,
    });
  }

  const totalRedBudget = Math.max(1, Math.round(ctx.baseRedBudget));
  const escortTotal = isBossSegment
    ? Math.min(
        totalRedBudget,
        Math.round(
          totalRedBudget * curve.bossEscortShare * (isElite ? curve.eliteReinforceMul : 1),
        ),
      )
    : 0;
  const mobTotal = isBossSegment
    ? totalRedBudget - escortTotal
    : kind === 'supply'
      ? Math.round(totalRedBudget * curve.supplyMobScale)
      : Math.max(1, Math.round(totalRedBudget * curve.ambushMobMul));

  const mobSpots = [
    { cx: -2.6, czOff: 32 },
    { cx: 2.6, czOff: 70 },
    { cx: 0, czOff: 42 },
    { cx: -4.2, czOff: 56 },
  ];
  if (kind === 'supply') {
    if (mobTotal > 0) {
      mobs.push({
        id: mobId++,
        cx: 0,
        cz: zStart + 50,
        count: mobTotal,
        budget: mobTotal,
        cols: 6,
        spacing: 0.65,
        activationRange: 24,
        rkind: RED_KIND.melee,
      });
    }
  } else {
    const weights = [
      theme.redKindWeights.shield,
      theme.redKindWeights.rusher,
      theme.redKindWeights.thrower,
      theme.redKindWeights.melee,
    ];
    const shares = splitIntegerBudget(mobTotal, weights);
    const kinds: RedKindCode[] = [
      RED_KIND.shield,
      RED_KIND.rusher,
      RED_KIND.thrower,
      RED_KIND.melee,
    ];
    let alignedSum = 0;
    const aligned = shares.map((b, i) => {
      if (kinds[i] === RED_KIND.melee) return b;
      const hpMul = Math.max(1, Math.round(redHpMul(kinds[i], BALANCE)));
      const a = b - (b % hpMul);
      alignedSum += a;
      return a;
    });
    aligned[3] = Math.max(0, mobTotal - alignedSum);
    for (let i = 0; i < kinds.length; i++) {
      if (aligned[i] <= 0) continue;
      const pos = mobSpots[i % mobSpots.length];
      const cz = Math.min(zStart + mobSpots[i % mobSpots.length].czOff, bossTriggerZ - 14);
      mobs.push({
        id: mobId++,
        cx: pos.cx,
        cz,
        count: aligned[i],
        budget: aligned[i],
        cols: 6,
        spacing: 0.65,
        activationRange: 24,
        rkind: kinds[i],
      });
    }
  }

  let bosses: BossSpawnDef[] = [];
  if (isBossSegment) {
    let bossCount = ctx.forceSingleBoss || ctx.isIntro ? 1 : 0;
    if (bossCount === 0) {
      const sc = ctx.singleChanceOverride ?? theme.singleBossChance;
      bossCount = rng() < sc ? 1 : 2;
    }
    if (ctx.finale === 'elite' && !ctx.isIntro) bossCount = 2;
    const picked: BossKind[] = [];
    for (let i = 0; i < bossCount; i++) {
      if (ctx.isIntro || (ctx.finale === 'hammer' && i === 0)) {
        picked.push('hammer');
        continue;
      }
      if (i === 0) {
        picked.push(pickWeightedKind(theme.bossWeights, rng));
      } else {
        const secondWeights = { ...theme.bossWeights };
        for (const k of Object.keys(secondWeights) as BossKind[]) {
          secondWeights[k] =
            theme.bossWeights[k] * (picked.includes(k) ? 1 : theme.distinctKindBias);
        }
        picked.push(pickSecondBossKind(picked[0], secondWeights, curve, rng));
      }
    }
    const reinforceTotal = Math.round(ctx.baseReinforce * (isElite ? curve.eliteReinforceMul : 1));
    const escortShares = splitBossShares(escortTotal, bossCount);
    const reinforceShares = splitBossShares(reinforceTotal, bossCount);
    const baseHp = ctx.baseHp;
    bosses = picked.map((bkind, i) => ({
      kind: bkind,
      x: bossCount === 1 ? 0 : i === 0 ? 3.2 : -3.2,
      z: bossTriggerZ + curve.bossStandoffSpawnDist + (i === 1 ? 2 : 0),
      hp: bossSpawnHp(baseHp, curve.bossKindHpMul[bkind] ?? 1, bossCount, isElite, curve),
      escort: escortShares[i] ?? 0,
      reinforceBudget: reinforceShares[i] ?? 0,
      ...(i > 0 ? { initialDelay: curve.secondBossDelay } : {}),
    }));
  }

  return {
    kind,
    index,
    zStart,
    endZ,
    bossTriggerZ,
    playerHoldZ,
    gates,
    pillars,
    mobs,
    bosses,
    slamDamage: Math.max(1, Math.round(ctx.slamDamage)),
    expectedDps: ctx.isEndless
      ? endlessExpectedDpsForSegment(index, curve)
      : expectedDpsForSegment(ctx.level ?? 1, index, curve),
  };
}

function pickLevelSegmentKind(
  theme: LevelTheme,
  s: number,
  segCount: number,
  rng: () => number,
): SegmentKind {
  if (s === segCount) return theme.id === 'duo' ? 'elite' : 'boss';
  return pickWeightedKind(theme.segmentWeights, rng);
}

export function generateLevelConfig(
  level: number,
  seed: number,
  curve: LevelCurveConfig,
): LevelConfig {
  const lvl = Math.max(1, Math.floor(Number.isFinite(level) ? level : 1));
  const theme = themeForLevel(lvl);
  const rng = createRng(hashCombine(seed, 0xa11ce));
  const segments: SegmentDef[] = [];
  const segCount = Math.max(
    theme.minSegments,
    theme.minSegments + Math.floor(rng() * (theme.maxSegments - theme.minSegments + 1)),
  );

  for (let s = 1; s <= segCount; s++) {
    const kind = pickLevelSegmentKind(theme, s, segCount, rng);
    const finale: SegmentBuildContext['finale'] =
      s === segCount ? (lvl === 1 ? 'hammer' : theme.id === 'duo' ? 'elite' : 'boss') : null;
    segments.push(
      buildSegmentContent({
        kind,
        index: s,
        zStart: (s - 1) * curve.segmentLength,
        length: curve.segmentLength,
        curve,
        theme,
        rng,
        baseHp: bossHpFor(lvl, s, curve),
        baseRedBudget: redBudgetFor(lvl, s, curve),
        baseReinforce: reinforceBudgetFor(lvl, s, curve),
        slamDamage: slamDamageFor(lvl, s, curve),
        addScale: gateAddScale(lvl, s, curve),
        pillarScale: curve.levelGrowth ** (lvl - 1),
        forceSingleBoss: lvl === 1,
        isIntro: lvl === 1,
        finale,
        idSalt: lvl % 1000,
        level: lvl,
      }),
    );
  }

  return {
    name: `第 ${lvl} 关`,
    themeId: theme.id,
    themeName: theme.name,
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
  const idx = Math.max(1, Math.floor(Number.isFinite(index) ? index : 1));
  const rng = createRng(hashCombine(baseSeed, idx));
  const L = curve.endlessSegmentLength;
  const es = curve.endlessGrowth ** (idx - 1);
  const themeSpan = Math.max(1, Math.floor(curve.themeSpanSegments));
  const theme =
    LEVEL_THEMES[1 + (Math.floor((idx - 1) / themeSpan) % (LEVEL_THEMES.length - 1))] ??
    LEVEL_THEMES[0];

  let kind: SegmentKind;
  if (idx === 1) {
    kind = 'ambush';
  } else if (idx === 2) {
    kind = 'boss';
  } else if (idx % Math.max(1, curve.milestoneSegments) === 0) {
    kind = 'supply';
  } else {
    kind = pickWeightedKind(
      {
        ambush: curve.endlessAmbushWeight,
        boss: curve.endlessBossWeight,
        elite: idx >= curve.endlessEliteMinIndex ? curve.endlessEliteWeight : 0,
      },
      rng,
    );
  }

  const singleChance = Math.max(
    curve.endlessMinSingleChance,
    curve.endlessBaseSingleChance - curve.endlessSingleChanceDecay * (idx - 2),
  );

  return buildSegmentContent({
    kind,
    index: idx,
    zStart: (idx - 1) * L,
    length: L,
    curve,
    theme,
    rng,
    baseHp:
      curve.bossHpBase *
      curve.endlessBossGrowth ** Math.max(0, idx - curve.endlessBossHpRampStartIndex),
    baseRedBudget: curve.redBudgetBase * es,
    baseReinforce: curve.reinforceBudgetBase * es,
    slamDamage: curve.slamDamageBase * curve.endlessSlamGrowth ** (idx - 1),
    addScale: curve.endlessAddGrowth ** (idx - 1),
    pillarScale: es,
    forceSingleBoss: idx <= 2,
    singleChanceOverride: singleChance,
    mulChanceOverride: curve.endlessMulChance,
    weaponGatesOverride: curve.endlessWeaponGates,
    rightMulGate: curve.endlessRightMulGate,
    isIntro: false,
    finale: null,
    idSalt: 5000 + (idx % 1000),
    isEndless: true,
  });
}
