import { pushCircleOutOfAabb } from '../geometry';
import type { BossState } from '../types';
import type { World } from '../world';
import { damageBlue } from './blueDamage';
import { addHazard } from './hazards';
import { spawnRedGroupBudget } from './squad';

const deadScratch = new Uint8Array(4096);

function applyCircleDamage(
  world: World,
  cx: number,
  cz: number,
  radius: number,
  damage: number,
  sink: 'slam' | 'hazard',
): number {
  deadScratch.fill(0, 0, world.blueCount);
  const rSq = radius * radius;
  const K = world.config.tier.mergeK;
  let killed = 0;
  for (let b = 0; b < world.blueCount; b++) {
    const dx = world.bx[b] - cx;
    const dz = world.bz[b] - cz;
    if (dx * dx + dz * dz <= rSq) {
      damageBlue(world, b, damage);
      if (world.bhp[b] <= 0) {
        deadScratch[b] = 1;
        killed++;
        const eq = K ** (Math.max(1, world.btier[b] || 1) - 1);
        if (sink === 'slam') {
          world.stats.slamLost++;
          world.stats.powerLostSlam += eq;
        } else {
          world.stats.hazardLostCount++;
          world.stats.hazardLostPower += eq;
        }
      }
    }
  }
  if (killed > 0) world.compactBlues(deadScratch);
  return killed;
}

function applyChargePulse(world: World, boss: BossState): void {
  const cc = world.config.bossKinds.charger;
  deadScratch.fill(0, 0, world.blueCount);
  const K = world.config.tier.mergeK;
  const dmg = boss.slamDamage * cc.damageMul;
  const halfW = cc.width / 2;
  const halfD = world.config.boss.bodyRadius + 0.8;
  let killed = 0;
  for (let b = 0; b < world.blueCount; b++) {
    if (Math.abs(world.bx[b] - boss.lockX) <= halfW && Math.abs(world.bz[b] - boss.z) <= halfD) {
      damageBlue(world, b, dmg);
      if (world.bhp[b] <= 0) {
        deadScratch[b] = 1;
        killed++;
        world.stats.slamLost++;
        world.stats.powerLostSlam += K ** (Math.max(1, world.btier[b] || 1) - 1);
      }
    }
  }
  if (killed > 0) world.compactBlues(deadScratch);
}

function windupDuration(world: World, boss: BossState): number {
  const bcfg = world.config.boss;
  const bk = world.config.bossKinds;
  let base = bcfg.windup;
  if (boss.kind === 'charger') base = bk.charger.windup;
  else if (boss.kind === 'burn') base = bk.burn.windup;
  else if (boss.kind === 'freeze') base = bk.freeze.windup;
  else if (boss.kind === 'meteor') base = bk.meteor.windup;
  return boss.elapsed >= bcfg.enrageSeconds ? base * bcfg.enrageWindupFactor : base;
}

function pushOutOfPillars(world: World, boss: BossState): void {
  for (const p of world.pillars) {
    if (!p.alive) continue;
    const out = pushCircleOutOfAabb(
      boss.x,
      boss.z,
      world.config.boss.bodyRadius,
      p.x - p.width / 2,
      p.x + p.width / 2,
      p.z - p.depth / 2,
      p.z + p.depth / 2,
    );
    boss.x = out.x;
    boss.z = out.z;
  }
}

function spawnBurnZone(world: World, boss: BossState, warmupSec: number): void {
  const bcfg = world.config.bossKinds.burn;
  for (let i = world.hazards.length - 1; i >= 0; i--) {
    if (world.hazards[i].kind === 'burn') world.hazards.splice(i, 1);
  }
  const b = world.level.bounds;
  const laneCount = Math.max(1, Math.floor(bcfg.laneCount));
  const laneW = (b.maxX - b.minX) / laneCount;
  const lane = Math.min(laneCount - 1, Math.max(0, Math.floor(world.rng() * laneCount)));
  const hx = b.minX + (lane + 0.5) * laneW;
  const halfW = laneW / 2;
  const halfD = bcfg.zoneDepth / 2;

  addHazard(world, {
    kind: 'burn',
    x: hx,
    z: boss.lockZ,
    radius: halfW,
    halfW,
    halfD,
    remaining: warmupSec + bcfg.duration,
    warmup: warmupSec,
    tickTimer: bcfg.tickInterval,
    damage: boss.slamDamage * bcfg.damageMul,
  });
  boss.phaseCount = 1;
}

