import type { GateDef, LevelConfig } from '../sim/types';

export type { LevelConfig } from '../sim/types';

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

for (let i = 0; i < 26; i++) pushGate(-5.4, 15 + i * 1.8, 'add', 1, 'blue');
for (let i = 0; i < 14; i++) pushGate(-2.8, 16.8 + i * 1.8, 'add', 1, 'blue');
for (let j = 0; j < 8; j++) pushGate(-2.8, 43.2 + j * 2.0, 'add', 5, 'blue');

pushGate(4.5, 16, 'add', 99, 'yellow');
pushGate(4.5, 20, 'add', 10, 'blue');
pushGate(4.5, 24, 'add', 10, 'blue');

export const LEVEL_1: LevelConfig = {
  name: '墨桥首战',
  initialBlue: 1,
  anchorStart: { x: 0, z: 2 },
  bounds: { minX: -7, maxX: 7, minZ: 0, maxAnchorZ: 135 },
  gates,
  pillars: [
    { id: 1, x: -4.5, z: 12, width: 4.6, depth: 1.4, hp: 3 },
    { id: 2, x: 4.5, z: 12, width: 4.6, depth: 1.4, hp: 799 },
  ],
  mobGroups: [
    { id: 1, cx: 0, cz: 15.5, count: 40, cols: 8, spacing: 0.55, activationRange: 18 },
    { id: 2, cx: -4.5, cz: 28, count: 20, cols: 5, spacing: 0.7, activationRange: 16 },
    { id: 3, cx: -4.5, cz: 44, count: 20, cols: 5, spacing: 0.7, activationRange: 16 },
    { id: 4, cx: -4.5, cz: 60, count: 20, cols: 5, spacing: 0.7, activationRange: 16 },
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
