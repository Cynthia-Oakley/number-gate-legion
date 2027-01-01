import type { BalanceConfig } from '../../config/balance';
import type { World } from '../world';

export interface BlueUnitRecord {
  tier: number;
  hpRatio: number;
  x: number;
  z: number;
  cool: number;
  melee: number;
}

export interface RedUnitRecord {
  tier: number;
  hpRatio: number;
  x: number;
  z: number;
  cool: number;
  uid: number;
  engaged: number;
  homeX: number;
  homeZ: number;
  act: number;
  guard: number;
}

export function tierFactor(tier: number, mergeK: number): number {
  const safeTier = Number.isFinite(tier) ? Math.max(1, Math.floor(tier)) : 1;
  return mergeK ** Math.min(80, safeTier - 1);
}

export function maxBlueHp(tier: number, cfg: BalanceConfig): number {
  return cfg.archer.hp * tierFactor(tier, cfg.tier.mergeK);
}

export function maxRedHp(tier: number, cfg: BalanceConfig): number {
  return cfg.red.baseHp * tierFactor(tier, cfg.tier.mergeK);
}

export function blueEquivalent(world: World): number {
  const K = world.config.tier.mergeK;
  let sum = 0;
  for (let i = 0; i < world.blueCount; i++) sum += tierFactor(world.btier[i], K);
  return sum;
}

export function redEquivalent(world: World): number {
  const K = world.config.tier.mergeK;
  let sum = 0;
  for (let i = 0; i < world.redCount; i++) sum += tierFactor(world.rtier[i], K);
  return sum;
}

export function distributeBudgetCanonical(
  budget: number,
  mergeK: number,
): Array<{ tier: number; count: number }> {
  let b = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : 0));
  const k = Math.max(2, Math.floor(mergeK));
  const out: Array<{ tier: number; count: number }> = [];
  let tier = 1;
  while (b > 0) {
    const digit = b % k;
    if (digit > 0) out.push({ tier, count: digit });
    b = Math.floor(b / k);
    tier++;
  }
  return out;
}

function bucketOf<T>(map: Map<number, T[]>, tier: number): T[] {
  let list = map.get(tier);
  if (!list) {
    list = [];
    map.set(tier, list);
  }
  return list;
}

function chooseMergeTier<T>(buckets: Map<number, T[]>, k: number): number {
  let bestTier = -1;
  let bestLen = -1;
  for (const [tier, list] of buckets) {
    if (
      list.length >= k &&
      (list.length > bestLen || (list.length === bestLen && tier < bestTier))
    ) {
      bestTier = tier;
      bestLen = list.length;
    }
  }
  if (bestTier >= 0) return bestTier;
  for (const tier of [...buckets.keys()].sort((a, b) => a - b)) {
    if ((buckets.get(tier)?.length ?? 0) >= 2) return tier;
  }
  return -1;
}

function mergeGroup<T extends { tier: number; hpRatio: number }>(
  list: T[],
  nTake: number,
  makeNext: (avgRatio: number, sample: T[]) => T,
): T {
  const sample = list.splice(list.length - nTake, nTake);
  let ratioSum = 0;
  for (const s of sample) ratioSum += Math.min(1, Math.max(0, s.hpRatio));
  return makeNext(ratioSum / Math.max(1, sample.length), sample);
}

function collectBlue(world: World): Map<number, BlueUnitRecord[]> {
  const buckets = new Map<number, BlueUnitRecord[]>();
  const cfg = world.config;
  for (let i = 0; i < world.blueCount; i++) {
    const t = Math.max(1, world.btier[i] || 1);
    const maxHp = maxBlueHp(t, cfg);
    bucketOf(buckets, t).push({
      tier: t,
      hpRatio: maxHp > 0 ? world.bhp[i] / maxHp : 1,
      x: world.bx[i],
      z: world.bz[i],
      cool: world.bcool[i],
      melee: world.bmelee[i],
    });
  }
  return buckets;
}

function countBuckets<T>(buckets: Map<number, T[]>): number {
  let n = 0;
  for (const list of buckets.values()) n += list.length;
  return n;
}

function reduceBlue(
  buckets: Map<number, BlueUnitRecord[]>,
  total: number,
  cap: number,
  K: number,
): number {
  let cur = total;
  while (cur > cap) {
    const tier = chooseMergeTier(buckets, K);
    if (tier < 0) break;
    const list = bucketOf(buckets, tier);
    const nTake = Math.min(list.length, K);
    const nextTier = tier + 1;
    const next = mergeGroup(list, nTake, (avgRatio, sample) => ({
      tier: nextTier,
      hpRatio: avgRatio,
      x: sample[0]?.x ?? 0,
      z: sample[0]?.z ?? 0,
      cool: sample[0]?.cool ?? 0,
      melee: sample[0]?.melee ?? 0,
    }));
    bucketOf(buckets, nextTier).push(next);
    cur -= nTake - 1;
  }
  return cur;
}

