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
  it('生成首跳不瞬烫、warmup 预热期不扣血，点燃后按快照固定伤害扣血且不污染蓝方 DPS，圈外不掉血', () => {
    const w = hazardWorld();
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 7;
    w.bz[1] = 7;
    w.bcool.fill(0.5);
    const bcfg = w.config.bossKinds.burn;
    const interval = bcfg.tickInterval;
    const tickDmg = 1.5;
    const h = addHazard(w, {
      kind: 'burn',
      x: 0,
      z: 0,
      radius: 3,
      halfW: 3,
      halfD: 4,
      remaining: 1 + 5,
      warmup: 1,
      tickTimer: interval,
      damage: tickDmg,
    });
    expect(h).not.toBeNull();
    updateHazards(0.5, w);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp, 5); // warmup 内不掉血
    updateHazards(0.6, w); // 跨过 warmup=1 时刻
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp, 5); // 刚点燃还未到首跳
    updateHazards(interval + 0.05, w);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - tickDmg, 4);
    expect(w.bhp[1]).toBeCloseTo(w.config.archer.hp, 4);
    expect(w.getRecentDps()).toBe(0);
  });

  it('重叠火池不再重复叠伤：两片火池同节拍重叠覆盖时同一蓝兵只扣一份最大固定伤害', () => {
    const w = hazardWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    addHazard(w, {
      kind: 'burn',
      x: 0,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.05,
      damage: 1.2,
    });
    addHazard(w, {
      kind: 'burn',
      x: 0.3,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.05,
      damage: 1.5,
    });
    updateHazards(0.1, w);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp - 1.5, 4);
  });

  it('高阶兵凭 HP 上限更抗烧：固定伤害下 1 阶兵死得早、3 阶兵存活更久', () => {
    const w = hazardWorld();
    w.spawnBlue(2, 0, 0);
    w.bx[0] = -0.5;
    w.bz[0] = 0;
    w.bx[1] = 0.5;
    w.bz[1] = 0;
    w.btier[1] = 3;
    w.bhp[1] = 36;
    const bcfg = w.config.bossKinds.burn;
    addHazard(w, {
      kind: 'burn',
      x: 0,
      z: 0,
      radius: 3,
      remaining: 5,
      tickTimer: 0.05,
      damage: 1.5,
    });
    for (let i = 0; i < 12; i++) updateHazards(0.1, w);
    const loss1 = 4 - w.bhp[0];
    const loss3 = 36 - w.bhp[1];
    expect(loss1).toBeGreaterThan(0);
    expect(loss3).toBeCloseTo(loss1, 4); // 两者存活期每跳扣绝对值完全相同
    expect(loss1 / 4).toBeGreaterThan(loss3 / 36); // 但对 1 阶兵的血条比例杀伤远大于 3 阶兵
    expect(bcfg.tickInterval).toBeGreaterThan(0.3);
    expect(bcfg.laneCount).toBe(3);
    expect(bcfg.maxCoverage).toBeLessThanOrEqual(0.3);
    expect(bcfg.recover).toBeGreaterThan(w.config.boss.recover);
  });

  it('两片面积超覆盖率上限时拒绝新增返回 null', () => {
    const w = hazardWorld((c) => (c.bossKinds.burn.maxCoverage = 0.1));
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
    expect(b).toBeNull();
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
