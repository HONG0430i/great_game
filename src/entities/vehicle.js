/** 车辆：驾驶物理、碰撞、车灯与损伤 */

import { BALANCE } from '../data/config.js';
import { clamp, lerp, angleLerp, dist } from '../core/utils.js';

const CAR_COLORS = ['#1f3a52', '#5c2538', '#243b34', '#4a3d24', '#2c2b48', '#3b3f4a'];

export class Vehicle {
  constructor(x, y, angle, rng = Math.random, mod = null) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.speed = 0;
    this.w = 62;
    this.h = 32;
    this.radius = 26;
    this.mod = mod;
    this.maxHp = BALANCE.vehicle.maxHp + (mod?.vehicleHp || 0);
    this.hp = this.maxHp;
    this.color = CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)];
    this.occupied = false;
    this.hornCooldown = 0;
    this.drifting = 0;
    this.skid = [];
    this.id = Math.random().toString(36).slice(2, 9);
  }

  update(dt, input, city, player) {
    const v = BALANCE.vehicle;
    this.hornCooldown = Math.max(0, this.hornCooldown - dt);
    this.drifting = Math.max(0, this.drifting - dt);

    if (this.occupied && input) {
      const throttle = (input.isDown('up') ? 1 : 0) - (input.isDown('down') ? 1 : 0);
      const steer = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
      const boost = input.isDown('sprint');
      const max = (boost ? v.boostSpeed : v.maxSpeed) * (player?.mod?.vehicleSpeed || 1);

      if (throttle > 0) this.speed += v.accel * dt;
      else if (throttle < 0) this.speed -= v.reverseAccel * dt;
      else this.speed *= Math.pow(v.friction, dt * 60);

      this.speed = clamp(this.speed, -170, max);
      const steerAuthority = clamp(Math.abs(this.speed) / 110, 0, 1);
      this.angle += steer * v.turnRate * steerAuthority * dt * (this.speed < 0 ? -1 : 1);
      if (Math.abs(steer) > 0.5 && Math.abs(this.speed) > 260) this.drifting = 0.2;
    } else {
      this.speed *= Math.pow(0.88, dt * 60);
    }

    const nx = this.x + Math.cos(this.angle) * this.speed * dt;
    const ny = this.y + Math.sin(this.angle) * this.speed * dt;
    const col = city.collideCircle(nx, ny, this.radius);
    if (col.hit && Math.abs(this.speed) > 120) {
      this.hp = clamp(this.hp - Math.abs(this.speed) * 0.045, 0, this.maxHp);
      this.speed *= -0.25;
    }
    this.x = col.x;
    this.y = col.y;

    if (this.drifting > 0) {
      this.skid.push({ x: this.x, y: this.y, angle: this.angle, life: 1.6 });
    }
    for (const s of this.skid) s.life -= dt;
    this.skid = this.skid.filter((s) => s.life > 0);

    if (this.occupied && player) {
      player.x = this.x;
      player.y = this.y;
      player.angle = this.angle;
    }
  }

  ramEnemies(enemies, audio, fx) {
    if (!this.occupied || Math.abs(this.speed) < 140) return;
    for (const e of enemies) {
      if (e.dead) continue;
      if (dist(this.x, this.y, e.x, e.y) < this.radius + e.radius + 4) {
        const dmg = Math.abs(this.speed) * 0.12 * (this.mod?.ram || 1);
        if (e.damage(dmg, 14, this.x, this.y, audio, fx)) {
          const a = Math.atan2(e.y - this.y, e.x - this.x);
          e.vx += Math.cos(a) * 240;
          e.vy += Math.sin(a) * 240;
          fx?.spawn('spark', e.x, e.y, 10, '#ffc86b');
          this.speed *= 0.82;
        }
      }
    }
  }
}
