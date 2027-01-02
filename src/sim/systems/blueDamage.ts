import type { World } from '../world';
import { blueEquivalent } from './squad';

const pulseDeadScratch = new Uint8Array(4096);
const RED_DIE_EVENT_CAP = 40;

function triggerShieldBreakPulse(world: World): void {
  const stacks = world.mods.shieldPulseStacks;
  if (stacks <= 0 || world.shieldPulseCooldown > 0) return;
  const sp = world.talentBalance.shieldPulse;
  world.shieldPulseCooldown = sp.cooldown;

  const cx = world.anchorX;
  const cz = world.anchorZ;
  const segSlam = world.level.segments[world.currentSegment - 1]?.slamDamage;
  const baseDmg =
    segSlam !== undefined && Number.isFinite(segSlam) && segSlam > 0
      ? segSlam
      : world.config.boss.slamDamageBase;
  const dmg = baseDmg * sp.damageMulPerStack * stacks;
  const rSq = sp.radius * sp.radius;

  pulseDeadScratch.fill(0, 0, world.redCount);
  let killed = 0;
  let dieEvents = 0;
  for (let r = 0; r < world.redCount; r++) {
    if (world.rhp[r] <= 0) {
      pulseDeadScratch[r] = 1;
      continue;
    }
    const dx = world.rx[r] - cx;
    const dz = world.rz[r] - cz;
    if (dx * dx + dz * dz > rSq) continue;
    const prev = world.rhp[r];
    world.rhp[r] -= dmg;
    world.recordDamage(Math.min(prev, dmg));
    if (world.rhp[r] <= 0) {
      pulseDeadScratch[r] = 1;
      killed++;
      if (dieEvents < RED_DIE_EVENT_CAP) {
        world.events.push({ type: 'mobDie', x: world.rx[r], z: world.rz[r], faction: 'red' });
        dieEvents++;
      }
    }
  }
  if (killed > 0) {
    world.stats.redKilled += killed;
    world.compactReds(pulseDeadScratch);
  }

  const maxS =
    world.talentBalance.shield.basePoolFlat + blueEquivalent(world) * world.mods.shieldPoolPerE;
  world.blueShield = Math.min(maxS, maxS * sp.refundRatio);
  world.shieldNoHitTimer = 0;
  world.events.push({ type: 'shieldPulse', x: cx, z: cz, radius: sp.radius });
}

export function damageBlue(world: World, b: number, rawDamage: number): void {
  let dmg = Math.max(0, rawDamage) * world.mods.damageTakenMul;
  if (world.blueShield > 0 && dmg > 0) {
    const absorbed = Math.min(world.blueShield, dmg * world.mods.shieldAbsorbRatio);
    world.blueShield = Math.max(0, world.blueShield - absorbed);
    dmg -= absorbed;
    world.shieldNoHitTimer = 0;
    if (world.blueShield <= 1e-6) {
      world.blueShield = 0;
      triggerShieldBreakPulse(world);
    }
  }
  world.bhp[b] -= dmg;
}
