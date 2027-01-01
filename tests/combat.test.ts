import { describe, expect, it } from 'vitest';
import { weaponStreamCount } from '../src/sim/systems/combat';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function bareWorld(mutateCfg?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel(),
    11,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.red.speed = 0;
      if (mutateCfg) mutateCfg(c);
    }),
  );
  w.bosses.length = 0;
  w.blueCount = 0;
  return w;
}

function pinBlue(w: World, x: number, z: number, ticks: number, cb?: () => void) {
  for (let t = 0; t < ticks && w.phase === 'playing'; t++) {
    for (let i = 0; i < w.blueCount; i++) {
      w.bx[i] = x;
      w.bz[i] = z;
    }
    cb?.();
    w.tick(DT, { dx: 0, dz: 0 });
    w.drainEvents();
  }
}

describe('正前方直线平行射击（不索敌、不拐弯、门不挡箭）', () => {
  it('只命中正前方同列目标，侧方红兵不会把火力吸走且所有箭 vx=0', () => {
    const w = bareWorld();
    w.spawnBlue(1, 3, 0);
    w.bx[0] = 3;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.spawnRedGroup(0, 10, 1, 1, 1, 45, false);
    w.spawnRedGroup(3, 12, 1, 1, 1, 45, false);
    const sideRedHp = w.rhp[0];
    let sawArrow = false;
    for (let t = 0; t < 60; t++) {
      w.bx[0] = 3;
      w.bz[0] = 0;
      w.tick(DT, { dx: 0, dz: 0 });
      for (let a = 0; a < w.arrowCount; a++) {
        expect(w.vx[a]).toBe(0);
        sawArrow = true;
      }
      w.drainEvents();
    }
    expect(sawArrow).toBe(true);
    expect(w.rhp[0]).toBe(sideRedHp); // x=0 的红兵未被 x=3 直线箭碰到
  });

  it('箭穿过数字门不触发也不销毁门，门后红兵正常被射杀', () => {
    const w = bareWorld();
    w.spawnBlue(2, 0, 0);
    w.addGate({ x: 0, z: 3, op: 'add', value: 5, color: 'blue' });
    w.spawnRedGroup(0, 12, 1, 1, 1, 45, false);
    w.spawnRedGroup(0.3, 14, 1, 1, 1, 45, false);
    pinBlue(w, 0, 0, 240);
    expect(w.redCount).toBe(0);
    expect(w.gates[0].alive).toBe(true);
    expect(w.blueCount).toBe(2);
  });

  it('正前方无目标也照常向前发射，射程外箭矢自动回收', () => {
    const w = bareWorld();
    w.spawnBlue(1, 0, 0);
    pinBlue(w, 0, 0, 40);
    expect(w.arrowCount).toBeGreaterThan(0);
    for (let a = 0; a < w.arrowCount; a++) expect(w.vx[a]).toBe(0);
    w.config.archer.fireInterval = 9999;
    w.bcool.fill(9999);
    pinBlue(w, 0, 0, Math.ceil((w.config.archer.range / w.config.arrow.speed) * 60) + 60);
    expect(w.arrowCount).toBe(0);
  });

  it('近处石柱未碎前完全挡住后方石柱，碎裂后火线贯通且箭矢命中单目标即消失', () => {
    const w = bareWorld();
    w.spawnBlue(1, 0, 0);
    w.pillars.push(
      { id: 1, x: 0, z: 6, width: 3, depth: 1, hp: 3, maxHp: 3, alive: true },
      { id: 2, x: 0, z: 12, width: 3, depth: 1, hp: 5, maxHp: 5, alive: true },
    );
    let sawBreak = false;
    for (let t = 0; t < 180; t++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.tick(DT, { dx: 0, dz: 0 });
      for (const ev of w.drainEvents()) if (ev.type === 'pillarBreak') sawBreak = true;
      if (w.pillars[0].alive) {
        expect(w.pillars[1].hp).toBe(5);
      }
    }
    expect(sawBreak).toBe(true);
    expect(w.pillars[0].alive).toBe(false);
    expect(w.pillars[1].hp).toBeLessThan(5);
  });
});

describe('武器乘区基础接口', () => {
  it('weaponStreamCount 按等级解锁平行箭流数并封顶', () => {
    const w = bareWorld();
    const cfg = w.config;
    expect(weaponStreamCount(0, cfg)).toBe(1);
    expect(weaponStreamCount(2, cfg)).toBe(1);
    expect(weaponStreamCount(3, cfg)).toBe(2);
    expect(weaponStreamCount(6, cfg)).toBe(3);
    expect(weaponStreamCount(999, cfg)).toBe(cfg.weapon.maxStreams);
  });

  it('蓝兵武器等级与兵阶影响发射箭的 admg 伤害快照', () => {
    const w = bareWorld();
    w.weaponLevel = 4;
    w.spawnBlue(1, 0, 0);
    w.btier[0] = 2;
    w.bcool[0] = 0;
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.arrowCount).toBeGreaterThan(0);
    const expected =
      w.config.archer.damage * w.config.tier.mergeK ** 1 * w.config.weapon.damageMul ** 4;
    expect(w.admg[0]).toBeCloseTo(expected, 6);
  });
});
