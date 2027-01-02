import { describe, expect, it } from 'vitest';
import type { SegmentDef } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function makeSegment(index: number, zStart: number, hp = 500, escort = 0): SegmentDef {
  const bossTriggerZ = zStart + 30;
  return {
    kind: 'boss',
    index,
    zStart,
    endZ: bossTriggerZ,
    bossTriggerZ,
    playerHoldZ: bossTriggerZ,
    gates: [
      {
        id: index * 100 + 1,
        x: 5,
        z: zStart + 8,
        kind: 'unit',
        op: 'add',
        value: 3,
        color: 'blue',
      },
    ],
    pillars: [],
    mobs: [
      {
        id: index * 100 + 2,
        cx: 0,
        cz: zStart + 14,
        count: 4,
        cols: 2,
        spacing: 0.6,
        activationRange: 20,
      },
    ],
    bosses: [{ kind: 'hammer', x: 0, z: bossTriggerZ + 14, hp, escort, reinforceBudget: 0 }],
    slamDamage: 12,
  };
}

function segWorld(segments: SegmentDef[], mutate?: Parameters<typeof makeTestConfig>[0]) {
  return new World(
    makeTestLevel({
      segments,
      anchorStart: { x: 0, z: segments[0] ? segments[0].zStart + 2 : 2 },
      initialBlue: 10,
    }),
    31,
    makeTestConfig((c) => {
      c.squad.followSpeed = 0;
      c.red.speed = 0;
      if (mutate) mutate(c);
    }),
  );
}

describe('Boss 缠斗状态机与纯横向躲锤', () => {
  it('Boss approach 逼近至触发距离内进入 windup 且锁定玩家脚下', () => {
    const w = segWorld([]);
    w.blueCount = 0;
    w.anchorX = 0;
    w.anchorZ = 0;
    w.spawnBlue(5, 0, 0);
    const boss = w.spawnBoss(0, 20, 1000, 1, 12);

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 60 * 5 && boss.state === 'approach'; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('windup');
    expect(Math.abs(boss.z - w.anchorZ)).toBeLessThanOrEqual(w.config.boss.slamTriggerDist + 1e-3);
    expect(boss.lockX).toBeCloseTo(w.anchorX, 5);
    expect(boss.lockZ).toBeCloseTo(w.anchorZ, 5);
  });

  it('纯横向移动即可跑出红圈且锤击对圈内高血量兵造成真实伤害而非无条件秒杀', () => {
    const w = segWorld([]);
    w.blueCount = 0;
    w.anchorX = 0;
    w.anchorZ = 0;
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.btier[1] = 3; // 高阶兵 36 血
    w.bx[1] = 0.4;
    w.bz[1] = 0;
    w.bhp[1] = w.config.archer.hp * w.config.tier.mergeK ** 2;
    const boss = w.spawnBoss(0, 4, 5000, 1, 12);

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 30 && boss.state !== 'windup'; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('windup');
    // 玩家横向往左（+X）逃跑，两兵初始都近圈，Lv1 兵跑掉，Lv3 兵被人为留在圈内检验血量
    for (let t = 0; t < Math.ceil(w.config.boss.windup * 60) + 5; t++) {
      w.bx[1] = boss.lockX + 0.3; // 固定 Lv3 兵在圈内
      w.bz[1] = boss.lockZ;
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 14 / 60, dz: 0 });
      w.drainEvents();
    }
    expect(w.blueCount).toBe(1);
    expect(w.btier[0]).toBe(3);
    expect(w.bhp[0]).toBeCloseTo(w.config.archer.hp * w.config.tier.mergeK ** 2 - 12, 3);
  });

  it('站在路缘被锁红圈时仍可靠纯横移逃出（左右两侧均测）', () => {
    for (const side of [1, -1]) {
      const w = segWorld([], (c) => {
        c.controls.autoAdvance = false;
      });
      w.blueCount = 0;
      const lx = side > 0 ? -8.8 : 8.8;
      w.anchorX = lx;
      w.anchorZ = 0;
      w.spawnBlue(1, lx, 0);
      w.bx[0] = lx;
      w.bz[0] = 0;
      const boss = w.spawnBoss(lx, 2, 9999, 1, 12);
      boss.state = 'windup';
      boss.timer = w.config.boss.windup;
      boss.lockX = lx;
      boss.lockZ = 0;
      const dir = side > 0 ? 1 : -1; // 朝路内侧移动（远离所在路缘）
      const maxTicks = Math.ceil(w.config.boss.windup * 60) - 1;
      let escaped = false;
      for (let t = 0; t < maxTicks; t++) {
        while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
        w.tick(DT, { dx: (dir * w.config.controls.moveSpeed) / 60, dz: 0 });
        if (Math.abs(w.anchorX - boss.lockX) > w.config.boss.slamRadius) escaped = true;
      }
      expect(escaped).toBe(true);
    }
  });
});

