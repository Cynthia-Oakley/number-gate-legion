import { describe, expect, it } from 'vitest';
import { computeGateResult, gateLabel, updateGates } from '../src/sim/systems/gates';
import { blueEquivalent } from '../src/sim/systems/squad';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function gateWorld() {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    7,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.archer.fireInterval = 9999;
      c.red.speed = 0;
    }),
  );
  w.blueCount = 0;
  w.bosses.length = 0;
  w.gates.length = 0;
  return w;
}

describe('门公式与标签诚实', () => {
  it('computeGateResult 支持加乘减且无 1500 上限截断', () => {
    expect(computeGateResult(7, 'mul', 2)).toBe(14);
    expect(computeGateResult(5, 'add', -3)).toBe(2);
    expect(computeGateResult(5, 'sub', 9)).toBe(0);
    expect(computeGateResult(1490, 'add', 99)).toBe(1589);
  });

  it('gateLabel 负加法不出现 +- 符号，武器门标签清晰', () => {
    expect(gateLabel({ kind: 'unit', op: 'add', value: -3 })).toBe('-3');
    expect(gateLabel({ kind: 'unit', op: 'add', value: 3 })).toBe('+3');
    expect(gateLabel({ kind: 'unit', op: 'mul', value: 2 })).toBe('×2');
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1 })).toBe('武器+1');
  });
});

describe('groupId 门组互斥与大规模加乘', () => {
  it('同组左右两扇门同 tick 被不同槽位踩中也只生效一扇，另一扇立即消失', () => {
    const w = gateWorld();
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 2;
    w.bz[0] = 0;
    w.bx[1] = -2;
    w.bz[1] = 0;
    const gLeft = w.addGate({
      x: 2,
      z: 0,
      kind: 'unit',
      op: 'add',
      value: 10,
      color: 'blue',
      groupId: 7,
    });
    const gRight = w.addGate({
      x: -2,
      z: 0,
      kind: 'unit',
      op: 'mul',
      value: 3,
      color: 'yellow',
      groupId: 7,
    });
    const before = blueEquivalent(w);
    updateGates(w);
    const events = w.drainEvents().filter((e) => e.type === 'gate');
    expect(events.length).toBe(1);
    expect(gLeft.alive).toBe(false);
    expect(gRight.alive).toBe(false);
    expect(blueEquivalent(w)).toBe(before + 10); // 排序靠前的 +10 生效，×3 不生效

    // 不同组/无组不受影响
    w.addGate({ x: 2, z: 0, kind: 'unit', op: 'add', value: 1, color: 'blue', groupId: 1 });
    w.addGate({ x: -2, z: 0, kind: 'unit', op: 'add', value: 2, color: 'blue', groupId: 2 });
    updateGates(w);
    expect(w.drainEvents().filter((e) => e.type === 'gate').length).toBe(2);
  });

  it('吃 +100000 门当量精确增加且不被旧 1500 上限截断、模型槽位不超上限', () => {
    const w = gateWorld();
    w.spawnBlue(5, 0, 0);
    for (let i = 0; i < 5; i++) {
      w.bx[i] = 0;
      w.bz[i] = 0;
    }
    const before = blueEquivalent(w);
    w.addGate({ x: 0, z: 0, kind: 'unit', op: 'add', value: 100000, color: 'blue' });
    updateGates(w);
    expect(blueEquivalent(w)).toBe(before + 100000);
    expect(w.blueCount).toBeLessThanOrEqual(w.config.limits.blueSlotCap);
  });

  it('吃 ×3 门在 E=120 时精确变成 360', () => {
    const w = gateWorld();
    w.spawnBlue(120, 0, 0);
    for (let i = 0; i < w.blueCount; i++) {
      w.bx[i] = 0;
      w.bz[i] = 0;
    }
    w.addGate({ x: 0, z: 0, kind: 'unit', op: 'mul', value: 3, color: 'yellow' });
    updateGates(w);
    expect(blueEquivalent(w)).toBe(360);
  });
});

describe('装备武器门与多重平行箭乘区', () => {
  it('武器门增加 weaponLevel 不改变人数当量，武器 3 级射 2 支间距 streamSpacing 的平行箭', () => {
    const w = gateWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    const before = blueEquivalent(w);
    w.addGate({ x: 0, z: 0, kind: 'weapon', op: 'add', value: 1, color: 'blue' });
    updateGates(w);
    expect(w.weaponLevel).toBe(1);
    expect(blueEquivalent(w)).toBe(before);

    // 升到 3 级解锁 2 支平行箭
    w.addGate({ x: 0, z: 0, kind: 'weapon', op: 'add', value: 2, color: 'blue' });
    w.bx[0] = 0;
    w.bz[0] = 0;
    updateGates(w);
    expect(w.weaponLevel).toBe(3);

    w.bcool[0] = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.arrowCount).toBe(2);
    expect(w.vx[0]).toBe(0);
    expect(w.vx[1]).toBe(0);
    expect(Math.abs(w.ax[1] - w.ax[0])).toBeCloseTo(w.config.weapon.streamSpacing, 5);
    expect(Math.abs((w.ax[0] + w.ax[1]) / 2)).toBeLessThan(0.01);
  });
});

describe('装备门宽拾取判定', () => {
  it('偏离 1.8 单位（超出单位门半宽但在装备门半宽内）可捡到武器门而不误触加法门', () => {
    const w = gateWorld();
    w.spawnBlue(1, 1.8, 0);
    w.bx[0] = 1.8;
    w.bz[0] = 0;
    const wGate = w.addGate({ x: 0, z: 0, kind: 'weapon', op: 'add', value: 1, color: 'blue' });
    const uGate = w.addGate({ x: 0, z: 0, kind: 'unit', op: 'add', value: 50, color: 'blue' });
    const before = w.blueEquivalent;
    updateGates(w);
    expect(wGate.alive).toBe(false);
    expect(w.weaponLevel).toBe(1);
    expect(uGate.alive).toBe(true);
    expect(w.blueEquivalent).toBe(before);
  });
});
