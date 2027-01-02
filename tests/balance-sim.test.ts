import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import { type BotKind, createBot, dangerCostAtX, runHeadlessLevel } from '../src/sim/ai';
import { bossPairKey, generateLevelConfig } from '../src/sim/levelGen';
import { World } from '../src/sim/world';

const BOTS: BotKind[] = ['idle', 'random', 'greedy', 'casual', 'smart'];

function winRate(
  bot: BotKind,
  level: number,
  startSeed: number,
  count: number,
  runMode: 'levels' | 'endless' = 'levels',
  maxSeconds = 200,
): number {
  let wins = 0;
  for (let i = 0; i < count; i++) {
    if (
      runHeadlessLevel({ bot, level, seed: startSeed + i, maxSeconds, runMode }).phase === 'victory'
    ) {
      wins++;
    }
  }
  return wins / count;
}

describe('五档仿真机器人基础约束', () => {
  it('所有 bot 输出的横向指令有限、dz=0 且单步不超速', { timeout: 20000 }, () => {
    const dt = 1 / 30;
    for (const kind of BOTS) {
      const w = new World({ level: 1, seed: 1001 });
      const bot = createBot(kind, 1001);
      for (let i = 0; i < 600 && w.phase === 'playing'; i++) {
        const cmd = bot(w, dt);
        expect(cmd.dz).toBe(0);
        expect(Number.isFinite(cmd.dx)).toBe(true);
        expect(Math.abs(cmd.dx)).toBeLessThanOrEqual(w.config.controls.moveSpeed * dt + 1e-6);
        w.tick(dt, cmd);
        w.drainEvents();
      }
    }
  });

  it('长跑模拟场上蓝/红模型数永不超上限且无 NaN', { timeout: 20000 }, () => {
    const r = runHeadlessLevel({ bot: 'random', level: 1, seed: 1002, maxSeconds: 120 });
    expect(r.maxBlueModelsSeen).toBeLessThanOrEqual(160);
    expect(r.maxRedModelsSeen).toBeLessThanOrEqual(180);
    expect(Number.isFinite(r.endEquivalent)).toBe(true);
    expect(r.endEquivalent).toBeGreaterThanOrEqual(0);
    expect(r.nonFiniteTicks).toBe(0);
  });
});

describe('dangerCostAtX 危险感知与无尽无头仿真基础', () => {
  it('火池中心与大锤/冲撞预警中心危险分显著高于安全侧点', () => {
    const w = new World({ level: 4, seed: 1234 });
    w.hazards.push({
      id: 1,
      kind: 'burn',
      x: 0,
      z: w.anchorZ,
      radius: 3,
      remaining: 4,
      tickTimer: 0.5,
      damage: 3,
    });
    expect(dangerCostAtX(w, 0)).toBeGreaterThan(dangerCostAtX(w, 6) + 40);
    w.hazards.length = 0;

    const hammer = w.spawnBoss(0, w.anchorZ + 4, 5000, 1, 12, 0, 'hammer');
    hammer.state = 'windup';
    hammer.timer = 1;
    hammer.lockX = w.anchorX;
    hammer.lockZ = w.anchorZ;
    expect(dangerCostAtX(w, hammer.lockX)).toBeGreaterThan(
      dangerCostAtX(w, hammer.lockX + w.config.boss.slamRadius + 4) + 80,
    );
    w.bosses.length = 0;

    const charger = w.spawnBoss(0, w.anchorZ + 4, 5000, 1, 12, 0, 'charger');
    charger.state = 'windup';
    charger.timer = 1;
    charger.lockX = w.anchorX;
    charger.lockZ = w.anchorZ;
    expect(dangerCostAtX(w, charger.lockX)).toBeGreaterThan(
      dangerCostAtX(w, charger.lockX + w.config.bossKinds.charger.width + 4) + 80,
    );
  });

  it('无尽无头仿真可运行且永不 victory、模型不超上限、nonFiniteTicks 为 0', () => {
    const r = runHeadlessLevel({
      bot: 'random',
      level: 1,
      runMode: 'endless',
      seed: 5001,
      maxSeconds: 60,
    });
    expect(r.phase).not.toBe('victory');
    expect(r.maxBlueModelsSeen).toBeLessThanOrEqual(160);
    expect(r.maxRedModelsSeen).toBeLessThanOrEqual(180);
    expect(r.nonFiniteTicks).toBe(0);
    expect(Number.isFinite(r.maxEquivalent)).toBe(true);
  });
});

