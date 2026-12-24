/** 战斗系统：连招、架势、符术、弹反、弹道、粒子与打击感 */

import { BALANCE, TALISMANS } from '../data/config.js';
import { clamp, dist, angleDiff, rand } from '../core/utils.js';

export class CombatSystem {
  constructor() {
    this.particles = [];
    this.missiles = [];
    this.texts = [];
    this.slashes = [];
    this.rings = [];
    this.hitstop = 0;
    this.shake = 0;
    this.slowmo = 0;      // 处决慢动作标记（秒，由 main 读取缩放世界 dt）
    this.zoomPulse = 0;   // 镜头推近脉冲剩余时间（秒，由本类按真实时间递减）
    this.zoomPulseMax = BALANCE.combat.execution.zoomPulse;
    this.combo = 0;
    this.comboTimer = 0;
    this.talismanCooldown = 0;
    this.onKill = null;
    this.onNotify = null;
    this.mod = null; // ProgressionSystem.mod 的稳定引用
  }

  addHitstop(t) { this.hitstop = Math.max(this.hitstop, t); }
  addShake(v) { this.shake = Math.max(this.shake, v); }
  addSlowmo(t) { this.slowmo = Math.max(this.slowmo, t); }
  addZoomPulse(t) { if (t > this.zoomPulse) { this.zoomPulse = t; this.zoomPulseMax = t; } }

  /** 演出计时推进（真实 dt，不受 hitstop / 慢动作缩放影响）：由 main 每帧调用一次 */
  tickPresentation(realDt) {
    this.zoomPulse = Math.max(0, this.zoomPulse - realDt);
  }

  /** 暂停 / 死亡 / 切换到标题与终端时清空演出状态，避免恢复后残留 */
  clearPresentation() {
    this.hitstop = 0;
    this.slowmo = 0;
    this.zoomPulse = 0;
  }

  /** 镜头推近强度比例 0..1（渲染层只读，不写模型状态） */
  get zoomPulseRatio() {
    if (this.zoomPulse <= 0) return 0;
    return this.zoomPulse / (this.zoomPulseMax || BALANCE.combat.execution.zoomPulse);
  }

