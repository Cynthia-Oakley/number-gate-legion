import type { RunMode } from '../sim/types';
import type { World } from '../sim/world';
import { formatPower, projectileShortName } from './format';
import type { EndlessBest } from './progress';

export interface HudCallbacks {
  onStart: () => void;
  onRestart: () => void;
  onResume: () => void;
  onPause: () => void;
  onSelectDelta: (delta: number) => void;
  onSelectRunMode: (mode: RunMode) => void;
  onNextLevel: () => void;
  onBackToMenu: () => void;
  onToggleMute: () => void;
}

export interface HudExtra {
  runMode: RunMode;
  themeName: string;
  endlessBest: EndlessBest;
  endlessNewRecord?: boolean;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly callbacks: HudCallbacks;

  private readonly countEl: HTMLElement;
  private readonly waveEl: HTMLElement;
  private readonly peakEl: HTMLElement;
  private readonly theoryEl: HTMLElement;
  private readonly dpsEl: HTMLElement;
  private readonly bossEl: HTMLElement;
  private readonly detailBox: HTMLDivElement;
  private readonly detailEls: Record<string, HTMLElement> = {};
  private detailsOpen = false;

  private readonly menuOverlay: HTMLDivElement;
  private readonly pauseOverlay: HTMLDivElement;
  private readonly endOverlay: HTMLDivElement;
  private readonly endRibbon: HTMLElement;
  private readonly endStats: HTMLElement;
  private readonly menuLevelLabel: HTMLElement;
  private readonly menuMaxCleared: HTMLElement;
  private readonly menuThemeLabel: HTMLElement;
  private readonly endlessInfo: HTMLElement;
  private readonly selector: HTMLDivElement;
  private readonly levelsModeBtn: HTMLButtonElement;
  private readonly endlessModeBtn: HTMLButtonElement;
  private readonly endLevelLine: HTMLElement;
  private readonly endHint: HTMLElement;
  private readonly endNextBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private lastMuted = false;

