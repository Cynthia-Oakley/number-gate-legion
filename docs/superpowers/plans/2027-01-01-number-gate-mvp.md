# 数字门军团 MVP（数值闭环与可玩首关）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `number-gate-legion` 仓库中实现一个可在浏览器完整游玩的「数字门」3D 小游戏：基础几何体小人横移吃数字门扩军、直线箭雨拆石柱清红兵、躲锤击杀 3 波大锤 Boss 获胜、全灭失败并重开，附带可验证数值的纯逻辑仿真与数值监控面板。

**Architecture:** 纯 TypeScript 确定性模拟层 `src/sim/`（固定步长 1/60s、可注入 seed PRNG、TypedArray + swap/压缩回收实体池、零 Three.js/DOM 依赖）与 Three.js `InstancedMesh` 渲染层 `src/render/` 彻底分离；离散 `SimEvent[]` 驱动特效与 Web Audio 合成音效。所有平衡参数集中于 `src/config/`。

**Tech Stack:** Three.js + TypeScript (`strict: true`) + Vite + Vitest + Biome + tsx；Node.js >= 22，npm。

**Spec:** `docs/design.md`（主规范，已批准；数值公式见 `docs/balance.md`，架构约束见 `docs/architecture.md`）。计划读者必须同时阅读这三份文档。

## Global Constraints

- 代码许可证 MIT（版权人 `Cynthia-Oakley`）；第三方素材只用 CC0 1.0 或 CC-BY 4.0（字体 SIL OFL）。**首版零外部模型/贴图/音频/字体文件**：角色全部用 Three.js 基础几何体拼装，水墨山水用 Canvas 2D 程序化生成，音效全部用 Web Audio API 合成，文字调用系统字体栈。
- 参考视频（`*.mov`）及截图**永不进入仓库**；`.gitignore` 已含 `*.mov`、`node_modules/`、`dist/`。
- 包管理器只用 **npm**（提交 `package-lock.json`），Node >= 22；TypeScript `strict: true`。
- 检查与格式化统一用 **Biome**，不引入 ESLint / Prettier。lint 脚本同时保证生成文件/外部目录规则正确。
- `src/sim/` **严禁 `import 'three'`、严禁访问 `window`/`document`/`localStorage`**；随机数只能用 `src/sim/rng.ts` 的可注入 seed PRNG（禁裸调 `Math.random()`）。
- 所有平衡相关数值（伤害、半径、速度、冷却、血量、门数值、波次阈值、池上限）一律来自 `src/config/`，禁止在逻辑代码中写死魔法数字。
- 完成每个代码任务的判定线：`npm run lint && npm run test && npm run build` 全部通过。
- GitHub 仓库：`Cynthia-Oakley/number-gate-legion`（Public，`gh` 已登录 `Cynthia-Oakley`）。除 Task 1 初始建仓外，所有任务在短分支开发 → 推分支 → `gh pr create` → CI（`check` job）通过 → `gh pr merge --squash`（或 `--auto --squash`）。
- Conventional Commits：`feat:` / `fix:` / `docs:` / `test:` / `chore:` / `refactor:` / `perf:`。每个涉及可见行为的分支在 PR 合并前同步 `CHANGELOG.md` 的 `[Unreleased]`。

## Review Focus

以下 5 类是规范暗含但常规功能测试最容易漏掉的输入/边界情形，每条都已把对应测试钉进所属 Task 的步骤中：

1. **指针拖出画布边界 / 触屏多指触控 / 切后台回来产生超大 delta**：锚点必须被钳在桥面边界 `X ∈ [-7, 7]`、`Z ∈ [0, maxAnchorZ]` 内，时间步 accumulator 限补帧数，绝不出现 NaN 坐标或“穿墙飞出桥外”（测试：Task 2 锚点边界钳制、Task 6 输入清理与 clamp、切后台 cap）。
2. **门运算边界（负数、`×0`、乘方取整、超过 `MAX_BLUE` 上限、门被多兵同一 tick 同时踩中）**：乘除向下取整、加兵上限截断不溢出 `MAX_BLUE`、单个门牌只能被触发一次绝不重复加兵（测试：Task 2 门单元测试，含一 tick 两名蓝兵同时重叠同一扇门）。
3. **在途箭矢引用已死亡/已压缩位移的红兵**：箭矢不追踪目标、不持有池下标引用，预约释放必须按唯一 uid 幂等执行——原目标死亡后其余箭过期回收不会把 `incomingReservations` 扣成负数或泄漏新值（测试：Task 3 预约幂等与目标先死测试）。
4. **Boss 在 `windup` 期间玩家跑出红圈、又在红圈结算前一刻跑回圈内 / Boss 前摇被打死**：落点在 windup 第 1 帧锁定后绝不变；在 windup 期间 Boss 死亡应取消该次未落地的锤击（红圈立即消失、不结算伤害），避免死后锤子凭空杀人（测试：Task 4 Boss 状态机取消锤击测试 + Task 6 渲染层对未出现 `slam` 事件的消失红圈处理）。
5. **蓝兵人数为 0 的同 tick 跨阶段交互（最后一兵同时吃 `+1` 门被加回 vs 被锤死，以及胜利后残余红兵继续攻击尸体）**：系统执行顺序固定且判负/判胜在 tick 末尾统一结算一次，phase 一旦离开 `'playing'`，后续 tick 立即返回不再结算伤害（测试：Task 4 全灭判负幂等与胜利后不再减员测试）。

---

## 文件结构总览

- `package.json` / `tsconfig.json` / `vite.config.ts` / `biome.json` / `index.html`：工程脚手架。
- `.github/workflows/ci.yml`：CI（lint/typecheck/test/build + main 分支部署 GitHub Pages）。
- `scripts/check-credits.mjs`：轻量版权检查（若 `public/assets/` 下有非 `.gitkeep` 文件，检查其文件名是否在 `CREDITS.md` 出现），CI 调用。
- `src/config/balance.ts`：`BalanceConfig` 类型与 `BALANCE` 常量对象（唯一数值源）。
- `src/config/levels.ts`：`GateDef`、`PillarDef`、`MobGroupDef`、`BossSpawnDef`、`LevelConfig` 类型与 `LEVEL_1`。
- `src/sim/rng.ts`：`createRng(seed: number): () => number`（mulberry32）与 `hash01(n: number): number`（无状态确定性哈希，用于槽位抖动）。
- `src/sim/geometry.ts`：2D 线段与圆/AABB 相交、圆与 AABB 推出、视线遮挡纯函数。
- `src/sim/types.ts`：`InputCommand`、`SimEvent`、各状态类型。
- `src/sim/world.ts`：`World` 类（实体池、生命周期、统计计数器、`tick(dt, input)` 主调度、实体添加/清理方法）。
- `src/sim/systems/movement.ts`：阵型槽位计算、锚点移动与边界/石柱约束、士兵跟随与石柱推出。
- `src/sim/systems/gates.ts`：门值纯函数运算与重叠触发。
- `src/sim/systems/combat.ts`：射击索敌与预约、箭矢推进扫掠命中、石柱破拆、近战原子配对。
- `src/sim/systems/boss.ts`：Boss FSM（approach / windup / recover）。
- `src/sim/systems/waves.ts`：波次生成、补给门按波定额投放、清场阈值与胜负面板触发条件。
- `src/render/geometryFactory.ts`：几何拼装（士兵合并 BufferGeometry、Boss Group 几何、锤 pivot）。
- `src/render/inkTexture.ts`：程序化水墨山水 CanvasTexture 生成。
- `src/render/GameRenderer.ts`：Three.js 场景、相机跟随与震屏、`InstancedMesh` 同步、门牌纹理缓存、Boss 动画与红圈、特效池。
- `src/ui/labels.ts`：HTML 投影石柱数字与 Boss 血条。
- `src/ui/hud.ts`：菜单 / HUD 数值面板 / 暂停 / 失败六边形重开 / 胜利结算。
- `src/ui/styles.css`：全部样式（蓝/红高对比、失败灰度 backdrop-filter、水墨卡片风）。
- `src/audio/sound.ts`：Web Audio 合成音效器（限频、连击升调、静音开关）。
- `src/input.ts`：鼠标/触屏相对拖动 + 键盘 WASD/方向键 → `InputCommand`。
- `src/game.ts` / `src/main.ts`：`Game` 控制器（状态机、固定步长循环、重开）与入口组装。
- `scripts/sim-balance.ts`：多种子无头仿真 CLI（打印胜率、耗时、峰值人数与损失来源）。
- `tests/*.test.ts`：Vitest 测试。

---

### Task 1: 仓库脚手架、版权检查脚本、CI 与 GitHub 远端建仓

**Files:**
- Create: `package.json`、`tsconfig.json`、`vite.config.ts`、`biome.json`、`index.html`、`scripts/check-credits.mjs`、`.github/workflows/ci.yml`、`public/assets/.gitkeep`、`src/main.ts`（占位入口，下一任务后替换）
- Modify: `README.md`（补 CI 徽章、更新状态）、`CHANGELOG.md`

**Interfaces:**
- Consumes: 现有 `README.md`、`AGENTS.md`、`.gitignore`、`.github/PULL_REQUEST_TEMPLATE.md`。
- Produces: `npm run dev/build/preview/test/lint/format/typecheck/sim` 脚本约定；Biome 对 `src/sim/**` 不额外限制但由单测+review 守则无 three；CI job 名称固定为 `check`，Pages 部署 job 名为 `deploy`。

- [ ] **Step 1: 编写配置文件与版权检查脚本**

