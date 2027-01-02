import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance';
import {
  computeRunModifiers,
  describeTalent,
  TALENT_BALANCE,
  TALENT_DEFS,
  type TalentBalanceConfig,
} from '../src/config/talents';
import { damageBlue } from '../src/sim/systems/blueDamage';
import { updateBlueShooting } from '../src/sim/systems/combat';
import { addHazard } from '../src/sim/systems/hazards';
import { maxBlueHp } from '../src/sim/systems/squad';
import { effectiveAttackSpeed, rollTalentChoices, updateTalents } from '../src/sim/systems/talents';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function arena(mutate?: Parameters<typeof makeTestConfig>[0], tb?: TalentBalanceConfig): World {
  const cfg = makeTestConfig((c) => {
    c.controls.autoAdvance = false;
    c.squad.followSpeed = 0;
    c.red.speed = 0;
    c.boss.speed = 0;
    c.boss.chaseXSpeed = 0;
    if (mutate) mutate(c);
  });
  const w = new World(
    { level: 1, levelConfig: makeTestLevel({ initialBlue: 0 }), config: cfg, talentBalance: tb },
    101,
  );
  w.blueCount = 0;
  w.redCount = 0;
  w.bosses.length = 0;
  w.gates.length = 0;
  w.pillars.length = 0;
  w.hazards.length = 0;
  w.pendingTalentChoices = [];
  w.talentStacks = {};
  w.mods = computeRunModifiers(w.talentStacks, w.talentBalance);
  w.blueShield = 0;
  w.anchorX = 0;
  w.anchorZ = 0;
  return w;
}

function give(w: World, id: string, stacks: number): void {
  w.talentStacks[id] = stacks;
  w.mods = computeRunModifiers(w.talentStacks, w.talentBalance);
}

describe('天赋三选一触发、冻结与抽卡协议', () => {
  it('Boss 段全灭（非关底）发放 3 个不同选项；未选时世界完全冻结，选错不生效，选对后恢复', () => {
    const w = arena((c) => (c.archer.fireInterval = 9999));
    const seg1 = {
      kind: 'boss' as const,
      index: 1,
      zStart: 0,
      endZ: 40,
      bossTriggerZ: 40,
      playerHoldZ: 40,
      gates: [],
      pillars: [],
      mobs: [],
      bosses: [{ kind: 'hammer' as const, x: 0, z: 52, hp: 5, escort: 0, reinforceBudget: 0 }],
      slamDamage: 12,
    };
    const seg2 = { ...seg1, index: 2, zStart: 100, endZ: 140, bossTriggerZ: 140, playerHoldZ: 140 };
    w.level.segments.push(seg1, seg2);
    w.spawnBlue(10, 0, 0);
    w.anchorZ = 40;

    for (let i = 0; i < 20 && w.segmentPhase !== 'boss'; i++) w.tick(DT, { dx: 0, dz: 0 });
    expect(w.segmentPhase).toBe('boss');
    expect(w.pendingTalentChoices.length).toBe(0);

    w.bosses[0].hp = 0;
    for (let i = 0; i < 20 && w.pendingTalentChoices.length === 0; i++)
      w.tick(DT, { dx: 0, dz: 0 });
    expect(w.phase).toBe('playing');
    expect(w.pendingTalentChoices.length).toBe(3);
    expect(new Set(w.pendingTalentChoices).size).toBe(3);
    expect(w.segmentPhase).toBe('intermission');

    const t0 = w.time;
    const x0 = w.anchorX;
    w.tick(0.2, { dx: 5, dz: 0 });
    expect(w.time).toBe(t0);
    expect(w.anchorX).toBe(x0);

    expect(w.chooseTalent('definitely-not-in-offer')).toBe(false);
    expect(w.pendingTalentChoices.length).toBe(3);

    const chosen = w.pendingTalentChoices[0];
    expect(w.chooseTalent(chosen)).toBe(true);
    expect(w.talentStacks[chosen]).toBe(1);
    expect(w.pendingTalentChoices.length).toBe(0);

    w.tick(DT, { dx: 0, dz: 0 });
    expect(w.time).toBeGreaterThan(t0);
  });

  it('满级卡不出现，前置卡未满足时不出现破盾震波，持有前置后可出现，任何情况下都有可选卡', () => {
    const w = arena();
    for (let s = 0; s < 300; s++) {
      const choices = rollTalentChoices(w);
      expect(choices.length).toBe(3);
      expect(new Set(choices).size).toBe(3);
      expect(choices).not.toContain('shield_pulse');
    }

    give(w, 'shield_wall', 1);
    let sawPulse = false;
    let calls = 0;
    for (let i = 0; i < 400; i++) {
      const cs = rollTalentChoices(w);
      expect(cs.length).toBe(3);
      expect(new Set(cs).size).toBe(3);
      if (cs.includes('shield_pulse')) sawPulse = true;
      calls++;
    }
    expect(calls).toBe(400);
    expect(sawPulse).toBe(true);

    for (const d of TALENT_DEFS) {
      if (d.id !== 'supply') w.talentStacks[d.id] = d.maxStacks;
    }
    const remain = rollTalentChoices(w);
    expect(remain.length).toBeGreaterThanOrEqual(1);
    for (const id of remain) expect(id).toBe('supply');
  });

  it('军需补给：立即按当前 E 比例补兵并回血', () => {
    const w = arena();
    w.spawnBlue(30, 0, 0);
    for (let i = 0; i < w.blueCount; i++) w.bhp[i] = maxBlueHp(1, w.config) * 0.2;
    w.pendingTalentChoices = ['supply', 'attack_speed', 'iron_armor'];
    const eq0 = w.blueEquivalent;
    expect(w.chooseTalent('supply')).toBe(true);
    expect(w.blueEquivalent).toBeGreaterThanOrEqual(
      eq0 * (1 + TALENT_BALANCE.supply.addPowerRatio * 0.7),
    );
    const maxHp = maxBlueHp(1, w.config);
    expect(w.bhp[0]).toBeGreaterThan(maxHp * 0.2);
  });
});