function spawnFreezePatches(world: World, boss: BossState): void {
  const fc = world.config.bossKinds.freeze;
  const patchCount = fc.patchCount;
  const radius = fc.radius;
  const b = world.level.bounds;

  for (let p = 0; p < patchCount; p++) {
    let placed = false;
    for (let att = 0; att < 8 && !placed; att++) {
      const angle = world.rng() * Math.PI * 2;
      const dist = fc.minDist + world.rng() * (fc.maxDist - fc.minDist);
      const hx = Math.min(
        Math.max(boss.lockX + Math.cos(angle) * dist, b.minX + radius),
        b.maxX - radius,
      );
      const hz = Math.min(
        Math.max(boss.lockZ + Math.sin(angle) * dist * 0.6, boss.lockZ - 5),
        boss.lockZ + 7,
      );

      let overlapsExisting = false;
      for (const h of world.hazards) {
        if (h.kind !== 'freeze') continue;
        const dx = h.x - hx;
        const dz = h.z - hz;
        const minSep = (h.radius + radius) * 0.6;
        if (dx * dx + dz * dz < minSep * minSep) {
          overlapsExisting = true;
          break;
        }
      }
      if (overlapsExisting) continue;

      const added = addHazard(world, {
        kind: 'freeze',
        x: hx,
        z: hz,
        radius,
        remaining: fc.duration,
        tickTimer: 0,
        damage: 0,
      });
      placed = added !== null;
      if (!added) break;
    }
    if (!placed) break;
  }
}

function spawnMeteorWave(world: World, boss: BossState): void {
  const bk = world.config.bossKinds.meteor;
  const b = world.level.bounds;
  for (let i = 0; i < bk.perWave; i++) {
    const hx = Math.min(
      Math.max(boss.lockX + (world.rng() - 0.5) * bk.spreadX, b.minX + bk.radius),
      b.maxX - bk.radius,
    );
    const hz = boss.lockZ + (world.rng() - 0.5) * bk.spreadZ;
    const added = addHazard(world, {
      kind: 'meteor',
      x: hx,
      z: hz,
      radius: bk.radius,
      remaining: bk.fallTime,
      tickTimer: 0,
      damage: boss.slamDamage * bk.damageMul,
    });
    if (!added && world.hazards.length >= world.config.limits.maxHazards) break;
  }
}