`package.json`（先写固定 scripts，依赖用 npm install 写入实际稳定版本）：
- `"scripts"`: `dev: "vite"`, `typecheck: "tsc --noEmit"`, `build: "tsc --noEmit && vite build"`, `preview: "vite preview"`, `test: "vitest run"`, `lint: "biome check ."`, `format: "biome check --write ."`, `sim: "tsx scripts/sim-balance.ts"`, `check:credits: "node scripts/check-credits.mjs"`。
- 依赖：`three`（dependencies）；`typescript`、`vite`、`vitest`、`@types/three`、`@biomejs/biome`、`tsx`（devDependencies）。
- `"type": "module"`，`"private": true`（开源代码本身由 LICENSE 授权，private 仅防止误 `npm publish`），`"engines": { "node": ">=22" }`。

`tsconfig.json`：`target: "ES2022"`，`module: "ESNext"`，`moduleResolution: "bundler"`，`strict: true`，`noUncheckedIndexedAccess: false`（热循环 TypedArray 访问频繁，关闭此选项避免上百处非空断言噪音，普通对象访问靠严谨编码），`noEmit: true`，`skipLibCheck: true`，`types: []`（Vitest API 一律显式 `import { describe, it, expect } from 'vitest'`），`include: ["src", "tests", "scripts"]`。

`vite.config.ts`：`base` 在 `process.env.GITHUB_ACTIONS === 'true'` 的生产构建为 `'/number-gate-legion/'`，其余为 `'/'`；配置 `test: { environment: 'node', include: ['tests/**/*.test.ts'] }`（Vite config 里需 `/// <reference types="vitest/config" />` 或从 `vitest/config` 导入 `defineConfig`）。

`biome.json`：启用 recommended lint，formatter `indentStyle: "space"`, `indentWidth: 2`, `lineWidth: 100`；`files.includes` 排除 `package-lock.json`、`dist`（用 Biome 当前版本的 includes 否定写法，以安装版本文档为准）。`.github/`、markdown 文件若被 Biome 检查导致格式噪音可在 config 里只 include `src/**/*.ts`、`tests/**/*.ts`、`scripts/**/*.ts`、`*.json`、`*.ts`。

`scripts/check-credits.mjs`：读取 `public/assets/` 下所有非 `.gitkeep` 文件（递归），若存在，检查 `CREDITS.md` 文本中是否包含每个文件的 basename；缺失则打印缺失名单并 `process.exit(1)`，否则输出通过信息并退出 0。

`index.html`：含 `<div id="app"></div>`、`<script type="module" src="/src/main.ts"></script>`，`<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">`。

`src/main.ts`（临时占位）：`document.querySelector('#app')!.textContent = 'number-gate-legion bootstrapping';`。

`.github/workflows/ci.yml`：
- 触发：`pull_request`（所有分支）、`push` 到 `main`、`workflow_dispatch`。
- `permissions`: `contents: read`；顶层或 deploy job 另加 `pages: write`, `id-token: write`（按 job 最小权限分配）。
- `jobs.check`：runs-on `ubuntu-latest`，checkout → `actions/setup-node@v4`（node 22, cache npm）→ `npm ci` → `npm run lint` → `npm run check:credits` → `npm run test` → `npm run build`。build 步骤 `actions/upload-pages-artifact@v3` 仅在 `github.ref == 'refs/heads/main' && github.event_name == 'push'` 时执行（或放在 deploy job 内重新 build with base；在 deploy job 重新 checkout+build 更清晰隔离权限，选此做法）。
- `jobs.deploy`：`needs: check`、`if: github.ref == 'refs/heads/main' && github.event_name == 'push'`、`environment: { name: github-pages }`；执行 npm ci + `npm run build`（CI 环境自动 `GITHUB_ACTIONS=true` 使 `base` 为 `/number-gate-legion/`）+ `actions/configure-pages@v5` + upload-pages-artifact(`path: dist`) + `actions/deploy-pages@v4`。

- [ ] **Step 2: 安装依赖并本地跑通脚手架验证**

Run: `npm install && npm run lint && npm run test && npm run check:credits && npm run build`
Expected: 全绿（Vitest 若无测试文件默认会报 "No test files found"——`package.json` 的 `test` 脚本写 `vitest run --passWithNoTests` 以兼容脚手架阶段，后续测试文件补齐后保持该 flag 也无害）。`dist/index.html` 生成成功。

- [ ] **Step 3: 本地 git 初始化、初始提交并创建 GitHub Public 仓库**

用户已授权建仓与 Public 公开库：
```bash
git init -b main
git add -A
git status   # 确认不含任何 .mov
git commit -m "chore: 初始化工程脚手架、CI 与开源治理文档"
gh repo create number-gate-legion --public --source=. --remote=origin --push
gh api repos/Cynthia-Oakley/number-gate-legion/pages -X POST -f build_type=workflow || true
```
Expected: 本地 `main` 有初始 commit，远端 `https://github.com/Cynthia-Oakley/number-gate-legion` 存在且包含初始提交，GitHub Pages 构建源设为 GitHub Actions（若 POST 报已存在忽略即可，确认 `build_type` 为 `workflow`：`gh api repos/Cynthia-Oakley/number-gate-legion/pages -X PUT -f build_type=workflow`）。

- [ ] **Step 4: 配置 main 分支保护与 Conventional Commits / CHANGELOG 规范确认**

待首次 main push 的 CI 跑完后（`gh run watch` 或稍后 PR 合并时确认），用 `gh api` 给 `main` 加分支保护：要求 status check `check` 通过（strict: false 避免每次追 main 重跑无谓负担），不强制要求他人 approving review（个人开源项目 1 人也可合并自己 PR），禁止 force push。若此时 CI check name 尚未注册导致 422，推迟到第一个 PR CI 通过后再执行并记录。
更新 `README.md` 加 CI 徽章 `[![CI](https://github.com/Cynthia-Oakley/number-gate-legion/actions/workflows/ci.yml/badge.svg)](https://github.com/Cynthia-Oakley/number-gate-legion/actions/workflows/ci.yml)`，状态改为“开发进行中”，提交并推送 main（初始建仓阶段允许，随后立即切 PR 流）。

---

### Task 2: 配置、确定性 RNG、几何数学、阵型移动与数字门系统

**Files:**
- Create: `src/config/balance.ts`、`src/config/levels.ts`（先含完整类型与 `LEVEL_1` 的门、石柱、常驻红兵与初始 Boss 定义；波次增援常量一并定义）、`src/sim/rng.ts`、`src/sim/geometry.ts`、`src/sim/types.ts`、`src/sim/world.ts`、`src/sim/systems/movement.ts`、`src/sim/systems/gates.ts`
- Test: `tests/rng-geometry.test.ts`、`tests/movement-gates.test.ts`