describe('生存护盾、减伤与回血（用户点名：护盾）', () => {
  it('能量护盾：选卡立即补满盾，按吸收比例分担伤害（让 10 点伤害打不死的 4 HP 兵存活）', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    const idx = 0;
    w.bhp[idx] = w.config.archer.hp;

    // 无护盾对照：10 点伤害直接打死 4 HP 兵
    damageBlue(w, idx, 10);
    expect(w.bhp[idx]).toBeLessThanOrEqual(0);

    w.spawnBlue(1, 0, 0);
    const idx2 = w.blueCount - 1;
    w.bhp[idx2] = w.config.archer.hp;
    w.pendingTalentChoices = ['shield_wall', 'supply', 'iron_armor'];
    expect(w.chooseTalent('shield_wall')).toBe(true);
    expect(w.blueShield).toBeGreaterThan(0);

    damageBlue(w, idx2, 10);
    const absorb = TALENT_BALANCE.shield.absorbRatio;
    expect(w.bhp[idx2]).toBeGreaterThan(0);
    expect(w.bhp[idx2]).toBeCloseTo(w.config.archer.hp - 10 * (1 - absorb), 3);
    expect(w.shieldNoHitTimer).toBe(0);
  });

  it('护盾回盾：4 秒未承盾伤后才开始按比例回盾，且不超过当前最大护盾上限', () => {
    const w = arena();
    w.spawnBlue(4, 0, 0);
    give(w, 'shield_wall', 1);
    w.blueShield = 10;
    w.shieldNoHitTimer = 0;
    for (let i = 0; i < 30; i++) updateTalents(0.1, w); // 3s < regenDelay 4s
    expect(w.blueShield).toBeCloseTo(10, 4);
    for (let i = 0; i < 30; i++) updateTalents(0.1, w); // 到 6s > 4s
    expect(w.blueShield).toBeGreaterThan(10);

    for (let i = 0; i < 200; i++) updateTalents(0.1, w);
    const maxS =
      TALENT_BALANCE.shield.basePoolFlat +
      w.blueEquivalent * TALENT_BALANCE.shield.poolPerEPerStack;
    expect(w.blueShield).toBeLessThanOrEqual(maxS + 1e-4);
    expect(w.blueShield).toBeCloseTo(maxS, 1);
  });

  it('破盾震波：护盾被打空的瞬间炸伤周围红兵、返还部分盾并发 shieldPulse 事件，远处红兵不受影响', () => {
    const w = arena();
    w.spawnBlue(5, 0, 0);
    give(w, 'shield_wall', 1);
    give(w, 'shield_pulse', 1);
    w.spawnRedGroup(0.5, 0.5, 3, 1, 0.8, 30, true);
    w.spawnRedGroup(15, 0, 2, 1, 0.8, 30, true);
    for (let r = 0; r < w.redCount; r++) {
      w.rhp[r] = 100000;
      w.rmaxhp[r] = 100000;
    }
    const nearHps = [w.rhp[0], w.rhp[1], w.rhp[2]];
    const farHps = [w.rhp[3], w.rhp[4]];
    w.blueShield = 2; // 很小，一击即破

    damageBlue(w, 0, 50);
    expect(w.blueShield).toBeGreaterThan(0); // 破盾后返还部分盾
    expect(w.blueShield).toBeLessThan(30);
    const pulseEvents = w.events.filter((e) => e.type === 'shieldPulse');
    expect(pulseEvents.length).toBe(1);

    for (let k = 0; k < 3; k++) expect(w.rhp[k]).toBeLessThan(nearHps[k]);
    for (let k = 3; k < 5; k++) expect(w.rhp[k]).toBe(farHps[k - 3]);
    expect(w.shieldPulseCooldown).toBeGreaterThan(0);
  });

  it('精钢铁甲：统一承伤入口降低受到的伤害且不超过上限；锤击与火带实际调用统一承伤', () => {
    const w = arena();
    w.spawnBlue(2, 0, 0);
    give(w, 'iron_armor', 2);
    w.bhp[0] = 36;
    damageBlue(w, 0, 10);
    expect(w.bhp[0]).toBeCloseTo(28, 4); // 10 * (1 - 0.2) = 8

    give(w, 'iron_armor', 10);
    expect(w.mods.damageTakenMul).toBeCloseTo(1 - TALENT_BALANCE.armor.maxReduction, 5);

    // 集成验证：真实锤击结算也走减伤/护盾
    give(w, 'iron_armor', 1);
    give(w, 'shield_wall', 1);
    w.blueShield = 200;
    const bhpBefore = w.bhp[1];
    const hammer = w.spawnBoss(0, 10, 999999, 1, 12, 0, 'hammer');
    hammer.state = 'windup';
    hammer.timer = 0.01;
    hammer.lockX = w.bx[1];
    hammer.lockZ = w.bz[1];
    // 直接跑 updateBosses 走锤击分支
    for (let i = 0; i < 3; i++) {
      if (hammer.state !== 'windup') break;
      w.tick(DT, { dx: 0, dz: 0 });
    }
    // 若 bhp 没被击穿，blueShield 应下降（证明护盾参与锤击结算）
    expect(w.blueShield < 200 || w.bhp[1] < bhpBefore).toBe(true);
  });

  it('战地急救：选卡立即回满全队血，持续回血按最大生命比例且永不超上限', () => {
    const w = arena();
    w.spawnBlue(2, 0, 0);
    w.btier[0] = 3;
    w.bhp[0] = 10;
    w.bhp[1] = 2;
    w.pendingTalentChoices = ['field_medic', 'supply', 'power_shots'];
    expect(w.chooseTalent('field_medic')).toBe(true);
    expect(w.bhp[0]).toBeCloseTo(maxBlueHp(3, w.config), 4);
    expect(w.bhp[1]).toBeCloseTo(maxBlueHp(1, w.config), 4);

    w.bhp[0] = 10;
    for (let i = 0; i < 20; i++) updateTalents(0.1, w); // 2s
    expect(w.bhp[0]).toBeCloseTo(10 + 36 * TALENT_BALANCE.medic.healPerSecRatioPerStack * 2, 3);
    for (let i = 0; i < 100; i++) updateTalents(0.1, w);
    expect(w.bhp[0]).toBeLessThanOrEqual(36 + 1e-4);
  });
});

