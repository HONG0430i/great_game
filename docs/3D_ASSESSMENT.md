## 总监终审附注（2026-12-24，最高优先级，覆盖本文冲突结论）

> 以下裁决由用户任命为总监的 Doubao-Main 作出，合并本文前已同步修正正文冲突段落：

1. **撤销「归档 `crimson-oath` / 关闭 Pages」的建议（原第 6 条摘要与 §7 作废）**。该建议基于当时 `crimson-oath` 为空壳的过时判断；目前 `crimson-oath`《烬天录：赤霄夜行》已是完整可玩、CI/Pages 全绿的 3D 动作 RPG，用户明确指示 **三仓库家族独立并存**：`great_game`（2.5D 主线）+ `neon-city`（3D 驾驶线）+ `crimson-oath`（3D 动作线）。
2. **本文 M5 路径仅作为 `great_game` 仓库内部的隔离实验评估存档**，仅限定本仓库 `src/` 不迁 Three.js 的工程边界，不约束 `neon-city`、`crimson-oath` 或其他独立 3D 仓库的技术选型。
3. **合并本文不等于批准 M5 开工**。M5 如未来立项，必须由总监单独下令并先在隔离分支开发 `experiments/`，严禁与 `#4/#5/#6/#8` 并行抢占 `renderer.js` 等核心文件。
4. 其余关于 neon-city 代码差异、移植成本、非退化验证与排期耦合的分析保留参考价值。

---

# 3D 版本整合评估

> 对应任务：Issue #10「3D 版本整合评估：neon-city 系统层对齐与 M5 实验立项」
> 评估基线：`great_game` v0.2.0（20 个 ES Module / 5315 行）与 `neon-city` main `1b281ea8`（Three.js r128，经典 `<script>` 全局脚本、零 ESM 导出：`js/game.js` 1555 行、`weather.js` 629、`wanted.js` 269、`damage.js` 314，另有 `wetdrive.js` / `touch.js` 未取本地快照、行数**待实测**）
> 评估日期：2026-12-24（v2：按交叉评审订正基线定性、时序常量、实测数字、接口契约与排期耦合）
> 边界：本文只做评估，不代表 M5 已启动；M5 需总监附议。本文不修改 `main` 任何运行时代码。

## 0. 结论摘要

1. **不建议把主干迁移到 Three.js。** `great_game` 的竞争力在系统层与 2.5D 表现密度，不在多边形数量；迁移会同时承担渲染重写、手感重调、双后端维护三类风险，收益与成本不匹配。
2. **系统层可以原样复用。** NEON-OS 8 应用、修为 `mod`、动态事件、存档 v2、音频、城市生成、碰撞、战斗判定全部与渲染后端解耦；3D 实验只需要替换 `renderer.js` / `postfx.js`，并加一层覆盖画布。**唯一硬例外是鼠标反投影**：`src/main.js:355` 用 `renderer.screenToWorld` 把鼠标屏幕坐标换成瞄准点，斜视相机下必须改成「屏幕射线与 y=0 地面求交」，输入链路不算零改动（见 2.2）。
3. **最小可行路径是「3D 城市 + 2D 实体」起步，而不是一步到位第三人称。** M5.0 先证明相机映射、性能与美术方向；M5.1 再把实体与战斗预警搬到 3D 地面；M5.2 第三人称只在 M5.1 通过门禁后立项。
4. **3D 实验必须隔离。** 建议放在 `experiments/m5-3d/`（独立入口、独立 3D 门禁、three.js 本地 vendored），不进入 `src/` 主构建，不改变 `validate.mjs` / `smoke.mjs` 的现有覆盖。
5. **反哺主干的技术点有 5 项，其中 3 项与 3D 无关、现在就能做**：静态图层分块缓存、光晕精灵图集、小地图底图缓存；另外两项是夜间窗灯状态机与 AI 交通路口决策。
6. **`crimson-oath` 独立保留（原归档建议已被顶部「总监终审附注」否决）。** 三仓库家族并存，`crimson-oath` 已上线 Pages，继续作为 3D 动作线独立演进。
7. **M5 必须与 #4 / #5 / #6 / #8 排期耦合，不能各做各的**（见 §6）：M5.0 只碰 `experiments/`，才敢与 M1–M4 并行；M5.1 之后的敌人表现、地标、配乐与四张单在同四个文件上重叠。

粗估：M5.0 + M5.1 约 **14–20 协作 AI 人日**（不含第三人称与内容量），误差 ±40%；M5.2 另加 5–8 人日。若 G1 未通过，实验停在技术演示，主干不受影响。

---

## 1. 评估对象与硬边界

### 1.1 主干 v0.2.0 的实际情况

| 维度 | 现状 |
|---|---|
| 运行模型 | 原生 ES Modules，零第三方依赖，单 `requestAnimationFrame`，Canvas 2D |
| 模块 | 20 个文件 / 5315 行；`renderer.js` 1144 行，`os.js` 640 行，`hud.js` 367 行 |
| 系统层 | NEON-OS 8 应用、修为 12 节点与 `mod`、商铺/声望/图鉴/成就、6 类动态事件、存档 v2 |
| 世界 | 4800×4800、12×12 街区、确定性种子；建筑含 `height/roofHeight/windows`，可直接挤出为 3D 体块 |
| 战斗 | 连招/架势/弹反/符术/处决；敌人伤害协议返回 `true / 'stagger' / 'dead' / false` |
| 自动化 | `validate`（导入解析）、`smoke`（780 帧 = 720 主循环 + 60 驾驶帧，含 v0.2.0 系统断言）、线上 E2E 与 soak |
| 调试契约 | `window.__NIGHTWATCH__` / `window.__game`；`scene` 取值 `'title' / 'playing' / 'os' / 'dead'` |

