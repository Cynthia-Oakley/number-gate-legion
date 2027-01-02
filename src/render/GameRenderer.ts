import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { gateLabel } from '../sim/systems/gates';
import {
  type GateState,
  PROJECTILE_FROM_CODE,
  RED_KIND,
  type RedKindCode,
  type SimEvent,
} from '../sim/types';
import type { World } from '../sim/world';
import {
  type BossRig,
  blueTierColor,
  createBossRig,
  createRedSoldierGeometry,
  createSoldierGeometry,
  FACTION_COLORS,
  projectileColor,
  redTierColor,
  tierVisualScale,
} from './geometryFactory';
import { createInkTexture } from './inkTexture';

const MAX_PARTICLES = 1200;
const RING_POOL_SIZE = 36;
const CORPSE_POOL_SIZE = 6;

interface RingItem {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  fromScale: number;
  toScale: number;
  active: boolean;
}

interface CorpseItem {
  group: THREE.Group;
  age: number;
  active: boolean;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.5, 400);
  private readonly dummy = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();

  private readonly blueMesh: THREE.InstancedMesh;
  private readonly redMeshes: THREE.InstancedMesh[] = [];
  private readonly enemyShotMesh: THREE.InstancedMesh;
  private readonly arrowMesh: THREE.InstancedMesh;
  private readonly particleMesh: THREE.InstancedMesh;

  private readonly gateGroups = new Map<number, { group: THREE.Group; ref: GateState }>();
  private readonly gateTexCache = new Map<string, THREE.CanvasTexture>();
  private readonly pillarMeshes = new Map<
    number,
    { mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshLambertMaterial>; flash: number }
  >();
  private readonly bossRigs = new Map<number, { rig: BossRig; lastHp: number; flash: number }>();
  private readonly warningCircles: THREE.Group[] = [];
  private readonly chargeLanes: THREE.Mesh[] = [];
  private readonly burnHazardMesh: THREE.InstancedMesh;
  private readonly burnWarnMesh: THREE.InstancedMesh;
  private readonly freezeHazardMesh: THREE.InstancedMesh;
  private readonly meteorHazardMesh: THREE.InstancedMesh;
  private readonly meteorInnerMesh: THREE.InstancedMesh;
  private readonly chainLines: Array<{
    line: THREE.Line;
    mat: THREE.LineBasicMaterial;
    age: number;
    life: number;
  }> = [];
  private chainCursor = 0;
  private readonly floatSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    age: number;
    active: boolean;
  }> = [];
  private floatCursor = 0;
  private readonly floatTexCache = new Map<string, THREE.CanvasTexture>();
  private readonly shieldBubble: THREE.Mesh;
  private readonly bridgeMesh: THREE.Mesh;
  private readonly curbMeshes: THREE.Mesh[] = [];
  private readonly seamMeshes: THREE.Mesh[] = [];
  private readonly groundMesh: THREE.Mesh;
  private readonly backdropGroup = new THREE.Group();
  private readonly gateBoxGeo = new THREE.BoxGeometry(2.3, 1.55, 0.28);
  private readonly gatePlaneGeo = new THREE.PlaneGeometry(2.15, 1.1);
  private readonly rings: RingItem[] = [];
  private readonly corpses: CorpseItem[] = [];
  private ringCursor = 0;
  private corpseCursor = 0;

  private readonly px = new Float32Array(MAX_PARTICLES);
  private readonly py = new Float32Array(MAX_PARTICLES);
  private readonly pz = new Float32Array(MAX_PARTICLES);
  private readonly pvx = new Float32Array(MAX_PARTICLES);
  private readonly pvy = new Float32Array(MAX_PARTICLES);
  private readonly pvz = new Float32Array(MAX_PARTICLES);
  private readonly plife = new Float32Array(MAX_PARTICLES);
  private readonly pmaxLife = new Float32Array(MAX_PARTICLES);
  private readonly pcr = new Float32Array(MAX_PARTICLES);
  private readonly pcg = new Float32Array(MAX_PARTICLES);
  private readonly pcb = new Float32Array(MAX_PARTICLES);
  private pCount = 0;
  private pColorDirty = false;

  private elapsed = 0;
  private shake = 0;
  private camInit = false;
  private lcg = 1234567;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0xece8df);
    this.scene.fog = new THREE.Fog(0xece8df, 80, 200);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x9a958b, 1.35);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff6e8, 1.75);
    dir.position.set(25, 45, -15);
    this.scene.add(dir);

    const bridgeMat = new THREE.MeshLambertMaterial({ color: 0xc9c5ba });
    this.bridgeMesh = new THREE.Mesh(new THREE.BoxGeometry(21.6, 2, 280), bridgeMat);
    this.scene.add(this.bridgeMesh);

    const curbMat = new THREE.MeshLambertMaterial({ color: 0xb4afa2 });
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 280), curbMat);
      curb.position.set(side * 9.8, 0.2, 0);
      this.scene.add(curb);
      this.curbMeshes.push(curb);
    }
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xbdb8ab });
    const seamGeo = new THREE.PlaneGeometry(19.2, 0.07);
    for (let i = 0; i < 64; i++) {
      const seam = new THREE.Mesh(seamGeo, lineMat);
      seam.rotation.x = -Math.PI / 2;
      this.scene.add(seam);
      this.seamMeshes.push(seam);
    }
    this.groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1200, 1200),
      new THREE.MeshLambertMaterial({ color: 0xdfdbd1 }),
    );
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = -2;
    this.scene.add(this.groundMesh);

    const texA = createInkTexture(101);
    const texB = createInkTexture(202);
    const inkMatA = new THREE.MeshBasicMaterial({ map: texA, transparent: false });
    const inkMatB = new THREE.MeshBasicMaterial({ map: texB, transparent: false });
    const backA = new THREE.Mesh(new THREE.PlaneGeometry(260, 80), inkMatA);
    backA.position.set(0, 24, 185);
    backA.rotation.y = Math.PI;
    this.backdropGroup.add(backA);
    const backB = new THREE.Mesh(new THREE.PlaneGeometry(180, 62), inkMatB);
    backB.position.set(-75, 18, 155);
    backB.rotation.y = Math.PI - 0.25;
    this.backdropGroup.add(backB);
    const backC = new THREE.Mesh(new THREE.PlaneGeometry(180, 62), inkMatB);
    backC.position.set(75, 18, 155);
    backC.rotation.y = Math.PI + 0.25;
    this.backdropGroup.add(backC);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(300, 62), side < 0 ? inkMatB : inkMatA);
      wall.position.set(side * 34, 22, 85);
      wall.rotation.y = side < 0 ? Math.PI / 2 - 0.18 : -Math.PI / 2 + 0.18;
      this.backdropGroup.add(wall);
      const outer = new THREE.Mesh(new THREE.PlaneGeometry(320, 85), side < 0 ? inkMatA : inkMatB);
      outer.position.set(side * 48, 32, 85);
      outer.rotation.y = side < 0 ? Math.PI / 2 - 0.25 : -Math.PI / 2 + 0.25;
      this.backdropGroup.add(outer);
    }
    this.scene.add(this.backdropGroup);

    this.blueMesh = new THREE.InstancedMesh(
      createSoldierGeometry('archer'),
      new THREE.MeshLambertMaterial({ color: 0xffffff }),
      BALANCE.limits.blueSlotCap,
    );
    for (const rk of [RED_KIND.melee, RED_KIND.shield, RED_KIND.rusher, RED_KIND.thrower]) {
      const mesh = new THREE.InstancedMesh(
        createRedSoldierGeometry(rk as RedKindCode),
        new THREE.MeshLambertMaterial({ color: 0xffffff }),
        BALANCE.limits.redSlotCap,
      );
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      this.redMeshes.push(mesh);
    }
    this.blueMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blueMesh.frustumCulled = false;
    this.blueMesh.count = 0;
    this.scene.add(this.blueMesh);

    this.enemyShotMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.9),
      new THREE.MeshBasicMaterial({ color: 0xff2e1a }),
      BALANCE.limits.maxEnemyShots,
    );
    this.enemyShotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.enemyShotMesh.frustumCulled = false;
    this.enemyShotMesh.count = 0;
    this.scene.add(this.enemyShotMesh);

    this.arrowMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.07, 0.07, 1.15),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      BALANCE.arrow.maxActive,
    );
    this.arrowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arrowMesh.frustumCulled = false;
    this.arrowMesh.count = 0;
    this.scene.add(this.arrowMesh);

    this.particleMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.2, 0.2, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      MAX_PARTICLES,
    );
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    const initColor = new THREE.Color(1, 1, 1);
    for (let i = 0; i < MAX_PARTICLES; i++) this.particleMesh.setColorAt(i, initColor);
    this.scene.add(this.particleMesh);

    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.78, 1, 32),
        new THREE.MeshBasicMaterial({
          color: 0x38b6ff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, age: 0, life: 0.4, fromScale: 0.5, toScale: 3, active: false });
    }

    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(1, 40),
        new THREE.MeshBasicMaterial({
          color: 0xff2d2d,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
        }),
      );
      fill.rotation.x = -Math.PI / 2;
      const border = new THREE.Mesh(
        new THREE.RingGeometry(0.94, 1, 40),
        new THREE.MeshBasicMaterial({
          color: 0xe01f1f,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      );
      border.rotation.x = -Math.PI / 2;
      g.add(fill, border);
      g.visible = false;
      this.scene.add(g);
      this.warningCircles.push(g);
    }

    for (let i = 0; i < CORPSE_POOL_SIZE; i++) {
      const group = createBossRig().group;
      group.visible = false;
      this.scene.add(group);
      this.corpses.push({ group, age: 0, active: false });
    }

    for (let i = 0; i < 4; i++) {
      const lane = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: 0xff3b30,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        }),
      );
      lane.rotation.x = -Math.PI / 2;
      lane.visible = false;
      this.scene.add(lane);
      this.chargeLanes.push(lane);
    }

    const mkHazardPool = (color: number, opacity: number, rect = false) => {
      const geo = rect
        ? new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
        : new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
      const mesh = new THREE.InstancedMesh(
        geo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
        BALANCE.limits.maxHazards,
      );
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    };
    this.burnHazardMesh = mkHazardPool(0xff5a1f, 0.48, true);
    this.burnWarnMesh = mkHazardPool(0xffb020, 0.3, true);
    this.freezeHazardMesh = mkHazardPool(0x6ad8ff, 0.48);
    this.meteorHazardMesh = mkHazardPool(0xe63232, 0.22);
    this.meteorInnerMesh = mkHazardPool(0xff2020, 0.55);

    for (let i = 0; i < 24; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xc4b5fd,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      this.scene.add(line);
      this.chainLines.push({ line, mat, age: 0, life: 0.22 });
    }

    for (let i = 0; i < 20; i++) {
      const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, opacity: 1 });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.scale.set(2.6, 1.3, 1);
      this.scene.add(sprite);
      this.floatSprites.push({ sprite, mat, age: 0, active: false });
    }

    this.shieldBubble = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1.2, 36, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.shieldBubble.visible = false;
    this.scene.add(this.shieldBubble);

    window.addEventListener('resize', this.resize);
    this.resize();
  }

  resize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    this.tmpVec.set(x, y, z).project(this.camera);
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * w,
      y: (-this.tmpVec.y * 0.5 + 0.5) * h,
      visible:
        this.tmpVec.z > -1 &&
        this.tmpVec.z < 1 &&
        Math.abs(this.tmpVec.x) < 1.3 &&
        Math.abs(this.tmpVec.y) < 1.3,
    };
  }

  private rand(): number {
    this.lcg = (Math.imul(this.lcg, 1664525) + 1013904223) >>> 0;
    return this.lcg / 4294967296;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    hex: number,
    speed: number,
    life: number,
    upBias = 1.2,
  ): void {
    const col = new THREE.Color(hex);
    for (let k = 0; k < count; k++) {
      const idx =
        this.pCount < MAX_PARTICLES ? this.pCount++ : Math.floor(this.rand() * MAX_PARTICLES);
      const angle = this.rand() * Math.PI * 2;
      const s = speed * (0.35 + this.rand() * 0.85);
      this.px[idx] = x + (this.rand() - 0.5) * 0.4;
      this.py[idx] = y + this.rand() * 0.5;
      this.pz[idx] = z + (this.rand() - 0.5) * 0.4;
      this.pvx[idx] = Math.cos(angle) * s;
      this.pvz[idx] = Math.sin(angle) * s;
      this.pvy[idx] = s * upBias * (0.5 + this.rand() * 0.8);
      this.plife[idx] = life * (0.7 + this.rand() * 0.5);
      this.pmaxLife[idx] = this.plife[idx];
      this.pcr[idx] = col.r;
      this.pcg[idx] = col.g;
      this.pcb[idx] = col.b;
      this.pColorDirty = true;
    }
  }

  private spawnRing(
    x: number,
    z: number,
    colorHex: number,
    toScale: number,
    life: number,
    fromScale = 0.4,
  ): void {
    const r = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % RING_POOL_SIZE;
    r.mesh.material.color.setHex(colorHex);
    r.mesh.position.set(x, 0.06, z);
    r.mesh.visible = true;
    r.age = 0;
    r.life = life;
    r.fromScale = fromScale;
    r.toScale = toScale;
    r.active = true;
  }

  private getFloatTex(text: string): THREE.CanvasTexture {
    const key = text;
    const cached = this.floatTexCache.get(key);
    if (cached) return cached;
    if (this.floatTexCache.size > 180) {
      for (const t of this.floatTexCache.values()) t.dispose();
      this.floatTexCache.clear();
    }
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#5b2100';
      ctx.strokeText(text, 96, 50);
      ctx.fillStyle = '#ffe14d';
      ctx.fillText(text, 96, 50);
    }
    const tex = new THREE.CanvasTexture(canvas);
    this.floatTexCache.set(key, tex);
    return tex;
  }

  private spawnCritText(x: number, z: number, value: number): void {
    const text =
      value >= 100000
        ? `${(value / 1000).toFixed(0)}k`
        : value >= 10000
          ? `${(value / 1000).toFixed(1)}k`
          : String(Math.max(1, Math.round(value)));
    const item = this.floatSprites[this.floatCursor];
    this.floatCursor = (this.floatCursor + 1) % this.floatSprites.length;
    item.mat.map = this.getFloatTex(text);
    item.mat.needsUpdate = true;
    item.mat.opacity = 1;
    item.sprite.position.set(x + (this.rand() - 0.5) * 0.6, 1.6, z);
    item.sprite.visible = true;
    item.age = 0;
    item.active = true;
  }

  private spawnLightning(x1: number, z1: number, x2: number, z2: number): void {
    const item = this.chainLines[this.chainCursor];
    this.chainCursor = (this.chainCursor + 1) % this.chainLines.length;
    const mx = (x1 + x2) / 2 + (this.rand() - 0.5) * 1.4;
    const mz = (z1 + z2) / 2 + (this.rand() - 0.5) * 1.4;
    const pos = item.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, x1, 0.8, z1);
    pos.setXYZ(1, mx, 1.15, mz);
    pos.setXYZ(2, x2, 0.8, z2);
    pos.needsUpdate = true;
    item.mat.opacity = 0.95;
    item.age = 0;
    item.line.visible = true;
  }

  private consumeEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'gate') {
        this.spawnRing(ev.x, ev.z, ev.added >= 20 ? 0xffd23f : 0x2bb7ff, 2.6, 0.35);
        this.spawnBurst(ev.x, 0.4, ev.z, 6, 0x7fd8ff, 3.5, 0.35);
      } else if (ev.type === 'mobDie') {
        if (ev.faction === 'red') {
          this.spawnBurst(ev.x, 0.45, ev.z, 5, 0xffffff, 4.2, 0.4);
          this.spawnBurst(ev.x, 0.45, ev.z, 2, 0xff6a5e, 3.5, 0.35);
        } else {
          this.spawnBurst(ev.x, 0.45, ev.z, 4, 0x9fd2ff, 3.8, 0.35);
        }
      } else if (ev.type === 'pillarHit') {
        const p = this.pillarMeshes.get(ev.pillarId);
        if (p) p.flash = 0.07;
      } else if (ev.type === 'pillarBreak') {
        this.spawnBurst(ev.x, 1.2, ev.z, 34, 0xb8b2a4, 7.5, 0.9, 1.1);
        this.spawnBurst(ev.x, 0.8, ev.z, 20, 0xe8e4da, 5.5, 0.7, 1.4);
        this.spawnRing(ev.x, ev.z, 0xb9b3a6, 5, 0.45);
      } else if (ev.type === 'slam') {
        this.shake = Math.max(this.shake, 0.38);
        this.spawnBurst(ev.x, 0.3, ev.z, 55, 0xc4bfb4, 10, 0.8, 1.3);
        this.spawnBurst(ev.x, 0.5, ev.z, 25, 0xf2efe8, 7, 0.55, 1.5);
        this.spawnRing(ev.x, ev.z, 0x8f8a80, ev.radius * 1.15, 0.42, 0.8);
      } else if (ev.type === 'arrowHit') {
        this.spawnBurst(
          ev.x,
          0.5,
          ev.z,
          ev.crit ? 7 : 3,
          ev.crit ? 0xffe14d : projectileColor(ev.kind, 1),
          ev.crit ? 5 : 3.0,
          0.22,
        );
        if (ev.crit) this.spawnCritText(ev.x, ev.z, ev.value ?? 0);
      } else if (ev.type === 'chainLightning') {
        this.spawnLightning(ev.x1, ev.z1, ev.x2, ev.z2);
        this.spawnBurst(ev.x2, 0.7, ev.z2, 4, 0xc4b5fd, 3.5, 0.2);
      } else if (ev.type === 'blastBurst') {
        this.spawnRing(ev.x, ev.z, 0xff8c1a, ev.radius, 0.3);
        this.spawnBurst(ev.x, 0.5, ev.z, 10, 0xff9f43, 5.5, 0.35);
      } else if (ev.type === 'shieldPulse') {
        this.spawnRing(ev.x, ev.z, 0x38bdf8, ev.radius, 0.42);
        this.spawnRing(ev.x, ev.z, 0x7dd3fc, ev.radius * 0.85, 0.36);
        this.spawnBurst(ev.x, 0.6, ev.z, 20, 0x7dd3fc, 8, 0.45);
        this.shake = Math.max(this.shake, 0.16);
      } else if (ev.type === 'meteorBurst') {
        this.spawnBurst(ev.x, 0.5, ev.z, 26, 0xff6a2a, 8, 0.6);
        this.spawnRing(ev.x, ev.z, 0xff6a2a, ev.radius * 1.2, 0.35);
        this.shake = Math.max(this.shake, 0.18);
      } else if (ev.type === 'bossDie') {
        const slot = this.corpses[this.corpseCursor];
        this.corpseCursor = (this.corpseCursor + 1) % CORPSE_POOL_SIZE;
        slot.group.position.set(ev.x, 0.4, ev.z);
        slot.group.rotation.set(-Math.PI / 2, 0, this.rand() * 1.2 - 0.6);
        slot.group.visible = true;
        slot.age = 0;
        slot.active = true;
        this.spawnBurst(ev.x, 1.2, ev.z, 40, 0xffd27a, 9, 0.8);
        this.spawnRing(ev.x, ev.z, 0xffd27a, 6, 0.5);
      }
    }
  }

  private makeGateTexture(label: string, color: string): THREE.CanvasTexture {
    const key = `${color}:${label}`;
    const cached = this.gateTexCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 160);
      const fontSize = Math.min(92, Math.floor(205 / Math.max(1, label.length * 0.62)));
      ctx.font = `900 ${fontSize}px system-ui, -apple-system, "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 12;
      ctx.strokeStyle = color === 'yellow' ? '#4a3200' : '#07336e';
      ctx.strokeText(label, 128, 86);
      ctx.fillStyle = color === 'yellow' ? '#1f1b12' : '#ffffff';
      if (color === 'yellow') {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 6;
        ctx.strokeText(label, 128, 86);
        ctx.fillStyle = '#231a05';
      }
      ctx.fillText(label, 128, 86);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.gateTexCache.set(key, tex);
    return tex;
  }

  private syncGates(world: World): void {
    const seen = new Set<number>();
    for (const g of world.gates) {
      if (!g.alive) continue;
      seen.add(g.id);
      let entry = this.gateGroups.get(g.id);
      if (!entry || entry.ref !== g) {
        if (entry) {
          this.scene.remove(entry.group);
          disposeTree(entry.group, false, false);
        }
        const group = new THREE.Group();
        const hex =
          g.kind === 'weapon'
            ? g.projectileKind === 'fire'
              ? 0xf05a28
              : g.projectileKind === 'ice'
                ? 0x27b8f0
                : g.projectileKind === 'pierce'
                  ? 0x8b46d9
                  : 0x12b5a5
            : g.op === 'mul'
              ? FACTION_COLORS.gateYellow
              : g.color === 'red'
                ? FACTION_COLORS.gateRed
                : FACTION_COLORS.gateBlue;
        const body = new THREE.Mesh(this.gateBoxGeo, new THREE.MeshLambertMaterial({ color: hex }));
        if (g.kind === 'weapon') {
          body.scale.x = world.config.gate.weaponHalfWidth / world.config.gate.halfWidth;
        }
        group.add(body);
        const label = gateLabel(g);
        const tex = this.makeGateTexture(label, g.color);
        const planeGeo = this.gatePlaneGeo;
        const front = new THREE.Mesh(
          planeGeo,
          new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
        );
        front.position.z = -0.15;
        front.rotation.y = Math.PI;
        const back = new THREE.Mesh(
          planeGeo,
          new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
        );
        back.position.z = 0.15;
        group.add(front, back);
        group.position.set(g.x, 0.79, g.z);
        this.scene.add(group);
        entry = { group, ref: g };
        this.gateGroups.set(g.id, entry);
      }
      entry.group.position.set(g.x, 0.79, g.z);
    }
    for (const [id, entry] of this.gateGroups) {
      if (!seen.has(id)) {
        this.scene.remove(entry.group);
        disposeTree(entry.group, false, false);
        this.gateGroups.delete(id);
      }
    }
  }

  private syncPillars(world: World, dt: number): void {
    const seen = new Set<number>();
    for (const p of world.pillars) {
      if (!p.alive) continue;
      seen.add(p.id);
      let entry = this.pillarMeshes.get(p.id);
      if (!entry) {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(p.width, 3.1, p.depth),
          new THREE.MeshLambertMaterial({ color: 0xcac4b8 }),
        );
        this.scene.add(mesh);
        entry = { mesh, flash: 0 };
        this.pillarMeshes.set(p.id, entry);
      }
      entry.mesh.visible = true;
      entry.mesh.position.set(p.x, 1.55, p.z);
      entry.flash = Math.max(0, entry.flash - dt);
      entry.mesh.material.emissive.setHex(entry.flash > 0 ? 0x777777 : 0x000000);
    }
    for (const [id, entry] of this.pillarMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh.material.dispose();
        this.pillarMeshes.delete(id);
      }
    }
  }

  private syncBosses(world: World, dt: number): void {
    const seen = new Set<number>();
    let circleIdx = 0;
    for (const b of world.bosses) {
      seen.add(b.id);
      let entry = this.bossRigs.get(b.id);
      if (!entry || entry.rig.kind !== b.kind) {
        if (entry) {
          this.scene.remove(entry.rig.group);
          disposeTree(entry.rig.group, true, false);
        }
        const rig = createBossRig(b.kind);
        this.scene.add(rig.group);
        entry = { rig, lastHp: b.hp, flash: 0 };
        this.bossRigs.set(b.id, entry);
      }
      const rig = entry.rig;
      rig.group.visible = true;
      rig.group.position.set(b.x, 0, b.z);
      rig.group.rotation.y = Math.atan2(world.anchorX - b.x, world.anchorZ - b.z);

      if (b.hp < entry.lastHp - 0.01) entry.flash = 0.06;
      entry.lastHp = b.hp;
      entry.flash = Math.max(0, entry.flash - dt);
      const isExposed = b.state === 'recover' && b.hasActed;
      for (const m of rig.bodyMaterials) {
        m.emissive.setHex(entry.flash > 0 ? 0x555555 : isExposed ? 0x8a6414 : 0x000000);
      }

      let targetRot = -0.4;
      if (b.state === 'windup') {
        targetRot = -2.05;
        if (b.kind === 'hammer' && circleIdx < this.warningCircles.length) {
          const cg = this.warningCircles[circleIdx++];
          cg.visible = true;
          cg.position.set(b.lockX, 0.05, b.lockZ);
          cg.scale.set(bcfgRadius(world), bcfgRadius(world), 1);
          const pulse = 0.85 + 0.15 * Math.sin(this.elapsed * 35);
          cg.scale.multiplyScalar(pulse);
        }
      } else if (b.state === 'recover') {
        targetRot = b.timer > world.config.boss.recover * 0.45 ? 0.35 : -0.4;
      }
      const k = 1 - Math.exp(-18 * dt);
      rig.hammerPivot.rotation.x += (targetRot - rig.hammerPivot.rotation.x) * k;
    }

    for (const [id, entry] of this.bossRigs) {
      if (!seen.has(id)) {
        this.scene.remove(entry.rig.group);
        disposeTree(entry.rig.group, true, false);
        this.bossRigs.delete(id);
      }
    }
    for (let i = circleIdx; i < this.warningCircles.length; i++)
      this.warningCircles[i].visible = false;
  }

  private syncHazardsAndLanes(world: World): void {
    let burnCount = 0;
    let burnWarnCount = 0;
    let freezeCount = 0;
    let meteorCount = 0;
    let meteorInnerCount = 0;
    const warnMat = this.burnWarnMesh.material as THREE.MeshBasicMaterial;
    warnMat.opacity = 0.24 + 0.14 * Math.sin(this.elapsed * 26);
    const fallTime = world.config.bossKinds.meteor.fallTime;

    for (const h of world.hazards) {
      if (h.kind === 'burn') {
        const hw = h.halfW ?? h.radius;
        const hd = h.halfD ?? h.radius;
        this.dummy.position.set(h.x, 0.032, h.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(hw * 2, 1, hd * 2);
        this.dummy.updateMatrix();
        if ((h.warmup ?? 0) > 0) {
          if (burnWarnCount < this.burnWarnMesh.instanceMatrix.count)
            this.burnWarnMesh.setMatrixAt(burnWarnCount++, this.dummy.matrix);
        } else if (burnCount < this.burnHazardMesh.instanceMatrix.count) {
          this.burnHazardMesh.setMatrixAt(burnCount++, this.dummy.matrix);
        }
      } else if (h.kind === 'freeze') {
        this.dummy.position.set(h.x, 0.03, h.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(h.radius, 1, h.radius);
        this.dummy.updateMatrix();
        if (freezeCount < this.freezeHazardMesh.instanceMatrix.count)
          this.freezeHazardMesh.setMatrixAt(freezeCount++, this.dummy.matrix);
      } else {
        this.dummy.position.set(h.x, 0.03, h.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(h.radius, 1, h.radius);
        this.dummy.updateMatrix();
        if (meteorCount < this.meteorHazardMesh.instanceMatrix.count)
          this.meteorHazardMesh.setMatrixAt(meteorCount++, this.dummy.matrix);

        const progress = Math.min(1, Math.max(0.06, 1 - h.remaining / Math.max(0.05, fallTime)));
        this.dummy.position.set(h.x, 0.042, h.z);
        this.dummy.scale.set(h.radius * progress, 1, h.radius * progress);
        this.dummy.updateMatrix();
        if (meteorInnerCount < this.meteorInnerMesh.instanceMatrix.count)
          this.meteorInnerMesh.setMatrixAt(meteorInnerCount++, this.dummy.matrix);
      }
    }
    this.burnHazardMesh.count = burnCount;
    this.burnWarnMesh.count = burnWarnCount;
    this.freezeHazardMesh.count = freezeCount;
    this.meteorHazardMesh.count = meteorCount;
    this.meteorInnerMesh.count = meteorInnerCount;
    this.burnHazardMesh.instanceMatrix.needsUpdate = true;
    this.burnWarnMesh.instanceMatrix.needsUpdate = true;
    this.freezeHazardMesh.instanceMatrix.needsUpdate = true;
    this.meteorHazardMesh.instanceMatrix.needsUpdate = true;
    this.meteorInnerMesh.instanceMatrix.needsUpdate = true;

    const cc = world.config.bossKinds.charger;
    const zSpan = cc.span + cc.backPad + cc.frontPad + 1;
    let laneCount = 0;
    for (const b of world.bosses) {
      if (b.kind !== 'charger' || (b.state !== 'windup' && b.state !== 'active')) continue;
      if (laneCount >= this.chargeLanes.length) break;
      const lane = this.chargeLanes[laneCount++];
      lane.visible = true;
      lane.position.set(b.lockX, 0.04, b.lockZ - cc.backPad + zSpan / 2);
      lane.scale.set(cc.width, zSpan, 1);
      const mat = lane.material as THREE.MeshBasicMaterial;
      mat.color.setHex(b.state === 'windup' ? 0xff3b30 : 0xff7a1a);
      mat.opacity = b.state === 'windup' ? 0.24 : 0.36;
    }
    for (let i = laneCount; i < this.chargeLanes.length; i++) this.chargeLanes[i].visible = false;
  }

  render(world: World, dt: number, events: readonly SimEvent[]): void {
    this.elapsed += dt;
    this.consumeEvents(events);

    this.blueMesh.count = world.blueCount;
    const tmpCol = new THREE.Color();
    for (let i = 0; i < world.blueCount; i++) {
      const tier = world.btier[i] || 1;
      this.dummy.position.set(
        world.bx[i],
        Math.abs(Math.sin(this.elapsed * 11 + i * 1.3)) * 0.05,
        world.bz[i],
      );
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(tierVisualScale(tier));
      this.dummy.updateMatrix();
      this.blueMesh.setMatrixAt(i, this.dummy.matrix);
      this.blueMesh.setColorAt(i, tmpCol.setHex(blueTierColor(tier)));
    }
    this.blueMesh.instanceMatrix.needsUpdate = true;
    if (this.blueMesh.instanceColor) this.blueMesh.instanceColor.needsUpdate = true;

    for (const m of this.redMeshes) m.count = 0;
    for (let i = 0; i < world.redCount; i++) {
      const tier = world.rtier[i] || 1;
      const rk = Math.min(this.redMeshes.length - 1, Math.max(0, world.rkind[i] || 0));
      const targetMesh = this.redMeshes[rk];
      const slot = targetMesh.count++;
      if (slot >= targetMesh.instanceMatrix.count) {
        targetMesh.count--;
        continue;
      }
      this.dummy.position.set(
        world.rx[i],
        Math.abs(Math.sin(this.elapsed * 10 + i * 2.1)) * 0.05,
        world.rz[i],
      );
      this.dummy.rotation.set(0, Math.PI, 0);
      this.dummy.scale.setScalar(tierVisualScale(tier));
      this.dummy.updateMatrix();
      targetMesh.setMatrixAt(slot, this.dummy.matrix);
      targetMesh.setColorAt(
        slot,
        tmpCol.setHex(world.rslow[i] > 0 ? 0x7fe8ff : redTierColor(tier)),
      );
    }
    for (const m of this.redMeshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    this.enemyShotMesh.count = Math.min(
      world.enemyShotCount,
      this.enemyShotMesh.instanceMatrix.count,
    );
    for (let i = 0; i < this.enemyShotMesh.count; i++) {
      this.dummy.position.set(world.ex[i], 0.55, world.ez[i]);
      this.dummy.rotation.set(0, Math.atan2(world.evx[i], world.evz[i]), 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.enemyShotMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.enemyShotMesh.instanceMatrix.needsUpdate = true;

    this.arrowMesh.count = world.arrowCount;
    for (let i = 0; i < world.arrowCount; i++) {
      const kind = PROJECTILE_FROM_CODE[world.akind[i]] ?? 'arrow';
      const tier = world.atier[i] || 1;
      this.dummy.position.set(world.ax[i], 0.5, world.az[i]);
      this.dummy.rotation.set(0, Math.atan2(world.vx[i], world.vz[i]), 0);
      const wScale =
        (1 + 0.08 * (tier - 1)) * (kind === 'pierce' ? 1.5 : kind === 'fire' ? 1.2 : 1);
      const lScale = 1 + 0.12 * (tier - 1) + (kind === 'pierce' ? 0.5 : 0);
      this.dummy.scale.set(wScale, wScale, lScale);
      this.dummy.updateMatrix();
      this.arrowMesh.setMatrixAt(i, this.dummy.matrix);
      this.arrowMesh.setColorAt(i, tmpCol.setHex(projectileColor(kind, tier)));
    }
    this.arrowMesh.instanceMatrix.needsUpdate = true;
    if (this.arrowMesh.instanceColor) this.arrowMesh.instanceColor.needsUpdate = true;

    this.syncGates(world);
    this.syncPillars(world, dt);
    this.syncBosses(world, dt);
    this.syncHazardsAndLanes(world);

    for (let i = 0; i < this.pCount; i++) {
      this.plife[i] -= dt;
      if (this.plife[i] <= 0) continue;
      this.pvy[i] -= 22 * dt;
      this.px[i] += this.pvx[i] * dt;
      this.py[i] = Math.max(0.06, this.py[i] + this.pvy[i] * dt);
      this.pz[i] += this.pvz[i] * dt;
    }
    let writeP = 0;
    for (let readP = 0; readP < this.pCount; readP++) {
      if (this.plife[readP] <= 0) continue;
      if (writeP !== readP) {
        this.px[writeP] = this.px[readP];
        this.py[writeP] = this.py[readP];
        this.pz[writeP] = this.pz[readP];
        this.pvx[writeP] = this.pvx[readP];
        this.pvy[writeP] = this.pvy[readP];
        this.pvz[writeP] = this.pvz[readP];
        this.plife[writeP] = this.plife[readP];
        this.pmaxLife[writeP] = this.pmaxLife[readP];
        this.pcr[writeP] = this.pcr[readP];
        this.pcg[writeP] = this.pcg[readP];
        this.pcb[writeP] = this.pcb[readP];
      }
      writeP++;
    }
    this.pCount = writeP;
    const col = new THREE.Color();
    for (let i = 0; i < this.pCount; i++) {
      const s = Math.max(0.05, this.plife[i] / this.pmaxLife[i]);
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(this.elapsed * 4 + i, this.elapsed * 3, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      col.setRGB(this.pcr[i], this.pcg[i], this.pcb[i]);
      this.particleMesh.setColorAt(i, col);
    }
    this.particleMesh.count = this.pCount;
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.pColorDirty && this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
      this.pColorDirty = false;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.life;
      const s = r.fromScale + (r.toScale - r.fromScale) * (1 - (1 - t) * (1 - t));
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = (1 - t) * 0.85;
    }

    for (const cl of this.chainLines) {
      if (!cl.line.visible) continue;
      cl.age += dt;
      if (cl.age >= cl.life) {
        cl.line.visible = false;
        continue;
      }
      cl.mat.opacity = (1 - cl.age / cl.life) * 0.95;
    }

    for (const ft of this.floatSprites) {
      if (!ft.active) continue;
      ft.age += dt;
      if (ft.age >= 0.75) {
        ft.active = false;
        ft.sprite.visible = false;
        continue;
      }
      const p = ft.age / 0.75;
      ft.sprite.position.y = 1.6 + p * 2.2;
      ft.mat.opacity = 1 - p * p;
    }

    const maxShield = world.mods.shieldMaxFlat + blueEqForShield(world) * world.mods.shieldPoolPerE;
    if (world.mods.shieldEnabled && world.blueShield > 0.5 && world.blueCount > 0) {
      const n = Math.max(1, world.blueCount);
      const radius = Math.min(8.2, Math.max(2.3, 1.8 + Math.sqrt(n) * 0.52));
      this.shieldBubble.visible = true;
      this.shieldBubble.position.set(world.anchorX, 0.6, world.anchorZ + 0.6);
      this.shieldBubble.scale.set(radius, 1, radius * 0.82);
      const ratio = maxShield > 0 ? Math.min(1, world.blueShield / maxShield) : 0;
      const mat = this.shieldBubble.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.1 + ratio * 0.14 + Math.sin(this.elapsed * 6) * 0.03;
    } else {
      this.shieldBubble.visible = false;
    }

    for (const c of this.corpses) {
      if (!c.active) continue;
      c.age += dt;
      if (c.age > 2.5) c.group.position.y = 0.4 - (c.age - 2.5) * 0.6;
      if (c.age >= 4) {
        c.active = false;
        c.group.visible = false;
      }
    }

    this.shake = Math.max(0, this.shake - dt * 1.4);
    const w = this.renderer.domElement.clientWidth || 1;
    const h = this.renderer.domElement.clientHeight || 1;
    const aspect = w / h;
    const distScale = Math.min(1.7, Math.max(1, 1.12 / aspect));
    const targetCamX = world.anchorX * 0.35;
    const targetCamY = 19.5 * distScale;
    const targetCamZ = world.anchorZ - 20 * distScale;
    if (!this.camInit) {
      this.camera.position.set(targetCamX, targetCamY, targetCamZ);
      this.camInit = true;
    } else {
      const k = 1 - Math.exp(-7 * dt);
      this.camera.position.x += (targetCamX - this.camera.position.x) * k;
      this.camera.position.y += (targetCamY - this.camera.position.y) * k;
      this.camera.position.z += (targetCamZ - this.camera.position.z) * k;
    }
    const sx = (this.rand() - 0.5) * this.shake * 1.6;
    const sy = (this.rand() - 0.5) * this.shake * 1.2;
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(world.anchorX * 0.35 + sx, 0, world.anchorZ + 8);
    this.bridgeMesh.position.set(0, -1, world.anchorZ + 80);
    for (const curb of this.curbMeshes) curb.position.z = world.anchorZ + 80;
    const seamBase = Math.floor((world.anchorZ - 35) / 5) * 5;
    for (let i = 0; i < this.seamMeshes.length; i++) {
      this.seamMeshes[i].position.set(0, 0.012, seamBase + i * 5);
    }
    this.groundMesh.position.set(0, -2, world.anchorZ + 60);
    this.backdropGroup.position.z = world.anchorZ;

    this.renderer.render(this.scene, this.camera);
  }

  resetVisuals(): void {
    for (const [, e] of this.gateGroups) {
      this.scene.remove(e.group);
      disposeTree(e.group, false, false);
    }
    this.gateGroups.clear();
    for (const [, e] of this.pillarMeshes) {
      this.scene.remove(e.mesh);
      e.mesh.geometry.dispose();
      e.mesh.material.dispose();
    }
    this.pillarMeshes.clear();
    for (const [, e] of this.bossRigs) {
      this.scene.remove(e.rig.group);
      disposeTree(e.rig.group, true, false);
    }
    this.bossRigs.clear();
    for (const cg of this.warningCircles) cg.visible = false;
    for (const lane of this.chargeLanes) lane.visible = false;
    this.burnHazardMesh.count = 0;
    this.burnWarnMesh.count = 0;
    this.freezeHazardMesh.count = 0;
    this.meteorHazardMesh.count = 0;
    this.meteorInnerMesh.count = 0;
    for (const cl of this.chainLines) cl.line.visible = false;
    for (const ft of this.floatSprites) {
      ft.active = false;
      ft.sprite.visible = false;
    }
    this.shieldBubble.visible = false;
    for (const m of this.redMeshes) m.count = 0;
    this.enemyShotMesh.count = 0;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const c of this.corpses) {
      c.active = false;
      c.group.visible = false;
    }
    this.pCount = 0;
    this.particleMesh.count = 0;
    this.shake = 0;
    this.camInit = false;
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.resetVisuals();
    for (const tex of this.gateTexCache.values()) tex.dispose();
    this.gateTexCache.clear();
    for (const tex of this.floatTexCache.values()) tex.dispose();
    this.floatTexCache.clear();
    this.gateBoxGeo.dispose();
    this.gatePlaneGeo.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function disposeTree(
  root: THREE.Object3D,
  disposeGeometry: boolean,
  disposeTextures: boolean,
): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (disposeGeometry) mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (disposeTextures && (m as THREE.MeshBasicMaterial).map) {
        (m as THREE.MeshBasicMaterial).map?.dispose();
      }
      m.dispose();
    }
  });
}

function bcfgRadius(world: World): number {
  return world.config.boss.slamRadius;
}

function blueEqForShield(world: World): number {
  const K = world.config.tier.mergeK;
  let eq = 0;
  for (let i = 0; i < world.blueCount; i++) eq += K ** (Math.max(1, world.btier[i] || 1) - 1);
  return eq;
}
