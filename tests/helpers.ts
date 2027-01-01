import { BALANCE, type BalanceConfig } from '../src/config/balance';
import { LEVEL_1, type LevelConfig } from '../src/config/levels';

export function makeTestLevel(overrides: Partial<LevelConfig> = {}): LevelConfig {
  return {
    name: '测试关',
    initialBlue: 4,
    anchorStart: { x: 0, z: 2 },
    bounds: { minX: -9, maxX: 9 },
    segments: [],
    ...overrides,
  };
}

export function makeTestConfig(mutate?: (c: BalanceConfig) => void): BalanceConfig {
  const cfg = structuredClone(BALANCE);
  if (mutate) mutate(cfg);
  return cfg;
}

export { LEVEL_1 };
