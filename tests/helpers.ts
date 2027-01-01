import { BALANCE, type BalanceConfig } from '../src/config/balance';
import { LEVEL_1, type LevelConfig } from '../src/config/levels';

export function makeTestLevel(overrides: Partial<LevelConfig> = {}): LevelConfig {
  const base = structuredClone(LEVEL_1);
  base.gates = [];
  base.pillars = [];
  base.mobGroups = [];
  base.firstBoss = { x: 0, z: 400, hp: 100000, escort: 0 };
  base.maxWaves = 0;
  return { ...base, ...overrides };
}

export function makeTestConfig(mutate?: (c: BalanceConfig) => void): BalanceConfig {
  const cfg = structuredClone(BALANCE);
  if (mutate) mutate(cfg);
  return cfg;
}
