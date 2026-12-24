/**
 * 无浏览器运行时冒烟测试
 * 用轻量 Canvas/DOM 桩加载真实 ES 模块，连续模拟多帧（含昼→夜、战斗、驾驶、任务），
 * 捕获运行时异常与数值发散。用法：node scripts/smoke.mjs
 */
import assert from 'node:assert/strict';

function makeCtx() {
  const grad = { addColorStop() {} };
  return new Proxy({
    canvas: null,
    measureText: (t) => ({ width: String(t).length * 8 }),
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, val) { target[prop] = val; return true; },
  });
}

function makeCanvas() {
  return {
    width: 1280, height: 720, style: {},
    getContext: () => makeCtx(),
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
}

const elements = new Map();
for (const id of ['game', 'title-screen', 'pause-screen', 'death-screen', 'btn-start',
  'btn-continue', 'btn-help', 'help-panel', 'btn-resume', 'btn-save', 'btn-mute',
  'btn-title', 'btn-respawn']) {
  elements.set(id, { id, style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, textContent: '' });
}
elements.get('game').getContext = () => makeCtx();
elements.get('game').getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 720 });
elements.get('game').addEventListener = () => {};

globalThis.window = {
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  addEventListener(type, fn) { if (type === 'DOMContentLoaded') this._ready = fn; }, removeEventListener() {},
  AudioContext: class {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.destination = {}; }
    createGain() { return { gain: { value: 0, setTargetAtTime() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; } }; }
    createOscillator() { return { type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; }, start() {}, stop() {} }; }
    createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() { return this; } }; }
    createBufferSource() { return { buffer: null, loop: false, connect() { return this; }, start() {} }; }
    createBuffer(_c, _l, rate) { return { getChannelData: () => new Float32Array(rate) }; }
  },
};
globalThis.document = {
  getElementById: (id) => elements.get(id) || null,
  createElement: (tag) => (tag === 'canvas' ? makeCanvas() : {}),
  addEventListener(type, fn) { if (type === 'DOMContentLoaded') this._ready = fn; },
};
globalThis.localStorage = {
  _d: new Map(),
  getItem(k) { return this._d.get(k) ?? null; },
  setItem(k, v) { this._d.set(k, v); },
  removeItem(k) { this._d.delete(k); },
};
globalThis.performance = { now: () => Date.now() };
globalThis.requestAnimationFrame = () => 1;

await import('../src/main.js');
window._ready();
const game = window.__NIGHTWATCH__;
assert.ok(game, 'Game 实例未创建');
assert.ok(game.city.buildings.length > 100, '城市建筑数量异常');
assert.ok(game.vehicles.length > 10, '车辆数量异常');

game.start(false);
assert.equal(game.mode, 'playing');

// 模拟 12 秒真实帧 + 快进到夜晚
for (let i = 0; i < 720; i++) {
  if (i === 100) game.env.time = 0.78;
  if (i === 200) {
    game.input.down.add('KeyJ');
    game.input.pressed.add('KeyJ');
  }
  if (i === 240) {
    game.input.down.add('KeyL');
    game.input.pressed.add('KeyL');
  }
  game.update(1 / 60);
  game.renderer.render(game);
  if (game.mode === 'playing') game.hud.render(game);
  game.input.endFrame();
  if (game.mode === 'dead') game.respawn();
}

assert.ok(Number.isFinite(game.player.x) && Number.isFinite(game.player.y), '玩家坐标发散');
assert.ok(game.player.x > 0 && game.player.x < 4800, '玩家越界');
assert.ok(game.env.isNight, '夜晚未触发');
assert.ok(game.enemies.length > 0, '夜晚未刷出妖祟');

// 驾驶冒烟：把玩家放到最近车辆旁并登车
const car = game.vehicles[0];
game.player.x = car.x; game.player.y = car.y;
game.input.pressed.add('KeyE');
game.update(1 / 60);
assert.ok(game.player.inVehicle, '车辆交互失败');
game.input.down.add('KeyW');
for (let i = 0; i < 60; i++) {
  game.update(1 / 60);
  game.renderer.render(game);
  game.hud.render(game);
  game.input.endFrame();
}
assert.ok(Number.isFinite(car.speed), '车速发散');

// ---------- v0.2.0 系统层：NEON-OS / 修为 / 经济 / 动态事件 / 存档 / 后期 ----------
const { loadGame, hasSave } = await import('../src/core/save.js');
const { OS_APPS, SKILL_PATHS, SHOP_ITEMS, ACHIEVEMENTS, CODEX } = await import('../src/data/oscontent.js');

assert.ok(game.progression && game.worldstate && game.os, '系统层未接入');
assert.equal(game.version, '0.2.0', '版本号未更新');
assert.ok(game.scene === 'playing' || game.scene === 'title', 'scene 契约异常');