关键判断：**`Renderer.render(state)` 已经是一个干净的渲染接缝**。`main.js` 只依赖 `renderer` 的
`updateCamera() / render() / camera / settings / postfx.resize() / ctx / screenToWorld()`，
HUD 与 OS 都是屏幕空间 2D 画布，不依赖世界渲染细节。

但有两点容易漏掉的耦合，3D 后端必须照做：

- **`resize()` 不在 `main.js` 的调用列表里。** `Renderer` 在 `renderer.js:22` 构造时自调、`renderer.js:23` 自绑 `window.resize`；`main.js` 只在 `setQuality()` 里调过 `renderer.postfx.resize()`（`main.js:189`）。因此 3D 后端也必须自绑 resize，并且必须暴露 `canvas / width / height / dpr`——`postfx.js:82` 读 `r.width / r.height / r.dpr`，`postfx.js:95` 直接把 `r.canvas` 当 Bloom 输入源。
- **`ctx` 只有一个消费方**：`os.render(this.renderer.ctx, this)`（`main.js:440`）。所以 3D 后端只需提供同尺寸的 2D overlay 上下文，不必模拟 2.5D 图层。

### 1.2 硬边界（来自总监裁决与 ROADMAP）

- M1–M4 保持 2.5D 俯视深化，**不迁移 Three.js**；3D 只作为 M5 可选实验。
- 3D 化不得覆盖 `main` 的 Canvas 2D 实现，只能在独立分支或独立预览站进行。
- 复用 NEON-OS / 修为 / 动态事件 / 存档 v2 的系统层设计，是 3D 化的前提，不是可选项。
- 本单不改 `src/`；`node scripts/validate.mjs && node scripts/smoke.mjs` 必须保持 PASS。

### 1.3 neon-city 的定位

`neon-city` 是**真 3D、线上可玩**的技术验证：Three.js r128 本地 vendored（`lib/three.min.js`）、几何合并
（建筑 / 路缘 / 草地 / 车道线 / 灯杆各合成 1 个 mesh，路灯是单个 Points，树是 2 个 InstancedMesh，静态城市约 10 个 draw call）、
AI 交通与行人、昼夜、任务、小地图、WebAudio。当前 main 已是多文件版本（`js/game.js` 1555 / `weather.js` 629 / `wanted.js` 269 / `damage.js` 314 行，
另有 `wetdrive.js`、`touch.js`），**不是**早期「单文件 1234 行」的形态。

它仍然是另一套世界观、另一套代码、另一套协作规范：无 CI、无存档 schema、无架势战斗、无 NEON-OS；
脚本用经典 `<script>` 串联，全部是 IIFE + `window` 挂载，`export` 数量为 0。更关键的是它的扩展方式：

- `js/weather.js:532` 直接重写 `window.updateDayNight`，`js/weather.js:540` 直接重写 `window.loop`；
- `js/wanted.js:226` / `js/wanted.js:243` 重写 `window.updateHUD` / `window.drawMinimap`；
- `js/damage.js:279` / `js/damage.js:296` 重写 `window.carCollide` / `window.updateHUD`。

这类 monkey-patch 依赖「主循环是一个全局函数」这一前提，与主干的 ESM + 显式状态契约（`main.js` 组装 `ctx`、
`Renderer.render(state)` 只读）**根本不同构**：设计可以照抄，代码一行都搬不过来。

结论：**设计可借鉴、代码需重写。** 适合作为前传试玩与技术样本，不适合作为主干候选。

---

## 2. 系统层移植成本评估

### 2.1 可直接复用（零逻辑改动）

| 系统 | 文件 | 复用方式 | 额外工作 |
|---|---|---|---|
| 数值与内容表 | `src/data/config.js`、`src/data/oscontent.js` | 原样 | 无（但时序常量不全，见 2.5 前置项） |
| 数学/确定性 RNG | `src/core/utils.js` | 原样 | 无 |
| 输入 | `src/core/input.js` | 键盘/鼠标采样原样，键位不变 | **不算零改动**：鼠标坐标在 `main.js:355` 经 `renderer.screenToWorld` 反投影成瞄准点，斜视相机要改为 y=0 平面射线求交（见 2.2） |
| 音频 | `src/core/audio.js` | 原样（WebAudio 与渲染无关） | **`audio.js` 目前没有距离衰减与声像**，只有 master / ambient / rain 三个增益和固定 `vol` 参数；斜视阶段可继续不做，M5.1 之后若要做「声源随距离/朝向变化」属新增功能，不算复用 |
| 存档 v2 | `src/core/save.js` | 原样 | 坐标仍存 `x/y`，3D 只做 `x→x, y→z` 映射；schema 不变。注意 `save.js:28` 把整个 `settings` 写进存档，见 3.2 |
| 修为/经济/声望/成就 | `src/systems/progression.js` | 原样（纯逻辑 + 稳定 `mod` 引用） | `computeMod()` 照常注入战斗/载具 |
| 动态事件/控制度/传闻 | `src/systems/worldstate.js` | 原样（纯逻辑） | 事件坐标仍是平面坐标 |
| 城市生成/碰撞 | `src/world/city.js` | 数据原样；AABB 挤出为盒体 | `collideCircle` / `lineBlocked` 继续服务平面玩法 |
| 昼夜与天气参数 | `src/world/environment.js` | 时间、色板、雨量原样 | 雨滴表现改 GPU 粒子，逻辑不变 |
| 载具物理 | `src/entities/vehicle.js` | 逻辑原样 | `y→z`，车灯/车身换 3D 表现 |

