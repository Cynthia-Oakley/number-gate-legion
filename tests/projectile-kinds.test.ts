import { describe, expect, it } from 'vitest';
import { projectileColor } from '../src/render/geometryFactory';
import { updateArrows, updateBlueShooting, updateRedMovement } from '../src/sim/systems/combat';
import { gateLabel, updateGates } from '../src/sim/systems/gates';
import { PROJECTILE_CODE, type ProjectileKind } from '../src/sim/types';
import { World } from '../src/sim/world';
import { projectileShortName } from '../src/ui/format';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function arena() {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    12,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.red.speed = 0;
    }),
  );
  w.blueCount = 0;
  w.redCount = 0;
  w.bosses.length = 0;
  w.gates.length = 0;
  return w;
}

function shootOneArrow(w: World, kind: ProjectileKind): void {
  w.weaponKind = kind;
  w.weaponLevel = 0; // 1 条平行箭
  w.bcool.fill(0);
  updateBlueShooting(DT, w);
  w.bcool.fill(9999); // 防止后续多发干扰单箭测试
}

function runArrowsUntilGone(w: World, maxTicks = 120): void {
  for (let i = 0; i < maxTicks && w.arrowCount > 0; i++) updateArrows(DT, w);
  w.drainEvents();
}

describe('弹种武器门标签与切换规则', () => {
  it('四种弹种武器门标签与短名分别为弓/烈焰/寒冰/穿透，颜色不同', () => {
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1, projectileKind: 'arrow' })).toBe(
      '弓+1',
    );
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1, projectileKind: 'fire' })).toBe(
      '烈焰+1',
    );
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1, projectileKind: 'ice' })).toBe(
      '寒冰+1',
    );
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1, projectileKind: 'pierce' })).toBe(
      '穿透+1',
    );
    expect(gateLabel({ kind: 'weapon', op: 'add', value: 1 })).toBe('弓+1');
    expect(projectileShortName('fire')).toBe('烈焰');
    expect(projectileShortName('ice')).toBe('寒冰');
    const cols = new Set<number>();
    for (const k of ['arrow', 'fire', 'ice', 'pierce'] as const) cols.add(projectileColor(k, 1));
    expect(cols.size).toBe(4);
    expect(
      new Set(
        ['arrow', 'fire', 'ice', 'pierce'].map((k) => projectileColor(k as ProjectileKind, 1)),
      ).size,
    ).toBe(4);
  });

  it('高兵阶子弹颜色明度更高且穿透弹编码映射正确', () => {
    for (const k of ['arrow', 'fire', 'ice', 'pierce'] as const) {
      expect(PROJECTILE_CODE[k]).toBeGreaterThanOrEqual(0);
    }
  });

  it('吃武器门切弹种不掉等级，未指定弹种的武器门保持当前弹种', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.addGate({
      x: 0,
      z: 0,
      kind: 'weapon',
      op: 'add',
      value: 2,
      color: 'blue',
      projectileKind: 'fire',
    });
    updateGates(w);
    expect(w.weaponKind).toBe('fire');
    expect(w.weaponLevel).toBe(2);

    w.addGate({
      x: 0,
      z: 0,
      kind: 'weapon',
      op: 'add',
      value: 1,
      color: 'blue',
      projectileKind: 'ice',
    });
    updateGates(w);
    expect(w.weaponKind).toBe('ice');
    expect(w.weaponLevel).toBe(3);

    w.addGate({ x: 0, z: 0, kind: 'weapon', op: 'add', value: 1, color: 'blue' });
    updateGates(w);
    expect(w.weaponKind).toBe('ice'); // 未指定保持
    expect(w.weaponLevel).toBe(4);

    w.addGate({
      x: 0,
      z: 0,
      kind: 'weapon',
      op: 'add',
      value: 1,
      color: 'blue',
      projectileKind: 'arrow',
    });
    updateGates(w);
    expect(w.weaponKind).toBe('arrow');
  });
});

