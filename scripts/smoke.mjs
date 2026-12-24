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

console.log(`PASS: 冒烟测试通过 · 建筑 ${game.city.buildings.length} · 车辆 ${game.vehicles.length} · 妖祟 ${game.enemies.length} · 香火 ${game.city.shrines.length} · 裂隙 ${game.city.rifts.length}`);
