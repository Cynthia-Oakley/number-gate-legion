import type { BalanceConfig } from '../src/config/balance';
import { BALANCE } from '../src/config/balance';
import { LEVEL_1 } from '../src/config/levels';
import type { InputCommand, LevelConfig } from '../src/sim/types';
import { World } from '../src/sim/world';

export type BotPolicy = 'smart' | 'casual' | 'distracted' | 'greedy-stationary';

export interface BotProfile {
  reactionDelay: number;
  farmTarget: number;
  standOff: number;
  margin: number;
}

export const BOT_PROFILES: Record<Exclude<BotPolicy, 'greedy-stationary'>, BotProfile> = {
  smart: { reactionDelay: 0, farmTarget: 50, standOff: 10.5, margin: 1.4 },
  casual: { reactionDelay: 0.28, farmTarget: 35, standOff: 9.5, margin: 1.0 },
  distracted: { reactionDelay: 0.5, farmTarget: 35, standOff: 9.5, margin: 1.0 },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function createBotController(
  policy: BotPolicy,
  profileOverrides?: Partial<BotProfile>,
): (world: World, dt?: number) => InputCommand {
  const profile: BotProfile = {
    ...(policy === 'greedy-stationary' ? BOT_PROFILES.casual : BOT_PROFILES[policy]),
    ...profileOverrides,
  };
  let lockedGateId: number | null = null;
  const windupSeenAt = new Map<number, number>();
  const dodgingBosses = new Set<number>();

  return (world: World, dt = 1 / 60): InputCommand => {
    const speed = world.config.controls.moveSpeed;
    const step = speed * dt;
    const ax = world.anchorX;
    const az = world.anchorZ;
    const b = world.level.bounds;

    const moveToward = (tx: number, tz: number): InputCommand => {
      const dx = tx - ax;
      const dz = tz - az;
      const d = Math.hypot(dx, dz);
      if (d < 1e-4) return { dx: 0, dz: 0 };
      const s = Math.min(step, d * 0.9 + 0.05);
      return { dx: (dx / d) * s, dz: (dz / d) * s };
    };

    if (policy === 'greedy-stationary') {
      // 沿外侧安全通道走到中场空地后彻底站桩，让 Boss 走过来抡锤（检验锤击杀伤力）
      if (az < 25) return moveToward(5.8, 26);
      return { dx: 0, dz: 0 };
    }

    // 1. 红圈规避（带反应延迟模型）
    for (const boss of world.bosses) {
      if (boss.state !== 'windup') {
        windupSeenAt.delete(boss.id);
        dodgingBosses.delete(boss.id);
        continue;
      }
      if (!windupSeenAt.has(boss.id)) windupSeenAt.set(boss.id, world.time);
      const seenFor = world.time - (windupSeenAt.get(boss.id) ?? world.time);
      const d = Math.hypot(ax - boss.lockX, az - boss.lockZ);
      const safeR = world.config.boss.slamRadius + profile.margin;
      if (dodgingBosses.has(boss.id) || (seenFor >= profile.reactionDelay && d < safeR)) {
        dodgingBosses.add(boss.id);
        let ux = ax - boss.lockX;
        let uz = az - boss.lockZ;
        if (Math.hypot(ux, uz) < 0.01) {
          ux = ax >= 0 ? 1 : -1;
          uz = -0.4;
        }
        const len = Math.hypot(ux, uz) || 1;
        ux /= len;
        uz /= len;
        if ((ax < b.minX + 1.5 && ux < 0) || (ax > b.maxX - 1.5 && ux > 0)) {
          ux = -ux * 0.5;
          uz = Math.abs(uz) < 0.4 ? 0.8 : uz;
        }
        const n = Math.hypot(ux, uz) || 1;
        return { dx: (ux / n) * step, dz: (uz / n) * step };
      }
    }

    // 近身红兵排斥向量
    let repX = 0;
    let repZ = 0;
    for (let i = 0; i < world.redCount; i++) {
      const dx = ax - world.rx[i];
      const dz = az - world.rz[i];
      const d = Math.hypot(dx, dz);
      if (d < 4.2 && d > 0.05) {
        const w = ((4.2 - d) / 4.2) ** 2;
        repX += (dx / d) * w;
        repZ += (dz / d) * w;
      }
    }

    const leftPillar = world.pillars.find((p) => p.maxHp === 3);
    const leftGatesAlive = world.gates.some((g) => g.alive && g.op === 'add' && g.x > 1.5);

    if (leftPillar?.alive) {
      const standZ = leftPillar.z - leftPillar.depth / 2 - 4.2;
      return moveToward(clamp(leftPillar.x, -5.5, 5.5), standZ);
    }

    if (leftGatesAlive && world.blueCount < profile.farmTarget) {
      let pool = world.gates.filter((g) => g.alive && g.op === 'add' && g.x > 4.5);
      if (pool.length === 0)
        pool = world.gates.filter((g) => g.alive && g.op === 'add' && g.x > 1.5);
      let target = pool.find((g) => g.id === lockedGateId) ?? null;
      if (!target) {
        pool.sort((a, b2) => Math.hypot(a.x - ax, a.z - az) - Math.hypot(b2.x - ax, b2.z - az));
        target = pool[0] ?? null;
        lockedGateId = target ? target.id : null;
      }
      if (target) {
        const tooCloseMobs = Math.hypot(repX, repZ) > 2.2;
        if (tooCloseMobs && world.blueCount < 25) return { dx: -step * 0.4, dz: -step };
        return moveToward(target.x, target.z);
      }
    }
    lockedGateId = null;

    // 附近安全补给门
    let bestSupply: { x: number; z: number; d: number } | null = null;
    for (const g of world.gates) {
      if (!g.alive || g.op !== 'add') continue;
      const d = Math.hypot(g.x - ax, g.z - az);
      if (d < 13 && (!bestSupply || d < bestSupply.d)) {
        let unsafe = false;
        for (const boss of world.bosses) {
          if (
            boss.state === 'windup' &&
            Math.hypot(g.x - boss.lockX, g.z - boss.lockZ) < world.config.boss.slamRadius + 2
          ) {
            unsafe = true;
          }
        }
        if (!unsafe) bestSupply = { x: g.x, z: g.z, d };
      }
    }
    if (bestSupply && world.blueCount < 180) {
      return moveToward(bestSupply.x, bestSupply.z);
    }

    // Boss 战风筝输出站位
    if (world.bosses.length > 0) {
      let boss = world.bosses[0];
      for (const cand of world.bosses) {
        if (Math.hypot(cand.x - ax, cand.z - az) < Math.hypot(boss.x - ax, boss.z - az))
          boss = cand;
      }
      const wantZ = boss.z - profile.standOff;
      const wantX = clamp(boss.x, -5.2, 5.2);
      if (Math.hypot(repX, repZ) > 1.2) {
        return {
          dx: clamp(repX * 2.2 * step + (wantX - ax) * 0.25 * step, -step, step),
          dz: clamp((Math.max(wantZ, az - 3) - az) * 0.6 * step + repZ * 2 * step, -step, step),
        };
      }
      return moveToward(wantX, wantZ);
    }

    // 无 Boss 时清理残余波次追击兵
    if (world.redCount > 0 && world.phase === 'playing') {
      let nearMobIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < world.redCount; i++) {
        if (world.rguard[i] !== 0) continue;
        const d = Math.hypot(world.rx[i] - ax, world.rz[i] - az);
        if (d < bestD) {
          bestD = d;
          nearMobIdx = i;
        }
      }
      if (nearMobIdx >= 0) {
        return moveToward(world.rx[nearMobIdx], world.rz[nearMobIdx] - 9);
      }
    }

    return { dx: 0, dz: 0 };
  };
}

