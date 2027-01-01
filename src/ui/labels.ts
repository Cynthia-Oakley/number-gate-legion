import { tierVisualScale } from '../render/geometryFactory';
import type { World } from '../sim/world';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

const RED_HP_POOL_SIZE = 36;

export class WorldLabels {
  private readonly root: HTMLElement;
  private readonly pillarEls = new Map<number, HTMLDivElement>();
  private readonly redHpPool: HTMLDivElement[] = [];
  private readonly bossEls = new Map<
    number,
    { wrap: HTMLDivElement; fill: HTMLDivElement; num: HTMLDivElement }
  >();

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.style.position = 'absolute';
    this.root.style.inset = '0';
    this.root.style.pointerEvents = 'none';
    this.root.style.overflow = 'hidden';
    container.appendChild(this.root);

    for (let i = 0; i < RED_HP_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;transform:translate(-50%,-100%);font:900 13px system-ui,sans-serif;color:#ffe8e8;-webkit-text-stroke:3px #5c0b0b;paint-order:stroke fill;display:none;pointer-events:none;';
      el.style.display = 'none';
      this.root.appendChild(el);
      this.redHpPool.push(el);
    }
  }

  update(world: World, project: (x: number, y: number, z: number) => ScreenPoint): void {
    const seenPillars = new Set<number>();
    for (const p of world.pillars) {
      if (!p.alive) continue;
      seenPillars.add(p.id);
      let el = this.pillarEls.get(p.id);
      if (!el) {
        el = document.createElement('div');
        el.style.cssText =
          'position:absolute;transform:translate(-50%,-50%);font:900 34px system-ui,-apple-system,"PingFang SC",sans-serif;color:#fff;-webkit-text-stroke:5px #20242b;paint-order:stroke fill;letter-spacing:1px;text-shadow:0 2px 4px rgba(0,0,0,0.35);';
        this.root.appendChild(el);
        this.pillarEls.set(p.id, el);
      }
      el.textContent = String(Math.max(0, Math.ceil(p.hp)));
      const s = project(p.x, 2.0, p.z);
      el.style.left = `${s.x}px`;
      el.style.top = `${s.y}px`;
      el.style.display = s.visible ? 'block' : 'none';
    }
    for (const [id, el] of this.pillarEls) {
      if (!seenPillars.has(id)) {
        el.remove();
        this.pillarEls.delete(id);
      }
    }

    const seenBosses = new Set<number>();
    for (const b of world.bosses) {
      seenBosses.add(b.id);
      let entry = this.bossEls.get(b.id);
      if (!entry) {
        const wrap = document.createElement('div');
        wrap.style.cssText =
          'position:absolute;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;gap:1px;';
        const num = document.createElement('div');
        num.style.cssText =
          'font:900 22px system-ui,-apple-system,sans-serif;color:#fff;-webkit-text-stroke:4px #111;paint-order:stroke fill;';
        const bar = document.createElement('div');
        bar.style.cssText =
          'width:104px;height:14px;background:#1b1d22;border:2px solid #111;border-radius:8px;overflow:hidden;';
        const fill = document.createElement('div');
        fill.style.cssText =
          'height:100%;background:linear-gradient(180deg,#ff3b30,#d70f0f);width:100%;transition:width 0.08s linear;';
        bar.appendChild(fill);
        wrap.append(num, bar);
        this.root.appendChild(wrap);
        entry = { wrap, fill, num };
        this.bossEls.set(b.id, entry);
      }
      entry.num.textContent = String(Math.max(0, Math.ceil(b.hp)));
      entry.fill.style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
      const s = project(b.x, 6.6, b.z);
      entry.wrap.style.left = `${s.x}px`;
      entry.wrap.style.top = `${s.y}px`;
      entry.wrap.style.display = s.visible ? 'flex' : 'none';
    }
    for (const [id, entry] of this.bossEls) {
      if (!seenBosses.has(id)) {
        entry.wrap.remove();
        this.bossEls.delete(id);
      }
    }

    this.updateRedHpLabels(world, project);
  }

  private updateRedHpLabels(
    world: World,
    project: (x: number, y: number, z: number) => ScreenPoint,
  ): void {
    const candidates: Array<{ idx: number; d: number }> = [];
    for (let i = 0; i < world.redCount; i++) {
      if ((world.rtier[i] || 1) >= 2 && world.rhp[i] > 0) {
        candidates.push({
          idx: i,
          d: Math.hypot(world.rx[i] - world.anchorX, world.rz[i] - world.anchorZ),
        });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    for (let k = 0; k < this.redHpPool.length; k++) {
      const el = this.redHpPool[k];
      const pick = candidates[k];
      if (!pick) {
        el.style.display = 'none';
        continue;
      }
      const i = pick.idx;
      el.textContent = String(Math.max(0, Math.ceil(world.rhp[i])));
      const s = project(world.rx[i], 1.25 * tierVisualScale(world.rtier[i] || 1), world.rz[i]);
      el.style.left = `${s.x}px`;
      el.style.top = `${s.y}px`;
      el.style.display = s.visible ? 'block' : 'none';
    }
  }

  clear(): void {
    for (const el of this.pillarEls.values()) el.remove();
    this.pillarEls.clear();
    for (const e of this.bossEls.values()) e.wrap.remove();
    this.bossEls.clear();
    for (const el of this.redHpPool) el.style.display = 'none';
  }

  dispose(): void {
    this.clear();
    this.root.remove();
  }
}
