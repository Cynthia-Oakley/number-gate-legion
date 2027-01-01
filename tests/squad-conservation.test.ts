import { describe, expect, it } from 'vitest';
import {
  addBluePower,
  blueEquivalent,
  distributeBudgetCanonical,
  enforceBlueSlotCap,
  enforceRedSlotCap,
  maxBlueHp,
  multiplyBluePower,
  redEquivalent,
  spawnRedGroupBudget,
  tierFactor,
} from '../src/sim/systems/squad';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

function bareWorld(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    99,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      if (mutate) mutate(c);
    }),
  );
  w.blueCount = 0;
  w.bosses.length = 0;
  return w;
}

describe('兵阶因子与 base-K 进制预算分配', () => {
  it('tierFactor 与 maxBlueHp 按 mergeK 的幂次增长', () => {
    expect(tierFactor(1, 3)).toBe(1);
    expect(tierFactor(2, 3)).toBe(3);
    expect(tierFactor(4, 3)).toBe(27);
    const w = bareWorld();
    expect(maxBlueHp(3, w.config)).toBe(w.config.archer.hp * 9);
  });

  it('distributeBudgetCanonical 精确表示预算且每位数字在 1..K-1', () => {
    for (const budget of [0, 1, 2, 3, 7, 26, 1000, 99999]) {
      const parts = distributeBudgetCanonical(budget, 3);
      let sum = 0;
      for (const p of parts) {
        expect(p.count).toBeGreaterThanOrEqual(1);
        expect(p.count).toBeLessThanOrEqual(2);
        sum += p.count * 3 ** (p.tier - 1);
      }
      expect(sum).toBe(budget);
    }
  });
});

describe('蓝兵守恒合成与容量收敛', () => {
  it('超编时满 K 自动合成，E 精确守恒且模型数不超过 cap', () => {
    const w = bareWorld((c) => (c.limits.blueSlotCap = 20));
    for (let round = 0; round < 500; round++) {
      addBluePower(w, 7);
      expect(blueEquivalent(w)).toBe((round + 1) * 7);
      expect(w.blueCount).toBeLessThanOrEqual(20);
    }
    expect(blueEquivalent(w)).toBe(3500);
    expect(w.stats.peakEquivalent).toBe(3500);
  });

  it('连续吃乘法门 E 精确连乘且不被旧 1500 上限截断、不溢出', () => {
    const w = bareWorld();
    addBluePower(w, 10);
    expect(blueEquivalent(w)).toBe(10);
    for (let i = 0; i < 12; i++) multiplyBluePower(w, 3);
    expect(blueEquivalent(w)).toBe(10 * 3 ** 12);
    expect(w.blueCount).toBeLessThanOrEqual(w.config.limits.blueSlotCap);
    expect(Number.isFinite(blueEquivalent(w))).toBe(true);
  });

  it('残血合并按比例继承生命值不凭空回满，3 个 Lv1 严格变 1 个 Lv2', () => {
    const w = bareWorld();
    addBluePower(w, 3);
    for (let i = 0; i < 3; i++) w.bhp[i] = maxBlueHp(1, w.config) * 0.5;
    w.config.limits.blueSlotCap = 2;
    enforceBlueSlotCap(w);
    expect(w.blueCount).toBe(1);
    expect(w.btier[0]).toBe(2);
    expect(blueEquivalent(w)).toBe(3);
    expect(w.bhp[0]).toBeCloseTo(maxBlueHp(2, w.config) * 0.5, 5);
  });
});

describe('红兵预算分配与全局模型容量', () => {
  it('多组并发刷入超 redSlotCap 时全局守恒合并，模型数 ≤ cap 且当量总和不丢', () => {
    const w = bareWorld((c) => (c.limits.redSlotCap = 30));
    for (let g = 0; g < 10; g++) {
      spawnRedGroupBudget(w, (g - 5) * 0.5, 20 + g, 300, 6, 0.6, 30, false);
      expect(w.redCount).toBeLessThanOrEqual(30);
      enforceRedSlotCap(w);
      expect(w.redCount).toBeLessThanOrEqual(30);
      expect(redEquivalent(w)).toBe((g + 1) * 300);
    }
    let hpSum = 0;
    for (let i = 0; i < w.redCount; i++) {
      expect(w.rhp[i]).toBeCloseTo(w.rmaxhp[i], 5);
      expect(w.rmaxhp[i]).toBeCloseTo(
        w.config.red.baseHp * tierFactor(w.rtier[i], w.config.tier.mergeK),
        5,
      );
      hpSum += w.rmaxhp[i];
    }
    expect(hpSum / w.config.red.baseHp).toBeCloseTo(3000, 5);
  });
});

describe('大规模当量运算复杂度护栏', () => {
  it('一次 +5,000,000 当量门不逐个建对象，毫秒级完成且 E 精确增加 500 万', () => {
    const w = bareWorld();
    addBluePower(w, 10);
    const t0 = performance.now();
    addBluePower(w, 5_000_000, 0, 0);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
    expect(blueEquivalent(w)).toBe(10 + 5_000_000);
    expect(w.blueCount).toBeLessThanOrEqual(w.config.limits.blueSlotCap);
  });
});

describe('终审修复：大乘法门同样与逻辑规模解耦', () => {
  it('满 160 模型吃 ×1,000,000 门在 50ms 内完成且 E 精确乘 1,000,000、槽位不超上限', {
    timeout: 20000,
  }, () => {
    const w = bareWorld();
    addBluePower(w, 160);
    const beforeE = w.blueEquivalent;
    const t0 = performance.now();
    multiplyBluePower(w, 1_000_000);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
    expect(w.blueEquivalent).toBe(beforeE * 1_000_000);
    expect(w.blueCount).toBeLessThanOrEqual(w.config.limits.blueSlotCap);
    expect(Number.isFinite(w.blueEquivalent)).toBe(true);
  });
});
