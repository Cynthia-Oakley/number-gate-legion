import type { HazardState } from '../types';
import type { World } from '../world';
import { maxBlueHp } from './squad';

const deadScratch = new Uint8Array(4096);

function coverageArea(world: World, kind: 'burn' | 'freeze'): number {
  let sum = 0;
  for (let i = 0; i < world.hazards.length; i++) {
    const h = world.hazards[i];
    if (h.kind === kind && h.remaining > 0) sum += h.radius * h.radius * Math.PI;
  }
  return sum;
}

export function addHazard(world: World, def: Omit<HazardState, 'id'>): HazardState | null {
  const cfg = world.config;
  if (def.kind === 'burn' || def.kind === 'freeze') {
    const area = coverageArea(world, def.kind) + def.radius * def.radius * Math.PI;
    const maxCov =
      def.kind === 'burn' ? cfg.bossKinds.burn.maxCoverage : cfg.bossKinds.freeze.maxCoverage;
    const windowDepth = cfg.bossKinds.burn.windowDepth;
    const roadWidth = world.level.bounds.maxX - world.level.bounds.minX;
    if (area / (roadWidth * windowDepth) > maxCov) return null;
  }
  if (world.hazards.length >= cfg.limits.maxHazards && world.hazards.length > 0) {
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
    const dx = x - h.x;
    const dz = z - h.z;
    if (dx * dx + dz * dz <= h.radius * h.radius) return true;
  }
  return false;
}

function damageBlueCircle(
  world: World,
  cx: number,
  cz: number,
  radius: number,
  damage: number,
): number {
  deadScratch.fill(0, 0, world.blueCount);
  const rSq = radius * radius;
  let killed = 0;
  for (let b = 0; b < world.blueCount; b++) {
    const dx = world.bx[b] - cx;
    const dz = world.bz[b] - cz;
    if (dx * dx + dz * dz <= rSq) {
      world.bhp[b] -= damage;
      if (world.bhp[b] <= 0) {
        deadScratch[b] = 1;
        killed++;
        world.stats.hazardLostCount++;
        world.stats.hazardLostPower +=
          world.config.tier.mergeK ** (Math.max(1, world.btier[b] || 1) - 1);
        world.events.push({ type: 'mobDie', x: world.bx[b], z: world.bz[b], faction: 'blue' });
      }
    }
  }
  if (killed > 0) world.compactBlues(deadScratch);
  return killed;
}

const burnDeadScratch = new Uint8Array(8192);

export function updateHazards(dt: number, world: World): void {
  const bcfg = world.config.bossKinds.burn;
  const interval = bcfg.tickInterval;
  const dueBurns: HazardState[] = [];

  for (let i = world.hazards.length - 1; i >= 0; i--) {
    const h = world.hazards[i];
    h.remaining -= dt;

    if (h.kind === 'burn') {
      h.tickTimer -= dt;
      if (h.tickTimer <= 0) {
        h.tickTimer = interval;
        if (h.remaining + dt > 0 && world.blueCount > 0) dueBurns.push(h);
      }
      if (h.remaining <= 0) world.hazards.splice(i, 1);
    } else if (h.kind === 'freeze') {
      if (h.remaining <= 0) world.hazards.splice(i, 1);
    } else if (h.kind === 'meteor') {
      if (h.remaining <= 0) {
        const killed =
          world.blueCount > 0 ? damageBlueCircle(world, h.x, h.z, h.radius, h.damage) : 0;
        world.events.push({ type: 'meteorBurst', x: h.x, z: h.z, radius: h.radius, killed });
        world.hazards.splice(i, 1);
      }
    }
  }

  if (dueBurns.length > 0 && world.blueCount > 0) {
    burnDeadScratch.fill(0, 0, world.blueCount);
    const K = world.config.tier.mergeK;
    let killed = 0;
    let lostPower = 0;
    for (let b = 0; b < world.blueCount; b++) {
      let inAny = false;
      for (const h of dueBurns) {
        const dx = world.bx[b] - h.x;
        const dz = world.bz[b] - h.z;
        if (dx * dx + dz * dz <= h.radius * h.radius) {
          inAny = true;
          break;
        }
      }
      if (!inAny) continue;
      const maxHp = maxBlueHp(Math.max(1, world.btier[b] || 1), world.config);
      world.bhp[b] -= maxHp * bcfg.hpTickRatio;
      if (world.bhp[b] <= 0 && !burnDeadScratch[b]) {
        burnDeadScratch[b] = 1;
        killed++;
        lostPower += K ** (Math.max(1, world.btier[b] || 1) - 1);
        world.events.push({ type: 'mobDie', x: world.bx[b], z: world.bz[b], faction: 'blue' });
      }
    }
    if (killed > 0) {
      world.stats.hazardLostCount += killed;
      world.stats.hazardLostPower += lostPower;
      world.compactBlues(burnDeadScratch);
    }
  }
}
