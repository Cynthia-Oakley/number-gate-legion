import type { BalanceConfig } from '../config/balance';
import type { LevelCurveConfig } from '../config/levels';
import { createRng } from './rng';
import { weaponStreamCount } from './systems/combat';
import { blueEquivalent } from './systems/squad';
import type { InputCommand } from './types';
import { World } from './world';

export type BotKind = 'idle' | 'random' | 'greedy' | 'casual' | 'smart';

export interface HeadlessOptions {
  bot: BotKind;
  level: number;
  seed: number;
  maxSeconds?: number;
  tickDt?: number;
  config?: BalanceConfig;
  curve?: LevelCurveConfig;
}

export interface HeadlessResult {
  bot: BotKind;
  level: number;
  seed: number;
  phase: World['phase'];
  timeout: boolean;
  timeSeconds: number;
  segmentReached: number;
  bossesKilled: number;
  endEquivalent: number;
  weaponLevel: number;
  maxBlueModelsSeen: number;
  maxRedModelsSeen: number;
  cpuMs: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function dpsFor(equivalent: number, w: number, world: World): number {
  const cfg = world.config;
  return (
    (equivalent * cfg.archer.damage * cfg.weapon.damageMul ** w * weaponStreamCount(w, cfg)) /
    cfg.archer.fireInterval
  );
}

function moveTowardX(world: World, targetX: number, dt: number): InputCommand {
  const step = world.config.controls.moveSpeed * dt;
  const dx = clamp(targetX - world.anchorX, -step, step);
  return { dx, dz: 0 };
}

function chooseCombatX(world: World, bossX: number, avoidWeight: number): number {
  const b = world.level.bounds;
  const ax = world.anchorX;
  const az = world.anchorZ;
  let bestX = ax;
  let bestScore = -Infinity;
  const span = 5.5;
  for (let k = 0; k <= 10; k++) {
    const x = clamp(bossX - span + (k * 2 * span) / 10, b.minX + 0.5, b.maxX - 0.5);
    let redDanger = 0;
    for (let r = 0; r < world.redCount; r++) {
      const rz = world.rz[r];
      if (rz < az - 2 || rz > az + 7) continue;
      const dx = world.rx[r] - x;
      redDanger += 1 / (1 + dx * dx * 0.8);
    }
    const alignPenalty = Math.abs(x - bossX) * 0.8;
    const score = -alignPenalty - redDanger * avoidWeight;
    if (score > bestScore) {
      bestScore = score;
      bestX = x;
    }
  }
  return bestX;
}

export function createBot(kind: BotKind, seed = 1): (world: World, dt?: number) => InputCommand {
  const rng = createRng(seed);
  const windupSeenAt = new Map<number, number>();
  const windupDelay = new Map<number, number>();
  const windupExtraMargin = new Map<number, number>();
  let randomTargetX = 0;
  let randomTimer = 0;
  let lockedGateId: number | null = null;

  const dodgeCommitted = new Set<number>();

  const dodge = (
    world: World,
    dt: number,
    margin: number,
    jitterRange: number,
    drawDelay: () => number,
  ): InputCommand | null => {
    const activeIds = new Set<number>();
    for (const boss of world.bosses) {
      if (boss.state !== 'windup') continue;
      activeIds.add(boss.id);
      if (!windupSeenAt.has(boss.id)) {
        windupSeenAt.set(boss.id, world.time);
        windupDelay.set(boss.id, drawDelay());
        windupExtraMargin.set(boss.id, rng() * jitterRange);
      }
      const reactionDelay = windupDelay.get(boss.id) ?? 0.3;
      const seenFor = world.time - (windupSeenAt.get(boss.id) ?? world.time);
      const safeR = world.config.boss.slamRadius + margin + (windupExtraMargin.get(boss.id) ?? 0);
      const ax = world.anchorX;
      const b = world.level.bounds;
      if (seenFor >= reactionDelay) dodgeCommitted.add(boss.id);
      if (!dodgeCommitted.has(boss.id) && Math.abs(ax - boss.lockX) >= safeR) continue;

      // 计算圈外安全站位；已在安全点则站在原地等锤落地，绝不提前走回红圈
      const targetRight = boss.lockX + safeR + 0.6;
      const targetLeft = boss.lockX - safeR - 0.6;
      const rightOk = targetRight <= b.maxX - 0.3;
      const leftOk = targetLeft >= b.minX + 0.3;
      let dir = ax >= boss.lockX ? 1 : -1;
      if (dir === 1 && !rightOk && leftOk) dir = -1;
      if (dir === -1 && !leftOk && rightOk) dir = 1;
      const targetX =
        dir === 1
          ? clamp(targetRight, b.minX + 0.5, b.maxX - 0.3)
          : clamp(targetLeft, b.minX + 0.3, b.maxX - 0.5);
      if (Math.abs(ax - targetX) < 0.15 && Math.abs(ax - boss.lockX) >= safeR) {
        return { dx: 0, dz: 0 };
      }
      return moveTowardX(world, targetX, dt);
    }
    for (const id of [...windupSeenAt.keys()]) {
      if (!activeIds.has(id)) {
        windupSeenAt.delete(id);
        windupDelay.delete(id);
        windupExtraMargin.delete(id);
        dodgeCommitted.delete(id);
      }
    }
    return null;
  };

  const pickCasualGate = (world: World, dt: number): InputCommand | null => {
    const ax = world.anchorX;
    const az = world.anchorZ;
    const eq = blueEquivalent(world);
    const bestByGroup = new Map<string, { score: number; x: number; id: number }>();

    for (const g of world.gates) {
      if (!g.alive || g.z < az - 1 || g.z > az + 32) continue;
      let benefit = 0;
      if (g.kind === 'weapon') benefit = eq * 1.2 * g.value;
      else if (g.op === 'add') benefit = g.value;
      else if (g.op === 'mul') benefit = eq * (g.value - 1);
      if (benefit <= 0) continue;
      const score = benefit / (1 + Math.abs(g.x - ax) * 0.35);
      const key = g.groupId !== undefined ? `g${g.groupId}` : `id${g.id}`;
      const prev = bestByGroup.get(key);
      if (!prev || score > prev.score) bestByGroup.set(key, { score, x: g.x, id: g.id });
    }

    if (bestByGroup.size === 0) return null;
    let best: { score: number; x: number; id: number } | null = null;
    for (const cand of bestByGroup.values()) {
      if (!best || cand.score > best.score) best = cand;
    }
    if (!best) return null;
    lockedGateId = best.id;
    void lockedGateId;
    return moveTowardX(world, best.x, dt);
  };

  const pickSmartGate = (world: World, dt: number): InputCommand | null => {
    const ax = world.anchorX;
    const az = world.anchorZ;
    const eq = blueEquivalent(world);
    const w = world.weaponLevel;
    const baseDps = Math.max(1, dpsFor(eq, w, world));
    const bestByGroup = new Map<string, { net: number; x: number }>();

    for (const g of world.gates) {
      if (!g.alive || g.z < az - 1 || g.z > az + 30) continue;
      let afterDps = baseDps;
      if (g.kind === 'weapon') {
        afterDps = dpsFor(eq, w + Math.max(1, Math.floor(g.value)), world);
      } else if (g.op === 'add') {
        if (g.value <= 0) continue;
        afterDps = dpsFor(eq + g.value, w, world);
      } else if (g.op === 'mul') {
        if (g.value <= 1) continue;
        afterDps = dpsFor(eq * g.value, w, world);
      }
      const gain = afterDps - baseDps;
      if (gain <= 0) continue;
      const travelTime = Math.abs(g.x - ax) / world.config.controls.moveSpeed;
      const net = gain - baseDps * 0.12 * travelTime;
      const key = g.groupId !== undefined ? `g${g.groupId}` : `id${g.id}`;
      const prev = bestByGroup.get(key);
      if (!prev || net > prev.net) bestByGroup.set(key, { net, x: g.x });
    }

    let best: { net: number; x: number } | null = null;
    for (const cand of bestByGroup.values()) {
      if (!best || cand.net > best.net) best = cand;
    }
    if (!best || best.net <= 0) return null;
    return moveTowardX(world, best.x, dt);
  };

  return (world: World, dt = 1 / 60): InputCommand => {
    const safeDt = dt > 0 ? dt : 1 / 60;
    const b = world.level.bounds;
    const ax = world.anchorX;

    if (kind === 'idle') return { dx: 0, dz: 0 };

    if (kind === 'random') {
      randomTimer -= safeDt;
      if (randomTimer <= 0) {
        randomTimer = 0.3 + rng() * 0.9;
        randomTargetX = b.minX + 0.5 + rng() * Math.max(1, b.maxX - b.minX - 1);
      }
      return moveTowardX(world, randomTargetX, safeDt);
    }

    if (kind === 'greedy') {
      const greedyDodge = dodge(world, safeDt, 0.3, 2.2, () => 0.55 + rng() * 0.55);
      if (greedyDodge) return greedyDodge;
      let bestVal = -1;
      let bestX = ax;
      let bestDz = Infinity;
      for (const g of world.gates) {
        if (!g.alive || g.kind !== 'unit' || g.value <= 0) continue;
        const dz = g.z - world.anchorZ;
        if (dz < -1 || dz > 44) continue;
        if (g.value > bestVal || (g.value === bestVal && dz < bestDz)) {
          bestVal = g.value;
          bestX = g.x;
          bestDz = dz;
        }
      }
      return bestVal > 0 ? moveTowardX(world, bestX, safeDt) : { dx: 0, dz: 0 };
    }

    const margin = kind === 'smart' ? 1.8 : 1.2;
    const drawDelay = kind === 'smart' ? () => 0.03 + rng() * 0.04 : () => 0.2 + rng() * 0.8;
    const dodgeCmd = dodge(world, safeDt, margin, kind === 'smart' ? 0.5 : 1.5, drawDelay);
    if (dodgeCmd) return dodgeCmd;

    if (kind === 'casual') {
      if (world.bosses.length > 0) {
        return moveTowardX(world, chooseCombatX(world, world.bosses[0].x, 2.2), safeDt);
      }
      const gateCmd = pickCasualGate(world, safeDt);
      if (gateCmd) return gateCmd;
      return { dx: 0, dz: 0 };
    }

    // smart：Boss 战非躲圈时优先横向对齐 Boss 提升直线箭命中；跑图阶段按边际 DPS 选门
    if (world.bosses.length > 0 && world.segmentPhase === 'boss') {
      return moveTowardX(world, chooseCombatX(world, world.bosses[0].x, 3.0), safeDt);
    }
    const smartCmd = pickSmartGate(world, safeDt);
    if (smartCmd) return smartCmd;
    if (world.bosses.length > 0)
      return moveTowardX(world, chooseCombatX(world, world.bosses[0].x, 3.0), safeDt);
    return { dx: 0, dz: 0 };
  };
}

export function runHeadlessLevel(options: HeadlessOptions): HeadlessResult {
  const maxSeconds = options.maxSeconds ?? 240;
  const dt = options.tickDt && options.tickDt > 0 ? options.tickDt : 1 / 30;
  const world = new World({
    level: options.level,
    seed: options.seed,
    config: options.config,
    curve: options.curve,
  });
  const controller = createBot(options.bot, options.seed);
  const maxTicks = Math.ceil(maxSeconds / dt);
  let maxBlue = world.blueCount;
  let maxRed = world.redCount;

  const cpuStart = performance.now();
  for (let i = 0; i < maxTicks && world.phase === 'playing'; i++) {
    world.tick(dt, controller(world, dt));
    world.drainEvents();
    if (world.blueCount > maxBlue) maxBlue = world.blueCount;
    if (world.redCount > maxRed) maxRed = world.redCount;
  }
  const cpuMs = performance.now() - cpuStart;

  return {
    bot: options.bot,
    level: options.level,
    seed: options.seed,
    phase: world.phase,
    timeout: world.phase === 'playing',
    timeSeconds: +world.time.toFixed(2),
    segmentReached: world.currentSegment,
    bossesKilled: world.bossesKilled,
    endEquivalent: world.blueEquivalent,
    weaponLevel: world.weaponLevel,
    maxBlueModelsSeen: maxBlue,
    maxRedModelsSeen: maxRed,
    cpuMs: +cpuMs.toFixed(1),
  };
}
