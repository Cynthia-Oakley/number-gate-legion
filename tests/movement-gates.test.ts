import { describe, expect, it } from 'vitest';
import { LEVEL_1 } from '../src/config/levels';
import { computeGateCount } from '../src/sim/systems/gates';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

describe('锚点移动与边界/石柱阻挡', () => {
  it('超大输入位移按 moveSpeed * dt 限速，连续推拉不越过桥面边界', () => {
    const cfg = makeTestConfig();
    const world = new World(makeTestLevel(), 1, cfg);
    world.bosses.length = 0;
    for (let i = 0; i < 10; i++) world.tick(DT, { dx: 100, dz: 0 });
    expect(world.anchorX).toBeLessThanOrEqual(cfg.controls.moveSpeed * DT * 10 + 1e-6);
    for (let i = 0; i < 300; i++) world.tick(DT, { dx: 100, dz: -100 });
    expect(world.anchorX).toBeLessThanOrEqual(world.level.bounds.maxX);
    expect(world.anchorX).toBeGreaterThanOrEqual(world.level.bounds.minX);
    expect(world.anchorZ).toBeGreaterThanOrEqual(world.level.bounds.minZ);
  });

  it('完好石柱阻挡锚点穿墙，破柱后可推进通过', () => {
    const world = new World(
      makeTestLevel({
        pillars: [{ id: 1, x: 0, z: 5, width: 4.6, depth: 1.4, hp: 10000 }],
      }),
    );
    world.bosses.length = 0;
    for (let i = 0; i < 120; i++) world.tick(DT, { dx: 0, dz: 20 });
    const minZ = 5 - 1.4 / 2 - world.config.collision.anchorRadius;
    expect(world.anchorZ).toBeLessThanOrEqual(minZ + 1e-4);
    world.pillars[0].alive = false;
    for (let i = 0; i < 60; i++) world.tick(DT, { dx: 0, dz: 20 });
    expect(world.anchorZ).toBeGreaterThan(6);
  });
});

it('锚点 Z 只受关卡 maxAnchorZ 与石柱约束（无相对 Boss 的隐形空气墙）', () => {
  const world = new World(
    makeTestLevel({
      bounds: { minX: -7, maxX: 7, minZ: 0, maxAnchorZ: 135 },
      firstBoss: { x: 0, z: 20, hp: 999999, escort: 0 },
    }),
    4,
    makeTestConfig((c) => {
      c.boss.speed = 0; // Boss 停在 z=20 不动
      c.archer.fireInterval = 9999;
    }),
  );
  for (let i = 0; i < 300; i++) world.tick(DT, { dx: 0, dz: 100 });
  expect(world.anchorZ).toBeGreaterThan(20 + 20); // 越过旧隐形墙 34，且无穿帮
  expect(world.anchorZ).toBeLessThanOrEqual(135);
});

describe('数字门运算与单次触发', () => {
  it('computeGateCount 支持加减乘、向下取整、全灭归零与上限截断', () => {
    expect(computeGateCount(7, 'mul', 2, 1500)).toBe(14);
    expect(computeGateCount(5, 'add', -3, 1500)).toBe(2);
    expect(computeGateCount(5, 'sub', 9, 1500)).toBe(0);
    expect(computeGateCount(1490, 'add', 99, 1500)).toBe(1500);
    expect(computeGateCount(3, 'mul', 1.4, 1500)).toBe(4);
  });

  it('队伍接触门后只触发一次，加兵生效且门被销毁', () => {
    const world = new World(
      makeTestLevel({ gates: [{ id: 1, x: 0, z: 0.5, op: 'add', value: 5, color: 'blue' }] }),
      7,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
      }),
    );
    world.bosses.length = 0;
    const before = world.blueCount;
    world.bx[0] = 0;
    world.bz[0] = 0.5;
    world.tick(DT, { dx: 0, dz: 0 });
    expect(world.blueCount).toBe(before + 5);
    expect(world.gates[0].alive).toBe(false);
    for (let i = 0; i < 10; i++) world.tick(DT, { dx: 0, dz: 0 });
    expect(world.blueCount).toBe(before + 5);
  });

  it('同一 tick 多名蓝兵踩同一扇门只加一次', () => {
    const world = new World(
      makeTestLevel({ gates: [{ id: 1, x: 0, z: 0, op: 'add', value: 10, color: 'blue' }] }),
      7,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
      }),
    );
    world.bosses.length = 0;
    world.spawnBlue(1);
    const initial = world.blueCount;
    world.bx[0] = 0;
    world.bz[0] = 0;
    world.bx[1] = 0.2;
    world.bz[1] = 0.1;
    world.tick(DT, { dx: 0, dz: 0 });
    expect(world.blueCount).toBe(initial + 10);
  });
});

describe('坐标朝向约定（屏幕左 = 世界 +X）', () => {
  it('左路 3 血小门与蓝 +1 门链在 +X（屏幕左），右路 799 墙与 +99 金门在 -X（屏幕右）', () => {
    const p3 = LEVEL_1.pillars.find((p) => p.hp === 3);
    const p799 = LEVEL_1.pillars.find((p) => p.hp === 799);
    const plusOne = LEVEL_1.gates.filter((g) => g.value === 1);
    const plus99 = LEVEL_1.gates.find((g) => g.value === 99);
    expect(p3?.x).toBeGreaterThan(0);
    expect(p799?.x).toBeLessThan(0);
    expect(plusOne.every((g) => g.x > 0)).toBe(true);
    expect(plus99?.x).toBeLessThan(0);
  });
});

describe('数字石柱封路完整性（防绕缝偷吃后方金门）', () => {
  it('799 石柱未破时，无论从正面还是贴桥边挤缝都无法吃到右路 +99 金门', () => {
    for (const tryX of [-4.5, -7.2, -1.0]) {
      const world = new World(
        LEVEL_1,
        77,
        makeTestConfig((c) => {
          c.archer.fireInterval = 9999; // 关闭射击保证 799 绝不被射碎
          c.red.speed = 0; // 隔离红兵攻击，纯测几何封路
          c.red.meleeRange = 0;
        }),
      );
      world.anchorX = tryX;
      world.anchorZ = 4;
      for (let i = 0; i < 400; i++) {
        const targetX = -4.5;
        const targetZ = 17;
        world.tick(DT, {
          dx: Math.max(-3, Math.min(3, (targetX - world.anchorX) * 0.3)),
          dz: Math.max(-3, Math.min(3, (targetZ - world.anchorZ) * 0.3)),
        });
      }
      const plus99 = world.gates.find((g) => g.value === 99);
      expect(plus99?.alive).toBe(true);
    }
  });
});