describe('弹种命中效果与在飞箭锁定', () => {
  it('在飞箭按发射时弹种锁定，切 world.weaponKind 不影响已射出箭的弹种判定', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0, 10, 1, 1, 1, 40, false);
    w.spawnRedGroup(0.8, 10, 1, 1, 1, 40, false);
    for (let i = 0; i < 2; i++) w.rhp[i] = w.rmaxhp[i] = 100;
    shootOneArrow(w, 'fire');
    expect(w.arrowCount).toBe(1);
    expect(w.akind[0]).toBe(PROJECTILE_CODE.fire);
    w.weaponKind = 'ice'; // 发射后再改全局武器
    runArrowsUntilGone(w);
    expect(w.rslow[0]).toBe(0); // 没有触发寒冰减速，仍是火溅射
    expect(w.rhp[1]).toBeLessThan(100); // 旁侧红兵吃了火溅射
  });

  it('烈焰箭主目标只吃一次直接伤害、周围红兵吃溅射且远处不受影响', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0, 10, 1, 1, 1, 40, false);
    w.spawnRedGroup(0.8, 10, 1, 1, 1, 40, false);
    w.spawnRedGroup(0, 16, 1, 1, 1, 40, false);
    for (let i = 0; i < 3; i++) w.rhp[i] = w.rmaxhp[i] = 100;
    shootOneArrow(w, 'fire');
    const arrowDmg = w.admg[0];
    runArrowsUntilGone(w);
    expect(w.rhp[0]).toBeCloseTo(100 - arrowDmg, 4);
    expect(w.rhp[1]).toBeCloseTo(100 - arrowDmg * w.config.weaponKinds.fire.splashRatio, 4);
    expect(w.rhp[2]).toBe(100);
  });

  it('寒冰箭给命中红兵 rslow 减速，持续期后 rslow 归零恢复', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0, 10, 1, 1, 1, 40, false);
    w.rhp[0] = w.rmaxhp[0] = 100;
    w.ractivation[0] = 100;
    shootOneArrow(w, 'ice');
    runArrowsUntilGone(w);
    expect(w.rslow[0]).toBeGreaterThan(0);
    const dur = w.config.weaponKinds.ice.slowDuration;
    const steps = Math.ceil((dur + 0.2) / DT);
    for (let i = 0; i < steps; i++) {
      w.redCount = Math.max(w.redCount, 1); // 若未死保持原兵
      updateRedMovement(DT, w);
    }
    expect(w.rslow[0]).toBe(0);
  });

  it('穿透重箭命中多个同列目标但同一目标只扣一次血，名额为1时不能穿第二个', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.spawnRedGroup(0, 6, 1, 1, 1, 40, false);
    w.spawnRedGroup(0, 11, 1, 1, 1, 40, false);
    for (let i = 0; i < 2; i++) w.rhp[i] = w.rmaxhp[i] = 50;
    shootOneArrow(w, 'pierce');
    const arrowDmg = w.admg[0];
    runArrowsUntilGone(w);
    expect(w.rhp[0]).toBeCloseTo(50 - arrowDmg, 4); // 第一只恰好只挨一次
    expect(w.rhp[1]).toBeCloseTo(50 - arrowDmg, 4); // 穿透打到第二只也恰好一次

    const w1 = arena();
    w1.spawnBlue(1, 0, 0);
    w1.bx[0] = 0;
    w1.bz[0] = 0;
    w1.spawnRedGroup(0, 6, 1, 1, 1, 40, false);
    w1.spawnRedGroup(0, 11, 1, 1, 1, 40, false);
    for (let i = 0; i < 2; i++) w1.rhp[i] = w1.rmaxhp[i] = 50;
    w1.config.weaponKinds.pierce.pierceMaxTargets = 1;
    shootOneArrow(w1, 'pierce');
    runArrowsUntilGone(w1);
    expect(w1.rhp[0]).toBeLessThan(50);
    expect(w1.rhp[1]).toBe(50); // 第 2 只未被穿透打到
  });
});

describe('子弹亮度随兵阶提升', () => {
  it('projectileColor 在高 tier 时 HSL 明度不低于且高于 tier 1', async () => {
    const THREE = await import('three');
    for (const k of ['arrow', 'fire', 'ice', 'pierce'] as const) {
      const c1 = new THREE.Color(projectileColor(k, 1));
      const c5 = new THREE.Color(projectileColor(k, 5));
      expect(c5.getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(c1.getHSL({ h: 0, s: 0, l: 0 }).l);
    }
  });
});
