import { BALANCE, type BalanceConfig } from '../config/balance';
import { LEVEL_CURVE, type LevelConfig, type LevelCurveConfig } from '../config/levels';
import {
  computeRunModifiers,
  type RunModifiers,
  TALENT_BALANCE,
  type TalentBalanceConfig,
} from '../config/talents';
import {
  generateEndlessSegment,
  generateLevelConfig,
  initialBluePower,
  initialWeaponLevel,
  levelSeed,
} from './levelGen';
import { createRng } from './rng';
import { updateBosses } from './systems/boss';
import { updateCombat, weaponStreamCount } from './systems/combat';
import { updateEnemyShots } from './systems/enemyShots';
import { updateGates } from './systems/gates';
import { updateHazards } from './systems/hazards';
import { updateMovement } from './systems/movement';
import { updateSegments } from './systems/segments';
import {
  addBluePower,
  blueEquivalent as calcBlueEquivalent,
  redEquivalent as calcRedEquivalent,
  spawnBlueCanonicalPower,
  spawnRedGroupBudget,
  spawnRedGroupExact,
} from './systems/squad';
import { chooseTalentInWorld, updateTalents } from './systems/talents';
import {
  type BossKind,
  type BossState,
  type GateColor,
  type GateOp,
  type GateState,
  type HazardState,
  type InputCommand,
  type PillarState,
  type ProjectileKind,
  RED_KIND,
  type RedKindCode,
  type RunMode,
  type SegmentDef,
  type SimEvent,
} from './types';

export type GamePhase = 'playing' | 'defeat' | 'victory';

export interface WorldOptions {
  level?: number;
  seed?: number;
  config?: BalanceConfig;
  curve?: LevelCurveConfig;
  levelConfig?: LevelConfig;
  runMode?: RunMode;
  talentBalance?: TalentBalanceConfig;
}

export interface WorldStats {
  gateGain: number;
  meleeLost: number;
  slamLost: number;
  redKilled: number;
  bossDamage: number;
  pillarDamage: number;
  peakBlue: number;
  peakEquivalent: number;
  powerLostMelee: number;
  powerLostSlam: number;
  weaponGained: number;
  hazardLostPower: number;
  hazardLostCount: number;
}

const DAMAGE_RING_SIZE = 512;
const POOL_MARGIN = 512;

export class World {
  readonly config: BalanceConfig;
  readonly level: LevelConfig;
  readonly rng: () => number;
  readonly seed: number;
  readonly levelNumber: number;
  readonly levelSeedValue: number;
  readonly curve: LevelCurveConfig;
  readonly runMode: RunMode;

  time = 0;
  phase: GamePhase = 'playing';
  currentSegment = 1;
  segmentPhase: 'approach' | 'boss' | 'intermission' = 'approach';
  segmentTimer = 0;
  bossesKilled = 0;
  weaponLevel = 0;
  anchorHoldZ: number | null = null;
  anchorX: number;
  anchorZ: number;

  readonly talentBalance: TalentBalanceConfig;
  talentStacks: Record<string, number> = {};
  pendingTalentChoices: string[] = [];
  mods: RunModifiers;
  blueShield = 0;
  shieldNoHitTimer = 999;
  shieldPulseCooldown = 0;
  frenzyCount = 0;
  frenzyTimer = 0;
  frenzyTrackRedKilled = 0;

  blueCount = 0;
  redCount = 0;
  arrowCount = 0;
  enemyShotCount = 0;
  weaponKind: ProjectileKind = 'arrow';

  readonly bx: Float32Array;
  readonly bz: Float32Array;
  readonly bcool: Float32Array;
  readonly btier: Uint16Array;
  readonly bhp: Float32Array;
  readonly bmelee: Float32Array;