export function updateBosses(dt: number, world: World): void {
  if (world.blueCount <= 0 || world.phase !== 'playing') return;
  const bcfg = world.config.boss;
  const bk = world.config.bossKinds;
  const bounds = world.level.bounds;

  let highPressureBusy = false;
  for (let i = 0; i < world.bosses.length; i++) {
    const b = world.bosses[i];
    if (b.hp > 0 && (b.state === 'windup' || b.state === 'active')) highPressureBusy = true;
  }

  for (let i = 0; i < world.bosses.length; i++) {
    const boss = world.bosses[i];
    if (boss.hp <= 0) continue;
    boss.elapsed += dt;

    if (boss.reinforceBudget > 0) {
      boss.reinforceTimer -= dt;
      if (boss.reinforceTimer <= 0) {
        boss.reinforceTimer = bcfg.reinforceInterval;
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
      pushOutOfPillars(world, boss);

      if (!highPressureBusy && Math.abs(boss.z - world.anchorZ) <= bcfg.bossTriggerDist) {
        const windupSec = windupDuration(world, boss);
        boss.state = 'windup';
        boss.timer = windupSec;
        if (boss.kind === 'charger') {
          boss.lockX = Math.min(
            Math.max(world.anchorX, bounds.minX + bk.charger.width / 2 + 0.5),
            bounds.maxX - bk.charger.width / 2 - 0.5,
          );
        } else {
          boss.lockX = world.anchorX;
        }
        boss.lockZ = world.anchorZ;
        boss.phaseCount = 0;
        if (boss.kind === 'burn') spawnBurnZone(world, boss, windupSec);
        highPressureBusy = true;
      }
    } else if (boss.state === 'windup') {
      boss.timer -= dt;
      if (boss.timer <= 0) {
        boss.hasActed = true;
        if (boss.kind === 'hammer') {
          const dmg = boss.slamDamage * bk.hammer.slamDamageMul;
          const killed = applyCircleDamage(
            world,
            boss.lockX,
            boss.lockZ,
            bcfg.slamRadius,
            dmg,
            'slam',
          );
          world.events.push({
            type: 'slam',
            x: boss.lockX,
            z: boss.lockZ,
            radius: bcfg.slamRadius,
            killed,
          });
          boss.state = 'recover';
          boss.timer = bcfg.recover;
        } else if (boss.kind === 'burn' || boss.kind === 'freeze') {
          if (boss.kind === 'burn' && boss.phaseCount === 0) spawnBurnZone(world, boss, 0);
          if (boss.kind === 'freeze') spawnFreezePatches(world, boss);
          boss.state = 'recover';
          boss.timer = boss.kind === 'burn' ? bk.burn.recover : bcfg.recover;
        } else {
          // charger 与 meteor 进入 active 技能执行期
          boss.state = 'active';
          boss.timer =
            boss.kind === 'charger' ? bk.charger.activeDuration : bk.meteor.activeDuration;
          boss.phaseCount = 0;
        }
      }
    } else if (boss.state === 'active') {
      if (boss.kind === 'charger') {
        boss.timer -= dt;
        const elapsedActive = Math.max(0, bk.charger.activeDuration - boss.timer);
        const zMin = boss.lockZ - 1;
        const spanZ = Math.max(1, bk.charger.span);
        const speed = Math.max(1, bk.charger.speed);
        const interval = Math.max(0.05, bk.charger.pulseInterval);
        const chargeOffset = (elapsed: number): number => {
          const period = (2 * spanZ) / speed;
          const phase = elapsed % period;
          const half = period / 2;
          const off = phase < half ? phase * speed : (period - phase) * speed;
          return Math.min(spanZ, Math.max(0, off));
        };
        boss.x = boss.lockX;
        const endZ = zMin + chargeOffset(elapsedActive);

        const expectedPulses = Math.min(128, Math.floor(elapsedActive / interval));
        while (boss.phaseCount < expectedPulses) {
          boss.phaseCount++;
          if (world.blueCount > 0) {
            const pulseTime = Math.min(elapsedActive, boss.phaseCount * interval);
            boss.z = zMin + chargeOffset(pulseTime);
            applyChargePulse(world, boss);
          }
        }
        boss.z = endZ;
        if (boss.timer <= 0) {
          boss.state = 'recover';
          boss.timer = bcfg.recover;
          boss.phaseCount = 0;
        }
      } else if (boss.kind === 'meteor') {
        boss.timer -= dt;
        const elapsedActive = Math.max(0, bk.meteor.activeDuration - boss.timer);
        const interval = Math.max(0.05, bk.meteor.interval);
        while (
          boss.phaseCount < Math.max(0, Math.floor(bk.meteor.waveCount)) &&
          elapsedActive + 1e-9 >= boss.phaseCount * interval
        ) {
          spawnMeteorWave(world, boss);
          boss.phaseCount++;
        }
        if (boss.timer <= 0) {
          boss.state = 'recover';
          boss.timer = bk.meteor.recover;
          boss.phaseCount = 0;
        }
      } else {
        boss.state = 'recover';
        boss.timer = bcfg.recover;
      }
    } else if (boss.state === 'recover') {
      const dx = world.anchorX - boss.x;
      const stepX = Math.min(Math.abs(dx), bcfg.chaseXSpeed * 1.25 * dt);
      if (Math.abs(dx) > 1e-4) boss.x += Math.sign(dx) * stepX;
      pushOutOfPillars(world, boss);
      boss.timer -= dt;
      if (boss.timer <= 0) boss.state = 'approach';
    }
  }
}
