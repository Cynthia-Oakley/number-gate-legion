import { pushCircleOutOfAabb, segmentAabbT, segmentCircleT } from '../geometry';
import { hash01 } from '../rng';
import type { BossState, PillarState } from '../types';
import type { World } from '../world';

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

type CandidateKind = 1 | 2 | 3;

interface Candidate {
  kind: CandidateKind;
  index: number;
  distSq: number;
  tx: number;
  tz: number;
}

function pillarAabb(p: PillarState): [number, number, number, number] {
  return [p.x - p.width / 2, p.x + p.width / 2, p.z - p.depth / 2, p.z + p.depth / 2];
}

function isTargetVisible(
  world: World,
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  targetIsPillarIdx: number,
  targetKind: CandidateKind,
  targetRadius: number,
): boolean {
  const tTarget =
    targetKind === 3
      ? segmentAabbT(sx, sz, tx, tz, ...pillarAabb(world.pillars[targetIsPillarIdx]))
      : segmentCircleT(sx, sz, tx, tz, tx, tz, targetRadius);
  const tSelf = tTarget ?? 0;
  for (let i = 0; i < world.pillars.length; i++) {
    const p = world.pillars[i];
    if (!p.alive) continue;
    if (targetKind === 3 && i === targetIsPillarIdx) continue;
    const tP = segmentAabbT(sx, sz, tx, tz, ...pillarAabb(p));
    if (tP !== null && tP < tSelf - 1e-4) return false;
  }
  return true;
}

function acquireTarget(world: World, i: number): Candidate | null {
  const sx = world.bx[i];
  const sz = world.bz[i];
  const rangeSq = world.config.archer.range * world.config.archer.range;
  const coneRad = (world.config.archer.coneHalfAngleDeg * Math.PI) / 180;

  let best: Candidate | null = null;
  const consider = (
    kind: CandidateKind,
    index: number,
    centerX: number,
    centerZ: number,
    aimX: number,
    aimZ: number,
    targetSpan: number,
    pillarIdx: number,
  ) => {
    const dx = centerX - sx;
    const dz = centerZ - sz;
    const distSq = dx * dx + dz * dz;
    if (distSq > rangeSq || dz <= 0) return;
    const dist = Math.sqrt(distSq);
    const slack = Math.asin(Math.min(1, targetSpan / Math.max(dist, targetSpan + 1e-4)));
    if (Math.atan2(Math.abs(dx), dz) > coneRad + slack) return;
    if (!isTargetVisible(world, sx, sz, aimX, aimZ, pillarIdx, kind, targetSpan)) return;
    const aimDx = aimX - sx;
    const aimDz = aimZ - sz;
    const aimDistSq = aimDx * aimDx + aimDz * aimDz;
    if (
      !best ||
      aimDistSq < best.distSq - 1e-6 ||
      (Math.abs(aimDistSq - best.distSq) <= 1e-6 && kind < best.kind)
    ) {
      best = { kind, index, distSq: aimDistSq, tx: aimX, tz: aimZ };
    }
  };

  for (let j = 0; j < world.redCount; j++) {
    if (world.rhp[j] <= 0) continue;
    if ((world.redReservations.get(world.ruid[j]) ?? 0) >= world.rhp[j] - 1e-6) continue;
    consider(
      1,
      j,
      world.rx[j],
      world.rz[j],
      world.rx[j],
      world.rz[j],
      world.config.red.hitRadius,
      -1,
    );
  }
  for (let b = 0; b < world.bosses.length; b++) {
    const boss = world.bosses[b];
    if (boss.hp <= 0) continue;
    consider(2, b, boss.x, boss.z, boss.x, boss.z, world.config.boss.bodyRadius, -1);
  }
  for (let p = 0; p < world.pillars.length; p++) {
    const pillar = world.pillars[p];
    if (!pillar.alive) continue;
    const halfW = pillar.width / 2;
    const aimX = Math.min(Math.max(sx, pillar.x - halfW + 0.25), pillar.x + halfW - 0.25);
    const aimZ = pillar.z - pillar.depth / 2;
    consider(3, p, pillar.x, pillar.z, aimX, aimZ, halfW * 0.9, p);
  }
  return best;
}

export function updateBlueShooting(dt: number, world: World): void {
  let shots = 0;
  const interval = world.config.archer.fireInterval;
  for (let i = 0; i < world.blueCount; i++) {
    world.bcool[i] -= dt;
    if (world.bcool[i] > 0) continue;
    const target = acquireTarget(world, i);
    if (!target || world.arrowCount >= world.config.arrow.maxActive) {
      world.bcool[i] = 0;
      continue;
    }
    const tx = target.tx;
    const tz = target.tz;

    const vx = tx - world.bx[i];
    const vz = tz - world.bz[i];
    const vLen = Math.hypot(vx, vz) || 1;
    const k = world.arrowCount++;
    world.ax[k] = world.bx[i];
    world.az[k] = world.bz[i];
    world.vx[k] = (vx / vLen) * world.config.arrow.speed;
    world.vz[k] = (vz / vLen) * world.config.arrow.speed;
    world.age[k] = 0;
    world.bcool[i] = interval;
    shots++;
    if (target.kind === 1) {
      const uid = world.ruid[target.index];
      world.aresUid[k] = uid;
      world.redReservations.set(
        uid,
        (world.redReservations.get(uid) ?? 0) + world.config.archer.damage,
      );
    } else {
      world.aresUid[k] = -1;
    }
  }
  if (shots > 0) world.events.push({ type: 'shoot', count: shots });
}

