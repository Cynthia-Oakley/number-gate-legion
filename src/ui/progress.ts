const DEFAULT_KEY = 'ngl:maxClearedLevel';

export function nextMaxCleared(prev: number, clearedLevel: number): number {
  const a = Number.isFinite(prev) ? Math.max(0, Math.floor(prev)) : 0;
  const b = Number.isFinite(clearedLevel) ? Math.max(0, Math.floor(clearedLevel)) : 0;
  return Math.max(a, b);
}

export function loadMaxCleared(
  storage: Pick<Storage, 'getItem'> | null,
  key = DEFAULT_KEY,
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(key);
    if (raw === null) return 0;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.floor(n);
  } catch {
    return 0;
  }
}

export function saveMaxCleared(
  storage: Pick<Storage, 'setItem'> | null,
  level: number,
  key = DEFAULT_KEY,
): void {
  if (!storage) return;
  try {
    const v = Math.max(0, Math.floor(level));
    storage.setItem(key, String(v));
  } catch {
    // 隐私模式或存储已满时静默降级
  }
}

export interface EndlessBest {
  bestSegment: number;
  bestBossKills: number;
}

const ENDLESS_SEG_KEY = 'ngl:endlessBestSegment';
const ENDLESS_KILLS_KEY = 'ngl:endlessBestBossKills';

function readNonNegativeInt(storage: Pick<Storage, 'getItem'>, key: string): number {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return 0;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.floor(n);
  } catch {
    return 0;
  }
}

export function loadEndlessBest(storage: Pick<Storage, 'getItem'> | null): EndlessBest {
  if (!storage) return { bestSegment: 0, bestBossKills: 0 };
  return {
    bestSegment: readNonNegativeInt(storage, ENDLESS_SEG_KEY),
    bestBossKills: readNonNegativeInt(storage, ENDLESS_KILLS_KEY),
  };
}

export function saveEndlessBest(
  storage: Pick<Storage, 'setItem'> | null,
  bestSegment: number,
  bestBossKills: number,
): void {
  if (!storage) return;
  try {
    storage.setItem(ENDLESS_SEG_KEY, String(Math.max(0, Math.floor(bestSegment))));
    storage.setItem(ENDLESS_KILLS_KEY, String(Math.max(0, Math.floor(bestBossKills))));
  } catch {
    // 存储不可用时静默降级
  }
}

export function nextEndlessBest(
  prev: EndlessBest,
  segment: number,
  bossKills: number,
): EndlessBest {
  const ps = Number.isFinite(prev.bestSegment) ? Math.max(0, Math.floor(prev.bestSegment)) : 0;
  const pk = Number.isFinite(prev.bestBossKills) ? Math.max(0, Math.floor(prev.bestBossKills)) : 0;
  const s = Number.isFinite(segment) ? Math.max(0, Math.floor(segment)) : 0;
  const k = Number.isFinite(bossKills) ? Math.max(0, Math.floor(bossKills)) : 0;
  return { bestSegment: Math.max(ps, s), bestBossKills: Math.max(pk, k) };
}

export function generateRunSeed(randomValues: () => number = Math.random): number {
  return Math.floor(randomValues() * 0x100000000) >>> 0;
}
