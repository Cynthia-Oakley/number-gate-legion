import { SoundSystem } from './audio/sound';
import { InputController, shouldHandleRestartKey } from './input';
import { GameRenderer } from './render/GameRenderer';
import { levelSeed, themeForLevel } from './sim/levelGen';
import type { RunMode, SimEvent } from './sim/types';
import { World } from './sim/world';
import { Hud } from './ui/hud';
import { WorldLabels } from './ui/labels';
import {
  type EndlessBest,
  generateRunSeed,
  loadEndlessBest,
  loadMaxCleared,
  nextEndlessBest,
  nextMaxCleared,
  saveEndlessBest,
  saveMaxCleared,
} from './ui/progress';
import { talentIndexFromKeyCode } from './ui/talentKeys';
import './ui/styles.css';

type GameMode = 'menu' | 'playing' | 'paused' | 'over';

const FIXED_DT = 1 / 60;

export class Game {
  private readonly container: HTMLElement;
  private readonly stage: HTMLDivElement;
  private readonly renderer: GameRenderer;
  private readonly labels: WorldLabels;
  private readonly hud: Hud;
  private readonly sound = new SoundSystem();
  private readonly input: InputController;

  private world: World;
  private mode: GameMode = 'menu';
  private rafId = 0;
  private lastNow = 0;
  private accumulator = 0;
  private fps = 60;
  private runDuration = 0;
  private currentLevel = 1;
  private maxClearedLevel = 0;
  private runMode: RunMode = 'levels';
  private endlessBest: EndlessBest = { bestSegment: 0, bestBossKills: 0 };
  private endlessNewRecord = false;
  private guideOpen = false;

