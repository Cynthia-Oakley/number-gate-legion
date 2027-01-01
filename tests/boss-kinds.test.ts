import { describe, expect, it } from 'vitest';
import { updateBosses } from '../src/sim/systems/boss';
import type { BossKind, SegmentDef } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function bossArena(mutate?: Parameters<typeof makeTestConfig>[0]) {
  const w = new World(
    makeTestLevel({ initialBlue: 0 }),
    44,
    makeTestConfig((c) => {
      c.controls.autoAdvance = false;
      c.squad.followSpeed = 20;
      c.archer.fireInterval = 9999; // 隔离蓝兵射击，纯测 Boss 招式
      c.red.speed = 0;
      if (mutate) mutate(c);
    }),
  );
  w.bosses.length = 0;
  w.blueCount = 0;
  return w;
}

describe('多 Boss 高压互斥令牌不变量', () => {
  it('10 种两两组合在 60 秒模拟内同时 windup/active 的 Boss 数恒 <=1 且总 Boss 数 <=2', () => {
    const kinds: BossKind[] = ['hammer', 'charger', 'burn', 'freeze', 'meteor'];
    for (let a = 0; a < kinds.length; a++) {
      for (let b = a + 1; b < kinds.length; b++) {
        const w = bossArena((c) => {
          c.boss.reinforceInterval = 999; // 隔离小兵干扰纯测 Boss 令牌
          c.boss.enrageSeconds = 5; // 也覆盖狂暴期
        });
        w.spawnBlue(40, 0, 0);
        w.spawnBoss(0, 14, 500000, 1, 20, 0, kinds[a], 0);
        w.spawnBoss(1.5, 16, 500000, 1, 20, 0, kinds[b], 0.7);
        for (let t = 0; t < 60 * 60; t++) {
          // 简单横向小摆动模拟玩家活动，让锚点处于可交战范围
          const dx = Math.sin(t * 0.02) * 0.15;
          w.tick(DT, { dx, dz: 0 });
          w.drainEvents();
          const busy = w.bosses.filter((x) => x.state === 'windup' || x.state === 'active').length;
          expect(busy).toBeLessThanOrEqual(1);
          expect(w.bosses.length).toBeLessThanOrEqual(2);
        }
      }
    }
  }, 20000);
});

describe('冲撞 Boss 纵向红道与脉冲', () => {
  it('玩家横移离开纵向冲锋道不被冲撞伤害，留在道内则被脉冲扣血，active 用三角波往返', () => {
    const runScenario = (dodge: boolean) => {
      const w = bossArena();
      w.spawnBlue(8, 0, 0);
      for (let i = 0; i < 8; i++) {
        w.bx[i] = 0;
        w.bz[i] = w.anchorZ;
      }
      const boss = w.spawnBoss(0, w.anchorZ + 12, 999999, 1, 20, 0, 'charger');
      let sawActive = false;
      const zs: number[] = [];
      for (let t = 0; t < 60 * 8 && w.phase === 'playing'; t++) {
        const inLane = boss.state === 'windup' || boss.state === 'active';
        const targetX = dodge ? (inLane ? (boss.lockX >= 2 ? -6 : 6) : w.anchorX) : boss.lockX;
        const dx = Math.max(
          -w.config.controls.moveSpeed * DT,
          Math.min(w.config.controls.moveSpeed * DT, targetX - w.anchorX),
        );
        w.tick(DT, { dx, dz: 0 });
        w.drainEvents();
        if (boss.state === 'active') {
          sawActive = true;
          zs.push(boss.z);
        }
      }
      return {
        hpSum: Array.from(w.bhp.slice(0, w.blueCount)).reduce((s, v) => s + v, 0),
        sawActive,
        zs,
        blueLeft: w.blueCount,
        lockX: boss.lockX,
      };
    };
    const dodged = runScenario(true);
    const stayed = runScenario(false);
    expect(dodged.sawActive).toBe(true);
    expect(dodged.zs.some((z) => z > dodged.zs[0] + 2)).toBe(true); // Boss 确实纵向冲出去过
    expect(dodged.hpSum).toBeGreaterThan(stayed.hpSum); // 躲开的人掉血更少
    expect(stayed.hpSum).toBeLessThan(8 * 4); // 留在道内确实吃到冲撞脉冲
  });

  it('大步长 dt=0.2 下 active 相位与脉冲正常推进不死循环', () => {
    const w = bossArena();
    w.anchorX = 6;
    w.spawnBlue(10, 6, w.anchorZ);
    const boss = w.spawnBoss(0, w.anchorZ + 10, 999999, 1, 20, 0, 'charger');
    boss.state = 'active';
    boss.timer = w.config.bossKinds.charger.activeDuration;
    boss.lockX = 0;
    boss.lockZ = w.anchorZ;
    for (let i = 0; i < 20 && boss.state === 'active'; i++) w.tick(0.2, { dx: 0, dz: 0 });
    expect(boss.state).not.toBe('active');
  });
});

