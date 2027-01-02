import { segmentAabbT, segmentCircleT } from '../geometry';
import type { World } from '../world';
import { damageBlue } from './blueDamage';

const deadShots = new Uint8Array(1024);
const deadBlues = new Uint8Array(4096);

export function spawnEnemyShot(
  world: World,
  x: number,
  z: number,
  vx: number,
  vz: number,
  damage: number,
): boolean {
  if (world.enemyShotCount >= world.config.limits.maxEnemyShots) return false;
  const i = world.enemyShotCount++;
  world.ex[i] = x;
  world.ez[i] = z;
  world.evx[i] = vx;
  world.evz[i] = vz;
  world.eage[i] = 0;
  world.edmg[i] = damage;
  return true;
}

export function updateEnemyShots(dt: number, world: World): void {
  if (world.phase !== 'playing') return;
  const cfg = world.config;
  const count = world.enemyShotCount;
  deadShots.fill(0, 0, count);
  deadBlues.fill(0, 0, world.blueCount);
  const rHit = cfg.red.enemyShotHitRadius;
  const K = cfg.tier.mergeK;
  let lostPower = 0;
  let lostCount = 0;

  for (let a = 0; a < count; a++) {
    const x0 = world.ex[a];
    const z0 = world.ez[a];
    const x1 = x0 + world.evx[a] * dt;
    const z1 = z0 + world.evz[a] * dt;

    let bestT = Infinity;
    let hitBlue = -1;
    let blockedByPillar = false;

    for (let p = 0; p < world.pillars.length; p++) {
      const pillar = world.pillars[p];
      if (!pillar.alive) continue;
      const t = segmentAabbT(
        x0,
        z0,
        x1,
        z1,
        pillar.x - pillar.width / 2,
        pillar.x + pillar.width / 2,
        pillar.z - pillar.depth / 2,
        pillar.z + pillar.depth / 2,
      );
      if (t !== null && t < bestT) {
        bestT = t;
        blockedByPillar = true;
        hitBlue = -1;
      }
    }
    for (let b = 0; b < world.blueCount; b++) {
      if (deadBlues[b] || world.bhp[b] <= 0) continue;
      const t = segmentCircleT(x0, z0, x1, z1, world.bx[b], world.bz[b], rHit);
      if (t !== null && t < bestT) {
        bestT = t;
        hitBlue = b;
        blockedByPillar = false;
      }
    }

    if (hitBlue >= 0) {
      const dmg = world.edmg[a];
      damageBlue(world, hitBlue, dmg);
      if (world.bhp[hitBlue] <= 0 && !deadBlues[hitBlue]) {
        deadBlues[hitBlue] = 1;
        lostCount++;
        lostPower += K ** (Math.max(1, world.btier[hitBlue] || 1) - 1);
        world.events.push({
          type: 'mobDie',
          x: world.bx[hitBlue],
          z: world.bz[hitBlue],
          faction: 'blue',
        });
      }
      deadShots[a] = 1;
    } else if (blockedByPillar) {
      deadShots[a] = 1;
    } else {
      world.ex[a] = x1;
      world.ez[a] = z1;
      world.eage[a] += dt;
      if (world.eage[a] >= cfg.red.enemyShotLife) deadShots[a] = 1;
    }
  }

  if (lostCount > 0) {
    world.stats.hazardLostCount += lostCount;
    world.stats.hazardLostPower += lostPower;
    world.compactBlues(deadBlues);
  }
  world.compactEnemyShots(deadShots);
}
