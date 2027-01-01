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

  it('近距离贴偏石柱侧面时扇形仍与石柱相交，不会停射卡墙', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
    });
    w.pillars.push({ id: 77, x: 4.5, z: 12, width: 4.6, depth: 1.4, hp: 5, maxHp: 5, alive: true });
    w.spawnBlue(1, 3.6, 10.3);
    w.anchorX = 3.6;
    w.anchorZ = 10.3;
    w.bx[0] = 3.6;
    w.bz[0] = 10.3;
    w.bcool[0] = 0;
    for (let i = 0; i < 150; i++) {
      w.bx[0] = 3.6;
      w.bz[0] = 10.3;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.pillars[0].alive).toBe(false);
  });
});

describe('驻守红兵警戒与回防', () => {
  it('驻守红兵不越过警戒线追人，激活后追击不超过驻守纵深 leash', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.guardLeash = 6.5;
    });
    w.spawnBlue(30, 4.5, 4);
    w.spawnRedGroup(0, 15.5, 1, 1, 1, 7, false);
    const homeZ = w.rz[0];
    for (let i = 0; i < 120; i++) {
      w.bx[0] = 4.5;
      w.bz[0] = 4;
      w.tick(DT, { dx: 0, dz: 0 });
      w.bcool.fill(999); // 关闭射击干扰，纯测移动 AI
    }
    // 玩家锚点在警戒线 z = 15.5 - 7 = 8.5 之前，红兵驻守不动
    expect(w.rengaged[0]).toBe(0);
    // 玩家越过警戒线但退到很远处，红兵追击不越过 homeZ - guardLeash
    w.anchorZ = homeZ + 4;
    for (let i = 0; i < 120; i++) {
      w.anchorZ = homeZ + 4;
      w.bcool.fill(999);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.rengaged[0]).toBe(1);
    // 玩家瞬移到极远处，红兵不追出 leash 范围
    w.anchorZ = 0;
    for (let i = 0; i < 300; i++) {
      w.anchorZ = 0;
      w.bcool.fill(999);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.rz[0]).toBeGreaterThanOrEqual(homeZ - 6.5 - 0.2);
  });

  it('左路外侧蓝门列不在中路堵口警戒圈内，玩家吃外列安全不被中路偷袭', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.red.guardLeash = 5.5;
    });
    w.spawnBlue(1, 5.8, 10);
    w.spawnRedGroup(0, 15.5, 10, 5, 0.6, 4.8, false);
    for (let i = 0; i < 120; i++) {
      w.anchorX = 5.8;
      w.bx.fill(5.8, 0, w.blueCount);
      const z = 10 + ((i * 0.06) % 5);
      w.anchorZ = z;
      w.bz.fill(z, 0, w.blueCount);
      w.bcool.fill(999);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.rengaged[0]).toBe(0);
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

  it('200 蓝兵集火 Boss 时 getRecentDps 不封顶在 512/3 且与实际伤害增量吻合', () => {
    const w = bareWorld((c) => {
      c.squad.followSpeed = 0;
      c.boss.speed = 0;
    });
    const boss = w.spawnBoss(0, 15, 1_000_000, 1);
    w.spawnBlue(200, 0, 0);
    for (let i = 0; i < w.blueCount; i++) {
      w.bx[i] = (i % 20) * 0.4 - 4;
      w.bz[i] = -Math.floor(i / 20) * 0.4;
      w.bcool[i] = 0;
    }
    for (let i = 0; i < 60; i++) {
      for (let j = 0; j < w.blueCount; j++) {
        w.bx[j] = (j % 20) * 0.4 - 4;
        w.bz[j] = -Math.floor(j / 20) * 0.4;
      }
      w.tick(DT, { dx: 0, dz: 0 });
    }
    const b0 = boss.hp;
    for (let i = 0; i < 180; i++) {
      // 保持蓝兵位置不动以稳定集火
      for (let j = 0; j < w.blueCount; j++) {
        w.bx[j] = (j % 20) * 0.4 - 4;
        w.bz[j] = -Math.floor(j / 20) * 0.4;
      }
      w.tick(DT, { dx: 0, dz: 0 });
    }
    const expected = (b0 - boss.hp) / 3;
    expect(expected).toBeGreaterThan(200);
    expect(w.getRecentDps()).toBeGreaterThan(expected * 0.88);
    expect(w.getRecentDps()).toBeLessThan(expected * 1.12);
  });
});
