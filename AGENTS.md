# AGENTS.md — AI 协作者与维护者工作宪法

本文件约束在本仓库内工作的 AI 编码 Agent（Kimi Code、Codex、Claude 等）及贡献者。开始任何任务前先读本文件；涉及玩法改动再读 `docs/design.md` 与 `docs/balance.md`；涉及模块边界改动再读 `docs/architecture.md`。

## 1. 项目一句话与技术栈

《数字门军团》（`number-gate-legion`）：Three.js 3D「数字门」跑酷射击开源网页游戏。

- 语言与运行时：TypeScript（`strict: true`），Node.js >= 22，包管理器只用 **npm**（不混用 pnpm/yarn，提交 `package-lock.json`）。
- 核心库：Three.js + Vite；测试用 Vitest；静态检查与格式化统一用 **Biome**（`biome.json` 为配置源，不另引入 ESLint/Prettier）。

## 2. 常用命令

以下命令在脚手架落地后可用（如尚未安装依赖先执行 `npm install` / `npm ci`）：

| 命令 | 用途 |
|---|---|
| `npm run dev` | Vite 本地开发服务器 |
| `npm run build` | `tsc --noEmit` 类型检查 + Vite 生产构建（注意 `base` 路径） |
| `npm run preview` | 预览生产构建 |
| `npm run test` | Vitest 无头运行全部测试（CI 使用，不带 watch） |
| `npm run sim` | 运行 `scripts/sim-balance.ts` 无头数值平衡仿真 |
| `npm run lint` | `biome check .`（检查 lint + format） |
| `npm run format` | `biome format --write .`（或按 package.json 脚本定义执行修复） |

**完成任何代码修改前必须通过**：`npm run lint && npm run test && npm run build`。

## 3. 目录速查

- `src/config/`：所有数值与关卡曲线的唯一真相源（`balance.ts` 战斗与上限参数、`levels.ts` 的 `LEVEL_CURVE` 关卡增长与门池配置、`talents.ts` 的 `TALENT_BALANCE` 天赋数值与 `TALENT_DEFS` 卡池及 `describeTalent` 文案函数；具体关卡由 `src/sim/levelGen.ts` 按曲线生成）。**禁止在系统代码里写死魔法数值**（平衡相关的伤害、半径、速度、冷却、血量一律读配置）。
- `src/sim/`：纯 TypeScript 确定性模拟层。**严禁 `import 'three'`、严禁访问 `window`/`document`/`localStorage`**，随机数只能用 `src/sim/rng.ts` 中可注入种子的 PRNG（严禁裸调 `Math.random()`）。
  - 子模块速查：`levelGen.ts`（六主题/四类段关卡与无尽段生成器、预算守恒公式、Boss 组合黑名单 `pickSecondBossKind` 与血量软校准 `adaptBossHp`）、`systems/squad.ts`（兵种复合桶守恒合成与预算刷兵）、`systems/combat.ts`（蓝箭四弹种与近战）、`systems/enemyShots.ts`（投矛兵红矛投射物，可被石柱阻挡）、`systems/hazards.ts`（火带矩形/warmup 固定伤害、冰面与落石区域、同帧并集伤害去重与覆盖率上限）、`systems/boss.ts`（五类 Boss FSM、双 Boss 高压互斥令牌、`hasActed` 虚弱标记与增援）、`systems/segments.ts`（四类段状态机、无尽段推进与清 Boss 段发三选一）、`systems/talents.ts`（天赋抽卡/选择、修正器计算、护盾回复与狂热计时）、`systems/blueDamage.ts`（统一蓝兵减伤与护盾承伤入口，任何扣蓝血都必须走这里）；`World.ensureSegmentPlan` 负责无尽段计划惰性扩展。无尽随机种子与本地存档只能在 `src/ui/progress.ts` 或 `src/game.ts` 生成后注入。
- `src/render/`：Three.js 场景与 `InstancedMesh` 渲染、粒子/尸体等纯视觉池（视觉对象不得反向决定逻辑命中结果）。
- `src/ui/`：DOM 界面与 HUD（`hud.ts` 含五页签图鉴弹窗与天赋三选一弹窗，`guideData.ts` 为读取配置插值的图鉴/教程文案纯函数，改玩法机制时须同步更新并经 `tests/guide.test.ts` 验证）；`src/audio/`：Web Audio 合成音效；`src/input.ts`：输入归一化。
- `tests/`：Vitest 测试；`scripts/`：开发辅助脚本（如数值仿真）。
- 详细架构图见 `docs/architecture.md`。

