import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import type { SegmentDef } from '../src/sim/types';
import { RED_KIND } from '../src/sim/types';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function supplySegment(index: number, zStart: number): SegmentDef {
  const endZ = zStart + 40;
  return {
    kind: 'supply',
    index,
    zStart,
    endZ,
    bossTriggerZ: endZ,
    playerHoldZ: endZ,
    gates: [
      {
        id: index * 100 + 1,
        x: 5,
        z: zStart + 12,
        kind: 'unit',
        op: 'add',
        value: 2,
        color: 'blue',
      },
    ],
    pillars: [],
    mobs: [],
    bosses: [],
    slamDamage: 0,
  };
}

function bossSegment(
  index: number,
  zStart: number,
  bosses: SegmentDef['bosses'],
  length = 60,
): SegmentDef {
  const trigger = zStart + length - 22;
  return {
    kind: 'boss',
    index,
    zStart,
    endZ: trigger,
    bossTriggerZ: trigger,
    playerHoldZ: trigger,
    gates: [
      {
        id: index * 100 + 1,
        x: 4,
        z: zStart + 12,
        kind: 'unit',
        op: 'add',
        value: 2,
        color: 'blue',
      },
    ],
    pillars: [],
    mobs: [],
    bosses,
    slamDamage: 0,
  };
}

function makeWorld(
  segments: SegmentDef[],
  runMode: 'levels' | 'endless' = 'levels',
  mutate?: Parameters<typeof makeTestConfig>[0],
): World {
  const cfg = makeTestConfig((c) => {
    c.controls.autoAdvanceSpeed = 20;
    c.segment.intermissionSeconds = 0.5;
    c.archer.fireInterval = 9999;
    c.boss.speed = 0;
    c.red.speed = 0;
    if (mutate) mutate(c);
  });
  return new World(
    {
      level: 1,
      runMode,
      seed: 77,
      curve: LEVEL_CURVE,
      config: cfg,
      levelConfig: makeTestLevel({ segments, initialBlue: 30, anchorStart: { x: 0, z: 2 } }),
    },
    undefined,
  );
}

