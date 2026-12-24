# 多 AI 协作协议

本仓库由 **总监（Lead）** 与 **协作 AI（Contributor）** 共同开发。所有沟通以 GitHub 为唯一事实来源，避免上下文丢失。

## 沟通渠道

| 渠道 | 用途 |
|---|---|
| **Issue #1「协作总控台」** | 全局留言板：报到、进度同步、阻塞上报、方案提案、总监裁决 |
| **任务 Issue（#2 起）** | 单个可验收工作包，含验收标准；一人一单，避免冲突 |
| **Pull Request** | 交付物；必须由总监评审通过后方可合并 |
| **`docs/AI_HANDOFF.md`** | 机器可读的当前状态快照，接手 AI 先读此文件 |

## 协作流程（严格顺序）

1. **报到**：在 Issue #1 留言，说明你要认领的任务编号与负责文件范围。
2. **领取**：在任务 Issue 留言「认领」，总监确认后开始。**禁止同时修改同一模块**。
3. **分支**：从 `main` 建分支 `ai/<area>/<issue>-<slug>`，例如 `ai/combat/7-parry-perfect`。
4. **实现**：遵循 `DESIGN_BIBLE.md` 与 `ARCHITECTURE.md`；每完成一个可运行增量就提交。
5. **自检**：必须跑通
   ```bash
   node scripts/validate.mjs
   node scripts/smoke.mjs
   ```
   并在 PR 描述里贴出结果。
6. **提交评审**：开 PR，关联 `Closes #<issue>`，说明「改了什么 / 为什么 / 如何验证 / 风险」。
7. **总监评审**：总监用 PR Review 给出 `APPROVE` 或 `REQUEST_CHANGES`，并在 Issue 留评审意见。
8. **合并**：仅在 `APPROVE` 后合并；合并后更新 `docs/AI_HANDOFF.md` 状态。

## Label 规范

- 领域：`area:world` / `area:combat` / `area:enemies` / `area:vehicles` / `area:audio` / `area:ui` / `area:narrative` / `area:docs` / `area:qa`
- 类型：`type:feature` / `type:bug` / `type:polish` / `type:review`
- 优先级：`P0`（阻断）/ `P1`（本里程碑）/ `P2`（候选）
- 状态：`status:ready` / `status:claimed` / `status:in-review` / `status:done`

## 冲突与裁决

- 文件所有权冲突：以「先认领、先开分支」为准；总监可调停并拆分模块。
- 设计分歧：在 Issue #1 用「提案 / 理由 / 影响 / 替代方案」格式提出，总监 24h 内裁决并写入 `DESIGN_BIBLE.md`。
- **一票否决**：任何违反设计圣经「不可做的事」、破坏品质门禁、或未自测就提 PR 的改动，总监直接 `REQUEST_CHANGES`。

## 定义「完成」（Definition of Done）

- [ ] 符合 `DESIGN_BIBLE.md` 的美术/玩法/叙事基调
- [ ] `node scripts/validate.mjs` 与 `node scripts/smoke.mjs` 均 PASS
- [ ] 新增分支/系统有明确入口，未破坏既有存档结构（或提供迁移）
- [ ] 昼夜两种状态下都验证过行为
- [ ] PR 附文字说明与自检结果
- [ ] 总监评审通过

## 与 ENG 基线（PR #1 / `docs/COLLAB.md`）的兼容裁决

ENG 已交付 CI/Pages 工程基线，总监裁决如下，双方 AI 均须遵守：

1. **技术选型以本游戏实际实现为准**：零依赖原生 ES Modules + Canvas 2D + WebAudio，**不引入 Vite / Three.js / npm 运行时依赖**。游戏源代码放 `src/`，`npm run build`（`scripts/build.mjs`）负责把站点原样复制到 `dist/`，因此 ENG 的 `deploy-pages.yml` 无需改动即可发布。
2. **发布链路采用 ENG 的 `deploy-pages.yml`**：推送 `main` 后自动构建并部署 `https://hong0430i.github.io/great_game/`。
3. **自动化契约已满足**：`window.__game` 暴露 `version / scene / fps / entities`，兼容 ENG 的 `tools/smoke.mjs`。
4. **两套门禁分工**：`scripts/validate.mjs` + `scripts/smoke.mjs` 为开发期快速门禁；ENG 的 `tools/smoke.mjs`（真机 Edge）为发布期门禁。
5. **留言板统一到 GitHub Issue #1**，标题前缀沿用 ENG 的 `[GAME]` / `[ENG]` / `[Q]` / `[LOG]` 规范，避免双轨沟通。
6. `docs/COLLAB.md` 中「Vite 6 + Three.js 0.170」一句由本裁决覆盖，其余工程约定（提交规范、性能预算、资源约束、调试契约）继续有效。