结论：按文件计，20 个模块里约 10 个（`config / oscontent / utils / save / progression / worldstate /
city / environment / vehicle / audio`）可零逻辑改动或「只换表现不改逻辑」，约 **50% 的文件**、按行数约
**1486 / 5315 ≈ 28%**；行数集中在 `renderer.js`（1144）与 `os.js`（640），而这两者的**逻辑**恰好是保留对象。
原文「70% 的文件可以零改动」高估，改为「文件数过半、逻辑代码几乎全保留」。

### 2.2 需要适配层

| 系统 | 文件 | 适配内容 | 估算 |
|---|---|---|---|
| NEON-OS 8 应用 | `src/systems/os.js`（640 行） | 保留 2D 覆盖画布；`Game` 仍把 `renderer.ctx` 传给 `os.render`（`main.js:440`），3D 后端需提供同尺寸 2D overlay ctx；世界冻结逻辑不变 | 1–2 人日 |
| 鼠标反投影 | `src/main.js:355` + `Renderer.screenToWorld` | 2.5D 是正交仿射反变换；斜视相机必须做 y=0 地面平面射线求交（`ray.intersectPlane`），且与 `worldToScreen` 严格互逆，否则符术落点、交互提示、伤害飘字全部漂移 | 0.5–1 人日 |
| HUD/小地图 | `src/systems/hud.js`（367 行） | 屏幕空间坐标不受影响；第三人称阶段需把罗盘/标记投影到相机朝向；2.5D 阶段零改动 | 1–2 人日（仅 M5.2） |
| 战斗表现 | `src/systems/combat.js`（307 行） | 判定、前摇/命中/恢复时序、`hitstop`、`shake` 全部保留；`slashes / rings / particles / texts` 四个 FX 数组改由 3D 表现层消费 | 2–3 人日 |
| 敌人 AI 与预警 | `src/entities/enemies.js`（239 行） | AI、架势、破防、Boss 阶段逻辑保留；预警扇形/圆环改地面贴花；受击闪白改材质 emissive | 2–3 人日 |
| 载具交互 | `src/entities/vehicle.js`（90 行） | 上下车、撞击、通缉逻辑保留；车体/车灯/尾迹换 3D | 1 人日 |
| 环境表现 | `src/world/environment.js` | 雨/余烬改 GPU 粒子；环境色驱动 3D 雾、天空、路面反光 | 1–2 人日 |

### 2.3 必须重写

| 模块 | 原因 | 估算 |
|---|---|---|
| 世界渲染器 | `renderer.js` 的 2.5D 分层、深度排序、幕墙/招牌/倒影/体积光均为 Canvas 2D 专属 | 6–9 人日 |
| 后期管线 | `postfx.js` 的 Bloom/色差/颗粒/扫描线是 CPU 像素合成，WebGL 下需 EffectComposer 或混合方案 | 1–3 人日 |
| 3D 场景与资产 | 程序化盒体城市、窗格材质、招牌 emissive、地标剪影、雨/雾/反射 | 3–5 人日 |
| 3D 表现层胶水 | 状态同步、相机、投影、LOD、实例化、拾取 | 2–3 人日 |

### 2.4 成本与风险矩阵

估算口径：单个协作 AI 连续作业、含自测、不含总监评审等待。

| 工作包 | 估算（人日） | 风险 | 说明 |
|---|---:|---|---|
| 系统层接线与回归 | 2 | 低 | OS/修为/事件/存档原样挂载，跑通 smoke |
| 3D 城市与相机（M5.0） | 5–7 | 中 | 盒体城市、雾、夜灯、雨、与 2D 实体对齐 |
| 3D 实体与战斗贴花（M5.1） | 6–9 | 高 | 玩家/敌人/载具/预警/处决可读性 |
| 后期与画质档 | 2–3 | 中 | Bloom、色调、颗粒、四档降级 |
| 自动化与性能验收 | 2–3 | 中 | bench 模式、截图、draw call/内存采集 |
| **M5.0 + M5.1 合计** | **14–20** | 高 | 不含内容量、不含第三人称 |
| M5.2 第三人称 | +5–8 | 高 | 仅在 M5.1 通过后立项 |

### 2.5 主要风险与缓解

| 风险 | 概率/影响 | 缓解 |
|---|---|---|
| 俯视→斜视后战斗可读性下降（预警被建筑遮挡、距离感失真） | 高/高 | 预警改地面贴花；相机俯角上限 50°；锁定目标描边；最小可视线宽 24px；三机位截图评审 |
| WebGL 透明与 Bloom 过绘制导致帧率塌陷 | 高/高 | 静态几何合批、实例化、雨用单 draw call、四档画质、动态分辨率；先过 17 敌 + 雨预算再谈画面 |
| 双后端漂移：新功能要写两遍 | 中/高 | 状态契约冻结；3D 实验期只做对齐不做新玩法；渲染层不得持有玩法状态；排期上按 §6 让路 |
| 打击感变化（命中停顿/震屏/镜头） | 中/高 | **先迁常量再冻结契约**：目前 `BALANCE` 里只有 `combat.hitstop = 0.055`（`src/data/config.js:64`）；处决半径 72、回血 18、回灵 30、处决 `hitstop 0.12`、`shake 12` 全部硬编码在 `src/systems/combat.js:232-240`。3D 层只读 `BALANCE`，震屏映射为相机偏移，不改 `dt` |
| 范围蔓延到第三人称/整个战役 | 高/高 | G1/G2/G3 三道门；M5.2 未过 G2 不启动；不移植内容量 |
| WebGL2 不可用/驱动异常 | 低/中 | 启动探测；失败直接回退 2.5D 主干，3D 仅作预览站 |
| 存档坐标语义变化 | 低/中 | v2 schema 不变；`x/y` 继续作为玩法平面坐标；3D 仅做视觉映射 |
| 画质档与存档互相覆盖 | 中/中 | `save.js:28` 会把整个 `settings` 存进存档、`main.js:82` 载入时 `Object.assign` 覆盖；3D 画质档必须另开命名空间（见 3.2） |