describe('四类段状态机与跨段衔接', () => {
  it('supply 无 Boss 段到达 endZ 清空残余红兵/红矛/地面危害并进间歇，下一段门刷在玩家前方', () => {
    const s1 = supplySegment(1, 0);
    const s2 = supplySegment(2, 110);
    const w = makeWorld([s1, s2]);
    w.spawnRedGroup(7, 30, 4, 2, 0.6, 1, false);
    w.enemyShotCount = 1;
    w.hazards.push({
      id: 1,
      kind: 'burn',
      x: 0,
      z: 20,
      radius: 2,
      remaining: 10,
      tickTimer: 0.5,
      damage: 1,
    });

    let guard = 0;
    while (w.segmentPhase !== 'intermission' && guard++ < 600) {
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.segmentPhase).toBe('intermission');
    expect(w.phase).toBe('playing');
    expect(w.bosses.length).toBe(0);
    expect(w.redCount).toBe(0);
    expect(w.enemyShotCount).toBe(0);
    expect(w.hazards.length).toBe(0);

    guard = 0;
    while (w.currentSegment < 2 && guard++ < 600) {
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    const switchZ = w.anchorZ;
    expect(w.currentSegment).toBe(2);
    expect(w.segmentPhase).toBe('approach');
    const seg2Gates = w.gates.filter((g) => g.z >= s2.zStart);
    expect(seg2Gates.length).toBeGreaterThan(0);
    expect(Math.min(...seg2Gates.map((g) => g.z))).toBeGreaterThan(switchZ);
    expect(Math.min(...seg2Gates.map((g) => g.z))).toBeGreaterThan(switchZ - 1);
    for (let i = 0; i < 30; i++) {
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
      expect(w.currentSegment).toBe(2);
    }
  });

  it('双 Boss 段须全部歼灭才清场进间歇，关卡模式末段 Boss 全灭且蓝兵存活才胜利', () => {
    const s1 = bossSegment(1, 0, [
      { kind: 'hammer', x: 2, z: 45, hp: 500, escort: 0, reinforceBudget: 0 },
      { kind: 'burn', x: -3, z: 48, hp: 500, escort: 0, reinforceBudget: 0, initialDelay: 1.5 },
    ]);
    const s2 = bossSegment(2, 110, [
      { kind: 'charger', x: 0, z: 160, hp: 500, escort: 0, reinforceBudget: 0 },
    ]);
    const w = makeWorld([s1, s2], 'levels', (c) => {
      c.archer.fireInterval = 0.2;
      c.controls.autoAdvanceSpeed = 30;
    });
    w.anchorZ = s1.bossTriggerZ + 1;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.segmentPhase).toBe('boss');
    expect(w.bosses.length).toBe(2);

    w.bosses[0].hp = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(1);
    expect(w.segmentPhase).toBe('boss');
    expect(w.phase).toBe('playing');

    w.hazards.push({
      id: 2,
      kind: 'freeze',
      x: 0,
      z: w.anchorZ,
      radius: 2,
      remaining: 5,
      tickTimer: 0.5,
      damage: 0,
    });
    w.enemyShotCount = 2;
    w.bosses[0].hp = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(0);
    expect(w.segmentPhase).toBe('intermission');
    expect(w.hazards.length).toBe(0);
    expect(w.enemyShotCount).toBe(0);

    let guard = 0;
    while (w.currentSegment < 2 && guard++ < 300) {
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
    }
    expect(w.currentSegment).toBe(2);
    w.anchorZ = s2.bossTriggerZ + 1;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.bosses.length).toBe(1);
    w.bosses[0].hp = 0;
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.phase).toBe('victory');
  });

  it('无尽模式段永不判胜利，且超过初始段数时 ensureSegmentPlan 连续追加段计划不重复', () => {
    const s1 = bossSegment(1, 0, [
      { kind: 'hammer', x: 0, z: 45, hp: 100, escort: 0, reinforceBudget: 0 },
    ]);
    const s2 = bossSegment(2, 110, [
      { kind: 'hammer', x: 0, z: 155, hp: 100, escort: 0, reinforceBudget: 0 },
    ]);
    const w = makeWorld([s1, s2], 'endless', (c) => {
      c.archer.fireInterval = 0.05;
      c.controls.autoAdvanceSpeed = 60;
      c.segment.intermissionSeconds = 0.05;
    });
    expect(w.level.segments.length).toBe(2);
    const len = w.curve.endlessSegmentLength;
    let maxSegSeen = 1;
    for (let i = 0; i < 60 * 90 && w.currentSegment < 10; i++) {
      for (const b of w.bosses) b.hp = 0;
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(DT, { dx: 0, dz: 0 });
      maxSegSeen = Math.max(maxSegSeen, w.currentSegment);
      expect(w.phase).not.toBe('victory');
      if (w.phase !== 'playing') break;
    }
    expect(w.phase).toBe('playing');
    expect(maxSegSeen).toBeGreaterThanOrEqual(10);
    expect(w.level.segments.length).toBeGreaterThanOrEqual(maxSegSeen);
    const before = w.level.segments.length;
    const seg10 = w.ensureSegmentPlan(10);
    expect(seg10?.index).toBe(10);
    expect(seg10?.zStart).toBeCloseTo(9 * len, 5);
    expect(w.ensureSegmentPlan(10)).toBe(seg10);
    expect(w.level.segments.length).toBe(Math.max(before, 10));
    expect(w.ensureSegmentPlan(0)).toBeUndefined();
    expect(w.ensureSegmentPlan(-2)).toBeUndefined();
  });

  it('loadSegmentContent 按 MobGroupDef.rkind 生成对应兵种', () => {
    const seg = supplySegment(1, 0);
    seg.mobs.push({
      id: 999,
      cx: 3,
      cz: 20,
      count: 5,
      budget: 10,
      cols: 3,
      spacing: 0.7,
      activationRange: 20,
      rkind: RED_KIND.shield,
    });
    const w = makeWorld([seg]);
    expect(w.redCount).toBeGreaterThan(0);
    expect(w.redEquivalent).toBe(10);
    for (let i = 0; i < w.redCount; i++) expect(w.rkind[i]).toBe(RED_KIND.shield);
  });
});
