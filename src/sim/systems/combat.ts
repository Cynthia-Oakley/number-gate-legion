import type { BalanceConfig } from '../../config/balance';
import { pushCircleOutOfAabb, segmentAabbT, segmentCircleT } from '../geometry';
import { hash01 } from '../rng';
import type { BossState, PillarState } from '../types';
import {
  PROJECTILE_CODE,
  PROJECTILE_FROM_CODE,
  type ProjectileKind,
  RED_KIND,
  type RedKindCode,
} from '../types';
import type { World } from '../world';
import { damageBlue } from './blueDamage';
import { spawnEnemyShot } from './enemyShots';
import { isPointInHazard } from './hazards';
import { redKindKey, tierFactor } from './squad';
import { effectiveAttackSpeed, iceShootFactor } from './talents';

const GRID_CELL = 2.0;
const GRID_MIN_X = -12;
const GRID_MIN_Z = -10;
const GRID_COLS = 16;
const GRID_ROWS = 100;
const BUCKET_CAP = 64;
const gridBuckets = new Int32Array(GRID_COLS * GRID_ROWS * BUCKET_CAP);
const gridCounts = new Uint16Array(GRID_COLS * GRID_ROWS);
const deadBlueScratch = new Uint8Array(2000);
const deadRedScratch = new Uint8Array(4000);
const deadArrowScratch = new Uint8Array(5000);
const shotMaskScratch = new Uint8Array(2048);
const chainPickedScratch = new Uint8Array(4096);

type CandidateKind = 1 | 2 | 3;

function pillarAabb(p: PillarState): [number, number, number, number] {
  return [p.x - p.width / 2, p.x + p.width / 2, p.z - p.depth / 2, p.z + p.depth / 2];
}

export function weaponStreamCount(level: number, cfg: BalanceConfig): number {
  const safeLevel = Number.isFinite(level) ? Math.max(0, level) : 0;
  const per = Math.max(1, Math.floor(cfg.weapon.streamsEveryLevels));
  return Math.min(cfg.weapon.maxStreams, 1 + Math.floor(safeLevel / per));
}

