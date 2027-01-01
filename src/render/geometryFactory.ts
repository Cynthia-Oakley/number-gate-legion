import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type BossKind, type ProjectileKind, RED_KIND, type RedKindCode } from '../sim/types';

export const FACTION_COLORS = {
  blue: 0x1e88ff,
  red: 0xe53935,
  gateBlue: 0x1591ff,
  gateYellow: 0xffc82e,
  gateRed: 0xd63c3c,
} as const;

const BLUE_TIER_PALETTE = [
  0x1e88ff, 0x2563eb, 0x4f46e5, 0x7c3aed, 0x0891b2, 0x0d9488, 0xd97706, 0xe11d48,
];
const RED_TIER_PALETTE = [0xe53935, 0xdc2626, 0xb91c1c, 0x991b1b, 0xea580c, 0x9f1239];

export function tierVisualScale(tier: number): number {
  const t = Number.isFinite(tier) ? Math.max(1, tier) : 1;
  return Math.min(1.85, 1 + 0.2 * (t - 1));
}

export function blueTierColor(tier: number): number {
  const idx = Math.min(BLUE_TIER_PALETTE.length - 1, Math.max(1, Math.floor(tier)) - 1);
  return BLUE_TIER_PALETTE[idx];
}

export function redTierColor(tier: number): number {
  const idx = Math.min(RED_TIER_PALETTE.length - 1, Math.max(1, Math.floor(tier)) - 1);
  return RED_TIER_PALETTE[idx];
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const p of nonIndexed) p.computeVertexNormals();
  const merged = mergeGeometries(nonIndexed, false);
  for (const p of nonIndexed) p.dispose();
  if (!merged) throw new Error('mergeGeometries failed');
  merged.computeBoundingBox();
  return merged;
}

export function createSoldierGeometry(kind: 'archer' | 'red' = 'archer'): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(0.38, 0.46, 0.26).translate(0, 0.23, 0);
  const head = new THREE.SphereGeometry(0.155, 8, 6).translate(0, 0.62, 0);
  const hat = new THREE.ConeGeometry(0.19, 0.2, 6).translate(0, 0.86, 0);
  if (kind === 'archer') {
    const bow = new THREE.BoxGeometry(0.05, 0.44, 0.05).rotateZ(0.2).translate(0.24, 0.45, 0.12);
    return mergeParts([body, head, hat, bow]);
  }
  const spear = new THREE.BoxGeometry(0.04, 0.52, 0.04).translate(0.24, 0.52, 0.12);
  return mergeParts([body, head, hat, spear]);
}

export interface BossRig {
  group: THREE.Group;
  hammerPivot: THREE.Group;
  bodyMaterials: THREE.MeshLambertMaterial[];
  kind: BossKind;
}