  constructor(parent: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'ng-hud-root';
    parent.appendChild(this.root);

    const left = document.createElement('div');
    left.className = 'ng-card ng-stats-left';
    this.countEl = document.createElement('div');
    this.countEl.className = 'ng-big-count';
    const label = document.createElement('div');
    label.className = 'ng-label';
    label.textContent = '蓝方总战力（一级兵当量）';
    this.waveEl = document.createElement('div');
    this.waveEl.className = 'ng-wave-line';
    this.peakEl = document.createElement('div');
    this.peakEl.className = 'ng-label';
    left.append(this.countEl, label, this.waveEl, this.peakEl);
    this.root.appendChild(left);

    const rightTools = document.createElement('div');
    rightTools.className = 'ng-right-tools';
    const btnRow = document.createElement('div');
    btnRow.className = 'ng-btn-row';
    this.pauseBtn = document.createElement('button');
    this.pauseBtn.className = 'ng-btn-small';
    this.pauseBtn.textContent = '暂停';
    this.pauseBtn.addEventListener('click', () => this.callbacks.onPause());
    this.muteBtn = document.createElement('button');
    this.muteBtn.className = 'ng-btn-small';
    this.muteBtn.textContent = '音效：开';
    this.muteBtn.addEventListener('click', () => {
      this.callbacks.onToggleMute();
    });
    btnRow.append(this.pauseBtn, this.muteBtn);

    const panel = document.createElement('div');
    panel.className = 'ng-card ng-balance-panel';
    const mkRow = (labelText: string, extraClass = '') => {
      const row = document.createElement('div');
      row.className = `ng-balance-row ${extraClass}`.trim();
      const span = document.createElement('span');
      span.textContent = labelText;
      const strong = document.createElement('strong');
      row.append(span, strong);
      panel.appendChild(row);
      return strong;
    };
    this.theoryEl = mkRow('理论 DPS（含装备）');
    this.dpsEl = mkRow('实测 DPS（近3秒）');
    this.bossEl = mkRow('Boss 状态 / 总血');

    const toggle = document.createElement('button');
    toggle.className = 'ng-btn-small';
    toggle.style.marginTop = '5px';
    toggle.style.width = '100%';
    toggle.textContent = '详细数值 ▾';
    toggle.addEventListener('click', () => {
      this.detailsOpen = !this.detailsOpen;
      this.detailBox.style.display = this.detailsOpen ? 'block' : 'none';
      toggle.textContent = this.detailsOpen ? '收起数值 ▴' : '详细数值 ▾';
    });
    panel.appendChild(toggle);

    this.detailBox = document.createElement('div');
    this.detailBox.style.display = 'none';
    this.detailBox.style.marginTop = '5px';
    this.detailBox.style.borderTop = '1px dashed rgba(0,0,0,0.15)';
    this.detailBox.style.paddingTop = '4px';
    const entries: Array<[string, string, string?]> = [
      ['gateGain', '吃门累计增兵', '+'],
      ['meleeLost', '近战阵亡', '-'],
      ['slamLost', '锤击/冲撞损失', '-'],
      ['hazardLost', '火冰落石飞矛损失', '-'],
      ['redKilled', '击杀红兵', ''],
      ['fps', '帧率 FPS', ''],
    ];
    for (const [key, text, prefix] of entries) {
      this.detailEls[key] = mkRow(
        `${text}${prefix ? `（${prefix}）` : ''}`,
        key.includes('Lost') ? 'danger' : '',
      );
      const rowEl = this.detailEls[key].parentElement;
      if (rowEl) this.detailBox.appendChild(rowEl);
    }
    panel.appendChild(this.detailBox);
    rightTools.append(btnRow, panel);
    this.root.appendChild(rightTools);

    // 菜单
    this.menuOverlay = document.createElement('div');
    this.menuOverlay.className = 'ng-overlay';
    const menuCard = document.createElement('div');
    menuCard.className = 'ng-menu-card';
    menuCard.innerHTML = `
      <h1 class="ng-title">数字门军团</h1>
      <p class="ng-subtitle">NUMBER GATE LEGION · 开源独立实现</p>
      <div class="ng-tips">
        <div><span class="ng-tip-chip" style="background:#1685f5">横向选门</span>只左右移动自动前进，吃 <b>+N</b> 加人、<b>×m</b> 翻倍</div>
        <div><span class="ng-tip-chip" style="background:#8a8478">直线箭雨</span>箭只向正前方直射不索敌，武器门切换烈焰/寒冰/穿透弹种</div>
        <div><span class="ng-tip-chip" style="background:#d92d20">躲开危险</span>跑出大锤红圈、冲撞红道与火池落石圈，冰面减速尽快离开</div>
      </div>
      <div style="font-size:13px;color:#6b707b;margin-bottom:12px">左右拖动或 A/D、←/→ 横移（自动前进） · R 重开 · Esc 暂停</div>
    `;

    const runModeRow = document.createElement('div');
    runModeRow.className = 'ng-run-mode-row';
    this.levelsModeBtn = document.createElement('button');
    this.levelsModeBtn.className = 'ng-btn-small ng-run-mode-btn active';
    this.levelsModeBtn.dataset.runMode = 'levels';
    this.levelsModeBtn.textContent = '关卡挑战';
    this.levelsModeBtn.addEventListener('click', () => this.callbacks.onSelectRunMode('levels'));
    this.endlessModeBtn = document.createElement('button');
    this.endlessModeBtn.className = 'ng-btn-small ng-run-mode-btn';
    this.endlessModeBtn.dataset.runMode = 'endless';
    this.endlessModeBtn.textContent = '无尽模式';
    this.endlessModeBtn.addEventListener('click', () => this.callbacks.onSelectRunMode('endless'));
    runModeRow.append(this.levelsModeBtn, this.endlessModeBtn);
    menuCard.appendChild(runModeRow);

    const selector = document.createElement('div');
    this.selector = selector;
    selector.className = 'ng-level-selector';
    const prevBtn = document.createElement('button');
    prevBtn.className = 'ng-btn-small ng-level-btn';
    prevBtn.textContent = '−';
    prevBtn.setAttribute('aria-label', '上一关');
    prevBtn.addEventListener('click', () => this.callbacks.onSelectDelta(-1));
    const nextSelBtn = document.createElement('button');
    nextSelBtn.className = 'ng-btn-small ng-level-btn';
    nextSelBtn.textContent = '+';
    nextSelBtn.setAttribute('aria-label', '下一关选择');
    nextSelBtn.addEventListener('click', () => this.callbacks.onSelectDelta(1));
    const lvWrap = document.createElement('div');
    lvWrap.className = 'ng-level-text-wrap';
    this.menuLevelLabel = document.createElement('div');
    this.menuLevelLabel.className = 'ng-menu-level-label';
    this.menuMaxCleared = document.createElement('div');
    this.menuMaxCleared.className = 'ng-label';
    lvWrap.append(this.menuLevelLabel, this.menuMaxCleared);
    selector.append(prevBtn, lvWrap, nextSelBtn);
    menuCard.appendChild(selector);

    this.menuThemeLabel = document.createElement('div');
    this.menuThemeLabel.className = 'ng-menu-theme-label';
    menuCard.appendChild(this.menuThemeLabel);

    this.endlessInfo = document.createElement('div');
    this.endlessInfo.className = 'ng-endless-info';
    this.endlessInfo.style.display = 'none';
    menuCard.appendChild(this.endlessInfo);

    const startBtn = document.createElement('button');
    startBtn.className = 'ng-btn-primary';
    startBtn.textContent = '开始战斗';
    startBtn.addEventListener('click', () => this.callbacks.onStart());
    menuCard.appendChild(startBtn);
    this.menuOverlay.appendChild(menuCard);
    this.root.appendChild(this.menuOverlay);

    // 暂停
    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'ng-overlay';
    const pauseCard = document.createElement('div');
    pauseCard.className = 'ng-menu-card';
    const pt = document.createElement('h2');
    pt.className = 'ng-title';
    pt.style.fontSize = '30px';
    pt.textContent = '已暂停';
    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'ng-btn-primary';
    resumeBtn.textContent = '继续战斗';
    resumeBtn.addEventListener('click', () => this.callbacks.onResume());
    pauseCard.append(pt, document.createElement('div'), resumeBtn);
    pauseCard.style.marginTop = '0';
    (pauseCard.children[1] as HTMLElement).style.height = '20px';
    this.pauseOverlay.appendChild(pauseCard);
    this.root.appendChild(this.pauseOverlay);

    // 胜负面板
    this.endOverlay = document.createElement('div');
    this.endOverlay.className = 'ng-overlay defeat';
    this.endRibbon = document.createElement('div');
    this.endRibbon.className = 'ng-ink-ribbon';
    this.endRibbon.textContent = '失败';

    this.endStats = document.createElement('div');
    this.endStats.className = 'ng-win-stats';
    this.endStats.style.display = 'none';

    const hexBtn = document.createElement('button');
    hexBtn.className = 'ng-hex-btn';
    hexBtn.setAttribute('aria-label', '重新开始');
    hexBtn.innerHTML =
      '<svg viewBox="0 0 100 100"><path d="M 24 34 A 30 30 0 1 1 20 56"/><path d="M 14 20 L 25 35 L 39 24"/></svg>';
    hexBtn.addEventListener('click', () => this.callbacks.onRestart());

    this.endLevelLine = document.createElement('div');
    this.endLevelLine.className = 'ng-end-level-line';

    this.endNextBtn = document.createElement('button');
    this.endNextBtn.className = 'ng-btn-primary';
    this.endNextBtn.textContent = '下一关';
    this.endNextBtn.addEventListener('click', () => this.callbacks.onNextLevel());

    this.endHint = document.createElement('div');
    this.endHint.className = 'ng-hint';
    this.endHint.textContent = '点击重开  或  按 R';

    const menuBtn = document.createElement('button');
    menuBtn.className = 'ng-btn-small ng-end-menu-btn';
    menuBtn.textContent = '返回菜单';
    menuBtn.addEventListener('click', () => this.callbacks.onBackToMenu());

    this.endOverlay.append(
      this.endRibbon,
      this.endLevelLine,
      this.endStats,
      this.endNextBtn,
      hexBtn,
      this.endHint,
      menuBtn,
    );
    this.root.appendChild(this.endOverlay);
  }