  readonly rx: Float32Array;
  readonly rz: Float32Array;
  readonly rcool: Float32Array;
  readonly rhp: Float32Array;
  readonly rmaxhp: Float32Array;
  readonly rtier: Uint16Array;
  readonly rkind: Uint8Array;
  readonly rslow: Float32Array;
  readonly ruid: Int32Array;
  readonly rengaged: Uint8Array;
  readonly rhomeZ: Float32Array;
  readonly rhomeX: Float32Array;
  readonly ractivation: Float32Array;
  readonly rguard: Uint8Array;

  readonly ax: Float32Array;
  readonly az: Float32Array;
  readonly vx: Float32Array;
  readonly vz: Float32Array;
  readonly age: Float32Array;
  readonly admg: Float32Array;
  readonly akind: Uint8Array;
  readonly atier: Uint16Array;
  readonly apierce: Uint8Array;

  readonly ex: Float32Array;
  readonly ez: Float32Array;
  readonly evx: Float32Array;
  readonly evz: Float32Array;
  readonly eage: Float32Array;
  readonly edmg: Float32Array;
  readonly hazards: HazardState[] = [];
  nextHazardId = 1;

  nextRedUid = 1;
  nextBossId = 1;
  private nextGateId = 10000;
  private nextPillarId = 50000;

  readonly pillars: PillarState[] = [];
  readonly gates: GateState[] = [];
  readonly bosses: BossState[] = [];

  readonly stats: WorldStats;
  readonly events: SimEvent[] = [];

  private readonly rdTime = new Float32Array(DAMAGE_RING_SIZE);
  private readonly rdAmt = new Float32Array(DAMAGE_RING_SIZE);
  private rdHead = 0;
  private tickDamageAccum = 0;