export function cleanupDeadBosses(world: World): void {
  for (let b = world.bosses.length - 1; b >= 0; b--) {
    const boss: BossState = world.bosses[b];
    if (boss.hp <= 0) {
      world.events.push({ type: 'bossDie', x: boss.x, z: boss.z });
      world.removeBossAt(b);
    }
  }
}

export function updateArrows(dt: number, world: World): void {
  deadArrowScratch.fill(0, 0, world.arrowCount);
  deadRedScratch.fill(0, 0, world.redCount);
  const dmg = world.config.archer.damage;
  const maxLife = world.config.archer.range / world.config.arrow.speed;

  for (let a = 0; a < world.arrowCount; a++) {
    const x0 = world.ax[a];
    const z0 = world.az[a];
    const x1 = x0 + world.vx[a] * dt;
    const z1 = z0 + world.vz[a] * dt;

    let bestT = Infinity;
    let hitKind: CandidateKind | 0 = 0;
    let hitIndex = -1;

    for (let r = 0; r < world.redCount; r++) {
      if (deadRedScratch[r] || world.rhp[r] <= 0) continue;
      const t = segmentCircleT(
        x0,
        z0,
        x1,
        z1,
        world.rx[r],
        world.rz[r],
        world.config.red.hitRadius + 0.06,
      );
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

    if (hitKind === 1) {
      const r = hitIndex;
      const actual = Math.min(world.rhp[r], dmg);
      world.rhp[r] -= dmg;
      world.recordDamage(actual);
      if (world.rhp[r] <= 0 && !deadRedScratch[r]) {
        deadRedScratch[r] = 1;
        world.stats.redKilled++;
        world.events.push({ type: 'mobDie', x: world.rx[r], z: world.rz[r], faction: 'red' });
      }
      deadArrowScratch[a] = 1;
    } else if (hitKind === 2) {
      const boss = world.bosses[hitIndex];
      const actual = Math.min(boss.hp, dmg);
      boss.hp -= dmg;
      world.recordDamage(actual);
      world.stats.bossDamage += actual;
      deadArrowScratch[a] = 1;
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
      deadArrowScratch[a] = 1;
    } else if (world.age[a] >= maxLife) {
      deadArrowScratch[a] = 1;
    }
  }

  cleanupDeadBosses(world);
  world.compactReds(deadRedScratch);
  world.compactArrows(deadArrowScratch);
}

export function updateRedMovement(dt: number, world: World): void {
  for (let i = 0; i < world.redCount; i++) {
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
    if (distToAnchor <= world.config.red.meleeRange * 0.7 && !world.rguard[i]) continue;
    const uid = world.ruid[i];
    let tx = world.anchorX + (hash01(uid * 3 + 1) - 0.5) * 5.0;
    let tz = world.anchorZ + (hash01(uid * 3 + 2) - 0.5) * 4.0;
    if (world.rguard[i]) {
      const leash = world.config.red.guardLeash;
      tz = Math.min(Math.max(tz, world.rhomeZ[i] - leash), world.rhomeZ[i] + 3);
      tx = Math.min(Math.max(tx, world.rhomeX[i] - 6), world.rhomeX[i] + 6);
      const dtHome = Math.hypot(tx - world.rx[i], tz - world.rz[i]);
      if (dtHome < 0.2 && distToAnchor > 6) continue;
    } else if (distToAnchor <= world.config.red.meleeRange * 0.7) {
      continue;
    }
    const vx = tx - world.rx[i];
    const vz = tz - world.rz[i];
    const d = Math.hypot(vx, vz);
    if (d < 1e-4) continue;
    const step = Math.min(d, world.config.red.speed * dt);
    let nx = world.rx[i] + (vx / d) * step;
    let nz = world.rz[i] + (vz / d) * step;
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
): number {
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
        if (deadBlue[j]) continue;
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
  return bestJ;
}

export function updateMelee(dt: number, world: World): void {
  buildBlueGrid(world);
  deadBlueScratch.fill(0, 0, world.blueCount);
  deadRedScratch.fill(0, 0, world.redCount);
  const range = world.config.red.meleeRange;
  let lostBlue = 0;

  for (let i = 0; i < world.redCount; i++) {
    const near = findNearestBlueInRange(world, world.rx[i], world.rz[i], range, deadBlueScratch);
    if (near < 0) continue;
    world.rcool[i] -= dt;
    if (world.rcool[i] > 0) continue;

    const targetBlue = findNearestBlueInRange(
      world,
      world.rx[i],
      world.rz[i],
      range,
      deadBlueScratch,
    );
    if (targetBlue < 0) continue;
    deadRedScratch[i] = 1;
    deadBlueScratch[targetBlue] = 1;
    lostBlue++;
    world.events.push({ type: 'mobDie', x: world.rx[i], z: world.rz[i], faction: 'red' });
    world.events.push({
      type: 'mobDie',
      x: world.bx[targetBlue],
      z: world.bz[targetBlue],
      faction: 'blue',
    });
  }

  if (lostBlue > 0) {
    world.stats.meleeLost += lostBlue;
    world.compactBlues(deadBlueScratch);
  }
  world.compactReds(deadRedScratch);
}

export function updateCombat(dt: number, world: World): void {
  updateRedMovement(dt, world);
  updateBlueShooting(dt, world);
  updateArrows(dt, world);
  cleanupDeadBosses(world);
  if (world.blueCount > 0) updateMelee(dt, world);
}