describe('数值体系胜率梯度与六主题结构差异（固定种子 CI 基准）', () => {
  it('第 1 关操作梯度：挂机 0 胜、瞎打 ≤20%、认真 ≥90% 且领先瞎打 ≥65 个百分点', {
    timeout: 60000,
  }, () => {
    const idle = winRate('idle', 1, 1001, 20);
    const random = winRate('random', 1, 1001, 20);
    const smart = winRate('smart', 1, 1001, 20);
    expect(idle).toBe(0);
    expect(random).toBeLessThanOrEqual(0.2);
    expect(smart).toBeGreaterThanOrEqual(0.9);
    expect(smart - random).toBeGreaterThanOrEqual(0.65);
  });

  it('六主题关卡胜率整体梯度与非平凡胜率区间（12 种子 × 1–6 关）', {
    timeout: 60000,
  }, () => {
    let smartSum = 0;
    let randomSum = 0;
    let idleSum = 0;
    for (let level = 1; level <= 6; level++) {
      const smart = winRate('smart', level, 1001, 12);
      const random = winRate('random', level, 1001, 12);
      const idle = winRate('idle', level, 1001, 12);
      expect(smart).toBeGreaterThanOrEqual(0.75);
      expect(smart).toBeLessThanOrEqual(1);
      expect(smart - random).toBeGreaterThanOrEqual(0.3);
      smartSum += smart;
      randomSum += random;
      idleSum += idle;
    }
    expect(idleSum / 6).toBeLessThanOrEqual(0.05);
    expect(smartSum / 6 - randomSum / 6).toBeGreaterThanOrEqual(0.35);
  });

  it('六主题 Boss 类型与段结构真实差异（教学纯重锤、冰/火/陨石主导、双雄多双 Boss）', () => {
    const bossStats = (level: number) => {
      const counts: Record<string, number> = {
        hammer: 0,
        charger: 0,
        burn: 0,
        freeze: 0,
        meteor: 0,
      };
      let total = 0;
      let dualSegs = 0;
      let maxBosses = 0;
      for (let i = 0; i < 20; i++) {
        const lc = generateLevelConfig(level, 1001 + i, LEVEL_CURVE);
        for (const s of lc.segments) {
          if (s.bosses.length === 2) dualSegs++;
          maxBosses = Math.max(maxBosses, s.bosses.length);
          for (const b of s.bosses) {
            counts[b.kind]++;
            total++;
          }
        }
      }
      return { counts, total, dualSegs, maxBosses };
    };

    const l1 = bossStats(1);
    expect(l1.counts.hammer).toBe(l1.total);
    expect(l1.maxBosses).toBe(1);

    const l3 = bossStats(3);
    expect(l3.counts.freeze / l3.total).toBeGreaterThan(0.4);

    const l4 = bossStats(4);
    expect(l4.counts.burn / l4.total).toBeGreaterThan(0.4);

    const l5 = bossStats(5);
    expect(l5.counts.meteor / l5.total).toBeGreaterThan(0.4);

    const l6 = bossStats(6);
    expect(l6.dualSegs).toBeGreaterThan(30);
  });

  it('无尽模式生存深度梯度：五档不塌缩且 smart 显著高于 random（12 种子）', {
    timeout: 60000,
  }, () => {
    const avgSeg = (bot: BotKind) => {
      const rs = Array.from({ length: 12 }, (_, i) =>
        runHeadlessLevel({
          bot,
          level: 1,
          runMode: 'endless',
          seed: 5001 + i,
          maxSeconds: 300,
        }),
      );
      for (const r of rs) {
        expect(r.phase).not.toBe('victory');
        expect(r.nonFiniteTicks).toBe(0);
        expect(r.maxBlueModelsSeen).toBeLessThanOrEqual(160);
        expect(r.maxRedModelsSeen).toBeLessThanOrEqual(180);
      }
      const caps = rs.filter((r) => r.timeout).length;
      return { avg: rs.reduce((s, r) => s + r.segmentReached, 0) / rs.length, caps };
    };

    const idle = avgSeg('idle');
    const random = avgSeg('random');
    const casual = avgSeg('casual');
    const smart = avgSeg('smart');
    expect(random.avg).toBeGreaterThanOrEqual(idle.avg + 1.5);
    expect(casual.avg).toBeGreaterThan(random.avg + 3);
    expect(smart.avg).toBeGreaterThan(random.avg + 3);
    expect(smart.avg).toBeGreaterThanOrEqual(random.avg * 2);
    expect(smart.avg - random.avg).toBeGreaterThanOrEqual(4);
    expect(Math.min(smart.avg, casual.avg)).toBeGreaterThan(random.avg + 4);
    expect(smart.caps).toBeLessThan(6);
  });

  it('v0.5.0 Boss 战时长收敛与组合黑名单：smart 击杀时长中位在 4~20s 且秒杀率受控', {
    timeout: 60000,
  }, () => {
    const ttks: number[] = [];
    let forbiddenPairs = 0;
    for (let level = 2; level <= 5; level++) {
      for (let s = 0; s < 6; s++) {
        const lc = generateLevelConfig(level, 1001 + s, LEVEL_CURVE);
        for (const seg of lc.segments) {
          if (seg.bosses.length === 2) {
            const a = seg.bosses[0].kind;
            const b = seg.bosses[1].kind;
            if (bossPairKey(a, b) === bossPairKey('burn', 'meteor') || a === b) forbiddenPairs++;
          }
        }
        const r = runHeadlessLevel({ bot: 'smart', level, seed: 1001 + s, maxSeconds: 200 });
        ttks.push(...r.bossTtks);
      }
    }
    expect(forbiddenPairs).toBe(0);
    expect(ttks.length).toBeGreaterThan(30);
    const sorted = [...ttks].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)];
    const meltRate = ttks.filter((t) => t < 2.5).length / ttks.length;
    expect(med).toBeGreaterThanOrEqual(4);
    expect(med).toBeLessThanOrEqual(20);
    expect(meltRate).toBeLessThan(0.25);
  });
});