  constructor(
    optionsOrLevel: WorldOptions | LevelConfig = {},
    legacySeed = 12345,
    legacyConfig: BalanceConfig = BALANCE,
  ) {
    let levelCfg: LevelConfig;
    let seed: number;
    let config: BalanceConfig;
    let levelNumber = 1;
    let seedValue: number;
    let weaponLevel = 0;
    let canonicalInitialPower: number | null = null;
    let curve: LevelCurveConfig = LEVEL_CURVE;
    let runMode: RunMode = 'levels';
    let talentBalance: TalentBalanceConfig = TALENT_BALANCE;

    if ('segments' in optionsOrLevel) {
      levelCfg = structuredClone(optionsOrLevel);
      seed = legacySeed;
      seedValue = legacySeed;
      config = legacyConfig;
      weaponLevel = 0;
    } else {
      levelNumber = Math.max(1, Math.floor(optionsOrLevel.level ?? 1));
      curve = optionsOrLevel.curve ?? LEVEL_CURVE;
      runMode = optionsOrLevel.runMode ?? 'levels';
      seedValue = optionsOrLevel.seed ?? levelSeed(levelNumber);
      seed = seedValue;
      config = optionsOrLevel.config ?? BALANCE;
      talentBalance = optionsOrLevel.talentBalance ?? TALENT_BALANCE;
      if (optionsOrLevel.levelConfig) {
        levelCfg = structuredClone(optionsOrLevel.levelConfig);
      } else if (runMode === 'endless') {
        levelCfg = {
          name: '无尽模式',
          themeId: 'endless',
          themeName: '无尽远征',
          initialBlue: curve.endlessInitialBlue,
          anchorStart: { x: 0, z: 2 },
          bounds: { minX: -9, maxX: 9 },
          segments: [
            generateEndlessSegment(1, seedValue, curve, config),
            generateEndlessSegment(2, seedValue, curve, config),
          ],
        };
      } else {
        levelCfg = generateLevelConfig(levelNumber, seedValue, curve);
      }
      weaponLevel = initialWeaponLevel(levelNumber, curve);
      canonicalInitialPower = initialBluePower(levelNumber, curve);
    }

    this.level = levelCfg;
    this.levelNumber = levelNumber;
    this.levelSeedValue = seedValue;
    this.curve = curve;
    this.runMode = runMode;
    this.config = structuredClone(config);
    this.seed = seed;
    this.rng = createRng(seed);
    this.weaponLevel = weaponLevel;
    this.talentBalance = talentBalance;
    this.mods = computeRunModifiers(this.talentStacks, this.talentBalance);
    this.anchorX = this.level.anchorStart.x;
    this.anchorZ = this.level.anchorStart.z;

    const maxBlue = this.config.limits.blueSlotCap + POOL_MARGIN;
    const maxRed = this.config.limits.redSlotCap + POOL_MARGIN;
    const maxArrows = this.config.arrow.maxActive;
    this.bx = new Float32Array(maxBlue);
    this.bz = new Float32Array(maxBlue);
    this.bcool = new Float32Array(maxBlue);
    this.btier = new Uint16Array(maxBlue);
    this.bhp = new Float32Array(maxBlue);
    this.bmelee = new Float32Array(maxBlue);
    this.rx = new Float32Array(maxRed);
    this.rz = new Float32Array(maxRed);
    this.rcool = new Float32Array(maxRed);
    this.rhp = new Float32Array(maxRed);
    this.rmaxhp = new Float32Array(maxRed);
    this.rtier = new Uint16Array(maxRed);
    this.rkind = new Uint8Array(maxRed);
    this.rslow = new Float32Array(maxRed);
    this.ruid = new Int32Array(maxRed);
    this.rengaged = new Uint8Array(maxRed);
    this.rhomeZ = new Float32Array(maxRed);
    this.rhomeX = new Float32Array(maxRed);
    this.ractivation = new Float32Array(maxRed);
    this.rguard = new Uint8Array(maxRed);
    this.ax = new Float32Array(maxArrows);
    this.az = new Float32Array(maxArrows);
    this.vx = new Float32Array(maxArrows);
    this.vz = new Float32Array(maxArrows);
    this.age = new Float32Array(maxArrows);
    this.admg = new Float32Array(maxArrows);
    this.akind = new Uint8Array(maxArrows);
    this.atier = new Uint16Array(maxArrows);
    this.apierce = new Uint8Array(maxArrows);

    const maxEnemyShots = this.config.limits.maxEnemyShots;
    this.ex = new Float32Array(maxEnemyShots);
    this.ez = new Float32Array(maxEnemyShots);
    this.evx = new Float32Array(maxEnemyShots);
    this.evz = new Float32Array(maxEnemyShots);
    this.eage = new Float32Array(maxEnemyShots);
    this.edmg = new Float32Array(maxEnemyShots);

    this.stats = {
      gateGain: 0,
      meleeLost: 0,
      slamLost: 0,
      redKilled: 0,
      bossDamage: 0,
      pillarDamage: 0,
      peakBlue: 0,
      peakEquivalent: 0,
      powerLostMelee: 0,
      powerLostSlam: 0,
      weaponGained: 0,
      hazardLostPower: 0,
      hazardLostCount: 0,
    };

    if (runMode === 'endless' && !('segments' in optionsOrLevel) && !optionsOrLevel.levelConfig) {
      canonicalInitialPower = this.level.initialBlue;
    }
    if (canonicalInitialPower !== null) {
      spawnBlueCanonicalPower(this, canonicalInitialPower);
    } else {
      this.spawnBlue(this.level.initialBlue, this.anchorX, this.anchorZ);
    }
    const seg0 = this.level.segments[0];
    if (seg0) {
      this.loadSegmentContent(seg0);
      this.drainEvents();
    }
  }

  loadSegmentContent(seg: (typeof this.level.segments)[number]): void {
    for (const g of seg.gates) {
      this.gates.push({ ...g, id: this.nextGateId++, alive: true });
    }
    for (const p of seg.pillars) {
      this.pillars.push({ ...p, id: this.nextPillarId++, maxHp: p.hp, alive: true });
    }
    for (const m of seg.mobs) {
      spawnRedGroupBudget(
        this,
        m.cx,
        m.cz,
        m.budget ?? m.count,
        m.cols,
        m.spacing,
        m.activationRange,
        false,
        m.rkind ?? RED_KIND.melee,
      );
    }
    this.events.push({ type: 'segmentStart', segment: seg.index });
  }

