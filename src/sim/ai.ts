import type { BalanceConfig } from '../config/balance';
import type { LevelCurveConfig } from '../config/levels';
import { createRng } from './rng';
import { weaponStreamCount } from './systems/combat';
import { hazardDistance } from './systems/hazards';
import { blueEquivalent } from './systems/squad';
import type { InputCommand, RunMode } from './types';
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
  runMode?: RunMode;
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
  maxEquivalent: number;
  nonFiniteTicks: number;
  weaponLevel: number;
  maxBlueModelsSeen: number;
  maxRedModelsSeen: number;
  cpuMs: number;
  bossTtks: number[];
  talentPicks: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

const TALENT_BOT_SCORE: Record<string, number> = {
  shield_wall: 34,
  shield_pulse: 36,
  iron_armor: 26,
  field_medic: 25,
  attack_speed: 36,
  move_speed: 18,
  ice_walker: 16,
  power_shots: 32,
  crit_chance: 27,
  crit_damage: 18,
  fan_spread: 38,
  elite_salvo: 32,
  pierce_aura: 27,
  chain_bolt: 36,
  blast_rounds: 34,
  execute: 26,
  frenzy: 24,
  supply: 14,
};

const SURVIVAL_IDS = new Set([
  'shield_wall',
  'shield_pulse',
  'iron_armor',
  'field_medic',
  'supply',
]);

export function pickBotTalent(world: World, bot: BotKind): string {
  const choices = world.pendingTalentChoices;
  if (choices.length === 0) return '';
  if (bot === 'random' || bot === 'idle') {
    return choices[Math.min(choices.length - 1, Math.floor(world.rng() * choices.length))];
  }
  let survivalTaken = 0;
  for (const id of SURVIVAL_IDS) survivalTaken += world.talentStacks[id] ?? 0;
  const defensiveTheme = world.level.themeId === 'frost' || world.level.themeId === 'ember';

  let best = choices[0];
  let bestScore = -Infinity;
  for (const id of choices) {
    let sc = TALENT_BOT_SCORE[id] ?? 15;
    if (bot === 'greedy') {
      sc *= SURVIVAL_IDS.has(id) ? 0.35 : 1.25;
    } else {
      if (id !== 'shield_wall' && id !== 'supply' && survivalTaken >= 4 && SURVIVAL_IDS.has(id)) {
        sc *= 0.45;
      }
      if (id === 'shield_wall' && (world.talentStacks.shield_wall ?? 0) === 0) sc += 10;
      if (id === 'shield_pulse' && (world.talentStacks.shield_wall ?? 0) > 0) sc += 16;
      if (id === 'ice_walker' && defensiveTheme) sc += 18;
      if (id === 'execute' && world.runMode === 'endless') sc += 6;
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = id;
    }
  }
  return best;
}

function hazardCostNear(world: World, x: number, az: number): number {
  const fallTime = world.config.bossKinds.meteor.fallTime;
  const bcfg = world.config.bossKinds.burn;
  let c = 0;
  for (const h of world.hazards) {
    if (h.remaining <= 0) continue;
    const near = Math.min(hazardDistance(h, x, az), hazardDistance(h, x, az + 1.8));
    if (h.kind === 'burn') {
      if ((h.warmup ?? 0) > 0) {
        if (near < 0.6) c += 95;
        else if (near < 1.3) c += 25;
      } else if (near < 0.8) {
        c += 150 * clamp(h.remaining / Math.max(0.1, bcfg.duration), 0.4, 1.2);
      }
    } else if (h.kind === 'meteor') {
      const urgency = 1 - clamp(h.remaining / Math.max(0.05, fallTime), 0, 1) + 0.3;
      if (near <= 0.6) c += 100 + 60 * urgency;
      else if (near <= 1.6) c += 22 * (1 - (near - 0.6) / 1.0);
    } else if (h.kind === 'freeze') {
      if (near <= 0.3) c += 12;
    }
  }
  return c;
}

