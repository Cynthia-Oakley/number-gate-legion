import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import {
  bossHpFor,
  gateAddScale,
  generateLevelConfig,
  initialBluePower,
  initialWeaponLevel,
  levelSeed,
  redBudgetFor,
  themeForLevel,
} from '../src/sim/levelGen';
import { blueEquivalent } from '../src/sim/systems/squad';
import { World } from '../src/sim/world';

describe('关卡种子与标准独立开局公式', () => {
  it('levelSeed 确定且不同关卡不同，initial 参数随关卡公式缩放', () => {
    expect(levelSeed(1)).toBe(levelSeed(1));
    expect(levelSeed(1)).not.toBe(levelSeed(2));
    expect(initialWeaponLevel(3, LEVEL_CURVE)).toBeGreaterThanOrEqual(0);
    const e1 = initialBluePower(1, LEVEL_CURVE);
    const e10 = initialBluePower(10, LEVEL_CURVE);
    expect(e1).toBeGreaterThan(0);
    expect(e10 / e1).toBeCloseTo(LEVEL_CURVE.levelGrowth ** 9, 0);
  });
});

describe('自相似难度公式与关卡计划不变量', () => {
  it('Boss HP/红预算按公共关卡与段因子缩放，而 +N 门面值只随关卡因子缩放不随段叠加膨胀', () => {
    const b11 = bossHpFor(1, 1, LEVEL_CURVE);
    const r11 = redBudgetFor(1, 1, LEVEL_CURVE);
    const factor = LEVEL_CURVE.bossHpLevelGrowth ** 4 * LEVEL_CURVE.bossHpSegmentGrowth ** 2;
    const redFactor = LEVEL_CURVE.levelGrowth ** 4 * LEVEL_CURVE.segmentGrowth ** 2;
    expect(b11).toBe(Math.round(LEVEL_CURVE.bossHpBase));
    expect(r11).toBe(Math.round(LEVEL_CURVE.redBudgetBase));
    expect(bossHpFor(5, 3, LEVEL_CURVE)).toBe(Math.round(LEVEL_CURVE.bossHpBase * factor));
    expect(redBudgetFor(5, 3, LEVEL_CURVE)).toBe(Math.round(LEVEL_CURVE.redBudgetBase * redFactor));
    expect(gateAddScale(5, 3, LEVEL_CURVE)).toBeCloseTo(LEVEL_CURVE.levelGrowth ** 4, 6);
    expect(gateAddScale(5, 1, LEVEL_CURVE)).toBe(gateAddScale(5, 4, LEVEL_CURVE));
  });

  it('同种子两次生成完全一致；groupId 互斥列不同 X 且不混装备门；石柱避开 Boss 交战区与越界', () => {
    for (const lvl of [1, 2, 5, 20, 100]) {
      const seed = levelSeed(lvl);
      const a = generateLevelConfig(lvl, seed, LEVEL_CURVE);
      const b = generateLevelConfig(lvl, seed, LEVEL_CURVE);
      expect(a).toEqual(b);
      const theme = themeForLevel(lvl);
      expect(a.segments.length).toBeGreaterThanOrEqual(theme.minSegments);
      expect(a.segments.length).toBeLessThanOrEqual(theme.maxSegments);

      for (const seg of a.segments) {
        expect(seg.playerHoldZ).toBe(seg.bossTriggerZ);
        const byGroup = new Map<number, typeof seg.gates>();
        for (const g of seg.gates) {
          expect(g.x).toBeGreaterThanOrEqual(a.bounds.minX);
          expect(g.x).toBeLessThanOrEqual(a.bounds.maxX);
          expect(g.z).toBeGreaterThanOrEqual(seg.zStart);
          expect(g.z).toBeLessThan(seg.bossTriggerZ);
          if (g.groupId !== undefined) {
            const arr = byGroup.get(g.groupId) ?? [];
            arr.push(g);
            byGroup.set(g.groupId, arr);
          }
        }
        for (const group of byGroup.values()) {
          expect(group.length).toBeGreaterThanOrEqual(2);
          expect(group.every((g) => g.kind === 'unit')).toBe(true);
          const xs = new Set(group.map((g) => g.x));
          expect(xs.size).toBe(group.length);
        }
        for (const p of seg.pillars) {
          expect(p.z).toBeLessThan(seg.bossTriggerZ - LEVEL_CURVE.engageClearMargin);
        }
        const budgetSum = seg.mobs.reduce((s, m) => s + (m.budget ?? 0), 0);
        if (seg.bosses.length > 0) {
          expect(budgetSum + seg.bosses.reduce((sum, b) => sum + b.escort, 0)).toBe(
            redBudgetFor(lvl, seg.index, LEVEL_CURVE),
          );
        } else {
          expect(budgetSum).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('World 支持 { level } 构造且初始当量精确为 initialBluePower、模型不超上限', () => {
    const w20 = new World({ level: 20 });
    expect(w20.blueEquivalent).toBe(initialBluePower(20, LEVEL_CURVE));
    expect(w20.blueCount).toBeLessThanOrEqual(w20.config.limits.blueSlotCap);
    expect(w20.blueCount).toBeGreaterThan(0);

    const w5 = new World({ level: 5, seed: levelSeed(5) });
    expect(blueEquivalent(w5)).toBe(w5.blueEquivalent);
    expect(w5.levelNumber).toBe(5);
  });
});
