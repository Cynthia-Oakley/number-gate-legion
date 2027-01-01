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