  ensureSegmentPlan(index: number): SegmentDef | undefined {
    if (!Number.isFinite(index) || index < 1) return undefined;
    const idx = Math.floor(index);
    if (this.runMode === 'endless') {
      while (this.level.segments.length < idx) {
        const nextIndex = this.level.segments.length + 1;
        this.level.segments.push(
          generateEndlessSegment(nextIndex, this.levelSeedValue, this.curve, this.config),
        );
      }
    }
    return this.level.segments[idx - 1];
  }

  clearReds(): void {
    this.redCount = 0;
  }

  clearCombatField(): void {
    this.clearReds();
    this.enemyShotCount = 0;
    this.hazards.length = 0;
  }

  get blueEquivalent(): number {
    return calcBlueEquivalent(this);
  }

  get redEquivalent(): number {
    return calcRedEquivalent(this);
  }

  getTheoreticalDps(): number {
    const cfg = this.config;
    const streams = weaponStreamCount(this.weaponLevel, cfg);
    return (
      (this.blueEquivalent *
        cfg.archer.damage *
        cfg.weapon.damageMul ** this.weaponLevel *
        cfg.weaponKinds[this.weaponKind].damageMul *
        streams) /
      cfg.archer.fireInterval
    );
  }

  spawnBlue(n: number, originX = this.anchorX, originZ = this.anchorZ): number {
    return addBluePower(this, n, originX, originZ);
  }

  spawnRedGroup(
    cx: number,
    cz: number,
    count: number,
    cols: number,
    spacing: number,
    activationRange: number,
    engaged: boolean,
    rkind: RedKindCode = RED_KIND.melee,
  ): void {
    spawnRedGroupExact(this, cx, cz, count, cols, spacing, activationRange, engaged, rkind);
  }

  spawnBoss(
    x: number,
    z: number,
    hp: number,
    wave: number,
    slamDamage = this.config.boss.slamDamageBase,
    reinforceBudget = 0,
    kind: BossKind = 'hammer',
    initialDelay = 0,
  ): BossState {
    const delayed = initialDelay > 0;
    const boss: BossState = {
      id: this.nextBossId++,
      x,
      z,
      hp,
      maxHp: hp,
      wave,
      state: delayed ? 'recover' : 'approach',
      timer: delayed ? initialDelay : 0,
      lockX: x,
      lockZ: z,
      slamDamage,
      elapsed: 0,
      reinforceTimer: delayed
        ? Math.max(this.config.boss.reinforceInterval, initialDelay + 1)
        : this.config.boss.reinforceInterval,
      reinforceBudget,
      kind,
      phaseCount: 0,
      hasActed: false,
    };
    this.bosses.push(boss);
    return boss;
  }

  addGate(def: {
    x: number;
    z: number;
    op: GateOp;
    value: number;
    color: GateColor;
    kind?: 'unit' | 'weapon';
    groupId?: number;
    projectileKind?: ProjectileKind;
  }): GateState {
    const gate: GateState = {
      ...def,
      kind: def.kind ?? 'unit',
      id: this.nextGateId++,
      alive: true,
    };
    this.gates.push(gate);
    return gate;
  }

  removeBossAt(index: number): void {
    if (index >= 0 && index < this.bosses.length) this.bosses.splice(index, 1);
  }

  compactBlues(dead: Uint8Array): number {
    let write = 0;
    let deadCount = 0;
    for (let read = 0; read < this.blueCount; read++) {
      if (dead[read]) {
        deadCount++;
        continue;
      }
      if (write !== read) {
        this.bx[write] = this.bx[read];
        this.bz[write] = this.bz[read];
        this.bcool[write] = this.bcool[read];
        this.btier[write] = this.btier[read];
        this.bhp[write] = this.bhp[read];
        this.bmelee[write] = this.bmelee[read];
      }
      write++;
    }
    this.blueCount = write;
    return deadCount;
  }

