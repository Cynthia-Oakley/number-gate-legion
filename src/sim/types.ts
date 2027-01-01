export type GateOp = 'add' | 'sub' | 'mul';
export type GateKind = 'unit' | 'weapon';
export type GateColor = 'blue' | 'yellow' | 'red';

export interface GateDef {
  id: number;
  x: number;
  z: number;
  kind: GateKind;
  op: GateOp;
  value: number;
  color: GateColor;
  groupId?: number;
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
  budget?: number;
  cols: number;
  spacing: number;
  activationRange: number;
}

export interface SegmentDef {
  index: number;
  zStart: number;
  bossTriggerZ: number;
  playerHoldZ: number;
  gates: GateDef[];
  pillars: PillarDef[];
  mobs: MobGroupDef[];
  boss: { x: number; z: number; hp: number; escort: number; reinforceBudget?: number };
  slamDamage: number;
}

export interface LevelConfig {
  name: string;
  initialBlue: number;
  anchorStart: { x: number; z: number };
  bounds: { minX: number; maxX: number };
  segments: SegmentDef[];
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
  slamDamage: number;
  elapsed: number;
  reinforceTimer: number;
  reinforceBudget: number;
}

export interface InputCommand {
  dx: number;
  dz: number;
}

export type SimEvent =
  | { type: 'gate'; x: number; z: number; label: string; added: number; kind?: GateKind }
  | { type: 'shoot'; count: number }
  | { type: 'mobDie'; x: number; z: number; faction: 'blue' | 'red' }
  | { type: 'pillarHit'; pillarId: number }
  | { type: 'pillarBreak'; pillarId: number; x: number; z: number }
  | { type: 'slam'; x: number; z: number; radius: number; killed: number }
  | { type: 'bossDie'; x: number; z: number }
  | { type: 'segmentStart'; segment: number }
  | { type: 'gameOver'; victory: boolean };