describe('攻速、移速、冰抗（用户点名：加攻速、移动速度）', () => {
  it('急速箭袋提高冷却恢复速率从而增加单位时间箭数；战斗狂热靠击杀叠攻速并超时清零', () => {
    const w = arena((c) => (c.archer.fireInterval = 0.5));
    w.spawnBlue(1, 0, 0);
    w.bcool[0] = 1;
    updateBlueShooting(0.2, w);
    expect(w.bcool[0]).toBeCloseTo(1 - 0.2, 4);

    give(w, 'attack_speed', 2); // 1 + 0.4 = 1.4
    w.bcool[0] = 1;
    updateBlueShooting(0.2, w);
    expect(w.bcool[0]).toBeCloseTo(1 - 0.2 * (1 + TALENT_BALANCE.attackSpeed.perStack * 2), 4);

    give(w, 'frenzy', 1);
    w.stats.redKilled = 5;
    updateTalents(0.1, w);
    expect(w.frenzyCount).toBe(5);
    expect(effectiveAttackSpeed(w)).toBeGreaterThan(1.4);
    for (let i = 0; i < Math.ceil((TALENT_BALANCE.frenzy.duration + 0.2) / 0.1); i++) {
      updateTalents(0.1, w);
    }
    expect(w.frenzyCount).toBe(0);
    expect(effectiveAttackSpeed(w)).toBeCloseTo(1.4, 4);
  });

  it('疾风战靴提升横移速度倍率（移动系统读取移速修正）', () => {
    const base = arena((c) => (c.controls.moveSpeed = 14));
    base.anchorX = 0;
    base.tick(DT, { dx: 5, dz: 0 });
    const baseStep = Math.abs(base.anchorX - 0);

    const fast = arena((c) => (c.controls.moveSpeed = 14));
    give(fast, 'move_speed', 2);
    fast.anchorX = 0;
    fast.tick(DT, { dx: 5, dz: 0 });
    expect(Math.abs(fast.anchorX)).toBeCloseTo(
      baseStep * (1 + TALENT_BALANCE.moveSpeed.perStack * 2),
      4,
    );
  });

  it('踏冰者减少并叠满免疫冰面移速与射速惩罚（冰面内实测生效）', () => {
    const w = arena();
    w.spawnBlue(1, 0, 0);
    w.bcool[0] = 1;
    addHazard(w, { kind: 'freeze', x: 0, z: 0, radius: 5, remaining: 10, tickTimer: 0, damage: 0 });

    // 基础冰面减速：箭冷却递减乘 shootRateMul
    updateBlueShooting(0.2, w);
    expect(w.bcool[0]).toBeCloseTo(1 - 0.2 * w.config.bossKinds.freeze.shootRateMul, 4);

    give(w, 'ice_walker', 2);
    w.bcool[0] = 1;
    updateBlueShooting(0.2, w);
    expect(w.bcool[0]).toBeCloseTo(1 - 0.2, 4); // 2 层完全免疫冰面射速惩罚

    give(w, 'ice_walker', 0);
    w.anchorX = 0;
    w.tick(DT, { dx: w.config.controls.moveSpeed * DT, dz: 0 });
    const slowStep = Math.abs(w.anchorX);

    give(w, 'ice_walker', 2);
    w.anchorX = 0;
    w.tick(DT, { dx: w.config.controls.moveSpeed * DT, dz: 0 });
    expect(Math.abs(w.anchorX)).toBeGreaterThan(slowStep * 1.3);
  });
});