describe('segments.ts 分段里程推进与关卡胜负', () => {
  it('到达触发里程才生成 Boss 并钳制停线，不提前生成第 2 段 Boss', () => {
    const w = segWorld([makeSegment(1, 0, 100000), makeSegment(2, 130, 100000)]);
    expect(w.bosses.length).toBe(0); // 构造时未提前摆 Boss
    expect(w.gates.length).toBe(1); // 仅第 1 段门已实例化
    w.bosses.length = 0;
    const s1 = w.level.segments[0];
    w.anchorZ = s1.bossTriggerZ + 5; // 模拟前推越过触发线
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(1);
    expect(w.bosses[0].hp).toBe(100000);
    expect(w.segmentPhase).toBe('boss');

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 120; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.anchorZ).toBeLessThanOrEqual(s1.playerHoldZ + 1e-6);
    expect(w.bosses.length).toBe(1);
  });

  it('非关底 Boss 死亡清残兵进间歇并推进下一段；末段 Boss 死亡立即胜利清场', () => {
    const segs = [makeSegment(1, 0, 100000), makeSegment(2, 130, 100000)];
    const w = segWorld(segs, (c) => {
      c.segment.intermissionSeconds = 0.5;
      c.archer.fireInterval = 9999;
      c.boss.speed = 0;
    });
    w.anchorZ = segs[0].bossTriggerZ + 1;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.segmentPhase).toBe('boss');
    expect(w.bosses.length).toBe(1);

    w.bosses[0].hp = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 }); // updateCombat 清死 Boss
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 }); // updateSegments 观察段 Boss 消失
    expect(w.bosses.length).toBe(0);
    expect(w.redCount).toBe(0); // 残余红兵被清理
    expect(w.bossesKilled).toBe(1);
    expect(w.segmentPhase).toBe('intermission');
    expect(w.anchorHoldZ).toBeNull();

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 60; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.currentSegment).toBe(2);
    expect(w.segmentPhase).toBe('approach');
    expect(w.gates.some((g) => g.alive && g.z > 130)).toBe(true);

    // 推进到第 2 段 Boss 并击杀
    w.anchorZ = segs[1].bossTriggerZ + 1;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.segmentPhase).toBe('boss');
    expect(w.bosses.length).toBe(1);
    w.bosses[0].hp = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.phase).toBe('victory');
    expect(w.bossesKilled).toBe(2);
    expect(w.redCount).toBe(0);
  });

  it('镜头后方旧门与石柱被回收，长跑不堆积', () => {
    const s = makeSegment(1, 0, 100000);
    s.gates.push({ id: 999, x: 8, z: 3, kind: 'unit', op: 'add', value: 1, color: 'blue' });
    s.pillars.push({ id: 998, x: -8, z: 2, width: 2, depth: 1, hp: 100 });
    const w = segWorld([s], (c) => {
      c.archer.fireInterval = 9999;
      c.segment.despawnBehind = 20;
    });
    w.bosses.length = 0;
    w.anchorZ = 80; // 远在 bossTriggerZ=30 之前/之后？直接设为 25 以下并手动关闭段生成干扰
    w.anchorZ = 10;
    w.level.segments[0].bossTriggerZ = 500; // 拉长本段测试清理
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.gates.some((g) => g.z === 3)).toBe(true);
    w.anchorZ = 60; // z=3 距锚点 57 > despawnBehind=20
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.gates.every((g) => g.z >= w.anchorZ - 20)).toBe(true);
    expect(w.pillars.every((p) => p.z >= w.anchorZ - 20)).toBe(true);
  });

  it('蓝兵全灭判负且不被同段胜利覆盖', () => {
    const w = segWorld([makeSegment(1, 0, 100000)]);
    w.blueCount = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.phase).toBe('defeat');
  });
});

