import { BALANCE, type BalanceConfig } from '../config/balance';
import { LEVEL_1, type LevelConfig } from '../config/levels';
import { createRng } from './rng';
import { updateBosses } from './systems/boss';
import { updateCombat } from './systems/combat';
import { updateGates } from './systems/gates';
import { updateMovement } from './systems/movement';
import { updateWaves } from './systems/waves';
import type {
  BossState,
  GateColor,
  GateOp,
  GateState,
  InputCommand,
  PillarState,
  SimEvent,
} from './types';

export type GamePhase = 'playing' | 'defeat' | 'victory';

export interface WorldStats {
  gateGain: number;
  meleeLost: number;
  slamLost: number;
  redKilled: number;
  bossDamage: number;
  pillarDamage: number;
  peakBlue: number;
}

const DAMAGE_RING_SIZE = 512;

export class World {
  readonly config: BalanceConfig;
  readonly level: LevelConfig;
  readonly rng: () => number;
  readonly seed: number;

  time = 0;
  phase: GamePhase = 'playing';
  wave = 1;
  waveState: 'active' | 'intermission' = 'active';
  waveTimer = 0;
  anchorX: number;
  anchorZ: number;

  blueCount = 0;
  redCount = 0;
  arrowCount = 0;

  readonly bx: Float32Array;
  readonly bz: Float32Array;
  readonly bcool: Float32Array;

  readonly rx: Float32Array;
  readonly rz: Float32Array;
  readonly rcool: Float32Array;
  readonly rhp: Float32Array;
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
  readonly aresUid: Int32Array;

  readonly redReservations = new Map<number, number>();
  nextRedUid = 1;
  nextBossId = 1;
  private nextGateId = 10000;

  readonly pillars: PillarState[];
  readonly gates: GateState[];
  readonly bosses: BossState[] = [];

  readonly stats: WorldStats;
  readonly events: SimEvent[] = [];

  private readonly rdTime = new Float32Array(DAMAGE_RING_SIZE);
  private readonly rdAmt = new Float32Array(DAMAGE_RING_SIZE);
  private rdHead = 0;
  private tickDamageAccum = 0;

  constructor(level: LevelConfig = LEVEL_1, seed = 12345, config: BalanceConfig = BALANCE) {
    this.level = structuredClone(level);
    this.config = structuredClone(config);
    this.seed = seed;
    this.rng = createRng(seed);
    this.anchorX = this.level.anchorStart.x;
    this.anchorZ = this.level.anchorStart.z;

    const maxBlue = this.config.limits.blue;
    const maxRed = this.config.limits.red;
    const maxArrows = this.config.arrow.maxActive;
    this.bx = new Float32Array(maxBlue);
    this.bz = new Float32Array(maxBlue);
    this.bcool = new Float32Array(maxBlue);
    this.rx = new Float32Array(maxRed);
    this.rz = new Float32Array(maxRed);
    this.rcool = new Float32Array(maxRed);
    this.rhp = new Float32Array(maxRed);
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
    this.aresUid = new Int32Array(maxArrows);

    this.pillars = this.level.pillars.map((p) => ({ ...p, maxHp: p.hp, alive: true }));
    this.gates = this.level.gates.map((g) => ({ ...g, alive: true }));
    this.stats = {
      gateGain: 0,
      meleeLost: 0,
      slamLost: 0,
      redKilled: 0,
      bossDamage: 0,
      pillarDamage: 0,
      peakBlue: 0,
    };

    this.spawnBlue(this.level.initialBlue, this.anchorX, this.anchorZ);
    for (const group of this.level.mobGroups) {
      this.spawnRedGroup(
        group.cx,
        group.cz,
        group.count,
        group.cols,
        group.spacing,
        group.activationRange,
        false,
      );
    }
    const fb = this.level.firstBoss;
    const boss = this.spawnBoss(fb.x, fb.z, fb.hp, 1);
    if (fb.escort > 0) {
      this.spawnRedGroup(
        boss.x,
        boss.z + 1.5,
        fb.escort,
        7,
        0.7,
        this.config.red.activationRange,
        true,
      );
    }
  }

