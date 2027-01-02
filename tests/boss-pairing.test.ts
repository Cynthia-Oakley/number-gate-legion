import { describe, expect, it } from 'vitest';
import { LEVEL_CURVE } from '../src/config/levels';
import {
  bossPairKey,
  generateEndlessSegment,
  generateLevelConfig,
  pickSecondBossKind,
} from '../src/sim/levelGen';
import type { BossKind } from '../src/sim/types';
import { createRng } from '../src/sim/rng';

const DENIAL = new Set<BossKind>(LEVEL_CURVE.bossDenialKinds);

describe('双 Boss 组合黑名单与精选连招权重', () => {
  it('bossPairKey 与参数顺序无关', () => {
    expect(bossPairKey('hammer', 'freeze')).toBe(bossPairKey('freeze', 'hammer'));
  });

  it('1–6 关与无尽 1–40 段数千种子下：双 Boss 必异种，区域压制 Boss 同屏不超过 1 只（burn+meteor 恒为 0）', () => {
    let dualCount = 0;
    let burnMeteorPairs = 0;
    let sameKindPairs = 0;
    let overDenialPairs = 0;

    for (let level = 1; level <= 6; level++) {
      for (let s = 0; s < 200; s++) {
        const lc = generateLevelConfig(level, 10_000 + s, LEVEL_CURVE);
        for (const seg of lc.segments) {
          if (seg.bosses.length !== 2) continue;
          dualCount++;
          const kinds = seg.bosses.map((b) => b.kind);
          if (kinds[0] === kinds[1]) sameKindPairs++;
          if (
            (kinds[0] === 'burn' && kinds[1] === 'meteor') ||
            (kinds[0] === 'meteor' && kinds[1] === 'burn')
          ) {
            burnMeteorPairs++;
          }
          if (kinds.filter((k) => DENIAL.has(k)).length > LEVEL_CURVE.maxDenialBossesPerSegment) {
            overDenialPairs++;
          }
        }
      }
    }

    for (let idx = 1; idx <= 40; idx++) {
      for (let s = 0; s < 50; s++) {
        const seg = generateEndlessSegment(idx, 20_000 + s, LEVEL_CURVE);
        if (seg.bosses.length !== 2) continue;
        dualCount++;
        const kinds = seg.bosses.map((b) => b.kind);
        if (kinds[0] === kinds[1]) sameKindPairs++;
        if (
          (kinds[0] === 'burn' && kinds[1] === 'meteor') ||
          (kinds[0] === 'meteor' && kinds[1] === 'burn')
        ) {
          burnMeteorPairs++;
        }
        if (kinds.filter((k) => DENIAL.has(k)).length > LEVEL_CURVE.maxDenialBossesPerSegment) {
          overDenialPairs++;
        }
      }
    }

    expect(dualCount).toBeGreaterThan(1000);
    expect(burnMeteorPairs).toBe(0);
    expect(sameKindPairs).toBe(0);
    expect(overDenialPairs).toBe(0);
  });

  it('精选连招权重生效：freeze+hammer 在开启组合权重后比纯基础权重更常出现', () => {
    const countPair = (mulMap: Record<string, number>) => {
      const curve = { ...LEVEL_CURVE, bossPairWeightMul: mulMap };
      let n = 0;
      for (let s = 0; s < 600; s++) {
        const lc = generateLevelConfig(6, 30_000 + s, curve);
        for (const seg of lc.segments) {
          if (seg.bosses.length !== 2) continue;
          const key = bossPairKey(seg.bosses[0].kind, seg.bosses[1].kind);
          if (key === bossPairKey('freeze', 'hammer')) n++;
        }
      }
      return n;
    };
    const base = countPair({});
    const boosted = countPair(LEVEL_CURVE.bossPairWeightMul);
    expect(base).toBeGreaterThan(0);
    expect(boosted).toBeGreaterThan(base);
  });

  it('pickSecondBossKind 在候选全被规则禁掉时安全兜底不抛错', () => {
    const weights: Record<BossKind, number> = {
      hammer: 0,
      charger: 0,
      burn: 1,
      freeze: 0,
      meteor: 1,
    };
    const k = pickSecondBossKind('meteor', weights, LEVEL_CURVE, createRng(5));
    expect(k).not.toBe('meteor');
    expect(DENIAL.has(k)).toBe(false);
  });
});
