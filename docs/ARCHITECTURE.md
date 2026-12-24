# 架构与扩展点

## 运行模型

- 纯浏览器原生 ES Modules，无打包器、无第三方库。`index.html` → `src/main.js` 引导。
- 游戏循环：单 `requestAnimationFrame`，`dt` 上限 0.05s；命中停顿通过冻结世界更新实现，不阻塞渲染。
- 世界坐标 4800×4800，相机平滑跟随 + 前瞻 + 震动；渲染/碰撞均按视野裁剪。

## 模块地图

| 文件 | 职责 | 允许被谁调用 |
|---|---|---|
| `src/data/config.js` | 数值表、调色板、城区、符箓、文案 | 全体（只读常量） |
| `src/core/utils.js` | 数学、确定性 RNG、AABB/圆碰撞、色彩插值 | 全体 |
| `src/core/input.js` | 键位映射、按下沿、鼠标坐标 | `main.js` / `systems/*` |
| `src/core/audio.js` | WebAudio 程序化音乐与音效 | `main.js` / `systems/*` / `entities/*` |
| `src/core/save.js` | localStorage 存档读写 | `main.js` |
| `src/world/city.js` | 城市生成、碰撞查询、城区/光源/锚点 | `main.js` / `render` / `systems` |
| `src/world/environment.js` | 昼夜、天气、大气粒子、环境色 | `main.js` / `render` |
| `src/entities/actor.js` | 玩家状态机与属性 | `main.js` / `systems/combat` |
| `src/entities/vehicle.js` | 车辆物理与撞击 | `main.js` / `render` |
| `src/entities/enemies.js` | 妖祟/妖王 AI、预警、架势 | `main.js` / `systems/combat` |
| `src/systems/combat.js` | 连招判定、符术、弹道、粒子/刀光/飘字、打击感 | `main.js` |
| `src/systems/missions.js` | 委托状态机、对白、横幅、交互目标 | `main.js` |
| `src/systems/hud.js` | 所有屏幕内 HUD 与小地图 | `main.js` |
| `src/render/renderer.js` | 2.5D 分层渲染、深度排序、光照、天气 | `main.js` |
| `src/main.js` | 组装、状态机、刷怪、交互、存档 | 入口 |

## 关键接口约定

**`Game.update(dt)` 构造的 `ctx` 对象**是系统间通信的唯一上下文：

```js
{
  player, city, env, enemies, vehicles, npcs,
  combat, missions, input, audio,
  fx: combat,
  missiles: combat.missiles,
  hitstop(t), shake(v), notify(msg, tone),
  spawnEnemy(type, x, y), onKill(enemy)
}
```

**`Renderer.render(state)` 期望 `state` 至少包含**：
`city, env, player, enemies, vehicles, npcs, combat, missions`。

**敌人伤害协议**：`Enemy.damage(amount, posture, fromX, fromY, audio, fx)`
返回 `true`（普通命中）、`'stagger'`（破防）、`'dead'`（死亡）、`false`（无效）。

**玩家受伤协议**：`Player.damage(amount, fromX, fromY, audio)`
返回 `true`（受伤）、`'parry'`（弹反成功）、`false`（无敌帧忽略）。

## 推荐扩展点（按 Issue 认领）

1. **新敌人**：在 `src/entities/enemies.js` 的 `ENEMY_TYPES` 增加配置，并在 `Enemy.update` 里增加专属行为分支；同步在 `main.js:updateSpawning` 的权重表加入刷新条件。
2. **新符箓**：在 `src/data/config.js:TALISMANS` 增加条目，在 `src/systems/combat.js:castTalisman` 增加效果分支。
3. **新城区/地标**：在 `src/world/city.js:generate` 扩展分区规则；`districtAt` 必须同步更新；在 `renderer.js` 增加专属绘制。
4. **新委托**：在 `src/systems/missions.js:CONTRACTS` 追加契约并扩展 `checkCompletion` / `objectiveText` / `waypoint`。
5. **新 HUD 元素**：只改 `src/systems/hud.js`，不要触碰 renderer 的世界层。
6. **新音效**：在 `src/core/audio.js:sfx` 的 switch 中增加 case。

## 性能预算（1080p / 60fps）

- 每帧可见建筑绘制 ≤ 120 栋（视野裁剪已内建）
- 同时存活敌人 ≤ 25，粒子 ≤ 400，光源叠加 ≤ 60
- 禁止每帧创建大型数组或重建渐变超过 80 次
- 城市生成必须在 100ms 内完成（保持确定性 RNG）

## 调试接口

浏览器控制台可访问 `window.__NIGHTWATCH__`（Game 实例），便于协作 AI 自检：
```js
__NIGHTWATCH__.env.time = 0.9;        // 立即入夜
__NIGHTWATCH__.player.coins += 500;   // 测试经济
__NIGHTWATCH__.missions.index = 2;    // 跳到 Boss 委托
```
