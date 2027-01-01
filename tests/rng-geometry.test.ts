import { describe, expect, it } from 'vitest';
import { pushCircleOutOfAabb, segmentAabbT, segmentCircleT } from '../src/sim/geometry';
import { createRng, hash01 } from '../src/sim/rng';

describe('rng', () => {
  it('同 seed 产生完全相同的序列且值域在 [0,1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 30 }, () => a());
    const seqB = Array.from({ length: 30 }, () => b());
    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    const c = createRng(43);
    expect(Array.from({ length: 30 }, () => c())).not.toEqual(seqA);
  });

  it('hash01 对同一整数稳定且在 [0,1)', () => {
    for (let i = 0; i < 100; i++) {
      const v = hash01(i);
      expect(v).toBe(hash01(i));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('geometry', () => {
  it('segmentCircleT 返回最早交点参数，起点在圆内返回 0，不相交返回 null', () => {
    expect(segmentCircleT(0, 0, 10, 0, 5, 0, 1)).toBeCloseTo(0.4, 6);
    expect(segmentCircleT(5, 0, 15, 0, 5, 0, 1)).toBe(0);
    expect(segmentCircleT(0, 0, 10, 0, 5, 5, 1)).toBeNull();
  });

  it('segmentAabbT 计算最早入射参数', () => {
    expect(segmentAabbT(0, 0, 10, 0, 4, 6, -1, 1)).toBeCloseTo(0.4, 6);
    expect(segmentAabbT(0, 0, 3, 0, 4, 6, -1, 1)).toBeNull();
  });

  it('pushCircleOutOfAabb 将重叠圆推出矩形外且保留分离距离', () => {
    const out = pushCircleOutOfAabb(-4.5, 0, 1, -5, -1, -2, 2);
    const dx = Math.max(-5 - out.x, 0, out.x - -1);
    const dz = Math.max(-2 - out.z, 0, out.z - 2);
    expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(1 - 1e-6);
  });
});