export interface HeadlessResult {
  seed: number;
  policy: BotPolicy;
  phase: World['phase'];
  timeSeconds: number;
  wavesReached: number;
  blueRemaining: number;
  peakBlue: number;
  gateGain: number;
  meleeLost: number;
  slamLost: number;
  redKilled: number;
  cpuMs: number;
}

export function runHeadlessGame(
  policy: BotPolicy,
  seed: number,
  maxSeconds = 240,
  level: LevelConfig = LEVEL_1,
  config: BalanceConfig = BALANCE,
  profileOverrides?: Partial<BotProfile>,
): HeadlessResult {
  const world = new World(level, seed, config);
  const controller = createBotController(policy, profileOverrides);
  const fixed = 1 / 60;
  const maxTicks = Math.ceil(maxSeconds / fixed);
  const cpuStart = performance.now();
  for (let i = 0; i < maxTicks && world.phase === 'playing'; i++) {
    world.tick(fixed, controller(world, fixed));
    world.drainEvents();
  }
  const cpuMs = performance.now() - cpuStart;
  return {
    seed,
    policy,
    phase: world.phase,
    timeSeconds: +world.time.toFixed(2),
    wavesReached: world.currentSegment,
    blueRemaining: world.blueCount,
    peakBlue: world.stats.peakBlue,
    gateGain: world.stats.gateGain,
    meleeLost: world.stats.meleeLost,
    slamLost: world.stats.slamLost,
    redKilled: world.stats.redKilled,
    cpuMs: +cpuMs.toFixed(1),
  };
}
