/**
 * 进展系统：修为技能树、商铺经济、阵营声望、通缉、图鉴、成就与统计
 * 所有数值修正聚合成 mod，由战斗/任务/车辆系统按需读取，避免散落侵入。
 */

import { SKILL_PATHS, SHOP_ITEMS, FACTIONS, REP_TIERS, CODEX, ACHIEVEMENTS } from '../data/oscontent.js';
import { clamp } from '../core/utils.js';

const DEFAULT_MOD = () => ({
  damage: 1, postureDamage: 1, talismanPower: 1, talismanCooldown: 1,
  qiRegen: 1, maxHp: 0, maxQi: 0, moveSpeed: 1, dodgeCost: 1,
  parryWindow: 1, vehicleSpeed: 1, vehicleHp: 0, ram: 1,
  coinGain: 1, expGain: 1, healOnKill: 0, critChance: 0,
});

const MULTIPLY_KEYS = new Set(['talismanCooldown', 'dodgeCost']);
const ADD_KEYS = new Set(['maxHp', 'maxQi', 'vehicleHp', 'healOnKill']);

function applyEffect(mod, effect) {
  for (const [k, v] of Object.entries(effect || {})) {
    if (!(k in mod)) continue;
    if (MULTIPLY_KEYS.has(k)) mod[k] *= v;
    else if (ADD_KEYS.has(k)) mod[k] += v;
    else mod[k] += v; // 倍率类以 1 为基数累加
  }
}

export class ProgressionSystem {
  constructor() {
    this.skills = new Set();
    this.inventory = new Map();
    this.upgrades = new Map();
    this.rep = Object.fromEntries(FACTIONS.map((f) => [f.id, 0]));
    this.codex = new Set();
    this.achievements = new Set();
    this.stats = {
      kills: 0, executions: 0, seals: 0, shrines: 0, events: 0,
      distance: 0, maxCombo: 0, deaths: 0, playTime: 0,
      districts: new Set(),
    };
    this.mod = DEFAULT_MOD();
    this.feed = [];
    this.revealTimer = 0;
    this._achTimer = 0;
    this.log('NEON-OS 已接入第七处档案网', 'sys');
  }

  log(text, tone = 'info') {
    this.feed.unshift({ text, tone, at: Date.now() });
    if (this.feed.length > 24) this.feed.pop();
  }

  /** 重新聚合全部永久加成（原地更新，保持引用稳定） */
  computeMod() {
    const mod = this.mod;
    Object.assign(mod, DEFAULT_MOD());
    for (const path of SKILL_PATHS) {
      for (const n of path.nodes) if (this.skills.has(n.id)) applyEffect(mod, n.effect);
    }
    for (const item of SHOP_ITEMS) {
      const lv = this.upgrades.get(item.id) || 0;
      for (let i = 0; i < lv; i++) applyEffect(mod, item.effect);
    }
    // 商会声望带来的收益加成
    mod.coinGain += this.rep.guild * 0.0016;
    this.mod = mod;
    return mod;
  }

  /** 把上限类加成安全应用到玩家（可重复调用） */
  applyTo(player) {
    if (player._baseMaxHp === undefined) player._baseMaxHp = player.maxHp;
    if (player._baseMaxQi === undefined) player._baseMaxQi = player.maxQi;
    this.computeMod();
    const nextHp = player._baseMaxHp + this.mod.maxHp + (player._levelHpBonus || 0);
    const nextQi = player._baseMaxQi + this.mod.maxQi + (player._levelQiBonus || 0);
    player.maxHp = nextHp;
    player.maxQi = nextQi;
    player.hp = clamp(player.hp, 0, nextHp);
    player.qi = clamp(player.qi, 0, nextQi);
  }

  /** 玩家升级时记录等级带来的上限，避免与修为加成互相覆盖 */
  onLevelUp(player) {
    player._levelHpBonus = (player.level - 1) * 12;
    player._levelQiBonus = (player.level - 1) * 6;
    this.applyTo(player);
  }

  repTier(id) {
    const v = this.rep[id] || 0;
    let out = REP_TIERS[0];
    for (const t of REP_TIERS) if (v >= t.at) out = t;
    return out;
  }

  addRep(id, amount) {
    if (!(id in this.rep)) return;
    const before = this.repTier(id).name;
    this.rep[id] = clamp(this.rep[id] + amount, 0, 100);
    const after = this.repTier(id).name;
    if (after !== before) {
      const f = FACTIONS.find((x) => x.id === id);
      this.log(`${f?.name || id} 声望升为「${after}」`, 'good');
    }
    this.computeMod();
  }

  unlockCodex(id) {
    if (this.codex.has(id)) return false;
    const entry = CODEX.find((c) => c.id === id);
    if (!entry) return false;
    this.codex.add(id);
    this.log(`图鉴解锁：${entry.name}`, 'codex');
    return true;
  }

  /** 技能是否可修（前置与资源） */
  skillStatus(node, player) {
    if (this.skills.has(node.id)) return 'learned';
    if (node.requires.some((r) => !this.skills.has(r))) return 'locked';
    if (player.coins < node.cost.coins || player.renown < node.cost.renown) return 'poor';
    return 'ready';
  }