describe('输出暴击、弹幕形态与触发特效', () => {
  it('强攻与暴击：按暴击倍率结算伤害并在 arrowHit 标记 crit 供跳字渲染', () => {
    const tb = structuredClone(TALENT_BALANCE);
    tb.crit.baseChance = 1;
    tb.crit.chancePerStack = 0;
    tb.crit.maxChance = 1;
    tb.crit.baseMul = 2;
    tb.crit.mulPerStack = 1;
    const w = arena((c) => {
      c.archer.fireInterval = 9999;
      c.archer.damage = 10;
    }, tb);
    give(w, 'crit_damage', 1); // 暴伤 = baseMul 2 + 1 = 3
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.spawnRedGroup(0, 8, 1, 1, 0.8, 30, true);
    w.rhp[0] = 1000;
    w.rmaxhp[0] = 1000;
    updateBlueShooting(DT, w); // 恰好射出一轮（1 流 1 支主箭）
    w.bcool[0] = 999;
    for (let i = 0; i < 40 && w.arrowCount > 0; i++) w.tick(DT, { dx: 0, dz: 0 });
    const hits = w.events.filter((e) => e.type === 'arrowHit');
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.every((e) => e.type === 'arrowHit' && e.crit === true)).toBe(true);
    expect(1000 - w.rhp[0]).toBeCloseTo(10 * 3, 3);
  });

  it('扇面散射：额外射出 vx≠0 且 vz>0 的左右斜箭，正中主箭始终排在最前不被挤掉', () => {
    const w = arena((c) => (c.archer.fireInterval = 9999));
    give(w, 'fan_spread', 2);
    w.spawnBlue(1, 0, 0);
    w.bcool[0] = 0;
    w.tick(DT, { dx: 0, dz: 0 });
    const xs = Array.from({ length: w.arrowCount }, (_, i) => w.vx[i]);
    const vzs = Array.from({ length: w.arrowCount }, (_, i) => w.vz[i]);
    expect(w.arrowCount).toBe(1 + 2 * 2);
    expect(xs[0]).toBe(0); // 主箭优先第一支
    expect(xs.filter((x) => x < 0).length).toBe(2);
    expect(xs.filter((x) => x > 0).length).toBe(2);
    for (const vz of vzs) expect(vz).toBeGreaterThan(0);
  });

  it('精锐齐射：tier≥2 高阶兵额外射平行箭，tier 1 不射额外箭', () => {
    const w = arena((c) => (c.archer.fireInterval = 9999));
    give(w, 'elite_salvo', 1);
    w.spawnBlue(2, 0, 0);
    w.bx[0] = -3;
    w.btier[0] = 1;
    w.bx[1] = 3;
    w.btier[1] = 2;
    w.bcool.fill(0);
    updateBlueShooting(0.01, w);
    const a0 = Array.from({ length: w.arrowCount }).filter(
      (_, i) => Math.abs(w.ax[i] - -3) < 1.2,
    ).length;
    const a1 = Array.from({ length: w.arrowCount }).filter(
      (_, i) => Math.abs(w.ax[i] - 3) < 1.2,
    ).length;
    expect(a0).toBe(1);
    expect(a1).toBe(2);
  });

  it('贯穿力场：普通箭额外穿透目标数增加，一发箭连续杀死前后两个红兵', () => {
    const run = (pierceStacks: number) => {
      const w = arena((c) => {
        c.archer.fireInterval = 9999;
        c.archer.damage = 20;
      });
      give(w, 'pierce_aura', pierceStacks);
      w.spawnBlue(1, 0, 0);
      w.bx[0] = 0;
      w.bz[0] = 0;
      w.bcool[0] = 0;
      w.spawnRedGroup(0, 6, 2, 1, 0.8, 30, true);
      w.rx[0] = 0;
      w.rz[0] = 6;
      w.rhp[0] = 3;
      w.rx[1] = 0;
      w.rz[1] = 10;
      w.rhp[1] = 3;
      for (let i = 0; i < 40; i++) w.tick(DT, { dx: 0, dz: 0 });
      return w.stats.redKilled;
    };
    expect(run(0)).toBe(1);
    expect(run(1)).toBe(2);
  });

  it('连锁闪电：概率触发后按配置目标数弹射邻近红兵并发 chainLightning，且不递归连锁', () => {
    const tb = structuredClone(TALENT_BALANCE);
    tb.chain.procChance = 1;
    tb.chain.damageRatio = 0.5;
    const w = arena((c) => {
      c.archer.fireInterval = 9999;
      c.archer.damage = 10;
    }, tb);
    give(w, 'chain_bolt', 1); // baseTargets 1 + 1 = 2 个弹射目标
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.spawnRedGroup(0, 8, 6, 3, 1.0, 30, true);
    for (let r = 0; r < w.redCount; r++) {
      w.rhp[r] = 500;
      w.rmaxhp[r] = 500;
    }
    w.tick(DT, { dx: 0, dz: 0 });
    w.bcool[0] = 999;
    const chainEvents: number[] = [];
    for (let i = 0; i < 30; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      for (const e of w.drainEvents()) if (e.type === 'chainLightning') chainEvents.push(1);
    }
    // 单发主箭触发一次闪电链：恰好 2 条链路线事件（不递归）
    expect(chainEvents.length).toBe(TALENT_BALANCE.chain.baseTargets + 1);
  });

  it('爆裂弹头：触发爆炸对目标周围其它红兵造成范围伤害并发 blastBurst', () => {
    const tb = structuredClone(TALENT_BALANCE);
    tb.blast.procChance = 1;
    const w = arena((c) => {
      c.archer.fireInterval = 9999;
      c.archer.damage = 10;
    }, tb);
    give(w, 'blast_rounds', 1);
    w.spawnBlue(1, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bcool[0] = 0;
    w.spawnRedGroup(0, 8, 3, 3, 0.7, 30, true);
    for (let r = 0; r < w.redCount; r++) {
      w.rhp[r] = 500;
      w.rmaxhp[r] = 500;
    }
    let sawBlast = false;
    for (let i = 0; i < 40; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      if (w.events.some((e) => e.type === 'blastBurst')) sawBlast = true;
      w.drainEvents();
      w.bcool[0] = 999;
    }
    expect(sawBlast).toBe(true);
  });

  it('斩杀律动：对低于生命阈值的目标伤害按层数放大', () => {
    const runShot = (hp: number, maxHp: number) => {
      const s = arena((c) => (c.archer.fireInterval = 9999));
      give(s, 'execute', 2);
      s.spawnBlue(1, 0, 0);
      s.bx[0] = 0;
      s.bz[0] = 0;
      s.bcool[0] = 0;
      s.spawnRedGroup(0, 8, 1, 1, 0.8, 30, true);
      s.rhp[0] = hp;
      s.rmaxhp[0] = maxHp;
      const hpBefore = s.rhp[0];
      for (let i = 0; i < 30 && s.rhp[0] === hpBefore; i++) s.tick(DT, { dx: 0, dz: 0 });
      return hpBefore - s.rhp[0];
    };
    expect(runShot(80, 100)).toBeCloseTo(1, 3);
    expect(runShot(20, 100)).toBeCloseTo(2, 3);
  });

  it('全部天赋定义字段完整、文案无 undefined/NaN 且不同层级文案合理', () => {
    expect(TALENT_DEFS.length).toBe(18);
    for (const d of TALENT_DEFS) {
      expect(d.maxStacks).toBeGreaterThanOrEqual(1);
      const s1 = describeTalent(d.id, 1);
      expect(s1.length).toBeGreaterThan(10);
      expect(s1).not.toContain('undefined');
      expect(s1).not.toContain('NaN');
    }
    expect(BALANCE.tier.mergeK).toBe(3);
  });

  it('近战红兵伤害与红矛同样经过护盾与减伤入口（无遗漏）', async () => {
    const { updateMelee } = await import('../src/sim/systems/combat');
    const w = arena((c) => {
      c.squad.followSpeed = 0;
      c.red.activationRange = 30;
    });
    give(w, 'iron_armor', 2);
    give(w, 'shield_wall', 1);
    w.spawnBlue(2, 0, 0);
    w.bx[0] = 0;
    w.bz[0] = 0;
    w.bhp[0] = 36;
    w.btier[0] = 3;
    w.bx[1] = 6;
    w.bz[1] = 0;
    w.spawnRedGroup(0.4, 0, 1, 1, 0.8, 30, true); // 贴身近战
    for (let r = 0; r < w.redCount; r++) w.rhp[r] = 99999;
    w.blueShield = 100;
    const shield0 = w.blueShield;
    for (let i = 0; i < 30; i++) updateMelee(DT, w);
    expect(w.blueShield).toBeLessThan(shield0); // 近战伤害被护盾吸收
  });
});