export function createBossRig(kind: BossKind = 'hammer'): BossRig {
  const group = new THREE.Group();
  const robeColor =
    kind === 'charger'
      ? 0x7a2e2e
      : kind === 'burn'
        ? 0xb8401e
        : kind === 'freeze'
          ? 0x2b7ea8
          : kind === 'meteor'
            ? 0x4c4a3a
            : 0x4a2c72;
  const trimColor =
    kind === 'charger'
      ? 0xd9534f
      : kind === 'burn'
        ? 0xff8c1a
        : kind === 'freeze'
          ? 0x8cecff
          : kind === 'meteor'
            ? 0xd8b44a
            : 0x8c5bd6;
  const robeMat = new THREE.MeshLambertMaterial({ color: robeColor });
  const trimMat = new THREE.MeshLambertMaterial({ color: trimColor });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xd9c5b2 });
  const headMat = new THREE.MeshLambertMaterial({ color: 0x3b3344 });
  const hammerHandleMat = new THREE.MeshLambertMaterial({ color: 0x6e4f32 });
  const hammerHeadMat = new THREE.MeshLambertMaterial({
    color:
      kind === 'charger'
        ? 0x5a3a35
        : kind === 'burn'
          ? 0xff5a1f
          : kind === 'freeze'
            ? 0x8ef0ff
            : kind === 'meteor'
              ? 0x8a6d2f
              : 0x474b54,
  });

  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  addMesh(group, new THREE.BoxGeometry(0.55, 0.9, 0.55), headMat, -0.45, 0.45, 0);
  addMesh(group, new THREE.BoxGeometry(0.55, 0.9, 0.55), headMat, 0.45, 0.45, 0);
  addMesh(group, new THREE.BoxGeometry(2.2, 2.2, 1.4), robeMat, 0, 1.95, 0);
  addMesh(group, new THREE.BoxGeometry(2.26, 0.32, 1.46), hammerHandleMat, 0, 1.35, 0);
  addMesh(group, new THREE.BoxGeometry(0.8, 0.6, 1.5), trimMat, -1.35, 2.9, 0);
  addMesh(group, new THREE.BoxGeometry(0.8, 0.6, 1.5), trimMat, 1.35, 2.9, 0);
  addMesh(group, new THREE.SphereGeometry(0.62, 12, 10), skinMat, 0, 3.62, 0);
  addMesh(group, new THREE.CylinderGeometry(0.32, 0.42, 0.36, 8), headMat, 0, 4.18, 0);

  const hammerPivot = new THREE.Group();
  hammerPivot.position.set(1.5, 2.85, 0.2);
  group.add(hammerPivot);
  addMesh(
    hammerPivot,
    new THREE.CylinderGeometry(0.11, 0.11, 3.2, 8),
    hammerHandleMat,
    0,
    -1.0,
    0.6,
  );
  addMesh(hammerPivot, new THREE.BoxGeometry(1.9, 1.3, 1.3), hammerHeadMat, 0, -2.4, 0.6);

  if (kind === 'charger') {
    addMesh(
      group,
      new THREE.ConeGeometry(0.45, 1.2, 6).rotateX(Math.PI / 2),
      hammerHeadMat,
      0,
      1.2,
      -1.2,
    );
  } else if (kind === 'burn') {
    addMesh(group, new THREE.CylinderGeometry(0.35, 0.5, 0.5, 8), hammerHeadMat, 0, 4.6, 0);
  } else if (kind === 'freeze') {
    addMesh(group, new THREE.ConeGeometry(0.35, 0.9, 6), trimMat, -0.7, 4.5, 0);
    addMesh(group, new THREE.ConeGeometry(0.35, 0.9, 6), trimMat, 0.7, 4.5, 0);
  } else if (kind === 'meteor') {
    addMesh(group, new THREE.BoxGeometry(0.25, 3.2, 0.25), hammerHandleMat, 0, 2.8, 0.9);
  }

  group.scale.setScalar(1.3);
  return { group, hammerPivot, bodyMaterials: [robeMat, trimMat, hammerHeadMat], kind };
}

export function projectileColor(kind: ProjectileKind, tier: number): number {
  const baseHex =
    kind === 'fire'
      ? 0xff6426
      : kind === 'ice'
        ? 0x4de3ff
        : kind === 'pierce'
          ? 0xb866ff
          : 0x8fd8ff;
  const topHex =
    kind === 'fire'
      ? 0xffe08a
      : kind === 'ice'
        ? 0xe4ffff
        : kind === 'pierce'
          ? 0xf4d6ff
          : 0xfff0a8;
  const c = new THREE.Color(baseHex);
  const target = new THREE.Color(topHex);
  const ratio = Math.min(0.8, Math.max(0, (tier - 1) * 0.16));
  c.lerp(target, ratio);
  return c.getHex();
}

export function createRedSoldierGeometry(kind: RedKindCode = RED_KIND.melee): THREE.BufferGeometry {
  if (kind === RED_KIND.melee) return createSoldierGeometry('red');
  const body = new THREE.BoxGeometry(0.38, 0.46, 0.26).translate(0, 0.23, 0);
  const head = new THREE.SphereGeometry(0.155, 8, 6).translate(0, 0.62, 0);
  if (kind === RED_KIND.shield) {
    const hat = new THREE.CylinderGeometry(0.18, 0.2, 0.12, 8).translate(0, 0.8, 0);
    const shield = new THREE.BoxGeometry(0.68, 0.78, 0.1).translate(0, 0.42, 0.25);
    return mergeParts([body, head, hat, shield]);
  }
  if (kind === RED_KIND.rusher) {
    const hat = new THREE.ConeGeometry(0.2, 0.32, 6).translate(0, 0.92, 0);
    const lance = new THREE.ConeGeometry(0.1, 0.65, 6)
      .rotateX(Math.PI / 2)
      .translate(0.2, 0.5, 0.38);
    return mergeParts([body, head, hat, lance]);
  }
  const hat = new THREE.CylinderGeometry(0.24, 0.16, 0.18, 8).translate(0, 0.84, 0);
  const spear = new THREE.BoxGeometry(0.05, 1.0, 0.05).rotateX(-0.35).translate(0.26, 0.68, 0.12);
  return mergeParts([body, head, hat, spear]);
}
