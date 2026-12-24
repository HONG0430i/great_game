/** 昼夜循环、天气系统与大气粒子 */

import { TIME } from '../data/config.js';
import { clamp, lerp, smoothstep, mixHex } from '../core/utils.js';

export class Environment {
  constructor() {
    this.time = TIME.start;
    this.weather = 'rain'; // 'clear' | 'rain' | 'mist'
    this.weatherTimer = 45;
    this.rainIntensity = 0.75;
    this.rainDrops = [];
    this.embers = [];
    this.tick = 0;
    this.initParticles();
  }

  initParticles() {
    for (let i = 0; i < 260; i++) {
      this.rainDrops.push({
        x: Math.random() * 1600,
        y: Math.random() * 1000,
        len: 12 + Math.random() * 18,
        speed: 620 + Math.random() * 380,
        alpha: 0.15 + Math.random() * 0.35,
      });
    }
    for (let i = 0; i < 60; i++) {
      this.embers.push({
        x: Math.random() * 1600,
        y: Math.random() * 1000,
        vx: (Math.random() - 0.5) * 18,
        vy: -10 - Math.random() * 24,
        size: 1 + Math.random() * 2.2,
        phase: Math.random() * 6.28,
      });
    }
  }

  /** 0 = 正午, 1 = 深夜；18:00 入夜渐暗，20:00 全黑夜，04:00-06:00 渐明 */
  get nightFactor() {
    const t = this.time;
    if (t >= TIME.nightStart) {
      return smoothstep(clamp((t - TIME.nightStart) / 0.085, 0, 1));
    }
    if (t < TIME.nightEnd) {
      return 1 - smoothstep(clamp((t - (TIME.nightEnd - 0.085)) / 0.085, 0, 1));
    }
    return 0;
  }

  get isNight() {
    return this.nightFactor > 0.55;
  }

  update(dt) {
    this.tick += dt;
    this.time = (this.time + dt / TIME.cycle) % 1;
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 35 + Math.random() * 50;
      const roll = Math.random();
      const next = this.nightFactor > 0.5
        ? (roll < 0.55 ? 'rain' : roll < 0.85 ? 'mist' : 'clear')
        : (roll < 0.25 ? 'rain' : roll < 0.45 ? 'mist' : 'clear');
      if (next !== this.weather) this.weather = next;
    }
    const targetRain = this.weather === 'rain' ? 0.85 : this.weather === 'mist' ? 0.12 : 0;
    this.rainIntensity = lerp(this.rainIntensity, targetRain, dt * 0.8);

    const w = 1600, h = 1000;
    for (const d of this.rainDrops) {
      d.y += d.speed * dt;
      d.x -= d.speed * 0.22 * dt;
      if (d.y > h) { d.y = -20; d.x = Math.random() * (w + 300); }
      if (d.x < -50) d.x = w + 50;
    }
    for (const e of this.embers) {
      e.x += (e.vx + Math.sin(this.tick * 1.5 + e.phase) * 10) * dt;
      e.y += e.vy * dt;
      if (e.y < -20) { e.y = h + 20; e.x = Math.random() * w; }
      if (e.x < -20) e.x = w + 20;
      if (e.x > w + 20) e.x = -20;
    }
  }

  /** 当前环境主色调（用于天空、雾、环境光） */
  get ambient() {
    const n = this.nightFactor;
    return {
      sky: mixHex('#5b7396', '#070b16', n),
      ground: mixHex('#2c3748', '#0d1322', n),
      road: mixHex('#2b3446', '#141c2e', n),
      fog: mixHex('#4b607f', '#0a1020', n),
      ambientLight: lerp(0.34, 0.08, n),
      neonStrength: lerp(0.28, 1.0, n),
      night: n,
    };
  }
}
