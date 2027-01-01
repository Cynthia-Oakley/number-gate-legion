import { describe, expect, it } from 'vitest';
import { weaponStreamCount } from '../src/sim/systems/combat';
import { World } from '../src/sim/world';
import { formatPower } from '../src/ui/format';
import { makeTestLevel } from './helpers';

describe('大数兵力格式化', () => {
  it('万以下显示整数，K/M/B 分级保留至多 2 位小数并去尾零', () => {
    expect(formatPower(0)).toBe('0');
    expect(formatPower(9999)).toBe('9999');
    expect(formatPower(12500)).toBe('12.5K');
    expect(formatPower(3_400_000)).toBe('3.4M');
    expect(formatPower(7.8e9)).toBe('7.8B');
    expect(formatPower(Number.POSITIVE_INFINITY)).not.toContain('NaN');
  });
});

describe('理论 DPS 公式含装备乘区', () => {
  it('getTheoreticalDps 等于 E * 单箭伤害 * 平行箭流数 / 射击间隔', () => {
    const w = new World(makeTestLevel({ initialBlue: 10 }), 1);
    w.blueCount = 0;
    w.spawnBlue(10, 0, 0);
    w.weaponLevel = 0;
    expect(w.getTheoreticalDps()).toBeCloseTo(
      (w.blueEquivalent * w.config.archer.damage * weaponStreamCount(0, w.config)) /
        w.config.archer.fireInterval,
      6,
    );
    w.weaponLevel = 6;
    expect(w.getTheoreticalDps()).toBeCloseTo(
      (w.blueEquivalent *
        w.config.archer.damage *
        w.config.weapon.damageMul ** 6 *
        weaponStreamCount(6, w.config)) /
        w.config.archer.fireInterval,
      6,
    );
  });
});
