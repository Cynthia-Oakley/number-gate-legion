import { describe, expect, it } from 'vitest';
import { updateBosses } from '../src/sim/systems/boss';
import { maxBlueHp } from '../src/sim/systems/squad';
import type { World } from '../src/sim/world';
import { World as WorldClass } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

const DT = 1 / 60;

function req<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('required value missing');
  return v;
}

function burnArena(mutate?: Parameters<typeof makeTestConfig>[0]): World {
  const w = new WorldClass(
    makeTestLevel({ initialBlue: 0 }),
    77,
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

function forceBurnWindup(w: World): { bossId: number } {
  if (w.blueCount === 0) w.spawnBlue(6, 0, w.anchorZ);
  const b = w.spawnBoss(0, w.anchorZ + 10, 1_000_000, 1, 20, 0, 'burn');
  for (let i = 0; i < 60 * 10 && b.state !== 'windup'; i++) {
    w.tick(DT, { dx: 0, dz: 0 });
    w.drainEvents();
  }
  expect(b.state).toBe('windup');
  return { bossId: b.id };
}

describe('灼烧 Boss：单块 1/3 矩形火带 + 提前预警 + 固定伤害', () => {
  it('进入前摇瞬间即生成唯一一块矩形火带，宽度恰为道路 1/3，中心落在左/中/右三等分之一', () => {
    const w = burnArena();
    const { bossId } = forceBurnWindup(w);
    const boss = req(w.bosses.find((b) => b.id === bossId));
    const bcfg = w.config.bossKinds.burn;
    const burns = w.hazards.filter((h) => h.kind === 'burn');
    expect(burns.length).toBe(1);
    const h = burns[0];
    const roadW = w.level.bounds.maxX - w.level.bounds.minX;
    expect(h.halfW).toBeDefined();
    expect(h.halfD).toBeDefined();
    expect(2 * (h.halfW ?? 0)).toBeCloseTo(roadW / bcfg.laneCount, 5);
    expect(2 * (h.halfD ?? 0)).toBeCloseTo(bcfg.zoneDepth, 5);
    expect(h.warmup ?? 0).toBeGreaterThan(0);
    expect(Math.abs((h.warmup ?? 0) - boss.timer)).toBeLessThanOrEqual(DT + 1e-4);

    const laneW = roadW / bcfg.laneCount;
    const centers = [0, 1, 2].map((i) => w.level.bounds.minX + (i + 0.5) * laneW);
    const matched = centers.some((cx) => Math.abs(cx - h.x) < 1e-4);
    expect(matched).toBe(true);
  });

  it('预热期完全不扣血，点燃后每跳扣固定 HP（高阶兵与低阶兵扣绝对值相同），另外 2/3 区域全程无伤', () => {
    const w = burnArena();
    forceBurnWindup(w);
    const h = req(w.hazards.find((x) => x.kind === 'burn'));
    const bcfg = w.config.bossKinds.burn;
    const roadW = w.level.bounds.maxX - w.level.bounds.minX;
    const laneW = roadW / bcfg.laneCount;
    const safeLane = req(
      [0, 1, 2].find((i) => Math.abs(w.level.bounds.minX + (i + 0.5) * laneW - h.x) > 1),
    );

    w.spawnBlue(3, h.x, h.z);
    const t3In = 0;
    const t3Out = 1;
    const t1In = 2;
    w.btier[t1In] = 1;
    w.bhp[t1In] = maxBlueHp(1, w.config);
    w.btier[t3In] = 3;
    w.bhp[t3In] = maxBlueHp(3, w.config);
    w.btier[t3Out] = 3;
    w.bhp[t3Out] = maxBlueHp(3, w.config);

    const insideX = h.x;
    const insideZ = h.z;
    const outsideX = w.level.bounds.minX + (safeLane + 0.5) * laneW;
    const pin = () => {
      w.bx[t3In] = insideX + 0.3;
      w.bz[t3In] = insideZ;
      w.bx[t3Out] = outsideX;
      w.bz[t3Out] = insideZ;
      if (w.blueCount > t1In) {
        w.bx[t1In] = insideX - 0.3;
        w.bz[t1In] = insideZ;
      }
    };
    pin();

    const t3Start = w.bhp[t3In];
    const guard = Math.ceil(((h.warmup ?? 0) + 0.1) / DT);
    let sawLit = false;
    for (let i = 0; i < guard; i++) {
      pin();
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
      const cur = w.hazards.find((x) => x.id === h.id);
      if (!cur) break;
      if ((cur.warmup ?? 0) > 0) {
        expect(w.bhp[t1In]).toBeCloseTo(maxBlueHp(1, w.config), 4);
        expect(w.bhp[t3In]).toBeCloseTo(t3Start, 4);
      } else {
        sawLit = true;
      }
    }
    expect(sawLit).toBe(true);

    // 逐跳记录扣血值：无论 1 阶还是 3 阶兵，每次掉血都严格等于固定单跳伤害（不叠倍、不按百分比）
    let prevHp1 = w.bhp[t1In];
    let prevHp3 = w.bhp[t3In];
    const drops1: number[] = [];
    const drops3: number[] = [];
    for (let i = 0; i < Math.ceil((bcfg.duration + 0.2) / DT); i++) {
      pin();
      const alive1Before = w.blueCount > t1In;
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
      const cur = w.hazards.find((x) => x.id === h.id);
      if (cur && cur.remaining > DT) {
        const d1 = alive1Before && w.blueCount > t1In ? prevHp1 - w.bhp[t1In] : 0;
        const d3 = prevHp3 - w.bhp[t3In];
        if (d1 > 1e-5) drops1.push(d1);
        if (d3 > 1e-5) drops3.push(d3);
      }
      prevHp1 = w.blueCount > t1In ? w.bhp[t1In] : 0;
      prevHp3 = w.bhp[t3In];
      expect(w.bhp[t3Out]).toBeCloseTo(maxBlueHp(3, w.config), 4);
    }
    const expectedTick = 20 * bcfg.damageMul;
    expect(drops3.length).toBeGreaterThan(0);
    for (const d of drops3) expect(d).toBeCloseTo(expectedTick, 3);
    for (const d of drops1) expect(d).toBeCloseTo(expectedTick, 3);
    // 高阶兵 36 HP 全程不掉死，且掉血绝对值与低阶兵单跳一致（高阶兵更抗烧）
    expect(drops1.length).toBeLessThanOrEqual(Math.floor(maxBlueHp(1, w.config) / expectedTick));
    const survivorsTier3 = Array.from({ length: w.blueCount }).filter((_, i) => w.btier[i] === 3);
    expect(survivorsTier3.length).toBe(2);
  });

  it('火带每跳伤害按生成时 slamDamage * damageMul 快照，同一时刻全场最多一块火带（新预警替换旧火）', () => {
    const w = burnArena();
    w.spawnBlue(6, 0, w.anchorZ);
    const b = w.spawnBoss(0, w.anchorZ + 10, 1_000_000, 1, 50, 0, 'burn');
    for (let i = 0; i < 60 * 10 && b.state !== 'windup'; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
    }
    const h1 = req(w.hazards.find((x) => x.kind === 'burn'));
    expect(h1.damage).toBeCloseTo(50 * w.config.bossKinds.burn.damageMul, 5);

    // 直接把 boss 推回 approach 再次触发前摇，旧火带必须被替换而不是叠加
    b.state = 'approach';
    b.z = w.anchorZ + 10;
    for (let i = 0; i < 60 * 10 && w.hazards.find((x) => x.kind === 'burn')?.id === h1.id; i++) {
      w.tick(DT, { dx: 0, dz: 0 });
      w.drainEvents();
    }
    const burns = w.hazards.filter((x) => x.kind === 'burn');
    expect(burns.length).toBe(1);
    expect(burns[0].id).not.toBe(h1.id);
    expect(burns[0].warmup ?? 0).toBeGreaterThan(0);
  });

  it('isPointInHazard 与 hazardDistance 对矩形边界内外判断正确', async () => {
    const { isPointInHazard, hazardDistance } = await import('../src/sim/systems/hazards');
    const w = burnArena();
    forceBurnWindup(w);
    const h = req(w.hazards.find((x) => x.kind === 'burn'));
    const hw = h.halfW ?? 0;
    const hd = h.halfD ?? 0;
    expect(isPointInHazard(w, h.x + hw * 0.95, h.z + hd * 0.95, 'burn')).toBe(true);
    expect(isPointInHazard(w, h.x + hw + 0.05, h.z, 'burn')).toBe(false);
    expect(isPointInHazard(w, h.x, h.z + hd + 0.05, 'burn')).toBe(false);
    expect(hazardDistance(h, h.x + hw + 2, h.z)).toBeCloseTo(2, 5);
    expect(hazardDistance(h, h.x, h.z)).toBe(0);
  });

  it('手动设置 burn Boss 直接进入 windup（phaseCount=0）结束时也会兜底产出火带且进入独立 recover', () => {
    const w = burnArena();
    w.spawnBlue(5, 0, w.anchorZ);
    const b = w.spawnBoss(0, w.anchorZ + 10, 5000, 1, 20, 0, 'burn');
    b.state = 'windup';
    b.timer = 0.01;
    updateBosses(0.02, w);
    expect(b.state).toBe('recover');
    expect(b.timer).toBeCloseTo(w.config.bossKinds.burn.recover, 4);
    expect(w.hazards.some((h) => h.kind === 'burn')).toBe(true);
    expect(b.hasActed).toBe(true);
  });
});
