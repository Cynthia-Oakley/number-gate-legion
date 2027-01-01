import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';

describe('模拟层基础确定性冒烟（完整胜率矩阵测试在 Task 11 落地）', () => {
  it('同种子同输入下两次 World 模拟结果完全一致且无 NaN', () => {
    const a = new World(undefined, 12345);
    const b = new World(undefined, 12345);
    for (let i = 0; i < 60 * 10 && a.phase === 'playing'; i++) {
      const cmd = { dx: Math.sin(i * 0.05) * 0.2, dz: 0 };
      a.tick(1 / 60, cmd);
      b.tick(1 / 60, cmd);
      a.drainEvents();
      b.drainEvents();
    }
    expect(a.time).toBeCloseTo(b.time, 8);
    expect(a.blueCount).toBe(b.blueCount);
    expect(a.anchorX).toBeCloseTo(b.anchorX, 8);
    expect(Number.isFinite(a.blueCount)).toBe(true);
  });
});
