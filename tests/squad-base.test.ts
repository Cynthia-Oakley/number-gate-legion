import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

describe('槽位血量、兵阶容器与新配置基础', () => {
  it('新配置启用槽位上限与可横移躲避的不等式', () => {
    const w = new World(makeTestLevel(), 1, makeTestConfig());
    expect(w.config.limits.blueSlotCap).toBe(160);
    expect(w.config.limits.redSlotCap).toBe(180);
    const halfWidth = (w.level.bounds.maxX - w.level.bounds.minX) / 2;
    expect(w.config.boss.slamRadius + 1.5).toBeLessThan(halfWidth);
  });

  it('蓝兵按 hp1 初始生命与 tier 1 生成，红兵带 rmaxhp 与 tier 1 生成', () => {
    const w = new World(makeTestLevel(), 1, makeTestConfig());
    w.bosses.length = 0;
    w.spawnBlue(5, 0, 0);
    for (let i = 0; i < 5; i++) {
      expect(w.btier[i]).toBe(1);
      expect(w.bhp[i]).toBe(w.config.archer.hp);
      expect(w.bmelee[i]).toBeGreaterThanOrEqual(0);
    }
    w.spawnRedGroup(0, 10, 3, 3, 1, 40, false);
    expect(w.redCount).toBe(3);
    for (let i = 0; i < w.redCount; i++) {
      expect(w.rtier[i]).toBe(1);
      expect(w.rhp[i]).toBe(w.config.red.baseHp);
      expect(w.rmaxhp[i]).toBe(w.config.red.baseHp);
    }
  });

  it('压缩函数同步压紧新增平行数组且顺序对应正确', () => {
    const w = new World(makeTestLevel(), 1, makeTestConfig());
    w.bosses.length = 0;
    w.blueCount = 0;
    w.spawnBlue(4, 0, 0);
    for (let i = 0; i < 4; i++) {
      w.btier[i] = i + 1;
      w.bhp[i] = (i + 1) * 10;
      w.bmelee[i] = i * 0.1;
      w.bcool[i] = i * 0.2;
    }
    const deadB = new Uint8Array(2000);
    deadB[1] = 1;
    deadB[2] = 1;
    w.compactBlues(deadB);
    expect(w.blueCount).toBe(2);
    expect(Array.from(w.btier.slice(0, 2))).toEqual([1, 4]);
    expect(Array.from(w.bhp.slice(0, 2))).toEqual([10, 40]);
    expect(w.bmelee[1]).toBeCloseTo(0.3, 5);
    expect(w.bcool[1]).toBeCloseTo(0.6, 5);

    w.spawnRedGroup(0, 10, 4, 2, 1, 40, true);
    for (let i = 0; i < w.redCount; i++) {
      w.rtier[i] = i + 1;
      w.rmaxhp[i] = (i + 1) * 100;
      w.rhp[i] = (i + 1) * 50;
    }
    const deadR = new Uint8Array(4000);
    deadR[0] = 1;
    deadR[2] = 1;
    w.compactReds(deadR);
    expect(w.redCount).toBe(2);
    expect(Array.from(w.rtier.slice(0, 2))).toEqual([2, 4]);
    expect(Array.from(w.rmaxhp.slice(0, 2))).toEqual([200, 400]);
    expect(Array.from(w.rhp.slice(0, 2))).toEqual([100, 200]);
    expect(w.ruid[0]).toBeGreaterThan(0);

    w.arrowCount = 3;
    w.ax[0] = 1;
    w.ax[1] = 2;
    w.ax[2] = 3;
    w.admg[0] = 10;
    w.admg[1] = 20;
    w.admg[2] = 30;
    w.vx[0] = 0;
    w.vx[1] = 0;
    w.vx[2] = 0;
    w.vz[0] = 45;
    w.vz[1] = 45;
    w.vz[2] = 45;
    w.age[0] = 0.1;
    w.age[1] = 0.2;
    w.age[2] = 0.3;
    const deadA = new Uint8Array(5000);
    deadA[1] = 1;
    w.compactArrows(deadA);
    expect(w.arrowCount).toBe(2);
    expect(Array.from(w.ax.slice(0, 2))).toEqual([1, 3]);
    expect(Array.from(w.admg.slice(0, 2))).toEqual([10, 30]);
  });

  it('关卡数据结构为 segments 数组且支持空段测试关运行 tick', () => {
    const level = makeTestLevel();
    expect(Array.isArray(level.segments)).toBe(true);
    const w = new World(level, 7, makeTestConfig());
    for (let i = 0; i < 10; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(Number.isFinite(w.anchorZ)).toBe(true);
  });
});
