import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import { generateEndlessSegment } from '../src/sim/levelGen';
import { World } from '../src/sim/world';
import {
  generateRunSeed,
  loadEndlessBest,
  nextEndlessBest,
  saveEndlessBest,
} from '../src/ui/progress';

describe('无尽模式生成规则与惰性扩展', () => {
  it('第1段伏击、第2段单Boss、里程碑每6段强制补给、武器门恒1、难度随ES上升且种子可控', () => {
    const baseSeed = 555;
    const segs = Array.from({ length: 20 }, (_, i) =>
      generateEndlessSegment(i + 1, baseSeed, LEVEL_CURVE),
    );
    expect(segs[0].kind).toBe('ambush');
    expect(segs[0].bosses.length).toBe(0);
    expect(segs[1].kind).toBe('boss');
    expect(segs[1].bosses.length).toBe(1);
    for (const idx of [1, 2]) {
      expect(segs[idx - 1].kind).not.toBe('elite');
      expect(segs[idx - 1].bosses.length).toBeLessThanOrEqual(1);
    }
    for (const idx of [6, 12, 18]) {
      expect(segs[idx - 1].kind).toBe('supply');
      expect(segs[idx - 1].bosses.length).toBe(0);
    }
    for (const s of segs) {
      expect(s.index).toBeGreaterThanOrEqual(1);
      expect(s.endZ).toBe(s.bossTriggerZ);
      for (const g of s.gates) {
        if (g.kind === 'weapon') {
          expect(g.value).toBe(LEVEL_CURVE.weaponGateValue);
          expect(g.value).toBe(1);
          expect(g.projectileKind).toBeDefined();
        }
      }
    }

    const earlyHp = Math.max(...segs.slice(0, 4).flatMap((s) => s.bosses.map((b) => b.hp)));
    const lateHp = Math.max(...segs.slice(11, 20).flatMap((s) => s.bosses.map((b) => b.hp)));
    expect(lateHp).toBeGreaterThan(earlyHp * 2);

    const again = Array.from({ length: 20 }, (_, i) =>
      generateEndlessSegment(i + 1, baseSeed, LEVEL_CURVE),
    );
    expect(again).toEqual(segs);
    const other = Array.from({ length: 20 }, (_, i) =>
      generateEndlessSegment(i + 1, baseSeed + 1, LEVEL_CURVE),
    );
    const sig = (arr: typeof segs) =>
      arr.map((s) => `${s.kind}:${s.bosses.map((b) => b.kind).join(',')}`).join('|');
    expect(sig(other)).not.toBe(sig(segs));
  });

  it('World 无尽初始段按无尽规则生成，长推超初始段数仍 playing 且 zStart 等距连续', () => {
    const w = new World({ runMode: 'endless', seed: 4321 });
    expect(w.level.segments[0].kind).toBe('ambush');
    expect(w.level.segments[1].kind).toBe('boss');
    const initialCount = w.level.segments.length;
    let guard = 0;
    while (w.currentSegment < 15 && guard++ < 60 * 120) {
      for (let i = 0; i < w.blueCount; i++) w.bhp[i] = 1e9;
      for (const b of w.bosses) b.hp = 0;
      w.anchorHoldZ = null;
      while (w.pendingTalentChoices.length > 0) w.chooseTalent(w.pendingTalentChoices[0]);
      w.tick(1 / 60, { dx: 0, dz: 0 });
      expect(w.phase).not.toBe('victory');
      if (w.phase !== 'playing') break;
    }
    expect(w.phase).toBe('playing');
    expect(w.currentSegment).toBeGreaterThanOrEqual(10);
    expect(w.level.segments.length).toBeGreaterThanOrEqual(w.currentSegment);
    expect(w.level.segments.length).toBeGreaterThan(initialCount);
    for (let i = 1; i < w.level.segments.length; i++) {
      expect(w.level.segments[i].zStart - w.level.segments[i - 1].zStart).toBeCloseTo(
        w.curve.endlessSegmentLength,
        5,
      );
    }
  });
});

describe('无尽最佳纪录与运行种子', () => {
  it('nextEndlessBest 各项取最大；load/save 往返一致且异常降级不抛错', () => {
    expect(nextEndlessBest({ bestSegment: 5, bestBossKills: 9 }, 4, 12)).toEqual({
      bestSegment: 5,
      bestBossKills: 12,
    });
    expect(nextEndlessBest({ bestSegment: 5, bestBossKills: 9 }, 8, 3)).toEqual({
      bestSegment: 8,
      bestBossKills: 9,
    });

    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    expect(loadEndlessBest(storage)).toEqual({ bestSegment: 0, bestBossKills: 0 });
    saveEndlessBest(storage, 11, 23);
    expect(loadEndlessBest(storage)).toEqual({ bestSegment: 11, bestBossKills: 23 });

    map.set('ngl:endlessBestSegment', 'bad');
    expect(loadEndlessBest(storage)).toEqual({ bestSegment: 0, bestBossKills: 23 });
    map.set('ngl:endlessBestBossKills', '-4');
    expect(loadEndlessBest(storage)).toEqual({ bestSegment: 0, bestBossKills: 0 });

    const bad = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadEndlessBest(bad)).toEqual({ bestSegment: 0, bestBossKills: 0 });
    expect(() => saveEndlessBest(bad, 5, 5)).not.toThrow();
    expect(loadEndlessBest(null)).toEqual({ bestSegment: 0, bestBossKills: 0 });
  });

  it('generateRunSeed 默认与注入随机源均返回 uint32 非负整数且随随机值变化', () => {
    const a = generateRunSeed(() => 0.5);
    expect(Number.isInteger(a)).toBe(true);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
    expect(generateRunSeed(() => 0.5)).toBe(a);
    expect(generateRunSeed(() => 0.1)).not.toBe(a);
    const natural = generateRunSeed();
    expect(Number.isInteger(natural)).toBe(true);
    expect(natural).toBeGreaterThanOrEqual(0);
  });
});
