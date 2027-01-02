import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/config/balance';
import { LEVEL_CURVE } from '../src/config/levels';
import { TALENT_BALANCE } from '../src/config/talents';
import { buildGuideTabs, type GuideTab } from '../src/ui/guideData';

function pickTab(id: string): GuideTab {
  const t = buildGuideTabs().find((x) => x.id === id);
  if (!t) throw new Error(`missing guide tab ${id}`);
  return t;
}

describe('内置图鉴与新手教程内容（动态读配置 SSOT）', () => {
  it('按顺序提供新手教程/我方单位/敌方单位/中立单位四页签且条目完整唯一', () => {
    const tabs = buildGuideTabs();
    expect(tabs.map((t) => t.id)).toEqual(['tutorial', 'ally', 'enemy', 'neutral', 'talents']);
    expect(tabs.map((t) => t.label)).toEqual([
      '新手教程',
      '我方单位',
      '敌方单位',
      '中立单位',
      '天赋构筑',
    ]);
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
    expect(burnText).toContain(`${Math.round(100 / BALANCE.bossKinds.burn.laneCount)}%`);
    expect(burnText).toContain(`${BALANCE.bossKinds.burn.duration}s`);
    expect(burnText).toContain(`${BALANCE.bossKinds.burn.damageMul}`);
    expect(burnText).toContain('固定伤害');
    expect(burnText).not.toContain('最大生命百分比扣血');

    const meteorEntry = t.entries.find((e) => e.id === 'boss-meteor');
    if (!meteorEntry) throw new Error('missing boss-meteor entry');
    const meteorText = JSON.stringify(meteorEntry);
    expect(meteorText).toContain(
      `${BALANCE.bossKinds.meteor.waveCount * BALANCE.bossKinds.meteor.perWave} 颗`,
    );
    expect(meteorText).toContain('落点不追人');

    const bossRules =
      t.entries.find((e) => e.id === 'tut-boss-rules') ??
      pickTab('tutorial').entries.find((e) => e.id === 'tut-boss-rules');
    const rulesText = JSON.stringify(bossRules);
    expect(rulesText).toContain('虚弱');
    expect(rulesText).toContain(`${BALANCE.boss.recoverDamageMul} 倍`);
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
    cfg.bossKinds.burn.damageMul = 0.31;
    cfg.bossKinds.burn.recover = 3.3;
    cfg.bossKinds.meteor.waveCount = 4;
    cfg.boss.recoverDamageMul = 1.6;
    curve.pillarHighHp = 555;
    const tabs = buildGuideTabs(cfg, curve);
    const all = JSON.stringify(tabs);
    expect(all).toContain('K=4');
    expect(all).toContain('77');
    expect(all).toContain('0.31');
    expect(all).toContain('3.3s');
    expect(all).toContain('8 颗');
    expect(all).toContain('1.6 倍');
    expect(all).toContain('555');
  });

  it('天赋构筑页签列出全部 18 张卡与护盾/破盾/攻速规则且数值随配置同步', () => {
    const t = pickTab('talents');
    const all = JSON.stringify(t);
    for (const kw of [
      '能量护盾',
      '破盾震波',
      '精钢铁甲',
      '战地急救',
      '急速箭袋',
      '疾风战靴',
      '踏冰者',
      '扇面散射',
      '精锐齐射',
      '连锁闪电',
      '战斗狂热',
      '军需补给',
      '65%',
    ]) {
      expect(all).toContain(kw);
    }
    const cfg = structuredClone(BALANCE);
    const curve = structuredClone(LEVEL_CURVE);
    const tb = structuredClone(TALENT_BALANCE);
    tb.shield.absorbRatio = 0.77;
    tb.attackSpeed.perStack = 0.33;
    const customTabs = buildGuideTabs(cfg, curve, tb);
    const tt = JSON.stringify(customTabs.find((x) => x.id === 'talents'));
    expect(tt).toContain('77%');
    expect(tt).toContain('33%');
  });
});
