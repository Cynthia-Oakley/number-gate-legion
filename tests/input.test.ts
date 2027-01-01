import { describe, expect, it } from 'vitest';
import { computeKeyDirection, PointerBuffer, pointerDeltaToWorld } from '../src/input';

describe('一维横向输入换算（屏幕左 = +X，屏幕右 = -X，无纵向移动）', () => {
  it('A/左方向键向屏幕左（+X），D/右方向键向屏幕右（-X），W/S/上下键完全无效', () => {
    const a = computeKeyDirection(new Set(['KeyA']), 0.1, 14);
    expect(a.dz).toBe(0);
    expect(a.dx).toBeCloseTo(1.4, 8);
    expect(computeKeyDirection(new Set(['ArrowLeft']), 0.1, 14).dx).toBeCloseTo(1.4, 8);
    const d = computeKeyDirection(new Set(['KeyD']), 0.1, 14);
    expect(d.dz).toBe(0);
    expect(d.dx).toBeCloseTo(-1.4, 8);
    expect(computeKeyDirection(new Set(['ArrowRight']), 0.1, 14).dx).toBeCloseTo(-1.4, 8);
    expect(computeKeyDirection(new Set(['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown']), 0.1, 14)).toEqual(
      {
        dx: 0,
        dz: 0,
      },
    );
    const both = computeKeyDirection(new Set(['KeyW', 'KeyD']), 0.1, 14);
    expect(both.dz).toBe(0);
    expect(both.dx).toBeCloseTo(-1.4, 8);
  });

  it('横向拖动像素映射为世界 X 且 dz 恒为 0，异常视口不产生 NaN', () => {
    expect(pointerDeltaToWorld(80, 800, 24)).toEqual({ dx: -2.4, dz: 0 });
    expect(pointerDeltaToWorld(80, 0, 24)).toEqual({ dx: 0, dz: 0 });
    expect(pointerDeltaToWorld(Number.NaN, 800, 24)).toEqual({ dx: 0, dz: 0 });
  });
});

describe('一维 PointerBuffer 快甩不丢横向位移', () => {
  it('快甩 300px 分多 tick 限速消化，总横向位移保留 >=80% 且不超速、dz 恒 0', () => {
    const buf = new PointerBuffer();
    buf.push(300, 800);
    const dt = 1 / 60;
    const speed = 14;
    let totalDx = 0;
    for (let ticks = 0; ticks < 120; ticks++) {
      const cmd = buf.drain(dt, speed);
      expect(cmd.dz).toBe(0);
      expect(Math.abs(cmd.dx)).toBeLessThanOrEqual(speed * dt + 1e-6);
      totalDx += cmd.dx;
      if (buf.isEmpty()) break;
    }
    expect(totalDx).toBeLessThan(0);
    expect(Math.abs(totalDx)).toBeGreaterThanOrEqual(9 * 0.8);
  });

  it('clear() 立即清空待消化横向位移', () => {
    const buf = new PointerBuffer();
    buf.push(200, 800);
    buf.clear();
    expect(buf.isEmpty()).toBe(true);
    expect(buf.drain(1 / 60, 14)).toEqual({ dx: 0, dz: 0 });
  });
});
