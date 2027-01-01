import { pushCircleOutOfAabb } from '../geometry';
import type { World } from '../world';
import { spawnRedGroupBudget } from './squad';

const slamDeadScratch = new Uint8Array(4096);

export function updateBosses(dt: number, world: World): void {
  if (world.blueCount <= 0 || world.phase !== 'playing') return;
  const bcfg = world.config.boss;
  const K = world.config.tier.mergeK;

  for (let i = 0; i < world.bosses.length; i++) {
    const boss = world.bosses[i];
    if (boss.hp <= 0) continue;
    boss.elapsed += dt;

    boss.reinforceTimer -= dt;
    if (boss.reinforceTimer <= 0) {
      boss.reinforceTimer = bcfg.reinforceInterval;
      if (boss.reinforceBudget > 0) {
        const ahead = Math.min(16, Math.max(7, (boss.z - world.anchorZ) * 0.55));
        spawnRedGroupBudget(
          world,
          boss.x,
          world.anchorZ + ahead,
          boss.reinforceBudget,
          bcfg.reinforceCols,
          bcfg.reinforceSpacing,
          45,
          true,
        );
      }
    }

    if (boss.state === 'approach') {
      const dx = world.anchorX - boss.x;
      const stepX = Math.min(Math.abs(dx), bcfg.chaseXSpeed * dt);
      if (Math.abs(dx) > 1e-4) boss.x += Math.sign(dx) * stepX;

      const targetZ = Math.min(boss.z, world.anchorZ + bcfg.standoffDist);
      const dz = targetZ - boss.z;
      const stepZ = Math.min(Math.abs(dz), bcfg.speed * dt);
      if (Math.abs(dz) > 1e-4) boss.z += Math.sign(dz) * stepZ;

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

      if (Math.abs(boss.z - world.anchorZ) <= bcfg.slamTriggerDist) {
        boss.state = 'windup';
        boss.timer =
          boss.elapsed >= bcfg.enrageSeconds ? bcfg.windup * bcfg.enrageWindupFactor : bcfg.windup;
        boss.lockX = world.anchorX;
        boss.lockZ = world.anchorZ;
      }
    } else if (boss.state === 'windup') {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        for (let b = 0; b < world.blueCount; b++) {
          if (Math.hypot(world.bx[b] - boss.lockX, world.bz[b] - boss.lockZ) <= bcfg.slamRadius) {
            world.bhp[b] -= boss.slamDamage;
          }
        }
        slamDeadScratch.fill(0, 0, world.blueCount);
        let lostCount = 0;
        let lostPower = 0;
        for (let b = 0; b < world.blueCount; b++) {
          if (world.bhp[b] <= 0) {
            slamDeadScratch[b] = 1;
            lostCount++;
            lostPower += K ** (Math.max(1, world.btier[b] || 1) - 1);
          }
        }
        world.compactBlues(slamDeadScratch);
        world.stats.slamLost += lostCount;
        world.stats.powerLostSlam += lostPower;
        world.events.push({
          type: 'slam',
          x: boss.lockX,
          z: boss.lockZ,
          radius: bcfg.slamRadius,
          killed: lostCount,
        });
        boss.state = 'recover';
        boss.timer = bcfg.recover;
      }
    } else if (boss.state === 'recover') {
      const dx = world.anchorX - boss.x;
      const stepX = Math.min(Math.abs(dx), bcfg.chaseXSpeed * 1.25 * dt);
      if (Math.abs(dx) > 1e-4) boss.x += Math.sign(dx) * stepX;
      boss.timer -= dt;
      if (boss.timer <= 0) boss.state = 'approach';
    }
  }
}