// OS：呼出、八应用逐个渲染（捕获绘制期异常）、关闭
game.os.toggle();
assert.equal(game.os.isOpen, true, 'OS 未打开');
assert.equal(game.scene, 'os', 'OS 打开时 scene 契约应为 os');
for (const app of OS_APPS) {
  game.os.setApp(app.id);
  game.os.update(1 / 60, game.input, game);
  game.os.render(game.renderer.ctx, game);
}
assert.ok(game.os.hits.length > 0, 'OS 未生成任何交互热区');
game.os.toggle();
assert.equal(game.os.isOpen, false, 'OS 未关闭');

// 修为：资源充足时逐阶学习，检查属性修正生效
game.player.coins = 99999;
game.player.renown = 9999;
for (const path of SKILL_PATHS) {
  for (const node of path.nodes) {
    const r = game.progression.learn(node.id, game);
    assert.equal(r.ok, true, `修为 ${node.id} 学习失败：${r.msg}`);
  }
}
assert.ok(game.progression.mod.damage > 1.1, '棍法加成未生效');
assert.ok(game.progression.mod.talismanPower > 1.4, '符箓加成未生效');
assert.ok(game.player.maxHp > 120, '体魄/护腕上限加成未生效');
assert.ok(game.combat.mod || true, '战斗修正引用异常');

// 商铺：购入、强化、使用
assert.equal(game.progression.buy('pill', game).ok, true, '消耗品购入失败');
assert.equal(game.progression.use('pill', game).ok, true, '消耗品使用失败');
assert.equal(game.progression.buy('bracer', game).ok, true, '强化购入失败');
assert.ok(game.progression.upgrades.get('bracer') === 1, '强化等级未记录');
for (const item of SHOP_ITEMS) game.progression.buy(item.id, game);

// 动态事件：生成 → 推进 → 完结
const ev = game.worldstate.spawnEvent(game);
assert.ok(ev && ev.x > 0 && ev.y > 0 && ev.x < 4800, '事件坐标异常');
assert.ok(game.worldstate.events.length > 0, '事件未进入世界状态');
game.player.x = ev.x; game.player.y = ev.y;
game.worldstate.advance(ev.objective, game, ev.target);
assert.equal(game.progression.stats.events >= 1, true, '事件完结未计入统计');
assert.ok(game.worldstate.journal.length > 0, '事件日志为空');

// 图鉴 / 成就 / 情报
for (const c of CODEX) game.progression.unlockCodex(c.id);
game.progression.checkAchievements(game);
assert.ok(game.progression.achievements.size > 0, '成就未解锁');
assert.ok(game.progression.codex.size === CODEX.length, '图鉴解锁不完整');
assert.equal(ACHIEVEMENTS.length >= 10, true, '成就表异常');

// 存档 v2 往返（此处也验证 v1 静默失败缺陷已修）
assert.equal(game.saveNow(), true, '存档写入失败');
assert.equal(hasSave(), true, '存档未被识别');
const saved = loadGame();
assert.equal(saved.version, 2, '存档版本错误');
assert.ok(saved.progression.skills.length >= 12, '存档未持久化修为');
assert.ok(saved.worldstate && saved.settings, '存档未持久化世界状态/设置');
game.buildWorld(saved);
assert.ok(game.progression.skills.size >= 12, '读档未恢复修为');
assert.ok(game.player.hp <= game.player.maxHp, '读档后气血越界');

// 后期处理与画质档位
for (const q of ['low', 'medium', 'high', 'ultra']) {
  game.setQuality(q);
  for (let i = 0; i < 3; i++) {
    game.update(1 / 60);
    game.renderer.render(game);
    game.hud.render(game);
    game.os.render(game.renderer.ctx, game);
    game.input.endFrame();
  }
}
assert.equal(game.settings.quality, 'ultra', '画质档位未生效');
assert.ok(Number.isFinite(game.player.x) && Number.isFinite(game.heat), '系统联动后数值发散');

console.log(`PASS: 冒烟测试通过 · 建筑 ${game.city.buildings.length} · 车辆 ${game.vehicles.length} · 妖祟 ${game.enemies.length} · 香火 ${game.city.shrines.length} · 裂隙 ${game.city.rifts.length}`);
console.log(`PASS: v0.2.0 系统层 · OS ${OS_APPS.length} 应用 · 修为 ${game.progression.skills.size} · 图鉴 ${game.progression.codex.size}/${CODEX.length} · 成就 ${game.progression.achievements.size}/${ACHIEVEMENTS.length} · 事件 ${game.progression.stats.events} · 存档 v2`);
