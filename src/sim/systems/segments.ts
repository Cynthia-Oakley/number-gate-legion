import type { SegmentDef } from '../types';
import type { World } from '../world';
import { spawnRedGroupBudget } from './squad';

function spawnSegmentBoss(world: World, seg: SegmentDef): void {
  world.spawnBoss(
    seg.boss.x,
    seg.boss.z,
    seg.boss.hp,
    seg.index,
    seg.slamDamage,
    seg.boss.reinforceBudget ?? 0,
  );
  if (seg.boss.escort > 0) {
    spawnRedGroupBudget(
      world,
      seg.boss.x,
      seg.boss.z + 1.5,
      seg.boss.escort,
      8,
      0.7,
      world.config.red.activationRange,
      true,
    );
  }
}

export function updateSegments(_dt: number, world: World): void {
  if (world.phase !== 'playing') return;
  const seg = world.level.segments[world.currentSegment - 1];

  if (world.anchorHoldZ !== null || world.segmentPhase !== 'intermission') {
    compactBehind(world);
  }

  if (!seg) {
    return;
  }

  if (world.segmentPhase === 'approach') {
    world.anchorHoldZ = null;
    if (world.anchorZ >= seg.bossTriggerZ) {
      spawnSegmentBoss(world, seg);
      world.segmentPhase = 'boss';
      world.anchorHoldZ = seg.playerHoldZ;
      world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    }
  } else if (world.segmentPhase === 'boss') {
    world.anchorHoldZ = seg.playerHoldZ;
    world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    if (world.bosses.length === 0) {
      world.bossesKilled++;
      world.clearReds();
      if (world.currentSegment >= world.level.segments.length) {
        if (world.blueCount > 0) {
          world.phase = 'victory';
          world.events.push({ type: 'gameOver', victory: true });
        }
      } else {
        world.segmentPhase = 'intermission';
        world.segmentTimer = world.config.segment.intermissionSeconds;
        world.anchorHoldZ = null;
      }
    }
  } else if (world.segmentPhase === 'intermission') {
    world.anchorHoldZ = null;
    world.segmentTimer -= _dt;
    if (world.segmentTimer <= 0) {
      world.currentSegment += 1;
      const next = world.level.segments[world.currentSegment - 1];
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