**Interfaces:**
- Consumes: `docs/design.md` 第 5、6.1–6.3 节，`docs/balance.md` 第 5 节。
- Produces（后续 Task 3/4/5/6 全部依赖这些签名，不可随意改名）:
  - `BALANCE`（及 `export type BalanceConfig = typeof BALANCE`）：包含 `design.md`/`balance.md` 参数表所有键（蛇形/camelCase 统一采用 `balance.md` 表格中的 camelCase 子键，见下方规定）。测试或仿真如需改数值用 `structuredClone(BALANCE)` 后改字段传给 `new World(level, seed, config)`。
  - `LEVEL_1: LevelConfig`：
    ```ts
    export interface GateDef { id: number; x: number; z: number; op: 'add' | 'sub' | 'mul'; value: number; color: 'blue' | 'yellow' | 'red' }
    export interface PillarDef { id: number; x: number; z: number; width: number; depth: number; hp: number }
    export interface MobGroupDef { id: number; cx: number; cz: number; count: number; cols: number; spacing: number; activationRange: number }
    export interface WaveSupplyGate { dx: number; dz: number; op: 'add'; value: number } // 相对刷波时玩家锚点的偏移
    export interface LevelConfig {
      name: string;
      initialBlue: number;
      anchorStart: { x: number; z: number };
      bounds: { minX: number; maxX: number; minZ: number; maxAnchorZ: number };
      gates: GateDef[];               // 静态初始门
      pillars: PillarDef[];           // 静态初始石柱
      mobGroups: MobGroupDef[];       // 常驻红兵（含中缝 40 人堵口、左路 3×20 游哨）
      firstBoss: { x: number; z: number; hp: number; escort: number }; // HP=403, escort=35
      maxWaves: number;               // 3
      bossHpBase: number;             // 403
      bossHpGrowth: number;           // 1.25
      waveEscort: [number, number, number]; // [35, 50, 65]
      waveSupplyOffsets: WaveSupplyGate[][]; // 索引 wave-1；波 1: 左右各3个+5；波2: 左右各2个+5与1个+10；波3: 左右各1个+5与2个+10（偏移坐标显式写死不重叠）
    }
    ```
  - `BALANCE` 结构（顶层分组对象，`World` 通过 `config.archer.fireInterval` 等访问）：
    - `archer: { hp: 1, damage: 1, fireInterval: 0.5, range: 38, coneHalfAngleDeg: 14, hitRadius: 0.3 }`
    - `arrow: { speed: 45, maxActive: 4000, poolDamage: 0 }`（`lifetime` 用 `range / arrow.speed` 计算；不写死）
    - `squad: { spacingX: 0.65, spacingZ: 0.6, maxWidth: 9, followSpeed: 14, jitter: 0.15 }`
    - `controls: { moveSpeed: 11, autoAdvance: false, autoAdvanceSpeed: 3.0 }`
    - `collision: { anchorRadius: 1.0, soldierRadius: 0.25 }`
    - `gate: { halfWidth: 1.2, halfDepth: 0.35, overlapPadX: 0.2, overlapPadZ: 0.35 }`
    - `red: { hp: 1, speed: 2.2, activationRange: 45, meleeRange: 0.7, firstHitDelay: 0.4, attackInterval: 0.8, hitRadius: 0.3 }`
    - `boss: { speed: 1.5, slamTriggerDist: 5.0, slamRadius: 4.0, windup: 0.9, recover: 1.4, bodyRadius: 1.5 }`
    - `wave: { clearThreshold: 10, intermission: 1.5 }`
    - `limits: { blue: 1500, red: 3000 }`
  - `createRng(seed: number): () => number`（mulberry32，返回 `[0,1)`）；`hash01(n: number): number`。
  - `geometry.ts`：
    - `segmentCircleT(x0: number, z0: number, x1: number, z1: number, cx: number, cz: number, r: number): number | null`（返回最早交点参数 `t ∈ [0,1]`，起点在圆内返回 `0`）
    - `segmentAabbT(x0: number, z0: number, x1: number, z1: number, minX: number, maxX: number, minZ: number, maxZ: number): number | null`
    - `pushCircleOutOfAabb(cx: number, cz: number, radius: number, minX: number, maxX: number, minZ: number, maxZ: number): { x: number; z: number }`（圆心在外部但半径重叠也推出；圆心在矩形内时沿穿透距离最短的边推出）
  - `types.ts`：
    - `export interface InputCommand { dx: number; dz: number }`（本 tick 期望位移量，世界单位；模拟内部按 `moveSpeed * dt` 限速，允许玩家直接给大 dx 时平滑限速跟上）
    - `export type SimEvent = { type: 'gate'; x: number; z: number; label: string; added: number } | { type: 'shoot'; count: number } | { type: 'mobDie'; x: number; z: number; faction: 'blue' | 'red' } | { type: 'pillarHit'; pillarId: number } | { type: 'pillarBreak'; pillarId: number; x: number; z: number } | { type: 'slam'; x: number; z: number; radius: number; killed: number } | { type: 'bossDie'; x: number; z: number } | { type: 'waveStart'; wave: number } | { type: 'gameOver'; victory: boolean }`
  - `GateState`（world 内运行态，继承 GateDef 加 `alive: boolean`）与 `PillarState`（继承 PillarDef 加 `maxHp: number; alive: boolean`）。
  - `World`（`src/sim/world.ts`）公开字段/方法（后续任务消费）：
    - 构造：`constructor(level?: LevelConfig, seed?: number, config?: BalanceConfig)`（默认 `LEVEL_1`、seed `12345`、`BALANCE` 深拷贝）。
    - 状态：`phase: 'playing' | 'defeat' | 'victory'`, `time: number`, `wave: number`（初始 1）, `waveState: 'active' | 'intermission'`, `waveTimer: number`, `anchorX: number`, `anchorZ: number`, `blueCount: number`, `redCount: number`, `events: SimEvent[]`, `stats: { gateGain: number; meleeLost: number; slamLost: number; redKilled: number; bossDamage: number; pillarDamage: number; peakBlue: number }`。
    - 蓝兵 SoA（长度为 `limits.blue` 的 TypedArray，仅前 `blueCount` 个活跃）：`bx`, `bz`, `bcool`（Float32Array）。
    - 红兵 SoA（前 `redCount` 个活跃）：`rx`, `rz`, `rcool`（近战冷却剩余秒数）, `rhp`（Float32Array 当前 HP，初值 `config.red.hp`）, `ruid`（Int32Array 唯一递增 uid）, `rengaged`（Uint8Array，0 驻守 1 追击）, `rhomeZ`（Float32Array 出生 z，用于区分驻守出生点；`compactReds` 同步压缩 `rhp` 等全部平行数组）。
    - 箭矢 SoA（前 `arrowCount` 个活跃，Task 3 实现字段，本 Task 在 World 中预留声明）：`ax`, `az`, `vx`, `vz`, `age`（Float32Array）, `aresUid`（Int32Array，-1 表示无预约），`arrowCount: number`；以及 `redReservations: Map<number, number>`（红兵 uid → 已预约伤害）、`nextRedUid: number`。
    - `pillars: PillarState[]`、`gates: GateState[]`、`bosses: BossState[]`（BossState 本 Task 定义于 types.ts：`{ id: number; x: number; z: number; hp: number; maxHp: number; wave: number; state: 'approach' | 'windup' | 'recover'; timer: number; lockX: number; lockZ: number }`）。
    - 方法（供 systems 与测试调用）：
      - `spawnBlue(n: number, originX?: number, originZ?: number): number`（实际加入数，钳上限，更新 `stats.peakBlue` 与 `blueCount`，新蓝兵初始位置在 origin 附近或锚点附近）
      - `addGate(def: { x: number; z: number; op: GateState['op']; value: number; color: GateState['color'] }): GateState`（分配新 id 推入 gates 并返回）
      - `spawnRedGroup(cx: number, cz: number, count: number, cols: number, spacing: number, activationRange: number, engaged: boolean): void`（受 `limits.red` 上限保护）
      - `compactBlues(dead: Uint8Array): number`（移除 `dead[i] === 1` 的蓝兵，保持存活兵顺序紧凑，返回死亡数；供各系统统一回收，避免边遍历边 swap）
      - `compactReds(dead: Uint8Array): void`（同时清理这些 uid 对应的 `redReservations` 条目）
      - `removeBossAt(index: number): void`（从 `bosses` 移除，不触发 gameOver，波次逻辑在 waves.ts）
      - `tick(dt: number, input: InputCommand): void`（本 Task 先串联 movement + gates 与全灭判定；Task 3/4 扩展战斗、Boss、波次）
      - `drainEvents(): SimEvent[]`（返回当前 `this.events` 数组内容并将内部队列替换为空数组；**`tick` 开头绝不清空 `events`**——一帧多个 substep 时由主循环在每 tick 后调用 `drainEvents()` 汇总为 `frameEvents`，避免中间 tick 的吃门/击杀事件被冲掉）
  - 测试辅助：`tests/helpers.ts` 导出 `makeTestLevel(overrides?: Partial<LevelConfig>): LevelConfig`（基于 `LEVEL_1` 深拷贝并默认把 `gates/pillars/mobGroups` 置空、`firstBoss` 放到远处高血位置以便单测自行布置，允许覆盖任意字段）和 `makeTestConfig(mutate?: (c: BalanceConfig) => void): BalanceConfig`（`structuredClone(BALANCE)` 后执行可选修改）。Task 2 与本 Task 测试一并创建该文件，后续 Task 3/4 直接复用。

- [ ] **Step 1: 编写失败测试 `tests/rng-geometry.test.ts` 与 `tests/movement-gates.test.ts`**

关键断言（每个写成独立 `it`）：
- RNG 确定性：同 seed 两个 `createRng` 连取 20 次序列完全相同，值域 `[0,1)`；不同 seed 序列不同。
- 几何：`segmentCircleT(0, 0, 10, 0, 5, 0, 1)` 返回约 `0.4`；起点在圆内返回 `0`；不相交返回 `null`。`segmentAabbT(0, 0, 10, 0, 4, 6, -1, 1)` 返回 `0.4`。`pushCircleOutOfAabb` 将 `(-4.5, 0)` 半径 1 与矩形 `[-5, -1, -2, 2]` 重叠圆推出到边界外（推出后圆心到矩形距离 ≥ 半径 - 1e-6）。
- 移动：创建 `World`（小关卡配置可自建精简 LevelConfig 或直接 LEVEL_1 改 anchorStart 到空旷处），`input = { dx: 100, dz: 0 }` 单 tick（dt=1/60）后锚点 X 增量不超过 `moveSpeed * dt + 1e-6`；连续 100 tick 大 dx 后 `anchorX <= bounds.maxX`。
- 门纯函数：导出 `computeGateCount(count: number, op: 'add' | 'sub' | 'mul', value: number, maxBlue: number): number`——`computeGateCount(7, 'mul', 2, 1500) === 14`、`computeGateCount(5, 'add', -3, 1500) === 2`、`computeGateCount(5, 'sub', 9, 1500) === 0`、`computeGateCount(1490, 'add', 99, 1500) === 1500`。
- 门触发与单次销毁：把蓝兵放到一扇 `+5` 门坐标，tick 一次后 `blueCount` 增 5、该 `gate.alive === false`、再 tick 两次 `blueCount` 不再增加（已走开/无重复触发）；**Review Focus #2 测试**：同一 tick 内两名不同蓝兵同时落在一扇门重叠区内，`blueCount` 只加一次 value（10 而非 20）。测试触发前把 `archer.fireInterval` 调大或敌人放远处避免干扰。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/rng-geometry.test.ts tests/movement-gates.test.ts`
Expected: FAIL（模块不存在 / 函数未定义）。

- [ ] **Step 3: 实现配置、RNG、几何、移动与门系统**

- `movement.ts` 细节：
  - 锚点移动：先算期望位移 `dx, dz`，长度上限 `moveSpeed * dt`（超限按比例缩放），加上配置允许时自动前推；加 `anchorX/Z` 后钳到 `level.bounds`（X `[minX,maxX]`、Z `[minZ,maxAnchorZ]`）；然后对每个 `alive` 石柱用 `pushCircleOutOfAabb`（radius = `collision.anchorRadius`）做推出，推出后再钳一次 X 边界防推出桥外。
  - 阵型槽位：用 `hash01` 生成第 i 个槽位的 ±jitter 确定性偏移；方阵按“外圈优先”或按 Z 前后居中对称填充均可，但需满足：列数 `cols = min(ceil(sqrt(count)), floor(maxWidth / spacingX))`（至少 1），使阵型总宽 ≤ `maxWidth`；第 i 个槽位 `(ox, oz)` 围绕中心 `(0,0)` 居中分布（ox 以 0 为中心正负排布，oz 负值在前还是正值在前注意：前方是 +Z，前排应 oz 偏正——把索引靠前的槽位放在 +Z 前排，让离锚点近且靠前的位置先被占）。
  - 蓝兵跟随：每个兵朝 `(anchorX + ox, anchorZ + oz)`（修正后槽位）移动，步长上限 `followSpeed * dt`（超出按比例缩，小于步长直接到点）；再对每根活着石柱用 `pushCircleOutOfAabb`（radius = `collision.soldierRadius`）推出。
