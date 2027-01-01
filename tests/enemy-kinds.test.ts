import { describe, expect, it } from 'vitest';
import { updateArrows, updateMelee } from '../src/sim/systems/combat';
import { spawnEnemyShot } from '../src/sim/systems/enemyShots';
import { RED_KIND } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function arena(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    19,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.archer.fireInterval = 9999;
      if (mutate) mutate(c);
    }),
  );
  w.blueCount = 0;
  w.redCount = 0;
  w.bosses.length = 0;
  return w;
}

describe('盾兵挡箭与兵种近战倍率', () => {
  it('盾兵中箭受 arrowTakenMul 减伤但近战反击不减伤', () => {
    const runArrow = (kind: 0 | 1 | 2 | 3) => {
      const w = arena();
      w.spawnRedGroup(0, 10, 1, 1, 1, 40, true, kind);
      w.arrowCount = 1;
      w.ax[0] = 0;
      w.az[0] = 7;
      w.vx[0] = 0;
      w.vz[0] = 45;
      w.admg[0] = 2.2;
      const hp0 = w.rhp[0];
      for (let t = 0; t < 10; t++) updateArrows(DT, w);
      return hp0 - w.rhp[0];
    };
    const mLoss = runArrow(RED_KIND.melee);
    const sLoss = runArrow(RED_KIND.shield);
    expect(mLoss).toBeCloseTo(2.2, 5);
    expect(sLoss).toBeCloseTo(2.2 * wMul(), 4);

    // 近战反击不减伤
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bmelee[0] = 0;
    w.bhp[0] = 100;
    w.spawnRedGroup(0.3, 0, 1, 1, 1, 40, true, RED_KIND.shield);
    w.rcool[0] = 99;
    const hpBefore = w.rhp[0];
    updateMelee(DT, w);
    expect(hpBefore - w.rhp[0]).toBeCloseTo(w.config.red.blueMeleeBaseDamage, 5);
  });

  function wMul() {
    return arena().config.redKinds.shield.arrowTakenMul;
  }
});

describe('冲锋兵加速、寒冰减速与投矛兵远程行为', () => {
  it('激活的冲锋兵追踪速度快于普通兵，rslow 减速时移动变慢', () => {
    const measureDist = (kind: 0 | 1 | 2 | 3, slow: number) => {
      const w = arena((c) => {
        c.red.speed = 3;
      });
      w.spawnBlue(1, 0, 0);
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.bcool[0] = 999;
      w.bmelee[0] = 999;
      w.spawnRedGroup(4, 20, 1, 1, 1, 50, true, kind);
      w.rslow[0] = slow;
      const x0 = w.rx[0];
      const z0 = w.rz[0];
      for (let t = 0; t < 60; t++) w.tick(DT, { dx: 0, dz: 0 });
      return Math.hypot(w.rx[0] - x0, w.rz[0] - z0);
    };
    const m = measureDist(RED_KIND.melee, 0);
    const r = measureDist(RED_KIND.rusher, 0);
    const rSlow = measureDist(RED_KIND.rusher, 5);
    expect(r).toBeGreaterThan(m * 1.5);
    expect(rSlow).toBeLessThan(r * 0.6);
  });

  it('投矛兵保持距离且不近战出手，持续投出红色飞矛', () => {
    const w = arena((c) => {
      c.red.damageBase = 50; // 若近战出手蓝兵必掉大量血
      c.red.enemyShotDamageBase = 0; // 飞矛伤害设 0 隔离近战检测
    });
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 0.5;
    w.bz[1] = 0.2;
    w.spawnRedGroup(0, w.anchorZ + 14, 1, 1, 1, 50, true, RED_KIND.thrower);
    let maxShots = 0;
    for (let t = 0; t < 60 * 4; t++) {
      w.bcool.fill(999);
      w.bmelee.fill(999);
      w.tick(DT, { dx: 0, dz: 0 });
      if (w.enemyShotCount > maxShots) maxShots = w.enemyShotCount;
      w.drainEvents();
    }
    expect(maxShots).toBeGreaterThan(0);
    expect(w.bhp[0]).toBe(w.config.archer.hp); // 未被近战打出 50 伤害
    expect(w.bhp[1]).toBe(w.config.archer.hp);
    const dist = Math.hypot(w.rx[0] - w.anchorX, w.rz[0] - w.anchorZ);
    expect(dist).toBeGreaterThan(w.config.red.meleeRange * 2);
  });
});

describe('敌方投射物弹道、掩体与伤害结算', () => {
  it('红矛直线飞行：不挪位被击中掉 edmg，横移躲开不受伤且不污染 DPS', () => {
    const wHit = arena();
    wHit.spawnBlue(1, 0, 0);
    wHit.bx[0] = 0;
    wHit.bz[0] = 0;
    wHit.bhp[0] = 10;
    spawnEnemyShot(wHit, 0, 8, 0, -15, 3);
    for (let i = 0; i < 45; i++) wHit.tick(DT, { dx: 0, dz: 0 });
    expect(wHit.bhp[0]).toBeCloseTo(7, 5);
    expect(wHit.enemyShotCount).toBe(0);
    expect(wHit.getRecentDps()).toBe(0);

    const wDodge = arena();
    wDodge.spawnBlue(1, 0, 0);
    wDodge.bx[0] = 0;
    wDodge.bz[0] = 0;
    wDodge.bhp[0] = 10;
    spawnEnemyShot(wDodge, 0, 8, 0, -15, 3);
    for (let i = 0; i < 30; i++) {
      // 开局立即横向移动到 x=3 躲开红矛直线
      wDodge.tick(DT, { dx: 0.23, dz: 0 });
      wDodge.bx[0] = wDodge.anchorX; // 模拟步兵跟着锚点走（followSpeed 非 0 时自然跟随）
      wDodge.bz[0] = wDodge.anchorZ;
    }
    expect(wDodge.bhp[0]).toBe(10);
  });

  it('红矛被存活石柱挡住，蓝兵与石柱均不掉血', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bhp[0] = 10;
    w.pillars.push({ id: 77, x: 0, z: 4, width: 3, depth: 1, hp: 500, maxHp: 500, alive: true });
    spawnEnemyShot(w, 0, 8, 0, -15, 5);
    for (let i = 0; i < 60; i++) {
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.bhp[0]).toBe(10);
    expect(w.pillars[0].hp).toBe(500);
    expect(w.enemyShotCount).toBe(0);
  });
});