describe('灼烧、冻结与弹幕落石技能产出对应地面区域', () => {
  it('burn Boss 施放后生成 burn 火池且总量不超覆盖上限；freeze Boss 施放后生成 freeze 冰面', () => {
    for (const kind of ['burn', 'freeze'] as const) {
      const w = bossArena();
      w.spawnBlue(20, 0, 0);
      const boss = w.spawnBoss(0, w.anchorZ + 10, 999999, 1, 20, 0, kind);
      for (let i = 0; i < 60 * 6 && w.hazards.filter((h) => h.kind === kind).length === 0; i++) {
        w.tick(DT, { dx: 0, dz: 0 });
        w.drainEvents();
      }
      expect(w.hazards.some((h) => h.kind === kind)).toBe(true);
      expect(w.hazards.length).toBeLessThanOrEqual(w.config.limits.maxHazards);
      expect(boss.kind).toBe(kind);
    }
  });

  it('meteor Boss 进入 active 连发波次落石并最终落地产生 meteorBurst 事件', () => {
    const w = bossArena((c) => {
      c.bossKinds.meteor.fallTime = 0.3;
    });
    w.spawnBlue(30, 0, 0);
    w.spawnBoss(0, w.anchorZ + 10, 999999, 1, 20, 0, 'meteor');
    let sawMeteorHazard = false;
    let sawBurst = false;
    for (let i = 0; i < 60 * 6; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      for (const e of w.drainEvents()) if (e.type === 'meteorBurst') sawBurst = true;
      if (w.hazards.some((h) => h.kind === 'meteor')) sawMeteorHazard = true;
    }
    expect(sawMeteorHazard).toBe(true);
    expect(sawBurst).toBe(true);
  });
});

describe('双 Boss 全部入列、延迟目标可打与真实击杀计数', () => {
  function makeDuoSegment(): SegmentDef {
    const bossTriggerZ = 30;
    return {
      kind: 'boss',
      endZ: bossTriggerZ,
      index: 1,
      zStart: 0,
      bossTriggerZ,
      playerHoldZ: bossTriggerZ,
      gates: [],
      pillars: [],
      mobs: [],
      slamDamage: 10,
      bosses: [
        { kind: 'hammer', x: 0, z: bossTriggerZ + 12, hp: 50, escort: 0, reinforceBudget: 0 },
        {
          kind: 'burn',
          x: 3,
          z: bossTriggerZ + 14,
          hp: 80,
          escort: 0,
          reinforceBudget: 0,
          initialDelay: 2.0,
        },
      ],
    };
  }

  it('触发段 Boss 即全部入列（2只），杀掉第一只不提前完成段，全灭后 bossesKilled===2 才完成', () => {
    const seg = makeDuoSegment();
    const w = new World(
      makeTestLevel({
        segments: [
          seg,
          {
            ...makeDuoSegment(),
            index: 2,
            zStart: 200,
            bossTriggerZ: 230,
            playerHoldZ: 230,
            endZ: 230,
          },
        ],
        initialBlue: 10,
      }),
      9,
      makeTestConfig((c) => {
        c.archer.fireInterval = 9999;
        c.red.speed = 0;
        c.segment.intermissionSeconds = 0.5;
      }),
    );
    expect(w.bosses.length).toBe(0); // 构造时只载入门柱，Boss 到触发线才生成
    w.anchorZ = seg.bossTriggerZ + 1;
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(2);
    expect(w.bosses[1].state).toBe('recover'); // 第二只 initialDelay 休眠期
    expect(w.bosses[1].timer).toBeGreaterThan(0);

    // 杀掉第一只
    w.bosses[0].hp = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(1);
    expect(w.bossesKilled).toBe(1);
    expect(w.segmentPhase).toBe('boss'); // 段未完成

    // 杀掉第二只
    w.bosses[0].hp = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(0);
    expect(w.bossesKilled).toBe(2);
    expect(w.segmentPhase).toBe('intermission');
  });

  describe('灼烧 Boss 独立恢复间隔降低出手频率', () => {
    it('burn Boss windup 结束后进入 recover 且计时使用 burn.recover 而非公共 recover', () => {
      const cfg = makeTestConfig();
      const w = new World(makeTestLevel({ initialBlue: 5 }), 11, cfg);
      w.blueCount = 5;
      const b = w.spawnBoss(0, w.anchorZ + 5, 5000, 1, 20, 0, 'burn');
      b.state = 'windup';
      b.timer = 0.01;
      updateBosses(0.02, w);
      expect(b.state).toBe('recover');
      expect(b.timer).toBeCloseTo(cfg.bossKinds.burn.recover, 4);
      expect(b.timer).toBeGreaterThan(cfg.boss.recover);
    });
  });
});