> **M5 前置项（P0，3D 不动工）**：把 `src/systems/combat.js:232-240` 的 `72 / 18 / 30 / hitstop 0.12 / shake 12`
> 迁入 `BALANCE.combat`（新增 `execute.range / heal / qiReward / hitstop / shake`），并在 `scripts/smoke.mjs` 里断言这些数值。
> 否则「时序常量全在 `BALANCE`」不成立，3D 适配层也没有可比对的单一真源。

---

## 3. 最小可行路径

### 3.1 总体策略：先换背景，再换实体，最后换相机

| 阶段 | 内容 | 玩家看到什么 | 通过条件 |
|---|---|---|---|
| M5.0 3D 城市背景 | Three.js 渲染城市体块、道路、天空、雾、雨、霓虹；玩家/敌人/载具仍是 2D 画布覆盖层 | 仍是俯视/斜俯视，但城市有真实体块与灯雾 | 同存档可读；1080p 高画质 p95 ≥55fps；相机映射无漂移 |
| M5.1 等距 3D 实体 | 实体改低模 3D，战斗预警改地面贴花，保留等距相机与锁定 | 更像 3D 动作游戏，但视角仍受控 | 架势破防/处决可读性通过；17 敌 + 雨预算通过 |
| M5.2 第三人称（可选） | 跟随相机、锁定、越肩、载具视角 | 传统第三人称动作 | 仅 G2 通过后立项；否则不做 |

这个顺序的好处：M5.0 就能验证最容易出问题的两件事——**相机/坐标映射**与**性能**，而战斗逻辑一行不改。
即使 M5.0 失败，损失的也只是渲染层，系统层与主干完全不受影响。

### 3.2 渲染适配器契约（建议）

3D 后端实现与 `Renderer` 相同的最小接口，`main.js` 不改：

```js
// experiments/m5-3d/src/renderer3d.js（示意，不在本单提交）
export class Renderer3D {
  constructor(canvas2d, overlay2d) {}
  resize() {}               // 必须自绑 window.resize：main.js 从不调它
  updateCamera(dt, target, combat, zoom) {}
  render(state) {}          // state 与 2.5D 完全相同
  worldToScreen(x, y) {}
  screenToWorld(sx, sy) {}  // 斜视相机：屏幕射线与 y=0 平面求交
  get ctx() {}              // 返回 2D overlay ctx，供 OS / HUD 使用（main.js:440）
  get canvas() {}           // postfx.js:95 直接读 r.canvas 当 Bloom 源
  width = 0;                // postfx.js:82 读 r.width / r.height / r.dpr
  height = 0;
  dpr = 1;
  settings = null;
  camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0 };
  postfx = { resize() {} };
}
```

约束：

- `render(state)` 只读状态，不写玩法数据；所有判定仍由 `combat / enemies / missions` 完成。
- `worldToScreen` / `screenToWorld` 必须严格互逆，否则交互提示、伤害飘字、任务标记会漂移。
- **双画布要算双重填充率。** WebGL 主画布 + 2D overlay 各占一份全屏带宽，overlay 即使只画 HUD 也要整屏合成；
  DPR 上限与主干对齐（`renderer.js:27` 把 dpr 夹到 2），但 3D 档位建议 high ≤1.5 / medium ≤1.25 / low ≤1.0，
  并在 bench 里单独记录 overlay 合成耗时，避免把「3D 跑不动」误判成「overlay 画得慢」。
- **`settings.quality` 是共享字段，会互相覆盖。** `save.js:28` 把整个 `settings` 写进存档，`main.js:82` 载入时
  `Object.assign(this.settings, save.settings)`。3D 实验的画质档与渲染开关**不得**塞进同一个对象，
  必须另建 `renderer3d.quality` 之类的命名空间，否则 2.5D 存档与 3D 档位会互相踩。
- OS 打开时世界冻结，overlay 照常绘制；存档仍由 `save.js` 负责，3D 层不得新增存档字段。

### 3.3 目录与门禁隔离

```
experiments/m5-3d/
  index.html            # 独立入口，不链接到 main 的 index.html
  vendor/three.min.js   # 本地 vendored，零 CDN
  src/renderer3d.js
  src/scene/            # 城市、灯光、雨、材质
  src/adapters/         # HUD/OS overlay、FX 消费
  bench/                # ?bench=1 性能采集
```

- 不修改 `src/`、不改 `main.js`、不改 `validate.mjs` / `smoke.mjs` 的既有断言。
- 新增独立的 3D 门禁任务（语法、启动、bench），与主门禁并行，不替代主门禁。
- 注意：`validate.mjs` 会遍历全仓（排除 `.git / node_modules / dist`）对所有 `.js / .mjs` 做 `node --check`
  与相对导入解析，`experiments/` 下的 JS 也会被顺带检查——这是期望行为；**但它的资源与 DOM ID 校验只读根目录
  `index.html`（`validate.mjs:52`），不校验 `experiments/m5-3d/index.html`**：实验入口的脚本引用、`vendor/three.min.js`
  路径、缺失文件都不会被发现，只能靠独立 3D 门禁或人工核对。`smoke.mjs` 只加载主入口，不会运行 3D 实验。
