import type { BossSpawnDef, SegmentDef } from '../types';
import type { World } from '../world';
import { spawnRedGroupBudget } from './squad';

export function spawnSegmentBosses(world: World, seg: SegmentDef): void {
  const list: BossSpawnDef[] =
    seg.bosses ??
    (seg.boss
      ? [
          {
            kind: 'hammer',
            x: seg.boss.x,
            z: seg.boss.z,
            hp: seg.boss.hp,
            escort: seg.boss.escort,
            reinforceBudget: seg.boss.reinforceBudget ?? 0,
          },
        ]
      : []);

  for (const b of list) {
    world.spawnBoss(
      b.x,
      b.z,
      b.hp,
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
      );
    }
  }
}

export function updateSegments(dt: number, world: World): void {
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
    const hasBosses = seg.bosses ? seg.bosses.length > 0 : Boolean(seg.boss);
    if (hasBosses && world.anchorZ >= seg.bossTriggerZ) {
      spawnSegmentBosses(world, seg);
      world.segmentPhase = 'boss';
      world.anchorHoldZ = seg.playerHoldZ;
      world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    }
  } else if (world.segmentPhase === 'boss') {
    world.anchorHoldZ = seg.playerHoldZ;
    world.anchorZ = Math.min(world.anchorZ, seg.playerHoldZ);
    if (world.bosses.length === 0) {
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
    world.segmentTimer -= dt;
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
