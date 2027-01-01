import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance';
import { LEVEL_CURVE } from '../src/config/levels';
import {
  bossSpawnHp,
  generateLevelConfig,
  hashCombine,
  redBudgetFor,
  splitBossShares,
  splitIntegerBudget,
  themeForLevel,
} from '../src/sim/levelGen';
import { redHpMul } from '../src/sim/systems/squad';
import { World } from '../src/sim/world';
import { makeTestConfig, makeTestLevel } from './helpers';

describe('六类关卡主题与段模板生成器', () => {
  it('themeForLevel 映射确定：第1关 intro，第2-6关互不相同且第7关循环；同种子生成完全一致', () => {
    expect(themeForLevel(1).id).toBe('intro');
    const ids = [1, 2, 3, 4, 5, 6].map((l) => themeForLevel(l).id);
    expect(new Set(ids.slice(1)).size).toBe(5);
    expect(themeForLevel(7).id).toBe(themeForLevel(2).id);
    expect(hashCombine(123, 456)).toBe(hashCombine(123, 456));
    expect(hashCombine(123, 456)).not.toBe(hashCombine(123, 457));
    for (const lvl of [1, 2, 3, 4, 5, 6, 12]) {
      expect(generateLevelConfig(lvl, 777, LEVEL_CURVE)).toEqual(
        generateLevelConfig(lvl, 777, LEVEL_CURVE),
      );
    }
  });

  it('段数可变且在主题区间内、末段必有 Boss、第1关全段 Boss<=1 且全为重锤单 Boss', () => {
    const countSet = new Set<number>();
    for (let lvl = 2; lvl <= 12; lvl++) {
      const theme = themeForLevel(lvl);
      const cfg = generateLevelConfig(lvl, 1000 + lvl * 17, LEVEL_CURVE);
      expect(cfg.segments.length).toBeGreaterThanOrEqual(theme.minSegments);
      expect(cfg.segments.length).toBeLessThanOrEqual(theme.maxSegments);
      countSet.add(cfg.segments.length);
      const last = cfg.segments[cfg.segments.length - 1];
      expect(last.bosses.length).toBeGreaterThanOrEqual(1);
    }
    expect(countSet.size).toBeGreaterThanOrEqual(2);

    for (let seed = 1; seed <= 15; seed++) {
      const cfg = generateLevelConfig(1, seed * 31, LEVEL_CURVE);
      expect(cfg.segments.length).toBeGreaterThanOrEqual(4);
      expect(cfg.segments.length).toBeLessThanOrEqual(4);
      for (const seg of cfg.segments) {
        expect(seg.bosses.length).toBeLessThanOrEqual(1);
        for (const b of seg.bosses) expect(b.kind).toBe('hammer');
      }
      expect(cfg.segments[cfg.segments.length - 1].bosses.length).toBe(1);
    }
  });

  it('不同主题 Boss 类型分布与兵种权重体现真实结构差异且存在双 Boss 组合', () => {
    const kindsByTheme = new Map<string, Set<string>>();
    let sawDual = false;
    let sawSupply = false;
    let sawAmbush = false;
    let sawElite = false;
    const dualHpList: number[] = [];

    for (let lvl = 2; lvl <= 6; lvl++) {
      const theme = themeForLevel(lvl);
      const cfg = generateLevelConfig(lvl, 777, LEVEL_CURVE);
      const set = new Set<string>();
      for (const seg of cfg.segments) {
        if (seg.kind === 'supply') sawSupply = true;
        if (seg.kind === 'ambush') sawAmbush = true;
        if (seg.kind === 'elite') sawElite = true;
        if (seg.bosses.length === 2) {
          sawDual = true;
          dualHpList.push(seg.bosses[0].hp);
        }
        for (const b of seg.bosses) set.add(b.kind);
      }
      kindsByTheme.set(theme.id, set);
    }

    expect(kindsByTheme.get('frost')?.has('freeze')).toBe(true);
    expect(kindsByTheme.get('ember')?.has('burn')).toBe(true);
    expect(kindsByTheme.get('meteorVolley')?.has('meteor')).toBe(true);
    expect(sawDual).toBe(true);
    expect(sawAmbush).toBe(true);
    expect(sawElite || sawSupply).toBe(true);

    const shares = splitBossShares(1001, 2);
    expect(shares[0] + shares[1]).toBe(1001);
    expect(Math.abs(shares[0] - shares[1])).toBeLessThanOrEqual(1);
    expect(bossSpawnHp(1000, 1, 2, false, LEVEL_CURVE)).toBeLessThan(
      bossSpawnHp(1000, 1, 1, false, LEVEL_CURVE),
    );
  });

  it('每组 mob 预算可被对应兵种 hpMul 整除且运行时刷入后 redEquivalent 精确等于投入预算', () => {
    for (let lvl = 1; lvl <= 8; lvl++) {
      const cfg = generateLevelConfig(lvl, 555 + lvl, LEVEL_CURVE);
      for (const seg of cfg.segments) {
        let sumBudget = 0;
        for (const m of seg.mobs) {
          const hpMul = redHpMul(m.rkind ?? 0, BALANCE);
          expect(m.budget ?? 0).toBeGreaterThan(0);
          expect((m.budget ?? 0) % hpMul).toBe(0);
          sumBudget += m.budget ?? 0;
        }
        if (seg.kind === 'boss' || seg.kind === 'elite') {
          const escortSum = seg.bosses.reduce((s, b) => s + b.escort, 0);
          expect(sumBudget + escortSum).toBe(redBudgetFor(lvl, seg.index, LEVEL_CURVE));
          for (const b of seg.bosses) {
            expect(Number.isInteger(b.hp)).toBe(true);
            expect(b.hp).toBeGreaterThan(0);
          }
        }
        const world = new World(
          {
            level: 1,
            runMode: 'levels',
            config: makeTestConfig(),
            levelConfig: makeTestLevel({ segments: [seg], initialBlue: 10 }),
          },
          42,
        );
        world.redCount = 0;
        world.loadSegmentContent(seg);
        expect(world.redEquivalent).toBe(sumBudget);
      }
    }
    void splitIntegerBudget;
  });

  it('门柱位置与武器门弹种约束、相邻段衔接安全间距不变量成立', () => {
    const minOffset = 10;
    for (const lvl of [1, 2, 3, 4, 5, 6, 7, 20]) {
      const cfg = generateLevelConfig(lvl, 909 + lvl, LEVEL_CURVE);
      for (let i = 0; i < cfg.segments.length; i++) {
        const seg = cfg.segments[i];
        expect(seg.endZ).toBe(seg.bossTriggerZ);
        for (const g of seg.gates) {
          expect(g.x).toBeGreaterThanOrEqual(cfg.bounds.minX);
          expect(g.x).toBeLessThanOrEqual(cfg.bounds.maxX);
          expect(g.z).toBeGreaterThanOrEqual(seg.zStart + 10);
          expect(g.z).toBeLessThan(seg.bossTriggerZ - 4);
          if (g.kind === 'weapon') {
            expect(g.projectileKind).toBeDefined();
            expect(g.value).toBe(1);
          }
        }
        for (const p of seg.pillars) {
          expect(p.z).toBeLessThan(seg.bossTriggerZ - LEVEL_CURVE.engageClearMargin);
        }
        for (const m of seg.mobs) {
          expect(m.cz).toBeGreaterThanOrEqual(seg.zStart + 20);
          expect(m.cz).toBeLessThan(seg.bossTriggerZ - 5);
        }
        const next = cfg.segments[i + 1];
        if (next) {
          expect(seg.endZ + 11 * 1.0 + 3).toBeLessThan(next.zStart + minOffset);
          expect(seg.endZ + 11 * 1.0 + 3).toBeLessThan(next.zStart + 12);
        }
      }
    }
  });
});
