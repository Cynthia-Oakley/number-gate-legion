import {
  computeRunModifiers,
  getTalentDef,
  TALENT_DEFS,
  type TalentDef,
} from '../../config/talents';
import type { World } from '../world';
import { blueEquivalent, maxBlueHp } from './squad';

function eligibleTalents(world: World): TalentDef[] {
  return TALENT_DEFS.filter((d) => {
    const cur = world.talentStacks[d.id] ?? 0;
    if (cur >= d.maxStacks) return false;
    if (d.requires && (world.talentStacks[d.requires] ?? 0) <= 0) return false;
    return true;
  });
}

function pickRarity(
  rng: () => number,
  tb: { common: number; rare: number; epic: number },
): keyof typeof tb {
  const total = Math.max(0, tb.common) + Math.max(0, tb.rare) + Math.max(0, tb.epic);
  if (total <= 0) return 'common';
  let r = rng() * total;
  r -= Math.max(0, tb.common);
  if (r < 0) return 'common';
  r -= Math.max(0, tb.rare);
  if (r < 0) return 'rare';
  return 'epic';
}

export function rollTalentChoices(world: World): string[] {
  const candidates = eligibleTalents(world);
  const offerCount = Math.max(1, Math.floor(world.talentBalance.offerCount));
  if (candidates.length <= offerCount) return candidates.map((d) => d.id);

  const chosen: string[] = [];
  for (let iter = 0; iter < offerCount * 4 && chosen.length < offerCount; iter++) {
    const remaining = candidates.filter((d) => !chosen.includes(d.id));
    if (remaining.length === 0) break;
    const rar = pickRarity(world.rng, world.talentBalance.rarityWeights);
    const inRarity = remaining.filter((d) => d.rarity === rar);
    const pool = inRarity.length > 0 ? inRarity : remaining;
    const pick = pool[Math.min(pool.length - 1, Math.floor(world.rng() * pool.length))];
    chosen.push(pick.id);
  }
  for (const d of candidates) {
    if (chosen.length >= offerCount) break;
    if (!chosen.includes(d.id)) chosen.push(d.id);
  }
  return chosen;
}

export function offerTalents(world: World): void {
  const choices = rollTalentChoices(world);
  if (choices.length > 0) {
    world.pendingTalentChoices = choices;
    world.events.push({ type: 'talentOffer' });
  }
}

export function effectiveShieldMax(world: World): number {
  if (!world.mods.shieldEnabled) return 0;
  return (
    world.talentBalance.shield.basePoolFlat + blueEquivalent(world) * world.mods.shieldPoolPerE
  );
}

export function effectiveAttackSpeed(world: World): number {
  return (
    world.mods.attackSpeedMul *
    (1 + world.frenzyCount * world.talentBalance.frenzy.attackSpeedPerFrenzy)
  );
}

export function iceMoveFactor(world: World): number {
  const m = world.config.bossKinds.freeze.moveMul;
  return m + (1 - m) * world.mods.iceResist;
}

export function iceShootFactor(world: World): number {
  const s = world.config.bossKinds.freeze.shootRateMul;
  return s + (1 - s) * world.mods.iceResist;
}

function healAllBlue(world: World, ratioOfMax: number): void {
  for (let i = 0; i < world.blueCount; i++) {
    if (world.bhp[i] <= 0) continue;
    const maxHp = maxBlueHp(Math.max(1, world.btier[i] || 1), world.config);
    world.bhp[i] = Math.min(maxHp, world.bhp[i] + maxHp * ratioOfMax);
  }
}

export function chooseTalentInWorld(id: string, world: World): boolean {
  if (!world.pendingTalentChoices.includes(id)) return false;
  const def = getTalentDef(id);
  world.talentStacks[id] = (world.talentStacks[id] ?? 0) + 1;
  world.mods = computeRunModifiers(world.talentStacks, world.talentBalance);

  const tb = world.talentBalance;
  if (def.id === 'field_medic') {
    healAllBlue(world, tb.medic.instantHealRatioOnPick);
  } else if (def.id === 'shield_wall') {
    world.blueShield = effectiveShieldMax(world);
    world.shieldNoHitTimer = tb.shield.regenDelay;
  } else if (def.id === 'supply') {
    const power = Math.max(1, Math.round(world.blueEquivalent * tb.supply.addPowerRatio));
    world.spawnBlue(power, world.anchorX, world.anchorZ);
    healAllBlue(world, tb.supply.healRatio);
  }

  world.pendingTalentChoices = [];
  world.events.push({ type: 'talentPicked', id });
  return true;
}

export function updateTalents(dt: number, world: World): void {
  const tb = world.talentBalance;

  world.shieldPulseCooldown = Math.max(0, world.shieldPulseCooldown - dt);
  world.shieldNoHitTimer += dt;
  const maxS = effectiveShieldMax(world);
  if (!world.mods.shieldEnabled) {
    world.blueShield = 0;
  } else {
    if (world.blueShield > maxS) world.blueShield = maxS;
    if (world.shieldNoHitTimer >= tb.shield.regenDelay && world.blueShield < maxS) {
      world.blueShield = Math.min(
        maxS,
        world.blueShield + maxS * tb.shield.regenFractionPerSec * dt,
      );
    }
  }

  if (world.mods.healPerSecRatio > 0 && world.blueCount > 0) {
    for (let i = 0; i < world.blueCount; i++) {
      if (world.bhp[i] <= 0) continue;
      const maxHp = maxBlueHp(Math.max(1, world.btier[i] || 1), world.config);
      if (world.bhp[i] < maxHp) {
        world.bhp[i] = Math.min(maxHp, world.bhp[i] + maxHp * world.mods.healPerSecRatio * dt);
      }
    }
  }

  if (world.frenzyTimer > 0) {
    world.frenzyTimer -= dt;
    if (world.frenzyTimer <= 0) {
      world.frenzyTimer = 0;
      world.frenzyCount = 0;
    }
  }
  const deltaKills = Math.max(0, world.stats.redKilled - world.frenzyTrackRedKilled);
  world.frenzyTrackRedKilled = world.stats.redKilled;
  if (world.mods.frenzyCardStacks > 0 && deltaKills > 0) {
    const cap = tb.frenzy.capPerStack * world.mods.frenzyCardStacks;
    world.frenzyCount = Math.min(cap, world.frenzyCount + deltaKills);
    world.frenzyTimer = tb.frenzy.duration;
  }
}
