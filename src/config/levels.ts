import type { GateDef, LevelConfig } from '../sim/types';

export type { LevelConfig } from '../sim/types';

// 坐标约定：相机位于队伍后方朝 +Z 观察（+Y 向上），右手系下屏幕左方为世界 +X，屏幕右方为世界 -X。
const gates: GateDef[] = [];
let gateId = 1;
const pushGate = (
  x: number,
  z: number,
  op: GateDef['op'],
  value: number,
  color: GateDef['color'],
) => {
  gates.push({ id: gateId++, x, z, op, value, color });
};

// 屏幕左侧蓝门长街：两列 20 排 +1（共 40 个），后接 4 排 +5（共 8 个）
for (let r = 0; r < 20; r++) {
  pushGate(5.8, 16 + r * 3.3, 'add', 1, 'blue');
  pushGate(3.3, 16 + r * 3.3, 'add', 1, 'blue');
}
for (let r = 0; r < 4; r++) {
  pushGate(5.8, 84 + r * 3.4, 'add', 5, 'blue');
  pushGate(3.3, 84 + r * 3.4, 'add', 5, 'blue');
}

// 屏幕右侧 799 墙后超级大奖：1 块 +99 金门 + 2 块 +10
pushGate(-4.5, 17, 'add', 99, 'yellow');
pushGate(-4.5, 22, 'add', 10, 'blue');
pushGate(-4.5, 27, 'add', 10, 'blue');

export const LEVEL_1: LevelConfig = {
  name: '墨桥首战',
  initialBlue: 1,
  anchorStart: { x: 0, z: 2 },
  bounds: { minX: -7, maxX: 7, minZ: 0, maxAnchorZ: 135 },
  gates,
  pillars: [
    { id: 1, x: 4.5, z: 12, width: 4.6, depth: 1.4, hp: 3 },
    { id: 2, x: -4.5, z: 12, width: 4.6, depth: 1.4, hp: 799 },
  ],
  mobGroups: [
    { id: 1, cx: 0, cz: 15.5, count: 40, cols: 8, spacing: 0.55, activationRange: 4.8 },
    { id: 2, cx: 2.6, cz: 42, count: 20, cols: 5, spacing: 0.7, activationRange: 7.5 },
    { id: 3, cx: 2.6, cz: 60, count: 20, cols: 5, spacing: 0.7, activationRange: 7.5 },
    { id: 4, cx: 2.6, cz: 78, count: 20, cols: 5, spacing: 0.7, activationRange: 7.5 },
  ],
  firstBoss: { x: 0, z: 62, hp: 403, escort: 35 },
  maxWaves: 3,
  bossHpBase: 403,
  bossHpGrowth: 1.25,
  waveEscort: [35, 50, 65],
  waveSupplyOffsets: [
    [
      { dx: -5, dz: 12, op: 'add', value: 5 },
      { dx: 5, dz: 12, op: 'add', value: 5 },
      { dx: -5, dz: 18, op: 'add', value: 5 },
      { dx: 5, dz: 18, op: 'add', value: 5 },
      { dx: -3, dz: 23, op: 'add', value: 5 },
      { dx: 3, dz: 23, op: 'add', value: 5 },
    ],
    [
      { dx: -5.5, dz: 10, op: 'add', value: 5 },
      { dx: 5.5, dz: 10, op: 'add', value: 5 },
      { dx: -5.5, dz: 16, op: 'add', value: 5 },
      { dx: 5.5, dz: 16, op: 'add', value: 5 },
      { dx: -2.5, dz: 20, op: 'add', value: 10 },
      { dx: 2.5, dz: 20, op: 'add', value: 10 },
    ],
    [
      { dx: -5.5, dz: 10, op: 'add', value: 5 },
      { dx: 5.5, dz: 10, op: 'add', value: 5 },
      { dx: -5.5, dz: 16, op: 'add', value: 10 },
      { dx: 5.5, dz: 16, op: 'add', value: 10 },
      { dx: -2.5, dz: 21, op: 'add', value: 10 },
      { dx: 2.5, dz: 21, op: 'add', value: 10 },
    ],
  ],
};
