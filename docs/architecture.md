# 技术架构（docs/architecture.md）

## 1. 总体分层：模拟与渲染彻底分离

```
┌────────────────────────── Browser / UI ──────────────────────────┐
│  src/ui/        DOM 菜单、HUD、暂停、胜负面板、FPS/调试面板         │
│  src/render/    Three.js 场景、相机、InstancedMesh 同步、特效池、  │
│                 水墨纹理生成、世界空间数字血条/门牌 CanvasTexture   │
│  src/audio/     Web Audio API 程序化音效合成与限频混音             │
└───────────────▲───────────────────────────────▲──────────────────┘
                │ 只读快照/事件队列 (RenderSnapshot, SimEvent[])    │
┌───────────────┴───────────────────────────────┴──────────────────┐
│  src/sim/       纯 TypeScript、确定性模拟层（严禁 import 'three'） │
│    world.ts     世界状态、实体池、tick(dt) 入口                    │
│    systems/     movement, targeting, arrows, gates, melee, bossAI  │
│    spatial.ts   固定网格空间哈希（邻近查询、碰撞候选）              │
│    rng.ts       可注入种子的 PRNG（如 mulberry32），禁止 Math.random│
│    events.ts    逻辑事件队列（gateTriggered, mobKilled, bossSlam…）│
│  src/config/    balance.ts 数值表、levels.ts 关卡编排数据           │
└───────────────────────────────────────────────────────────────────┘
```

### 为什么这样分
1. **可在 Node 下无头运行**：Vitest 直接对 `src/sim/` 写单元测试；`scripts/sim-balance.ts` 可以用脚本模拟“AI 玩家走位策略”跑整关 100 次，统计胜率、平均耗时、平均剩余人数，验证数值而不是拍脑袋。
2. **渲染帧率与逻辑步长解耦**：模拟固定步长 `dt = 1/60s`（accumulator 模式，单帧最多补 4 步防止螺旋死亡），渲染按 `requestAnimationFrame` 频率执行并做位置插值（或直接取最新状态，首版直接取最新状态即可）。
3. **性能可控**：热循环无 GC 压力、绘制调用极低。

## 2. 数据与实体存储（SoA 池化）

以弓箭手与红兵为例，使用预分配 TypedArray（Struct of Arrays）：
- 蓝兵：`bx: Float32Array`, `bz: Float32Array`, `slotX: Float32Array`, `slotZ: Float32Array`, `cooldown: Float32Array`, `alive: Uint8Array` 等（容量 `MAX_BLUE`）；活跃索引维护 `activeBlue: Uint16Array` + `activeBlueCount`，删除用 swap-remove。
- 红兵：同理（容量 `MAX_RED`），额外存 `attackCooldown: Float32Array`。
- 箭矢：SoA 池（容量 `MAX_ARROWS`），字段 `x, z, vx, vz, age, reservedTargetId, reservationActive`（外加目标类型编码或统一句柄 id）。箭矢在发射瞬间朝选定目标方向解算 `(vx, vz)` 后**沿直线匀速飞行、不追踪目标**；每 tick 用上一位置到新位置的线段与候选碰撞体（红兵圆、Boss 圆、石柱 AABB）做扫掠相交检测，取最早交点结算一次伤害后回收箭矢。寿命 `age >= lifetime` 时回收并释放预约。预约释放遵循 `design.md` 6.1 的幂等 O(1) 规则：原目标仍存活才执行 `target.incomingReservations = max(0, target.incomingReservations - d)`，原目标死亡时其计数已清零，在途箭仅将自身 `reservationActive` 置 false，绝不重复扣减。
- 门、石柱、Boss 数量少，用普通 TS 对象数组（几十到一百个以内）即可，不必强上 TypedArray。

## 2.1 单 tick 固定执行顺序（World.tick）

1. `phase !== 'playing'` 直接返回（结束后世界冻结）；否则 `time += dt`。
2. `updateMovement`（锚点限速与边界、石柱推出、槽位跟随）。
3. `updateGates`（个体接触门牌触发一次并销毁）。
4. `updateCombat`（红兵追击移动 → 蓝兵索敌射击 → 箭矢扫掠命中/破柱/清理死亡 Boss → 近战原子配对）。
5. 若蓝兵仍存活：`updateBosses`（approach / windup / recover，slam 内部即时结算）。
6. 若蓝兵仍存活：`updateWaves`（最终波 Boss 全灭且蓝兵存活立即胜利；非最终波要求无 Boss 且波次增援红兵（`rguard=0`）≤ 清场阈值才进间歇并清理残余增援兵（地图驻守兵 `rguard=1` 不卡波次）；`maxWaves <= 0` 为不启用波次推进的沙盒测试模式）。
7. 若 `blueCount <= 0` 且 `phase === 'playing'`：置 `defeat` 并发一次 `gameOver(false)`（即“同归于尽算输、活着赢下 Boss 算赢”）。

事件生命周期：`tick` 开头**不清空** `events`；调用方在每个 tick 后调用 `drainEvents()` 取走并清空队列（主循环跨多个 substep 汇总成 `frameEvents` 交给渲染与音频），避免补帧时吞掉中间 tick 的事件。

