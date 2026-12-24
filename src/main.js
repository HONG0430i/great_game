/**
 * 《夜巡司 · 霓烬》主入口
 * 状态机：title -> playing <-> paused -> dead
 * 固定上限 dt 的游戏循环，含昼夜刷怪、驾驶交互、自动存档与调试接口。
 */

import { WORLD, BALANCE, LORE } from './data/config.js';
import { Input } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { saveGame, loadGame, hasSave } from './core/save.js';
import { clamp, dist, rand } from './core/utils.js';
import { City } from './world/city.js';
import { Environment } from './world/environment.js';
import { Player } from './entities/actor.js';
import { Vehicle } from './entities/vehicle.js';
import { Enemy } from './entities/enemies.js';
import { CombatSystem } from './systems/combat.js';
import { MissionSystem } from './systems/missions.js';
import { ProgressionSystem } from './systems/progression.js';
import { WorldStateSystem } from './systems/worldstate.js';
import { NeonOS } from './systems/os.js';
import { Hud } from './systems/hud.js';
import { Renderer } from './render/renderer.js';

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new Renderer(this.canvas);
    this.input = new Input(this.canvas);
    this.audio = new AudioEngine();
    this.mode = 'title';
    this.version = '0.2.0';
    this.settings = {
      bloom: true, chroma: true, reflections: true, grain: true,
      scanlines: false, shadows: true, quality: 'high',
    };
    this._lastSaveOk = false;
    this.progression = new ProgressionSystem();
    this.worldstate = new WorldStateSystem();
    this.os = new NeonOS(this);
    this.renderer.settings = this.settings;
    this.fps = 60;
    this.lastTime = 0;
    this.saveTimer = 0;
    this.spawnTimer = 0;
    this.heat = 0;
    this.bossSpawned = false;
    this.enemies = [];
    this.missiles = [];

    this.dom = {
      title: document.getElementById('title-screen'),
      pause: document.getElementById('pause-screen'),
      death: document.getElementById('death-screen'),
      btnStart: document.getElementById('btn-start'),
      btnContinue: document.getElementById('btn-continue'),
      btnHelp: document.getElementById('btn-help'),
      help: document.getElementById('help-panel'),
      btnResume: document.getElementById('btn-resume'),
      btnSave: document.getElementById('btn-save'),
      btnMute: document.getElementById('btn-mute'),
      btnTitle: document.getElementById('btn-title'),
      btnRespawn: document.getElementById('btn-respawn'),
    };

    this.buildWorld();
    this.bindUI();
    requestAnimationFrame((t) => this.loop(t));
  }

  buildWorld(save = null) {
    this.city = new City(WORLD.seed);
    this.env = new Environment();
    if (save?.time !== undefined) this.env.time = save.time;

    // 系统层：新游戏重置 / 读档恢复
    this.progression = new ProgressionSystem();
    this.worldstate = new WorldStateSystem();
    if (save) {
      this.progression.restore(save.progression);
      this.worldstate.restore(save.worldstate);
      if (save.settings) Object.assign(this.settings, save.settings);
    }
    this.renderer.settings = this.settings;
    this.os.app = 'map';
    this.os.sel = 0;

    this.player = new Player(save?.player?.x ?? this.city.spawn.x, save?.player?.y ?? this.city.spawn.y);
    if (save) {
      Object.assign(this.player, {
        hp: save.player.hp, qi: save.player.qi, level: save.player.level,
        exp: save.player.exp, coins: save.player.coins,
        renown: save.player.renown, talismanIndex: save.player.talismanIndex,
      });
    }
    this.player._levelHpBonus = (this.player.level - 1) * 12;
    this.player._levelQiBonus = (this.player.level - 1) * 6;
    this.player.mod = this.progression.mod;
    this.player._onLevelUp = () => this.progression.onLevelUp(this.player);
    this.progression.applyTo(this.player);
    if (save) {
      this.player.hp = clamp(save.player.hp, 0, this.player.maxHp);
      this.player.qi = clamp(save.player.qi, 0, this.player.maxQi);
      for (const s of this.city.shrines) if (save.shrines?.includes(s.id)) s.lit = true;
      for (const r of this.city.rifts) if (save.sealedRifts?.includes(r.id)) r.sealed = true;
    }

    this.combat = new CombatSystem();
    this.missions = new MissionSystem();
    if (save) {
      this.missions.index = save.missionIndex ?? 0;
      this.missions.completed = save.completed ?? [];
      this.missions.bossDefeated = !!save.bossDefeated;
      if (save.bounty) this.missions.bounty = { ...save.bounty };
    }
    this.hud = new Hud(this.canvas);
    this.enemies = [];
    this.missiles = [];
    this.heat = save?.heat ?? 0;
    this.bossSpawned = !!this.missions.bossDefeated;
    this.spawnTimer = 2;

    this.vehicles = this.city.carSpawns.map((s) => new Vehicle(s.x, s.y, s.angle, Math.random, this.progression.mod));
    this.npcs = this.city.npcSpawns.map((s, i) => ({
      x: s.x, y: s.y, angle: (i * 1.7) % 6.28, phase: i,
      color: ['#a8b6c8', '#c9b49a', '#98b5b0', '#b9a8c8'][i % 4],
    }));

    this.combat.onKill = (enemy) => this.onEnemyKilled(enemy);
    this.combat.onNotify = (msg, tone) => this.hud.notify(msg, tone);

    this.renderer.camera.x = this.player.x;
    this.renderer.camera.y = this.player.y;
  }

  bindUI() {
    const d = this.dom;
    if (hasSave()) {
      d.btnContinue.style.display = 'inline-flex';
    }
    d.btnStart.addEventListener('click', () => this.start(false));
    d.btnContinue.addEventListener('click', () => this.start(true));
    d.btnHelp.addEventListener('click', () => d.help.classList.toggle('hidden'));
    d.btnResume.addEventListener('click', () => this.setMode('playing'));
    d.btnSave.addEventListener('click', () => {
      const ok = this.saveNow();
      this.hud.notify(ok ? '已保存巡夜档案' : '存档失败', ok ? 'info' : 'warn');
    });
    d.btnMute.addEventListener('click', () => {
      this.audio.setMuted(!this.audio.muted);
      d.btnMute.textContent = this.audio.muted ? '开启声音' : '静音';
    });
    d.btnTitle.addEventListener('click', () => {
      this.saveNow();
      this.setMode('title');
      if (hasSave()) d.btnContinue.style.display = 'inline-flex';
    });
    d.btnRespawn.addEventListener('click', () => this.respawn());
  }

  start(continueSave) {
    this.audio.init();
    const save = continueSave ? loadGame() : null;
    this.buildWorld(save);
    this.dom.help.classList.add('hidden');
    this.setMode('playing');
    if (!save) this.missions.start();
    else this.hud.notify('已读取巡夜档案', 'info');
  }

  setMode(mode) {
    this.mode = mode;
    this.dom.title.classList.toggle('hidden', mode !== 'title');
    this.dom.pause.classList.toggle('hidden', mode !== 'paused');
    this.dom.death.classList.toggle('hidden', mode !== 'dead');
    this.canvas.style.cursor = mode === 'playing' ? 'crosshair' : 'default';
    if (mode === 'paused' || mode === 'title') this.saveNow();
    // 离开游戏态时清空演出计时，避免暂停/死亡后恢复仍残留慢动作或镜头推近
    if (mode !== 'playing') this.combat?.clearPresentation();
  }

  saveNow() {
    this._lastSaveOk = saveGame(this);
    return this._lastSaveOk;
  }

  setQuality(q) {
    if (!['low', 'medium', 'high', 'ultra'].includes(q)) return;
    this.settings.quality = q;
    this.renderer.settings = this.settings;
    this.renderer.postfx.resize();
    this.hud.notify(`画质 · ${q.toUpperCase()}`, 'info');
  }

  respawn() {
    const lit = this.city.shrines.find((s) => s.lit);
    this.player.x = lit ? lit.x : this.city.spawn.x;
    this.player.y = lit ? lit.y : this.city.spawn.y;
    this.player.hp = this.player.maxHp;
    this.player.qi = this.player.maxQi;
    this.player.stamina = this.player.maxStamina;
    this.player.state = 'idle';
    this.player.attack = null;
    this.player.invuln = 1.5;
    this.heat = Math.max(0, this.heat - 40);
    this.renderer.camera.x = this.player.x;
    this.renderer.camera.y = this.player.y;
    this.hud.notify('灵息重聚 · 再次出勤', 'info');
    this.setMode('playing');
  }

  onEnemyKilled(enemy) {
    this.missions.onKill(enemy, this);
    const before = this.heat;
    this.heat = clamp(this.heat + BALANCE.heat.gainPerKill * (enemy.cfg.boss ? 3 : 1), 0, 100);
    if (before < BALANCE.heat.threshold && this.heat >= BALANCE.heat.threshold) {
      this.hud.notify('镇邪司已注意到你 · 通缉升级', 'danger');
      this.progression.log('通缉升级：镇邪司关注', 'bad');
    }
    if (enemy.cfg.boss) {
      this.missions.bossDefeated = true;
      this.missions.checkCompletion(this);
      this.hud.notify('镇墓兽已伏诛 · 玄陵暂安', 'info');
      this.missions.say('「铁面倒下了。但地脉还在跳……今夜远没有结束。」', 7);
    }
  }

  spawnEnemy(type, x, y) {
    const col = this.city.collideCircle(x, y, 22);
    const e = new Enemy(type, col.x, col.y);
    this.enemies.push(e);
    return e;
  }

  updateSpawning(dt) {
    const night = this.env.nightFactor;
    for (const r of this.city.rifts) {
      r.active = !r.sealed && (r.boss ? night > 0.3 : night > 0.5);
    }

    // Boss：主线推进到 c3 且入夜后，在玄陵大结界现身
    if (!this.bossSpawned && this.missions.current.type === 'boss' && night > 0.45) {
      const arena = this.city.rifts.find((r) => r.boss);
      if (arena) {
        this.spawnEnemy('boss', arena.x, arena.y);
        this.bossSpawned = true;
        this.audio.sfx('boss');
        this.missions.showBanner('镇墓兽 · 铁面', '玄陵大结界已开', 4);
        this.hud.notify('妖王现身 · 玄陵', 'danger');
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = night > 0.5 ? 3.2 : 9;

    const alive = this.enemies.filter((e) => !e.dead).length;
    // 区域控制度直接影响妖祟密度：守得越稳，夜里越安静
    const control = this.worldstate.controlAt(this.player.x, this.player.y);
    const cap = Math.floor((5 + night * 12 + (this.heat > BALANCE.heat.threshold ? 4 : 0)) * (1.35 - control * 0.7));
    if (alive >= cap) return;

    const activeRifts = this.city.rifts.filter((r) => r.active && !r.boss);
    let sx, sy;
    if (activeRifts.length && Math.random() < 0.7) {
      const r = activeRifts[Math.floor(Math.random() * activeRifts.length)];
      const a = Math.random() * Math.PI * 2;
      sx = r.x + Math.cos(a) * (r.radius + 35);
      sy = r.y + Math.sin(a) * (r.radius + 35);
    } else {
      // 玩家视野边缘刷新，避免贴脸
      const a = Math.random() * Math.PI * 2;
      const d = 480 + Math.random() * 220;
      sx = this.player.x + Math.cos(a) * d;
      sy = this.player.y + Math.sin(a) * d;
    }
    if (dist(sx, sy, this.player.x, this.player.y) < 240) return;

    const roll = Math.random();
    const type = night > 0.5
      ? (roll < 0.5 ? 'wraith' : roll < 0.78 ? 'fox' : 'golem')
      : (roll < 0.75 ? 'wraith' : 'fox');
    this.spawnEnemy(type, sx, sy);
    if (night > 0.5) this.combat.spawn('ring', sx, sy, 70, '#b06bff');
  }

  handleVehicleInteraction() {
    const p = this.player;
    if (!this.input.justPressed('interact')) return;
    if (p.inVehicle) {
      const v = p.inVehicle;
      v.occupied = false;
      p.inVehicle = null;
      const side = v.angle + Math.PI / 2;
      const col = this.city.collideCircle(v.x + Math.cos(side) * 48, v.y + Math.sin(side) * 48, p.radius);
      p.x = col.x; p.y = col.y;
      p.state = 'idle';
      this.audio.sfx('ui');
      return;
    }
    const car = p.nearestEntity(this.vehicles, 66);
    if (car && car.hp > 0) {
      car.occupied = true;
      p.inVehicle = car;
      p.state = 'drive';
      this.audio.sfx('ui');
      this.hud.notify('已登车 · H 鸣笛', 'info');
    }
  }

  update(dt) {
    const ctx = {
      player: this.player, city: this.city, env: this.env,
      enemies: this.enemies, vehicles: this.vehicles, npcs: this.npcs,
      combat: this.combat, missions: this.missions, input: this.input,
      progression: this.progression, worldstate: this.worldstate,
      settings: this.settings, game: this,
      audio: this.audio, fx: this.combat, missiles: this.combat.missiles,
      hitstop: (t) => this.combat.addHitstop(t),
      shake: (v) => this.combat.addShake(v),
      notify: (msg, tone) => this.hud.notify(msg, tone),
      spawnEnemy: (type, x, y) => this.spawnEnemy(type, x, y),
      onKill: (e) => this.onEnemyKilled(e),
    };

    // NEON-OS 终端态：Tab 呼出/关闭，打开时世界冻结
    if (this.input.justPressed('os')) {
      this.os.toggle();
      this.input.endFrame();
      return;
    }
    if (this.os.isOpen) {
      this.combat.clearPresentation();
      this.os.update(dt, this.input, this);
      this.input.endFrame();
      return;
    }

    if (this.input.justPressed('pause')) {
      this.setMode(this.mode === 'playing' ? 'paused' : 'playing');
      this.input.endFrame();
      return;
    }
    if (this.mode !== 'playing') {
      // 暂停 / 死亡 / 标题：清空演出状态，避免恢复后残留慢动作与镜头推近
      this.combat.clearPresentation();
      return;
    }

    // 命中停顿：用真实 dt 递减（不被慢动作缩放），冻结帧仍渲染与接收输入（Issue #3）
    const frozen = this.combat.hitstop > 0;
    if (frozen) this.combat.hitstop = Math.max(0, this.combat.hitstop - dt);

    // 处决慢动作：只在未冻结的帧递减，保证慢动作窗口内世界确实在推进
    let worldDt = dt;
    if (!frozen && this.combat.slowmo > 0) {
      this.combat.slowmo = Math.max(0, this.combat.slowmo - dt);
      worldDt = dt * BALANCE.combat.execution.slowmoScale;
    }
    // 镜头推近脉冲按真实时间推进（模型层计时，渲染层只读比例）
    this.combat.tickPresentation(dt);

    this.env.update(worldDt);
    this.progression.tick(worldDt, this);
    this.worldstate.tick(worldDt, this);
    this.heat = Math.max(0, this.heat - BALANCE.heat.decayPerSec * worldDt);
    this.updateSpawning(worldDt);
    this.handleVehicleInteraction();

    // 命中停顿：短暂冻结世界，保留镜头与 HUD 更新
    if (!frozen) {
      const aimWorld = this.renderer.screenToWorld(
        this.input.mouse.x / (window.devicePixelRatio || 1),
        this.input.mouse.y / (window.devicePixelRatio || 1)
      );
      const aimAngle = this.input.mouse.down ? Math.atan2(aimWorld.y - this.player.y, aimWorld.x - this.player.x) : null;

      if (this.player.inVehicle) {
        this.player.inVehicle.update(worldDt, this.input, this.city, this.player);
        if (this.input.justPressed('horn') && this.player.inVehicle.hornCooldown <= 0) {
          this.player.inVehicle.hornCooldown = 0.6;
          this.audio.sfx('horn');
        }
        this.player.stamina = clamp(this.player.stamina + 25 * worldDt, 0, this.player.maxStamina);
        this.player.qi = clamp(this.player.qi + 8 * worldDt, 0, this.player.maxQi);
      } else {
        this.player.update(worldDt, this.input, this.city, aimAngle);
      }

      for (const v of this.vehicles) {
        if (v !== this.player.inVehicle) v.update(worldDt, null, this.city, null);
        v.ramEnemies(this.enemies, this.audio, this.combat);
      }

      this.combat.update(worldDt, ctx);
      for (const e of this.enemies) {
        e.update(worldDt, {
          ...ctx,
          player: this.player,
          onKill: this.onEnemyKilled,
        });
      }
      this.enemies = this.enemies.filter((e) => !e.dead || e.deathTimer > 0);

      this.missions.update(worldDt, ctx);
      this.hud.update(worldDt);

      // 行人缓慢巡街
      for (const n of this.npcs) {
        const nx = n.x + Math.cos(n.angle) * 22 * worldDt;
        const ny = n.y + Math.sin(n.angle) * 22 * worldDt;
        const col = this.city.collideCircle(nx, ny, 10);
        if (col.hit) n.angle += 1.8;
        else { n.x = nx; n.y = ny; }
      }
    }

    const intensity = clamp(this.enemies.filter((e) => !e.dead && dist(e.x, e.y, this.player.x, this.player.y) < 420).length / 6, 0, 1);
    this.audio.update(dt, {
      rain: this.env.rainIntensity,
      night: this.env.nightFactor,
      intensity,
    });

    // 镜头按真实 dt 跟随，慢动作期间推近脉冲不拖尾
    this.renderer.updateCamera(dt, this.player.inVehicle || this.player, this.combat,
      this.player.inVehicle ? 0.82 : 1.0);

    this.saveTimer += dt;
    if (this.saveTimer > 25) { this.saveTimer = 0; this.saveNow(); }

    if (this.player.hp <= 0) {
      this.setMode('dead');
    }
  }

  get scene() { return this.os.isOpen ? 'os' : this.mode; }
  get entities() { return this.enemies.length + this.vehicles.length + this.npcs.length; }

  loop(t) {
    const rawDt = (t - this.lastTime) / 1000 || 0;
    if (rawDt > 0 && rawDt < 1) this.fps = this.fps * 0.9 + (1 / rawDt) * 0.1;
    const dt = Math.min(0.05, rawDt);
    this.lastTime = t;
    if (this.mode === 'title') {
      // 标题界面：镜头在中央广场缓慢巡游，展示霓虹夜景
      this.env.update(dt);
      this.renderer.camera.x = this.city.spawn.x + Math.sin(t * 0.00018) * 180;
      this.renderer.camera.y = this.city.spawn.y + Math.cos(t * 0.00014) * 120;
      this.renderer.camera.zoom = 0.9;
      if (this.input.justPressed('os')) this.os.toggle();
      else if (this.os.isOpen) this.os.update(dt, this.input, this);
    } else {
      this.update(dt);
    }
    this.renderer.render(this);
    if (this.mode === 'playing') this.hud.render(this);
    this.os.render(this.renderer.ctx, this);
    this.input.endFrame();
    requestAnimationFrame((next) => this.loop(next));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new Game();
  window.__NIGHTWATCH__ = game;
  // 工程协作契约（供 ENG 的自动化冒烟测试读取）
  window.__game = game;
});
