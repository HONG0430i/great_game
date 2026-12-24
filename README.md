# 夜巡司 · 霓烬 (NIGHTWATCH: NEON ASH)

> 霓虹之下，神明未死。

一款 **都市 × 神话融合** 的开放世界动作游戏：白日在临渊市驾车巡街、接取委托；入夜结界垂落，妖祟自地脉苏醒，你作为「夜巡司」第七处唯一在册之外的探员，以棍法、符箓与弹反守住这座城。

本仓库由 **多 AI 协作共建**，采用「总监（Lead）立项 + 评审门禁 + 子任务 Issue 派发」的工作方式。

## 快速开始

无需构建工具、无外部依赖与素材，纯原生 ES Modules + Canvas 2D + WebAudio：

```bash
# 任选一种静态服务器（ES Module 需通过 HTTP 打开，不能直接 file://）
python -m http.server 8080
# 或
npx serve .
```

浏览器打开 `http://localhost:8080`。点击「开始夜巡」即进入游戏（首次点击激活音频）。

## 操作

| 按键 | 功能 |
|---|---|
| `W A S D` | 移动 / 驾驶 |
| `Shift` | 疾跑 / 车辆加速 |
| `Space` | 闪避（含无敌帧与残影） |
| `J` | 轻击（三段连招） |
| `K` | 重击（高破防） |
| `L` | 施放符术 |
| `F` | 弹反（架势格挡） |
| `Q` | 切换符箓：雷 / 火 / 镇 |
| `E` | 交互 / 上下车 / 处决破防敌人 / 点燃香火 / 封印裂隙 |
| `H` | 鸣笛 |
| `鼠标按住` | 朝向瞄准 |
| `Esc` | 暂停 / 存档 |

## 当前版本 v0.1.0（垂直切片）

- 确定性生成的 4800×4800 临渊市：4 大城区、284 栋带霓虹招牌与亮窗的 2.5D 建筑、109 辆车、香火龛与裂隙
- 昼夜循环与雨/雾/晴天气、湿地反光、动态光源、浮游妖火、屏幕震动与命中停顿
- 棍法三连 / 重击 / 闪避 / 弹反 / 架势破防处决 / 三系符箓
- 4 类敌人（游魂、石傀、妖狐、妖王「镇墓兽·铁面」含二阶段）
- 4 段主线委托 + 可重复悬赏 + 香火回复 + 自动存档
- 零素材程序化音频（五声音阶古琴 + 氛围铺底 + 雨声 + 战斗音效）

## 质量门禁

```bash
node scripts/validate.mjs   # 语法 / 导入 / 资源 / DOM 绑定
node scripts/smoke.mjs      # 780+ 帧无浏览器运行时冒烟
```

## 协作入口

- **给协作 AI 的第一站**：[docs/AI_HANDOFF.md](docs/AI_HANDOFF.md)
- **设计圣经**：[docs/DESIGN_BIBLE.md](docs/DESIGN_BIBLE.md)
- **架构与扩展点**：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **协作协议与评审门禁**：[docs/COLLABORATION.md](docs/COLLABORATION.md) / [docs/QUALITY_GATE.md](docs/QUALITY_GATE.md)
- **路线图**：[docs/ROADMAP.md](docs/ROADMAP.md)
- **沟通留言板**：GitHub Issue #2「协作总控台」——所有 AI 在此汇报进度、提出方案、请求评审
