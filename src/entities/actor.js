/** 玩家角色：移动、闪避、体力、灵力、生命与战斗状态 */

import { BALANCE, TALISMANS } from '../data/config.js';
import { clamp, lerp, angleLerp, dist } from '../core/utils.js';

export class Player {
  constructor(x, y) {
    const b = BALANCE.player;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = -Math.PI / 2;
    this.radius = b.radius;

    this.maxHp = b.maxHp;
    this.hp = b.maxHp;
    this.maxQi = b.maxQi;
    this.qi = b.maxQi;
    this.maxStamina = b.maxStamina;
    this.stamina = b.maxStamina;

    this.level = 1;
    this.exp = 0;
    this.coins = 120;
    this.renown = 0;
    this.talismanIndex = 0;

    this.state = 'idle'; // idle | run | dodge | attack | parry | hurt | dead | drive
    this.stateTimer = 0;
    this.invuln = 0;
    this.dodgeDir = { x: 0, y: -1 };
    this.parryTimer = 0;
    this.attack = null; // { phase, timer, step, hitSet, kind }
    this.comboStep = 0;
    this.comboTimer = 0;
    this.walkPhase = 0;
    this.hurtFlash = 0;
    this.afterimages = [];
    this.inVehicle = null;
    this.kills = 0;
  }

  get talisman() {
    return TALISMANS[this.talismanIndex];
  }

  update(dt, input, city, aimAngle) {
    const b = BALANCE.player;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer === 0) this.comboStep = 0;
    this.parryTimer = Math.max(0, this.parryTimer - dt);

    // 灵力与体力回复
    const busy = this.state === 'attack' || this.state === 'dodge';
    this.qi = clamp(this.qi + b.qiRegen * dt * (busy ? 0.35 : 1), 0, this.maxQi);
    this.stamina = clamp(this.stamina + b.staminaRegen * dt * (busy ? 0.25 : 1), 0, this.maxStamina);

    // 残影衰减
    for (const a of this.afterimages) a.life -= dt;
    this.afterimages = this.afterimages.filter((a) => a.life > 0);

    if (this.state === 'dead') return;

    // 闪避
    if (this.state === 'dodge') {
      this.stateTimer -= dt;
      this.x += this.dodgeDir.x * b.dodgeSpeed * dt;
      this.y += this.dodgeDir.y * b.dodgeSpeed * dt;
      if (Math.random() < 0.75) {
        this.afterimages.push({ x: this.x, y: this.y, angle: this.angle, life: 0.22, max: 0.22 });
      }
      if (this.stateTimer <= 0) this.state = 'idle';
    } else if (this.state === 'hurt') {
      this.stateTimer -= dt;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vx *= 0.85;
      this.vy *= 0.85;
      if (this.stateTimer <= 0) this.state = 'idle';
    } else {
      const mv = input.moveVector();
      const sprint = input.isDown('sprint') && this.stamina > 4 && (mv.x || mv.y);
      const speed = sprint ? b.sprintSpeed : b.walkSpeed;
      if (sprint) this.stamina = clamp(this.stamina - 16 * dt, 0, this.maxStamina);

      const attackLock = this.state === 'attack' && this.attack &&
        (this.attack.phase === 'windup' || this.attack.phase === 'active');
      const factor = attackLock ? 0.22 : this.state === 'parry' ? 0.35 : 1;
      this.vx = lerp(this.vx, mv.x * speed * factor, dt * 14);
      this.vy = lerp(this.vy, mv.y * speed * factor, dt * 14);
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      const moving = Math.hypot(this.vx, this.vy) > 18;
      if (this.state !== 'attack' && this.state !== 'parry') {
        this.state = moving ? 'run' : 'idle';
      }
      if (moving) this.walkPhase += dt * (sprint ? 14 : 9);

      // 朝向：战斗中朝向鼠标，否则朝向移动方向
      if (aimAngle !== null) this.angle = angleLerp(this.angle, aimAngle, dt * 16);
      else if (moving) this.angle = angleLerp(this.angle, Math.atan2(this.vy, this.vx), dt * 12);

      if (input.justPressed('dodge') && this.stamina >= b.dodgeCost && !attackLock) {
        this.stamina -= b.dodgeCost;
        this.state = 'dodge';
        this.stateTimer = b.dodgeDuration;
        this.invuln = b.dodgeIFrames;
        this.attack = null;
        const len = Math.hypot(mv.x, mv.y);
        this.dodgeDir = len > 0.1 ? { x: mv.x, y: mv.y } : { x: Math.cos(this.angle), y: Math.sin(this.angle) };
        this.angle = Math.atan2(this.dodgeDir.y, this.dodgeDir.x);
      }
    }

    const col = city.collideCircle(this.x, this.y, this.radius);
    this.x = col.x;
    this.y = col.y;
  }

  canAct() {
    return this.state !== 'dead' && this.state !== 'hurt' && this.state !== 'dodge' && this.state !== 'drive';
  }

  damage(amount, fromX, fromY, audio) {
    if (this.invuln > 0 || this.state === 'dead') return false;
    if (this.parryTimer > 0) return 'parry';
    this.hp = clamp(this.hp - amount, 0, this.maxHp);
    this.invuln = BALANCE.player.invulnAfterHit;
    this.hurtFlash = 0.25;
    this.attack = null;
    this.state = 'hurt';
    this.stateTimer = 0.22;
    const a = Math.atan2(this.y - fromY, this.x - fromX);
    this.vx = Math.cos(a) * 210;
    this.vy = Math.sin(a) * 210;
    audio?.sfx('hurt');
    if (this.hp <= 0) this.state = 'dead';
    return true;
  }

  heal(amount) {
    this.hp = clamp(this.hp + amount, 0, this.maxHp);
    this.qi = clamp(this.qi + amount * 0.4, 0, this.maxQi);
  }

  gainExp(amount) {
    this.exp += amount;
    while (this.exp >= this.level * 100) {
      this.exp -= this.level * 100;
      this.level++;
      this.maxHp += 12;
      this.maxQi += 6;
      this.hp = this.maxHp;
      this.qi = this.maxQi;
      this._onLevelUp?.(this);
    }
  }

  nearestEntity(list, maxDist) {
    let best = null, bd = maxDist;
    for (const e of list) {
      const d = dist(this.x, this.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
}
