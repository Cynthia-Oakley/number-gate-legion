import type { GateOp, GateState } from '../types';
import type { World } from '../world';

export function computeGateCount(
  count: number,
  op: GateOp,
  value: number,
  maxBlue: number,
): number {
  const raw = op === 'add' ? count + value : op === 'sub' ? count - value : count * value;
  if (raw <= 0) return 0;
  return Math.max(1, Math.min(maxBlue, Math.floor(raw)));
}

function gateLabel(g: GateState): string {
  if (g.op === 'mul') return `×${g.value}`;
  if (g.op === 'sub') return `-${g.value}`;
  return `+${g.value}`;
}

export function updateGates(world: World): void {
  const { halfWidth, halfDepth, overlapPadX, overlapPadZ } = world.config.gate;
  const rx = halfWidth + overlapPadX;
  const rz = halfDepth + overlapPadZ;
  for (let gi = 0; gi < world.gates.length; gi++) {
    const g = world.gates[gi];
    if (!g.alive) continue;
    let touched = false;
    for (let i = 0; i < world.blueCount; i++) {
      if (Math.abs(world.bx[i] - g.x) <= rx && Math.abs(world.bz[i] - g.z) <= rz) {
        touched = true;
        break;
      }
    }
    if (!touched) continue;
    g.alive = false;
    const before = world.blueCount;
    const after = computeGateCount(before, g.op, g.value, world.config.limits.blueSlotCap);
    const originX = g.x;
    const originZ = g.z;
    if (after > before) {
      world.spawnBlue(after - before, originX, originZ);
    } else if (after < before) {
      world.blueCount = after;
    }
    const delta = world.blueCount - before;
    if (delta > 0) world.stats.gateGain += delta;
    world.events.push({ type: 'gate', x: originX, z: originZ, label: gateLabel(g), added: delta });
  }
}
