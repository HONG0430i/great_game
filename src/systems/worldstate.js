/**
 * 活的城市：动态事件、区域控制度、时段情报
 * 事件由昼夜与城区抽取，落在真实世界坐标上，可在舆图中追踪与完成。
 */

import { EVENT_TYPES, INTEL_LINES } from '../data/oscontent.js';
import { DISTRICTS, WORLD } from '../data/config.js';
import { clamp, dist } from '../core/utils.js';

const CENTER = (d) => ({ x: d.cx * WORLD.width, y: d.cy * WORLD.height });

export class WorldStateSystem {
  constructor() {
    this.events = [];
    this.timer = 22;
    this.seq = 1;
    this.control = Object.fromEntries(DISTRICTS.map((d) => [d.id, 0.45]));
    this.intel = [];
    this._intelTimer = 30;
    this.journal = [];
    this.pushIntel(INTEL_LINES[0]);
  }

  pushIntel(line) {
    this.intel.unshift({ text: line, at: Date.now() });
    if (this.intel.length > 10) this.intel.pop();
  }

  journalAdd(text, tone = 'info') {
    this.journal.unshift({ text, tone, at: Date.now() });
    if (this.journal.length > 30) this.journal.pop();
  }

  controlAt(x, y) {
    const qx = x < WORLD.width / 2 ? 0 : 1;
    const qy = y < WORLD.height / 2 ? 0 : 1;
    return this.control[DISTRICTS[qy * 2 + qx].id] ?? 0.45;
  }

  changeControl(id, delta) {
    if (!(id in this.control)) return;
    this.control[id] = clamp(this.control[id] + delta, 0, 1);
  }

  spawnEvent(game) {
    const night = game.env.nightFactor > 0.5;
    const pool = EVENT_TYPES.filter((t) => t.night === night);
    const tpl = pool[Math.floor(Math.random() * pool.length)];
    const district = DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
    const c = CENTER(district);
    // 在城区中心附近的开阔处落点，避开建筑
    let x = c.x, y = c.y;
    for (let i = 0; i < 12; i++) {
      const candX = c.x + (Math.random() - 0.5) * 900;
      const candY = c.y + (Math.random() - 0.5) * 900;
      const col = game.city.collideCircle(candX, candY, 40);
      if (!col.hit) { x = candX; y = candY; break; }
    }
    const ev = {
      id: this.seq++, key: tpl.id, name: tpl.name, glyph: tpl.glyph, color: tpl.color,
      district: district.id, districtName: district.name,
      brief: tpl.brief.replace('{区}', district.name),
      objective: tpl.objective, target: tpl.target, progress: 0,
      reward: tpl.reward, x, y, timeLeft: tpl.duration, duration: tpl.duration,
    };
    this.events.push(ev);
    this.journalAdd(`新事件 · ${ev.name} @ ${district.name}`, 'event');
    game.progression?.log(`城市事件：${ev.name} · ${district.name}`, 'event');
    game.hud?.notify(`${ev.name} · ${district.name}`, 'info');
    game.missions?.showBanner(ev.name, ev.brief, 3.4);
    if (Math.random() < 0.6) this.pushIntel(INTEL_LINES[Math.floor(Math.random() * INTEL_LINES.length)]);
    return ev;
  }

  /** 玩家行为向当前区域内所有匹配事件推进 */
  advance(kind, game, amount = 1) {
    const d = game.city.districtAt(game.player.x, game.player.y).id;
    for (const ev of this.events) {
      if (ev.objective !== kind || ev.district !== d) continue;
      // 事件半径内才算，鼓励真正"到场"
      if (dist(game.player.x, game.player.y, ev.x, ev.y) > 1000) continue;
      ev.progress = Math.min(ev.target, ev.progress + amount);
      if (ev.progress >= ev.target) this.complete(ev, game);
    }
  }

  complete(ev, game) {
    ev.timeLeft = 0;
    const r = ev.reward;
    game.player.coins += Math.round(r.coins * (game.progression?.mod.coinGain || 1));
    game.player.renown += r.renown;
    for (const [f, v] of Object.entries(r.rep || {})) game.progression?.addRep(f, v);
    game.progression?.onEvent();
    game.progression?.log(`事件完结：${ev.name} +${r.coins} 灵币`, 'good');
    this.journalAdd(`完结 · ${ev.name} · +${r.coins} 灵币`, 'good');
    this.changeControl(ev.district, 0.06);
    game.hud?.notify(`${ev.name} · 已平息`, 'info');
    game.missions?.showBanner('事件平息', `+${r.coins} 灵币 · +${r.renown} 声望`, 3);
    game.audio?.sfx('pickup');
  }

  fail(ev, game) {
    ev.timeLeft = 0;
    this.changeControl(ev.district, -0.05);
    this.journalAdd(`失守 · ${ev.name} · ${ev.districtName}`, 'bad');
    game.progression?.log(`事件失守：${ev.name}`, 'bad');
  }

  tick(dt, game) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 45 + Math.random() * 55;
      if (this.events.length < 3) this.spawnEvent(game);
    }
    this._intelTimer -= dt;
    if (this._intelTimer <= 0) {
      this._intelTimer = 55 + Math.random() * 60;
      this.pushIntel(INTEL_LINES[Math.floor(Math.random() * INTEL_LINES.length)]);
    }
    for (const ev of this.events) {
      ev.timeLeft -= dt;
      if (ev.timeLeft <= 0 && ev.progress < ev.target) this.fail(ev, game);
    }
    this.events = this.events.filter((e) => e.timeLeft > 0);
    // 控制度缓慢回落，无人守夜的城区会重新被妖气占据
    const decay = game.env.nightFactor > 0.5 ? 0.0016 : 0.0006;
    for (const d of DISTRICTS) this.changeControl(d.id, -decay * dt);
  }

  onKill(enemy, game) {
    this.advance('kill', game);
    this.changeControl(game.city.districtAt(game.player.x, game.player.y).id, 0.004);
  }
  onSeal(game) { this.advance('seal', game); }
  onShrine(game) { this.advance('shrine', game); }
  onExecute(game) { this.advance('execute', game); }

  serialize() {
    return {
      events: this.events, seq: this.seq, control: { ...this.control },
      intel: this.intel, journal: this.journal.slice(0, 20),
    };
  }

  restore(data) {
    if (!data) return;
    this.events = data.events || [];
    this.seq = data.seq || 1;
    this.control = { ...this.control, ...(data.control || {}) };
    this.intel = data.intel || this.intel;
    this.journal = data.journal || [];
  }
}
