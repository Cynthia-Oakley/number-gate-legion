import { describe, expect, it } from 'vitest';
import { adaptBossHp } from '../src/sim/levelGen';
import { updateBosses } from '../src/sim/systems/boss';
import { spawnSegmentBosses } from '../src/sim/systems/segments';
import type { SegmentDef } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

function makeSeg(bossHp: number, expectedDps?: number): SegmentDef {
  return {
    kind: 'boss',
    index: 1,
    zStart: 0,
    endZ: 100,
    bossTriggerZ: 100,
    playerHoldZ: 100,
    gates: [],
    pillars: [],
    mobs: [],
    slamDamage: 12,
    expectedDps,
    bosses: [{ kind: 'hammer', x: 0, z: 112, hp: bossHp, escort: 0, reinforceBudget: 0 }],
  };
}

describe('Boss 血量有限幅软校准与虚弱输出窗口', () => {
  it('adaptBossHp 按 (currentDps/expectedDps)^alpha 缩放并夹在上下限内，对 0 或异常输入安全', () => {
    const bossCfg = makeTestConfig((c) => {
      c.boss.hpAdaptAlpha = 0.5;
      c.boss.hpAdaptMinFactor = 0.7;
      c.boss.hpAdaptMaxFactor = 5;
    }).boss;
    expect(adaptBossHp(1000, 2000, 1000, bossCfg)).toBe(Math.round(1000 * 2 ** 0.5));
    expect(adaptBossHp(1000, 0, 1000, bossCfg)).toBe(700);
    expect(adaptBossHp(1000, 1e15, 1, bossCfg)).toBe(5000);
    expect(adaptBossHp(1000, Number.NaN, 1000, bossCfg)).toBe(1000);
    expect(adaptBossHp(1000, 500, 0, bossCfg)).toBe(1000);
  });

  it('spawnSegmentBosses 按入场实时理论 DPS 对 Boss HP 做有限校准（战力高血厚、战力低血薄、缺省不缩放）', () => {
    const w = new World(makeTestLevel({ initialBlue: 0 }), 31, makeTestConfig());
    w.spawnBlue(30, 0, 0);
    const baseDps = w.getTheoreticalDps();
    expect(baseDps).toBeGreaterThan(0);

    spawnSegmentBosses(w, makeSeg(1000, baseDps));
    expect(w.bosses[0].hp).toBe(1000);
    expect(w.bosses[0].maxHp).toBe(1000);

    w.bosses.length = 0;
    w.weaponLevel = 12; // 武器倍率与箭流数大涨 -> DPS 远超基准
    const strongDps = w.getTheoreticalDps();
    expect(strongDps).toBeGreaterThan(baseDps);
    spawnSegmentBosses(w, makeSeg(1000, baseDps));
    expect(w.bosses[0].hp).toBeGreaterThan(1000);
    expect(w.bosses[0].hp).toBeLessThanOrEqual(
      Math.round(1000 * w.config.boss.hpAdaptMaxFactor),
    );

    w.bosses.length = 0;
    spawnSegmentBosses(w, makeSeg(1000)); // 手写测试段未提供 expectedDps -> 保持原血量
    expect(w.bosses[0].hp).toBe(1000);
  });

  it('spawnBoss 初始 hasActed 为 false，完成前摇进入恢复/技能期后置为 true；初始延迟 recover 不算虚弱', () => {
    const w = new World(makeTestLevel({ initialBlue: 10 }), 32, makeTestConfig());
    const b = w.spawnBoss(0, w.anchorZ + 10, 5000, 1, 20, 0, 'hammer');
    expect(b.hasActed).toBe(false);
    b.state = 'windup';
    b.timer = 0.01;
    updateBosses(0.02, w);
    expect(b.state).toBe('recover');
    expect(b.hasActed).toBe(true);
  });

  it('箭对出招后虚弱 recover Boss 造成 recoverDamageMul 倍伤害，初始延迟 recover 与 windup 无加成', () => {
    const runWith = (state: 'recover' | 'windup', hasActed: boolean, mul: number) => {
      const w = new World(
        makeTestLevel({ initialBlue: 4 }),
        33,
        makeTestConfig((c) => {
          c.boss.recoverDamageMul = mul;
          c.red.speed = 0;
          c.boss.speed = 0;
          c.boss.chaseXSpeed = 0;
          c.controls.autoAdvance = false;
          c.squad.followSpeed = 0;
        }),
      );
      w.bosses.length = 0;
      const boss = w.spawnBoss(0, w.anchorZ + 10, 1_000_000, 1, 20, 0, 'hammer');
      boss.state = state;
      boss.timer = 999;
      boss.hasActed = hasActed;
      for (let i = 0; i < w.blueCount; i++) {
        w.bx[i] = (i - (w.blueCount - 1) / 2) * 0.3;
        w.bz[i] = w.anchorZ;
        w.bcool[i] = 0.1;
      }
      const hp0 = boss.hp;
      for (let i = 0; i < 60; i++) {
        boss.x = 0;
        boss.z = w.anchorZ + 10;
        boss.timer = 999;
        boss.state = state;
        boss.hasActed = hasActed;
        w.tick(1 / 60, { dx: 0, dz: 0 });
        w.drainEvents();
      }
      return hp0 - boss.hp;
    };

    const baseWindup = runWith('windup', false, 1.5);
    const baseRecoverNoAct = runWith('recover', false, 1.5);
    const exposed = runWith('recover', true, 1.5);
    expect(baseWindup).toBeGreaterThan(0);
    expect(baseRecoverNoAct).toBeCloseTo(baseWindup, 4);
    expect(exposed).toBeCloseTo(baseWindup * 1.5, 2);
  });
});
