import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import { maxRedHp, redKindKey } from '../src/sim/systems/squad';
import { RED_KIND } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

describe('v0.3.0 配置分区与兵种血量公式', () => {
  it('新配置分区存在且盾兵 hpMul 为正整数 2', () => {
    const cfg = makeTestConfig();
    expect(cfg.redKinds.shield.hpMul).toBe(2);
    expect(Number.isInteger(cfg.redKinds.shield.hpMul)).toBe(true);
    expect(cfg.bossKinds.charger.width).toBeGreaterThan(0);
    expect(cfg.weaponKinds.pierce.pierceMaxTargets).toBe(3);
    expect(cfg.limits.maxHazards).toBeGreaterThanOrEqual(16);
    expect(cfg.limits.maxEnemyShots).toBeGreaterThan(50);
  });

  it('maxRedHp 第三参 rkind 按 hpMul 放大，redKindKey 映射正确', () => {
    const cfg = makeTestConfig();
    expect(maxRedHp(2, cfg, RED_KIND.shield)).toBeCloseTo(2 * maxRedHp(2, cfg, RED_KIND.melee), 6);
    expect(redKindKey(RED_KIND.melee)).toBe('melee');
    expect(redKindKey(RED_KIND.shield)).toBe('shield');
    expect(redKindKey(RED_KIND.rusher)).toBe('rusher');
    expect(redKindKey(RED_KIND.thrower)).toBe('thrower');
  });
});

describe('World 新 SoA 容器与同步压缩', () => {
  it('rkind/rslow/akind/atier/apierce 在压缩时同步移动，敌方投射物池可压缩', () => {
    const w = new World(makeTestLevel({ initialBlue: 0 }), 3, makeTestConfig());
    w.bosses.length = 0;
    w.blueCount = 0;
    w.spawnRedGroup(0, 10, 4, 4, 1, 30, true);
    for (let i = 0; i < 4; i++) {
      w.rkind[i] = i % 4;
      w.rslow[i] = i * 0.5;
    }
    const deadR = new Uint8Array(4000);
    deadR[1] = 1;
    w.compactReds(deadR);
    expect(w.redCount).toBe(3);
    expect(Array.from(w.rkind.slice(0, 3))).toEqual([0, 2, 3]);
    expect(Array.from(w.rslow.slice(0, 3))).toEqual([0, 1.0, 1.5]);

    w.arrowCount = 3;
    for (let i = 0; i < 3; i++) {
      w.ax[i] = i;
      w.akind[i] = i;
      w.atier[i] = i + 1;
      w.apierce[i] = i * 2;
      w.admg[i] = 5;
    }
    const deadA = new Uint8Array(5000);
    deadA[1] = 1;
    w.compactArrows(deadA);
    expect(w.arrowCount).toBe(2);
    expect(Array.from(w.akind.slice(0, 2))).toEqual([0, 2]);
    expect(Array.from(w.atier.slice(0, 2))).toEqual([1, 3]);
    expect(Array.from(w.apierce.slice(0, 2))).toEqual([0, 4]);

    w.enemyShotCount = 3;
    w.ex[0] = 1;
    w.ex[1] = 2;
    w.ex[2] = 3;
    w.edmg[0] = 2;
    w.edmg[1] = 4;
    w.edmg[2] = 6;
    const deadE = new Uint8Array(1000);
    deadE[0] = 1;
    w.compactEnemyShots(deadE);
    expect(w.enemyShotCount).toBe(2);
    expect(Array.from(w.ex.slice(0, 2))).toEqual([2, 3]);
    expect(Array.from(w.edmg.slice(0, 2))).toEqual([4, 6]);
  });

  it('spawnBoss 支持 kind 与 initialDelay，clearCombatField 清三类池，World 存 curve/runMode', () => {
    const w = new World(makeTestLevel({ initialBlue: 2 }), 3, makeTestConfig());
    const boss = w.spawnBoss(0, 10, 100, 1, 10, 0, 'charger', 0.8);
    expect(boss.kind).toBe('charger');
    expect(boss.state).toBe('recover');
    expect(boss.timer).toBeCloseTo(0.8, 5);
    expect(boss.phaseCount).toBe(0);
    expect(w.runMode).toBe('levels');
    expect(w.curve).toEqual(LEVEL_CURVE);

    const wEndless = new World({ level: 1, runMode: 'endless', seed: 99 });
    expect(wEndless.runMode).toBe('endless');
    expect(wEndless.curve).toEqual(LEVEL_CURVE);

    w.enemyShotCount = 2;
    w.hazards.push({
      id: 1,
      kind: 'burn',
      x: 0,
      z: 5,
      radius: 2,
      remaining: 3,
      tickTimer: 0.5,
      damage: 2,
    });
    expect(w.stats.hazardLostPower).toBe(0);
    w.clearCombatField();
    expect(w.redCount).toBe(0);
    expect(w.enemyShotCount).toBe(0);
    expect(w.hazards.length).toBe(0);
  });
});