export function updateBlueShooting(dt: number, world: World): void {
  let shots = 0;
  const cfg = world.config;
  const interval = cfg.archer.fireInterval;
  const streams = weaponStreamCount(world.weaponLevel, cfg);
  const weaponMul = cfg.weapon.damageMul ** world.weaponLevel;
  const kindMul = cfg.weaponKinds[world.weaponKind].damageMul;
  const kindCode = PROJECTILE_CODE[world.weaponKind];
  const pierceExtra =
    (world.weaponKind === 'pierce' ? Math.max(0, cfg.weaponKinds.pierce.pierceMaxTargets - 1) : 0) +
    world.mods.extraPierce;
  const spacing = cfg.weapon.streamSpacing;
  const atkMul = effectiveAttackSpeed(world);
  const iceMul = iceShootFactor(world);
  const dmgMul = world.mods.damageMul;
  const maxArrows = Math.min(cfg.arrow.maxActive, world.ax.length);

  shotMaskScratch.fill(0, 0, world.blueCount);
  for (let i = 0; i < world.blueCount; i++) {
    const inIce = isPointInHazard(world, world.bx[i], world.bz[i], 'freeze');
    world.bcool[i] -= dt * atkMul * (inIce ? iceMul : 1);
    if (world.bcool[i] > 0) continue;
    world.bcool[i] = interval;
    const tierFactor = cfg.tier.mergeK ** (Math.max(1, world.btier[i] || 1) - 1);
    const dmg = cfg.archer.damage * tierFactor * weaponMul * kindMul * dmgMul;
    for (let s = 0; s < streams; s++) {
      if (world.arrowCount >= maxArrows) break;
      const k = world.arrowCount++;
      world.ax[k] = world.bx[i] + (s - (streams - 1) / 2) * spacing;
      world.az[k] = world.bz[i];
      world.vx[k] = 0;
      world.vz[k] = cfg.arrow.speed;
      world.age[k] = 0;
      world.admg[k] = dmg;
      world.akind[k] = kindCode;
      world.atier[k] = world.btier[i] || 1;
      world.apierce[k] = pierceExtra;
      shots++;
    }
    shotMaskScratch[i] = 1;
  }

  // 额外箭（精锐齐射与扇面散射）在所有主直箭之后发射，池满时绝不挤占主火力
  const tb = world.talentBalance;
  const eliteExtra = world.mods.eliteSalvoStacks;
  const fanStacks = world.mods.fanStacks;
  if ((eliteExtra > 0 || fanStacks > 0) && world.arrowCount < maxArrows) {
    for (let i = 0; i < world.blueCount; i++) {
      if (!shotMaskScratch[i]) continue;
      const tier = Math.max(1, world.btier[i] || 1);
      const tierFactor = cfg.tier.mergeK ** (tier - 1);
      const baseDmg = cfg.archer.damage * tierFactor * weaponMul * kindMul * dmgMul;
      if (eliteExtra > 0 && tier >= tb.eliteSalvo.minTier) {
        for (let e = 0; e < eliteExtra && world.arrowCount < maxArrows; e++) {
          const k = world.arrowCount++;
          const offset = (e - (eliteExtra - 1) / 2) * spacing;
          world.ax[k] = world.bx[i] + offset;
          world.az[k] = world.bz[i];
          world.vx[k] = 0;
          world.vz[k] = cfg.arrow.speed;
          world.age[k] = 0;
          world.admg[k] = baseDmg * tb.eliteSalvo.extraDamageRatio;
          world.akind[k] = kindCode;
          world.atier[k] = tier;
          world.apierce[k] = pierceExtra;
          shots++;
        }
      }
      if (fanStacks > 0) {
        for (let j = 1; j <= fanStacks; j++) {
          const ang = j * tb.fan.angleStepRad;
          for (const dir of [-1, 1]) {
            if (world.arrowCount >= maxArrows) break;
            const rad = dir * ang;
            const k = world.arrowCount++;
            world.ax[k] = world.bx[i];
            world.az[k] = world.bz[i];
            world.vx[k] = Math.sin(rad) * cfg.arrow.speed;
            world.vz[k] = Math.cos(rad) * cfg.arrow.speed;
            world.age[k] = 0;
            world.admg[k] = baseDmg * tb.fan.sideDamageRatio;
            world.akind[k] = kindCode;
            world.atier[k] = tier;
            world.apierce[k] = world.mods.extraPierce;
            shots++;
          }
        }
      }
    }
  }
  if (shots > 0) world.events.push({ type: 'shoot', count: shots });
}

export function cleanupDeadBosses(world: World): void {
  for (let b = world.bosses.length - 1; b >= 0; b--) {
    const boss: BossState = world.bosses[b];
    if (boss.hp <= 0) {
      world.events.push({ type: 'bossDie', x: boss.x, z: boss.z });
      world.bossesKilled++;
      world.removeBossAt(b);
    }
  }
}

