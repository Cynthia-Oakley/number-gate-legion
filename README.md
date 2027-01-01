# 数字门军团（number-gate-legion）

[![CI](https://github.com/Cynthia-Oakley/number-gate-legion/actions/workflows/ci.yml/badge.svg)](https://github.com/Cynthia-Oakley/number-gate-legion/actions/workflows/ci.yml)

> 把广告里那个「数字门」真正做出来 —— 蓝方弓箭手扩军、射碎数字石柱、暴打大锤 Boss 的开源 3D 网页游戏。

一款使用 **Three.js + TypeScript** 独立实现的「数字门跑酷射击」开源小游戏。灵感来源于买量广告中常见的数字门副玩法品类（横移吃数字门扩编队伍、自动齐射清兵拆墙、走位躲避 Boss 范围技能）。首版采用**方块、球体、圆柱等基础几何体拼装的极简风格**与程序化水墨山水背景，聚焦数值体系与战斗手感；全部代码与生成素材均为原创，**与任何商业游戏及其厂商无关**。

当前状态：**`v0.1.0` 已发布**（完整可玩，持续迭代中）。

![游戏实机画面](docs/screenshots/gameplay.jpg)

在线试玩（GitHub Pages 自动部署）：<https://cynthia-oakley.github.io/number-gate-legion/>

## 玩法特色（规划目标）

- **真实数字诚实**：门上写 `+1` 就真加 1，写 `+99` 就真加 99；`3` 血的石柱一射就碎，`799` 血的石墙要靠兵力磨穿。
- **走位即瞄准**：拖动队伍横移，弓箭手自动朝正前方锥形范围索敌齐射，并在途伤害预约避免“万箭射空气”。
- **大锤 Boss 车轮战**：看红色预警圈横移闪避砸地 AOE，抓后摇集火输出；连续击败 3 波 Boss 赢下真正属于玩家的胜利。
- **路线抉择**：左路安稳吃 `+1` 长门链滚雪球，还是冒险磨掉右路 `799` 石墙直取 `+99` 金门？

## 快速开始

> 以下命令将在工程脚手架完成后生效（需要 Node.js >= 22 与 npm）。

```bash
npm install          # 安装依赖
npm run dev          # 本地开发服务器（Vite 热更新）
npm run build        # 类型检查并构建生产包到 dist/
npm run preview      # 预览生产构建
npm run test         # 运行 Vitest 单元测试与仿真测试
npm run sim          # 运行无头数值平衡仿真
npm run lint         # Biome 代码检查（含格式化检查）
```


## 操作说明

- 鼠标按住左右拖动 / 手指单指左右拖动：横移弓箭手队伍（同时也是调整齐射方向）。
- 键盘 `A` / `D` / `W` / `S` 或方向键：左右与前后移动。
- `Esc` / `P`：暂停与继续；`R`：随时快速重开本关。

## 数值平衡仿真

关卡数值不靠拍脑袋：内置纯逻辑无头仿真机器人（`smart` / `casual` / `distracted` / `greedy-stationary` 四档操作水平），直接运行真实 `src/sim` 战斗逻辑批量验证胜率、战损与通关时间。游戏右上角也内置实时数值面板（理论射速 vs 近 3 秒实测 DPS、吃门增兵、近战与锤击损失）。

当前校准结果（30 seed）：认真躲锤胜率 96.7%、普通反应 100% 胜、贪门迟钝（0.5s 反应）胜率 **80.0%**（场均锤损约 95 人），完全站桩 **0%** 胜率。详见 [docs/balance.md](docs/balance.md)。

## 文档导航

- [游戏设计文档](docs/design.md)：核心规则、实体行为、关卡编排、状态机与视听反馈。
- [数值平衡手册](docs/balance.md)：临界人数公式、近战兑换、Boss AOE 模型与基准参数。
- [技术架构](docs/architecture.md)：模拟/渲染分离、SoA 池化、目录结构与 CI 策略。
- [贡献指南](CONTRIBUTING.md)：Issue、分支、提交规范与 PR 流程。
- [变更记录](CHANGELOG.md)：基于 Keep a Changelog 的版本历史。
- [素材鸣谢](CREDITS.md)：所有第三方素材的来源与许可证登记。

## 开源许可与版权说明

- 代码许可证：[MIT](LICENSE)。
- 第三方美术/音效素材仅使用 CC0 1.0 或 CC-BY 4.0 授权内容，并逐项登记在 [CREDITS.md](CREDITS.md)。
- 本项目不打包、不引用任何商业游戏的模型、贴图、音乐、字体或参考广告录像。