  spawnBlue(n: number, originX = this.anchorX, originZ = this.anchorZ): number {
    const cap = Math.max(0, Math.min(n, this.config.limits.blue - this.blueCount));
    for (let k = 0; k < cap; k++) {
      const i = this.blueCount++;
      this.bx[i] = originX + (this.rng() - 0.5) * 1.4;
      this.bz[i] = originZ + (this.rng() - 0.5) * 1.4;
      this.bcool[i] = this.rng() * this.config.archer.fireInterval;
    }
    if (this.blueCount > this.stats.peakBlue) this.stats.peakBlue = this.blueCount;
    return cap;
  }

  spawnRedGroup(
    cx: number,
    cz: number,
    count: number,
    cols: number,
    spacing: number,
    activationRange: number,
    engaged: boolean,
  ): void {
    const safeCols = Math.max(1, cols);
    const rows = Math.max(1, Math.ceil(count / safeCols));
    for (let k = 0; k < count; k++) {
      if (this.redCount >= this.config.limits.red) break;
      const r = Math.floor(k / safeCols);
      const c = k % safeCols;
      const i = this.redCount++;
      this.rx[i] = cx + (c - (safeCols - 1) / 2) * spacing;
      this.rz[i] = cz + (r - (rows - 1) / 2) * spacing;
      this.rcool[i] = this.config.red.firstHitDelay;
      this.rhp[i] = this.config.red.hp;
      this.ruid[i] = this.nextRedUid++;
      this.rengaged[i] = engaged ? 1 : 0;
      this.rhomeZ[i] = cz;
      this.rhomeX[i] = cx;
      this.ractivation[i] = activationRange;
      this.rguard[i] = engaged ? 0 : 1;
    }
  }

  spawnBoss(x: number, z: number, hp: number, wave: number): BossState {
    const boss: BossState = {
      id: this.nextBossId++,
      x,
      z,
      hp,
      maxHp: hp,
      wave,
      state: 'approach',
      timer: 0,
      lockX: x,
      lockZ: z,
    };
    this.bosses.push(boss);
    return boss;
  }

  addGate(def: { x: number; z: number; op: GateOp; value: number; color: GateColor }): GateState {
    const gate: GateState = { ...def, id: this.nextGateId++, alive: true };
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
      }
      write++;
    }
    this.blueCount = write;
    return deadCount;
  }

  compactReds(dead: Uint8Array): void {
    let write = 0;
    for (let read = 0; read < this.redCount; read++) {
      if (dead[read]) {
        this.redReservations.delete(this.ruid[read]);
        continue;
      }
      if (write !== read) {
        this.rx[write] = this.rx[read];
        this.rz[write] = this.rz[read];
        this.rcool[write] = this.rcool[read];
        this.rhp[write] = this.rhp[read];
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
      if (deadArrow[read]) {
        const uid = this.aresUid[read];
        if (uid >= 0) this.releaseRedReservation(uid);
        continue;
      }
      if (write !== read) {
        this.ax[write] = this.ax[read];
        this.az[write] = this.az[read];
        this.vx[write] = this.vx[read];
        this.vz[write] = this.vz[read];
        this.age[write] = this.age[read];
        this.aresUid[write] = this.aresUid[read];
      }
      write++;
    }
    this.arrowCount = write;
  }

  releaseRedReservation(uid: number): void {
    const cur = this.redReservations.get(uid);
    if (cur === undefined) return;
    const next = cur - this.config.archer.damage;
    if (next <= 0) this.redReservations.delete(uid);
    else this.redReservations.set(uid, next);
  }

  recordDamage(amount: number): void {
    this.tickDamageAccum += amount;
  }

  private flushTickDamage(): void {
    this.rdTime[this.rdHead] = this.time;
    this.rdAmt[this.rdHead] = this.tickDamageAccum;
    this.rdHead = (this.rdHead + 1) % DAMAGE_RING_SIZE;
    this.tickDamageAccum = 0;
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

  tick(dt: number, input: InputCommand): void {
    if (this.phase !== 'playing') return;
    this.time += dt;
    this.tickDamageAccum = 0;

    updateMovement(dt, input, this);
    updateGates(this);
    updateCombat(dt, this);
    if (this.blueCount > 0) updateBosses(dt, this);
    if (this.blueCount > 0) updateWaves(dt, this);

    this.flushTickDamage();

    if (this.blueCount <= 0 && this.phase === 'playing') {
      this.blueCount = 0;
      this.phase = 'defeat';
      this.events.push({ type: 'gameOver', victory: false });
    }
  }
}
