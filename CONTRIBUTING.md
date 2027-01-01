# 贡献指南（CONTRIBUTING）

感谢你愿意一起完善《数字门军团》！本文面向人类贡献者；AI 编码 Agent 请额外遵循 [AGENTS.md](AGENTS.md)。

## 环境准备

- Node.js >= 22，使用 npm（提交 `package-lock.json` 更新）。
- 克隆仓库后执行 `npm install`，开发常用命令见 [README.md](README.md#快速开始) 与 `package.json`。

## 提 Issue

- Bug 反馈请尽量附上：浏览器与版本、复现步骤、预期行为与实际行为、截图或录屏、控制台报错。
- 新玩法/平衡建议欢迎直接描述你希望的体验与理由；涉及数值请尽量给出前后对比或关卡场景。

## 分支与提交规范

1. 从最新 `main` 切出短分支：`<type>/<英文简述>`，如 `feat/boss-wave`、`fix/arrow-retarget`、`docs/readme-tweak`。
2. Commit 使用 Conventional Commits：
   - `feat:`（新功能）、`fix:`（修复）、`docs:`（文档）、`refactor:`（重构）、`test:`（测试）、`perf:`（性能）、`chore:`（工程杂务）、`assets:`（素材变更）。
   - 示例：`feat: 增加 Boss 前摇地面红圈预警`。
3. 在本地跑通以下检查再推分支：

   ```bash
   npm run lint
   npm run test
   npm run build
   ```

4. 发起 Pull Request（使用仓库 PR 模板），CI 通过并由维护者审查后以 **Squash and Merge** 合并。合并前请同步更新 `CHANGELOG.md` 的 `[Unreleased]`（若属于用户可感知变更）。

## 代码与测试约定

- 模拟层 `src/sim/` 保持纯 TypeScript、零渲染/DOM 依赖、随机数使用注入 seed 的 PRNG（详见 [docs/architecture.md](docs/architecture.md)）。
- 数值参数写进 `src/config/` 配置，不散落在逻辑代码里。
- 新增/修改模拟逻辑必须补 Vitest 测试；修 bug 先写复现测试。

## 美术与音效素材规范（重要）

- 仅接受 **CC0 1.0** 或 **CC-BY 4.0**（字体可用 **SIL OFL 1.1**）素材；不接受 CC-BY-NC（禁商用）、CC-BY-ND（禁修改）或许可证不明的素材。
- 严禁提交商业游戏提取资源、影视/广告录像或视频截帧图片。
- 添加素材必须在 [CREDITS.md](CREDITS.md) 表格中完整登记作者、来源链接与许可证，否则 PR 不予合并。