function writeBlue(world: World, buckets: Map<number, BlueUnitRecord[]>): void {
  const cfg = world.config;
  let w = 0;
  for (const t of [...buckets.keys()].sort((a, b) => a - b)) {
    for (const rec of bucketOf(buckets, t)) {
      if (w >= world.bx.length) break;
      world.bx[w] = rec.x;
      world.bz[w] = rec.z;
      world.bcool[w] = rec.cool;
      world.btier[w] = rec.tier;
      world.bhp[w] = rec.hpRatio * maxBlueHp(rec.tier, cfg);
      world.bmelee[w] = rec.melee;
      w++;
    }
  }
  world.blueCount = w;
  if (w > world.stats.peakBlue) world.stats.peakBlue = w;
  const eq = blueEquivalent(world);
  if (eq > world.stats.peakEquivalent) world.stats.peakEquivalent = eq;
}

export function enforceBlueSlotCap(world: World): void {
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const buckets = collectBlue(world);
  reduceBlue(buckets, countBuckets(buckets), cfg.limits.blueSlotCap, K);
  writeBlue(world, buckets);
}

export function addBluePower(
  world: World,
  amount: number,
  originX = world.anchorX,
  originZ = world.anchorZ,
): number {
  const n = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (n <= 0) return 0;
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const cap = cfg.limits.blueSlotCap;
  const buckets = collectBlue(world);
  const existingCount = countBuckets(buckets);
  const spreadCols = 12;
  let idx = 0;

  const pushOne = (tier: number) => {
    bucketOf(buckets, tier).push({
      tier,
      hpRatio: 1,
      x: originX + ((idx % spreadCols) - (spreadCols - 1) / 2) * 0.18 + (world.rng() - 0.5) * 0.08,
      z: originZ + ((Math.floor(idx / spreadCols) % 6) - 2.5) * 0.18 + (world.rng() - 0.5) * 0.08,
      cool: world.rng() * cfg.archer.fireInterval,
      melee: 0,
    });
    idx++;
  };

  if (existingCount + n <= cap) {
    for (let k = 0; k < n; k++) pushOne(1);
  } else {
    for (const part of distributeBudgetCanonical(n, K)) {
      for (let k = 0; k < part.count; k++) pushOne(part.tier);
    }
  }
  reduceBlue(buckets, countBuckets(buckets), cap, K);
  writeBlue(world, buckets);
  return n;
}

export function multiplyBluePower(world: World, factor: number): void {
  const m = Math.max(1, Math.floor(Number.isFinite(factor) ? factor : 1));
  if (m === 1 || world.blueCount === 0) return;
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const src = collectBlue(world);
  const buckets = new Map<number, BlueUnitRecord[]>();
  for (const [tier, list] of src) {
    const dst = bucketOf(buckets, tier);
    for (const rec of list) {
      for (let copy = 0; copy < m; copy++) {
        dst.push({
          ...rec,
          x: rec.x + (copy === 0 ? 0 : (copy - m / 2) * 0.2),
          cool: copy === 0 ? rec.cool : world.rng() * cfg.archer.fireInterval,
        });
      }
    }
  }
  reduceBlue(buckets, countBuckets(buckets), cfg.limits.blueSlotCap, K);
  writeBlue(world, buckets);
}

function collectRed(world: World): Map<number, RedUnitRecord[]> {
  const buckets = new Map<number, RedUnitRecord[]>();
  const cfg = world.config;
  for (let i = 0; i < world.redCount; i++) {
    const t = Math.max(1, world.rtier[i] || 1);
    const maxHp = maxRedHp(t, cfg);
    bucketOf(buckets, t).push({
      tier: t,
      hpRatio: maxHp > 0 ? world.rhp[i] / maxHp : 1,
      x: world.rx[i],
      z: world.rz[i],
      cool: world.rcool[i],
      uid: world.ruid[i],
      engaged: world.rengaged[i],
      homeX: world.rhomeX[i],
      homeZ: world.rhomeZ[i],
      act: world.ractivation[i],
      guard: world.rguard[i],
    });
  }
  return buckets;
}

function reduceRed(
  buckets: Map<number, RedUnitRecord[]>,
  total: number,
  cap: number,
  K: number,
): number {
  let cur = total;
  while (cur > cap) {
    const tier = chooseMergeTier(buckets, K);
    if (tier < 0) break;
    const list = bucketOf(buckets, tier);
    const nTake = Math.min(list.length, K);
    const nextTier = tier + 1;
    const next = mergeGroup(list, nTake, (avgRatio, sample) => {
      const first = sample[0];
      return {
        tier: nextTier,
        hpRatio: avgRatio,
        x: first?.x ?? 0,
        z: first?.z ?? 0,
        cool: first?.cool ?? 0,
        uid: first?.uid ?? 0,
        engaged: first?.engaged ?? 0,
        homeX: first?.homeX ?? 0,
        homeZ: first?.homeZ ?? 0,
        act: first?.act ?? 0,
        guard: first?.guard ?? 0,
      };
    });
    bucketOf(buckets, nextTier).push(next);
    cur -= nTake - 1;
  }
  return cur;
}

