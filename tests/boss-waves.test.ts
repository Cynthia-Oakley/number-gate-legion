import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function run(world: World, seconds: number, collect?: string[]): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    world.tick(DT, { dx: 0, dz: 0 });
    if (collect) {
      for (const ev of world.drainEvents()) {
        collect.push(ev.type === 'gameOver' ? `gameOver:${ev.victory}` : ev.type);
      }
    }
  }
}

describe('Boss FSM 与前摇锁定', () => {
  it('距离触发 windup，0.9s 内移动落点锁定不变，圈外存活圈内死', () => {
    const w = new World(
      makeTestLevel(),
      21,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
        c.red.speed = 0;
      }),
    );
    w.bosses.length = 0;
    w.blueCount = 0;
    w.anchorX = 0;
    w.anchorZ = 0;
    w.spawnBlue(10, 0, 0);
    for (let i = 0; i < 5; i++) {
      w.bx[i] = 0.4 * i - 0.8;
      w.bz[i] = 0.2;
    }
    for (let i = 5; i < 10; i++) {
      const farX = w.config.boss.slamRadius + 2;
      w.bx[i] = i % 2 === 0 ? farX : -farX;
      w.bz[i] = (i - 5) * 0.3 - 0.6;
    }
    const boss = w.spawnBoss(0, 14, 403, 1);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('approach');
    boss.z = 3.5;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('windup');
    expect(boss.lockX).toBeCloseTo(0, 5);
    expect(boss.lockZ).toBeCloseTo(0, 5);

    for (let i = 0; i < 15; i++) w.tick(DT, { dx: 10, dz: 0 });
    expect(boss.lockX).toBeCloseTo(0, 5);
    expect(boss.lockZ).toBeCloseTo(0, 5);
    expect(w.anchorX).toBeGreaterThan(1);

    const types: string[] = [];
    const remainingSteps = Math.ceil((w.config.boss.windup + 0.15) / DT);
    for (let i = 0; i < remainingSteps; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      for (const ev of w.drainEvents()) types.push(ev.type);
    }
    expect(types).toContain('slam');
    expect(w.stats.slamLost).toBe(5);
    expect(w.blueCount).toBe(5);
    expect(boss.state === 'recover' || boss.state === 'approach').toBe(true);
  });

  it('前摇期间 Boss 被射死则取消未落地的锤击，站在原地的蓝兵不死', () => {
    const w = new World(
      makeTestLevel(),
      22,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
        c.archer.fireInterval = 0.3;
      }),
    );
    w.bosses.length = 0;
    w.blueCount = 0;
    w.anchorX = 0;
    w.anchorZ = 0;
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bx[1] = 0.2;
    w.bz[1] = 0.1;
    const boss = w.spawnBoss(0, 3.5, 100, 1);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('windup');
    boss.hp = 0.5;
    const types: string[] = [];
    run(w, w.config.boss.windup + 0.3, types);
    expect(types).toContain('bossDie');
    expect(types).not.toContain('slam');
    expect(w.blueCount).toBe(2);
    expect(w.bosses.length).toBe(0);
  });
});