- 预览通过 GitHub Pages 子路径或独立预览站发布；主干 Pages 不受影响。
  **若要进 Pages 子路径，必须改 `scripts/build.mjs:14` 的复制白名单**（当前只复制 `index.html / favicon.svg / styles / src`），
  而该文件同时是 PR #14 的改动面，存在合并冲突风险。不想碰构建脚本就只发独立预览站，并在此写明「实验产物不进 `dist/`」。

### 3.4 非目标（明确不做）

- 不把 2.5D 战役内容整体搬进 3D。
- 不在 3D 实验里新增玩法系统、敌人种类、剧情章节。
- 不为 3D 单独维护第二套存档 schema。
- 不因为 3D 预览好看而改变 M1–M4 的优先级。

---

## 4. neon-city 可反哺主干的技术点

以下 5 项按「现在就能落地」到「需要新系统」排序，均给出 `src/` 落点与预期收益。

### 4.1 静态几何合批 → 分块静态图层缓存

- **neon-city 做法**：墙体、路缘、草地、车道线、灯杆各合并为 1 个 mesh（`js/game.js:288–306`），路灯是单个 Points、树是 2 个 InstancedMesh，静态城市合计约 10 个 draw call。
- **2D 对应**：把地面、道路、建筑底座/立面按 600×600 分块预渲染到离屏画布，按相机视野 LRU 取用；
  招牌、亮窗、霓虹脉冲、实体仍逐帧绘制。
- **落点**：`src/world/city.js` 增加 chunk 索引（只加数据，不改生成结果）；`src/render/renderer.js` 的
  `drawGround / drawRoads / drawBuilding` 改为 chunk 合成 + 动态层。
- **收益**：每帧建筑绘制从「视野内逐栋渐变/描边」降为约 8–15 次 `drawImage`（600×600 分块、1080p 视野估算）。
- **视野实测**（`seed = WORLD.seed`，1920×1080，按 `renderer.js` 现有 `getNearbyBuildings / getNearbyLights` 半径、150 世界单位网格采样）：

  | 相机 zoom | 视野内建筑（最小–最大 / 均值） | 视野内光源（最小–最大 / 均值） |
  |---|---|---|
  | 1.0 | 25–123 / 76 | 10–72 / 42 |
  | 0.85 | 30–147 / 89 | 11–86 / 52 |
  | 0.7 | 44–188 / 111 | 18–107 / 68 |

  全城共 **284 栋建筑、254 个光源**。`ARCHITECTURE.md:64-65` 写的「可见建筑 ≤120 栋 / 光源叠加 ≤60」是文档预算，
  代码并未强制裁剪：zoom 1.0 的中位区靠近预算，zoom 0.85 已达 147 栋 / 86 光源，zoom 0.7 远超。原文「≤120 栋」不成立。
- **代价/风险**：显存与内存（600×600×4B ≈ 1.37MB/块；建议每档 LRU ≤8 块、2 个缩放档合计 ≈22MB；
  原文「16 块 × 2 档 ≈20–25MB」按算术应约 44MB，故下调块数）；缩放档切换需重建缓存。
- **注意**：静态缓存只能烘焙「不随昼夜变化」的底座；亮窗与霓虹必须留在动态层，否则夜景失去呼吸感。

### 4.2 预生成光晕 sprite → 光照层降 CPU

- **neon-city 做法**：路灯用 Points + 加色 sprite，一次绘制全部光点，不在每帧创建几何。
- **2D 对应**：预生成 4 张 256×256 的径向光晕（暖黄/青/紫/红），`drawImage` 缩放 + `globalAlpha` 着色，
  替代 `drawLighting` 中每个光源每帧 `createRadialGradient`。
- **落点**：`src/render/renderer.js:977 drawLighting`（当前每个光源每帧 `createRadialGradient`）+ 构造函数/resize 预生成。
  **代码里没有 60 的光源上限**：`city.getNearbyLights` 按视野半径返回全部命中光源；上表实测 zoom 0.85 已达 86、zoom 0.7 达 107，
  且 `main.js` 还会额外叠加玩家提灯/车灯/裂隙光源。原文「架构预算上限 60」不成立，预算应按「zoom 0.7 峰值 ≈110」重设。
- **收益**：夜间光照 CPU 明显下降；低画质档可进一步减半光源数（须同步改 `drawLighting` 的光源采样，而不是只改文档）。
- **代价/风险**：缩放可能产生色带，需用更大 sprite 或预模糊；颜色变体用图集，避免运行时染色开销。

### 4.3 昼夜窗灯状态机 → 强化「双面城市」

- **neon-city 做法**：窗户按占用状态点亮，白天基本不发光，夜间随机亮起并保持稳定。
- **2D 现状**：`city.makeWindows`（`src/world/city.js:196-213`）只生成 `warm/phase`，`renderer.js:444` 的
  `glow = (0.35 + 0.45 * amb.night) * flick` 让所有窗户在白天也有 0.35 基础亮度，夜间统一加亮，缺少「有人/没人」的差异。
- **落点**：`src/world/city.js:makeWindows` 增加确定性 `lit` 与 `floor` 字段；`src/render/renderer.js` 亮窗段
  按 `nightFactor` 做 0.08 的交叉淡入，并按 `lit` 区分暖光/冷反射。
- **收益**：白天立面更干净、夜间楼宇有生活感；直接服务「昼夜两面都成立」的设计支柱。
- **代价/风险**：白天立面可能显平，需要玻璃反射渐变补层次；`lit` 必须走种子 RNG，保持城市可复现。

