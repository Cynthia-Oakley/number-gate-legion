import { describe, expect, it } from 'vitest';
import { computeKeyDirection, PointerBuffer, pointerDeltaToWorld } from '../src/input';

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

describe('PointerBuffer 拖拽缓冲队列（快甩不丢位移）', () => {
  it('50ms 快甩 300px 的位移分多 tick 限速消化，总位移保留 >=80% 且单 tick 不超速', () => {
    const buf = new PointerBuffer();
    // 800px 视口、24 世界跨度下右拖 300px 对应世界 -9 单位
    buf.push(300, 0, 800);
    const dt = 1 / 60;
    const speed = 12;
    let totalDx = 0;
    let ticks = 0;
    for (; ticks < 120; ticks++) {
      const cmd = buf.drain(dt, speed);
      expect(Math.hypot(cmd.dx, cmd.dz)).toBeLessThanOrEqual(speed * dt + 1e-6);
      totalDx += cmd.dx;
      if (buf.isEmpty()) break;
    }
    expect(Math.abs(totalDx)).toBeGreaterThanOrEqual(9 * 0.8);
    expect(totalDx).toBeLessThan(0); // 右拖对应世界 -X
  });

  it('clear() 立即清空待消化位移，不会在松手/切后台后继续漂移', () => {
    const buf = new PointerBuffer();
    buf.push(200, 100, 800);
    buf.clear();
    expect(buf.isEmpty()).toBe(true);
    expect(buf.drain(1 / 60, 12)).toEqual({ dx: 0, dz: 0 });
  });
});