- `world.ts` 的 `tick`：本 Task 末尾若 `blueCount <= 0` 则置 `phase = 'defeat'` 并 push `{ type: 'gameOver', victory: false }`；若 `phase !== 'playing'` 进入 tick 时立即 return（不推进 `time`，不清除当 tick 前残留事件：`this.events.length = 0` 应放在确认 `phase === 'playing'` 之后、模拟推进之前）。`spawnBlue` 时新兵初始位置在 origin 附近随机小半径偏移（用 `this.rng`）并分散 `bcool` 初值 `rng() * fireInterval`，避免整齐划一同帧发射脉冲。

- [ ] **Step 4: 运行测试与全套检查，全部通过**

Run: `npm run lint && npm run test && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交并开 PR**

分支：`feat/sim-foundation`（从 main 切出）。Conventional Commit `feat: 实现数值配置、几何工具、阵型移动与数字门系统`，推送，`gh pr create`，CI 绿后 squash 合并，本地切回 main 拉最新。

---

### Task 3: 战斗系统（索敌预约、直线箭矢扫掠命中、石柱破拆、近战原子配对）

**Files:**
- Create: `src/sim/systems/combat.ts`
- Modify: `src/sim/world.ts`（在 `tick` 中接入 `updateCombat(dt)`，顺序为：移动 → 门触发 → 蓝兵射击 → 箭矢推进命中 → 近战配对 → 清理统计与全灭检查）、`src/config/balance.ts`（如需补 `red` 相关小参数）
- Test: `tests/combat.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `World` 字段、`compactBlues`/`compactReds`、`geometry.ts`、`SimEvent`。
- Produces:
  - `export function updateCombat(dt: number, world: World): void`（内部按序调用并导出以下纯/半纯函数以便单测）：
    - `updateBlueShooting(dt: number, world: World): void`
    - `updateArrows(dt: number, world: World): void`
    - `updateMelee(dt: number, world: World): void`
  - 箭矢移除使用 `compactArrows(deadArrowFlags: Uint8Array)`（在 `world.ts` 新增该方法，回收时对 `aresUid[i] >= 0` 的项调用 `releaseRedReservation(uid)`；并在 `world.ts` 提供 `releaseRedReservation(uid: number): void`：从 `redReservations` Map 读值，存在则减 `config.archer.damage` 或归零删除，不存在则直接 no-op——配合 `compactReds` 删除死亡 uid 的 Map 项，实现完全幂等 O(1) 释放）。`updateArrows` 内统一先标记 `deadArrow[i]=1` 最后一次性 compact，避免下标错位。

- [ ] **Step 1: 编写失败测试 `tests/combat.test.ts`**

测试用自建空旷小 LevelConfig（`gates: []`、`pillars: []`、`mobGroups: []`、`firstBoss` 放很远并设 hp=1 后由测试控制，或在 World 支持 `bosses` 置空方便测试——允许测试直接构造后清空 `world.bosses.length = 0` 与把 `level` 精简）：
1. **索敌锥角与射程**：射手在 `(0,0)` 正前方为 +Z，距离 10 的正前方红兵 `(0, +10)` → 0.6s 内被射死；同样距离放在正后方 `(0, -10)` → 0.6s 内红兵存活且 `arrowCount === 0`（锥角外停射不放空箭）。
2. **预约防过杀（核心数值反假货）**：放 20 个蓝兵在 `x ∈ [-2,2]`、正前方 10 单位放 10 只 1 血红兵，用密集排列（红兵间距 1.2 确保都在 ±14° 锥内）模拟 0.6s：断言击杀数明显大于“无预约全打第一只”的 1–3 只（例如 `redKilled >= 6`），且场上所有红兵 uid 的 `redReservations.get(uid)` 若有值必 `>= 0`，`redReservations` 中不含任何已死红兵 uid（size 与存活被预约数一致，可断言所有 map key 都在当前 `ruid` 集合内）。
3. **直线不追踪与预约幂等（Review Focus #3）**：让蓝兵锁定一只远处红兵发出箭后，立刻用测试辅助杀死该目标红兵（compactReds 清掉预约），手动把其它位置的红兵挪到箭飞行直线上 → 箭撞上直线上的新目标时新目标扣血死亡，且全场 `redReservations` 无任何负值/NaN；跑 200 tick 后所有过期箭回收、`arrowCount === 0`。
4. **石柱挡箭与破柱**：左石柱 hp=3 在 `(0, 6)`、其正后方 `(0, 12)` 有一只红兵，蓝兵在 `(0,0)`：柱未碎时红兵存活且石柱 HP 从 3 降到 0；HP 归零当 tick `pillar.alive === false` 且收到 `pillarBreak` 事件；再射穿柱位后红兵随后被击杀。
5. **近战原子配对与首击延迟（严格 1:1）**：
   - 1 蓝 vs 1 红贴脸（距离 0.3）：在 `t < 0.4s` 前蓝兵不死（首击延迟保护）；推进至 `0.45s` 后两者同时死亡（1 红换 1 蓝，`redCount === 0` 且 `blueCount === 0`，`phase === 'defeat'`）。
   - 1 蓝被 3 红贴身包围（距离均 < 0.5，3 红冷却均就绪）：跑若干 tick，同一波配对结算里**蓝兵只死 1 次、红兵最多死 1 只**（因蓝兵为 1 HP，即该 tick 红兵死亡数恰好为 1，另外 2 只红兵存活）。
   - 5 蓝 vs 3 红贴身同 tick 配对：一次性结算恰好死 3 蓝、3 红（3:3 换命，剩 2 蓝存活）。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/combat.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `combat.ts` 与 `world.ts` 接入**

实现要点（严格按 `docs/design.md` 6.1、6.4 与 `balance.md`）：
- `updateBlueShooting`：遍历 `0..blueCount-1`（用 `bcool[i]` 扣减 dt；无目标时设 `bcool[i] = 0` 让下一 tick 继续检查，有目标开火后设 `bcool[i] = fireInterval`）。候选搜索：红兵（遍历前 `redCount` 个，若 `redReservations.get(ruid) >= red.hp` 跳过；对 Boss/石柱不做预约上限），检查与射手距离 ≤ `range`、与 +Z 夹角 ≤ `coneHalfAngleDeg`（用 `atan2(dx, dz)` 绝对值或向量点积 `dz / dist >= cos(angle)` 判断，点积免三角开销），以及视线不被任何 `alive` 石柱遮挡（`segmentAabbT(x,z,tx,tz, ...)` 若返回 `t` 且目标不是该石柱本身、交点参数严格在 (0, 0.999) 内则视为遮挡跳过）。Boss 候选来自 `world.bosses`（`hitRadius = boss.bodyRadius`）。选欧氏距离平方最小者（同距 tie-break 红兵 > Boss > 石柱）。发射：朝目标中心方向单位向量 × `arrow.speed` 写入 `(vx, vz)`，若是红兵给 `redReservations` 累加 `damage` 并在箭上记 `aresUid = uid`，否则记 `-1`；累计本 tick 发射总数在末尾推一条 `{ type: 'shoot', count }`（count>0 才推）。
- `updateArrows`：每支箭线段 `(x,z) -> (x + vx*dt, z + vz*dt)`，找最小 `t` 交点：红兵圆（`red.hitRadius`）、Boss 圆（`boss.bodyRadius`）、活着石柱 AABB（注意排除“起点在石柱内”的误判——若箭刚从某目标身上附近生成不会重叠石柱，只要 `t` 最小即可）。若命中红兵：`hp -= damage`（在 `rx,rz` 位置扣血；红兵 hp 数组需在 World 补充 `rhp: Float32Array`，初值 `red.hp`，compactReds 一并压缩 `rhp`），`hp <= 0` 标记 `deadRed[i] = 1`、`stats.redKilled++`、推 `mobDie` 事件（注意多只箭同 tick 打同一红兵：若 `deadRed[i]` 已标记则不再重复结算死亡与重复统计 `redKilled`，伤害直接丢弃或顺延给次近目标？规范约定：已标记本 tick 死亡的候选在后续箭检测时视为无效跳过，这样箭能继续飞向次近碰撞目标——实现时对已标记死亡的候选 `continue` 跳过求交，效果自然且公平！）。命中 Boss：`boss.hp -= damage`，`stats.bossDamage += damage`（若 Boss 本 tick 已被打死 hp≤0 标记则从数组移除并推 `bossDie`、清场上对该 Boss 的引用，统一在 `updateArrows` 末尾清理 `hp <= 0` 的 Boss）。命中石柱：`pillar.hp -= damage`，`stats.pillarDamage += damage`，推 `pillarHit`，若 `hp <= 0` 且 `alive` 则置 `alive=false` 并推 `pillarBreak`。每条箭命中或寿命到期都标记 `deadArrow`，最后统一 `compactArrows` 释放预约。
- `updateMelee`：先给红兵判定是否处于任一蓝兵 `meleeRange` 内（蓝兵数量大时用简单空间网格把蓝兵投到 `cell = 2.0` 的 Map<number, number[]> 中复用查询，或红兵少时直接扫；为保证 `npm run sim` 快，用预分配网格桶数组避免每帧 new 数组）。对圈内红兵 `rcool[i]` 减 dt（不在圈内的红兵 `rcool[i]` 保持不动）。收集 `rcool[i] <= 0` 的红兵按索引升序处理：找该红兵半径内最近且 `deadBlue[j] !== 1` 的蓝兵 j；找到则 `deadRed[i] = 1`、`deadBlue[j] = 1`、`rcool[i]` 不重要（将死），并推两条 `mobDie` 事件；找不到则不操作。结束后：`stats.meleeLost += 本波死蓝数`，先 `compactReds(deadRed)` 再 `compactBlues(deadBlue)`。

- [ ] **Step 4: 运行全套测试与性能粗测**

