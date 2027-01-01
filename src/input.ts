import type { InputCommand } from './sim/types';

export function computeKeyDirection(
  keys: ReadonlySet<string>,
  dt: number,
  speed: number,
): InputCommand {
  let x = 0;
  // 相机朝 +Z 看时，屏幕左方为世界 +X，屏幕右方为世界 -X；纵向由自动推进负责
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x += 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x -= 1;
  if (x === 0) return { dx: 0, dz: 0 };
  return { dx: x * speed * dt, dz: 0 };
}

export function pointerDeltaToWorld(
  dxPx: number,
  viewportHeightPx: number,
  worldHeightSpan = 24,
): InputCommand {
  if (!Number.isFinite(dxPx) || !Number.isFinite(viewportHeightPx) || !(viewportHeightPx > 0)) {
    return { dx: 0, dz: 0 };
  }
  const scale = worldHeightSpan / viewportHeightPx;
  return { dx: -dxPx * scale, dz: 0 };
}

export function shouldStartDrag(eventTarget: EventTarget | null, canStart: boolean): boolean {
  if (!canStart) return false;
  if (eventTarget && typeof (eventTarget as Element).closest === 'function') {
    const el = eventTarget as Element;
    if (el.closest('button, .ng-card, .ng-overlay, [data-ui-interactive]')) return false;
  }
  return true;
}

export function shouldHandleRestartKey(
  e: { code: string; repeat: boolean; isComposing: boolean },
  mode: string,
): boolean {
  return e.code === 'KeyR' && !e.repeat && !e.isComposing && mode !== 'menu';
}

export const MAX_POINTER_BUFFER_WORLD = 12;

export class PointerBuffer {
  private dx = 0;

  push(dxPx: number, viewportHeightPx: number, worldHeightSpan = 24): void {
    const delta = pointerDeltaToWorld(dxPx, viewportHeightPx, worldHeightSpan).dx;
    this.dx += delta;
    if (this.dx > MAX_POINTER_BUFFER_WORLD) this.dx = MAX_POINTER_BUFFER_WORLD;
    if (this.dx < -MAX_POINTER_BUFFER_WORLD) this.dx = -MAX_POINTER_BUFFER_WORLD;
  }

  drain(dt: number, speed: number): InputCommand {
    const maxStep = speed * dt;
    const absDx = Math.abs(this.dx);
    if (absDx < 1e-9 || maxStep <= 0) {
      if (absDx < 1e-9) this.clear();
      return { dx: 0, dz: 0 };
    }
    const take = Math.min(absDx, maxStep);
    const outX = Math.sign(this.dx) * take;
    this.dx -= outX;
    if (Math.abs(this.dx) < 1e-6) this.clear();
    return { dx: outX, dz: 0 };
  }

  isEmpty(): boolean {
    return Math.abs(this.dx) < 1e-6;
  }

  clear(): void {
    this.dx = 0;
  }
}

export class InputController {
  private readonly target: HTMLElement;
  private readonly keys = new Set<string>();
  private activePointerId: number | null = null;
  private lastX = 0;
  private readonly buffer = new PointerBuffer();
  private readonly disposers: Array<() => void> = [];

  constructor(target: HTMLElement) {
    this.target = target;
    target.style.touchAction = 'none';

    const onPointerDown = (e: PointerEvent) => {
      if (!shouldStartDrag(e.target, this.activePointerId === null)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.activePointerId = e.pointerId;
      this.lastX = e.clientX;
      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        // 某些自动化环境不支持 capture，忽略即可
      }
    };
    const releaseCapture = (pointerId: number) => this.releasePointer(pointerId);
    const onPointerMove = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.buffer.push(e.clientX - this.lastX, target.clientHeight || window.innerHeight || 800);
      this.lastX = e.clientX;
    };
    const endPointer = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
      releaseCapture(e.pointerId);
      if (e.type === 'pointercancel') this.buffer.clear();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const clear = () => this.clear();
    const onVisibility = () => {
      if (document.hidden) this.clear();
    };

    target.addEventListener('pointerdown', onPointerDown);
    target.addEventListener('pointermove', onPointerMove);
    target.addEventListener('pointerup', endPointer);
    target.addEventListener('pointercancel', endPointer);
    target.addEventListener('lostpointercapture', endPointer);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', onVisibility);

    this.disposers.push(() => {
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', endPointer);
      target.removeEventListener('pointercancel', endPointer);
      target.removeEventListener('lostpointercapture', endPointer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }

  consume(dt: number, speed: number): InputCommand {
    const keyCmd = computeKeyDirection(this.keys, dt, speed);
    const ptrCmd = this.buffer.drain(dt, speed);
    return { dx: keyCmd.dx + ptrCmd.dx, dz: 0 };
  }

  private releasePointer(pointerId: number): void {
    try {
      if (typeof this.target.releasePointerCapture !== 'function') return;
      if (
        typeof this.target.hasPointerCapture !== 'function' ||
        this.target.hasPointerCapture(pointerId)
      ) {
        this.target.releasePointerCapture(pointerId);
      }
    } catch {
      // 忽略已释放或非活跃指针异常
    }
  }

  clear(): void {
    this.keys.clear();
    if (this.activePointerId !== null) this.releasePointer(this.activePointerId);
    this.activePointerId = null;
    this.buffer.clear();
  }

  dispose(): void {
    this.clear();
    for (const fn of this.disposers) fn();
  }
}
