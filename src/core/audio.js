/**
 * 程序化音频引擎（零外部素材，离线可用）
 * - 五声音阶古琴拨弦 + 低频氛围铺底 + 雨声白噪
 * - 战斗 / 车辆 / 符箓 / Boss 音效
 * 所有声音在首次用户交互后激活，符合浏览器自动播放策略。
 */

import { BALANCE } from '../data/config.js';

const PENTATONIC = [146.83, 164.81, 196.00, 220.00, 246.94, 293.66, 329.63, 392.00];

/** 演出期间可让位的低权重提示音（避免与处决音同帧叠加互相掩蔽） */
const DUCKABLE = new Set(['pickup', 'ui']);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientGain = null;
    this.rainGain = null;
    this.muted = false;
    this.started = false;
    this.nextNote = 0;
    this.musicIntensity = 0;
    this._duckUntil = 0;  // 处决等强音效后的 duck 截止时间（AudioContext 时间轴）
  }

  init() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.16;
      this.ambientGain.connect(this.master);

      // 低频城市嗡鸣（两个略微失谐的三角波）
      [55, 55.35, 82.41].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = i === 2 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        g.gain.value = i === 2 ? 0.08 : 0.16;
        osc.connect(g).connect(this.ambientGain);
        osc.start();
      });

      // 雨声：带通滤波噪声循环
      const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 0.6;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;
      src.connect(bp).connect(this.rainGain).connect(this.master);
      src.start();

      this.started = true;
    } catch { /* 音频不可用时静默降级 */ }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.05);
  }

  /** 每帧更新：雨量、战斗强度、随机古琴音符 */
  update(dt, { rain = 0, night = 0, intensity = 0 } = {}) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain * 0.12, t, 0.4);
    this.ambientGain.gain.setTargetAtTime(0.12 + night * 0.10 + intensity * 0.06, t, 0.5);
    this.musicIntensity = intensity;

    this.nextNote -= dt;
    if (this.nextNote <= 0) {
      this.nextNote = 1.3 + Math.random() * (intensity > 0.4 ? 1.1 : 2.6);
      const f = PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)] * (night > 0.5 ? 1 : 2);
      this.pluck(f, 0.055 + intensity * 0.035);
      if (intensity > 0.5 && Math.random() < 0.4) {
        this.pluck(PENTATONIC[Math.floor(Math.random() * 4)] * 0.5, 0.045);
      }
    }
  }

  /** 古琴拨弦：短促指数衰减 + 轻微泛音 */
  pluck(freq, vol = 0.08) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.value = freq;
    osc2.frequency.value = freq * 2.01;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(g);
    osc2.connect(g);
    g.connect(this.master);
    osc.start(t); osc2.start(t);
    osc.stop(t + 1.65); osc2.stop(t + 1.65);
  }

  /** 通用合成音效 */
  sfx(type) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    // duck 窗口内的低权重提示音直接让位，避免与处决音同帧叠加
    if (DUCKABLE.has(type) && t < this._duckUntil) return;
    const make = (wave, f0, f1, dur, vol, filterFreq) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (filterFreq) {
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = filterFreq;
        osc.connect(f).connect(g);
      } else osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    switch (type) {
      // 三段轻击：音高/亮度逐段递进，第三段叠加高频泛音
      case 'slash': make('sawtooth', 620, 140, 0.13, 0.14, 2400); break;
      case 'slash1': make('sawtooth', 540, 160, 0.12, 0.13, 2200); break;
      case 'slash2': make('sawtooth', 680, 190, 0.13, 0.14, 2600); break;
      case 'slash3':
        make('sawtooth', 820, 230, 0.15, 0.16, 3200);
        make('triangle', 1240, 480, 0.10, 0.05);
        break;
      case 'crit': make('triangle', 1500, 720, 0.14, 0.08); break;
      // 处决：低频轰鸣 + 高频收束的三层合成，与破防 finish 区分
      case 'execution':
        make('sawtooth', 320, 42, 0.50, 0.28, 900);
        make('sine', 72, 30, 0.62, 0.24);
        make('triangle', 980, 120, 0.50, 0.14);
        // 处决音独占：在其尾音内压制击杀/奖励 pickup 与 UI 提示
        this._duckUntil = t + BALANCE.combat.execution.audioDuck;
        break;
      case 'heavy': make('sawtooth', 260, 55, 0.28, 0.22, 1100); break;
      case 'hit': make('square', 180, 48, 0.12, 0.18, 900); break;
      case 'parry': make('triangle', 1100, 420, 0.22, 0.20); break;
      case 'dodge': make('sine', 340, 120, 0.16, 0.08); break;
      case 'thunder': make('sawtooth', 1400, 90, 0.34, 0.20, 3200); break;
      case 'fire': make('sawtooth', 420, 70, 0.40, 0.18, 1500); break;
      case 'seal': make('sine', 196, 98, 0.65, 0.22); break;
      case 'hurt': make('square', 150, 60, 0.20, 0.16, 700); break;
      case 'finish': make('triangle', 880, 110, 0.55, 0.26); break;
      case 'horn': make('sawtooth', 310, 290, 0.35, 0.14, 1000); break;
      case 'pickup': make('sine', 520, 880, 0.22, 0.10); break;
      case 'ui': make('sine', 660, 880, 0.08, 0.07); break;
      case 'boss': make('sawtooth', 110, 55, 1.2, 0.24, 600); break;
      default: break;
    }
  }
}