Run: `npm run lint && npm run test && npm run build`
Expected: PASS（含 Task 2 全部测试）。额外在测试里放一条性能 sanity：300 蓝兵对 600 红兵模拟 120 tick（2 秒）在 Node 下耗时 `< 1500ms`（宽限阈值防 CI 慢机误报）。

- [ ] **Step 5: 提交并开 PR 合并**

分支 `feat/sim-combat`，commit `feat: 实现预约索敌、直线箭雨、石柱破拆与原子近战`，PR 流程合并进 main。

---

### Task 4: Boss FSM、波次车轮战、补给门投放、胜负结算与数值统计

**Files:**
- Modify: `src/sim/systems/boss.ts`（新建）、`src/sim/systems/waves.ts`（新建）、`src/sim/world.ts`（tick 顺序与状态结算）、`src/config/levels.ts`（确认 `waveSupplyOffsets` 具体坐标无重叠）
- Test: `tests/boss-waves.test.ts`

**Interfaces:**
- Consumes: Task 2/3 的 `World`、`spawnBlue`、`spawnRedGroup`、`addGate`、`compactBlues`、`removeBossAt`。
- Produces:
  - `export function updateBosses(dt: number, world: World): void`（Boss FSM + slam 结算，内部可改蓝兵存活，由 tick 末尾统一 compact/判负，或内部立即 compactBlues 但保证不重复发事件）。
  - `export function updateWaves(dt: number, world: World): void`（波次推进与补给门投放；胜利时设置 `phase = 'victory'`、清零剩余红兵并发 `gameOver`）。
  - `World` 新增 `recentDamage: { time: number; amount: number }[]` 或环形数组及方法 `getRecentDps(windowSeconds?: number): number`（统计最近 3 秒对红兵击杀伤害 + 对 Boss/石柱造成的有效伤害之和除以窗口秒数，供 HUD 数值面板展示“理论 DPS vs 实测 DPS”）；`stats` 字段供结算面板使用（`gateGain`、`meleeLost`、`slamLost`、`peakBlue`）。

- [ ] **Step 1: 编写失败测试 `tests/boss-waves.test.ts`**

1. **FSM 触发与落点锁定（Review Focus #1 关联）**：Boss 与最近蓝兵距离 > 5.0 时保持 `approach` 且向蓝方移动；把蓝兵放到离 Boss 4.0 处，tick 后进入 `windup` 且 `lockX, lockZ` 等于当时蓝方锚点；windup 内把玩家大幅横移 8 单位，`lockX, lockZ` **保持不变**；满 0.9s 后发生 `slam` 事件且位置为 `(lockX, lockZ)`，原锚点处未走出的蓝兵死亡，已横向移出 `slamRadius = 4.0` 外的蓝兵存活；随后进入 `recover` 持续 `1.4s` 后回到 `approach`。
2. **前摇中 Boss 被打死取消锤击（Review Focus #4）**：让 Boss 进入 `windup`，红圈锁在锚点处，随后将 `boss.hp` 设小并补箭打死（或直接调用移除并触发 hp 检查——通过箭雨击杀最真，设置 Boss hp=1 让蓝兵射死），断言 Boss 死亡后不会发出 `slam` 事件、站在原锚点的蓝兵一个不死。实现时 `updateArrows` 击杀 Boss 后直接从 `world.bosses` 移除即自然取消 FSM（只要移除循环倒序遍历 `bosses` 删除即可，修正 Task 3 Boss 删除为倒序或 `removeBossAt` 安全处理，保证测试通过）。
3. **AOE 圈内外判定**：在 `lock` 点周围半径 1.0 放 5 个兵、半径 `slamRadius + 1.5` 放 5 个兵（阵型散布可控：直接测试 tick 前手动覆盖 `bx/bz` 为指定位置，配合 `autoAdvance=false` 且 input `{dx:0,dz:0}`，注意士兵跟随会拉回槽位——所以测试要么把 `followSpeed` 在测试 config 中设小，要么通过 `spawnBlue` 的分布自然验证：测试里临时设 `config.squad.followSpeed = 0` 让蓝兵定在原地不动，便可用 `bx/bz` 精确摆点！）。断言 AOE 结算后仅圈内 5 兵死亡（`slamLost === 5`）。
4. **波次推进与残余溃兵消散**：单波测试中 `maxWaves` 保持 3，杀光第 1 只 Boss 后场上剩 6 只红兵（≤10 阈值）：下一 tick 触发进入 `intermission`（若判据在 waves.update 检查，检查当 tick 或次 tick 均可，测试推进至进入 intermission 的 tick 断言）且这 6 只残余红兵被清除（`redCount === 0`），推进 `1.5s` 后 `wave === 2`、新 Boss HP = `round(403 * 1.25) = 504`、场上出现波 2 补给门。
5. **补给门防刷（不重生）**：记录第 2 波开始投放的补给门数量与 id 列表；把这些补给门全部吃掉（移动到各门位置触发）；再推进 20 秒（期间保持玩家不死且第 2 波 Boss 不杀，或冻结 Boss 伤害）→ 断言场上存活补给门数量 **不增加**，不会无限刷出。
6. **三波胜利与胜利后不再减员（Review Focus #5）**：连续击杀第 1、2、3 波 Boss（测试可直接将 Boss hp 打到 0 并通过 combat 或辅助移除——提供 world 测试便捷或直接 `boss.hp = 0` 后调用更新；规范用“将 `boss.hp` 设为极小让蓝兵箭雨打死”），第 3 波 Boss 死时即使场上还有 20 只活红兵，也**立即进入 `phase === 'victory'`**、剩余红兵清空、发出 `gameOver(victory: true)`；之后再 `tick(1, { dx: 50, dz: 50 })` 20 次，`time`、`blueCount`、`anchorX` 全部不再改变。
7. **全灭判负幂等**：把蓝兵杀到 0，`phase === 'defeat'` 且 `gameOver` 只发一次；后续 tick 不重复发 `gameOver`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/boss-waves.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `boss.ts`、`waves.ts` 并完善 `world.tick` 与统计**

`world.tick(dt, input)` 最终固定执行顺序（必须写进 `world.ts` 注释与 `architecture.md` 对应段落）：
1. `if (this.phase !== 'playing') return;`
2. `this.events.length = 0; this.time += dt;`
3. `movement`（锚点 + 蓝兵跟随）
4. `gates`（门重叠触发加兵）
5. `combat`（蓝兵射击 → 箭矢命中/破柱/Boss 扣血移除 → 近战配对）
6. `bosses`（若 `phase === 'playing'` 且 `blueCount > 0` 更新 Boss FSM；Boss 在 approach/windup/recover 中即使减员到某刻仍有兵才跑）
7. `waves`（检查波次结束 / 间歇计时 / 胜利判定）
8. 统一末尾判负：`if (this.blueCount <= 0 && this.phase === 'playing') { this.phase = 'defeat'; push gameOver(false) }`。
   - 第 7 步胜利优先级说明：若同一 tick 玩家第 3 波 Boss 死光且玩家蓝兵也恰好归零（例如同 tick 被残余红兵换光），规则定为**击杀最终 Boss 胜利优先于全灭失败**（先判胜利：若 `phase === 'victory'` 则不再判 defeat；但前提是第 6 步 Boss AOE 后若 `blueCount === 0` 不提前 return 跳过第 7 步胜利检查——所以第 6 步前 `blueCount <= 0` 跳过的只是 Boss 移动与前摇计时，不跳过 waves 判定；若 Boss 的 slam 把最后蓝兵杀光则玩家已死应先判负。精确规则：**若本 tick 有存活蓝兵参与了 Boss 死亡击杀则胜利有效；简化为确定性规则：Boss slam 结算后若 `blueCount === 0` 立即判 defeat 并置 phase='defeat'，waves 看到 phase 非 playing 直接跳过；若 Boss 是死于第 5 步箭雨而场上还有蓝兵 → 第 7 步判 victory；若第 5 步近战已把蓝兵换光（blueCount===0）则第 7 步也不判 victory（胜利率先结算仅针对“仍有存活蓝兵或纯箭雨击杀”场景）——统一简化为最干净的顺序：第 7 步 waves 判胜利仅当 `blueCount > 0`；第 8 步统一检查 `blueCount <= 0` 判 defeat**。这条规则一句话清晰可测：活着赢下 Boss 算赢，同归于尽算输，不纠结。测试也按“有蓝兵存活时击杀第 3 Boss 立即胜、0 蓝兵时判负”写。）
- `boss.ts`：approach 每步朝锚点移动 `min(dist, speed*dt)`，检查最近蓝兵距离（直接扫 `0..blueCount-1` 找 min dist，蓝兵 <1500 完全够快）≤ `slamTriggerDist` 进入 windup（`timer = windup` 倒计时，`lockX/Z = anchorX/Z`）；windup 原地不动 `timer -= dt` 到 ≤0 执行 slam（遍历蓝兵标记距 `(lockX, lockZ)` ≤ `slamRadius` 者为 dead，统计 killed 并 `stats.slamLost += killed`，`compactBlues`，推 `slam` 事件，切 recover `timer = recover`）；recover `timer -= dt` 到 ≤0 切 approach。
- `waves.ts`：初始波 1 的 Boss 与 35 护卫在 `World` 构造时生成（护卫以 Boss 初始点为中心方阵，`engaged: true`）。波 2/3 Boss 位置 `(clamp(anchorX, -4, 4), anchorZ + 24)`，HP = `Math.round(bossHpBase * bossHpGrowth ** (wave - 1))`，护卫方阵在 Boss 周围生成 `waveEscort[wave - 1]` 只。补给门在每次 Boss 波生成时用 `level.waveSupplyOffsets[wave - 1]` 逐个以 `(anchorX + dx, anchorZ + dz)`（X 钳 `[-6.5, 6.5]`，Z 钳 `[1, maxAnchorZ]`）调用 `addGate({ op, value, color: value >= 10 ? 'blue' : 'blue' })`（+5/+10 都用 blue，若是 value≥99 用 yellow），若目标位置 1.5 内已有 `alive` 门则将该点 X 向内偏移 2.4 再检查一次。补给门只在该波生成函数里调用一次，主循环绝不重复投放。
- `getRecentDps()`：在 `world` 维护固定容量 `512` 的环形缓冲两个平行 Float32Array（`rdTime`, `rdAmt`）及写指针 `rdHead`；每次造成有效伤害（红兵死亡记其承伤 `red.hp`、Boss 每受 1 伤记 1、石柱每受 1 伤记 1）写入；查询时遍历 512 项累加 `time >= now - 3` 的量除以 `3`（前 3 秒除以 `max(time, 0.5)` 归一化更准，或固定除以 3 简单标注“近 3 秒均伤”——固定除以 `Math.min(Math.max(this.time, 0.1), 3)`）。

