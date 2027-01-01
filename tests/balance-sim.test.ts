import { describe, expect, it } from 'vitest';
import { createBotController, runHeadlessGame } from '../scripts/bot';
import { World } from '../src/sim/world';

describe('数值平衡仿真', () => {
  it('合理走位扩军的 smart 策略在基准种子下能通关（证明游戏可赢）', () => {
    const r = runHeadlessGame('smart', 12345, 240);
    expect(r.phase).toBe('victory');
    expect(r.wavesReached).toBe(3);
  });

  it('站桩吃锤不躲的 greedy-stationary 策略在 90 秒内团灭（证明威胁真实存在）', () => {
    const r = runHeadlessGame('greedy-stationary', 12345, 90);
    expect(r.phase).toBe('defeat');
    expect(r.timeSeconds).toBeLessThanOrEqual(90.1);
  });

  it('distracted 迟钝贪门档在 20 个 seed 下胜率落在有意义的中间区间（非必胜也非必死）', () => {
    let wins = 0;
    for (let i = 0; i < 20; i++) {
      if (runHeadlessGame('distracted', 1001 + i, 180).phase === 'victory') wins++;
    }
    const rate = wins / 20;
    expect(rate).toBeGreaterThanOrEqual(0.3);
    expect(rate).toBeLessThanOrEqual(0.95);
  });

  it('机器人控制器输出的输入指令始终为有限数值（防 NaN 冻结回归）', () => {
    const w = new World(undefined, 99);
    const bot = createBotController('casual');
    for (let i = 0; i < 60 * 40 && w.phase === 'playing'; i++) {
      const cmd = bot(w, 1 / 60);
      expect(Number.isFinite(cmd.dx) && Number.isFinite(cmd.dz)).toBe(true);
      w.tick(1 / 60, cmd);
      w.drainEvents();
    }
  });
});
