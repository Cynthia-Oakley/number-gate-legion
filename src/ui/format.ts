import type { ProjectileKind } from '../sim/types';

export function projectileShortName(kind: ProjectileKind): string {
  if (kind === 'fire') return '烈焰';
  if (kind === 'ice') return '寒冰';
  if (kind === 'pierce') return '穿透';
  return '弓';
}

export function formatPower(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const v = Math.max(0, n);
  const trim = (x: number) => x.toFixed(2).replace(/\.?0+$/, '');
  if (v < 10000) return String(Math.round(v));
  if (v < 1e6) return `${trim(v / 1e3)}K`;
  if (v < 1e9) return `${trim(v / 1e6)}M`;
  if (v < 1e12) return `${trim(v / 1e9)}B`;
  return `${trim(v / 1e12)}T`;
}