- [ ] **Step 4: 更新文档并跑全套检查**

在 `docs/architecture.md` 补一段固定的 tick 系统执行顺序（与上面 8 步一致）；`CHANGELOG.md` `[Unreleased] Added` 记录数字门、战斗、Boss 与三波关卡逻辑。
Run: `npm run lint && npm run test && npm run build`

- [ ] **Step 5: 提交并开 PR 合并**

分支 `feat/boss-waves` → PR → CI 绿 → squash 合并。

---

### Task 5: Three.js 渲染层（几何体兵种、InstancedMesh、大锤 Boss 动画、水墨背景、特效池）

**Files:**
- Create: `src/render/geometryFactory.ts`、`src/render/inkTexture.ts`、`src/render/GameRenderer.ts`
- Modify: `package.json`（无需改依赖）、`index.html` 或临时 `src/main.ts`（接入渲染自测画面以便本任务浏览器验收，下一任务替换为正式控制器）
- Test: `tests/render-factory.test.ts`（用 node 环境直接 `new` Three.js `BufferGeometry` 测顶点数/boundingBox，无需 WebGL context！Three 几何体构建在纯 JS 下完全可跑）

**Interfaces:**
- Consumes: `World` 公开只读字段（`blueCount/bx/bz`、`redCount/rx/rz`、`arrowCount/ax/az/vx/vz`、`gates`、`pillars`、`bosses`、`events`、`phase`、`time`）与 `BALANCE`。
- Produces:
  - `createSoldierGeometry(): THREE.BufferGeometry`（合并基础几何体、非索引化、法线计算正确、总高度约 `1.0`、中心在脚下 `y=0`）
  - `createBossRig(): { group: THREE.Group; hammerPivot: THREE.Group; bodyMaterials: THREE.MeshLambertMaterial[] }`（`hammerPivot` 为肩部铰链，旋转 x 表示举锤/砸锤角度）
  - `createInkTexture(seed: number): THREE.CanvasTexture`（注意：此函数在浏览器端用 `document.createElement('canvas')`；Vitest node 环境只测几何与颜色映射纯函数，不测 CanvasTexture）
  - `class GameRenderer`：
    - `constructor(container: HTMLElement)`
    - `readonly renderer: THREE.WebGLRenderer`
    - `render(world: World, dt: number, events: readonly SimEvent[]): void`（消费主循环汇总传入的 `events` 生成特效，同步实例矩阵、Boss Group 与红圈，移动相机；渲染层从不修改 `world.events`）
    - `projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean }`（供 Task 6 HTML 标签投影复用）
    - `resetVisuals(): void`（重开新局前调用：清理场景内所有 Boss Rig、门牌 Group、石柱 flash 状态、尸体与扩散环/粒子活跃状态，下帧根据新 `World` 重建）
    - `resize(): void`
    - `dispose(): void`

- [ ] **Step 1: 编写失败测试 `tests/render-factory.test.ts`**

- `createSoldierGeometry()` 返回 `BufferGeometry`，`getAttribute('position').count > 0` 且为 3 的倍数（非索引三角面），`computeBoundingBox()` 后高度在 `0.8–1.3` 之间、底面 `min.y` 接近 0（`abs(min.y) < 1e-4`）。
- 蓝红士兵材质色配置纯函数或常量导出：`FACTION_COLORS = { blue: 0x1e88ff, red: 0xe53935, gateBlue: ..., gateYellow: 0xffca28 }`，测试断言蓝 != 红且饱和度较高。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/render-factory.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现渲染三件套**

实现要点：
- `geometryFactory.ts`：蓝兵 = 方块躯干（宽0.38 高0.5 深0.28，中心 y=0.25）+ 球体头（半径0.16，y=0.66）+ 细弓（竖长薄盒或半环 Torus 简化用细长方盒宽0.06 高0.45 厚0.06，斜放身前右侧 y=0.45）——合并用 `three/examples/jsm/utils/BufferGeometryUtils.js` 的 `mergeGeometries(parts.map(p => p.toNonIndexed()))`；红兵几何可完全复用同构（或去掉弓加尖锥帽以剪影略区分——同几何换色已足够清晰，给红兵换一个头顶小圆锥帽拼在同一 geometry 中区分剪影即可）。Boss 用普通 Group：放大躯干 Box(2.2, 2.6, 1.4) 紫黑/深紫 `#4a2c6d`、肩甲两个 Box、头 Sphere(0.7)、双持/单持巨型锤（柄 Cylinder 长 3.2、锤头 Box(1.8, 1.3, 1.3) 深灰金属色）挂在 `hammerPivot`（位置在右肩 `(1.3, 2.5, 0)`）下，便于 pivot.rotation.x 摆锤。
- `inkTexture.ts`：离屏 canvas 尺寸 `1024×512`，宣纸米白底 `#eeeae2` + 随机半透明灰黑椭圆晕染底纹 + 5 层由远及近山脊多边形（每层用一组起伏控制点+二次贝塞尔连峰，`globalAlpha` 从 0.12 到 0.55 递增，最远山偏浅灰、最近山浓墨 `#2b2e33` 并带几笔飞白竖痕），`CanvasTexture` 设 `SRGBColorSpace`。左右各铺 2–3 块大平面立于桥两侧远处（X 约 ±35 至 ±70，高 35，朝向桥面内侧或相机），顶部天空背景色用淡宣纸 `#e9e5dc`，加柔和 `THREE.Fog(0xe9e5dc, 70, 190)` 让远山自然融入水墨雾气。
- `GameRenderer.ts`：
  - 石桥：长条 Box（宽 17、长 260、厚 2，顶面 y=0，中心 z=110）米灰 `#c8c4ba`，左右石护栏/边条窄 Box（x=±8.2，顶 y=0.6）`#b5b0a3`；每隔一段距离加横向浅灰砖缝贴条（简单薄平面或纹理）增加前进速度参照感。
  - 蓝兵/红兵 `InstancedMesh`：`MeshLambertMaterial({ color: FACTION_COLORS.blue })`，蓝 cap 1500、红 cap 3000，`frustumCulled = false`（避免大跨度实例包围球误剔除——设置大 boundingSphere 或 `frustumCulled=false`）。每帧遍历前 `blueCount` / `redCount` 写矩阵（位置 `(bx, 0, bz)`，Y 方向加一点走路小跳动 `abs(sin(time*12 + i)) * 0.06`，缩放统一 1），设 `count = activeCount`，`instanceMatrix.needsUpdate = true`。
  - 箭矢：`InstancedMesh`（细长方盒 `0.05 × 0.05 × 0.9`，`MeshBasicMaterial({ color: 0xffffff })`），朝向用 `atan2(vx, vz)` 使 Z 轴对齐速度方向，Y 抬高到 0.45。
  - 门牌：为每个 `alive` 的门维护一个池化 Group（Box 主体 + 正面 Plane 贴 CanvasTexture），CanvasTexture 按 label（`+1`, `+5`, `+10`, `+99` 等）缓存复用，蓝色牌 `#1a8cff` 白字描黑边、黄色牌 `#ffcc22` 黑字；门触发事件到来时在 `(x,z)` 生成一个地面扩散蓝环（RingGeometry，池化 40 个环实例复用，0.35s 内 scale 从 0.5 涨到 3、opacity 从 0.9 降到 0）+ 方牌碎裂几粒小飞块。
  - 石柱：普通 Box mesh 池（尺寸按 pillar.width × height 4.5 × depth 生成，米灰 `#cfc9bc`），材质泛白闪烁用 pillarHit 事件触发 0.06s 提亮（记录 map pillarId→flashTimer）；`!pillar.alive` 时隐藏 mesh 并在收到 `pillarBreak` 事件时生成 12 块小碎石做 0.8s 抛物线飞散 + 灰烟环。门牌与石柱位置变化小，直接每帧同步 `visible` 即可。
  - Boss：维护 `Map<number, BossRig>`（按 `boss.id`），新 boss 出现时创建加入 scene，boss 消失时从 scene 移除并启动一个 4 秒倒地淡出尸体代理（Group rotation.z 倒 90° 后下沉淡出，纯视觉列表管理）。每帧 Boss Group 位置设 `(boss.x, 0, boss.z)`；`approach` 时 `hammerPivot.rotation.x` 平滑回 0.3；`windup` 时抬到 `-2.2`（举起），并在 `(lockX, 0.06, lockZ)` 显示半径为 `slamRadius` 的红圈 Mesh（RingGeometry 内外径比例 + 半透明红圆盘填充，透明度随 timer 接近 0 而增强）；`slam` 后瞬间 `hammerPivot.rotation.x = 0.9` 并在 `recover` 内回稳。**Boss 在 windup 中死亡被移除时，红圈 Mesh 显隐由“当前是否存在 state==='windup' 的 boss 决定”每帧重算**（Review Focus #4：绝不留着死人红圈）。
  - 特效池：统一预分配粒子 Mesh 数组（如 300 个小立方体 `InstancedMesh` 粒子系统，存 `px,py,pz,vx,vy,vz,life,maxLife,color` TypedArray + `InstancedMesh.setColorAt`），`mobDie` 红兵死生成 5–8 粒白色/浅红爆裂小方块向外上方飞溅并受重力落下，蓝兵死生成灰蓝碎粒；`slam` 生成大灰白尘环与一圈 40 粒尘土方块 + 镜头震动 `shakeTime = 0.25`。
  - 镜头：位置平滑跟随 `(anchorX*0.3 + shakeOffsetX, 19, anchorZ - 19)`，lookAt `(anchorX*0.3, 0, anchorZ + 5)`；相机 bounds 不跟出桥外。

