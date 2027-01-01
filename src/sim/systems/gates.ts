import type { GateKind, GateOp, ProjectileKind } from '../types';
import type { World } from '../world';
import { addBluePower, blueEquivalent, multiplyBluePower } from './squad';

export function computeGateResult(count: number, op: GateOp, value: number): number {
  if (!Number.isFinite(value)) return Math.max(0, Math.floor(count));
  const raw = op === 'add' ? count + value : op === 'sub' ? count - value : count * value;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.max(1, Math.floor(raw));
}

export function gateLabel(g: {
  kind?: GateKind;
  op: GateOp;
  value: number;
  projectileKind?: ProjectileKind;
}): string {
  if (g.kind === 'weapon') {
    const pk = g.projectileKind ?? 'arrow';
    if (pk === 'fire') return `烈焰+${g.value}`;
    if (pk === 'ice') return `寒冰+${g.value}`;
    if (pk === 'pierce') return `穿透+${g.value}`;
    return `弓+${g.value}`;
  }
  if (g.op === 'mul') return `×${g.value}`;
  if (g.op === 'sub') return `-${g.value}`;
  return g.value >= 0 ? `+${g.value}` : `-${Math.abs(g.value)}`;
}

export function updateGates(world: World): void {
  const { halfWidth, halfDepth, overlapPadX, overlapPadZ, weaponHalfWidth } = world.config.gate;
  const rz = halfDepth + overlapPadZ;

  for (let gi = 0; gi < world.gates.length; gi++) {
    const g = world.gates[gi];
    if (!g.alive) continue;
    const rx = (g.kind === 'weapon' ? weaponHalfWidth : halfWidth) + overlapPadX;
    let touched = false;
    for (let i = 0; i < world.blueCount; i++) {
      if (Math.abs(world.bx[i] - g.x) <= rx && Math.abs(world.bz[i] - g.z) <= rz) {
        touched = true;
        break;
      }
    }
    if (!touched) continue;

    g.alive = false;
    const beforeEq = blueEquivalent(world);
    let added = 0;
    const value = Number.isFinite(g.value) ? g.value : 0;

    if (g.kind === 'weapon') {
      const gain = Math.max(0, Math.floor(value));
      world.weaponLevel += gain;
      world.stats.weaponGained += gain;
      if (g.projectileKind !== undefined) world.weaponKind = g.projectileKind;
    } else if (g.op === 'add') {
      if (value > 0) {
        addBluePower(world, Math.floor(value), g.x, g.z);
      } else if (value < 0) {
        // 正式关卡不配置负门；防御处理：直接按模型移除向下取整的扣减部分
        const remove = Math.min(world.blueCount, Math.ceil(-value));
        if (remove > 0) {
          const dead = new Uint8Array(world.blueCount);
          for (let i = 0; i < remove; i++) dead[i] = 1;
          world.compactBlues(dead);
        }
      }
    } else if (g.op === 'mul') {
      if (value >= 1) multiplyBluePower(world, Math.floor(value));
    }

    const afterEq = blueEquivalent(world);
    added = afterEq - beforeEq;
    if (added > 0) world.stats.gateGain += added;

    if (g.groupId !== undefined) {
      for (let gj = 0; gj < world.gates.length; gj++) {
        if (gj === gi) continue;
        const other = world.gates[gj];
        if (other.alive && other.groupId === g.groupId) other.alive = false;
      }
    }

    world.events.push({
      type: 'gate',
      x: g.x,
      z: g.z,
      label: gateLabel(g),
      added,
      kind: g.kind,
    });
  }
}