  compactReds(dead: Uint8Array): void {
    let write = 0;
    for (let read = 0; read < this.redCount; read++) {
      if (dead[read]) continue;
      if (write !== read) {
        this.rx[write] = this.rx[read];
        this.rz[write] = this.rz[read];
        this.rcool[write] = this.rcool[read];
        this.rhp[write] = this.rhp[read];
        this.rmaxhp[write] = this.rmaxhp[read];
        this.rtier[write] = this.rtier[read];
        this.rkind[write] = this.rkind[read];
        this.rslow[write] = this.rslow[read];
        this.ruid[write] = this.ruid[read];
        this.rengaged[write] = this.rengaged[read];
        this.rhomeZ[write] = this.rhomeZ[read];
        this.rhomeX[write] = this.rhomeX[read];
        this.ractivation[write] = this.ractivation[read];
        this.rguard[write] = this.rguard[read];
      }
      write++;
    }
    this.redCount = write;
  }

  compactArrows(deadArrow: Uint8Array): void {
    let write = 0;
    for (let read = 0; read < this.arrowCount; read++) {
      if (deadArrow[read]) continue;
      if (write !== read) {
        this.ax[write] = this.ax[read];
        this.az[write] = this.az[read];
        this.vx[write] = this.vx[read];
        this.vz[write] = this.vz[read];
        this.age[write] = this.age[read];
        this.admg[write] = this.admg[read];
        this.akind[write] = this.akind[read];
        this.atier[write] = this.atier[read];
        this.apierce[write] = this.apierce[read];
      }
      write++;
    }
    this.arrowCount = write;
  }

  compactEnemyShots(dead: Uint8Array): void {
    let write = 0;
    for (let read = 0; read < this.enemyShotCount; read++) {
      if (dead[read]) continue;
      if (write !== read) {
        this.ex[write] = this.ex[read];
        this.ez[write] = this.ez[read];
        this.evx[write] = this.evx[read];
        this.evz[write] = this.evz[read];
        this.eage[write] = this.eage[read];
        this.edmg[write] = this.edmg[read];
      }
      write++;
    }
    this.enemyShotCount = write;
  }

  recordDamage(amount: number): void {
    this.tickDamageAccum += amount;
  }

  private flushTickDamage(): void {
    this.rdTime[this.rdHead] = this.time;
    this.rdAmt[this.rdHead] = this.tickDamageAccum;
    this.rdHead = (this.rdHead + 1) % DAMAGE_RING_SIZE;
    this.tickDamageAccum = 0;
    const eq = calcBlueEquivalent(this);
    if (eq > this.stats.peakEquivalent) this.stats.peakEquivalent = eq;
  }

  getRecentDps(windowSeconds = 3): number {
    const span = Math.min(Math.max(this.time, 0.1), windowSeconds);
    let sum = 0;
    for (let i = 0; i < DAMAGE_RING_SIZE; i++) {
      if (this.time - this.rdTime[i] <= windowSeconds) sum += this.rdAmt[i];
    }
    return sum / span;
  }

  drainEvents(): SimEvent[] {
    const out = this.events.slice();
    this.events.length = 0;
    return out;
  }

  chooseTalent(id: string): boolean {
    return chooseTalentInWorld(id, this);
  }

  tick(dt: number, input: InputCommand): void {
    if (this.phase !== 'playing') return;
    if (this.pendingTalentChoices.length > 0) return;
    this.time += dt;
    this.tickDamageAccum = 0;

    updateMovement(dt, input, this);
    updateGates(this);
    updateCombat(dt, this);
    updateEnemyShots(dt, this);
    if (this.blueCount > 0 && this.phase === 'playing') updateBosses(dt, this);
    updateHazards(dt, this);
    updateTalents(dt, this);
    updateSegments(dt, this);

    this.flushTickDamage();

    if (this.blueCount <= 0 && this.phase === 'playing') {
      this.blueCount = 0;
      this.phase = 'defeat';
      this.events.push({ type: 'gameOver', victory: false });
    }
  }
}
