import type { SimEvent } from '../sim/types';

export class SoundSystem {
  muted = false;
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastShootTime = -1;
  private lastGateTime = -1;
  private gateCombo = 0;

  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      // 音频不可用时静默降级，不影响游戏
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    if (ctx?.state !== 'running') return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noise(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    gainPeak: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || ctx.state !== 'running') return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  playEvents(events: SimEvent[], time: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      let shootTotal = 0;
      let chainSfx = 0;
      for (const ev of events) {
        if (ev.type === 'shoot') shootTotal += ev.count;
        else if (ev.type === 'gate') {
          if (time - this.lastGateTime < 1.2) this.gateCombo = (this.gateCombo + 1) % 6;
          else this.gateCombo = 0;
          this.lastGateTime = time;
          const scale = [523, 587, 659, 784, 880, 1046];
          const f = scale[this.gateCombo];
          this.tone(f, f * 1.12, 0.11, 'triangle', 0.1);
        } else if (ev.type === 'talentOffer') {
          for (const [i, f] of [523, 659, 784].entries()) {
            this.tone(f, f * 1.05, 0.18, 'triangle', 0.11, i * 0.07);
          }
        } else if (ev.type === 'talentPicked') {
          for (const [i, f] of [659, 880, 1175].entries()) {
            this.tone(f, f, 0.2, 'triangle', 0.1, i * 0.05);
          }
        } else if (ev.type === 'shieldPulse') {
          this.tone(220, 65, 0.34, 'sine', 0.22);
          this.noise(0.24, 1100, 'bandpass', 0.12);
        } else if (ev.type === 'blastBurst') {
          if (chainSfx < 4) this.noise(0.1, 850, 'lowpass', 0.06);
          chainSfx++;
        } else if (ev.type === 'chainLightning') {
          if (chainSfx < 4) {
            this.tone(1100, 320, 0.06, 'sawtooth', 0.035);
            this.noise(0.05, 3600, 'highpass', 0.05);
          }
          chainSfx++;
        } else if (ev.type === 'pillarBreak') {
          this.noise(0.35, 500, 'lowpass', 0.25);
          this.tone(140, 60, 0.25, 'triangle', 0.15);
        } else if (ev.type === 'slam') {
          this.tone(95, 32, 0.42, 'sine', 0.36);
          this.noise(0.38, 320, 'lowpass', 0.3);
        } else if (ev.type === 'bossDie') {
          this.tone(330, 220, 0.18, 'sawtooth', 0.08, 0);
          this.tone(440, 330, 0.2, 'triangle', 0.1, 0.1);
          this.tone(660, 520, 0.3, 'triangle', 0.12, 0.2);
        } else if (ev.type === 'gameOver') {
          if (ev.victory) {
            for (const [i, f] of [523, 659, 784, 1046].entries()) {
              this.tone(f, f, 0.25, 'triangle', 0.12, i * 0.09);
            }
          } else {
            this.tone(330, 220, 0.4, 'sawtooth', 0.08, 0);
            this.tone(220, 130, 0.6, 'triangle', 0.12, 0.22);
          }
        }
      }
      if (shootTotal > 0 && time - this.lastShootTime >= 0.065) {
        this.lastShootTime = time;
        this.noise(
          0.04,
          2200,
          'highpass',
          Math.min(0.045, 0.012 + Math.log2(1 + shootTotal) * 0.006),
        );
      }
    } catch {
      // 防止音频节点异常影响主循环
    }
  }

  dispose(): void {
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
  }
}
