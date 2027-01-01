import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

describe('纯横向移动与自动前推', () => {
  it('忽略输入 dz：关闭 autoAdvance 时纵向不动，开启时只按 autoAdvanceSpeed 匀速推进', () => {
    const off = new World(
      makeTestLevel(),
      1,
      makeTestConfig((c) => (c.controls.autoAdvance = false)),
    );
    off.bosses.length = 0;
    const z0 = off.anchorZ;
    for (let i = 0; i < 60; i++) off.tick(DT, { dx: 0, dz: 50 });
    expect(off.anchorZ).toBeCloseTo(z0, 6);

    const on = new World(makeTestLevel(), 1, makeTestConfig());
    on.bosses.length = 0;
    on.bcool.fill(999);
    const startZ = on.anchorZ;
    for (let i = 0; i < 60; i++) on.tick(DT, { dx: 0, dz: -100 });
    expect(on.anchorZ - startZ).toBeCloseTo(on.config.controls.autoAdvanceSpeed, 4);
  });

  it('超大横向 dx 限速且不越过 minX/maxX', () => {
    const w = new World(makeTestLevel(), 1, makeTestConfig());
    w.bosses.length = 0;
    for (let i = 0; i < 60; i++) w.tick(DT, { dx: -100, dz: 0 });
    expect(w.anchorX).toBeGreaterThanOrEqual(w.level.bounds.minX);
    expect(w.anchorX).toBeCloseTo(w.level.bounds.minX, 4);
    for (let i = 0; i < 120; i++) w.tick(DT, { dx: 100, dz: 0 });
    expect(w.anchorX).toBeLessThanOrEqual(w.level.bounds.maxX);
    expect(w.anchorX).toBeCloseTo(w.level.bounds.maxX, 4);
  });

  it('Boss 交战停线 anchorHoldZ 生效时 anchorZ 不超过停线，解除后继续前推', () => {
    const w = new World(makeTestLevel(), 1, makeTestConfig());
    w.bosses.length = 0;
    w.anchorHoldZ = w.anchorZ + 1.5;
    const hold = w.anchorHoldZ;
    for (let i = 0; i < 120; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.anchorZ).toBeLessThanOrEqual(hold + 1e-6);
    expect(w.anchorZ).toBeCloseTo(hold, 3);
    w.anchorHoldZ = null;
    for (let i = 0; i < 60; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.anchorZ).toBeGreaterThan(hold + 5);
  });

  it('存活石柱不阻挡锚点纵向推进，但蓝兵个体不穿模石柱', () => {
    const w = new World(
      makeTestLevel(),
      1,
      makeTestConfig((c) => {
        c.archer.fireInterval = 9999;
      }),
    );
    w.bosses.length = 0;
    w.pillars.push({
      id: 1,
      x: 0,
      z: w.anchorZ + 6,
      width: 4,
      depth: 2,
      hp: 99999,
      maxHp: 99999,
      alive: true,
    });
    const pillar = w.pillars[0];
    const startZ = w.anchorZ;
    for (let i = 0; i < 120; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.anchorZ).toBeGreaterThan(pillar.z + pillar.depth + 2);
    expect(w.anchorZ).toBeGreaterThan(startZ);
    for (let i = 0; i < w.blueCount; i++) {
      const insideX = Math.abs(w.bx[i] - pillar.x) < pillar.width / 2;
      const insideZ = Math.abs(w.bz[i] - pillar.z) < pillar.depth / 2;
      expect(insideX && insideZ).toBe(false);
    }
  });
});