## 3. 事件与表现解耦
- `world.tick(dt)` 返回/累积本 tick 产生的离散 `SimEvent[]`（例如 `{ type: 'gate', x, z, value }`、`{ type: 'mobDie', x, z, faction }`、`{ type: 'slam', x, z, radius }`、`{ type: 'pillarBreak', x, z }`、`{ type: 'bossDie', x, z }`）。
- 模拟结束后立即清空队列交给渲染层与音频层消费：渲染层据事件触发粒子爆发、白框高亮、地面光环、镜头震动；音频层据事件播放合成音效并做每帧限频（例如射击音每 50ms 最多触发一次，按同时射击人数微调音量/音高）。
- **模型/贴图资源与单位实例解耦**：渲染层每帧遍历活跃实体，把变换矩阵 `matrix` 与实例颜色 `instanceColor`（受击泛白时把颜色调白）写进对应的 `THREE.InstancedMesh`，`instanceMatrix.needsUpdate = true`。UI 世界标签（Boss 血条数字、石柱大数字）用 Sprite + 小尺寸 CanvasTexture（仅数字变化时重绘）或 HTML 绝对定位投影（石柱与 Boss 数量 < 20，用 HTML 投影标签更清晰且零纹理重绘开销——推荐 HTML 投影做石柱数字与 Boss 血条数字，门前 `+1` 字直接用 CanvasTexture 静态缓存复用）。

## 4. 输入与相机

- **屏幕/世界坐标约定（重要，勿混淆）**：相机位于队伍后方 `anchorZ - 20*distScale` 朝 `+Z`（桥深处）观察，世界 `+Y` 向上。在 Three.js 右手坐标系中，相机局部右方向是 `-X`——因此**屏幕左侧对应世界 `+X`，屏幕右侧对应世界 `-X`**。
  - 关卡配置：左路 `+1` 蓝门链与 `3` 血小门放在 `X > 0` 一侧；右路 `799` 石墙与 `+99` 金门放在 `X < 0` 一侧（`tests/movement-gates.test.ts` 有测试锁定该朝向）。
  - 输入层：屏幕向右拖动（`dxPx > 0`）或按 `D`/`→` 时，传给 `World.tick` 的世界位移为**负 dx**（即 `world.dx = -screenRight`）；屏幕向上拖动（`dyPx < 0`）对应 `+dz`。

- `src/input.ts` 监听 Pointer Events（pointerdown/move/up，统一鼠标和触屏）与键盘事件，输出归一化的“目标锚点 X / 横向移动意图”给模拟层（输入状态以纯数据形式传给 `world.tick(dt, input)`，模拟层不知道 DOM 存在）。
- 触屏安全：canvas 设置 `touch-action: none`，禁止拖动页面与下拉刷新。

## 5. 目录结构约定

```
number-gate-legion/
├── .github/
│   ├── workflows/ci.yml          # CI（typecheck/lint/test/build + Pages 部署）
│   └── PULL_REQUEST_TEMPLATE.md
├── public/                       # 原样拷贝进构建产物的公共资源
│   └── assets/                   # 仅放许可证干净的素材，且必须登记 CREDITS.md
├── scripts/
│   └── sim-balance.ts            # Node 无头批量仿真脚本（npm run sim）
├── src/
│   ├── config/                   # balance.ts, levels.ts（数值唯一真相源）
│   ├── sim/                      # 纯 TS 模拟层（无 three、无 DOM）
│   ├── render/                   # Three.js 渲染、场景、特效、水墨生成器
│   ├── ui/                       # HUD 与状态面板
│   ├── audio/                    # Web Audio 合成器
│   ├── main.ts                   # 组装入口与游戏主循环
│   └── style.css
├── tests/                        # Vitest 单测与集成仿真测试
├── docs/
│   ├── design.md                 # 游戏设计文档（规则唯一真相源）
│   ├── balance.md                # 数值公式手册
│   └── architecture.md           # 本文
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── biome.json
├── AGENTS.md / CLAUDE.md / README.md / CONTRIBUTING.md
├── CHANGELOG.md / CREDITS.md / LICENSE / .gitignore
```

## 6. 测试与 CI 策略
- 单元测试（Vitest）：覆盖门运算与钳制、箭矢锁定预约与命中、石柱扣血破墙、Boss 四态机与前摇落点锁定（锁定后移动玩家中心，落点不变）、AOE 半径外存活/内阵亡、波次推进与三波胜利、全灭失败。
- 无头仿真（`npm run sim` 及测试断言）：用固定 seed 跑完第 1 关，验证“合理策略可赢、站桩不动大概率输”，保证游戏既公平又不无脑。
- GitHub Actions：push 到 `main` 与所有 PR 触发 typecheck + biome check + vitest run + vite build；仅 `main` 分支构建产物自动部署 GitHub Pages（`actions/deploy-pages`）。部署注意 Vite `base`：仓库名为 `number-gate-legion` 时生产构建 `base = '/number-gate-legion/'`（本地 dev 为 `'/'`），避免 Pages 子路径资源 404。