  constructor(container: HTMLElement, seed = 12345) {
    this.container = container;
    this.stage = document.createElement('div');
    this.stage.className = 'ng-stage';
    container.appendChild(this.stage);

    this.renderer = new GameRenderer(this.stage);
    this.labels = new WorldLabels(this.stage);
    this.world = new World({ level: 1, seed: levelSeed(1) });
    this.input = new InputController(this.stage);
    void seed;
    this.maxClearedLevel = loadMaxCleared(this.safeStorage());
    this.endlessBest = loadEndlessBest(this.safeStorage());

    this.hud = new Hud(this.stage, {
      onStart: () => {
        this.sound.unlock();
        this.startLevel(this.currentLevel, undefined, this.runMode);
      },
      onRestart: () => {
        this.sound.unlock();
        this.restart();
      },
      onResume: () => this.resume(),
      onPause: () => this.pause(),
      onSelectDelta: (delta) => this.selectMenuDelta(delta),
      onSelectRunMode: (mode) => this.selectRunMode(mode),
      onNextLevel: () => this.nextLevel(),
      onBackToMenu: () => this.backToMenu(),
      onOpenGuide: () => this.openGuide(),
      onCloseGuide: () => this.closeGuide(),
      onChooseTalent: (id) => {
        if (this.world.chooseTalent(id)) {
          this.hud.hideTalentPicker();
          this.input.clear();
          this.lastNow = performance.now();
        }
      },
      onToggleMute: () => {
        this.sound.unlock();
        this.sound.muted = !this.sound.muted;
        this.hud.setMutedLabel(this.sound.muted);
      },
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('pointerdown', this.onFirstPointer, { once: true });
  }

  private safeStorage(): Storage | null {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  private onFirstPointer = (): void => {
    this.sound.unlock();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.guideOpen) {
      if (!e.repeat && e.code === 'Escape') {
        e.preventDefault();
        this.closeGuide();
      }
      return;
    }
    if (this.world.pendingTalentChoices.length > 0) {
      if (e.repeat) return;
      const idx = talentIndexFromKeyCode(e.code);
      if (idx !== null) {
        e.preventDefault();
        this.chooseTalentByIndex(idx);
        return;
      }
      if (shouldHandleRestartKey(e, this.mode)) {
        this.sound.unlock();
        this.restart();
      }
      return;
    }
    if (shouldHandleRestartKey(e, this.mode)) {
      this.sound.unlock();
      this.restart();
    } else if (!e.repeat && !e.isComposing && (e.code === 'Escape' || e.code === 'KeyP')) {
      if (this.mode === 'playing') this.pause();
      else if (this.mode === 'paused') this.resume();
    }
  };

  start(): void {
    this.lastNow = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  chooseTalentByIndex(idx: number): void {
    const id = this.world.pendingTalentChoices[idx];
    if (!id) return;
    if (this.world.chooseTalent(id)) {
      this.hud.hideTalentPicker();
      this.input.clear();
      this.lastNow = performance.now();
    }
  }

  isTalentPickerOpen(): boolean {
    return this.world.pendingTalentChoices.length > 0;
  }

  getWorld(): World {
    return this.world;
  }

  getMode(): GameMode {
    return this.mode;
  }

  getCurrentLevel(): number {
    return this.currentLevel;
  }

  getMaxClearedLevel(): number {
    return this.maxClearedLevel;
  }

  startBattle(): void {
    this.sound.unlock();
    this.mode = 'playing';
  }

  pause(): void {
    if (this.mode === 'playing') this.mode = 'paused';
  }

  resume(): void {
    if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastNow = performance.now();
      this.input.clear();
    }
  }

  isGuideOpen(): boolean {
    return this.guideOpen;
  }

  openGuide(): void {
    if (this.mode === 'playing') this.pause();
    this.guideOpen = true;
    this.input.clear();
    this.hud.setGuideOpen(true);
  }

  closeGuide(): void {
    this.guideOpen = false;
    this.hud.setGuideOpen(false);
    this.input.clear();
    this.lastNow = performance.now();
  }

  getRunMode(): RunMode {
    return this.runMode;
  }

  restart(): void {
    if (this.world.runMode === 'endless' || this.runMode === 'endless') {
      this.startEndlessRun();
    } else {
      this.startLevel(this.currentLevel, levelSeed(this.currentLevel), 'levels');
    }
  }

  nextLevel(): void {
    if (this.runMode === 'levels' && this.world.runMode === 'levels') {
      this.startLevel(this.currentLevel + 1, undefined, 'levels');
    }
  }

  selectMenuDelta(delta: number): void {
    if (this.mode !== 'menu' || this.runMode !== 'levels') return;
    this.currentLevel = Math.max(1, this.currentLevel + Math.trunc(delta));
    this.resetPreviewWorld();
  }

  selectRunMode(mode: RunMode): void {
    this.runMode = mode === 'endless' ? 'endless' : 'levels';
    if (this.mode === 'menu') this.resetPreviewWorld();
  }

  backToMenu(): void {
    this.mode = 'menu';
    this.resetPreviewWorld();
  }

  private resetPreviewWorld(): void {
    const previewMode = this.runMode;
    this.world =
      previewMode === 'endless'
        ? new World({ level: 1, runMode: 'endless', seed: 8888 })
        : new World({
            level: this.currentLevel,
            runMode: 'levels',
            seed: levelSeed(this.currentLevel),
          });
    this.renderer.resetVisuals();
    this.labels.clear();
    this.input.clear();
    this.accumulator = 0;
    this.runDuration = 0;
    this.endlessNewRecord = false;
    this.lastNow = performance.now();
  }

  startEndlessRun(seed?: number): void {
    this.startLevel(1, seed ?? generateRunSeed(), 'endless');
  }

  startLevel(level: number, seed?: number, runMode: RunMode = 'levels'): void {
    const active = document.activeElement as HTMLElement | null;
    if (active && this.stage.contains(active)) active.blur();
    this.runMode = runMode;
    this.currentLevel = runMode === 'endless' ? 1 : Math.max(1, Math.floor(level));
    const useSeed =
      seed ?? (runMode === 'endless' ? generateRunSeed() : levelSeed(this.currentLevel));
    this.world = new World({
      level: this.currentLevel,
      runMode,
      seed: useSeed,
    });
    this.renderer.resetVisuals();
    this.labels.clear();
    this.input.clear();
    this.accumulator = 0;
    this.runDuration = 0;
    this.endlessNewRecord = false;
    this.guideOpen = false;
    this.hud.setGuideOpen(false);
    this.hud.hideTalentPicker();
    this.mode = 'playing';
    this.lastNow = performance.now();
  }

  private loop = (now: number): void => {
    const rawDt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    const frameDt = Math.min(0.1, Math.max(0, rawDt));
    if (frameDt > 0) this.fps = this.fps * 0.9 + (1 / frameDt) * 0.1;

    if (this.mode === 'playing') {
      this.accumulator = Math.min(this.accumulator + frameDt, 0.1);
      const frameEvents: SimEvent[] = [];
      const speed = this.world.config.controls.moveSpeed;
      while (
        this.accumulator >= FIXED_DT &&
        this.world.phase === 'playing' &&
        this.world.pendingTalentChoices.length === 0
      ) {
        const cmd = this.input.consume(FIXED_DT, speed);
        this.world.tick(FIXED_DT, cmd);
        frameEvents.push(...this.world.drainEvents());
        this.accumulator -= FIXED_DT;
      }
      this.runDuration = this.world.time;
      this.sound.playEvents(frameEvents, this.world.time);
      if (this.world.phase !== 'playing') {
        this.mode = 'over';
        this.input.clear();
        if (this.world.phase === 'victory' && this.world.runMode === 'levels') {
          this.maxClearedLevel = nextMaxCleared(this.maxClearedLevel, this.currentLevel);
          saveMaxCleared(this.safeStorage(), this.maxClearedLevel);
        } else if (this.world.phase === 'defeat' && this.world.runMode === 'endless') {
          const prev = this.endlessBest;
          const next = nextEndlessBest(prev, this.world.currentSegment, this.world.bossesKilled);
          this.endlessNewRecord =
            next.bestSegment > prev.bestSegment || next.bestBossKills > prev.bestBossKills;
          this.endlessBest = next;
          saveEndlessBest(this.safeStorage(), next.bestSegment, next.bestBossKills);
        }
      }
      this.renderer.render(this.world, frameDt, frameEvents);
      this.hud.syncTalentPicker(this.world);
    } else {
      this.renderer.render(this.world, 0, []);
      this.hud.syncTalentPicker(this.world);
    }

    this.labels.update(this.world, (x, y, z) => this.renderer.projectToScreen(x, y, z));
    this.hud.update(this.world, this.mode, this.fps, this.runDuration, this.maxClearedLevel, {
      runMode: this.runMode,
      themeName:
        this.world.runMode === 'endless'
          ? '无尽远征'
          : (this.world.level.themeName ?? themeForLevel(this.world.levelNumber).name),
      endlessBest: this.endlessBest,
      endlessNewRecord: this.endlessNewRecord,
    });
    this.rafId = requestAnimationFrame(this.loop);
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('pointerdown', this.onFirstPointer);
    this.input.dispose();
    this.hud.dispose();
    this.labels.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    this.stage.remove();
    void this.container;
  }
}
