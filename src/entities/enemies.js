/** 妖祟与妖王：AI 状态机、预警攻击、架势与处决 */

import { clamp, dist, angleLerp, rand } from '../core/utils.js';

export const ENEMY_TYPES = {
  wraith: {
    name: '游魂', hp: 62, posture: 50, radius: 15, speed: 152,
    damage: 12, range: 58, windup: 0.35, active: 0.14, recover: 0.55,
    color: '#6de6ff', glow: '#38e8ff', exp: 24, coins: 12,
  },
  golem: {
    name: '石傀', hp: 145, posture: 95, radius: 24, speed: 88,
    damage: 24, range: 82, windup: 0.72, active: 0.18, recover: 0.85,
    color: '#8e86a8', glow: '#b06bff', exp: 55, coins: 28,
  },
  fox: {
    name: '妖狐', hp: 88, posture: 60, radius: 17, speed: 178,
    damage: 16, range: 210, windup: 0.55, active: 0.16, recover: 0.7,
    color: '#ff9f7a', glow: '#ff3b5c', exp: 38, coins: 20, ranged: true,
  },
  boss: {
    name: '镇墓兽 · 铁面', hp: 720, posture: 260, radius: 38, speed: 118,
    damage: 32, range: 135, windup: 0.85, active: 0.22, recover: 0.9,
    color: '#c9a86a', glow: '#ff3b5c', exp: 400, coins: 250, boss: true,
  },
};

let ENEMY_SEQ = 1;

export class Enemy {
  constructor(type, x, y) {
    const t = ENEMY_TYPES[type] || ENEMY_TYPES.wraith;
    this.id = ENEMY_SEQ++;
    this.type = type;
    this.cfg = t;
    this.name = t.name;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = Math.random() * Math.PI * 2;
    this.radius = t.radius;
    this.maxHp = t.hp;
    this.hp = t.hp;
    this.maxPosture = t.posture;
    this.posture = 0;
    this.state = 'chase';
    this.timer = 0;
    this.attackKind = 'melee';
    this.didHit = false;
    this.stagger = 0;
    this.dead = false;
    this.deathTimer = 0;
    this.hurtFlash = 0;
    this.paralyzed = 0;
    this.burn = 0;
    this.phase = 1;
    this.anim = Math.random() * 6.28;
    this.wanderAngle = Math.random() * 6.28;
  }

  update(dt, ctx) {
    const { player, city, audio, fx, missiles, spawnEnemy } = ctx;
    this.anim += dt * 4;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.paralyzed = Math.max(0, this.paralyzed - dt);
    this.burn = Math.max(0, this.burn - dt);

    if (this.burn > 0) {
      this.hp -= 9 * dt;
      if (Math.random() < 0.2) fx?.spawn('ember', this.x, this.y, 1, '#ff6b3d');
      if (this.hp <= 0) { this.die(ctx); return; }
    }

    if (this.dead) {
      this.deathTimer -= dt;
      return;
    }

    // 架势自然回复
    if (this.state !== 'stagger' && this.state !== 'windup') {
      this.posture = Math.max(0, this.posture - 5 * dt);
    }

    // 击退位移
    if (Math.abs(this.vx) > 1 || Math.abs(this.vy) > 1) {
      const col = city.collideCircle(this.x + this.vx * dt, this.y + this.vy * dt, this.radius);
      this.x = col.x; this.y = col.y;
      this.vx *= Math.pow(0.02, dt);
      this.vy *= Math.pow(0.02, dt);
    }

    if (this.paralyzed > 0) return;

    const d = dist(this.x, this.y, player.x, player.y);
    const toPlayer = Math.atan2(player.y - this.y, player.x - this.x);
    const t = this.cfg;

    if (this.cfg.boss) {
      if (this.hp < t.hp * 0.5 && this.phase === 1) {
        this.phase = 2;
        audio?.sfx('boss');
        fx?.spawn('ring', this.x, this.y, 0, '#ff3b5c');
        ctx.notify?.('铁面狂化 · 第二阶段', 'danger');
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + this.angle;
          spawnEnemy?.('wraith', this.x + Math.cos(a) * 90, this.y + Math.sin(a) * 90);
        }
      }
    }