### 4.4 AI 交通路口决策 → 活城市（新系统）

- **neon-city 做法**：车道偏移、节点吸附、路口让行、前向障碍刹车、行人惊慌逃散。
- **2D 现状**：`city.carSpawns` 已生成 109 个车辆锚点，但 `main.js:123` 只把它们变成停放的 `Vehicle`，没有 AI 交通。
- **落点**：新增 `src/systems/traffic.js`（或 `src/entities/traffic.js`），复用 `Vehicle` 物理与
  `city.isRoad / collideCircle`；在 `main.js` 初始化时接管一部分锚点车辆；玩家仍可随时抢车。
- **收益**：白天玩法密度与城市可信度提升；与通缉/撞击/抢车系统天然联动。
- **代价/风险**：CPU 与寻路 bug；建议上限 12 辆 AI 车、15Hz 分帧更新、只与相邻两个街区做避让；
  路线必须确定性种子化，便于复现与回归。
- **注意**：这是唯一需要新玩法系统的反哺项，建议单独立 Issue，不与 3D 实验捆绑。

### 4.5 小地图底图缓存 → HUD 降 CPU

- **neon-city 做法**：小地图从预计算的城市节点绘制，不逐帧遍历全部几何。
- **2D 现状**：`src/systems/hud.js:drawMinimap`（`hud.js:109`）每帧遍历 `city.buildings` 全量绘制。
- **落点**：`src/systems/hud.js` 预渲染 512×512 静态底图（道路/建筑），运行时只做旋转平移；
  香火/裂隙/敌人/任务标记仍逐帧绘制。
- **收益**：HUD CPU 下降，低端设备更稳；实现成本低、风险低，可独立合并。
- **代价/风险**：香火点亮/裂隙封印后需局部重绘或把状态标记留在动态层（推荐后者）。与 #5 地标有交集：地标一旦加入，底图要重烘。

> 优先级建议：4.5（最低风险）→ 4.2 → 4.3 → 4.1 → 4.4（需新系统）。
> 前三项不依赖 3D，也不改变玩法，适合作为 M1 的性能与氛围补强。

---

## 5. 3D 化后「不退化」的验证方案

### 5.1 架势破防与处决

**要证明的不是「看起来像」，而是「判定与时机完全一致，且可读」。**

1. **逻辑不变性（自动化）**
   - 在 3D 适配层跑纯逻辑用例（不依赖 WebGL）：同 seed、同 dt 序列下，17 敌包围玩家，强制某敌架势归零。
   - 断言：`state === 'stagger'`、破防窗口时长、处决半径 72、回血 18、回灵 30、`hitstop 0.12 / shake 12`
     与 2.5D 逐项相等（这些值须先按 2.5 前置项迁进 `BALANCE.combat.execute`，断言读 `BALANCE` 而不是抄数字）；
     连续 600 帧无异常。
   - 对照方法：同一脚本分别跑 2.5D 与 3D 适配层，输出事件时间线，差异必须为 0 帧。
2. **视觉可读性（人工 + 截图）**
   - 破防预警使用地面金环 + 头顶「破」字 billboard；环宽不低于 24px（1080p、最远相机距离）。
   - 处决瞬间保留 0.12s 命中停顿与 12 单位震屏；镜头推近位移不超过 12px，且不改变判定与输入窗口。
   - 建筑遮挡：战斗贴花只与地面做深度测试，不与墙体互遮；敌人轮廓在遮挡时以 1px x-ray 描边提示。
3. **验收**
   - 白天/夜晚/雨夜各录 10s：从「预警出现」到「破防」到「处决提示」三步，评审能在 0.2s 内辨认。
   - 若任一场景出现「看不见预警」或「处决按不出来」，直接判 REQUEST_CHANGES，不进入 M5.2。

### 5.2 霓虹辨识度

1. **基线**：以 v0.2.0 的 5 张夜景截图（中央广场 + 四城区各 1 张）为基线，固定机位、固定时间 `time=0.9`。
   若 #5 地标或 §6 中任一单先落地，基线必须重拍。
2. **量化指标**（同机位 3D 截图对比）：
   - 平均亮度差 ≤ 15%，平均饱和度差 ≤ 12%；
   - 霓虹像素占比 ≥ 基线的 80%；
   - 中央广场单屏可见招牌 ≥ 8 块，普通街区 ≥ 4 块；
   - 四城区色键仍可区分（central 青、old 金、harbor 玉、myth 紫）。
3. **人工盲测**：4 张关闭 UI 的截图，3 名评审 5 秒内说出城区；正确率 ≥ 75%，否则补地标或调色。
4. **地标**：M1 规划的钟楼、跨江大桥、古牌坊、废弃庙宇，在 3D 中必须有可识别剪影；不能只靠颜色区分。
5. **湿地反射**：保留「霓虹在地面拉出光带」这一 2.5D 已成立的语言；3D 用平面反射或屏幕空间条带近似，
   不允许为了性能直接删掉反射（会显著降低辨识度）。

### 5.3 夜间 17 敌 + 雨的帧率

**复现条件（与 Issue 口径一致）**

- `env.time = 0.85`（`nightFactor = 1`）；
- `heat < BALANCE.heat.threshold`，区域控制度 `0.5`；
- 按 `src/main.js:258` 的刷新上限公式
  `floor((5 + night*12 + (heat > BALANCE.heat.threshold ? 4 : 0)) * (1.35 - control*0.7))`：
  `night = 1`、`control = 0.5`、heat 未超阈值时 cap = **17**；heat 超阈值时 cap = **21**。
  所以基准场景必须显式锁定 `heat < BALANCE.heat.threshold`，否则复现出来的不是 17 敌；
