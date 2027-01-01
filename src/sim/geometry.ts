const EPS = 1e-9;

export function segmentCircleT(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  cx: number,
  cz: number,
  r: number,
): number | null {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const fx = x0 - cx;
  const fz = z0 - cz;
  const c = fx * fx + fz * fz - r * r;
  const a = dx * dx + dz * dz;
  if (a < EPS) return c <= 0 ? 0 : null;
  const b = 2 * (fx * dx + fz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = (-b - sq) / (2 * a);
  const t2 = (-b + sq) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t1 < 0 && t2 >= 0) return 0;
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

export function segmentAabbT(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number | null {
  const dx = x1 - x0;
  const dz = z1 - z0;
  let tmin = 0;
  let tmax = 1;
  if (Math.abs(dx) < EPS) {
    if (x0 < minX || x0 > maxX) return null;
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < EPS) {
    if (z0 < minZ || z0 > maxZ) return null;
  } else {
    let t1 = (minZ - z0) / dz;
    let t2 = (maxZ - z0) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin >= 0 && tmin <= 1 ? tmin : null;
}

export function pushCircleOutOfAabb(
  cx: number,
  cz: number,
  radius: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): { x: number; z: number } {
  const qx = Math.min(Math.max(cx, minX), maxX);
  const qz = Math.min(Math.max(cz, minZ), maxZ);
  const dx = cx - qx;
  const dz = cz - qz;
  const distSq = dx * dx + dz * dz;
  if (distSq > EPS) {
    if (distSq >= radius * radius) return { x: cx, z: cz };
    const dist = Math.sqrt(distSq);
    return { x: qx + (dx / dist) * radius, z: qz + (dz / dist) * radius };
  }
  const toLeft = cx - minX + radius;
  const toRight = maxX - cx + radius;
  const toBottom = cz - minZ + radius;
  const toTop = maxZ - cz + radius;
  const m = Math.min(toLeft, toRight, toBottom, toTop);
  if (m === toLeft) return { x: minX - radius, z: cz };
  if (m === toRight) return { x: maxX + radius, z: cz };
  if (m === toBottom) return { x: cx, z: minZ - radius };
  return { x: cx, z: maxZ + radius };
}