    switch (this.state) {
      case 'stagger':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        break;

      case 'windup':
        this.timer -= dt;
        this.angle = angleLerp(this.angle, toPlayer, dt * 3.2);
        if (this.timer <= 0) {
          this.state = 'strike';
          this.timer = t.active;
          this.didHit = false;
          if (this.attackKind === 'ranged') {
            const a = Math.atan2(player.y - this.y, player.x - this.x);
            missiles.push({
              x: this.x, y: this.y,
              vx: Math.cos(a) * 340, vy: Math.sin(a) * 340,
              r: 9, damage: t.damage, posture: 12, life: 2.4, color: '#ff3b5c', from: this.name,
            });
            audio?.sfx('fire');
          } else {
            audio?.sfx(this.cfg.boss ? 'heavy' : 'slash');
            if (this.cfg.boss) fx?.spawn('ring', this.x, this.y, 0, '#ff3b5c');
          }
        }
        break;

      case 'strike':
        this.timer -= dt;
        if (!this.didHit && this.attackKind !== 'ranged') {
          const reach = t.range + this.radius;
          if (d < reach && Math.abs(((toPlayer - this.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) < 1.25) {
            const res = player.damage(t.damage * (this.phase === 2 ? 1.25 : 1), this.x, this.y, audio);
            if (res === 'parry') {
              this.posture += 48;
              this.state = 'stagger';
              this.timer = 1.3;
              audio?.sfx('parry');
              fx?.spawn('spark', this.x, this.y, 16, '#ffc86b');
              ctx.hitstop?.(0.08);
            } else if (res) {
              this.didHit = true;
              fx?.spawn('spark', player.x, player.y, 10, '#ff3b5c');
              ctx.shake?.(6);
            }
          }
        }
        if (this.timer <= 0) {
          this.state = 'recover';
          this.timer = t.recover * (this.phase === 2 ? 0.78 : 1);
        }
        break;

      case 'recover':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        break;

      default: // chase
        this.angle = angleLerp(this.angle, toPlayer, dt * 6);
        const aggro = this.cfg.boss ? 560 : 430;
        if (d < aggro) {
          const desiredRange = t.ranged ? 165 : t.range * 0.78;
          if (d > desiredRange) {
            const wobble = Math.sin(this.anim * 0.7 + this.id) * 0.25;
            const a = toPlayer + wobble;
            const spd = t.speed * (this.phase === 2 ? 1.25 : 1) * (this.cfg.ranged && d < 230 ? -0.45 : 1);
            const col = city.collideCircle(
              this.x + Math.cos(a) * spd * dt,
              this.y + Math.sin(a) * spd * dt,
              this.radius
            );
            this.x = col.x; this.y = col.y;
            if (col.hit) this.wanderAngle += 1.4;
          }
          if (d < t.range + this.radius + (t.ranged ? 40 : 0)) {
            this.state = 'windup';
            this.timer = t.windup * (this.phase === 2 ? 0.78 : 1);
            this.attackKind = t.ranged ? 'ranged' : (this.cfg.boss && Math.random() < 0.35 ? 'slam' : 'melee');
          }
        } else {
          // 游荡
          const a = this.wanderAngle;
          const col = city.collideCircle(this.x + Math.cos(a) * 40 * dt, this.y + Math.sin(a) * 40 * dt, this.radius);
          this.x = col.x; this.y = col.y;
          if (col.hit) this.wanderAngle += 2.2;
        }
        break;
    }
  }

  damage(amount, posture, fromX, fromY, audio, fx) {
    if (this.dead) return false;
    this.hp -= amount || 0;
    this.posture += posture || 0;
    this.hurtFlash = 0.14;
    const a = Math.atan2(this.y - fromY, this.x - fromX);
    this.vx += Math.cos(a) * 130;
    this.vy += Math.sin(a) * 130;
    fx?.spawn('spark', this.x, this.y, 8, this.cfg.glow);
    audio?.sfx('hit');

    if (this.posture >= this.maxPosture) {
      this.posture = 0;
      this.state = 'stagger';
      this.timer = this.cfg.boss ? 2.0 : 1.5;
      audio?.sfx('parry');
      fx?.spawn('ring', this.x, this.y, 0, '#ffc86b');
      return 'stagger';
    }
    if (this.hp <= 0) {
      this.die({ audio, fx });
      return 'dead';
    }
    return true;
  }

  die(ctx) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.deathTimer = 0.6;
    ctx.fx?.spawn('burst', this.x, this.y, this.cfg.boss ? 40 : 16, this.cfg.glow);
    ctx.audio?.sfx(this.cfg.boss ? 'finish' : 'pickup');
    ctx.onKill?.(this);
  }
}
