import { adaptBossHp } from '../levelGen';
import type { SegmentDef } from '../types';
import { RED_KIND } from '../types';
import type { World } from '../world';
import { spawnRedGroupBudget } from './squad';
import { offerTalents } from './talents';

export function spawnSegmentBosses(world: World, seg: SegmentDef): void {
  const currentDps = world.getTheoreticalDps();
  for (const b of seg.bosses) {
    const hp = seg.expectedDps
      ? adaptBossHp(b.hp, currentDps, seg.expectedDps, world.config.boss)
      : b.hp;
    world.spawnBoss(
      b.x,
      b.z,
      hp,
      seg.index,
      seg.slamDamage,
      b.reinforceBudget,
      b.kind,
      b.initialDelay ?? 0,
    );
    if (b.escort > 0) {
      spawnRedGroupBudget(
        world,
        b.x,
        b.z + 1.5,
        b.escort,
        8,
        0.7,
        world.config.red.activationRange,
        true,
        RED_KIND.melee,
      );
    }
  }
}

function enterIntermission(world: World): void {
  world.clearCombatField();
  world.segmentPhase = 'intermission';
  world.segmentTimer = world.config.segment.intermissionSeconds;
  world.anchorHoldZ = null;
}

export function updateSegments(dt: number, world: World): void {
  if (world.phase !== 'playing') return;

  if (world.anchorHoldZ !== null || world.segmentPhase !== 'intermission') {
    compactBehind(world);
  }

  const seg = world.ensureSegmentPlan(world.currentSegment);
  if (!seg) return;

  if (world.segmentPhase === 'approach') {
    world.anchorHoldZ = null;
    if (seg.bosses.length > 0 && world.anchorZ >= seg.bossTriggerZ) {
      spawnSegmentBosses(world, seg);
      world.segmentPhase = 'boss';
      world.anchorHoldZ = seg.playerHoldZ;
      world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    } else if (seg.bosses.length === 0 && world.anchorZ >= seg.endZ) {
      enterIntermission(world);
    }
  } else if (world.segmentPhase === 'boss') {
    world.anchorHoldZ = seg.playerHoldZ;
    world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    if (world.bosses.length === 0) {
      world.clearCombatField();
      if (
        world.runMode === 'levels' &&
        world.currentSegment >= world.level.segments.length &&
        world.blueCount > 0
      ) {
        world.phase = 'victory';
        world.events.push({ type: 'gameOver', victory: true });
      } else if (world.blueCount > 0) {
        enterIntermission(world);
        offerTalents(world);
      }
    }
  } else if (world.segmentPhase === 'intermission') {
    world.anchorHoldZ = null;
    world.segmentTimer -= dt;
    if (world.segmentTimer <= 0) {
      world.currentSegment += 1;
      const next = world.ensureSegmentPlan(world.currentSegment);
      if (next) world.loadSegmentContent(next);
      world.segmentPhase = 'approach';
    }
  }
}

function compactBehind(world: World): void {
  const limitZ = world.anchorZ - world.config.segment.despawnBehind;
  let gw = 0;
  for (let i = 0; i < world.gates.length; i++) {
    const g = world.gates[i];
    if (g.z >= limitZ) world.gates[gw++] = g;
  }
  world.gates.length = gw;

  let pw = 0;
  for (let i = 0; i < world.pillars.length; i++) {
    const p = world.pillars[i];
    if (p.z >= limitZ) world.pillars[pw++] = p;
  }
  world.pillars.length = pw;
}
