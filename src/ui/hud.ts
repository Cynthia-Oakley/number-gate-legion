import { describeTalent, getTalentDef, RARITY_META, TAG_LABEL } from '../config/talents';
import { effectiveShieldMax } from '../sim/systems/talents';
import type { RunMode } from '../sim/types';
import type { World } from '../sim/world';
import { formatPower, projectileShortName } from './format';
import { buildGuideTabs, type GuideTab, type GuideTabId } from './guideData';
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
  onOpenGuide: () => void;
  onCloseGuide: () => void;
  onChooseTalent: (id: string) => void;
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
  private readonly guideBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly guideOverlay: HTMLDivElement;
  private readonly guideTabBar: HTMLDivElement;
  private readonly guideBody: HTMLDivElement;
  private readonly guideTabs: GuideTab[];
  private readonly guideTabBtns = new Map<GuideTabId, HTMLButtonElement>();
  private activeGuideTab: GuideTabId = 'tutorial';
  private lastMuted = false;
  private readonly shieldBox: HTMLDivElement;
  private readonly shieldFill: HTMLDivElement;
  private readonly shieldText: HTMLElement;
  private readonly talentChipsRow: HTMLDivElement;
  private talentChipsSig = '';
  private readonly talentOverlay: HTMLDivElement;
  private readonly talentCardsWrap: HTMLDivElement;
  private talentPickerSig = '';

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
    this.shieldBox = document.createElement('div');
    this.shieldBox.className = 'ng-shield-box';
    this.shieldBox.style.display = 'none';
    this.shieldText = document.createElement('div');
    this.shieldText.className = 'ng-shield-text';
    const barTrack = document.createElement('div');
    barTrack.className = 'ng-shield-track';
    this.shieldFill = document.createElement('div');
    this.shieldFill.className = 'ng-shield-fill';
    barTrack.appendChild(this.shieldFill);
    this.shieldBox.append(this.shieldText, barTrack);

    this.talentChipsRow = document.createElement('div');
    this.talentChipsRow.className = 'ng-talent-chips';
    this.talentChipsRow.style.display = 'none';
    left.append(this.countEl, label, this.waveEl, this.peakEl, this.shieldBox, this.talentChipsRow);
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
    this.guideBtn = document.createElement('button');
    this.guideBtn.className = 'ng-btn-small ng-guide-top-btn';
    this.guideBtn.textContent = '玩法说明';
    this.guideBtn.setAttribute('aria-label', '打开图鉴与玩法说明');
    this.guideBtn.addEventListener('click', () => this.callbacks.onOpenGuide());
    btnRow.append(this.pauseBtn, this.guideBtn, this.muteBtn);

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

    const guideMenuBtn = document.createElement('button');
    guideMenuBtn.className = 'ng-btn-guide-menu';
    guideMenuBtn.textContent = '图鉴与新手教程（我方 · 敌方 · 中立 · 天赋）';
    guideMenuBtn.addEventListener('click', () => this.callbacks.onOpenGuide());
    menuCard.appendChild(guideMenuBtn);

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

    this.guideTabs = buildGuideTabs();
    this.guideOverlay = document.createElement('div');
    this.guideOverlay.className = 'ng-overlay ng-guide-overlay';
    this.guideOverlay.style.display = 'none';
    const guidePanel = document.createElement('div');
    guidePanel.className = 'ng-guide-panel';
    guidePanel.setAttribute('role', 'dialog');
    guidePanel.setAttribute('aria-modal', 'true');
    guidePanel.setAttribute('aria-label', '图鉴与新手教程');

    const header = document.createElement('div');
    header.className = 'ng-guide-header';
    const titleWrap = document.createElement('div');
    const hTitle = document.createElement('div');
    hTitle.className = 'ng-guide-title';
    hTitle.textContent = '图鉴与新手教程';
    const hSub = document.createElement('div');
    hSub.className = 'ng-guide-subtitle';
    hSub.textContent = '我方单位 · 敌方单位 · 中立单位 · 天赋构筑 · 新手教程（数值与配置实时同步）';
    titleWrap.append(hTitle, hSub);
    const closeX = document.createElement('button');
    closeX.className = 'ng-guide-close-x';
    closeX.textContent = '×';
    closeX.setAttribute('aria-label', '关闭说明');
    closeX.addEventListener('click', () => this.callbacks.onCloseGuide());
    header.append(titleWrap, closeX);

    this.guideTabBar = document.createElement('div');
    this.guideTabBar.className = 'ng-guide-tabs';
    for (const tab of this.guideTabs) {
      const btn = document.createElement('button');
      btn.className = 'ng-guide-tab';
      btn.dataset.guideTab = tab.id;
      btn.textContent = tab.label;
      btn.addEventListener('click', () => this.setGuideTab(tab.id));
      this.guideTabBtns.set(tab.id, btn);
      this.guideTabBar.appendChild(btn);
    }

    this.guideBody = document.createElement('div');
    this.guideBody.className = 'ng-guide-body';

    const footer = document.createElement('div');
    footer.className = 'ng-guide-footer';
    const fHint = document.createElement('span');
    fHint.className = 'ng-label';
    fHint.textContent = '按 Esc 或点击右侧按钮关闭（战斗中打开已自动暂停）';
    const closeMain = document.createElement('button');
    closeMain.className = 'ng-btn-primary ng-guide-close-primary';
    closeMain.textContent = '关闭说明';
    closeMain.addEventListener('click', () => this.callbacks.onCloseGuide());
    footer.append(fHint, closeMain);

    guidePanel.append(header, this.guideTabBar, this.guideBody, footer);
    this.guideOverlay.appendChild(guidePanel);
    this.root.appendChild(this.guideOverlay);

    this.talentOverlay = document.createElement('div');
    this.talentOverlay.className = 'ng-overlay ng-talent-overlay';
    this.talentOverlay.style.display = 'none';
    const talentPanel = document.createElement('div');
    talentPanel.className = 'ng-talent-panel';
    talentPanel.setAttribute('role', 'dialog');
    talentPanel.setAttribute('aria-modal', 'true');
    talentPanel.setAttribute('aria-label', '战术天赋三选一');
    const tTitle = document.createElement('div');
    tTitle.className = 'ng-talent-title';
    tTitle.textContent = '战术天赋 · 三选一';
    const tSub = document.createElement('div');
    tSub.className = 'ng-talent-subtitle';
    tSub.textContent =
      'Boss 段突破奖励 · 点击卡片或按数字键 1 / 2 / 3 选择（选卡期间战斗世界已冻结）';
    this.talentCardsWrap = document.createElement('div');
    this.talentCardsWrap.className = 'ng-talent-cards';
    talentPanel.append(tTitle, tSub, this.talentCardsWrap);
    this.talentOverlay.appendChild(talentPanel);
    this.root.appendChild(this.talentOverlay);
  }

  hideTalentPicker(): void {
    this.talentPickerSig = '';
    this.talentOverlay.style.display = 'none';
  }

  syncTalentPicker(world: World): void {
    const ids = world.pendingTalentChoices;
    if (ids.length === 0) {
      this.hideTalentPicker();
      return;
    }
    const sig = ids.map((id) => `${id}:${(world.talentStacks[id] ?? 0) + 1}`).join('|');
    if (sig === this.talentPickerSig) return;
    this.talentPickerSig = sig;
    this.talentCardsWrap.replaceChildren();

    ids.forEach((id, idx) => {
      const def = getTalentDef(id);
      const rar = RARITY_META[def.rarity];
      const curLv = world.talentStacks[id] ?? 0;
      const nextLv = curLv + 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ng-talent-card ng-talent-rarity-${def.rarity}`;
      btn.dataset.talentId = id;
      btn.dataset.talentIndex = String(idx);
      btn.style.borderColor = rar.color;

      const top = document.createElement('div');
      top.className = 'ng-talent-card-top';
      const rarPill = document.createElement('span');
      rarPill.className = 'ng-talent-rarity-pill';
      rarPill.style.background = rar.color;
      rarPill.textContent = rar.label;
      const tagSpan = document.createElement('span');
      tagSpan.className = 'ng-talent-tag';
      tagSpan.textContent = TAG_LABEL[def.tag];
      const keyBadge = document.createElement('span');
      keyBadge.className = 'ng-talent-key';
      keyBadge.textContent = `[${idx + 1}]`;
      top.append(rarPill, tagSpan, keyBadge);

      const title = document.createElement('div');
      title.className = 'ng-talent-card-title';
      title.textContent = def.name;

      const lvLine = document.createElement('div');
      lvLine.className = 'ng-talent-card-lv';
      lvLine.style.color = def.color;
      lvLine.textContent =
        def.maxStacks >= 999
          ? '补给卡 · 不限次数'
          : curLv > 0
            ? `已拥有 Lv.${curLv} → 升级至 Lv.${nextLv}（上限 ${def.maxStacks} 层）`
            : `新能力 · Lv.1 / 上限 ${def.maxStacks} 层`;

      const desc = document.createElement('div');
      desc.className = 'ng-talent-card-desc';
      desc.textContent = describeTalent(id, nextLv, world.talentBalance);

      btn.append(top, title, lvLine, desc);
      btn.addEventListener('click', () => this.callbacks.onChooseTalent(id));
      this.talentCardsWrap.appendChild(btn);
    });

    this.talentOverlay.style.display = 'flex';
  }

  private syncTalentSideWidgets(world: World): void {
    const maxS = effectiveShieldMax(world);
    if (maxS > 0) {
      this.shieldBox.style.display = 'block';
      const ratio = Math.max(0, Math.min(1, world.blueShield / Math.max(1, maxS)));
      this.shieldFill.style.width = `${(ratio * 100).toFixed(1)}%`;
      this.shieldText.textContent = `能量护盾 ${Math.ceil(world.blueShield)}/${Math.round(maxS)}`;
    } else {
      this.shieldBox.style.display = 'none';
    }

    const entries = Object.entries(world.talentStacks).filter(
      ([id, lv]) => lv > 0 && id !== 'supply',
    );
    const sig = entries.map(([id, lv]) => `${id}:${lv}`).join('|');
    if (sig !== this.talentChipsSig) {
      this.talentChipsSig = sig;
      this.talentChipsRow.replaceChildren();
      for (const [id, lv] of entries) {
        const def = getTalentDef(id);
        const chip = document.createElement('span');
        chip.className = 'ng-talent-chip';
        chip.style.borderColor = def.color;
        chip.style.color = '#1e293b';
        chip.textContent = `${def.short} Lv.${lv}`;
        chip.title = `${def.name}（Lv.${lv}）\n${describeTalent(id, lv, world.talentBalance)}`;
        this.talentChipsRow.appendChild(chip);
      }
    }
    this.talentChipsRow.style.display = entries.length > 0 ? 'flex' : 'none';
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
      recover: '恢复',
    };
    const b0 = world.bosses[0];
    const bossStateLabel = (b: World['bosses'][number]) =>
      b.state === 'recover' ? (b.hasActed ? '虚弱!' : '准备中') : (stateMap[b.state] ?? b.state);
    const anyExposed = world.bosses.some((b) => b.state === 'recover' && b.hasActed);
    this.bossEl.textContent = b0
      ? world.bosses.length >= 2
        ? `${anyExposed ? '双 Boss·虚弱窗口' : '双 Boss'} · ${Math.ceil(bossHp)}`
        : `${bossStateLabel(b0)} / ${Math.ceil(bossHp)}`
      : '已清空';

    this.syncTalentSideWidgets(world);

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

  setGuideOpen(open: boolean): void {
    this.guideOverlay.style.display = open ? 'flex' : 'none';
    if (open) this.renderGuideBody();
  }

  private setGuideTab(id: GuideTabId): void {
    this.activeGuideTab = id;
    this.renderGuideBody();
    this.guideBody.scrollTop = 0;
  }

  private renderGuideBody(): void {
    for (const [id, btn] of this.guideTabBtns) {
      btn.classList.toggle('active', id === this.activeGuideTab);
    }
    const tab = this.guideTabs.find((x) => x.id === this.activeGuideTab) ?? this.guideTabs[0];
    this.guideBody.textContent = '';
    if (!tab) return;

    const intro = document.createElement('div');
    intro.className = 'ng-guide-intro';
    intro.textContent = tab.intro;
    const grid = document.createElement('div');
    grid.className = 'ng-guide-grid';

    for (const entry of tab.entries) {
      const card = document.createElement('div');
      card.className = 'ng-guide-item';
      card.dataset.guideEntry = entry.id;

      const head = document.createElement('div');
      head.className = 'ng-guide-item-head';
      const badge = document.createElement('span');
      badge.className = 'ng-guide-badge';
      badge.style.background = entry.badge.bg;
      badge.style.borderRadius = entry.badge.shape === 'round' ? '50%' : '9px';
      badge.textContent = entry.badge.text;
      const titleBox = document.createElement('div');
      titleBox.className = 'ng-guide-item-titlebox';
      const title = document.createElement('div');
      title.className = 'ng-guide-item-title';
      title.textContent = entry.title;
      titleBox.appendChild(title);
      if (entry.subtitle) {
        const sub = document.createElement('div');
        sub.className = 'ng-guide-item-sub';
        sub.textContent = entry.subtitle;
        titleBox.appendChild(sub);
      }
      head.append(badge, titleBox);

      const ul = document.createElement('ul');
      ul.className = 'ng-guide-bullets';
      for (const b of entry.bullets) {
        const li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      }

      card.append(head, ul);
      if (entry.tip) {
        const tip = document.createElement('div');
        tip.className = 'ng-guide-tip';
        const strong = document.createElement('strong');
        strong.textContent = '实战要点：';
        tip.append(strong, document.createTextNode(entry.tip));
        card.appendChild(tip);
      }
      grid.appendChild(card);
    }
    this.guideBody.append(intro, grid);
  }

  dispose(): void {
    this.root.remove();
  }
}