export function dangerCostAtX(world: World, x: number): number {
  const az = world.anchorZ;
  const fp = Math.min(
    2.4,
    0.5 * Math.sqrt(Math.max(1, world.blueCount)) * world.config.squad.spacingX,
  );
  let cost =
    (hazardCostNear(world, x - fp, az) +
      hazardCostNear(world, x, az) +
      hazardCostNear(world, x + fp, az)) /
    3;

  for (const b of world.bosses) {
    if (b.kind === 'hammer' && b.state === 'windup') {
      const r = world.config.boss.slamRadius;
      const dist = Math.hypot(x - b.lockX, az - b.lockZ);
      if (dist < r + fp * 0.8) cost += 150;
      else if (dist < r + 3.5) cost += 30 * (1 - (dist - r - fp * 0.8) / 2.5);
    } else if (b.kind === 'charger' && (b.state === 'windup' || b.state === 'active')) {
      const halfW = world.config.bossKinds.charger.width / 2 + 1.2 + fp * 0.5;
      if (Math.abs(x - b.lockX) < halfW) cost += 170;
    }
  }

  let redPressure = 0;
  for (let r = 0; r < world.redCount; r++) {
    const dx = world.rx[r] - x;
    if (Math.abs(dx) > 3.5) continue;
    const dz = world.rz[r] - az;
    if (Math.abs(dz) > 4) continue;
    redPressure += 1 / (0.6 + dx * dx + dz * dz * 0.35);
  }
  cost += Math.min(80, redPressure * 5);

  const tLook = 0.45;
  const hitR = world.config.red.enemyShotHitRadius + 0.8;
  let shotPenalty = 0;
  for (let i = 0; i < world.enemyShotCount; i++) {
    const z0 = world.ez[i];
    const vz = world.evz[i];
    if (z0 < az - 3 || vz >= -0.5) continue;
    const x0 = world.ex[i];
    const x1 = x0 + world.evx[i] * tLook;
    const z1 = z0 + vz * tLook;
    const segX = x1 - x0;
    const segZ = z1 - z0;
    const lenSq = segX * segX + segZ * segZ || 1;
    const t = clamp(((x - x0) * segX + (az - z0) * segZ) / lenSq, 0, 1);
    const px = x0 + segX * t;
    const pz = z0 + segZ * t;
    if (Math.hypot(x - px, az - pz) <= hitR) shotPenalty += 38;
  }
  cost += Math.min(190, shotPenalty);
  return Math.max(0, cost);
}

function gateBenefitAtX(world: World, x: number): number {
  const az = world.anchorZ;
  const eq = Math.max(1, blueEquivalent(world));
  const w = world.weaponLevel;
  const cfg = world.config;
  const baseMul = cfg.weapon.damageMul ** w * weaponStreamCount(w, cfg);
  const bestByKey = new Map<string, number>();
  for (const g of world.gates) {
    if (!g.alive) continue;
    const dz = g.z - az;
    if (dz < -1 || dz > 26) continue;
    const adx = Math.abs(g.x - x);
    if (adx > 4.0) continue;
    let benefit = 0;
    if (g.kind === 'weapon') {
      const dv = Math.max(1, Math.floor(g.value));
      const afterMul = cfg.weapon.damageMul ** (w + dv) * weaponStreamCount(w + dv, cfg);
      benefit = Math.max(0, afterMul / baseMul - 1) + (w < 6 ? 0.14 : 0.04);
    } else if (g.op === 'add') benefit = g.value / eq;
    else if (g.op === 'mul') benefit = g.value > 1 ? g.value - 1 : -(g.value * 0.5);
    else benefit = -g.value / eq;
    if (benefit <= 0) continue;
    const prox = 1 - adx / 4.0;
    const timeFactor = 1 / (1 + Math.max(0, dz) * 0.045);
    const val = benefit * prox * timeFactor;
    const key = g.groupId !== undefined ? `g${g.groupId}` : `id${g.id}`;
    if (val > (bestByKey.get(key) ?? 0)) bestByKey.set(key, val);
  }
  let sum = 0;
  for (const v of bestByKey.values()) sum += v;
  return Math.min(8, sum);
}

function sampleCandidateXs(world: World, count: number): number[] {
  const b = world.level.bounds;
  const lo = b.minX + 0.6;
  const hi = b.maxX - 0.6;
  const set = new Set<number>();
  for (let k = 0; k < count; k++) {
    const x = lo + ((hi - lo) * k) / Math.max(1, count - 1);
    set.add(Math.round(x * 10) / 10);
  }
  set.add(Math.round(world.anchorX * 10) / 10);
  for (const g of world.gates) {
    if (!g.alive || g.z < world.anchorZ - 1 || g.z > world.anchorZ + 26) continue;
    set.add(Math.round(clamp(g.x, lo, hi) * 10) / 10);
  }
  for (const boss of world.bosses) set.add(Math.round(clamp(boss.x, lo, hi) * 10) / 10);
  return [...set];
}

