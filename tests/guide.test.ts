import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance';
import { LEVEL_CURVE } from '../src/config/levels';
import { buildGuideTabs, type GuideTab } from '../src/ui/guideData';

function pickTab(id: string): GuideTab {
  const t = buildGuideTabs().find((x) => x.id === id);
  if (!t) throw new Error(`missing guide tab ${id}`);
  return t;
}

describe('内置图鉴与新手教程内容（动态读配置 SSOT）', () => {
  it('按顺序提供新手教程/我方单位/敌方单位/中立单位四页签且条目完整唯一', () => {
    const tabs = buildGuideTabs();
    expect(tabs.map((t) => t.id)).toEqual(['tutorial', 'ally', 'enemy', 'neutral']);
    expect(tabs.map((t) => t.label)).toEqual(['新手教程', '我方单位', '敌方单位', '中立单位']);
    const ids = new Set<string>();
    for (const t of tabs) {
      expect(t.intro.length).toBeGreaterThan(8);
      expect(t.entries.length).toBeGreaterThanOrEqual(5);
      for (const e of t.entries) {
        expect(ids.has(e.id)).toBe(false);
        ids.add(e.id);
        expect(e.title.length).toBeGreaterThan(1);
        expect(e.bullets.length).toBeGreaterThanOrEqual(2);
        expect(e.badge.bg).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(JSON.stringify(e)).not.toContain('undefined');
        expect(JSON.stringify(e)).not.toContain('NaN');
      }
    }
  });

  it('新手教程覆盖横移操作、快捷键、选门临界、读面板与关卡/无尽规则', () => {
    const t = pickTab('tutorial');
    const all = JSON.stringify(t.entries);
    for (const kw of [
      'A/D',
      'Esc',
      'R',
      '临界',
      '理论 DPS',
      '一级兵当量',
      '固定种子',
      '最佳纪录',
      '随机种子',
    ]) {
      expect(all).toContain(kw);
    }
  });

  it('我方单位覆盖守恒合成、武器流数与四种弹种机制及发射快照锁定', () => {
    const t = pickTab('ally');
    const all = JSON.stringify(t.entries);
    for (const kw of [
      `K=${BALANCE.tier.mergeK}`,
      `${BALANCE.limits.blueSlotCap}`,
      `${BALANCE.weapon.maxStreams}`,
      '烈焰',
      '寒冰',
      '穿透',
      '快照',
    ]) {
      expect(all).toContain(kw);
    }
    expect(all).toContain(`${Math.round(BALANCE.weaponKinds.fire.splashRatio * 100)}%`);
  });

  it('敌方单位覆盖四兵种、红矛石柱掩体与五类 Boss（含新版灼烧 DoT 不叠伤说明）', () => {
    const t = pickTab('enemy');
    const all = JSON.stringify(t.entries);
    for (const kw of [
      '近战',
      '盾兵',
      '冲锋',
      '投矛',
      '石柱',
      '重锤',
      '冲撞',
      '灼烧',
      '冻结',
      '落石',
    ]) {
      expect(all).toContain(kw);
    }
    const burnEntry = t.entries.find((e) => e.id === 'boss-burn');
    if (!burnEntry) throw new Error('missing boss-burn entry');
    const burnText = JSON.stringify(burnEntry);
    expect(burnText).toContain(`${Math.round(BALANCE.bossKinds.burn.hpTickRatio * 100)}%`);
    expect(burnText).toContain(`${BALANCE.bossKinds.burn.duration}s`);
    expect(burnText).toContain('重叠');
    expect(burnText).toContain('只');
  });

  it('中立单位覆盖加减乘法门、互斥与微门链、武器门面值规则与石柱双阻挡', () => {
    const t = pickTab('neutral');
    const all = JSON.stringify(t.entries);
    for (const kw of [
      '+N',
      '×m',
      '互斥',
      '微门链',
      `${BALANCE.gate.weaponHalfWidth}`,
      `${LEVEL_CURVE.pillarLowHp}`,
      `${LEVEL_CURVE.pillarHighHp}`,
      '蓝箭',
      '红矛',
    ]) {
      expect(all).toContain(kw);
    }
  });

  it('关键参数改动后文案同步变化（不维护第二份手抄参数）', () => {
    const cfg = structuredClone(BALANCE);
    const curve = structuredClone(LEVEL_CURVE);
    cfg.tier.mergeK = 4;
    cfg.limits.blueSlotCap = 77;
    cfg.bossKinds.burn.hpTickRatio = 0.31;
    cfg.bossKinds.burn.recover = 3.3;
    curve.pillarHighHp = 555;
    const tabs = buildGuideTabs(cfg, curve);
    const all = JSON.stringify(tabs);
    expect(all).toContain('K=4');
    expect(all).toContain('77');
    expect(all).toContain('31%');
    expect(all).toContain('3.3s');
    expect(all).toContain('555');
  });
});