- `env.weather = 'rain'`，`rainIntensity → 0.85`（`environment.js:68` 的 `targetRain`），同时保留全城建筑、霓虹、车辆与 HUD。

**性能预算（1080p）**

| 档位 | 帧时间 p95 | 1% low | draw call | 三角形 | 说明 |
|---|---:|---:|---:|---:|---|
| high | ≤ 18ms（≥55fps） | ≥45fps | ≤150 | ≤600k | 独显/近三年核显 |
| medium | ≤ 22ms（≥45fps） | ≥35fps | ≤110 | ≤420k | 关闭部分 Bloom/阴影，雨量 70% |
| low | ≤ 33ms（≥30fps） | ≥25fps | ≤80 | ≤250k | 关闭 Bloom、雨量 50%、动态分辨率 0.8× |

附加硬指标：

- 雨粒子 ≤ 5000，单 draw call，缓冲区复用，禁止每帧新建几何；
- 17 敌 + 玩家 + 全量 109 车 + 全量 57 行人（`city.carSpawns` = 109、`city.npcSpawns` = 57，按 `WORLD.seed` 实测；
  原文「约 50」偏低），10 分钟内存增长 ≤ 10%，无持续上升；
- 动态分辨率只在 p95 连续 5s 超目标时降到 0.8×，最低 0.67×，且 HUD 与 overlay 不受影响。

**测试方法**

- 新增 `?bench=1`：固定路线/固定刷怪/固定天气跑 60s，输出 p50/p95/1% low、`renderer.info.render.calls`、
  triangles、JS heap、GPU 型号；overlay 合成耗时单列。
- FPS 只在**真实 GPU、有头浏览器**上采信；无头 SwiftShader、虚拟机、远程桌面不作为验收证据
  （与 QUALITY_GATE 对「最低帧需附同机证据」的要求一致）。
- 每种档位跑 3 次取中位数；同时附任务管理器/浏览器 GPU 信息截图。
- 10 分钟 soak：无报错、无内存爬升、无 draw call 泄漏。

### 5.4 统一验收表

| 类别 | 通过线 |
|---|---|
| 系统一致性 | 存档 v2 往返字段一致；OS 8 应用可开合；同输入下 `progression.mod` 与 2.5D 完全相等；动态事件可推进/完结 |
| 战斗 | 破防/处决事件时间线与 2.5D 零帧差异；三场景预警可辨认 |
| 视觉 | 亮度/饱和度/霓虹占比达标；四区盲测 ≥75%；地标剪影可识别 |
| 性能 | 17 敌 + 雨达到对应档位 p95/1% low；10 分钟内存稳定 |
| 稳定 | 60s bench + 10min soak 无异常；刷新/切画质不崩；`settings` 与存档互不覆盖 |
| 兼容 | 最新 Chrome/Edge；WebGL2 探测失败时回退 2.5D，不白屏 |

---

## 6. 与 #4 / #5 / #6 / #8 的排期耦合

M5 不是孤立实验：它和 M1/M2/M4 的四张单在**同一批文件**上重叠。总原则：**M5.0 只碰 `experiments/`，才敢与
M1–M4 并行；M5.1 起必须让路给玩法单，不许两边同时改 `renderer.js`。**

| 序 | 单 | 规模 | 主要触碰文件 | 依赖 | 与 M5 的耦合 | 验收要点 |
|---|---|---|---|---|---|---|
| 1 | #4 妖祟扩展 | L | `src/entities/enemies.js`、`src/data/config.js`、`src/render/renderer.js` | **PR #13 合并前只做逻辑** | 与 M5.1 敌人 3D 表现强耦合：敌人行为与预警结构一改，3D 贴花层要重接，所以先落逻辑、再开 M5.1 表现 | 新妖祟能在 `night > 0.5` 刷新；预警扇形/圆环与 `BALANCE` 同源；现有 4 类敌人与 17 敌 cap 的 smoke 断言不回归 |
| 2 | #6 白天密度 | M | `src/systems/missions.js`、`src/entities/actor.js`、`src/systems/worldstate.js` | 可与 #4 逻辑并行 | 纯逻辑、不碰渲染层，与 M5.0 零文件冲突，可并行 | 白天（`night < 0.5`）非妖祟活动密度上升且 CPU 不超预算；`worldstate.controlAt` 语义不变 |
| 3 | #8 动态配乐 | M | `src/core/audio.js` | 依赖 PR #13 的战斗事件 | 与渲染无关，可与 M5.0 并行；M5.1 之后若要加声像/距离衰减（见 2.1），必须在 #8 之后一次性改 `audio.js`，避免二次返工 | 昼/战斗/Boss 三层编曲可切换；静音、音量与 `settings` 一致；零新增依赖 |
| 4 | #5 四区地标 | L | `src/world/city.js`、`src/render/renderer.js`、`src/systems/hud.js` | 依赖 PR #13 与 **4.3 窗灯状态机** | 冲突最大：同时动城市数据、渲染表现与小地图底图；必须排在 M5.0 相机映射验收之后，且**先做 2.5D 实现**（4.3 → 地标 → 3D 对齐） | 四区地标剪影与小地图可辨识；窗灯 `lit` 走种子 RNG，同 seed 可复现；`hud.js` 底图缓存（4.5）与地标同步重烘 |

**建议执行顺序**：#4（逻辑）→ #6（并行）→ #8 → #5，其中 **#5 卡在 M5.0 之后**；M5.0 自身只新增
`experiments/m5-3d/`，与四单零文件冲突，可与 #4 逻辑、#6、#8 并行开跑。

