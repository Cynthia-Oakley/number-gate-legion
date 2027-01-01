import type { BalanceConfig } from '../../config/balance';
import { RED_KIND, type RedKindCode } from '../types';
import type { World } from '../world';

export function redKindKey(rkind: RedKindCode): 'melee' | 'shield' | 'rusher' | 'thrower' {
  if (rkind === RED_KIND.shield) return 'shield';
  if (rkind === RED_KIND.rusher) return 'rusher';
  if (rkind === RED_KIND.thrower) return 'thrower';
  return 'melee';
}

export function redHpMul(rkind: RedKindCode, cfg: BalanceConfig): number {
  return cfg.redKinds[redKindKey(rkind)].hpMul;
}

export interface BlueUnitRecord {
  tier: number;
  hpRatio: number;
  x: number;
  z: number;
  cool: number;
  melee: number;
  count: number;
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
  rkind: RedKindCode;
  rslow: number;
  count: number;
}

export function tierFactor(tier: number, mergeK: number): number {
  const safeTier = Number.isFinite(tier) ? Math.max(1, Math.floor(tier)) : 1;
  return mergeK ** Math.min(80, safeTier - 1);
}

export function maxBlueHp(tier: number, cfg: BalanceConfig): number {
  return cfg.archer.hp * tierFactor(tier, cfg.tier.mergeK);
}

export function maxRedHp(
  tier: number,
  cfg: BalanceConfig,
  rkind: RedKindCode = RED_KIND.melee,
): number {
  return cfg.red.baseHp * redHpMul(rkind, cfg) * tierFactor(tier, cfg.tier.mergeK);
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
  for (let i = 0; i < world.redCount; i++) {
    sum += tierFactor(world.rtier[i], K) * redHpMul(world.rkind[i] as RedKindCode, world.config);
  }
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
      count: 1,
    });
  }
  return buckets;
}

function blueListUnits(list: readonly BlueUnitRecord[]): number {
  let n = 0;
  for (const r of list) n += r.count;
  return n;
}

function countBlueUnits(buckets: Map<number, BlueUnitRecord[]>): number {
  let n = 0;
  for (const list of buckets.values()) n += blueListUnits(list);
  return n;
}

function canonicalCarryBlue(buckets: Map<number, BlueUnitRecord[]>, K: number): void {
  let highestOccupied = 0;
  for (const [t, list] of buckets) {
    if (blueListUnits(list) > 0 && t > highestOccupied) highestOccupied = t;
  }
  const limitTier = highestOccupied + 64;
  for (let t = 1; t <= limitTier; t++) {
    const list = bucketOf(buckets, t);
    const W = blueListUnits(list);
    if (W === 0) {
      buckets.set(t, []);
      continue;
    }
    if (W >= Number.MAX_SAFE_INTEGER) break;
    let ratioSum = 0;
    let xSum = 0;
    let zSum = 0;
    for (const r of list) {
      ratioSum += Math.min(1, Math.max(0, r.hpRatio)) * r.count;
      xSum += r.x * r.count;
      zSum += r.z * r.count;
    }
    const avgRatio = ratioSum / W;
    const avgX = xSum / W;
    const avgZ = zSum / W;
    const first = list[0];
    const cool = first?.cool ?? 0;
    const melee = first?.melee ?? 0;

    const carryUnits = Math.floor(W / K);
    const rem = W - carryUnits * K;
    buckets.set(
      t,
      rem > 0 ? [{ tier: t, count: rem, hpRatio: avgRatio, x: avgX, z: avgZ, cool, melee }] : [],
    );
    if (carryUnits > 0) {
      if (t + 1 > highestOccupied) highestOccupied = t + 1;
      bucketOf(buckets, t + 1).push({
        tier: t + 1,
        count: carryUnits,
        hpRatio: avgRatio,
        x: avgX,
        z: avgZ,
        cool,
        melee,
      });
    }
    if (t >= highestOccupied && carryUnits === 0) break;
  }
}

function reduceBlue(
  buckets: Map<number, BlueUnitRecord[]>,
  total: number,
  cap: number,
  K: number,
): number {
  if (total <= cap) return total;
  canonicalCarryBlue(buckets, K);
  return countBlueUnits(buckets);
}

