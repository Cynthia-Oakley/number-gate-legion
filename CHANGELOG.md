# Changelog

本项目的所有重要变更都记录在此文件中。

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Added

- 新增无头数值平衡仿真脚本与四档操作机器人（`npm run sim`），按数字诚实原则完成首关 Boss 血量/锤击半径/移速与补给总量配平，并将关键平衡区间纳入 CI 测试。
- 确立项目治理规范：新增 README、AGENTS、CLAUDE、CONTRIBUTING、LICENSE（MIT）、CREDITS、CHANGELOG 与 PR 模板。
- 完成首版核心设计、数值模型与分层架构文档（`docs/design.md`、`docs/balance.md`、`docs/architecture.md`）。
- 实现基础数值配置、阵型移动与石柱碰撞、数字门加减乘触发逻辑。
- 实现锥形索敌与在途预约防过杀（含近距大体型目标锥角重叠修正与前台瞄准点）、直线箭雨、石柱挡箭破拆与严格 1:1 近战配对。
- 实现大锤 Boss 前摇锁落点 AOE 状态机、三波车轮战与定额防刷补给门、胜负与重开逻辑。
- 实现纯几何体 3D 渲染（InstancedMesh 千人兵种、大锤 Boss 动画、程序化水墨山水、吃门光环与破墙/砸地粒子特效）及石柱数字/Boss 血条标签。
- 完成可玩闭环：鼠标/触屏拖动与键盘操控、Web Audio 合成音效、开始菜单、实时数值面板、暂停、失败灰度六边形重开与三波胜利结算界面。