function bestScoredX(
  world: World,
  xs: number[],
  dangerWeight: number,
  alignWeight: number,
  noise: number,
  rng: () => number,
): number {
  const targetBoss = world.bosses.reduce(
    (best, b) => (best === undefined || b.hp < best.hp ? b : best),
    undefined as (typeof world.bosses)[number] | undefined,
  );
  let bestX = world.anchorX;
  let bestScore = -Infinity;
  for (const x of xs) {
    const benefit = gateBenefitAtX(world, x);
    const danger = dangerCostAtX(world, x);
    const align = targetBoss ? -alignWeight * Math.abs(x - targetBoss.x) : 0;
    const travel = 0.018 * Math.abs(x - world.anchorX);
    const n = noise > 0 ? (rng() - 0.5) * noise : 0;
    const score = benefit - dangerWeight * danger + align - travel + n;
    if (score > bestScore) {
      bestScore = score;
      bestX = x;
    }
  }
  return bestX;
}

function moveTowardX(world: World, targetX: number, dt: number): InputCommand {
  const step = world.config.controls.moveSpeed * dt;
  const dx = clamp(targetX - world.anchorX, -step, step);
  return { dx, dz: 0 };
}

export function createBot(kind: BotKind, seed = 1): (world: World, dt?: number) => InputCommand {
  const rng = createRng(seed);
  const windupSeenAt = new Map<number, number>();
  const windupDelay = new Map<number, number>();
  const windupExtraMargin = new Map<number, number>();
  const dodgeCommitted = new Set<number>();
  let randomTargetX = 0;
  let randomTimer = 0;
  let casualTargetX = 0;
  let casualTimer = 0;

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
      if (boss.kind !== 'hammer' && boss.kind !== 'charger') continue;
      activeIds.add(boss.id);
      if (!windupSeenAt.has(boss.id)) {
        windupSeenAt.set(boss.id, world.time);
        windupDelay.set(boss.id, drawDelay());
        windupExtraMargin.set(boss.id, rng() * jitterRange);
      }
      const reactionDelay = windupDelay.get(boss.id) ?? 0.3;
      const seenFor = world.time - (windupSeenAt.get(boss.id) ?? world.time);
      const safeHalf =
        boss.kind === 'hammer'
          ? world.config.boss.slamRadius + margin + (windupExtraMargin.get(boss.id) ?? 0)
          : world.config.bossKinds.charger.width / 2 + margin * 0.5 + 0.8;
      const ax = world.anchorX;
      const b = world.level.bounds;
      if (seenFor >= reactionDelay) dodgeCommitted.add(boss.id);
      if (!dodgeCommitted.has(boss.id)) continue;

      const targetRight = boss.lockX + safeHalf + 0.6;
      const targetLeft = boss.lockX - safeHalf - 0.6;
      const rightOk = targetRight <= b.maxX - 0.3;
      const leftOk = targetLeft >= b.minX + 0.3;
      let targetX: number;
      if (rightOk && leftOk) {
        const dr = dangerCostAtX(world, targetRight);
        const dl = dangerCostAtX(world, targetLeft);
        targetX = dl < dr || (dl === dr && ax < boss.lockX) ? targetLeft : targetRight;
      } else if (rightOk) {
        targetX = targetRight;
      } else if (leftOk) {
        targetX = targetLeft;
      } else {
        targetX = clamp(ax >= boss.lockX ? b.maxX - 0.6 : b.minX + 0.6, b.minX + 0.5, b.maxX - 0.5);
      }
      targetX = clamp(targetX, b.minX + 0.5, b.maxX - 0.5);
      if (Math.abs(ax - targetX) < 0.15 && Math.abs(ax - boss.lockX) >= safeHalf) {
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

  return (world: World, dt = 1 / 60): InputCommand => {
    const safeDt = dt > 0 ? dt : 1 / 60;
    const b = world.level.bounds;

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
      const xs = sampleCandidateXs(world, 9);
      const curDanger = dangerCostAtX(world, world.anchorX);
      if (curDanger > 90) {
        const safeX = bestScoredX(world, xs, 0.02, 0, 0, rng);
        return moveTowardX(world, safeX, safeDt);
      }
      let bestVal = -1;
      let bestX = world.anchorX;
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
      if (dangerCostAtX(world, bestX) > 120) {
        const safer = xs.filter((x) => dangerCostAtX(world, x) < 40);
        if (safer.length > 0 && Math.abs(bestX - world.anchorX) > 3) {
          safer.sort((a, c) => Math.abs(a - bestX) - Math.abs(c - bestX));
          bestX = safer[0];
        }
      }
      return bestVal > 0 ? moveTowardX(world, bestX, safeDt) : { dx: 0, dz: 0 };
    }

    const margin = kind === 'smart' ? 1.6 : 1.1;
    const drawDelay = kind === 'smart' ? () => 0.03 + rng() * 0.04 : () => 0.2 + rng() * 0.8;
    const dodgeCmd = dodge(world, safeDt, margin, kind === 'smart' ? 0.4 : 1.5, drawDelay);
    if (dodgeCmd) return dodgeCmd;

    if (kind === 'casual') {
      casualTimer -= safeDt;
      if (casualTimer <= 0 || casualTargetX === 0) {
        casualTimer = 0.25 + rng() * 0.55;
        casualTargetX = bestScoredX(world, sampleCandidateXs(world, 9), 0.018, 0.03, 0.2, rng);
      }
      return moveTowardX(world, casualTargetX, safeDt);
    }

    const xs = sampleCandidateXs(world, 25);
    const smartX = bestScoredX(world, xs, 0.065, 0.09, 0, rng);
    return moveTowardX(world, smartX, safeDt);
  };
}