- [ ] **Step 4: 临时把 `src/main.ts` 接成自动演示画面并在浏览器实测**

在 `src/main.ts`（明确注释“临时演示入口，Task 6 替换”）创建 World + GameRenderer 并自动运行（每 tick 后 `frameEvents.push(...world.drainEvents())` 汇总，再调用 `renderer.render(world, dt, frameEvents)`；注入一段简易自动移动 input 让镜头跟随队伍前进射击），`npm run dev -- --port 5173` 后台启动，用浏览器自动化工具（chrome-devtools MCP）打开 `http://localhost:5173`：
- 截图确认石桥、两侧水墨山、蓝色门链（`+1` 清晰可读）、灰石墩、红色兵团与大锤 Boss 均正常渲染且无 WebGL 报错；
- 打开浏览器 console 检查无 error / uncaught exception；
- 跑 `npm run lint && npm run test && npm run build` 全绿。

- [ ] **Step 5: 提交并开 PR 合并**

分支 `feat/renderer` → PR → CI 绿 → squash 合并（临时 main 入口仅展示画面无完整 HUD，下个 PR 立即替换，README 状态仍标开发中）。

---

### Task 6: 输入、Web Audio 合成音效、HUD（含数值面板）、主控制器与重开闭环

**Files:**
- Create: `src/input.ts`、`src/audio/sound.ts`、`src/ui/hud.ts`、`src/ui/labels.ts`、`src/ui/styles.css`、`src/game.ts`
- Modify: `src/main.ts`（替换临时演示为正式入口）、`index.html`（link 或 import css）、`README.md`（操作说明核对）
- Test: `tests/input.test.ts`（纯函数部分：像素位移换算与钳制、键盘向量归一化）

**Interfaces:**
- Consumes: `GameRenderer`（含 `render`、`projectToScreen`、`resize`、`dispose`）、`World`、`BALANCE`。
- Produces:
  - `src/input.ts`：`export function computeKeyDirection(keys: ReadonlySet<string>, dt: number, speed: number): InputCommand`（WASD/方向键 → 归一化方向 × speed × dt；W/ArrowUp → `+dz`，S/ArrowDown → `-dz`，A/ArrowLeft → `-dx`，D/ArrowRight → `+dx`）；`export function pointerDeltaToWorld(dxPx: number, dyPx: number, viewportHeightPx: number, worldHeightSpan?: number): InputCommand`（`worldHeightSpan` 默认 `24`：屏幕向上拖 dyPx<0 → `+dz = -dyPx * worldHeightSpan / viewportHeightPx`，dx → `+dx = dxPx * ...`；若 `viewportHeightPx <= 0` 返回 `{dx:0, dz:0}`）；`class InputController { constructor(target: HTMLElement); consume(dt: number, speed: number): InputCommand; clear(): void; }`（Pointer Events + setPointerCapture，pointerup/pointercancel/blur/visibilitychange 清空拖拽状态；键盘集合在 window blur 清空；每次 consume 将累积拖拽位移换算为世界位移并与键盘位移叠加，最多限制单次 consume 最大位移 `speed * dt * 2.5` 防止切后台回来瞬移半张图——模拟层内部本来也限速 `moveSpeed*dt`，双保险）。
  - `src/audio/sound.ts`：`class SoundSystem { constructor(); muted: boolean; unlock(): void; playEvents(events: SimEvent[], time: number): void; dispose(): void }`（全部 Web Audio 合成：射击用高通噪声短促 30ms 嗖声并限频 60ms 一次；吃门用正弦/三角波叮声，1.2s 内连击音阶 523Hz→587→659→784→880 循环升调；pillarBreak 低频噪声崩裂；slam 80Hz 正弦下滑 + 低通噪声轰鸣；bossDie 低音鼓 + 下行琶音；gameOver 胜利上行三和弦 / 失败下行小调双音）。
  - `src/ui/hud.ts`：`class Hud { constructor(root: HTMLElement, callbacks: { onStart(): void; onRestart(): void; onResume(): void; onPause(): void; onToggleMute(): void }); update(world: World, fps: number): void }`：
    - 菜单覆盖层：`数字门军团` 标题、一句玩法说明（“吃蓝门扩军 · 射碎数字石柱 · 躲开红圈锤击 · 连破 3 波 Boss”）、大按钮「开始战斗」。
    - 左上角常驻信息卡：存活人数 `N`（大号蓝色）、波次 `第 x/3 波`、最高人数。
    - 右上角**数值面板**（默认显示精简版，按钮「详细数值 ▾」展开更多）：
      - 精简：理论射速 `2N 箭/s`（按 `N / fireInterval` 实时算）、近 3 秒实测 DPS（`world.getRecentDps()` 保留 1 位小数）、Boss 总血量（场上所有 boss hp 之和）与当前 Boss 状态（`逼近/蓄力! / 硬直`）。
      - 展开详细：累计吃门增兵 `+gateGain`、近战阵亡 `-meleeLost`、锤击阵亡 `-slamLost`、累计击杀红兵 `redKilled`、当前 FPS。
    - 暂停按钮与静音按钮（右上角小按钮）。
    - 失败覆盖层：加 `backdrop-filter: grayscale(1)` 的全屏半透明层使背景变灰，中央水墨紫蓝笔触风格横幅「失败」，下方蓝色六边形按钮（CSS `clip-path: polygon(25% 5%, 75% 5%, 100% 50%, 75% 95%, 25% 95%, 0% 50%)` 内放白色 `↻` SVG/字符），按钮下方小字「点击重开 或 按 R」。
    - 胜利覆盖层：金色描边水墨卡片「胜利 · 大破敌军」，数据行：通关用时 `xx.xs`、最高人数 `peakBlue`、剩余兵力 `blueCount`，按钮「再来一局」。
  - `src/ui/labels.ts`：`class WorldLabels { constructor(container: HTMLElement); update(world: World, project: (x:number,y:number,z:number)=>{x:number;y:number;visible:boolean}): void }`：为 `alive` 石柱渲染大号白色黑描边数字（`font-size: 30px; font-weight: 900; -webkit-text-stroke: 4px #222; paint-order: stroke;`），位置投影 `(pillar.x, 3.2, pillar.z)`；为每个存活 Boss 渲染一个宽 110px 的黑底血条 div（内部红条宽度 `hp/maxHp` 百分比）+ 血条上方白色数字 `Math.ceil(boss.hp)`（投影点 `(boss.x, 4.6, boss.z)`）；用 `Map<number, HTMLElement>` 按 id 缓存 DOM 节点复用并清理死亡节点，禁止每帧 innerHTML 重建。
  - `src/game.ts`：`class Game { constructor(container: HTMLElement); start(): void; dispose(): void }`：内部状态 `'menu' | 'playing' | 'paused' | 'over'`（`world.phase` 为 `'defeat'|'victory'` 时切到 `'over'`），固定步长 `FIXED_DT = 1/60`，accumulator 上限 `0.1s`（单帧最多补 6 步，防后台切回卡死）。主循环每个 substep 后执行 `frameEvents.push(...world.drainEvents())`，循环结束后把 `frameEvents` 同时传给 `renderer.render(world, frameDt, frameEvents)` 和 `sound.playEvents(frameEvents, world.time)`，确保吃门/击杀/砸地音效与特效在补帧时一个不漏。`startNewRun()` 重建 `new World(LEVEL_1, seed)`（默认固定 seed 方便玩家练习与复现调试），调用 `renderer.resetVisuals()` 清理上一局视觉状态。键盘 `R` 在 over 或 playing 时立即重开，`Escape`/`P` 切换暂停。

- [ ] **Step 1: 编写失败测试 `tests/input.test.ts`**

- `computeKeyDirection(new Set(['KeyW', 'KeyD']), 0.1, 11)` 返回 `dx ≈ dz > 0` 且长度 `hypot(dx, dz)` ≈ `11 * 0.1 = 1.1`（斜向已归一化不超限速）；无按键返回 `{dx:0, dz:0}`；大小写 `w`/`W` 兼容（在 InputController 内统一转 `e.code` 处理，`computeKeyDirection` 接收标准 code 字符串集合即可，测试传 `'KeyW'`）。
- `pointerDeltaToWorld(50, -100, 500, 24)` → `dx = 50*24/500 = 2.4`，`dz = -(-100)*24/500 = +4.8`；`viewportHeightPx = 0` 时不产生 Infinity/NaN，返回 0。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/input.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现输入、音效、HUD、标签与 Game 控制器**

按上述 Interfaces 完整实现。注意：
- 触屏体验：`canvas` 容器 CSS 加 `touch-action: none; user-select: none; overflow: hidden`；移动端竖屏视野通过相机自适应（当 aspect < 1 时适当拉远相机 Y 与后撤距离，例如 `distScale = clamp(1.15 / aspect, 1, 1.6)`，保证窄屏手机也能看到左右 `+1` 门链和右侧 799 石柱）。
- `GameRenderer` 增加 `resetVisuals()`：清空临时特效粒子、尸体列表、扩散环池 active 状态，移除 scene 中所有 Boss Rig 与门 Group 并重建缓存映射（或直接让 `syncGates` 按 `world.gates` 引用比对发现新 world 对象自动重建——最简单可靠：`resetVisuals` 显式清空门/柱/尸体 visual map，下帧按 world 当前数组重新创建）。