## 4. 不可违反的红线（Hard Rules）

1. **版权与素材红线**：
   - 绝不把仓库外的参考广告视频（`*.mov`）或它的截图复制进仓库、测试快照、README 插图或 `public/`。
   - 不引入商业游戏的模型、贴图、音频、字体、Logo；不使用任何来源不明的“破解版/提取版”资源。
   - 新增任何第三方文件（模型、贴图、音频、字体）时，**必须先确认许可证为 CC0 1.0 或 CC-BY 4.0（字体为 SIL OFL）**，并在同一个 PR 中更新 `CREDITS.md`（名称、作者、来源 URL、许可证链接、本地路径、是否修改）。未登记不得提交。
2. **模拟纯净性**：`src/sim/` 中不得 import 渲染、DOM 或音频代码。表现效果只消费 `SimEvent[]`。
3. **测试要求**：新增或修改 `src/sim/` 逻辑必须配套新增/更新 `tests/` 下的单元测试；修复 bug 要先写一个能复现该 bug 的失败测试再修。
4. **文档同步（SSOT 原则）**：
   - 改动用户可感知的玩法、手感、界面、关卡或修复影响体验的 bug → 在 `CHANGELOG.md` 的 `[Unreleased]` 对应分类（Added/Changed/Fixed/Removed）写一条简明条目。纯内部重构、格式化、CI 调整不必写入。
   - 改动玩法规则 → 同步更新 `docs/design.md`；改数值公式 → 同步更新 `docs/balance.md`（参数值本身只以 `src/config/` 为准，不在文档里维护第二份手抄表）。
   - 改动命令、目录结构或本工作流规则 → 同步更新 `AGENTS.md`。
5. **不夸大完成度**：未实际运行并通过的检查/构建/游戏流程，不得在回复、PR 描述或文档里声称“已验证通过”。游戏功能交付前要在浏览器里实际打开跑通核心流程（可用浏览器自动化工具），不能只验证能编译。

## 5. Git 与 GitHub 工作流（标准 GitHub Flow）

- 默认分支为 `main`，保持可随时构建与发布。除初始建仓提交外，所有改动走短生命周期分支 + Pull Request。
- 分支命名：`<type>/<简短英文描述>`，例如 `feat/archer-squad`、`feat/number-gates`、`fix/boss-slam-target`、`docs/design-update`、`chore/ci-setup`、`perf/instanced-crowd`。
- Commit 信息遵循 Conventional Commits（type 英文、冒号后可用中文描述）：
  - `feat:` 新功能 · `fix:` 缺陷修复 · `docs:` 纯文档 · `refactor:` 不改变行为的重构 · `test:` 测试 · `perf:` 性能 · `chore:` 构建/依赖/仓库杂务 · `assets:` 新增或替换素材（同时必有 CREDITS 变更）。
- 提 PR 时使用 `.github/PULL_REQUEST_TEMPLATE.md` 模板；CI（lint、test、build）必须全绿才能合并；合并方式使用 **Squash and Merge**，PR 标题遵循 Conventional Commits。
- 不执行 `git push --force` 到 `main`；不擅自执行 `git reset --hard`、丢弃用户未提交改动等破坏性操作；用户没要求时不擅自推送远端或创建公开仓库。
- 版本号遵循 SemVer：开发期 `0.x.y`（新里程碑 bump minor，修 bug/小调整 bump patch），首个完整正式版 `1.0.0`；发版时把 `CHANGELOG.md` 的 `[Unreleased]` 归档为 `## [x.y.z] - YYYY-MM-DD` 并打 tag `vX.Y.Z`。

## 6. 给 AI Agent 的执行建议

- 改代码前先读目标文件及其相邻实现，匹配现有命名与代码风格；注释少写废话，只写非直觉的数值/算法原因。
- 涉及 Three.js 类型或 API 时先确认当前安装版本，不凭旧记忆写已废弃 API。
- 大任务拆小步提交到当前工作分支；每完成一块就跑对应测试，不要在最后一次性调试整堆问题。
