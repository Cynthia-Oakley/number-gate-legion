import type { InputCommand } from './sim/types';

export function computeKeyDirection(
  keys: ReadonlySet<string>,
  dt: number,
  speed: number,
): InputCommand {
  let x = 0;
  let z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z -= 1;
  // 相机朝 +Z 看时，屏幕右方为世界 -X
  if (keys.has('KeyD') || keys.has('ArrowRight')) x -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x += 1;
  const len = Math.hypot(x, z);
  if (len === 0) return { dx: 0, dz: 0 };
  const step = (speed * dt) / len;
  return { dx: x * step, dz: z * step };
}

export function pointerDeltaToWorld(
  dxPx: number,
  dyPx: number,
  viewportHeightPx: number,
  worldHeightSpan = 24,
): InputCommand {
  if (!Number.isFinite(dxPx) || !Number.isFinite(dyPx) || !(viewportHeightPx > 0)) {
    return { dx: 0, dz: 0 };
  }
  const scale = worldHeightSpan / viewportHeightPx;
  return { dx: -dxPx * scale, dz: -dyPx * scale };
}

export class InputController {
  private readonly target: HTMLElement;
  private readonly keys = new Set<string>();
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private pendingPxX = 0;
  private pendingPxY = 0;
  private readonly disposers: Array<() => void> = [];

  constructor(target: HTMLElement) {
    this.target = target;
    target.style.touchAction = 'none';

    const onPointerDown = (e: PointerEvent) => {
      if (this.activePointerId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.activePointerId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        // 某些自动化环境不支持 capture，忽略即可
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.pendingPxX += e.clientX - this.lastX;
      this.pendingPxY += e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const endPointer = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
      this.pendingPxX = 0;
      this.pendingPxY = 0;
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
    const h = this.target.clientHeight || window.innerHeight || 1;
    const ptr = pointerDeltaToWorld(this.pendingPxX, this.pendingPxY, h);
    this.pendingPxX = 0;
    this.pendingPxY = 0;
    let dx = keyCmd.dx + ptr.dx;
    let dz = keyCmd.dz + ptr.dz;
    const maxStep = speed * dt * 2.5;
    const len = Math.hypot(dx, dz);
    if (len > maxStep && len > 0) {
      dx = (dx / len) * maxStep;
      dz = (dz / len) * maxStep;
    }
    return { dx, dz };
  }

  clear(): void {
    this.keys.clear();
    this.activePointerId = null;
    this.pendingPxX = 0;
    this.pendingPxY = 0;
  }

  dispose(): void {
    this.clear();
    for (const fn of this.disposers) fn();
  }
}
