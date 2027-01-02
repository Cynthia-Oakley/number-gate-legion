export type GateOp = 'add' | 'sub' | 'mul';
export type GateKind = 'unit' | 'weapon';
export type GateColor = 'blue' | 'yellow' | 'red';

export type BossKind = 'hammer' | 'charger' | 'burn' | 'freeze' | 'meteor';
export type BossStateKind = 'approach' | 'windup' | 'active' | 'recover';
export const RED_KIND = { melee: 0, shield: 1, rusher: 2, thrower: 3 } as const;
export type RedKindCode = (typeof RED_KIND)[keyof typeof RED_KIND];
export type ProjectileKind = 'arrow' | 'fire' | 'ice' | 'pierce';
export const PROJECTILE_CODE = { arrow: 0, fire: 1, ice: 2, pierce: 3 } as const;
export const PROJECTILE_FROM_CODE: ProjectileKind[] = ['arrow', 'fire', 'ice', 'pierce'];
export type SegmentKind = 'supply' | 'ambush' | 'boss' | 'elite';
export type RunMode = 'levels' | 'endless';

export interface GateDef {
  id: number;
  x: number;
  z: number;
  kind: GateKind;
  op: GateOp;
  value: number;
  color: GateColor;
  groupId?: number;
  projectileKind?: ProjectileKind;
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
  rkind?: RedKindCode;
}

export interface BossSpawnDef {
  kind: BossKind;
  x: number;
  z: number;
  hp: number;
  escort: number;
  reinforceBudget: number;
  initialDelay?: number;
}

export interface SegmentDef {
  kind: SegmentKind;
  index: number;
  zStart: number;
  endZ: number;
  bossTriggerZ: number;
  playerHoldZ: number;
  gates: GateDef[];
  pillars: PillarDef[];
  mobs: MobGroupDef[];
  bosses: BossSpawnDef[];
  slamDamage: number;
  expectedDps?: number;
}

export interface LevelConfig {
  name: string;
  themeId?: string;
  themeName?: string;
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
  state: BossStateKind;
  timer: number;
  lockX: number;
  lockZ: number;
  slamDamage: number;
  elapsed: number;
  reinforceTimer: number;
  reinforceBudget: number;
  kind: BossKind;
  phaseCount: number;
  hasActed: boolean;
}

export interface HazardState {
  id: number;
  kind: 'burn' | 'freeze' | 'meteor';
  x: number;
  z: number;
  radius: number;
  remaining: number;
  tickTimer: number;
  damage: number;
  halfW?: number;
  halfD?: number;
  warmup?: number;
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
  | { type: 'meteorBurst'; x: number; z: number; radius: number; killed: number }
  | { type: 'arrowHit'; x: number; z: number; kind: ProjectileKind; crit?: boolean; value?: number }
  | { type: 'talentOffer' }
  | { type: 'talentPicked'; id: string }
  | { type: 'chainLightning'; x1: number; z1: number; x2: number; z2: number }
  | { type: 'blastBurst'; x: number; z: number; radius: number }
  | { type: 'shieldPulse'; x: number; z: number; radius: number }
  | { type: 'bossDie'; x: number; z: number }
  | { type: 'segmentStart'; segment: number }
  | { type: 'gameOver'; victory: boolean };