**两条硬约束**（写进各自工作单的边界段）：

- #4 / #5 / #8 期间不得修改 `experiments/`；M5.0 期间不得修改 `src/`（这正是 1.2 的边界）。
- 若 #5 先于 M5.0 落地，M5.0 的相机映射验收须换用带地标的新场景重录，5.2 的 5 张夜景基线同步重拍。

---

## 7. `crimson-oath` 处理建议

~~建议：归档（Archive）~~ **【已被 2026-12-24 总监终审裁决否决：`crimson-oath` 作为独立 3D 动作仓库保留并维持 Pages 开放。本节后续文字仅作历史评估存档，不作为执行依据】**

理由：

1. 仓库 0 文件、无提交、Pages 404，没有任何需要保留的实现；它当前唯一的作用是让协作者误以为存在第三个 3D 项目。
2. `neon-city` 已经承担「3D 技术验证/前传试玩」的角色，`great_game` 是唯一主干；再保留一个空仓库只会分散注意力。
3. 删除仓库会破坏可能存在的 Issue/PR 链接与外部引用；归档是更稳妥的做法。

具体动作（需总监确认后执行）：

- Settings → Archive this repository；
- 关闭 GitHub Pages（或保持 404，但不再作为入口宣传）；
- 保留 Issue #1，内容改为三行跳转：主干 `great_game`、前传试玩 `neon-city`、3D 评估见 `great_game` Issue #10；
- 仓库描述改为「已归档，请前往 HONG0430i/great_game 或 HONG0430i/neon-city」，避免中文乱码；
- **不填充内容、不新建代码、不迁移任何文件。**

若总监希望保留一个占位入口，最低成本方案是只加一个 `README.md`（三行跳转）并归档，不做 Pages。

---

## 8. 决策门与排期建议

| 门 | 时点 | 必须证明 | 未通过的处理 |
|---|---|---|---|
| G0 | 本 Issue 评审 | 总监同意 M5 作为隔离实验立项 | 不启动，本文存档 |
| G1 | M5.0 完成（约 5–7 人日） | 3D 城市场景 + 2D 实体；同存档可玩；1080p 高画质 p95 ≥55fps；相机映射零漂移 | 停在技术演示，不进入实体 3D |
| G2 | M5.1 完成（再 6–9 人日） | 破防/处决可读性通过；17 敌 + 雨性能达标；霓虹指标达标 | 3D 仅作前传演示，主干继续 2.5D |
| G3 | M5.2 立项前 | G2 全绿 + 第三人称样机 1 周内可演示 | 不做第三人称 |

**G1 前置检查**（不通过不排期）：(a) 2.5 的时序常量已迁入 `BALANCE` 并有 smoke 断言；(b) §6 的四单排期已确认，
至少 #5 已明确让路到 M5.0 之后。

**硬性停止条件**（任一触发即暂停实验并向总监报告）：

- 需要修改 `main` 的运行时代码或主存档 schema；
- 连续两次性能验收不达标且无明确优化项；
- G1 超过两周仍无可演示版本；
- 3D 实验开始挤占 M1–M4 的评审与合并节奏（即 §6 的让路规则被打破）。

---

## 9. 附：评估依据

- `docs/ROADMAP.md`（M5 裁决与边界）
- `docs/QUALITY_GATE.md`（自动门禁、评审清单、性能与证据要求）
- `docs/ARCHITECTURE.md`（模块地图、`ctx` 契约、渲染接口、性能预算：`ARCHITECTURE.md:64-65` 的 ≤120 栋 / ≤60 光源为文档预算，实测已超）
- `docs/DESIGN_BIBLE.md`（双面城市、有分量的战斗、克制的东方叙事）
- `src/main.js`（渲染接缝、循环、`window.__NIGHTWATCH__` 契约；`main.js:258` 刷怪 cap、`main.js:355` 鼠标反投影、`main.js:440` OS overlay）
- `src/render/renderer.js`（分层管线、建筑/窗户/光照实现；`renderer.js:22-27` resize 自绑与 DPR 夹取、`renderer.js:444` 窗灯亮度、`renderer.js:977` drawLighting）
- `src/render/postfx.js`（CPU 后期与自适应降级；`postfx.js:82` 取宽高/DPR、`postfx.js:95` 取 `r.canvas`）
- `src/systems/{os,progression,worldstate,combat,hud}.js`（`combat.js:232-240` 处决常量、`hud.js:109` 小地图）
- `src/core/save.js`（v2 字段与 v1 迁移；`save.js:28` settings 整包落盘）
- `src/world/{city,environment}.js`（`city.js:196-213` makeWindows、`environment.js:68` 雨量目标）
- `scripts/{validate,build,smoke}.mjs`（`validate.mjs:52` 只校验根 `index.html`、`build.mjs:14` Pages 复制白名单、`smoke.mjs` 780 帧）
- `neon-city` main `1b281ea8`：`js/game.js`（几何合并 `288–306`、光照）、`js/weather.js:532/540`、`js/wanted.js:226/243`、`js/damage.js:279/296`（monkey-patch 注入点）
- Issue #4 / #5 / #6 / #8 与 PR #13 / #14（排期耦合，见 §6）
- Issue #10 总监裁决与验收标准

> **数字口径**：文中标「实测」的数字，均指在 `great_game` v0.2.0（`WORLD.seed`）上跑脚本统计——城市计数用
> `new City(WORLD.seed)`；视野计数用 `getNearbyBuildings / getNearbyLights` 在原半径公式下按 150 世界单位网格
> 采样 1920×1080 视口（取最小/最大/均值）。无法本地核实的数字一律标「待实测」，不写估计值。
