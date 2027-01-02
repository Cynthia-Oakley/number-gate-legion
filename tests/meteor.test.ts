import { describe, expect, it } from 'vitest';
import { addHazard, updateHazards } from '../src/sim/systems/hazards';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function meteorWorld(mutate?: Parameters<typeof makeTestConfig>[0]): World {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    88,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 0;
      c.archer.fireInterval = 9999;
      c.red.speed = 0;
      if (mutate) mutate(c);
    }),
  );
  w.bosses.length = 0;
  return w;
}

describe('落石 Boss 削弱：锁定轰炸中心、整数波数、同帧防爆叠', () => {
  it('一轮精确发射 waveCount 波、每波 perWave 颗，不因浮点边界多发一波', () => {
    const w = meteorWorld();
    const mc = w.config.bossKinds.meteor;
    w.spawnBlue(10, 0, w.anchorZ);
    const boss = w.spawnBoss(0, w.anchorZ + 10, 999_999, 1, 20, 0, 'meteor');
    const seenIds = new Set<number>();
    for (let i = 0; i < 60 * 10; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
      for (const h of w.hazards) if (h.kind === 'meteor') seenIds.add(h.id);
      if (boss.state === 'recover' && boss.timer > 1 && seenIds.size > 0) break;
    }
    expect(seenIds.size).toBe(mc.waveCount * mc.perWave);
  });

  it('落石横向围绕前摇锁定的 lockX 散布：出招后玩家大幅横移不再改变后续波次落点中心', () => {
    const w = meteorWorld();
    const mc = w.config.bossKinds.meteor;
    w.spawnBlue(10, 0, w.anchorZ);
    const boss = w.spawnBoss(0, w.anchorZ + 10, 999_999, 1, 20, 0, 'meteor');
    for (let i = 0; i < 60 * 10 && boss.state !== 'windup'; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
    }
    expect(boss.state).toBe('windup');
    const lockedX = boss.lockX;

    const rockXs: number[] = [];
    for (let i = 0; i < 60 * 6; i++) {
      w.anchorX = -7; // 锁定后玩家瞬移到道路另一端
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
      for (const h of w.hazards) {
        if (h.kind === 'meteor' && !rockXs.includes(h.x)) rockXs.push(h.x);
      }
      if (boss.state === 'recover' && i > 60 * 3) break;
    }
    expect(rockXs.length).toBe(mc.waveCount * mc.perWave);
    for (const x of rockXs) {
      expect(Math.abs(x - lockedX)).toBeLessThanOrEqual(mc.spreadX / 2 + 1e-4);
    }
  });

  it('同一帧爆炸的多颗重叠落石对同一蓝兵只结算一次最大伤害，且不重复计入损失统计', () => {
    const w = meteorWorld();
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    addHazard(w, {
      kind: 'meteor',
      x: 0,
      z: 0,
      radius: 2,
      remaining: 0.01,
      tickTimer: 0,
      damage: 1.5,
    });
    addHazard(w, {
      kind: 'meteor',
      x: 0.3,
      z: 0,
      radius: 2,
      remaining: 0.01,
      tickTimer: 0,
      damage: 1.5,
    });
    updateHazards(0.02, w);
    expect(w.blueCount).toBe(1);
    expect(w.bhp[0]).toBeCloseTo(4 - 1.5, 4);
    expect(w.stats.hazardLostCount).toBe(0);

    addHazard(w, {
      kind: 'meteor',
      x: 0,
      z: 0,
      radius: 2,
      remaining: 0.01,
      tickTimer: 0,
      damage: 5,
    });
    addHazard(w, {
      kind: 'meteor',
      x: 0.2,
      z: 0.1,
      radius: 2,
      remaining: 0.01,
      tickTimer: 0,
      damage: 5,
    });
    updateHazards(0.02, w);
    expect(w.blueCount).toBe(0);
    expect(w.stats.hazardLostCount).toBe(1);
  });

  it('危害物数量达 maxHazards 上限时不挤掉玩家要躲的灼烧火带，新落石拒绝新增且不卡死', () => {
    const w = meteorWorld((c) => {
      c.limits.maxHazards = 3;
    });
    const burnH = addHazard(w, {
      kind: 'burn',
      x: 6,
      z: 0,
      radius: 3,
      halfW: 3,
      halfD: 6,
      remaining: 5,
      warmup: 0,
      tickTimer: 0.5,
      damage: 2,
    });
    for (let i = 0; i < 5; i++) {
      addHazard(w, {
        kind: 'meteor',
        x: i,
        z: 0,
        radius: 1,
        remaining: 1,
        tickTimer: 0,
        damage: 1,
      });
    }
    expect(w.hazards.some((h) => h.id === burnH?.id)).toBe(true);
    expect(w.hazards.length).toBeLessThanOrEqual(3);
  });
});