export function updateArrows(dt: number, world: World): void {
  deadArrowScratch.fill(0, 0, world.arrowCount);
  deadRedScratch.fill(0, 0, world.redCount);
  const maxLife = world.config.archer.range / world.config.arrow.speed;
  const rHit = world.config.red.hitRadius;
  const fireCfg = world.config.weaponKinds.fire;
  const iceCfg = world.config.weaponKinds.ice;
  let arrowHitCount = 0;

  const tb = world.talentBalance;
  const emitArrowHit = (x: number, z: number, kind: ProjectileKind, crit = false, value = 0) => {
    if (arrowHitCount >= 12) return;
    arrowHitCount++;
    if (crit) world.events.push({ type: 'arrowHit', x, z, kind, crit: true, value });
    else world.events.push({ type: 'arrowHit', x, z, kind });
  };

  for (let a = 0; a < world.arrowCount; a++) {
    const x0 = world.ax[a];
    const z0 = world.az[a];
    const x1 = x0 + world.vx[a] * dt;
    const z1 = z0 + world.vz[a] * dt;
    const segMinX = Math.min(x0, x1) - rHit - 0.01;
    const segMaxX = Math.max(x0, x1) + rHit + 0.01;
    const segMinZ = Math.min(z0, z1) - rHit - 0.01;
    const segMaxZ = Math.max(z0, z1) + rHit + 0.01;

    let bestT = Infinity;
    let hitKind: CandidateKind | 0 = 0;
    let hitIndex = -1;

    for (let r = 0; r < world.redCount; r++) {
      if (deadRedScratch[r] || world.rhp[r] <= 0) continue;
      if (world.rx[r] < segMinX || world.rx[r] > segMaxX) continue;
      if (world.rz[r] < segMinZ || world.rz[r] > segMaxZ) continue;
      const t = segmentCircleT(x0, z0, x1, z1, world.rx[r], world.rz[r], rHit);
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 1;
        hitIndex = r;
      }
    }
    for (let b = 0; b < world.bosses.length; b++) {
      const boss = world.bosses[b];
      if (boss.hp <= 0) continue;
      const t = segmentCircleT(x0, z0, x1, z1, boss.x, boss.z, world.config.boss.bodyRadius);
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 2;
        hitIndex = b;
      }
    }
    for (let p = 0; p < world.pillars.length; p++) {
      const pillar = world.pillars[p];
      if (!pillar.alive) continue;
      const t = segmentAabbT(x0, z0, x1, z1, ...pillarAabb(pillar));
      if (t !== null && t < bestT) {
        bestT = t;
        hitKind = 3;
        hitIndex = p;
      }
    }

    world.ax[a] = hitKind !== 0 ? x0 + (x1 - x0) * bestT : x1;
    world.az[a] = hitKind !== 0 ? z0 + (z1 - z0) * bestT : z1;
    world.age[a] += dt;
    const dmg = world.admg[a];

    if (hitKind === 1) {
      const r = hitIndex;
      const crit = world.rng() < world.mods.critChance;
      const critMul = crit ? world.mods.critMul : 1;
      const execMul =
        world.mods.executeStacks > 0 &&
        world.rhp[r] <= world.rmaxhp[r] * tb.execute.hpThresholdRatio
          ? 1 + tb.execute.damageMulPerStack * world.mods.executeStacks
          : 1;
      const baseHitDmg = dmg * critMul * execMul;
      const effDmg =
        world.rkind[r] === RED_KIND.shield
          ? baseHitDmg * world.config.redKinds.shield.arrowTakenMul
          : baseHitDmg;
      const actual = Math.min(world.rhp[r], effDmg);
      world.rhp[r] -= effDmg;
      world.recordDamage(actual);
      const rx = world.rx[r];
      const rz = world.rz[r];
      if (world.rhp[r] <= 0 && !deadRedScratch[r]) {
        deadRedScratch[r] = 1;
        world.stats.redKilled++;
        world.events.push({ type: 'mobDie', x: rx, z: rz, faction: 'red' });
      }
      const kindCode = world.akind[a];
      if (kindCode === PROJECTILE_CODE.fire) {
        const splashDmg = dmg * fireCfg.splashRatio;
        const rSq = fireCfg.splashRadius * fireCfg.splashRadius;
        for (let r2 = 0; r2 < world.redCount; r2++) {
          if (r2 === r || deadRedScratch[r2] || world.rhp[r2] <= 0) continue;
          const sx = world.rx[r2] - rx;
          const sz = world.rz[r2] - rz;
          if (sx * sx + sz * sz <= rSq) {
            const sAct = Math.min(world.rhp[r2], splashDmg);
            world.rhp[r2] -= splashDmg;
            world.recordDamage(sAct);
            if (world.rhp[r2] <= 0 && !deadRedScratch[r2]) {
              deadRedScratch[r2] = 1;
              world.stats.redKilled++;
              world.events.push({
                type: 'mobDie',
                x: world.rx[r2],
                z: world.rz[r2],
                faction: 'red',
              });
            }
          }
        }
      } else if (kindCode === PROJECTILE_CODE.ice) {
        world.rslow[r] = iceCfg.slowDuration;
      }
      emitArrowHit(
        world.ax[a],
        world.az[a],
        PROJECTILE_FROM_CODE[kindCode] ?? 'arrow',
        crit,
        actual,
      );

      if (world.mods.chainStacks > 0 && world.rng() < tb.chain.procChance) {
        chainPickedScratch.fill(0, 0, world.redCount);
        const maxTargets = Math.min(32, tb.chain.baseTargets + world.mods.chainStacks);
        const radSq = tb.chain.radius * tb.chain.radius;
        let lx = rx;
        let lz = rz;
        const chainDmg = dmg * tb.chain.damageRatio;
        for (let pick = 0; pick < maxTargets; pick++) {
          let bestJ = -1;
          let bestD2 = radSq + 1e-9;
          for (let j = 0; j < world.redCount; j++) {
            if (j === r || deadRedScratch[j] || chainPickedScratch[j] || world.rhp[j] <= 0)
              continue;
            const dx = world.rx[j] - rx;
            const dz = world.rz[j] - rz;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestJ = j;
            }
          }
          if (bestJ < 0) break;
          chainPickedScratch[bestJ] = 1;
          const tx = world.rx[bestJ];
          const tz = world.rz[bestJ];
          const prevHp = world.rhp[bestJ];
          world.rhp[bestJ] -= chainDmg;
          world.recordDamage(Math.min(prevHp, chainDmg));
          if (world.rhp[bestJ] <= 0) {
            deadRedScratch[bestJ] = 1;
            world.stats.redKilled++;
            world.events.push({ type: 'mobDie', x: tx, z: tz, faction: 'red' });
          }
          world.events.push({ type: 'chainLightning', x1: lx, z1: lz, x2: tx, z2: tz });
          lx = tx;
          lz = tz;
        }
      }

      if (world.mods.blastStacks > 0 && world.rng() < tb.blast.procChance) {
        const bRad = tb.blast.baseRadius + tb.blast.radiusPerStack * world.mods.blastStacks;
        const bRatio = tb.blast.baseRatio + tb.blast.ratioPerStack * world.mods.blastStacks;
        const bDmg = dmg * bRatio;
        const brSq = bRad * bRad;
        for (let j = 0; j < world.redCount; j++) {
          if (j === r || deadRedScratch[j] || world.rhp[j] <= 0) continue;
          const dx = world.rx[j] - rx;
          const dz = world.rz[j] - rz;
          if (dx * dx + dz * dz > brSq) continue;
          const prevHp = world.rhp[j];
          world.rhp[j] -= bDmg;
          world.recordDamage(Math.min(prevHp, bDmg));
          if (world.rhp[j] <= 0) {
            deadRedScratch[j] = 1;
            world.stats.redKilled++;
            world.events.push({ type: 'mobDie', x: world.rx[j], z: world.rz[j], faction: 'red' });
          }
        }
        world.events.push({ type: 'blastBurst', x: rx, z: rz, radius: bRad });
      }
    } else if (hitKind === 2) {
      const boss = world.bosses[hitIndex];
      const crit = world.rng() < world.mods.critChance;
      const critMul = crit ? world.mods.critMul : 1;
      const execMul =
        world.mods.executeStacks > 0 && boss.hp <= boss.maxHp * tb.execute.hpThresholdRatio
          ? 1 + tb.execute.damageMulPerStack * world.mods.executeStacks
          : 1;
      let effDmg = dmg * critMul * execMul;
      if (boss.state === 'recover' && boss.hasActed) effDmg *= world.config.boss.recoverDamageMul;
      const actual = Math.min(boss.hp, effDmg);
      boss.hp -= effDmg;
      world.recordDamage(actual);
      world.stats.bossDamage += actual;
      emitArrowHit(
        world.ax[a],
        world.az[a],
        PROJECTILE_FROM_CODE[world.akind[a]] ?? 'arrow',
        crit,
        actual,
      );
    } else if (hitKind === 3) {
      const pillar = world.pillars[hitIndex];
      const actual = Math.min(pillar.hp, dmg);
      pillar.hp -= dmg;
      world.recordDamage(actual);
      world.stats.pillarDamage += actual;
      world.events.push({ type: 'pillarHit', pillarId: pillar.id });
      if (pillar.hp <= 0 && pillar.alive) {
        pillar.alive = false;
        world.events.push({ type: 'pillarBreak', pillarId: pillar.id, x: pillar.x, z: pillar.z });
      }
      emitArrowHit(world.ax[a], world.az[a], PROJECTILE_FROM_CODE[world.akind[a]] ?? 'arrow');
    } else if (world.age[a] >= maxLife) {
      deadArrowScratch[a] = 1;
      continue;
    }

    if (hitKind !== 0) {
      // 穿透弹：剩余额外穿透次数 >0 时越过目标背面继续直飞，本 tick 不再求交
      if (world.apierce[a] > 0) {
        world.apierce[a]--;
        const len = Math.hypot(world.vx[a], world.vz[a]) || 1;
        const dirX = world.vx[a] / len;
        const dirZ = world.vz[a] / len;
        let passDist = rHit * 2 + 0.12;
        if (hitKind === 3) {
          passDist = world.pillars[hitIndex].depth + 0.3;
        } else if (hitKind === 2) {
          passDist = world.config.boss.bodyRadius * 2 + 0.12;
        }
        world.ax[a] += dirX * passDist;
        world.az[a] += dirZ * passDist;
        if (world.age[a] >= maxLife) deadArrowScratch[a] = 1;
      } else {
        deadArrowScratch[a] = 1;
      }
    }
  }

  cleanupDeadBosses(world);
  world.compactReds(deadRedScratch);
  world.compactArrows(deadArrowScratch);
}

