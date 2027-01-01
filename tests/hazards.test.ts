import { describe, expect, it } from 'vitest';
import { addHazard, updateHazards } from '../src/sim/systems/hazards';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function hazardWorld(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    21,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.red.speed = 0;
      c.archer.fireInterval = 0.5;
      if (mutate) mutate(c);
    }),
  );
  w.blueCount = 0;
  w.bosses.length = 0;
  return w;
}

describe('灼烧火池生命周期与伤害', () => {
  it('生成首跳不瞬烫，间隔后扣圈内蓝兵真实伤害且不污染蓝方 DPS，圈外不掉血', () => {
    const w = hazardWorld();
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 7;
    w.bz[1] = 7;
    w.bcool.fill(0.5);
    const interval = w.config.bossKinds.burn.tickInterval;
    const h = addHazard(w, {
      kind: 'burn',
      x: 0,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: interval,
      damage: 1.5,
    });
    expect(h).not.toBeNull();
    updateHazards(0.1, w);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp, 5);
    // 直接 tick 推进但把蓝兵位置钉在原地防止移动
    for (let i = 0; i < Math.ceil((interval + 0.05) / DT); i++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.bx[1] = 7;
      w.bz[1] = 7;
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
    }
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - 1.5, 4);
    expect(w.bhp[1]).toBeCloseTo(w.config.archer.hp, 4);
    expect(w.getRecentDps()).toBe(0); // 自身受伤不算蓝方输出 DPS
  });

  it('多片火池重叠时各片独立结算，超出覆盖率上限拒绝新增返回 null', () => {
    const w = hazardWorld((c) => (c.bossKinds.burn.maxCoverage = 0.1));
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    const a = addHazard(w, {
      kind: 'burn',
      x: 0,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.01,
      damage: 1,
    });
    const b = addHazard(w, {
      kind: 'burn',
      x: 0.5,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.01,
      damage: 1,
    });
    expect(a).not.toBeNull();
    expect(b).toBeNull(); // 两片面积超过 0.06 覆盖率
  });

  it('多片独立结算扣血测试（默认覆盖率下重叠区域扣两份）', () => {
    const w = hazardWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    addHazard(w, { kind: 'burn', x: 0, z: 0, radius: 3, remaining: 5, tickTimer: 0.05, damage: 1 });
    addHazard(w, {
      kind: 'burn',
      x: 0.3,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.05,
      damage: 1,
    });
    for (let i = 0; i < 6; i++) updateHazards(0.02, w);
    expect(w.bhp[0]).toBeLessThan(w.config.archer.hp - 1.5);
  });
});

describe('冰面冻结减速与离开恢复', () => {
  it('冰面内蓝兵射速冷却变慢、锚点横向移速变慢，离开后恢复正常', () => {
    const w = hazardWorld((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
    });
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 6;
    w.bz[1] = 6;
    w.bcool[0] = 1.0;
    w.bcool[1] = 1.0;
    addHazard(w, { kind: 'freeze', x: 0, z: 0, radius: 3, remaining: 10, tickTimer: 0, damage: 0 });
    for (let i = 0; i < 12; i++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.bx[1] = 6;
      w.bz[1] = 6;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.bcool[0]).toBeGreaterThan(w.bcool[1]); // 冰内兵冷却剩余更多（冷却降得慢）
    const xBefore = w.anchorX;
    w.tick(DT, { dx: 5, dz: 0 }); // 锚点在冰内横向减速
    const movedInIce = w.anchorX - xBefore;
    w.anchorX = 8.5; // 移到冰面外（radius 3）
    const xOut = w.anchorX;
    w.tick(DT, { dx: 5, dz: 0 });
    const movedOut = w.anchorX - xOut;
    expect(movedInIce).toBeLessThan(movedOut * 0.85);
  });
});

describe('弹幕落石倒计时爆炸', () => {
  it('落石倒计时到点爆炸扣圈内血并发 meteorBurst 事件与 hazard 统计，随后移除', () => {
    const w = hazardWorld();
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 8;
    w.bz[1] = 8;
    w.bhp[0] = 10;
    addHazard(w, {
      kind: 'meteor',
      x: 0,
      z: 0,
      radius: 2.2,
      remaining: 0.1,
      tickTimer: 0,
      damage: 20,
    });
    for (let i = 0; i < 8; i++) updateHazards(0.02, w);
    expect(w.blueCount).toBe(1); // 圈内 10 血兵被 20 伤害炸死，圈外 8 格兵存活
    expect(w.hazards.length).toBe(0);
    expect(w.stats.hazardLostCount).toBe(1);
    expect(w.stats.hazardLostPower).toBeGreaterThanOrEqual(1);
    const events = w.drainEvents();
    expect(events.some((e) => e.type === 'meteorBurst' && e.killed === 1)).toBe(true);
  });
});
