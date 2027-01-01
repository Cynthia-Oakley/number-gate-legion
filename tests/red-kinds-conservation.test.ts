import { describe, expect, it } from 'vitest';
import { maxRedHp, redEquivalent, spawnRedGroupBudget } from '../src/sim/systems/squad';
import { RED_KIND } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

function bareWorld(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    77,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      if (mutate) mutate(c);
    }),
  );
  w.redCount = 0;
  w.bosses.length = 0;
  return w;
}

describe('按兵种隔离的红兵预算守恒', () => {
  it('盾兵 hpMul=2 预算整除拆阶后 redEquivalent 精确等于预算且兵种与血量正确', () => {
    const w = bareWorld();
    spawnRedGroupBudget(w, 0, 10, 100, 6, 0.6, 30, false, RED_KIND.shield);
    expect(redEquivalent(w)).toBe(100);
    expect(w.redCount).toBeGreaterThan(0);
    for (let i = 0; i < w.redCount; i++) {
      expect(w.rkind[i]).toBe(RED_KIND.shield);
      expect(w.rmaxhp[i]).toBeCloseTo(maxRedHp(w.rtier[i], w.config, RED_KIND.shield), 5);
      expect(w.rhp[i]).toBeCloseTo(w.rmaxhp[i], 5);
    }

    const wm = bareWorld();
    spawnRedGroupBudget(wm, 0, 10, 100, 6, 0.6, 30, false);
    expect(redEquivalent(wm)).toBe(100);
  });

  it('多兵种并发超编合并时模型数 ≤ cap、总当量精确、兵种不被串并', () => {
    const w = bareWorld((c) => (c.limits.redSlotCap = 20));
    let expected = 0;
    for (let g = 0; g < 12; g++) {
      const isShield = g % 2 === 0;
      const b = isShield ? 200 : 100;
      spawnRedGroupBudget(
        w,
        (g - 6) * 0.3,
        20 + g,
        b,
        6,
        0.6,
        30,
        false,
        isShield ? RED_KIND.shield : RED_KIND.melee,
      );
      expected += b;
      expect(w.redCount).toBeLessThanOrEqual(20);
      expect(redEquivalent(w)).toBe(expected);
    }

    // 纯盾兵触发合并后所有兵仍全为 shield 兵种
    const ws = bareWorld((c) => (c.limits.redSlotCap = 6));
    for (let g = 0; g < 10; g++) {
      spawnRedGroupBudget(ws, 0, 15, 100, 6, 0.6, 30, false, RED_KIND.shield);
      for (let i = 0; i < ws.redCount; i++) expect(ws.rkind[i]).toBe(RED_KIND.shield);
    }
    expect(redEquivalent(ws)).toBe(1000);
  });

  it('千万级大预算盾兵与近战合并毫秒级完成且当量精确、模型不超 cap', { timeout: 20000 }, () => {
    const w = bareWorld();
    const t0 = performance.now();
    spawnRedGroupBudget(w, 0, 10, 10_000_000, 6, 0.6, 30, false, RED_KIND.melee);
    spawnRedGroupBudget(w, 0, 20, 10_000_000, 6, 0.6, 30, false, RED_KIND.shield);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(50);
    expect(redEquivalent(w)).toBe(20_000_000);
    expect(w.redCount).toBeLessThanOrEqual(w.config.limits.redSlotCap);
  });

  it('spawnRedGroupExact 支持指定兵种（近战减伤相关兵 HP 上限按 hpMul）且压缩保留 rkind/rslow', () => {
    const w = bareWorld();
    w.spawnRedGroup(0, 10, 4, 4, 1, 30, true, RED_KIND.shield);
    expect(w.redCount).toBe(4);
    for (let i = 0; i < 4; i++) {
      expect(w.rkind[i]).toBe(RED_KIND.shield);
      expect(w.rhp[i]).toBeCloseTo(w.config.red.baseHp * 2, 5);
    }
    w.rslow[1] = 1.5;
    const dead = new Uint8Array(100);
    dead[0] = 1;
    w.compactReds(dead);
    expect(w.redCount).toBe(3);
    expect(w.rslow[0]).toBe(1.5);
  });
});