export function updateRedMovement(dt: number, world: World): void {
  buildBlueGrid(world);
  const cfg = world.config;
  const meleeRange = cfg.red.meleeRange;
  for (let i = 0; i < world.redCount; i++) {
    world.rslow[i] = Math.max(0, world.rslow[i] - dt);
    const slowFactor = world.rslow[i] > 0 ? cfg.weaponKinds.ice.slowMul : 1;
    const slowMelee = world.rslow[i] > 0 ? cfg.weaponKinds.ice.slowMeleeMul : 1;
    const rkind = (world.rkind[i] || RED_KIND.melee) as RedKindCode;
    const kcfg = cfg.redKinds[redKindKey(rkind)];

    const dx = world.anchorX - world.rx[i];
    const dz = world.anchorZ - world.rz[i];
    const distToAnchor = Math.hypot(dx, dz);
    if (!world.rengaged[i]) {
      const homeDist = Math.hypot(world.anchorX - world.rhomeX[i], world.anchorZ - world.rhomeZ[i]);
      if (homeDist <= world.ractivation[i] || distToAnchor <= 2.0) {
        world.rengaged[i] = 1;
      } else {
        continue;
      }
    }

    if (rkind === RED_KIND.thrower) {
      const speed = cfg.red.speed * kcfg.speedMul * slowFactor;
      let mx = 0;
      let mz = 0;
      if (distToAnchor > cfg.red.throwerStopRange && distToAnchor > 1e-4) {
        mx = (dx / distToAnchor) * speed * dt;
        mz = (dz / distToAnchor) * speed * dt;
      } else if (distToAnchor < cfg.red.throwerRetreatDist && distToAnchor > 1e-4) {
        const rSpeed = speed * cfg.red.throwerRetreatSpeedMul;
        mx = (-dx / distToAnchor) * rSpeed * dt;
        mz = (-dz / distToAnchor) * rSpeed * dt;
      }
      let nx = world.rx[i] + mx;
      let nz = world.rz[i] + mz;
      if (world.rguard[i]) {
        nz = Math.min(nz, world.rhomeZ[i] + cfg.red.throwLeash);
        nz = Math.max(nz, world.rhomeZ[i] - cfg.red.guardLeash);
      }
      nx = Math.min(Math.max(nx, world.level.bounds.minX + 0.3), world.level.bounds.maxX - 0.3);
      for (let p = 0; p < world.pillars.length; p++) {
        const pillar = world.pillars[p];
        if (!pillar.alive) continue;
        const out = pushCircleOutOfAabb(
          nx,
          nz,
          0.25,
          pillar.x - pillar.width / 2,
          pillar.x + pillar.width / 2,
          pillar.z - pillar.depth / 2,
          pillar.z + pillar.depth / 2,
        );
        nx = out.x;
        nz = out.z;
      }
      world.rx[i] = nx;
      world.rz[i] = nz;

      world.rcool[i] -= dt * slowMelee;
      if (world.rcool[i] <= 0 && distToAnchor <= cfg.red.throwRange && world.blueCount > 0) {
        const targetBlue = Math.min(
          world.blueCount - 1,
          (world.ruid[i] * 7) % Math.max(1, world.blueCount),
        );
        const tx = world.bx[targetBlue] - world.rx[i];
        const tz = world.bz[targetBlue] - world.rz[i];
        const len = Math.hypot(tx, tz) || 1;
        const sSpeed = cfg.red.enemyShotSpeed;
        spawnEnemyShot(
          world,
          world.rx[i],
          world.rz[i],
          (tx / len) * sSpeed,
          (tz / len) * sSpeed,
          cfg.red.enemyShotDamageBase * tierFactor(world.rtier[i], cfg.tier.mergeK),
        );
        world.rcool[i] = cfg.red.throwInterval;
      }
      continue;
    }

    let tx = world.anchorX + (hash01(world.ruid[i] * 3 + 1) - 0.5) * 4.0;
    let tz = world.anchorZ + (hash01(world.ruid[i] * 3 + 2) - 0.5) * 3.0;
    if (world.rguard[i]) {
      const leash = cfg.red.guardLeash;
      tz = Math.min(Math.max(tz, world.rhomeZ[i] - leash), world.rhomeZ[i] + 3);
      tx = Math.min(Math.max(tx, world.rhomeX[i] - 6), world.rhomeX[i] + 6);
    }
    const vx = tx - world.rx[i];
    const vz = tz - world.rz[i];
    const d = Math.hypot(vx, vz);
    if (d < 1e-4) continue;
    const step = Math.min(d, cfg.red.speed * kcfg.speedMul * slowFactor * dt);
    let nx = world.rx[i] + (vx / d) * step;
    let nz = world.rz[i] + (vz / d) * step;
    if (findNearestBlueInRange(world, nx, nz, meleeRange * 0.9, deadBlueScratch).idx >= 0) {
      continue;
    }
    for (let p = 0; p < world.pillars.length; p++) {
      const pillar = world.pillars[p];
      if (!pillar.alive) continue;
      const out = pushCircleOutOfAabb(
        nx,
        nz,
        0.25,
        pillar.x - pillar.width / 2,
        pillar.x + pillar.width / 2,
        pillar.z - pillar.depth / 2,
        pillar.z + pillar.depth / 2,
      );
      nx = out.x;
      nz = out.z;
    }
    world.rx[i] = nx;
    world.rz[i] = nz;
  }
}

