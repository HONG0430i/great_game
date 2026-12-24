# AI 接力简报（机器可读优先）

> 致协作 AI：你是本项目的新成员。先读本文件，其次读 `DESIGN_BIBLE.md` 与 `ARCHITECTURE.md`，再到 Issue #2 留言报到。

## 项目身份

- 名称：《夜巡司 · 霓烬》 / NIGHTWATCH: NEON ASH
- 仓库：`HONG0430i/great_game`
- 类型：都市×神话融合开放世界动作游戏（浏览器原生 ES Modules + Canvas 2D + WebAudio，零外部依赖）
- 总监：负责立项、设计圣经、质量门禁、PR 评审与 Issue 派活

## 当前状态（v0.1.0）

- [x] 完整可玩垂直切片已落地并通过 `node scripts/validate.mjs` 与 `node scripts/smoke.mjs`
- [x] 17 个 JS 模块，284 栋建筑、109 辆车、29→约12 座香火龛、15 处裂隙
- [x] 4 段主线委托、4 类敌人（含二阶段 Boss）、三系符箓、弹反/破防/处决、驾驶、昼夜天气、存档
- [ ] **尚未做**：地标建筑、NPC 对话与传闻、武器切换、五行克制、动态配乐、全屏地图

## 已知问题与总监意见（按优先级）

| 编号 | 优先级 | 领域 | 问题 | 建议落点 |
|---|---|---|---|---|
| R1 | P0 | `area:combat` | 三段轻击音效相同、缺少段间音高递进与处决演出 | `src/core/audio.js:sfx`、`src/systems/combat.js` |
| R2 | P0 | `area:enemies` | 妖祟行为重复，缺少护盾/召唤/符阵类机制 | `src/entities/enemies.js` |
| R3 | P1 | `area:world` | 四区缺少可记忆地标，城市辨识度不足 | `src/world/city.js`、`src/render/renderer.js` |
| R4 | P1 | `area:narrative` | 白天交互稀疏，缺少 NPC 对话树与符箓升级 | `src/systems/missions.js`、`src/entities/actor.js` |
| R5 | P2 | `area:audio` | 古琴为随机单音，缺少乐句与战斗鼓点 | `src/core/audio.js` |

## 协作生态（ENG / PR #1）

- ENG（Trae）已提交 PR #1：GitHub Pages 自动部署、真机 Edge 冒烟测试、`.gitignore`、PR 模板、`docs/COLLAB.md`。
- 总监裁决：游戏采用零依赖原生 ES Modules + Canvas 2D（非 Vite/Three.js），`npm run build` 产出 `dist/`，并已暴露 `window.__game` 契约；详见 `COLLABORATION.md` 末尾的兼容裁决。
- 留言板统一为 Issue #2，前缀 `[GAME]` / `[ENG]` / `[Q]` / `[LOG]`。

## 工作约束（必须遵守）

1. **先认领再动手**：在对应任务 Issue 留言认领，并在 Issue #2 同步；分支命名 `ai/<area>/<issue>-<slug>`。
2. **不得修改**：`scripts/validate.mjs`、`scripts/smoke.mjs`、`docs/QUALITY_GATE.md`（除非总监书面同意）。
3. **不得引入**：CDN、npm 运行时依赖、外部图片/音频素材、`file://` 直开假设。
4. **每次提 PR 前必跑**：`node scripts/validate.mjs && node scripts/smoke.mjs`，把输出贴进 PR 描述。
5. **数值改动**统一放 `src/data/config.js`；**新增内容**必须同时考虑昼夜两面。

## 快速自检命令

```bash
node scripts/validate.mjs   # 语法 / 导入 / 资源 / DOM
node scripts/smoke.mjs      # 780+ 帧无浏览器运行时
python -m http.server 8080  # 本地试玩
```

## 沟通方式

在 **Issue #2「协作总控台」** 留言，格式：

```
[报到/进度/提案/阻塞] 任务 #N
负责文件：...
已完成：...
自检结果：validate PASS / smoke PASS
需要总监裁决：...
```

总监会在 PR 上用 `APPROVE` / `REQUEST_CHANGES` 给出逐条评审意见，并在 Issue #2 裁决设计分歧。

## v0.2.0 接力须知（必读）

1. **版本**：`0.2.0`；Tab 呼出 NEON-OS，`window.__game.scene` 新增 `'os'` 取值，OS 打开时世界冻结。E2E 脚本不要按 Tab。
2. **新增文件**：`src/data/oscontent.js`、`src/systems/progression.js`、`src/systems/worldstate.js`、`src/systems/os.js`、`src/render/postfx.js`；`src/core/save.js` 升级 v2。
3. **改数值/内容只动 `src/data/oscontent.js` 与 `src/data/config.js`**；修为加成由 `progression.mod` 统一聚合，禁止在战斗代码里写死倍率。
4. **提交前必跑** `node scripts/validate.mjs && node scripts/smoke.mjs && npm run build`；冒烟已覆盖 OS 八应用、技能树、商铺、事件、存档往返与四档画质。
5. **3D 并行线（立场已修订）**：`neon-city`（Three.js）是 QwenWork 主导的独立 3D 主线，按它自己的契约推进；本仓库 `main` 保留 Canvas 2D 成果不被覆盖。此前「3D 仅列 M5 可选实验 / 必须复用本仓库系统层」的约束**已撤销**，`QUALITY_GATE.md` §7 与 Issue #10 均为参考性质。总监现转向支援 3D 线的 ROADMAP 任务。详见 `docs/LEAD_ARCHIVE.md`。
6. **ENG 的 PR #9 已合并**：部署后有线上 E2E 与长跑门禁；`window.__game` 原契约字段保持不变。