export function runHeadlessLevel(options: HeadlessOptions): HeadlessResult {
  const maxSeconds = options.maxSeconds ?? 240;
  const dt = options.tickDt && options.tickDt > 0 ? options.tickDt : 1 / 30;
  const runMode = options.runMode ?? 'levels';
  const world = new World({
    level: options.level,
    runMode,
    seed: options.seed,
    config: options.config,
    curve: options.curve,
  });
  const controller = createBot(options.bot, options.seed);
  const maxTicks = Math.ceil(maxSeconds / dt);
  let maxBlue = world.blueCount;
  let maxRed = world.redCount;
  let maxEquivalent = world.blueEquivalent;
  let nonFiniteTicks = 0;
  const bossFirstSeen = new Map<number, number>();
  const bossTtks: number[] = [];
  let talentPicks = 0;

  const cpuStart = performance.now();
  for (let i = 0; i < maxTicks && world.phase === 'playing'; i++) {
    while (world.pendingTalentChoices.length > 0) {
      const pick = pickBotTalent(world, options.bot);
      if (!world.chooseTalent(pick)) break;
      talentPicks++;
    }
    world.tick(dt, controller(world, dt));
    world.drainEvents();
    const aliveBossIds = new Set<number>();
    for (const b of world.bosses) {
      if (b.hp <= 0) continue;
      aliveBossIds.add(b.id);
      if (!bossFirstSeen.has(b.id)) bossFirstSeen.set(b.id, world.time);
    }
    for (const [id, seenAt] of bossFirstSeen) {
      if (!aliveBossIds.has(id)) {
        bossTtks.push(+(world.time - seenAt).toFixed(2));
        bossFirstSeen.delete(id);
      }
    }
    if (world.blueCount > maxBlue) maxBlue = world.blueCount;
    if (world.redCount > maxRed) maxRed = world.redCount;
    const eq = world.blueEquivalent;
    if (eq > maxEquivalent) maxEquivalent = eq;
    if (
      !Number.isFinite(world.anchorX) ||
      !Number.isFinite(world.anchorZ) ||
      !Number.isFinite(eq)
    ) {
      nonFiniteTicks++;
      if (nonFiniteTicks >= 5) break;
    }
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
    maxEquivalent,
    nonFiniteTicks,
    weaponLevel: world.weaponLevel,
    maxBlueModelsSeen: maxBlue,
    maxRedModelsSeen: maxRed,
    cpuMs: +cpuMs.toFixed(1),
    bossTtks,
    talentPicks,
  };
}
