import { pushCircleOutOfAabb } from '../geometry';
import type { World } from '../world';

const slamDeadScratch = new Uint8Array(2000);

export function updateBosses(dt: number, world: World): void {
  if (world.blueCount <= 0) return;
  const bcfg = world.config.boss;

  for (let i = 0; i < world.bosses.length; i++) {
    const boss = world.bosses[i];
    if (boss.hp <= 0) continue;

    if (boss.state === 'approach') {
      const dx = world.anchorX - boss.x;
      const dz = world.anchorZ - boss.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-4) {
        const step = Math.min(dist, bcfg.speed * dt);
        boss.x += (dx / dist) * step;
        boss.z += (dz / dist) * step;
      }
      for (const p of world.pillars) {
        if (!p.alive) continue;
        const out = pushCircleOutOfAabb(
          boss.x,
          boss.z,
          bcfg.bodyRadius,
          p.x - p.width / 2,
          p.x + p.width / 2,
          p.z - p.depth / 2,
          p.z + p.depth / 2,
        );
        boss.x = out.x;
        boss.z = out.z;
      }

      let minBlueDist = Infinity;
      for (let b = 0; b < world.blueCount; b++) {
        const bd = Math.hypot(world.bx[b] - boss.x, world.bz[b] - boss.z);
        if (bd < minBlueDist) minBlueDist = bd;
      }
      if (minBlueDist <= bcfg.slamTriggerDist) {
        boss.state = 'windup';
        boss.timer = bcfg.windup;
        boss.lockX = world.anchorX;
        boss.lockZ = world.anchorZ;
      }
    } else if (boss.state === 'windup') {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        slamDeadScratch.fill(0, 0, world.blueCount);
        for (let b = 0; b < world.blueCount; b++) {
          if (Math.hypot(world.bx[b] - boss.lockX, world.bz[b] - boss.lockZ) <= bcfg.slamRadius) {
            slamDeadScratch[b] = 1;
          }
        }
        const killed = world.compactBlues(slamDeadScratch);
        world.stats.slamLost += killed;
        world.events.push({
          type: 'slam',
          x: boss.lockX,
          z: boss.lockZ,
          radius: bcfg.slamRadius,
          killed,
        });
        boss.state = 'recover';
        boss.timer = bcfg.recover;
      }
    } else if (boss.state === 'recover') {
      boss.timer -= dt;
      if (boss.timer <= 0) boss.state = 'approach';
    }
  }
}
