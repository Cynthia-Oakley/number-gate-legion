import { describe, expect, it } from 'vitest';
import {
  blueTierColor,
  createBossRig,
  createSoldierGeometry,
  FACTION_COLORS,
  redTierColor,
  tierVisualScale,
} from '../src/render/geometryFactory';

describe('几何体兵种工厂', () => {
  it('createSoldierGeometry 生成非索引合并几何体，底面贴地且高度约 1', () => {
    const geo = createSoldierGeometry();
    const pos = geo.getAttribute('position');
    expect(pos).toBeDefined();
    expect(pos.count % 3).toBe(0);
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    expect(box).not.toBeNull();
    if (box) {
      expect(box.min.y).toBeGreaterThan(-0.02);
      expect(box.min.y).toBeLessThan(0.05);
      expect(box.max.y).toBeGreaterThan(0.8);
      expect(box.max.y).toBeLessThan(1.35);
    }
  });

  it('红蓝阵营与高亮色区分明显', () => {
    expect(FACTION_COLORS.blue).not.toBe(FACTION_COLORS.red);
    expect(FACTION_COLORS.blue).toBe(0x1e88ff);
    expect(FACTION_COLORS.red).toBe(0xe53935);
  });

  it('createBossRig 带有可独立旋转的锤子铰链与材质列表', () => {
    const rig = createBossRig();
    expect(rig.group).toBeDefined();
    expect(rig.hammerPivot.parent).toBeTruthy();
    expect(rig.bodyMaterials.length).toBeGreaterThan(0);
  });

  it('5 种 Boss rig 的 kind 与主色调色板互相可区分且默认 hammer 不变', () => {
    expect(createBossRig().kind).toBe('hammer');
    const kinds = ['hammer', 'charger', 'burn', 'freeze', 'meteor'] as const;
    const colors = new Set(kinds.map((k) => createBossRig(k).bodyMaterials[0].color.getHex()));
    expect(colors.size).toBeGreaterThanOrEqual(4);
    for (const k of kinds) expect(createBossRig(k).kind).toBe(k);
  });

  it('兵阶缩放与配色区分高阶兵种且 Lv1 保持基础阵营色', () => {
    expect(tierVisualScale(1)).toBe(1);
    expect(tierVisualScale(2)).toBeGreaterThan(1);
    expect(tierVisualScale(50)).toBeLessThanOrEqual(1.85);
    expect(blueTierColor(1)).toBe(FACTION_COLORS.blue);
    expect(blueTierColor(2)).not.toBe(blueTierColor(1));
    expect(redTierColor(1)).toBe(FACTION_COLORS.red);
    expect(redTierColor(2)).not.toBe(redTierColor(1));
  });
});
