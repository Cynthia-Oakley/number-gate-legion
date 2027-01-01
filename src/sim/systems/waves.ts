import type { World } from '../world';

const waveRedScratch = new Uint8Array(4000);

function spawnWaveContent(world: World, waveNumber: number): void {
  const lvl = world.level;
  const b = lvl.bounds;
  const bx = Math.min(Math.max(world.anchorX, -4), 4);
  const bz = world.anchorZ + 24;
  const hp = Math.round(lvl.bossHpBase * lvl.bossHpGrowth ** (waveNumber - 1));
  const boss = world.spawnBoss(bx, bz, hp, waveNumber);
  const escort = lvl.waveEscort[waveNumber - 1] ?? 0;
  if (escort > 0) {
    world.spawnRedGroup(
      boss.x,
      boss.z + 1.5,
      escort,
      8,
      0.7,
      world.config.red.activationRange,
      true,
    );
  }

  const supplies = lvl.waveSupplyOffsets[waveNumber - 1] ?? [];
  for (const s of supplies) {
    let gx = Math.min(Math.max(world.anchorX + s.dx, b.minX + 0.5), b.maxX - 0.5);
    const gz = Math.min(Math.max(world.anchorZ + s.dz, b.minZ + 1), b.maxAnchorZ);
    const overlaps = () => world.gates.some((g) => g.alive && Math.hypot(g.x - gx, g.z - gz) < 1.5);
    if (overlaps()) {
      gx = Math.min(Math.max(gx + (gx >= world.anchorX ? -2.2 : 2.2), b.minX + 0.5), b.maxX - 0.5);
    }
    world.addGate({
      x: gx,
      z: gz,
      op: s.op,
      value: s.value,
      color: s.value >= 99 ? 'yellow' : 'blue',
    });
  }
  world.events.push({ type: 'waveStart', wave: waveNumber });
}

export function updateWaves(dt: number, world: World): void {
  if (world.phase !== 'playing' || world.level.maxWaves <= 0) return;

  if (world.waveState === 'active') {
    if (world.bosses.length > 0) return;

    if (world.wave >= world.level.maxWaves) {
      if (world.blueCount <= 0) return;
      worldRedsToZero(world);
      world.phase = 'victory';
      world.events.push({ type: 'gameOver', victory: true });
      return;
    }

    let waveMobs = 0;
    for (let i = 0; i < world.redCount; i++) {
      if (world.rguard[i] === 0) waveMobs++;
    }
    if (waveMobs <= world.config.wave.clearThreshold) {
      clearWaveMobsOnly(world);
      world.waveState = 'intermission';
      world.waveTimer = world.config.wave.intermission;
    }
  } else {
    world.waveTimer -= dt;
    if (world.waveTimer <= 0) {
      world.wave += 1;
      world.waveState = 'active';
      spawnWaveContent(world, world.wave);
    }
  }
}

function worldRedsToZero(world: World): void {
  if (world.redCount === 0) return;
  waveRedScratch.fill(1, 0, world.redCount);
  world.compactReds(waveRedScratch);
}

function clearWaveMobsOnly(world: World): void {
  if (world.redCount === 0) return;
  waveRedScratch.fill(0, 0, world.redCount);
  for (let i = 0; i < world.redCount; i++) {
    if (world.rguard[i] === 0) waveRedScratch[i] = 1;
  }
  world.compactReds(waveRedScratch);
}