describe('波次推进、补给门与胜负规则', () => {
  function waveWorld() {
    const w = new World(
      makeTestLevel({
        initialBlue: 10,
        anchorStart: { x: 0, z: 2 },
        firstBoss: { x: 0, z: 50, hp: 403, escort: 0 },
        waveEscort: [0, 0, 0],
        bossHpBase: 403,
        bossHpGrowth: 1.25,
        maxWaves: 3,
        waveSupplyOffsets: [
          [{ dx: -5, dz: 10, op: 'add', value: 5 }],
          [
            { dx: -5, dz: 10, op: 'add', value: 5 },
            { dx: 5, dz: 10, op: 'add', value: 5 },
            { dx: -2, dz: 15, op: 'add', value: 10 },
          ],
          [],
        ],
      }),
      31,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
        c.red.speed = 0;
        c.boss.speed = 0;
        c.archer.fireInterval = 999;
      }),
    );
    return w;
  }

  it('Boss 死且残余红兵 <= 阈值时清除残兵进入间歇，1.5s 后出第 2 波 Boss(504) 与补给门', () => {
    const w = waveWorld();
    w.spawnRedGroup(0, 70, 6, 3, 1, 45, true);
    expect(w.redCount).toBe(6);
    w.bosses[0].hp = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.waveState).toBe('intermission');
    expect(w.redCount).toBe(0);

    run(w, 1.7);
    expect(w.wave).toBe(2);
    expect(w.waveState).toBe('active');
    expect(w.bosses.length).toBe(1);
    expect(w.bosses[0].hp).toBe(504);
    const supplyGates = w.gates.filter((g) => g.alive);
    expect(supplyGates.length).toBe(3);
    const expectedCount = supplyGates.length;

    for (let i = 0; i < supplyGates.length; i++) {
      const g = supplyGates[i];
      w.bx[0] = g.x;
      w.bz[0] = g.z;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.gates.filter((g) => g.alive).length).toBe(0);
    for (let i = 0; i < 120; i++) {
      // 远离门位置防止原位重放
      w.bx[0] = 6.5;
      w.bz[0] = 0;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.gates.filter((g) => g.alive).length).toBeLessThanOrEqual(expectedCount - 3);
    expect(w.gates.filter((g) => g.alive).length).toBe(0);
  });

  it('击败第 3 波 Boss 立即胜利，残余红兵清场且结束后模拟冻结', () => {
    const w = waveWorld();
    // 快速过第 1、2 波
    w.bosses[0].hp = 0;
    run(w, 2.0);
    expect(w.wave).toBe(2);
    w.bosses[0].hp = 0;
    run(w, 2.0);
    expect(w.wave).toBe(3);
    expect(w.bosses.length).toBe(1);

    w.spawnRedGroup(0, 90, 20, 5, 1, 45, false);
    const types: string[] = [];
    w.bosses[0].hp = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    for (const ev of w.drainEvents())
      types.push(ev.type === 'gameOver' ? `gameOver:${ev.victory}` : ev.type);
    expect(w.phase).toBe('victory');
    expect(types).toContain('gameOver:true');
    expect(w.redCount).toBe(0);

    const t = w.time;
    const b = w.blueCount;
    const ax = w.anchorX;
    run(w, 2);
    expect(w.time).toBe(t);
    expect(w.blueCount).toBe(b);
    expect(w.anchorX).toBe(ax);
  });

  it('全灭判负幂等且只发一次 gameOver，同归于尽算输', () => {
    const w = waveWorld();
    w.blueCount = 0;
    w.bosses[0].hp = 0;
    const types: string[] = [];
    run(w, 0.5, types);
    expect(w.phase).toBe('defeat');
    expect(types.filter((t) => t === 'gameOver:false').length).toBe(1);
    expect(types).not.toContain('gameOver:true');
  });

  it('Boss 追击时不会穿过完好的石柱', () => {
    const w = new World(
      makeTestLevel({
        pillars: [{ id: 9, x: 0, z: 8, width: 6, depth: 1.2, hp: 99999 }],
      }),
      33,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
      }),
    );
    w.bosses.length = 0;
    w.blueCount = 0;
    w.anchorX = 0;
    w.anchorZ = 0;
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    const boss = w.spawnBoss(0, 14, 999, 1);
    boss.z = 8.2;
    for (let i = 0; i < 30; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.z).toBeGreaterThanOrEqual(8 + 0.6 + w.config.boss.bodyRadius - 1e-3);
  });

  it('地图常驻驻守红兵不影响波次推进：Boss 死后即使还剩 40 只驻守兵也照样开下一波', () => {
    const w = new World(
      makeTestLevel({
        initialBlue: 10,
        maxWaves: 3,
        mobGroups: [
          { id: 1, cx: 0, cz: 20, count: 40, cols: 8, spacing: 0.55, activationRange: 4.8 },
        ],
        firstBoss: { x: 0, z: 50, hp: 403, escort: 0 },
        waveEscort: [0, 0, 0],
      }),
      41,
      makeTestConfig((c) => {
        c.squad.followSpeed = 0;
        c.red.speed = 0;
        c.boss.speed = 0;
        c.archer.fireInterval = 999;
      }),
    );
    expect(w.redCount).toBe(40); // 40 只全是驻守红兵
    w.bosses[0].hp = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.waveState).toBe('intermission');
    expect(w.redCount).toBe(40); // 驻守兵不被当作波次残兵强制清掉
    run(w, 1.7);
    expect(w.wave).toBe(2);
    expect(w.bosses.length).toBe(1);
  });
});