function writeBlue(world: World, buckets: Map<number, BlueUnitRecord[]>): void {
  const cfg = world.config;
  let w = 0;
  for (const t of [...buckets.keys()].sort((a, b) => a - b)) {
    for (const rec of bucketOf(buckets, t)) {
      for (let c = 0; c < rec.count; c++) {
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
  if (countBlueUnits(buckets) > cfg.limits.blueSlotCap) {
    reduceBlue(buckets, countBlueUnits(buckets), cfg.limits.blueSlotCap, K);
  }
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
  const existingCount = countBlueUnits(buckets);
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
      count: 1,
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
  if (existingCount + n > cap) {
    reduceBlue(buckets, countBlueUnits(buckets), cap, K);
  }
  writeBlue(world, buckets);
  return n;
}

export function multiplyBluePower(world: World, factor: number): void {
  const m = Math.max(1, Math.floor(Number.isFinite(factor) ? factor : 1));
  if (m === 1 || world.blueCount === 0) return;
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const buckets = collectBlue(world);
  for (const list of buckets.values()) {
    for (const rec of list) rec.count *= m;
  }
  if (countBlueUnits(buckets) > cfg.limits.blueSlotCap) {
    reduceBlue(buckets, countBlueUnits(buckets), cfg.limits.blueSlotCap, K);
  }
  writeBlue(world, buckets);
}

type RedBuckets = Map<string, RedUnitRecord[]>;

function redBucketOf(buckets: RedBuckets, rk: RedKindCode, tier: number): RedUnitRecord[] {
  const key = `${rk}:${tier}`;
  let list = buckets.get(key);
  if (!list) {
    list = [];
    buckets.set(key, list);
  }
  return list;
}

function redListUnits(list: readonly RedUnitRecord[]): number {
  let n = 0;
  for (const r of list) n += r.count;
  return n;
}

function countRedUnits(buckets: RedBuckets): number {
  let n = 0;
  for (const list of buckets.values()) n += redListUnits(list);
  return n;
}

function collectRed(world: World): RedBuckets {
  const buckets: RedBuckets = new Map();
  const cfg = world.config;
  for (let i = 0; i < world.redCount; i++) {
    const t = Math.max(1, world.rtier[i] || 1);
    const rk = (world.rkind[i] ?? RED_KIND.melee) as RedKindCode;
    const maxHp = maxRedHp(t, cfg, rk);
    redBucketOf(buckets, rk, t).push({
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
      rkind: rk,
      rslow: world.rslow[i] || 0,
      count: 1,
    });
  }
  return buckets;
}

function canonicalCarryRedForKind(buckets: RedBuckets, rk: RedKindCode, K: number): void {
  let maxTier = 0;
  for (const list of buckets.values()) {
    for (const r of list) {
      if (r.rkind === rk && r.count > 0 && r.tier > maxTier) maxTier = r.tier;
    }
  }
  const limitTier = maxTier + 64;
  for (let t = 1; t <= limitTier; t++) {
    const list = redBucketOf(buckets, rk, t);
    const W = redListUnits(list);
    if (W === 0) {
      redBucketOf(buckets, rk, t).length = 0;
      continue;
    }
    if (W >= Number.MAX_SAFE_INTEGER) break;
    let ratioSum = 0;
    let maxSlow = 0;
    for (const r of list) {
      ratioSum += Math.min(1, Math.max(0, r.hpRatio)) * r.count;
      if (r.rslow > maxSlow) maxSlow = r.rslow;
    }
    const avgRatio = ratioSum / W;
    const base: RedUnitRecord = { ...list[0], hpRatio: avgRatio, rslow: maxSlow };
    const carryUnits = Math.floor(W / K);
    const rem = W - carryUnits * K;
    buckets.set(`${rk}:${t}`, rem > 0 ? [{ ...base, tier: t, count: rem }] : []);
    if (carryUnits > 0) {
      redBucketOf(buckets, rk, (t + 1) as number).push({ ...base, tier: t + 1, count: carryUnits });
      if (t + 1 > maxTier) maxTier = t + 1;
    }
    if (t >= maxTier && carryUnits === 0) break;
  }
}

function reduceRed(buckets: RedBuckets, total: number, cap: number, K: number): number {
  if (total <= cap) return total;
  for (const rk of [RED_KIND.melee, RED_KIND.shield, RED_KIND.rusher, RED_KIND.thrower]) {
    canonicalCarryRedForKind(buckets, rk, K);
  }
  return countRedUnits(buckets);
}

function writeRed(world: World, buckets: RedBuckets): void {
  const cfg = world.config;
  let w = 0;
  const entries = [...buckets.entries()]
    .filter(([, list]) => redListUnits(list) > 0)
    .sort((a, b) => {
      const [ak, at] = a[0].split(':').map(Number);
      const [bk, bt] = b[0].split(':').map(Number);
      return ak - bk || at - bt;
    });
  for (const [, list] of entries) {
    for (const rec of list) {
      for (let c = 0; c < rec.count; c++) {
        if (w >= world.rx.length) break;
        world.rx[w] = rec.x;
        world.rz[w] = rec.z;
        world.rcool[w] = rec.cool;
        world.rmaxhp[w] = maxRedHp(rec.tier, cfg, rec.rkind);
        world.rhp[w] = rec.hpRatio * world.rmaxhp[w];
        world.rtier[w] = rec.tier;
        world.rkind[w] = rec.rkind;
        world.rslow[w] = rec.rslow;
        world.ruid[w] = rec.uid > 0 ? rec.uid : world.nextRedUid++;
        world.rengaged[w] = rec.engaged;
        world.rhomeX[w] = rec.homeX;
        world.rhomeZ[w] = rec.homeZ;
        world.ractivation[w] = rec.act;
        world.rguard[w] = rec.guard;
        w++;
      }
    }
  }
  world.redCount = w;
}

export function enforceRedSlotCap(world: World): void {
  const cfg = world.config;
  const K = Math.max(2, Math.floor(cfg.tier.mergeK));
  const buckets = collectRed(world);
  if (countRedUnits(buckets) > cfg.limits.redSlotCap) {
    reduceRed(buckets, countRedUnits(buckets), cfg.limits.redSlotCap, K);
  }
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
  rkind: RedKindCode = RED_KIND.melee,
): void {
  const cfg = world.config;
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  if (n <= 0) return;
  const buckets = collectRed(world);
  const safeCols = Math.max(1, cols);
  const rows = Math.max(1, Math.ceil(n / safeCols));
  const list = redBucketOf(buckets, rkind, 1);
  for (let k = 0; k < n; k++) {
    const r = Math.floor(k / safeCols);
    const c = k % safeCols;
    list.push({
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
      rkind,
      rslow: 0,
      count: 1,
    });
  }
  const totalUnits = countRedUnits(buckets);
  if (totalUnits > cfg.limits.redSlotCap) {
    reduceRed(buckets, totalUnits, cfg.limits.redSlotCap, Math.max(2, Math.floor(cfg.tier.mergeK)));
  }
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
  rkind: RedKindCode = RED_KIND.melee,
): void {
  const cfg = world.config;
  const b = Math.max(0, Math.floor(Number.isFinite(budget) ? budget : 0));
  if (b <= 0) return;
  const hpMul = redHpMul(rkind, cfg);
  const tierBudget = Math.floor(b / hpMul);
  if (tierBudget <= 0) return;
  const parts = distributeBudgetCanonical(tierBudget, cfg.tier.mergeK);
  const buckets = collectRed(world);
  let slotIdx = 0;
  const safeCols = Math.max(1, cols);
  const totalCount = parts.reduce((acc, p) => acc + p.count, 0);
  const rows = Math.max(1, Math.ceil(totalCount / safeCols));
  for (const part of parts) {
    const list = redBucketOf(buckets, rkind, part.tier);
    for (let k = 0; k < part.count; k++) {
      const r = Math.floor(slotIdx / safeCols);
      const c = slotIdx % safeCols;
      slotIdx++;
      list.push({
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
        rkind,
        rslow: 0,
        count: 1,
      });
    }
  }
  const totalUnits = countRedUnits(buckets);
  if (totalUnits > cfg.limits.redSlotCap) {
    reduceRed(buckets, totalUnits, cfg.limits.redSlotCap, Math.max(2, Math.floor(cfg.tier.mergeK)));
  }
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
