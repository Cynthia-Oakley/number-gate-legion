export type GateOp = 'add' | 'sub' | 'mul';
export type GateColor = 'blue' | 'yellow' | 'red';

export interface GateDef {
  id: number;
  x: number;
  z: number;
  op: GateOp;
  value: number;
  color: GateColor;
}

export interface PillarDef {
  id: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  hp: number;
}

export interface MobGroupDef {
  id: number;
  cx: number;
  cz: number;
  count: number;
  cols: number;
  spacing: number;
  activationRange: number;
}

export interface WaveSupplyGate {
  dx: number;
  dz: number;
  op: GateOp;
  value: number;
}

export interface LevelConfig {
  name: string;
  initialBlue: number;
  anchorStart: { x: number; z: number };
  bounds: { minX: number; maxX: number; minZ: number; maxAnchorZ: number };
  gates: GateDef[];
  pillars: PillarDef[];
  mobGroups: MobGroupDef[];
  firstBoss: { x: number; z: number; hp: number; escort: number };
  maxWaves: number;
  bossHpBase: number;
  bossHpGrowth: number;
  waveEscort: number[];
  waveSupplyOffsets: WaveSupplyGate[][];
}

export interface GateState extends GateDef {
  alive: boolean;
}

export interface PillarState extends PillarDef {
  maxHp: number;
  alive: boolean;
}

export interface BossState {
  id: number;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  wave: number;
  state: 'approach' | 'windup' | 'recover';
  timer: number;
  lockX: number;
  lockZ: number;
}

export interface InputCommand {
  dx: number;
  dz: number;
}

export type SimEvent =
  | { type: 'gate'; x: number; z: number; label: string; added: number }
  | { type: 'shoot'; count: number }
  | { type: 'mobDie'; x: number; z: number; faction: 'blue' | 'red' }
  | { type: 'pillarHit'; pillarId: number }
  | { type: 'pillarBreak'; pillarId: number; x: number; z: number }
  | { type: 'slam'; x: number; z: number; radius: number; killed: number }
  | { type: 'bossDie'; x: number; z: number }
  | { type: 'waveStart'; wave: number }
  | { type: 'gameOver'; victory: boolean };
