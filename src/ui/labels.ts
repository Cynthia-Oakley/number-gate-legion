import type { World } from '../sim/world';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class WorldLabels {
  private readonly root: HTMLElement;
  private readonly pillarEls = new Map<number, HTMLDivElement>();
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
  }

  clear(): void {
    for (const el of this.pillarEls.values()) el.remove();
    this.pillarEls.clear();
    for (const e of this.bossEls.values()) e.wrap.remove();
    this.bossEls.clear();
  }

  dispose(): void {
    this.clear();
    this.root.remove();
  }
}
