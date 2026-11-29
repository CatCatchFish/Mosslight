# 《微光防线（Glimmer Defense）》项目工作指南

本文件供新会话 Agent 自动加载，用于快速建立准确的项目上下文与协作红线。

## 1. 项目概览
- **游戏定位**：纯单机、无广告、无内购的像素风塔防游戏（`MobCat的工作室`），包名 `com.mosslight.expedition`。
- **技术栈**：HTML / CSS / TypeScript / Canvas（纯程序化像素渲染）+ Vite + Capacitor Android + Node 原生测试框架（`node --test`）。
- **代码仓库**：主仓库 `CatCatchFish/Mosslight`；官网仓库 `CatCatchFish/moss-index`。

## 2. 如何快速了解当前全部进度与内容（重要）
- **优先阅读**：[docs/project-status.md](./docs/project-status.md)（精简纯文本，约 8 KB，一次读完零噪音；包含当前版本号、全部已完成功能域、18 关档案、16 建筑与 32 专精、58 怪物统计与领主名单、天气化学联动、星辉天赋、19 种隐藏景物彩蛋、16 组自动化测试与当前待办）。
- **不要直接整文件读取 `workbench.html`**：该文件是面向人类开发者的离线可视化仪表盘（>130 KB，含大量样式与前端交互脚本）；它与 `docs/project-status.md` 均由同一个脚本生成。
- **单源同步机制**：
  - 状态与待办数据源：`docs/workbench-state.json`
  - 同步命令：`npm run workbench`（运行 `scripts/sync-workbench.mjs`，扫描最新源码与 `docs/workbench-state.json`，同时刷新 `workbench.html` 与 `docs/project-status.md`）。
  - **维护约定**：当完成重要版本迭代、新增/修改关卡、炮塔、怪物、测试或待办状态变化时，更新 `docs/workbench-state.json`（如涉及待办/里程碑/产物）并运行 `npm run workbench` 保持人机双端文档同步。
- **历史参考**：根目录 `HANDOFF.md` 为早期交接文档，如有冲突以当前源码和 `docs/project-status.md` 为准。

## 3. 代码目录速览
- `src/content/`：5 章 18 关配置（`levels/*`）、炮塔数值（`towers.ts`）、58 种怪物（`enemies.ts`、`regional-enemies.ts`）、16 套天气（`weather.ts`）、6 条星辉天赋（`talents.ts`）、首通预告（`unlock-preview.ts`）。
- `src/engine/`：核心塔防引擎（`defense.ts`）、4 座拦截岗哨（`guards.ts`）、怪物技能（`enemy-abilities.ts`）、战场机关（`devices.ts`、`mire-rules.ts`）、天气化学联动（`weather-synergy.ts`）、19 种隐藏景物微互动（`scenery-effects.ts`）。
- `src/render/`：50 个程序化像素渲染与动效模块（含霜脊逐塔积雪 `snow-layer.ts`、高低画质开关 `quality.ts`）。
- `src/ui/`：大地图、出战编队与内嵌炮塔图谱（`loadout.ts`、`compendium.ts`）、战斗 HUD 与视口缩放（`battle.ts`、`battle-viewport.ts`）、营地天赋、隐私合规弹窗。
- `src/platform/`：Web Audio 合成音效与 9 首 BGM 切歌（`audio.ts`）、存档与迁移（`save.ts`）、TapDB / TapReview / 隐私同意门禁（`analytics*.ts`、`review.ts`）。
- `tests/`：16 组 Node 原生自动化测试（`npm test`）。

## 4. 常用命令与 Android 构建规范
- 本地开发：`npm run dev`（正常存档） / `npm run dev:unlocked`（全解锁独立调试存档）
- 校验构建：`npm run build && npm test`
- 刷新工作台与状态摘要：`npm run workbench`
- Android 构建环境变量（必须使用固定 keystore，确保 TapTap 已登记证书签名 MD5 为 `fbfb01bc39311e4668366a941762372d`）：
  - `JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home`
  - `ANDROID_HOME=$PWD/work/android-sdk`
  - `ANDROID_USER_HOME=$PWD/work/android-user`
  - `GRADLE_USER_HOME=$PWD/work/gradle`
  - 正式提审包须注入 TapDB CN 参数：`TAPDB_CLIENT_ID="t0elb1hqngyflrd1me"`、`TAPDB_CLIENT_TOKEN="emb2krjZa5Jhuney1uefUsJNbQrpG2SirVDT0KGx"`、`TAPDB_REGION="CN"`。
  - **构建后必做**：用 `apksigner verify --print-certs` 校验 MD5，并执行 `cd android && ./gradlew --stop` 停止 Gradle Daemon。

## 5. 核心设计、命名与安全红线
1. **精确游戏命名**：`ember` 叫 **「燧火塔」**（四阶分支：`散火炉` / `长明炉`），切勿误写为「炽炉塔」；连锁闪电塔的 ID 是 `storm`（**「雷鸣塔」**），不是 `lightning`。
2. **天气数值平衡**：保留恶劣天气的真实实战惩罚，不可为了简化而削弱「营地微光加护（星辉天赋）」或天气化学联动的策略价值。
3. **隐藏生态微互动**：`src/engine/scenery-effects.ts` 中的 19 种景物微互动**禁止**添加冷却倒计时 UI 或新手教程提示，保留纯探索惊喜。
4. **隐私与合规**：隐私政策 V3.0 弹窗获得用户同意前，严禁提前初始化 TapDB / TapReview 等任何 SDK。
5. **剪影 CSS 规范**：使用 `filter: brightness(0) saturate(0) ...` 绘制未解锁炮塔剪影时，`<canvas>` 背景必须为 `transparent`（底色放父容器上）。
6. **Git 提交排除**：严禁提交 `*.apk`、本地录制 `*.mp4` 与 `outputs/store/icon-concepts/`。
7. **外部后台安全**：操作 TapTap 开发者后台 / REP 推荐计划时，未经用户明确确认严禁点击「提交 / 支付 / 发布」。
