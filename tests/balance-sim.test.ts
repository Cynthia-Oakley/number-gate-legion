import { describe, expect, it } from 'vitest';
import { type BotKind, createBot, runHeadlessLevel } from '../src/sim/ai';
import { World } from '../src/sim/world';

const BOTS: BotKind[] = ['idle', 'random', 'greedy', 'casual', 'smart'];

function winRate(bot: BotKind, level: number, startSeed: number, count: number): number {
  let wins = 0;
  for (let i = 0; i < count; i++) {
    if (
      runHeadlessLevel({ bot, level, seed: startSeed + i, maxSeconds: 200 }).phase === 'victory'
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
  });
});

describe('数值体系胜率梯度与跨关卡稳定性（固定种子 CI 基准）', () => {
  it('第 1 关形成清晰操作梯度：挂机0%、瞎打极低、认真与普通玩家高胜率、贪心居中', {
    timeout: 60000,
  }, () => {
    const idle = winRate('idle', 1, 1001, 20);
    const random = winRate('random', 1, 1001, 20);
    const greedy = winRate('greedy', 1, 1001, 20);
    const casual = winRate('casual', 1, 1001, 20);
    const smart = winRate('smart', 1, 1001, 20);

    expect(idle).toBe(0);
    expect(random).toBeLessThanOrEqual(0.15);
    expect(greedy).toBeGreaterThanOrEqual(0.25);
    expect(greedy).toBeLessThanOrEqual(0.85);
    expect(casual).toBeGreaterThanOrEqual(0.7);
    expect(smart).toBeGreaterThanOrEqual(0.8);
    expect(smart - random).toBeGreaterThanOrEqual(0.6);
  });

  it('自相似跨关卡循环不崩：第 5、20 关 smart 胜率保持高位且显著高于瞎打', {
    timeout: 60000,
  }, () => {
    for (const level of [5, 20]) {
      const smart = winRate('smart', level, 2001, 12);
      const random = winRate('random', level, 2001, 12);
      expect(smart).toBeGreaterThanOrEqual(0.6);
      expect(smart - random).toBeGreaterThanOrEqual(0.4);
    }
  });
});
