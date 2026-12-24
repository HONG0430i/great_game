/**
 * 后期处理管线（Canvas 2D 软件实现，零依赖）
 * 多尺度 Bloom / 色差 / 色调分级 / 胶片颗粒 / 扫描线 / 屏幕边缘暗角
 * 依据 settings.quality 与开关自适应降级，保证低配设备仍可运行。
 */

import { rgba, clamp } from '../core/utils.js';

const QUALITY = { low: 0, medium: 1, high: 2, ultra: 3 };

export class PostFX {
  constructor(renderer) {
    this.r = renderer;
    this.small = document.createElement('canvas');
    this.smallCtx = this.small.getContext('2d');
    this.blur = document.createElement('canvas');
    this.blurCtx = this.blur.getContext('2d');
    this.chroma = document.createElement('canvas');
    this.chromaCtx = this.chroma.getContext('2d');
    this.grain = this.makeGrain();
    this.autoLevel = 4;   // 自适应画质：4=全量，0=安全模式（跳过全部重量级后期）
    this._lastTick = 0;
    this._highTime = 0;
    this.resize();
  }

  /** 依据实测帧率自动降级，保护无头/软件渲染与低配设备 */
  adapt(state) {
    const tick = state.env?.tick ?? 0;
    const dt = clamp(tick - this._lastTick, 0, 0.1);
    this._lastTick = tick;
    const fps = state.fps || 60;
    if (fps < 32) {
      this.autoLevel = 0;
      this._highTime = 0;
    } else if (fps > 55) {
      this._highTime += dt;
      // 连续 8 秒高帧才恢复，避免在软件渲染环境反复震荡
      if (this._highTime > 8) this.autoLevel = 4;
    } else {
      this._highTime = 0;
    }
    return this.autoLevel;
  }

  makeGrain() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const cx = c.getContext('2d');
    if (!cx || !cx.createImageData) return c;
    const img = cx.createImageData(128, 128);
    if (!img || !img.data) return c;
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 110 + Math.random() * 145;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 20 + Math.random() * 34;
    }
    cx.putImageData(img, 0, 0);
    return c;
  }

  resize() {
    const w = this.r.width, h = this.r.height;
    const scale = w > 1600 ? 0.18 : 0.25;
    this.small.width = Math.max(1, Math.floor(w * scale));
    this.small.height = Math.max(1, Math.floor(h * scale));
    this.blur.width = this.small.width;
    this.blur.height = this.small.height;
    this.chroma.width = this.small.width;
    this.chroma.height = this.small.height;
  }

  get level() { return QUALITY[this.r.settings?.quality ?? 'high'] ?? 2; }

  /**
   * @param ctx 主画布 2D 上下文（已 restore 到屏幕坐标）
   * @param state 游戏状态（读 env / player / settings）
   */
  apply(ctx, state) {
    const s = state.settings || {};
    const r = this.r;
    const w = r.width, h = r.height, dpr = r.dpr;
    const lvl = Math.min(this.level, this.adapt(state));
    if (lvl <= 0) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // --- 1. Bloom：缩小 → 提亮 → 模糊 → screen 叠加 ---
    if (s.bloom !== false && lvl >= 1) {
      const sw = this.small.width, sh = this.small.height;
      this.smallCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.smallCtx.clearRect(0, 0, sw, sh);
      this.smallCtx.filter = 'brightness(1.55) contrast(1.45) saturate(1.25)';
      this.smallCtx.drawImage(r.canvas, 0, 0, sw, sh);
      this.smallCtx.filter = 'none';

      this.blurCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.blurCtx.clearRect(0, 0, sw, sh);
      this.blurCtx.filter = `blur(${lvl >= 3 ? 5 : 3}px) brightness(1.15)`;
      this.blurCtx.drawImage(this.small, 0, 0);
      this.blurCtx.filter = 'none';

      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (0.20 + lvl * 0.055) * (0.7 + state.env.nightFactor * 0.4);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.blur, 0, 0, sw, sh, 0, 0, w, h);
      if (lvl >= 2) {
        // 二次大半径辉光，制造霓虹"晕开"的层次
        ctx.globalAlpha = 0.10 * (0.6 + state.env.nightFactor * 0.5);
        ctx.drawImage(this.blur, 0, 0, sw, sh, -w * 0.008, -h * 0.008, w * 1.016, h * 1.016);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // --- 2. 色差：红 / 青通道轻微错位 ---
    if (s.chroma !== false && lvl >= 2) {
      const sw = this.small.width, sh = this.small.height;
      const off = 1.4 + (state.combat.shake || 0) * 0.06;
      this.chromaCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.chromaCtx.globalCompositeOperation = 'source-over';
      this.chromaCtx.clearRect(0, 0, sw, sh);
      this.chromaCtx.drawImage(r.canvas, 0, 0, sw, sh);
      this.chromaCtx.globalCompositeOperation = 'multiply';
      this.chromaCtx.fillStyle = '#ff4060';
      this.chromaCtx.fillRect(0, 0, sw, sh);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.075;
      ctx.drawImage(this.chroma, 0, 0, sw, sh, -off, 0, w, h);
      this.chromaCtx.globalCompositeOperation = 'source-over';
      this.chromaCtx.clearRect(0, 0, sw, sh);
      this.chromaCtx.drawImage(r.canvas, 0, 0, sw, sh);
      this.chromaCtx.globalCompositeOperation = 'multiply';
      this.chromaCtx.fillStyle = '#40e8ff';
      this.chromaCtx.fillRect(0, 0, sw, sh);
      ctx.globalAlpha = 0.075;
      ctx.drawImage(this.chroma, 0, 0, sw, sh, off, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // --- 3. 色调分级：夜偏靛蓝、昼偏暖灰 ---
    const n = state.env.nightFactor;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = 0.16;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, n > 0.4 ? '#17305e' : '#8a6a4a');
    g.addColorStop(1, n > 0.4 ? '#0a1730' : '#3a4a60');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // --- 4. 胶片颗粒 ---
    if (s.grain !== false && lvl >= 2) {
      const pat = ctx.createPattern(this.grain, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.1;
        ctx.translate(-(Math.floor(state.env.tick * 60) % 128), -((Math.floor(state.env.tick * 37) % 128)));
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w + 128, h + 128);
        ctx.restore();
      }
    }

    // --- 5. 扫描线 / CRT ---
    if (s.scanlines) {
      ctx.fillStyle = 'rgba(0,0,0,0.055)';
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
      ctx.fillStyle = rgba('#38e8ff', 0.02);
      ctx.fillRect(0, (state.env.tick * 90) % h, w, 2);
    }

    // --- 6. 低血量边缘色偏（与暗角配合） ---
    const p = state.player;
    if (p && p.hp < p.maxHp * 0.35) {
      const pulse = 0.1 + Math.sin(state.env.tick * 7) * 0.045;
      const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
      rg.addColorStop(0, 'rgba(255,40,70,0)');
      rg.addColorStop(1, `rgba(255,40,70,${pulse})`);
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }
}
