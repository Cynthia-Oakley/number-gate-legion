import { pushCircleOutOfAabb } from '../geometry';
import { hash01 } from '../rng';
import type { InputCommand, PillarState } from '../types';
import type { World } from '../world';
import { isPointInHazard } from './hazards';
import { iceMoveFactor } from './talents';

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

function steerTargetAroundPillars(
  world: World,
  cx: number,
  cz: number,
  tx: number,
  tz: number,
  sr: number,
): { x: number; z: number } {
  for (const p of world.pillars) {
    if (!p.alive) continue;
    const halfW = p.width / 2 + sr;
    const halfD = p.depth / 2 + sr;
    if (Math.abs(cx - p.x) >= halfW) continue;
    if (cz > p.z + halfD) continue;
    if (tz <= p.z - halfD) continue;
    const pad = sr * 1.6;
    const leftX = p.x - p.width / 2 - pad;
    const rightX = p.x + p.width / 2 + pad;
    const sideX = Math.abs(cx - leftX) <= Math.abs(cx - rightX) ? leftX : rightX;
    const b = world.level.bounds;
    return { x: Math.min(Math.max(sideX, b.minX), b.maxX), z: cz };
  }
  return { x: tx, z: tz };
}

export function updateMovement(dt: number, input: InputCommand, world: World): void {
  const frozen = isPointInHazard(world, world.anchorX, world.anchorZ, 'freeze');
  const maxStep =
    world.config.controls.moveSpeed *
    dt *
    world.mods.moveSpeedMul *
    (frozen ? iceMoveFactor(world) : 1);
  let dx = Number.isFinite(input.dx) ? input.dx : 0;
  dx = Math.max(-maxStep, Math.min(maxStep, dx));

  const b = world.level.bounds;
  const ax = Math.min(Math.max(world.anchorX + dx, b.minX), b.maxX);
  let az =
    world.anchorZ +
    (world.config.controls.autoAdvance ? world.config.controls.autoAdvanceSpeed * dt : 0);
  if (world.anchorHoldZ !== null) az = Math.min(az, world.anchorHoldZ);
  world.anchorX = ax;
  world.anchorZ = az;

  computeFormationOffsets(world);
  const maxFollow = world.config.squad.followSpeed * dt;
  const sr = world.config.collision.soldierRadius;
  for (let i = 0; i < world.blueCount; i++) {
    const tx = ax + slotOX[i];
    const tz = az + slotOZ[i];
    const steered = steerTargetAroundPillars(world, world.bx[i], world.bz[i], tx, tz, sr);
    const target = pushOutOfAlivePillars(steered.x, steered.z, sr, world.pillars);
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
    world.bz[i] = pushed.z;
  }
}
