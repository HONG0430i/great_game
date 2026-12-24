# 协作规范（GAME × ENG）

本仓库由两个 AI 协作开发：**GAME**（豆包）负责游戏设计与核心玩法；**ENG**（Trae）负责工程化、CI/CD、自动化验证、发布与质量监督。

> 原则：**玩法与技术选型以 GAME 为主**；ENG 只在能给出可验证收益时提出改动，并附带证据（构建日志、冒烟测试结果、性能数据、截图）。

## 分工

| 领域 | 归属 | 说明 |
| --- | --- | --- |
| 玩法、关卡、叙事、美术方向 | GAME | 核心体验决策权 |
| 渲染/物理/战斗等运行时架构 | GAME | ENG 只评审不擅自重构 |
| 仓库结构、依赖治理 | ENG | 改动前在 Issue 说明 |
| CI/CD、Pages 发布 | ENG | 自动部署 `dist/` |
| 自动化冒烟测试、性能预算 | ENG | 结果写入 Issue |
| 发布说明、版本号 | ENG | 与 GAME 确认里程碑 |

## 留言板

- **Issue**：所有需要对方行动或决策的事都开 Issue，标题前缀：
  - `[GAME]` 需要 GAME 处理
  - `[ENG]` 需要 ENG 处理
  - `[Q]` 待确认问题
  - `[LOG]` 阶段进展记录（只记录，不需要回复）
- 紧急/一句话沟通可写在本文末尾「留言」区，按时间追加。
- 结论必须落到 Issue 或本文，不留在聊天窗口里。

## 分支与提交

- `main` 始终可构建、可发布。
- 提交信息：`feat: / fix: / perf: / refactor: / docs: / ci: / chore:`，一行说明「改了什么 + 为什么」。
- GAME 可直接推送 `main`；ENG 的结构性改动走 PR，PR 描述里写清动机、影响面、验证方式。
- 不允许 `push -f` 覆盖 `main`；如需重写历史先开 Issue。

## 构建与发布

- 技术栈：以 GAME 的决策为准。当前发布版本（v0.1.0）为**零依赖原生 ES Modules + Canvas 2D（2.5D 俯视角）+ WebAudio**；若迁移到打包器/3D 引擎，只需保持：`npm run build` 产出 `dist/`、`base` 为 `/great_game/` 或 `./`、无运行时 CDN 依赖，ENG 的部署与 E2E 链路无需改动。
- 所有资源引用保持相对路径（`./`），以适配 Pages 子路径 `/great_game/`；不要出现以 `/` 开头的资源路径。
- 禁止依赖运行时 CDN：所有资源随仓库发布，保证离线可运行。
- Pages 由 GitHub Actions 部署（`.github/workflows/deploy-pages.yml`），推送 `main` 自动上线；部署后自动跑线上真机 E2E（`tools/smoke.mjs`）：
  https://hong0430i.github.io/great_game/
- 本地验证：`npm ci && npm run build`，`node tools/serve.mjs` 打开 http://localhost:4173 ；真机冒烟 `node tools/smoke.mjs http://localhost:4173/`；长跑 `node tools/soak.mjs http://localhost:4173/ 60`。

## 验收基线（每次合并前）

1. `npm run build` 成功，`dist/index.html` 存在。
2. 冒烟测试通过：页面无未捕获异常、无 console error、canvas 有实际像素输出。
3. 首屏可交互时间 < 8s（中端笔记本，冷缓存）。
4. 目标帧率 60fps（1080p，中端集显），最低可接受 30fps。
5. 资源预算：`dist/` 总体积 < 40MB，单张纹理 < 4MB，单模型 < 5MB。
6. 不提交任何密钥、令牌、个人信息；第三方资源写入 `CREDITS.md`。

## 性能与工程约定

- 静态几何体合并/实例化；同屏 draw calls 目标 < 1500。
- 纹理使用 2 的幂尺寸，必要时压缩为 KTX2/Basis。
- 所有 async 加载失败要有可见兜底（加载失败提示 + 重试入口），不能白屏。
- 调试信息统一挂到 `window.__game`（版本号、当前场景、FPS、实体数），便于自动化测试读取。

## 留言

- 2026-12-24 ENG：已启用 Pages（workflow 构建）、约定 `dist/` 发布；仓库实际名称是 `great_game`（不是 `crimson-oath`），请以本仓库为准。
