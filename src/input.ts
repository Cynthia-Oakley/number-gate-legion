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

export const MAX_POINTER_BUFFER_WORLD = 12;

export class PointerBuffer {
  private dx = 0;
  private dz = 0;

  push(dxPx: number, dyPx: number, viewportHeightPx: number, worldHeightSpan = 24): void {
    const delta = pointerDeltaToWorld(dxPx, dyPx, viewportHeightPx, worldHeightSpan);
    this.dx += delta.dx;
    this.dz += delta.dz;
    const len = Math.hypot(this.dx, this.dz);
    if (len > MAX_POINTER_BUFFER_WORLD) {
      this.dx = (this.dx / len) * MAX_POINTER_BUFFER_WORLD;
      this.dz = (this.dz / len) * MAX_POINTER_BUFFER_WORLD;
    }
  }

  drain(dt: number, speed: number): InputCommand {
    const maxStep = speed * dt;
    const len = Math.hypot(this.dx, this.dz);
    if (len < 1e-9 || maxStep <= 0) {
      if (len < 1e-9) this.clear();
      return { dx: 0, dz: 0 };
    }
    const take = Math.min(len, maxStep);
    const outX = (this.dx / len) * take;
    const outZ = (this.dz / len) * take;
    this.dx -= outX;
    this.dz -= outZ;
    if (Math.hypot(this.dx, this.dz) < 1e-6) this.clear();
    return { dx: outX, dz: outZ };
  }

  isEmpty(): boolean {
    return Math.hypot(this.dx, this.dz) < 1e-6;
  }

  clear(): void {
    this.dx = 0;
    this.dz = 0;
  }
}

export class InputController {
  private readonly keys = new Set<string>();
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private readonly buffer = new PointerBuffer();
  private readonly disposers: Array<() => void> = [];

  constructor(target: HTMLElement) {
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
      this.buffer.push(
        e.clientX - this.lastX,
        e.clientY - this.lastY,
        target.clientHeight || window.innerHeight || 800,
      );
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    const endPointer = (e: PointerEvent) => {
      if (this.activePointerId !== e.pointerId) return;
      this.activePointerId = null;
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
    return { dx: keyCmd.dx + ptrCmd.dx, dz: keyCmd.dz + ptrCmd.dz };
  }

  clear(): void {
    this.keys.clear();
    this.activePointerId = null;
    this.buffer.clear();
  }

  dispose(): void {
    this.clear();
    for (const fn of this.disposers) fn();
  }
}