function gridIndex(x: number, z: number): number {
  const gx = Math.min(GRID_COLS - 1, Math.max(0, Math.floor((x - GRID_MIN_X) / GRID_CELL)));
  const gz = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor((z - GRID_MIN_Z) / GRID_CELL)));
  return gz * GRID_COLS + gx;
}

function buildBlueGrid(world: World): void {
  gridCounts.fill(0);
  for (let i = 0; i < world.blueCount; i++) {
    const cell = gridIndex(world.bx[i], world.bz[i]);
    const c = gridCounts[cell];
    if (c < BUCKET_CAP) {
      gridBuckets[cell * BUCKET_CAP + c] = i;
      gridCounts[cell] = c + 1;
    }
  }
}

function findNearestBlueInRange(
  world: World,
  x: number,
  z: number,
  range: number,
  deadBlue: Uint8Array,
): { idx: number; distSq: number } {
  const rSq = range * range;
  let bestJ = -1;
  let bestD = rSq;
  const gx = Math.min(GRID_COLS - 1, Math.max(0, Math.floor((x - GRID_MIN_X) / GRID_CELL)));
  const gz = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor((z - GRID_MIN_Z) / GRID_CELL)));
  for (let dz = -1; dz <= 1; dz++) {
    const cz = gz + dz;
    if (cz < 0 || cz >= GRID_ROWS) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const cx = gx + dx;
      if (cx < 0 || cx >= GRID_COLS) continue;
      const cell = cz * GRID_COLS + cx;
      const n = gridCounts[cell];
      const base = cell * BUCKET_CAP;
      for (let k = 0; k < n; k++) {
        const j = gridBuckets[base + k];
        if (deadBlue[j] || world.bhp[j] <= 0) continue;
        const vx = world.bx[j] - x;
        const vz = world.bz[j] - z;
        const dSq = vx * vx + vz * vz;
        if (dSq <= bestD + 1e-6 && (bestJ < 0 || dSq < bestD)) {
          bestD = dSq;
          bestJ = j;
        }
      }
    }
  }
  return { idx: bestJ, distSq: bestD };
}

