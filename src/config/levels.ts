import type { GateDef, LevelConfig, SegmentDef } from '../sim/types';

export type { LevelConfig } from '../sim/types';

// 坐标约定：相机位于队伍后方朝 +Z 观察（+Y 向上），右手系下屏幕左方为世界 +X，屏幕右方为世界 -X。
// PR1 静态关卡占位：Task 9 将替换为基于 LevelCurveConfig 的程序化多关卡生成。
function buildStaticSegments(): SegmentDef[] {
  const segments: SegmentDef[] = [];
  let gid = 1;
  const segLen = 130;
  for (let s = 1; s <= 4; s++) {
    const zStart = (s - 1) * segLen;
    const bossTriggerZ = s * segLen - 26;
    const gates: GateDef[] = [];
    // 左路（+X）微门链
    for (let i = 0; i < 12; i++) {
      gates.push({
        id: gid++,
        x: 5.8,
        z: zStart + 12 + i * 3.2,
        kind: 'unit',
        op: 'add',
        value: 1,
        color: 'blue',
      });
    }
    // 右路（-X）大加法门与乘法门
    gates.push({
      id: gid++,
      x: -4.8,
      z: zStart + 18,
      kind: 'unit',
      op: 'add',
      value: 10,
      color: 'yellow',
    });
    gates.push({
      id: gid++,
      x: -4.8,
      z: zStart + 34,
      kind: 'unit',
      op: 'mul',
      value: 2,
      color: 'yellow',
    });
    gates.push({
      id: gid++,
      x: 0,
      z: zStart + 48,
      kind: 'unit',
      op: 'add',
      value: 5 * s,
      color: 'blue',
    });
    gates.push({
      id: gid++,
      x: -2.2,
      z: zStart + 26,
      kind: 'weapon',
      op: 'add',
      value: 1,
      color: 'blue',
    });

    segments.push({
      index: s,
      zStart,
      bossTriggerZ,
      playerHoldZ: bossTriggerZ,
      gates,
      pillars: [
        { id: s * 10 + 1, x: 5.8, z: zStart + 8, width: 4.2, depth: 1.4, hp: 3 },
        { id: s * 10 + 2, x: -4.8, z: zStart + 12, width: 4.2, depth: 1.4, hp: 799 },
      ],
      mobs: [
        {
          id: s * 10 + 3,
          cx: 0,
          cz: zStart + 60,
          count: 20 + s * 6,
          cols: 8,
          spacing: 0.6,
          activationRange: 24,
        },
      ],
      boss: { x: 0, z: bossTriggerZ + 18, hp: 600 + s * 260, escort: 20 + s * 6 },
      slamDamage: 8 + (s - 1) * 4,
    });
  }
  return segments;
}

export const LEVEL_1: LevelConfig = {
  name: '墨桥首战',
  initialBlue: 6,
  anchorStart: { x: 0, z: 2 },
  bounds: { minX: -9, maxX: 9 },
  segments: buildStaticSegments(),
};