function writeRed(world: World, buckets: Map<number, RedUnitRecord[]>): void {
  const cfg = world.config;
  let w = 0;
  for (const t of [...buckets.keys()].sort((a, b) => a - b)) {
    for (const rec of bucketOf(buckets, t)) {
      if (w >= world.rx.length) break;
      world.rx[w] = rec.x;
      world.rz[w] = rec.z;
      world.rcool[w] = rec.cool;
      world.rmaxhp[w] = maxRedHp(rec.tier, cfg);
      world.rhp[w] = rec.hpRatio * world.rmaxhp[w];
      world.rtier[w] = rec.tier;
      world.ruid[w] = rec.uid > 0 ? rec.uid : world.nextRedUid++;
      world.rengaged[w] = rec.engaged;
      world.rhomeX[w] = rec.homeX;
      world.rhomeZ[w] = rec.homeZ;
      world.ractivation[w] = rec.act;
      world.rguard[w] = rec.guard;
      w++;
    }
  }
  world.redCount = w;
}

export function enforceRedSlotCap(world: World): void {
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const buckets = collectRed(world);
  reduceRed(buckets, countBuckets(buckets), cfg.limits.redSlotCap, K);
  writeRed(world, buckets);
}

export function spawnRedGroupExact(
  world: World,
  cx: number,
  cz: number,
  count: number,
  cols: number,
  spacing: number,
  activationRange: number,
  engaged: boolean,
): void {
  const cfg = world.config;
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (n <= 0) return;
  const buckets = collectRed(world);
  const safeCols = Math.max(1, cols);
  const rows = Math.max(1, Math.ceil(n / safeCols));
  const l1 = bucketOf(buckets, 1);
  for (let k = 0; k < n; k++) {
    const r = Math.floor(k / safeCols);
    const c = k % safeCols;
    l1.push({
      tier: 1,
      hpRatio: 1,
      x: cx + (c - (safeCols - 1) / 2) * spacing,
      z: cz + (r - (rows - 1) / 2) * spacing,
      cool: cfg.red.firstHitDelay,
      uid: world.nextRedUid++,
      engaged: engaged ? 1 : 0,
      homeX: cx,
      homeZ: cz,
      act: activationRange,
      guard: engaged ? 0 : 1,
    });
  }
  reduceRed(
    buckets,
    countBuckets(buckets),
    cfg.limits.redSlotCap,
    Math.max(2, Math.floor(cfg.tier.mergeK)),
  );
  writeRed(world, buckets);
}

export function spawnRedGroupBudget(
  world: World,
  cx: number,
  cz: number,
  budget: number,
  cols: number,
  spacing: number,
  activationRange: number,
  engaged: boolean,
): void {
  const cfg = world.config;
  const b = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : 0));
  if (b <= 0) return;
  const parts = distributeBudgetCanonical(b, cfg.tier.mergeK);
  const buckets = collectRed(world);
  let slotIdx = 0;
  const safeCols = Math.max(1, cols);
  const totalCount = parts.reduce((acc, p) => acc + p.count, 0);
  const rows = Math.max(1, Math.ceil(totalCount / safeCols));
  for (const part of parts) {
    for (let k = 0; k < part.count; k++) {
      const r = Math.floor(slotIdx / safeCols);
      const c = slotIdx % safeCols;
      slotIdx++;
      bucketOf(buckets, part.tier).push({
        tier: part.tier,
        hpRatio: 1,
        x: cx + (c - (safeCols - 1) / 2) * spacing,
        z: cz + (r - (rows - 1) / 2) * spacing,
        cool: cfg.red.firstHitDelay,
        uid: world.nextRedUid++,
        engaged: engaged ? 1 : 0,
        homeX: cx,
        homeZ: cz,
        act: activationRange,
        guard: engaged ? 0 : 1,
      });
    }
  }
  reduceRed(
    buckets,
    countBuckets(buckets),
    cfg.limits.redSlotCap,
    Math.max(2, Math.floor(cfg.tier.mergeK)),
  );
  writeRed(world, buckets);
}

export function spawnBlueCanonicalPower(world: World, power: number): void {
  const cfg = world.config;
  const p = Math.max(0, Math.floor(Number.isFinite(power) ? power : 0));
  if (p <= 0) return;
  const parts = distributeBudgetCanonical(p, cfg.tier.mergeK);
  const totalCount = parts.reduce((acc, part) => acc + part.count, 0);
  const cols = Math.max(1, Math.ceil(Math.sqrt(totalCount)));
  let idx = 0;
  for (const part of parts) {
    for (let k = 0; k < part.count; k++) {
      if (world.blueCount >= world.bx.length) break;
      const i = world.blueCount++;
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      idx++;
      world.bx[i] = world.anchorX + (c - (cols - 1) / 2) * 0.65;
      world.bz[i] = world.anchorZ + (r - 1) * 0.6;
      world.bcool[i] = world.rng() * cfg.archer.fireInterval;
      world.btier[i] = part.tier;
      world.bhp[i] = maxBlueHp(part.tier, cfg);
      world.bmelee[i] = 0;
    }
  }
  if (world.blueCount > world.stats.peakBlue) world.stats.peakBlue = world.blueCount;
  const eq = blueEquivalent(world);
  if (eq > world.stats.peakEquivalent) world.stats.peakEquivalent = eq;
}
