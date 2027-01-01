import { describe, expect, it } from 'vitest';
import { computeKeyDirection, pointerDeltaToWorld } from '../src/input';

describe('输入换算（屏幕右 = 世界 -X，屏幕前 = +Z）', () => {
  it('W+D 为右上方移动且斜向归一化不超速度上限', () => {
    const cmd = computeKeyDirection(new Set(['KeyW', 'KeyD']), 0.1, 11);
    expect(cmd.dz).toBeGreaterThan(0);
    expect(cmd.dx).toBeLessThan(0);
    expect(Math.hypot(cmd.dx, cmd.dz)).toBeCloseTo(11 * 0.1, 5);
    expect(Math.abs(cmd.dx)).toBeCloseTo(Math.abs(cmd.dz), 5);
  });

  it('A 对应屏幕左即世界 +X；无按键输出零', () => {
    expect(computeKeyDirection(new Set(['KeyA']), 0.1, 11).dx).toBeCloseTo(1.1, 5);
    expect(computeKeyDirection(new Set(), 0.1, 11)).toEqual({ dx: 0, dz: 0 });
  });

  it('右拖 50px、上拖 100px 映射为屏幕右方（dx=-2.4）与前方（dz=+4.8）', () => {
    const cmd = pointerDeltaToWorld(50, -100, 500, 24);
    expect(cmd.dx).toBeCloseTo(-2.4, 5);
    expect(cmd.dz).toBeCloseTo(4.8, 5);
  });

  it('异常视口高度不产生 Infinity 或 NaN', () => {
    expect(pointerDeltaToWorld(50, -100, 0)).toEqual({ dx: 0, dz: 0 });
    expect(pointerDeltaToWorld(Number.NaN, 10, 500)).toEqual({ dx: 0, dz: 0 });
  });
});
