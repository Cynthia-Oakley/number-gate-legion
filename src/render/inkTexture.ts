import * as THREE from 'three';
import { createRng } from '../sim/rng';

export function createInkTexture(seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');
  const rng = createRng(seed);

  ctx.fillStyle = '#efece5';
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 220; i++) {
    const x = rng() * 1024;
    const y = rng() * 512;
    const r = 8 + rng() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = 0.015 + rng() * 0.03;
    g.addColorStop(0, `rgba(40, 44, 50, ${alpha})`);
    g.addColorStop(1, 'rgba(40, 44, 50, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const layers = [
    { alpha: 0.14, baseY: 290, amp: 150, tint: '70, 76, 86' },
    { alpha: 0.22, baseY: 330, amp: 175, tint: '55, 60, 68' },
    { alpha: 0.34, baseY: 375, amp: 160, tint: '42, 46, 52' },
    { alpha: 0.5, baseY: 425, amp: 150, tint: '30, 33, 38' },
    { alpha: 0.68, baseY: 480, amp: 115, tint: '22, 25, 30' },
  ];

  for (let li = 0; li < layers.length; li++) {
    const l = layers[li];
    const peaks: number[] = [];
    const peaksCount = 26;
    for (let p = 0; p <= peaksCount; p++) {
      const wave = Math.sin(p * 0.8 + seed + li) * 0.35 + Math.sin(p * 1.9 + li * 2) * 0.25;
      peaks.push(l.baseY - (0.25 + rng() * 0.75 + wave) * l.amp);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 512);
    ctx.lineTo(0, peaks[0]);
    for (let p = 0; p < peaksCount; p++) {
      const x0 = (p / peaksCount) * 1024;
      const x1 = ((p + 1) / peaksCount) * 1024;
      const cx = (x0 + x1) / 2 + (rng() - 0.5) * 12;
      ctx.quadraticCurveTo(cx, peaks[p] + (rng() - 0.5) * 26, x1, peaks[p + 1]);
    }
    ctx.lineTo(1024, 512);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, l.baseY - l.amp, 0, 512);
    grad.addColorStop(0, `rgba(${l.tint}, ${l.alpha})`);
    grad.addColorStop(0.65, `rgba(${l.tint}, ${l.alpha * 0.82})`);
    grad.addColorStop(1, `rgba(${l.tint}, ${l.alpha * 0.25})`);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.clip();

    for (let b = 0; b < 60; b++) {
      const bx = rng() * 1024;
      const by = l.baseY - rng() * l.amp * 0.6;
      ctx.fillStyle = `rgba(245, 243, 238, ${0.08 + rng() * 0.16})`;
      ctx.fillRect(bx, by, 2 + rng() * 5, 18 + rng() * 60);
    }
    ctx.restore();

    const mistY = l.baseY + 10;
    const mist = ctx.createLinearGradient(0, mistY - 25, 0, mistY + 35);
    mist.addColorStop(0, 'rgba(239, 236, 229, 0)');
    mist.addColorStop(0.5, 'rgba(239, 236, 229, 0.55)');
    mist.addColorStop(1, 'rgba(239, 236, 229, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, mistY - 25, 1024, 60);
  }

  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(25, 28, 33, ${0.05 + rng() * 0.14})`;
    ctx.beginPath();
    ctx.arc(rng() * 1024, 120 + rng() * 360, 0.8 + rng() * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const bottomFade = ctx.createLinearGradient(0, 360, 0, 512);
  bottomFade.addColorStop(0, 'rgba(236, 232, 223, 0)');
  bottomFade.addColorStop(0.6, 'rgba(236, 232, 223, 0.72)');
  bottomFade.addColorStop(1, 'rgba(236, 232, 223, 1)');
  ctx.fillStyle = bottomFade;
  ctx.fillRect(0, 360, 1024, 152);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