export function updateMelee(dt: number, world: World): void {
  buildBlueGrid(world);
  deadBlueScratch.fill(0, 0, world.blueCount);
  deadRedScratch.fill(0, 0, world.redCount);
  const range = world.config.red.meleeRange;
  const K = world.config.tier.mergeK;

  // 蓝兵近战反击（单体）
  for (let j = 0; j < world.blueCount; j++) {
    if (world.bhp[j] <= 0 || deadBlueScratch[j]) continue;
    world.bmelee[j] -= dt;
    if (world.bmelee[j] > 0) continue;
    let bestR = -1;
    let bestD = range * range;
    for (let r = 0; r < world.redCount; r++) {
      if (deadRedScratch[r] || world.rhp[r] <= 0) continue;
      const dx = world.rx[r] - world.bx[j];
      const dz = world.rz[r] - world.bz[j];
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestD) {
        bestD = dSq;
        bestR = r;
      }
    }
    if (bestR < 0) {
      if (world.bmelee[j] < 0) world.bmelee[j] = 0;
      continue;
    }
    const blueDmg =
      K ** (Math.max(1, world.btier[j] || 1) - 1) * world.config.red.blueMeleeBaseDamage;
    const beforeRedHp = world.rhp[bestR];
    world.rhp[bestR] -= blueDmg;
    world.recordDamage(Math.min(beforeRedHp, blueDmg));
    world.bmelee[j] = world.config.red.blueDamageInterval;
    if (world.rhp[bestR] <= 0 && !deadRedScratch[bestR]) {
      deadRedScratch[bestR] = 1;
      world.stats.redKilled++;
      world.events.push({ type: 'mobDie', x: world.rx[bestR], z: world.rz[bestR], faction: 'red' });
    }
  }

  // 红兵近战攻击（每次冷却 1 个最近目标）
  let lostBlue = 0;
  let lostPower = 0;
  for (let i = 0; i < world.redCount; i++) {
    if (deadRedScratch[i] || world.rhp[i] <= 0) continue;
    if (world.rkind[i] === RED_KIND.thrower) continue;
    const near = findNearestBlueInRange(world, world.rx[i], world.rz[i], range, deadBlueScratch);
    if (near.idx < 0) continue;
    const slowMelee = world.rslow[i] > 0 ? world.config.weaponKinds.ice.slowMeleeMul : 1;
    world.rcool[i] -= dt * slowMelee;
    if (world.rcool[i] > 0) continue;
    const targetBlue = near.idx;
    const rk = (world.rkind[i] || RED_KIND.melee) as RedKindCode;
    const redDmg =
      world.config.red.damageBase *
      world.config.redKinds[redKindKey(rk)].damageMul *
      K ** (Math.max(1, world.rtier[i] || 1) - 1);
    damageBlue(world, targetBlue, redDmg);
    world.rcool[i] = world.config.red.attackInterval;
    if (world.bhp[targetBlue] <= 0 && !deadBlueScratch[targetBlue]) {
      deadBlueScratch[targetBlue] = 1;
      lostBlue++;
      lostPower += K ** (Math.max(1, world.btier[targetBlue] || 1) - 1);
      world.events.push({
        type: 'mobDie',
        x: world.bx[targetBlue],
        z: world.bz[targetBlue],
        faction: 'blue',
      });
    }
  }

  if (lostBlue > 0) {
    world.stats.meleeLost += lostBlue;
    world.stats.powerLostMelee += lostPower;
  }
  world.compactBlues(deadBlueScratch);
  world.compactReds(deadRedScratch);
}

export function updateCombat(dt: number, world: World): void {
  updateRedMovement(dt, world);
  updateBlueShooting(dt, world);
  updateArrows(dt, world);
  cleanupDeadBosses(world);
  if (world.blueCount > 0) updateMelee(dt, world);
}