  setMutedLabel(muted: boolean): void {
    if (muted !== this.lastMuted) {
      this.lastMuted = muted;
      this.muteBtn.textContent = muted ? '音效：关' : '音效：开';
    }
  }

  update(
    world: World,
    mode: 'menu' | 'playing' | 'paused' | 'over',
    fps: number,
    runDuration: number,
    maxClearedLevel = 0,
    extra?: HudExtra,
  ): void {
    const menuRunMode = extra?.runMode ?? world.runMode;
    const endlessBest = extra?.endlessBest ?? { bestSegment: 0, bestBossKills: 0 };

    this.menuOverlay.style.display = mode === 'menu' ? 'flex' : 'none';
    this.levelsModeBtn.classList.toggle('active', menuRunMode === 'levels');
    this.endlessModeBtn.classList.toggle('active', menuRunMode === 'endless');
    this.selector.style.display = menuRunMode === 'endless' ? 'none' : 'flex';
    this.menuThemeLabel.style.display = menuRunMode === 'endless' ? 'none' : 'block';
    this.endlessInfo.style.display = menuRunMode === 'endless' ? 'block' : 'none';
    this.menuLevelLabel.textContent = `第 ${world.levelNumber} 关`;
    this.menuMaxCleared.textContent =
      maxClearedLevel > 0 ? `最高通关：第 ${maxClearedLevel} 关` : '自由选关 · 挑战任意关卡';
    this.menuThemeLabel.textContent = `主题：${extra?.themeName || world.level.themeName || ''}`;
    this.endlessInfo.innerHTML =
      `<div class="ng-menu-level-label" style="font-size:20px;margin-bottom:6px">无尽远征 · 每局随机地图与 Boss</div>` +
      `<div class="ng-label">最佳纪录：第 ${endlessBest.bestSegment} 段 · 击败 Boss ${endlessBest.bestBossKills} 只</div>`;

    this.pauseOverlay.style.display = mode === 'paused' ? 'flex' : 'none';
    this.endOverlay.style.display = mode === 'over' ? 'flex' : 'none';
    this.pauseBtn.style.display = mode === 'menu' ? 'none' : '';
    this.pauseBtn.textContent = mode === 'paused' ? '继续' : '暂停';

    this.countEl.textContent = formatPower(world.blueEquivalent);
    const isEndlessRun = world.runMode === 'endless';
    const waveText = isEndlessRun
      ? `无尽 · 第 ${world.currentSegment} 段 · Boss ${world.bossesKilled}`
      : `第 ${world.levelNumber} 关 · 段 ${world.currentSegment}/${world.level.segments.length}`;
    this.waveEl.textContent =
      world.segmentPhase === 'intermission' ? `${waveText} · 整备中` : waveText;
    this.peakEl.textContent = `模型 ${world.blueCount}/${world.config.limits.blueSlotCap} · ${projectileShortName(world.weaponKind)} Lv.${world.weaponLevel}`;

    this.theoryEl.textContent = `${world.getTheoreticalDps().toFixed(1)} DPS`;
    this.dpsEl.textContent = world.getRecentDps().toFixed(1);
    const bossHp = world.bosses.reduce((acc, b) => acc + Math.max(0, b.hp), 0);
    const stateMap: Record<string, string> = {
      approach: '逼近',
      windup: '预警!',
      active: '冲撞/连发',
      recover: '硬直',
    };
    const b0 = world.bosses[0];
    this.bossEl.textContent = b0
      ? world.bosses.length >= 2
        ? `双 Boss · ${Math.ceil(bossHp)}`
        : `${stateMap[b0.state] ?? b0.state} / ${Math.ceil(bossHp)}`
      : '已清空';

    if (this.detailsOpen) {
      this.detailEls.gateGain.textContent = `+${formatPower(world.stats.gateGain)}`;
      this.detailEls.meleeLost.textContent = `-${formatPower(world.stats.powerLostMelee)}`;
      this.detailEls.slamLost.textContent = `-${formatPower(world.stats.powerLostSlam)}`;
      this.detailEls.hazardLost.textContent = `-${formatPower(world.stats.hazardLostPower)}`;
      this.detailEls.redKilled.textContent = String(world.stats.redKilled);
      this.detailEls.fps.textContent = fps.toFixed(0);
    }

    if (mode === 'over') {
      const win = world.phase === 'victory';
      this.endOverlay.className = win ? 'ng-overlay victory' : 'ng-overlay defeat';
      this.endRibbon.className = win ? 'ng-ink-ribbon ng-ribbon-gold' : 'ng-ink-ribbon';
      this.endRibbon.textContent = win ? '大破敌军' : '失败';
      if (isEndlessRun) {
        this.endLevelLine.textContent = `坚持到第 ${world.currentSegment} 段 · 击败 Boss ${world.bossesKilled} 只 · 用时 ${runDuration.toFixed(1)}s${extra?.endlessNewRecord ? ' [新纪录]' : ''}`;
      } else {
        this.endLevelLine.textContent = win
          ? `第 ${world.levelNumber} 关 通关 · 剩余武器 Lv.${world.weaponLevel}`
          : `第 ${world.levelNumber} 关 · 止步于第 ${world.currentSegment} 段`;
      }
      this.endNextBtn.style.display = win && !isEndlessRun ? 'block' : 'none';
      this.endHint.textContent = win
        ? '点「下一关」继续，或点六边形重玩本关'
        : isEndlessRun
          ? '点六边形换一局新随机 · 或按 R'
          : '点击重开  或  按 R';
      this.endStats.style.display = win ? 'grid' : 'none';
      if (win) {
        this.endStats.innerHTML = `
          <div class="ng-win-stat-box"><div class="ng-label">通关用时</div><b>${runDuration.toFixed(1)}s</b></div>
          <div class="ng-win-stat-box"><div class="ng-label">最高当量</div><b>${formatPower(world.stats.peakEquivalent)}</b></div>
          <div class="ng-win-stat-box"><div class="ng-label">剩余当量</div><b>${formatPower(world.blueEquivalent)}</b></div>
        `;
      }
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
