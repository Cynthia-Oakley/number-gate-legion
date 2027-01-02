import type { HazardState } from '../types';
import type { World } from '../world';
import { damageBlue } from './blueDamage';

function hazardArea(h: Pick<HazardState, 'radius' | 'halfW' | 'halfD'>): number {
  if (h.halfW !== undefined && h.halfD !== undefined) return 4 * h.halfW * h.halfD;
  return h.radius * h.radius * Math.PI;
}

export function hazardDistance(
  h: Pick<HazardState, 'x' | 'z' | 'radius' | 'halfW' | 'halfD'>,
  x: number,
  z: number,
): number {
  if (h.halfW !== undefined && h.halfD !== undefined) {
    const dx = Math.max(0, Math.abs(x - h.x) - h.halfW);
    const dz = Math.max(0, Math.abs(z - h.z) - h.halfD);
    return Math.hypot(dx, dz);
  }
  return Math.max(0, Math.hypot(x - h.x, z - h.z) - h.radius);
}

function coverageArea(world: World, kind: 'burn' | 'freeze'): number {
  let sum = 0;
  for (let i = 0; i < world.hazards.length; i++) {
    const h = world.hazards[i];
    if (h.kind === kind && h.remaining > 0) sum += hazardArea(h);
  }
  return sum;
}

export function addHazard(world: World, def: Omit<HazardState, 'id'>): HazardState | null {
  const cfg = world.config;
  if (def.kind === 'burn' || def.kind === 'freeze') {
    const area = coverageArea(world, def.kind) + hazardArea(def);
    const maxCov =
      def.kind === 'burn' ? cfg.bossKinds.burn.maxCoverage : cfg.bossKinds.freeze.maxCoverage;
    const windowDepth = cfg.bossKinds.burn.windowDepth;
    const roadWidth = world.level.bounds.maxX - world.level.bounds.minX;
    if (area / (roadWidth * windowDepth) > maxCov) return null;
  }
  if (world.hazards.length >= cfg.limits.maxHazards && world.hazards.length > 0) {
    if (def.kind !== 'burn' && world.hazards.some((h) => h.kind === 'burn')) return null;
    world.hazards.shift();
  }
  const h: HazardState = { ...def, id: world.nextHazardId++ };
  world.hazards.push(h);
  return h;
}

export function isPointInHazard(
  world: World,
  x: number,
  z: number,
  kind: 'burn' | 'freeze',
): boolean {
  for (let i = 0; i < world.hazards.length; i++) {
    const h = world.hazards[i];
    if (h.kind !== kind || h.remaining <= 0) continue;
    if (hazardDistance(h, x, z) <= 0) return true;
  }
  return false;
}

interface AreaHit {
  damage: number;
  hazard: HazardState;
}

function applyUnionAreaDamage(world: World, hits: AreaHit[]): number {
  if (hits.length === 0) return 0;
  const attributed = new Map<HazardState, number>();
  for (const hit of hits) attributed.set(hit.hazard, 0);

  let killed = 0;
  if (world.blueCount > 0) {
    burnDeadScratch.fill(0, 0, world.blueCount);
    const K = world.config.tier.mergeK;
    let lostPower = 0;

    for (let b = 0; b < world.blueCount; b++) {
      let maxDmg = 0;
      let owner: HazardState | null = null;
      for (const hit of hits) {
        if (hazardDistance(hit.hazard, world.bx[b], world.bz[b]) <= 0 && hit.damage >= maxDmg) {
          maxDmg = hit.damage;
          owner = hit.hazard;
        }
      }
      if (!owner || maxDmg <= 0) continue;
      damageBlue(world, b, maxDmg);
      if (world.bhp[b] <= 0 && !burnDeadScratch[b]) {
        burnDeadScratch[b] = 1;
        killed++;
        lostPower += K ** (Math.max(1, world.btier[b] || 1) - 1);
        attributed.set(owner, (attributed.get(owner) ?? 0) + 1);
        world.events.push({ type: 'mobDie', x: world.bx[b], z: world.bz[b], faction: 'blue' });
      }
    }

    if (killed > 0) {
      world.stats.hazardLostCount += killed;
      world.stats.hazardLostPower += lostPower;
      world.compactBlues(burnDeadScratch);
    }
  }

  for (const hit of hits) {
    const h = hit.hazard;
    if (h.kind === 'meteor') {
      world.events.push({
        type: 'meteorBurst',
        x: h.x,
        z: h.z,
        radius: h.radius,
        killed: attributed.get(h) ?? 0,
      });
    }
  }

  return killed;
}

const burnDeadScratch = new Uint8Array(8192);

export function updateHazards(dt: number, world: World): void {
  const interval = Math.max(0.05, world.config.bossKinds.burn.tickInterval);
  const dueBurns: AreaHit[] = [];
  const dueMeteors: AreaHit[] = [];

  for (let i = world.hazards.length - 1; i >= 0; i--) {
    const h = world.hazards[i];
    h.remaining -= dt;

    if (h.kind === 'burn') {
      const warmupLeft = Math.max(0, h.warmup ?? 0);
      h.warmup = Math.max(0, warmupLeft - dt);
      if (warmupLeft <= 0) {
        h.tickTimer -= dt;
        if (h.tickTimer <= 0) {
          h.tickTimer = interval;
          if (h.remaining + dt > 0) {
            dueBurns.push({ damage: h.damage, hazard: h });
          }
        }
      }
      if (h.remaining <= 0) world.hazards.splice(i, 1);
    } else if (h.kind === 'freeze') {
      if (h.remaining <= 0) world.hazards.splice(i, 1);
    } else if (h.kind === 'meteor') {
      if (h.remaining <= 0) {
        dueMeteors.push({ damage: h.damage, hazard: h });
        world.hazards.splice(i, 1);
      }
    }
  }

  if (dueBurns.length > 0) applyUnionAreaDamage(world, dueBurns);
  if (dueMeteors.length > 0) applyUnionAreaDamage(world, dueMeteors);
}
