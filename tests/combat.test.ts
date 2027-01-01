import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function bareWorld(mutateCfg?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(makeTestLevel(), 11, makeTestConfig(mutateCfg));
  w.bosses.length = 0;
  w.blueCount = 0;
  return w;
}

describe('蓝兵射击索敌与预约防过杀', () => {
  it('只攻击正前方锥形内目标，正后方目标不浪费箭', () => {
    const front = bareWorld();
    front.spawnBlue(1, 0, 0);
    front.bx[0] = 0;
    front.bz[0] = 0;
    front.spawnRedGroup(0, 10, 1, 1, 1, 45, true);
    for (let i = 0; i < 36; i++) front.tick(DT, { dx: 0, dz: 0 });
    expect(front.redCount).toBe(0);

    const back = bareWorld();
    back.spawnBlue(1, 0, 0);
    back.bx[0] = 0;
    back.bz[0] = 0;
    back.spawnRedGroup(0, -10, 1, 1, 1, 45, false);
    for (let i = 0; i < 36; i++) back.tick(DT, { dx: 0, dz: 0 });
    expect(back.redCount).toBe(1);
    expect(back.arrowCount).toBe(0);
  });

  it('在途伤害预约避免集中打同一只，增兵提升清怪效率且无残留预约泄漏', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
    });
    w.spawnBlue(20, 0, 0);
    for (let i = 0; i < 20; i++) {
      w.bx[i] = (i % 5) * 0.7 - 1.4;
      w.bz[i] = -Math.floor(i / 5) * 0.6;
    }
    w.spawnRedGroup(0, 10, 10, 10, 1.1, 45, true);
    const startReds = w.redCount;
    for (let i = 0; i < 36; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.stats.redKilled).toBeGreaterThanOrEqual(6);
    expect(w.redCount).toBeLessThan(startReds - 5);
    const aliveUids = new Set(Array.from({ length: w.redCount }, (_, i) => w.ruid[i]));
    for (const key of w.redReservations.keys()) {
      expect(aliveUids.has(key)).toBe(true);
      expect(w.redReservations.get(key) ?? -1).toBeGreaterThanOrEqual(0);
    }
  });

  it('原目标先死后在途箭继续直线飞，命中新目标正常结算且预约不扣负', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
      c.arrow.speed = 20;
    });
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.spawnRedGroup(0, 8, 1, 1, 1, 45, false);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.arrowCount).toBe(1);
    const redDead = new Uint8Array(10);
    redDead[0] = 1;
    w.compactReds(redDead);
    expect(w.redReservations.size).toBe(0);
    w.spawnRedGroup(0, 12, 1, 1, 1, 45, false);
    for (let i = 0; i < 120; i++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.bcool[0] = 999;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.redCount).toBe(0);
    expect(w.arrowCount).toBe(0);
    for (const v of w.redReservations.values()) expect(v).toBeGreaterThan(0);
  });
});

describe('石柱挡箭与破拆', () => {
  it('石柱挡住后方红兵，HP 归零破柱后火线贯通', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
    });
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.pillars.push({ id: 99, x: 0, z: 6, width: 4, depth: 1, hp: 3, maxHp: 3, alive: true });
    w.spawnRedGroup(0, 12, 1, 1, 1, 45, false);
    let sawBreak = false;
    for (let i = 0; i < 120; i++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.tick(DT, { dx: 0, dz: 0 });
      for (const ev of w.drainEvents()) if (ev.type === 'pillarBreak') sawBreak = true;
    }
    expect(sawBreak).toBe(true);
    expect(w.pillars[0].alive).toBe(false);
    expect(w.redCount).toBe(0);
  });
});

describe('近战原子配对（严格 1 红换 1 蓝）', () => {
  it('首击延迟保护：接敌 0.4s 内不死，0.4s 后 1 对 1 同时阵亡并判负', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
    });
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0.3, 0, 1, 1, 1, 45, false);
    const c = w.config;
    expect(c.red.firstHitDelay).toBeCloseTo(0.4);
    for (let i = 0; i < 20; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(1);
    for (let i = 0; i < 10; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(0);
    expect(w.redCount).toBe(0);
    expect(w.phase).toBe('defeat');
  });

  it('3 只红兵同 tick 围同一蓝兵最多只换死 1 只红兵', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.firstHitDelay = 0;
      c.red.attackInterval = 0.8;
    });
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0.2, 0, 1, 1, 1, 45, false);
    w.spawnRedGroup(-0.2, 0, 1, 1, 1, 45, false);
    w.spawnRedGroup(0, 0.2, 1, 1, 1, 45, false);
    for (let i = 0; i < 3; i++) w.rcool[i] = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(0);
    expect(w.redCount).toBe(2);
  });

  it('5 蓝对 3 红同 tick 配对恰好死 3 蓝 3 红，剩 2 蓝存活', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.firstHitDelay = 0;
    });
    w.spawnBlue(5, 0, 0);
    for (let i = 0; i < 5; i++) {
      w.bx[i] = i * 0.1;
      w.bz[i] = 0;
    }
    w.spawnRedGroup(0, 0, 3, 3, 0.1, 45, false);
    for (let i = 0; i < 3; i++) w.rcool[i] = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.blueCount).toBe(2);
    expect(w.redCount).toBe(0);
    expect(w.phase).toBe('playing');
  });

  it('性能粗测：300 蓝兵对 600 红兵跑 120 tick 不超过 1500ms', () => {
    const w = bareWorld();
    w.spawnBlue(300, 0, 0);
    w.spawnRedGroup(0, 25, 600, 30, 0.5, 100, true);
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});