describe('Boss 狂暴计时（杜绝无限拉锯平局）', () => {
  it('存活超过 enrageSeconds 后新一次举锤的前摇时间缩短为 windup * enrageWindupFactor', () => {
    const w = segWorld([], (c) => {
      c.controls.autoAdvance = false;
      c.boss.enrageSeconds = 10;
      c.boss.enrageWindupFactor = 0.5;
      c.archer.fireInterval = 9999;
    });
    w.blueCount = 0;
    w.spawnBlue(3, 0, 0);
    const boss = w.spawnBoss(0, 6, 999999, 1, 12);
    boss.state = 'recover';
    boss.timer = 0.01;
    boss.elapsed = 11; // 已超过狂暴阈值
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 }); // recover 结束回 approach
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 }); // approach 立即触发 windup
    expect(boss.state).toBe('windup');
    expect(boss.timer).toBeLessThanOrEqual(w.config.boss.windup * 0.5 + 1e-6);
  });

  it('未达狂暴阈值的 Boss 前摇仍为标准 windup', () => {
    const w = segWorld([], (c) => {
      c.controls.autoAdvance = false;
      c.archer.fireInterval = 9999;
    });
    w.blueCount = 0;
    w.spawnBlue(2, 0, 0);
    const boss = w.spawnBoss(0, 6, 999999, 1, 12);
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.state).toBe('windup');
    expect(boss.timer).toBeGreaterThan(w.config.boss.windup - 0.05);
  });
});

describe('Boss 硬直期横向追身', () => {
  it('recover 状态下 Boss 向 anchorX 横向靠拢，windup 期间横向保持不动', () => {
    const w = segWorld([], (c) => {
      c.controls.autoAdvance = false;
      c.archer.fireInterval = 9999;
    });
    w.blueCount = 0;
    w.anchorX = 5;
    w.spawnBlue(2, 5, 0);
    const boss = w.spawnBoss(0, 10, 9999, 1, 12);
    boss.state = 'recover';
    boss.timer = 1.0;

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 15; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.x).toBeGreaterThan(0.5);
    expect(boss.x).toBeLessThanOrEqual(5);

    boss.state = 'windup';
    boss.timer = 0.8;
    boss.lockX = w.anchorX;
    boss.lockZ = w.anchorZ;
    const xLocked = boss.x;
    w.anchorX = -4;

    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    for (let i = 0; i < 10; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(boss.x).toBeCloseTo(xLocked, 6);
  });
});

describe('Boss 战持续红兵增援压力', () => {
  it('配置了 reinforceBudget 的 Boss 按间隔在前方刷增援且受 redSlotCap 约束，默认 0 不刷', () => {
    const w = segWorld([], (c) => {
      c.controls.autoAdvance = false;
      c.archer.fireInterval = 9999;
      c.boss.reinforceInterval = 2.0;
    });
    w.blueCount = 0;
    w.spawnBlue(20, 0, 0);
    w.bmelee.fill(999);
    w.config.red.damageBase = 0;
    const boss = w.spawnBoss(0, 10, 999999, 1, 12);
    boss.state = 'recover';
    boss.timer = 100;
    boss.reinforceBudget = 20;
    boss.reinforceTimer = 0.05;
    const beforeRed = w.redCount;
    for (let t = 0; t < 6; t++) {
      w.bmelee.fill(999);
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.redCount).toBeGreaterThan(beforeRed);
    expect(w.redCount).toBeLessThanOrEqual(w.config.limits.redSlotCap);
    expect(boss.reinforceTimer).toBeGreaterThan(1.85);
    expect(boss.reinforceTimer).toBeLessThanOrEqual(2.0);

    const w0 = segWorld([], (c) => {
      c.controls.autoAdvance = false;
      c.archer.fireInterval = 9999;
      c.boss.reinforceInterval = 1.0;
    });
    const b0 = w0.spawnBoss(0, 10, 9999, 1, 12);
    b0.reinforceTimer = 0.01;
    w0.tick(DT, { dx: 0, dz: 0 });
    expect(w0.redCount).toBe(0);
  });
});
