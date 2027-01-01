import { pushCircleOutOfAabb } from '../geometry';
import { hash01 } from '../rng';
import type { InputCommand, PillarState } from '../types';
import type { World } from '../world';

const slotOX = new Float32Array(2000);
const slotOZ = new Float32Array(2000);

function computeFormationOffsets(world: World): void {
  const count = world.blueCount;
  const { spacingX, spacingZ, maxWidth, jitter } = world.config.squad;
  const maxColsByWidth = Math.max(1, Math.floor(maxWidth / spacingX));
  const cols = Math.max(1, Math.min(Math.ceil(Math.sqrt(count)), maxColsByWidth));
  const rows = Math.max(1, Math.ceil(count / cols));
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const ox = (c - (cols - 1) / 2) * spacingX + (hash01(i * 2 + 1) - 0.5) * 2 * jitter;
    const oz = ((rows - 1) / 2 - r) * spacingZ + (hash01(i * 2 + 2) - 0.5) * 2 * jitter;
    slotOX[i] = ox;
    slotOZ[i] = oz;
  }
}

function pushOutOfAlivePillars(
  x: number,
  z: number,
  radius: number,
  pillars: readonly PillarState[],
): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    if (!p.alive) continue;
    const out = pushCircleOutOfAabb(
      px,
      pz,
      radius,
      p.x - p.width / 2,
      p.x + p.width / 2,
      p.z - p.depth / 2,
      p.z + p.depth / 2,
    );
    px = out.x;
    pz = out.z;
  }
  return { x: px, z: pz };
}

export function updateMovement(dt: number, input: InputCommand, world: World): void {
  const maxStep = world.config.controls.moveSpeed * dt;
  let dx = Number.isFinite(input.dx) ? input.dx : 0;
  let dz = Number.isFinite(input.dz) ? input.dz : 0;
  const len = Math.hypot(dx, dz);
  if (len > maxStep && len > 0) {
    dx = (dx / len) * maxStep;
    dz = (dz / len) * maxStep;
  }
  if (world.config.controls.autoAdvance) dz += world.config.controls.autoAdvanceSpeed * dt;

  const b = world.level.bounds;
  let bossMaxZ = b.maxAnchorZ;
  if (world.bosses.length > 0) {
    let farthest = -Infinity;
    for (const boss of world.bosses) if (boss.z > farthest) farthest = boss.z;
    bossMaxZ = Math.min(b.maxAnchorZ, farthest + 14);
  }
  let ax = Math.min(Math.max(world.anchorX + dx, b.minX), b.maxX);
  let az = Math.min(Math.max(world.anchorZ + dz, b.minZ), bossMaxZ);
  const pushedAnchor = pushOutOfAlivePillars(
    ax,
    az,
    world.config.collision.anchorRadius,
    world.pillars,
  );
  ax = Math.min(Math.max(pushedAnchor.x, b.minX), b.maxX);
  az = Math.min(Math.max(pushedAnchor.z, b.minZ), bossMaxZ);
  world.anchorX = ax;
  world.anchorZ = az;

  computeFormationOffsets(world);
  const maxFollow = world.config.squad.followSpeed * dt;
  const sr = world.config.collision.soldierRadius;
  for (let i = 0; i < world.blueCount; i++) {
    const tx = ax + slotOX[i];
    const tz = az + slotOZ[i];
    const target = pushOutOfAlivePillars(tx, tz, sr, world.pillars);
    const cx = world.bx[i];
    const cz = world.bz[i];
    const vx = target.x - cx;
    const vz = target.z - cz;
    const dist = Math.hypot(vx, vz);
    let nx = cx;
    let nz = cz;
    if (dist <= maxFollow || dist === 0) {
      nx = target.x;
      nz = target.z;
    } else {
      nx = cx + (vx / dist) * maxFollow;
      nz = cz + (vz / dist) * maxFollow;
    }
    const pushed = pushOutOfAlivePillars(nx, nz, sr, world.pillars);
    world.bx[i] = Math.min(Math.max(pushed.x, b.minX - 0.5), b.maxX + 0.5);
    world.bz[i] = Math.min(Math.max(pushed.z, b.minZ - 0.5), b.maxAnchorZ + 5);
  }
}