  spawn(kind, x, y, count = 10, color = '#ffc86b') {
    if (kind === 'ring') {
      this.rings.push({ x, y, r: 8, max: count > 0 ? count : 140, color, life: 0.5, maxLife: 0.5 });
      return;
    }
    if (kind === 'slash') {
      this.slashes.push({ x, y, angle: count, radius: color, life: 0.2, maxLife: 0.2 });
      return;
    }
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = kind === 'burst' ? 80 + Math.random() * 220 : 40 + Math.random() * 160;
      const life = 0.25 + Math.random() * (kind === 'ember' ? 0.9 : 0.45);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.5 + Math.random() * 3.2,
        color,
        life, maxLife: life,
        kind,
      });
    }
  }

  floatText(x, y, text, color = '#f3ead8', size = 14) {
    this.texts.push({ x, y, text, color, size, life: 0.85, maxLife: 0.85, vy: -42 });
  }

  startAttack(player, kind, audio) {
    if (!player.canAct() || player.attack) return false;
    const c = BALANCE.combat;
    let spec, step = 0;
    if (kind === 'heavy') {
      spec = c.heavy;
    } else {
      step = player.comboStep % c.lightCombo.length;
      spec = c.lightCombo[step];
    }
    player.state = 'attack';
    player.attack = {
      kind, step, spec,
      phase: 'windup',
      timer: spec.windup,
      hitSet: new Set(),
    };
    audio?.sfx(kind === 'heavy' ? 'heavy' : `slash${step + 1}`);
    return true;
  }

  startParry(player, audio) {
    if (!player.canAct()) return false;
    player.state = 'parry';
    player.parryTimer = BALANCE.player.parryWindow;
    player.stateTimer = 0.36;
    audio?.sfx('ui');
    return true;
  }

  castTalisman(player, audio) {
    if (!player.canAct() || this.talismanCooldown > 0) return false;
    const t = TALISMANS[player.talismanIndex];
    const mod = this.mod || {};
    const power = mod.talismanPower || 1;
    const postureMul = mod.postureDamage || 1;
    if (player.qi < t.cost) {
      this.onNotify?.('灵力不足', 'warn');
      return false;
    }
    player.qi -= t.cost;
    this.talismanCooldown = t.cooldown * (mod.talismanCooldown || 1);
    audio?.sfx(t.id);
    this.addShake(5);

    if (t.id === 'fire') {
      // 向面朝方向投掷符弹
      const a = player.angle;
      this.missiles.push({
        x: player.x + Math.cos(a) * 22,
        y: player.y + Math.sin(a) * 22,
        vx: Math.cos(a) * 480,
        vy: Math.sin(a) * 480,
        r: 14,
        damage: t.damage * power,
        posture: t.posture * postureMul,
        life: 0.55,
        color: t.color,
        friendly: true,
        explode: true,
      });
      this.spawn('spark', player.x, player.y, 8, t.color);
    } else {
      this.spawn('ring', player.x, player.y, t.radius, t.color);
      this.spawn('burst', player.x, player.y, 20, t.color);
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = dist(player.x, player.y, e.x, e.y);
        if (d > t.radius + e.radius) continue;
        const res = e.damage(t.damage * power, t.posture * postureMul, player.x, player.y, audio, this);
        if (t.id === 'thunder') {
          e.paralyzed = 1.2;
          const a = Math.atan2(e.y - player.y, e.x - player.x);
          e.vx += Math.cos(a) * 240;
          e.vy += Math.sin(a) * 240;
        }
        if (t.id === 'seal') {
          player.heal(12);
          this.floatText(player.x, player.y - 26, '+12', '#5ef2b3', 13);
        }
        this.handleHitResult(res, e, audio);
      }
    }
    return true;
  }

  handleHitResult(res, enemy, audio) {
    if (res === 'dead' || res === 'stagger') {
      const show = BALANCE.combat.stagger;
      this.addHitstop(show.hitstop);
      this.addShake(9);
      this.floatText(enemy.x, enemy.y - 30, res === 'dead' ? '伏诛' : '破防！', '#ffc86b', 16);
      if (res === 'stagger') {
        audio?.sfx('finish');
        this.addZoomPulse(show.zoomPulse);  // 破防：短促镜头推近
      }
      if (this.onKill && res === 'dead') this.onKill(enemy);
    } else if (res) {
      this.addHitstop(BALANCE.combat.hitstop);
      this.addShake(4);
    }
  }

  update(dt, ctx) {
    const { player, enemies, city, audio, input } = ctx;
    this.enemies = enemies;
    this.mod = ctx.progression?.mod || null;
    this.talismanCooldown = Math.max(0, this.talismanCooldown - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer === 0) this.combo = 0;
    this.shake = Math.max(0, this.shake - dt * 28);

    // 玩家输入
    if (player.canAct()) {
      if (input.justPressed('light')) {
        if (this.startAttack(player, 'light', audio)) {
          player.comboStep = (player.comboStep + 1) % BALANCE.combat.lightCombo.length;
          player.comboTimer = BALANCE.combat.comboTimeout;
        }
      } else if (input.justPressed('heavy')) {
        this.startAttack(player, 'heavy', audio);
      } else if (input.justPressed('talisman')) {
        this.castTalisman(player, audio);
      } else if (input.justPressed('parry')) {
        this.startParry(player, audio);
      }
    }

    // 攻击状态机
    if (player.state === 'attack' && player.attack) {
      const atk = player.attack;
      atk.timer -= dt;
      if (atk.timer <= 0) {
        if (atk.phase === 'windup') {
          atk.phase = 'active';
          atk.timer = atk.spec.active;
          const radius = atk.spec.arc > 2.2 ? atk.spec.range : atk.spec.range * 0.78;
          this.slashes.push({
            x: player.x, y: player.y,
            angle: player.angle,
            radius,
            color: atk.kind === 'heavy' ? '#ffc86b' : '#38e8ff',
            life: 0.18, maxLife: 0.18,
          });
        } else if (atk.phase === 'active') {
          atk.phase = 'recover';
          atk.timer = atk.spec.recover;
        } else {
          player.attack = null;
          player.state = 'idle';
        }
      }
      if (atk.phase === 'active') {
        for (const e of enemies) {
          if (e.dead || atk.hitSet.has(e.id)) continue;
          const d = dist(player.x, player.y, e.x, e.y);
          if (d > atk.spec.range + e.radius) continue;
          const a = Math.atan2(e.y - player.y, e.x - player.x);
          if (angleDiff(player.angle, a) > atk.spec.arc / 2) continue;
          atk.hitSet.add(e.id);
          const mod = this.mod || {};
          const crit = Math.random() < (mod.critChance || 0);
          const dmg = atk.spec.damage * (mod.damage || 1) * (crit ? 1.7 : 1);
          const res = e.damage(dmg, atk.spec.posture * (mod.postureDamage || 1), player.x, player.y, audio, this);
          const knock = atk.spec.knock * (crit ? 1.35 : 1);
          e.vx += Math.cos(a) * knock;
          e.vy += Math.sin(a) * knock;
          this.combo++;
          this.comboTimer = 2.0;
          ctx.progression?.onCombo(this.combo);
          player.qi = clamp(player.qi + 4, 0, player.maxQi);
          this.floatText(e.x, e.y - 24, crit ? `暴击 ${Math.round(dmg)}` : String(Math.round(dmg)),
            crit ? '#ffc86b' : atk.kind === 'heavy' ? '#ffc86b' : '#f3ead8', crit ? 18 : atk.kind === 'heavy' ? 17 : 14);
          if (crit) {
            this.spawn('spark', e.x, e.y, 8, '#ffc86b');
            audio?.sfx('crit');
          }
          this.handleHitResult(res, e, audio);
        }
      }
    }

    // 处决：靠近破防敌人按 E
    if (input.justPressed('interact') && player.canAct()) {
      const target = enemies.find((e) => !e.dead && e.state === 'stagger' &&
        dist(player.x, player.y, e.x, e.y) < 72);
      if (target) {
        const show = BALANCE.combat.execution;
        // 处决音先发，音频引擎随即打开短 duck 窗口，压掉同帧的击杀/奖励 pickup
        audio?.sfx('execution');
        target.hp = 0;
        target.die({ audio, fx: this, onKill: this.onKill });
        player.heal(18);
        player.qi = clamp(player.qi + 30, 0, player.maxQi);
        // 处决演出：先硬直冻结，再短暂慢动作，镜头持续推近
        this.addHitstop(show.hitstop);
        this.addSlowmo(show.slowmo);
        this.addZoomPulse(show.zoomPulse);
        this.addShake(show.shake);
        this.spawn('ring', target.x, target.y, 130, '#ffc86b');
        this.spawn('burst', target.x, target.y, 28, '#ffc86b');
        this.spawn('ember', target.x, target.y, 10, '#ff6b3d');
        this.floatText(target.x, target.y - 34, '处决 · 灵息归元', '#ffc86b', 17);
        ctx.progression?.onExecute();
        ctx.worldstate?.onExecute(ctx);
      }
    }

    // 弹道
    for (const m of this.missiles) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
      if (m.friendly) {
        for (const e of enemies) {
          if (e.dead) continue;
          if (dist(m.x, m.y, e.x, e.y) < m.r + e.radius) {
            const res = e.damage(m.damage, m.posture, m.x - m.vx * 0.05, m.y - m.vy * 0.05, audio, this);
            e.burn = 2.2;
            this.handleHitResult(res, e, audio);
            this.spawn('burst', m.x, m.y, 18, m.color);
            m.life = 0;
            break;
          }
        }
      } else {
        const res = player.damage(m.damage, m.x, m.y, audio);
        if (res === 'parry') {
          audio?.sfx('parry');
          this.spawn('spark', player.x, player.y, 14, '#ffc86b');
          m.life = 0;
        } else if (res) {
          this.spawn('spark', player.x, player.y, 10, '#ff3b5c');
          this.addShake(5);
          m.life = 0;
        }
      }
      if (m.life <= 0 && m.explode) {
        this.spawn('ring', m.x, m.y, 95, '#ff3b5c');
        this.spawn('burst', m.x, m.y, 20, '#ff6b3d');
      }
    }
    this.missiles = this.missiles.filter((m) => m.life > 0 && !city.lineBlocked(m.x - m.vx * dt, m.y - m.vy * dt, m.x, m.y));

    // 粒子 / 刀光 / 波纹 / 飘字
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
    for (const r of this.rings) {
      r.life -= dt;
      r.r += (r.max - r.r) * Math.min(1, dt * 9);
    }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const t of this.texts) {
      t.y += t.vy * dt;
      t.life -= dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
  }
}
