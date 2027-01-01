import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance';
import { LEVEL_CURVE } from '../src/config/levels';
import { generateEndlessSegment, generateLevelConfig } from '../src/sim/levelGen';
import { updateBosses } from '../src/sim/systems/boss';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

describe('终审 Important 修复回归', () => {
  it('所有关卡与无尽段内任意两扇门（尤其武器门与抉择单位门）触发矩形两两不相交', () => {
    const rx = (g: { kind: 'unit' | 'weapon' }) =>
      (g.kind === 'weapon' ? BALANCE.gate.weaponHalfWidth : BALANCE.gate.halfWidth) +
      BALANCE.gate.overlapPadX;
    const rz = BALANCE.gate.halfDepth + BALANCE.gate.overlapPadZ;

    const checkSegmentGates = (gates: Array<{ x: number; z: number; kind: 'unit' | 'weapon' }>) => {
      for (let i = 0; i < gates.length; i++) {
        for (let j = i + 1; j < gates.length; j++) {
          const a = gates[i];
          const b = gates[j];
          const overlapZ = Math.abs(a.z - b.z) < 2 * rz;
          const overlapX = Math.abs(a.x - b.x) < rx(a) + rx(b);
          expect(overlapZ && overlapX).toBe(false);
        }
      }
    };

    let supplyChecked = 0;
    for (let lvl = 1; lvl <= 6; lvl++) {
      for (let seed = 1; seed <= 30; seed++) {
        const lc = generateLevelConfig(lvl, seed * 131, LEVEL_CURVE);
        for (const seg of lc.segments) {
          if (seg.kind === 'supply') {
            supplyChecked++;
            expect(seg.gates.filter((g) => g.kind === 'weapon').length).toBeGreaterThan(0);
          }
          checkSegmentGates(seg.gates);
        }
      }
    }
    expect(supplyChecked).toBeGreaterThan(50);

    for (const baseSeed of [555, 777, 12345]) {
      for (let idx = 1; idx <= 60; idx++) {
        checkSegmentGates(generateEndlessSegment(idx, baseSeed, LEVEL_CURVE).gates);
      }
    }
  });

  it('冲撞 Boss 在 dt=0.2 大步长下按各脉冲时刻位置结算伤害，与同站位细步长伤害偏差 ≤1 脉冲', () => {
    const cc = BALANCE.bossKinds.charger;
    const pulseDmg = 20 * cc.damageMul;
    const runCharge = (dt: number, off: number): number => {
      const w = new World(
        makeTestLevel({ initialBlue: 1, anchorStart: { x: 0, z: 0 } }),
        7,
        makeTestConfig((c) => {
          c.boss.speed = 0;
          c.boss.reinforceInterval = 999;
          c.boss.enrageSeconds = 999;
          c.archer.fireInterval = 9999;
        }),
      );
      w.blueCount = 0;
      w.spawnBlue(1, 0, off);
      const boss = w.spawnBoss(0, off, 999999, 1, 20, 0, 'charger');
      boss.lockX = 0;
      boss.lockZ = 0;
      boss.state = 'active';
      boss.timer = cc.activeDuration;
      boss.phaseCount = 0;
      w.bhp[0] = 10000;
      let totalDmg = 0;
      for (let t = 0; t < cc.activeDuration - 1e-6; t += dt) {
        w.bx[0] = 0;
        w.bz[0] = off;
        const before = w.bhp[0];
        updateBosses(dt, w);
        totalDmg += before - w.bhp[0];
      }
      return Math.round(totalDmg / pulseDmg);
    };

    expect(pulseDmg).toBeGreaterThan(0);
    for (const off of [4.5, 6.5, 8.5, 12.5, 15.5]) {
      const fine = runCharge(1 / 60, off);
      const coarse = runCharge(0.2, off);
      expect(fine).toBeGreaterThan(0);
      expect(Math.abs(fine - coarse)).toBeLessThanOrEqual(1);
    }
  });
});