  learn(nodeId, game) {
    const node = SKILL_PATHS.flatMap((p) => p.nodes).find((n) => n.id === nodeId);
    if (!node) return { ok: false, msg: '无此修为' };
    const st = this.skillStatus(node, game.player);
    if (st === 'learned') return { ok: false, msg: '已修得' };
    if (st === 'locked') return { ok: false, msg: '前置未成' };
    if (st === 'poor') return { ok: false, msg: '灵币或声望不足' };
    game.player.coins -= node.cost.coins;
    game.player.renown -= node.cost.renown;
    this.skills.add(node.id);
    this.applyTo(game.player);
    this.log(`修得「${node.name}」`, 'good');
    game.audio?.sfx('pickup');
    this.checkAchievements(game);
    return { ok: true, msg: `修得 ${node.name}` };
  }

  priceOf(item) {
    return Math.round(item.price * (1 - clamp(this.rep.guild * 0.002, 0, 0.22)));
  }

  buy(itemId, game) {
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return { ok: false, msg: '无此物' };
    const price = this.priceOf(item);
    if (game.player.coins < price) return { ok: false, msg: '灵币不足' };
    if (item.kind === 'upgrade' && (this.upgrades.get(item.id) || 0) >= item.max) {
      return { ok: false, msg: '已至上限' };
    }
    game.player.coins -= price;
    if (item.kind === 'upgrade') {
      this.upgrades.set(item.id, (this.upgrades.get(item.id) || 0) + 1);
      this.applyTo(game.player);
    } else {
      this.inventory.set(item.id, (this.inventory.get(item.id) || 0) + 1);
    }
    this.log(`购入「${item.name}」 −${price} 灵币`, 'trade');
    game.audio?.sfx('ui');
    return { ok: true, msg: `已购入 ${item.name}` };
  }

  use(itemId, game) {
    if (!this.inventory.get(itemId)) return { ok: false, msg: '库存为空' };
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item || item.kind !== 'consumable') return { ok: false, msg: '不可使用' };
    const e = item.effect;
    if (e.heal) game.player.heal(e.heal);
    if (e.qi) game.player.qi = clamp(game.player.qi + e.qi, 0, game.player.maxQi);
    if (e.heat) game.heat = clamp(game.heat + e.heat, 0, 100);
    if (e.reveal) this.revealTimer = e.reveal;
    this.inventory.set(itemId, this.inventory.get(itemId) - 1);
    this.log(`使用「${item.name}」`, 'trade');
    game.audio?.sfx('seal');
    return { ok: true, msg: `已使用 ${item.name}` };
  }

  onKill(enemy, game) {
    this.stats.kills++;
    if (enemy.type) this.unlockCodex(enemy.type);
    if (enemy.cfg?.boss) {
      this.unlockCodex('boss');
      this.stats.bossKills = (this.stats.bossKills || 0) + 1;
    }
    if (this.mod.healOnKill) game.player.heal(this.mod.healOnKill);
  }

  onExecute() { this.stats.executions++; }
  onSeal() { this.stats.seals++; }
  onShrine() { this.stats.shrines++; }
  onCombo(c) { this.stats.maxCombo = Math.max(this.stats.maxCombo, c); }
  onEvent() { this.stats.events++; }
  onDistrict(id) {
    if (id && !this.stats.districts.has(id)) {
      this.stats.districts.add(id);
      this.unlockCodex(id);
      this.log(`踏足 ${id}`, 'sys');
    }
  }

  checkAchievements(game) {
    const s = this.stats;
    const checks = {
      first_blood: s.kills >= 1,
      seal_5: s.seals >= 5,
      combo_15: s.maxCombo >= 15,
      execute: s.executions >= 1,
      driver: s.distance >= 3000,
      rich: game.player.coins >= 2000,
      boss: !!game.missions?.bossDefeated,
      scholar: this.codex.size >= 10,
      adept: this.skills.size >= 6,
      wanted: (game.heat || 0) >= 90,
      events: s.events >= 3,
      all_districts: s.districts.size >= 4,
    };
    for (const a of ACHIEVEMENTS) {
      if (checks[a.id] && !this.achievements.has(a.id)) {
        this.achievements.add(a.id);
        this.log(`成就达成：${a.name}`, 'good');
        game.hud?.notify(`成就 · ${a.name}`, 'info');
        game.audio?.sfx('pickup');
      }
    }
  }

  tick(dt, game) {
    this.stats.playTime += dt;
    this.revealTimer = Math.max(0, this.revealTimer - dt);
    this._achTimer -= dt;
    if (this._achTimer <= 0) {
      this._achTimer = 1;
      this.checkAchievements(game);
      this.onDistrict(game.city.districtAt(game.player.x, game.player.y).id);
    }
    if (game.player.inVehicle) {
      this.stats.distance += Math.abs(game.player.inVehicle.speed || 0) * dt;
    }
    // 基础图鉴：进入游戏即可读到的常识
    this.unlockCodex('os');
    this.unlockCodex('staff');
    this.unlockCodex('talisman');
  }

  serialize() {
    return {
      skills: [...this.skills], inventory: [...this.inventory], upgrades: [...this.upgrades],
      rep: { ...this.rep }, codex: [...this.codex], achievements: [...this.achievements],
      stats: { ...this.stats, districts: [...this.stats.districts] },
      feed: this.feed.slice(0, 12),
    };
  }

  restore(data) {
    if (!data) return;
    this.skills = new Set(data.skills || []);
    this.inventory = new Map(data.inventory || []);
    this.upgrades = new Map(data.upgrades || []);
    this.rep = { ...this.rep, ...(data.rep || {}) };
    this.codex = new Set(data.codex || []);
    this.achievements = new Set(data.achievements || []);
    this.stats = { ...this.stats, ...(data.stats || {}), districts: new Set(data.stats?.districts || []) };
    this.feed = data.feed || this.feed;
    this.computeMod();
  }
}
