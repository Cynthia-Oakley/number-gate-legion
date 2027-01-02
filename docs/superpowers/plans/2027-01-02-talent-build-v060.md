# Talent Build & Survival (v0.6.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native inline execution approved by user).

**Goal:** 实现局内三选一天赋构筑（18 张卡，含攻速/护盾/移速/回血/减伤等生存机动维度）与战斗特效反馈，发版 v0.6.0 并部署上线。

**Architecture:** 配置与文案纯函数在 `src/config/talents.ts`；纯逻辑在 `src/sim/systems/talents.ts`（抽卡、层数、修正器缓存、护盾回复/破盾、狂热计时）与 `blueDamage.ts`（统一蓝兵承伤入口），`World` 暴露 `pendingTalentChoices` / `chooseTalent`；DOM 弹窗在 `src/ui/hud.ts` 与 `src/game.ts` 接线，特效在 `GameRenderer` 与 `sound.ts` 消费 `SimEvent`。

**Tech Stack:** TypeScript strict、Three.js、Vitest、Biome、npm。

**Spec:** `docs/superpowers/specs/2027-01-02-talent-build-and-survival-design.md`

## Global Constraints

- `src/sim/` 严禁 import `three`、DOM 或裸调 `Math.random()`（用 `world.rng()`）。
- 所有数值进 `src/config/talents.ts`（`TALENT_BALANCE` / `TALENT_DEFS`）或现有 `balance.ts`/`levels.ts`，系统代码不写死平衡参数。
- TDD：每块先写失败测试跑 RED 再实现 GREEN；小步 commit。
- 分支 `feat/talent-build-v060`，Squash Merge，tag/release `v0.6.0`，版本号 `package.json` 改 `0.6.0`。

## Review Focus

1. `damageBlue` 统一替换全部 6 处扣血点，别漏 `enemyShots.ts` 红矛或 `combat.ts` 近战（grep `bhp[` 复查）。
2. `pendingTalentChoices` 非空时 `world.tick` 早退冻结，无头 bot 必须在循环里先 `chooseTalent` 防死锁；UI `R` 重开必须 `hideTalentPicker()`。
3. 护盾破盾震波触发用「上一帧盾 >0 本帧扣到 0」沿触发，且在 `applyShieldPulse` 内压紧红兵数组时不能改乱后续索引（统一收集 dead 标记后一次 `compactReds`）。
4. 扇形/额外箭受 `arrow.maxActive` 限制时先保证正中主箭流发射，避免高攻速下斜箭挤掉主箭。
5. `compactBlues` 之后本 tick 的 `blueShield` 索引无关（团队池无按兵索引），不碰 `bhp` 对齐逻辑。

---

### Task 1: 配置 `src/config/talents.ts`、类型扩展与抽卡/修正器核心
- Files: Create `src/config/talents.ts`、`src/sim/systems/talents.ts`、`src/sim/systems/blueDamage.ts`；Modify `src/sim/types.ts`、`src/sim/world.ts`；Test: `tests/talents.test.ts`。
- 先写测试覆盖 Spec 3.1–3.4（触发、冻结、chooseTalent、抽卡规则、18 卡效果逐项验证）→ RED → 实现 → GREEN → commit。

### Task 2: 接入统一承伤、战斗弹道与触发特效、segments 发天赋
- Files: Modify `boss.ts`、`hazards.ts`、`enemyShots.ts`、`combat.ts`、`movement.ts`、`segments.ts`、`types.ts`（SimEvent）→ 跑 Task 1 与现有 sim 测试至 GREEN → commit。

### Task 3: 渲染与音效（暴击跳字池、闪电折线池、爆炸/护盾环、脚下护盾盘、音效事件）
- Files: Modify `src/render/GameRenderer.ts`、`src/audio/sound.ts` → `npm run build` 与现有测试 GREEN → commit。

### Task 4: HUD 三选一弹窗、键盘 1/2/3 守卫、已拿天赋 chips、图鉴第 5 页签「天赋构筑」
- Files: Modify `src/ui/hud.ts`、`src/game.ts`、`src/ui/styles.css`、`src/ui/guideData.ts`；Test: `tests/guide.test.ts`、`tests/talent-ui-guard.test.ts`（键盘选择守卫纯逻辑）→ GREEN → commit。

### Task 5: AI 自动选卡、30 seeds 仿真配平与胜率/TTK 阈值更新
- Files: Modify `src/sim/ai.ts`（`pickBotTalent`、无头循环消费 pending）、`scripts/sim-balance.ts`（输出选卡次数均值）；跑 `npm run sim -- --seeds 30` 调参并更新 `tests/balance-sim.test.ts` → 全量 `lint/test/build/check:credits` → commit。

### Task 6: 文档/CHANGELOG/版本 0.6.0、PR、CI、Release、Pages 上线与线上浏览器验收
- 同步 `CHANGELOG.md`（归档 0.6.0，2027-01-02）、README、design、balance、architecture、AGENTS；真实浏览器验证三选一 UI（真实鼠标点击卡片与数字键 1/2/3、冻结、重开清理、图鉴 5 页签）并截图检查；合并发布并线上隔离上下文复验。