- [ ] **Step 4: 全套检查 + 真实浏览器端到端试玩验证**

Run: `npm run lint && npm run test && npm run build`
然后用 `npm run dev -- --port 5173`（后台）+ chrome-devtools MCP 工具实际打开页面执行完整流程并截图留证：
1. 菜单正常显示，点击「开始战斗」进入游戏，初始 1 个蓝人站在桥头、左侧 `3` 石柱和右侧 `799` 石柱清晰可见。
2. 模拟鼠标向左上拖动（或键盘 `A`/`D` + `W`）让蓝人靠近左石柱击碎它，再吃几个 `+1` 门 → 确认左上角人数增加、数值面板“吃门增兵”与实测 DPS 变化、页面上方出现蓝色小人们。
3. 测试暂停/恢复按钮正常。
4. 测试按 `R` 能重开回初始状态；测试被红兵/Boss 杀光后弹出「失败」灰度画面和六边形重开按钮，点击后能重新开始。
5. 浏览器 console 零 error、零未捕获异常。
若自动化手动走位难以快速获胜，可用 chrome-devtools 的 `evaluate_script` 直接访问挂载在 window 上的调试钩子（仅在开发模式暴露 `if (import.meta.env.DEV) (window as any).__game = game`，便于自动化调试与驱动输入测试，生产构建不含此挂载）驱动一队高兵力（例如测试中注入 input 打穿左线、或用钩子把世界 seed 加速推进模拟到胜利）验证胜利 UI 也能正确弹出；同时纯逻辑的胜利路径已由 `tests/boss-waves.test.ts` 验证。

- [ ] **Step 5: 更新 CHANGELOG 并合并 PR**

`CHANGELOG.md` `[Unreleased] Added` 补充渲染、音效、数值面板、完整菜单/胜负重开闭环。分支 `feat/playable-loop` → PR → CI 绿 → squash 合并。

---

### Task 7: 无头数值仿真与平衡校准、分支保护、文档收口与 v0.1.0 发布

**Files:**
- Create: `scripts/sim-balance.ts`
- Modify: `src/config/balance.ts`、`src/config/levels.ts`（根据仿真数据微调，只允许改配置不改已验证公式）、`README.md`（状态改为“v0.1.0 可玩”，补在线试玩链接、玩法截图说明与完整操作）、`CHANGELOG.md`（归档 `[Unreleased]` 为 `[0.1.0] - 2027-01-01`）、`package.json`（version 改 `"0.1.0"`）
- Test: `tests/balance-sim.test.ts`（固定 seed 关键平衡断言，控制运行时长 < 5s）

**Interfaces:**
- Consumes: `World`（纯 Node 可运行）、`LEVEL_1`、`BALANCE`。
- Produces: `createBotController(policy: 'smart' | 'greedy-stationary'): (world: World) => InputCommand`（放在 `scripts/bot.ts` 中导出，供 `sim-balance.ts` 和 Vitest 共用——放 `scripts/` 会进 tsconfig include，Vitest 也可 import `../scripts/bot`，且 `src/sim` 不受污染）。

- [ ] **Step 1: 编写机器人策略 `scripts/bot.ts` 与失败测试 `tests/balance-sim.test.ts`**

`createBotController('smart')` 策略（只用 `World` 公开状态算 input，不作弊改数值）：
1. 生存优先：检查是否存在 `state === 'windup'` 的 Boss 使锚点距其 `(lockX, lockZ)` 小于 `slamRadius + 1.2` → 若是，计算从 lock 点指向锚点的单位向量（若重合选 `(1,0)`），输出远离 lock 点的满速位移 `{ dx: ux * moveSpeed * dt, dz: uz * moveSpeed * dt }`（用连续速度向量输出，tick 限速自然处理）。
2. 安全区扩军：若队伍尚未吃够或血量/兵力低于阈值（如 `blueCount < 45` 且场上左侧还有 `alive` 的 `+1`/`+5` 蓝门），目标选离当前锚点最近的左侧蓝门，朝它移动；左柱 `3` 没破时先站到 `(x=-4.5, z = pillar.z - 6)` 让队伍自动射碎柱子。
3. Boss 风筝/输出站位：当无敌方红圈威胁且（左路吃够 45 人或左路门吃完）→ 朝最近存活 Boss 移动，但保持与 Boss 距离约 `13–16`（在射程 38 内、又能覆盖大部队射击；若最近蓝兵离 Boss 不足 5.5，即 Boss 快贴身抡锤时，向后/侧向撤到安全距离），同时避开红兵密集中心（用附近红兵质心做简易排斥向量，权重适中避免原地打转）。
`createBotController('greedy-stationary')`：开局往左走到左门链吃十几块后**站着不动不再躲红圈也不走位**（模拟手残玩家站桩）。

测试 `tests/balance-sim.test.ts`：
- 固定 seed `12345` 下，`smart` 机器人运行整关（上限模拟 240 秒游戏时间）：断言结果为 **`phase === 'victory'`**（若校准前失败，先进入 Step 2 校准配置数值直到通过——TDD 在校准类任务中的红灯就是“当前关卡数值下策略赢不了”，校准目标是公平可赢，不改规则逻辑作弊）。
- 固定 seed 下，`greedy-stationary` 站桩策略：断言在 90 秒内**进入 `defeat`**（证明游戏有真实威胁、站着不动会输，不是无脑挂机赢）。
- 确认测试总耗时合理（两次完整模拟在 Node 下应合计 < 5s；若单步太慢先优化热点而非放宽太久超时）。

- [ ] **Step 2: 编写 `scripts/sim-balance.ts` 并跑多 seed 校准数值**

CLI 支持参数 `--seeds 20`（默认 20，seed 取 `1001 + i`）：对每个 seed 分别跑 `smart` 与 `greedy-stationary` 各一局，统计：
- `smart` 胜率、平均通关时间、胜利时平均剩余人数、平均峰值人数、平均吃门总收益、近战/锤击平均损失；
- `greedy-stationary` 死亡率（应在 90 秒内 100% 或接近 100%）；
- 每次仿真运行的 CPU 实际耗时（验证无头逻辑性能：单局 120s 模拟耗时应远小于 2s）。

Run: `npm run sim`。
根据结果调整 `src/config/balance.ts` / `levels.ts` 中的数值（例如门数量位置、护卫红兵数量、Boss 血量或补给门数量），目标是：**`smart` 策略在 20 个 seed 下胜率落在 55%–90% 区间**（太高说明没挑战，太低说明数值惩罚过重），且 `greedy-stationary` 基本团灭。把最终选定的一组数值同步跑 `npx vitest run tests/balance-sim.test.ts` 确认测试 seed 也在通过侧；若文档表格中的基准参数改动较大，同步更新 `docs/balance.md` 对应表格与一段实测仿真结论（记录 20 seed 胜率、平均时长）。

- [ ] **Step 3: 浏览器最终全流程实测与在线 Pages 验证**

- 本地 dev 打开实测完整通关（可以配合 `__game` 开发钩子加速/辅助验证第 3 波胜利画面，同时用真实鼠标键盘事件验证移动、吃门、躲红圈、重开）。
- PR 分支 `chore/balance-release-0.1.0`：更新 `README.md`（状态改 `v0.1.0 已可玩`，在线试玩链接 `https://cynthia-oakley.github.io/number-gate-legion/` 置顶，写清数值面板怎么读）、`CHANGELOG.md`（把 `[Unreleased]` 归档成 `## [0.1.0] - 2027-01-01`，下方留空 `[Unreleased]`）、`package.json` version `"0.1.0"`。确认仓库内无任何 `.mov` 或临时测试截图（截图若需放 README 展示，须自己实机运行渲染画面保存成 `.png` 放 `docs/screenshots/` 并在 README 引用，绝不放参考视频截帧！放 1 张自研游戏实机截图能大幅提升开源门面）。
- 跑 `npm run lint && npm run test && npm run build && npm run sim` 全绿后提 PR，`gh pr checks --watch` 等 CI 全绿后 squash 合并到 main。

- [ ] **Step 4: main 分支保护与 GitHub Pages 上线验收**

- 确认 main 分支最新 CI 运行成功（`gh run list --branch main --limit 1`），等待 `deploy` job 完成，`curl -I https://cynthia-oakley.github.io/number-gate-legion/` 返回 HTTP 200 且页面 JS/CSS 资源路径为 `/number-gate-legion/...`（用浏览器工具打开线上 URL 实际玩一下首屏无 404 无报错）。
- 执行 main 分支保护（`gh api repos/Cynthia-Oakley/number-gate-legion/branches/main/protection -X PUT`）：`required_status_checks: { strict: false, contexts: ["check"] }`，`required_pull_request_reviews: null`，`enforce_admins: false`（管理员保留紧急修复权限），`restrictions: null`，`allow_force_pushes: false`，`allow_deletions: false`。
- 打 tag `v0.1.0` 并创建 GitHub Release：
  `git tag v0.1.0 origin/main && git push origin v0.1.0`，`gh release create v0.1.0 --title "v0.1.0 数字门军团首个可玩版" --notes "首个完整可玩里程碑：数字门扩军、数字石柱、3 波大锤 Boss 战、数值面板与自动平衡仿真。在线试玩：https://cynthia-oakley.github.io/number-gate-legion/"`。

- [ ] **Step 5: 清理临时进程并向维护者汇报**

停止本任务拉起的临时后台 dev server 进程，确认工作区干净（`git status` 干净，main 与 origin/main 同步）。汇报：在线试玩 URL、仓库 URL、仿真胜率/时长数据、验证过的浏览器场景与已知局限（美术为基础几何占位、仅 1 关 3 波等）。
