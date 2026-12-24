/**
 * 2.5D 俯视角渲染管线
 * 分层：地面 → 道路/积水 → 建筑投影 → 深度排序实体(建筑/车/人/妖) → 特效 → 夜色与光源 → 雨雾 → 暗角
 */

import { WORLD, PALETTE } from '../data/config.js';
import { clamp, lerp, rgba, mixHex, dist } from '../core/utils.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.camera = { x: 0, y: 0, zoom: 1, shakeX: 0, shakeY: 0 };
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.lightCanvas.width = this.canvas.width;
    this.lightCanvas.height = this.canvas.height;
    this.width = w;
    this.height = h;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.lightCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  updateCamera(dt, target, combat, zoom = 1) {
    const look = 45;
    const tx = target.x + Math.cos(target.angle || 0) * look;
    const ty = target.y + Math.sin(target.angle || 0) * look;
    this.camera.x = lerp(this.camera.x, tx, Math.min(1, dt * 4.5));
    this.camera.y = lerp(this.camera.y, ty, Math.min(1, dt * 4.5));
    this.camera.zoom = lerp(this.camera.zoom, zoom, Math.min(1, dt * 3));
    const s = combat.shake;
    this.camera.shakeX = (Math.random() - 0.5) * s * 2;
    this.camera.shakeY = (Math.random() - 0.5) * s * 2;
  }

  worldToScreen(x, y) {
    return {
      x: (x - this.camera.x) * this.camera.zoom + this.width / 2 + this.camera.shakeX,
      y: (y - this.camera.y) * this.camera.zoom + this.height / 2 + this.camera.shakeY,
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.width / 2 - this.camera.shakeX) / this.camera.zoom + this.camera.x,
      y: (sy - this.height / 2 - this.camera.shakeY) / this.camera.zoom + this.camera.y,
    };
  }

  render(state) {
    const ctx = this.ctx;
    const { city, env, player, enemies, vehicles, npcs, combat, missions } = state;
    const amb = env.ambient;
    const z = this.camera.zoom;
    const viewR = Math.max(this.width, this.height) / (2 * z) + 260;
    const cx = this.camera.x;
    const cy = this.camera.y;

    ctx.save();
    ctx.fillStyle = amb.ground;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.translate(this.width / 2 + this.camera.shakeX, this.height / 2 + this.camera.shakeY);
    ctx.scale(z, z);
    ctx.translate(-cx, -cy);

    this.drawGround(ctx, city, cx, cy, viewR, amb, env);
    this.drawRoads(ctx, city, cx, cy, viewR, amb, env);
    this.drawDecals(ctx, city, cx, cy, viewR, env);
    this.drawSkidMarks(ctx, vehicles);

    // 深度排序的可绘制列表
    const drawables = [];
    const buildings = city.getNearbyBuildings(cx, cy, viewR + 160);
    for (const b of buildings) {
      drawables.push({ sortY: b.y + b.h, kind: 'building', obj: b });
    }
    for (const v of vehicles) {
      if (Math.abs(v.x - cx) < viewR && Math.abs(v.y - cy) < viewR) {
        drawables.push({ sortY: v.y + 8, kind: 'vehicle', obj: v });
      }
    }
    for (const n of npcs) {
      if (Math.abs(n.x - cx) < viewR && Math.abs(n.y - cy) < viewR) {
        drawables.push({ sortY: n.y, kind: 'npc', obj: n });
      }
    }
    for (const s of city.shrines) {
      if (Math.abs(s.x - cx) < viewR && Math.abs(s.y - cy) < viewR) {
        drawables.push({ sortY: s.y, kind: 'shrine', obj: s });
      }
    }
    for (const r of city.rifts) {
      if (Math.abs(r.x - cx) < viewR && Math.abs(r.y - cy) < viewR) {
        drawables.push({ sortY: r.y, kind: 'rift', obj: r });
      }
    }
    for (const e of enemies) {
      if (Math.abs(e.x - cx) < viewR && Math.abs(e.y - cy) < viewR) {
        drawables.push({ sortY: e.y, kind: 'enemy', obj: e });
      }
    }
    if (!player.inVehicle) drawables.push({ sortY: player.y, kind: 'player', obj: player });

    drawables.sort((a, b) => a.sortY - b.sortY);
    for (const d of drawables) {
      switch (d.kind) {
        case 'building': this.drawBuilding(ctx, d.obj, amb, env); break;
        case 'vehicle': this.drawVehicle(ctx, d.obj, amb); break;
        case 'npc': this.drawNpc(ctx, d.obj, amb); break;
        case 'shrine': this.drawShrine(ctx, d.obj, env); break;
        case 'rift': this.drawRift(ctx, d.obj, env); break;
        case 'enemy': this.drawEnemy(ctx, d.obj, env); break;
        case 'player': this.drawPlayer(ctx, d.obj); break;
      }
    }

    this.drawCombatFX(ctx, combat);
    ctx.restore();

    this.drawLighting(ctx, city, state, amb, env);
    this.drawWeather(ctx, env, amb, state);
    this.drawVignette(ctx, amb, state);
  }

  drawGround(ctx, city, cx, cy, viewR, amb, env) {
    // 街区底色与地砖纹理
    const startX = Math.max(0, Math.floor((cx - viewR) / WORLD.block));
    const endX = Math.min(WORLD.cols - 1, Math.floor((cx + viewR) / WORLD.block));
    const startY = Math.max(0, Math.floor((cy - viewR) / WORLD.block));
    const endY = Math.min(WORLD.rows - 1, Math.floor((cy + viewR) / WORLD.block));
    const half = WORLD.road / 2;

    for (let gy = startY; gy <= endY; gy++) {
      for (let gx = startX; gx <= endX; gx++) {
        const x = gx * WORLD.block + half;
        const y = gy * WORLD.block + half;
        const w = WORLD.block - WORLD.road;
        const h = WORLD.block - WORLD.road;
        const d = city.districtAt(x + w / 2, y + h / 2);
        ctx.fillStyle = mixHex(amb.road, d.color, 0.055 * amb.neonStrength);
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = rgba('#ffffff', 0.035);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
    }
  }

  drawRoads(ctx, city, cx, cy, viewR, amb, env) {
    const half = WORLD.road / 2;
    const startX = Math.max(0, Math.floor((cx - viewR) / WORLD.block));
    const endX = Math.min(WORLD.cols, Math.floor((cx + viewR) / WORLD.block));
    const startY = Math.max(0, Math.floor((cy - viewR) / WORLD.block));
    const endY = Math.min(WORLD.rows, Math.floor((cy + viewR) / WORLD.block));

    const asphalt = env.rainIntensity > 0.3 ? mixHex(amb.road, '#0c1628', 0.35) : amb.road;
    ctx.fillStyle = asphalt;

    for (let gx = startX; gx <= endX; gx++) {
      const x = gx * WORLD.block - half;
      ctx.fillRect(x, Math.max(0, startY * WORLD.block - WORLD.road), WORLD.road, (endY - startY + 1) * WORLD.block + WORLD.road * 2);
    }
    for (let gy = startY; gy <= endY; gy++) {
      const y = gy * WORLD.block - half;
      ctx.fillRect(Math.max(0, startX * WORLD.block - WORLD.road), y, (endX - startX + 1) * WORLD.block + WORLD.road * 2, WORLD.road);
    }

    // 车道虚线与斑马线
    ctx.strokeStyle = rgba('#d8e4ff', 0.16 + env.rainIntensity * 0.06);
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 22]);
    for (let gx = startX; gx <= endX; gx++) {
      const x = gx * WORLD.block;
      ctx.beginPath();
      ctx.moveTo(x, Math.max(0, startY * WORLD.block - 100));
      ctx.lineTo(x, Math.min(WORLD.height, (endY + 1) * WORLD.block + 100));
      ctx.stroke();
    }
    for (let gy = startY; gy <= endY; gy++) {
      const y = gy * WORLD.block;
      ctx.beginPath();
      ctx.moveTo(Math.max(0, startX * WORLD.block - 100), y);
      ctx.lineTo(Math.min(WORLD.width, (endX + 1) * WORLD.block + 100), y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 积水反光条
    if (env.rainIntensity > 0.25) {
      ctx.fillStyle = rgba('#6fa8d8', 0.055 * env.rainIntensity);
      for (let gy = startY; gy < endY; gy++) {
        for (let gx = startX; gx < endX; gx++) {
          const px = gx * WORLD.block + 62 + ((gx * 37 + gy * 53) % 90);
          const py = gy * WORLD.block + 62 + ((gx * 71 + gy * 19) % 110);
          ctx.beginPath();
          ctx.ellipse(px, py, 42, 16, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  drawDecals(ctx, city, cx, cy, viewR, env) {
    for (const d of city.decals) {
      if (dist(d.x, d.y, cx, cy) > viewR + 160) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      if (d.type === 'plaza') {
        ctx.strokeStyle = rgba(PALETTE.cyan, 0.14 + env.ambient.neonStrength * 0.16);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, d.r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, d.r * 0.68, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = rgba(PALETTE.cyan, 0.04);
        ctx.fill();
        // 夜巡司徽记
        ctx.strokeStyle = rgba(PALETTE.gold, 0.35);
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
          ctx.lineTo(Math.cos(a) * 48, Math.sin(a) * 48);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = rgba(PALETTE.vermilion, 0.22 + env.ambient.neonStrength * 0.25);
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, d.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([8, 12]);
        ctx.beginPath(); ctx.arc(0, 0, d.r * 0.78, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  drawSkidMarks(ctx, vehicles) {
    ctx.fillStyle = 'rgba(8,10,16,0.35)';
    for (const v of vehicles) {
      for (const s of v.skid) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        ctx.globalAlpha = clamp(s.life / 1.6, 0, 1) * 0.5;
        ctx.fillRect(-12, -14, 24, 4);
        ctx.fillRect(-12, 10, 24, 4);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawBuilding(ctx, b, amb, env) {
    const lift = Math.min(b.height * 0.42, 52);
    const ox = 6, oy = -lift;

    // 投影
    ctx.fillStyle = `rgba(2,4,10,${0.32 + amb.night * 0.22})`;
    ctx.fillRect(b.x + b.height * 0.16, b.y + b.height * 0.12, b.w, b.h);

    // 侧面（南墙与东墙，制造立体感）
    ctx.fillStyle = mixHex(b.wall, '#05070e', 0.42);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.h);
    ctx.lineTo(b.x + ox, b.y + b.h + oy);
    ctx.lineTo(b.x + b.w + ox, b.y + b.h + oy);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = mixHex(b.wall, '#05070e', 0.62);
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y);
    ctx.lineTo(b.x + b.w + ox, b.y + oy);
    ctx.lineTo(b.x + b.w + ox, b.y + b.h + oy);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    // 屋顶（抬升后的主体）
    const rx = b.x + ox, ry = b.y + oy;
    ctx.fillStyle = b.wall;
    ctx.fillRect(rx, ry, b.w, b.h);
    ctx.fillStyle = b.roof;
    ctx.fillRect(rx + 4, ry + 4, b.w - 8, b.h - 8);
    ctx.strokeStyle = rgba('#9db4d8', 0.10);
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 4.5, ry + 4.5, b.w - 9, b.h - 9);

    // 屋顶设备 / 天台纹样
    ctx.fillStyle = 'rgba(120,145,180,0.11)';
    const eq = ((b.seed % 3) + 1);
    for (let i = 0; i < eq; i++) {
      const ew = 14 + (b.seed + i * 17) % 22;
      const eh = 12 + (b.seed + i * 31) % 18;
      ctx.fillRect(rx + 12 + i * 36, ry + 12 + ((b.seed >> i) % 24), ew, eh);
    }

    // 亮窗
    for (const w of b.windows) {
      const glow = 0.35 + 0.45 * amb.night * (0.7 + 0.3 * Math.sin(env.tick * 0.7 + w.phase));
      ctx.fillStyle = w.warm ? rgba('#ffcf8a', glow) : rgba('#71e6ff', glow * 0.8);
      ctx.fillRect(rx + w.x, ry + w.y, w.w, w.h);
    }

    // 霓虹招牌
    if (b.neon && b.sign) {
      const alpha = 0.45 + 0.55 * amb.neonStrength;
      ctx.save();
      ctx.shadowColor = b.neonColor;
      ctx.shadowBlur = 14 * amb.neonStrength;
      ctx.strokeStyle = rgba(b.neonColor, alpha);
      ctx.lineWidth = 2;
      let sx = rx + 8, sy = ry + 8, sw = Math.min(b.w - 16, b.sign.length * 16 + 18), sh = 24;
      if (b.signSide === 'bottom') sy = ry + b.h - sh - 8;
      if (b.signSide === 'left') { sx = rx + 8; sy = ry + b.h / 2 - sh / 2; sw = Math.min(b.w - 16, b.sign.length * 13 + 14); }
      if (b.signSide === 'right') { sx = rx + b.w - sw - 8; sy = ry + b.h / 2 - sh / 2; }
      ctx.fillStyle = rgba('#060b16', 0.72);
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.fillStyle = rgba(b.neonColor, alpha);
      ctx.font = 'bold 13px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSize = sw / b.sign.length < 14 ? 11 : 13;
      ctx.font = `bold ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
      ctx.fillText(b.sign, sx + sw / 2, sy + sh / 2 + 1);
      ctx.restore();
    }
  }

  drawPlayer(ctx, p) {
    // 残影
    for (const a of p.afterimages) {
      ctx.save();
      ctx.globalAlpha = (a.life / a.max) * 0.4;
      this._drawCharacter(ctx, a.x, a.y, a.angle, '#38e8ff', 1, 'idle');
      ctx.restore();
    }
    const hurt = p.hurtFlash > 0;
    this._drawCharacter(ctx, p.x, p.y, p.angle, hurt ? '#ff3b5c' : '#e8f6ff', 1, p.state, p.walkPhase);
    // 夜巡司风衣与符带
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.strokeStyle = p.parryTimer > 0 ? '#ffc86b' : rgba('#38e8ff', 0.9);
    ctx.lineWidth = 2.5;
    ctx.shadowColor = '#38e8ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(p.state === 'attack' && p.attack ? 56 : 34, 0);
    ctx.stroke();
    if (p.parryTimer > 0) {
      ctx.strokeStyle = '#ffc86b';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 28, -1.1, 1.1); ctx.stroke();
    }
    ctx.restore();
  }

  drawNpc(ctx, n, amb) {
    this._drawCharacter(ctx, n.x, n.y, n.angle || 0, n.color || '#b9c6d8', 0.85, 'idle', n.phase);
  }

  _drawCharacter(ctx, x, y, angle, color, scale, state, phase = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    // 地面阴影
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(0, 6, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(angle);
    const bob = state === 'run' ? Math.sin(phase) * 2 : 0;
    // 风衣/身躯
    ctx.fillStyle = '#141d30';
    ctx.beginPath();
    ctx.ellipse(-3, 0, 13, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(2 + bob, 0, 9, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // 头
    ctx.fillStyle = '#f4dfc4';
    ctx.beginPath(); ctx.arc(6 + bob, 0, 5.5, 0, Math.PI * 2); ctx.fill();
    // 兜帽边缘
    ctx.strokeStyle = rgba('#38e8ff', 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(5 + bob, 0, 6.2, -1.3, 1.3); ctx.stroke();
    ctx.restore();
  }

  drawEnemy(ctx, e, env) {
    const t = e.cfg;
    const alpha = e.dead ? clamp(e.deathTimer / 0.6, 0, 1) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(e.x, e.y);

    // 预警圈
    if (e.state === 'windup') {
      const p = 1 - e.timer / (t.windup * (e.phase === 2 ? 0.78 : 1));
      ctx.strokeStyle = rgba(PALETTE.vermilion, 0.35 + p * 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, t.range + e.radius, e.angle - 0.6, e.angle + 0.6);
      ctx.stroke();
      ctx.fillStyle = rgba(PALETTE.vermilion, 0.08 + p * 0.16);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, t.range + e.radius, e.angle - 0.6, e.angle + 0.6);
      ctx.closePath();
      ctx.fill();
    }

    // 破防/处决提示
    if (e.state === 'stagger' && !e.dead) {
      ctx.strokeStyle = '#ffc86b';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#ffc86b';
      ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 10 + Math.sin(env.tick * 10) * 2, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffc86b';
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('E · 处决', 0, -e.radius - 20);
    }

    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(0, 7, e.radius * 0.95, e.radius * 0.5, 0, 0, Math.PI * 2); ctx.fill();

    ctx.rotate(e.angle);
    const pulse = Math.sin(e.anim) * 1.5;
    ctx.shadowColor = t.glow;
    ctx.shadowBlur = 12 + env.ambient.neonStrength * 8;
    ctx.fillStyle = e.hurtFlash > 0 ? '#ffffff' : t.color;

    if (e.type === 'golem' || e.type === 'boss') {
      // 石傀/铁面：厚重六边形躯干
      const r = e.radius + pulse * 0.3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = t.glow;
      ctx.lineWidth = e.cfg.boss ? 3 : 2;
      ctx.stroke();
      // 面具/眼
      ctx.fillStyle = t.glow;
      ctx.fillRect(e.radius * 0.32, -e.radius * 0.36, 6, 3);
      ctx.fillRect(e.radius * 0.32, e.radius * 0.36 - 3, 6, 3);
    } else if (e.type === 'fox') {
      // 妖狐：尖耳与尾焰
      ctx.beginPath();
      ctx.moveTo(e.radius + 4, 0);
      ctx.lineTo(-e.radius * 0.6, -e.radius * 0.8);
      ctx.lineTo(-e.radius * 0.3, 0);
      ctx.lineTo(-e.radius * 0.6, e.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = t.glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.6, 0);
      ctx.quadraticCurveTo(-e.radius * 1.8, Math.sin(e.anim * 2) * 10, -e.radius * 2.1, 4);
      ctx.stroke();
    } else {
      // 游魂：飘忽灵体
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = t.glow;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 5, 0.4, Math.PI * 1.6); ctx.stroke();
    }
    ctx.restore();

    // 血条与架势条
    if (!e.dead && (e.hp < e.maxHp || e.posture > 0 || e.cfg.boss)) {
      const w = e.cfg.boss ? 90 : 42;
      const y = e.y - e.radius - (e.cfg.boss ? 24 : 15);
      ctx.fillStyle = 'rgba(6,10,20,0.8)';
      ctx.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 6);
      ctx.fillStyle = PALETTE.vermilion;
      ctx.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 4);
      if (e.posture > 0) {
        ctx.fillStyle = '#ffc86b';
        ctx.fillRect(e.x - w / 2, y + 5, w * clamp(e.posture / e.maxPosture, 0, 1), 2);
      }
      ctx.fillStyle = 'rgba(243,234,216,0.85)';
      ctx.font = '10px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(e.name, e.x, y - 4);
    }
  }

  drawVehicle(ctx, v, amb) {
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);
    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(-v.w / 2 + 4, -v.h / 2 + 5, v.w, v.h);
    // 车体
    ctx.fillStyle = v.hp < 50 ? mixHex(v.color, '#3a1c22', 0.5) : v.color;
    ctx.strokeStyle = rgba('#bcd4ef', 0.35);
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, -v.w / 2, -v.h / 2, v.w, v.h, 7);
    ctx.fill(); ctx.stroke();
    // 挡风玻璃
    ctx.fillStyle = '#0b1526';
    this._roundRect(ctx, -6, -v.h / 2 + 4, 20, v.h - 8, 3);
    ctx.fill();
    // 车灯
    ctx.fillStyle = '#fff4cf';
    ctx.fillRect(v.w / 2 - 3, -v.h / 2 + 3, 4, 6);
    ctx.fillRect(v.w / 2 - 3, v.h / 2 - 9, 4, 6);
    ctx.fillStyle = '#ff3b5c';
    ctx.fillRect(-v.w / 2, -v.h / 2 + 3, 3, 6);
    ctx.fillRect(-v.w / 2, v.h / 2 - 9, 3, 6);
    ctx.restore();
  }

  drawShrine(ctx, s, env) {
    ctx.save();
    ctx.translate(s.x, s.y);
    const lit = s.lit;
    ctx.fillStyle = rgba('#000000', 0.4);
    ctx.beginPath(); ctx.ellipse(0, 12, 28, 12, 0, 0, Math.PI * 2); ctx.fill();
    // 香火龛
    ctx.fillStyle = '#2b2633';
    ctx.fillRect(-18, -18, 36, 30);
    ctx.strokeStyle = lit ? '#ffc86b' : '#6c6b80';
    ctx.lineWidth = 2;
    ctx.strokeRect(-18, -18, 36, 30);
    ctx.beginPath();
    ctx.moveTo(-24, -18); ctx.lineTo(0, -32); ctx.lineTo(24, -18);
    ctx.stroke();
    if (lit) {
      ctx.shadowColor = '#ffc86b';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#ffcf8a';
      ctx.beginPath(); ctx.arc(0, -2, 6 + Math.sin(env.tick * 5) * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba('#ffc86b', 0.5);
      ctx.beginPath(); ctx.arc(0, 0, 44 + Math.sin(env.tick * 2) * 4, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = '#8a8598';
      ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('香火', 0, -38);
    }
    ctx.restore();
  }

  drawRift(ctx, r, env) {
    if (r.sealed) return;
    ctx.save();
    ctx.translate(r.x, r.y);
    const active = r.active || r.boss;
    const pulse = 1 + Math.sin(env.tick * (active ? 4 : 1.8) + r.x) * 0.12;
    const color = r.boss ? PALETTE.vermilion : PALETTE.violet;
    ctx.shadowColor = color;
    ctx.shadowBlur = active ? 26 : 8;
    ctx.strokeStyle = rgba(color, active ? 0.9 : 0.35);
    ctx.lineWidth = active ? 3 : 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, r.radius * pulse, r.radius * 0.62 * pulse, env.tick * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = rgba(color, active ? 0.22 : 0.08);
    ctx.fill();
    if (active) {
      ctx.fillStyle = r.boss ? '#ffc86b' : '#d6b3ff';
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.boss ? '玄陵大结界' : 'E · 封印裂隙', 0, -r.radius - 12);
    }
    ctx.restore();
  }

  drawCombatFX(ctx, combat) {
    // 刀光
    for (const s of combat.slashes) {
      const a = s.life / s.maxLife;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = rgba(s.color, a * 0.9);
      ctx.lineWidth = 8 * a + 2;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * (1.15 - a * 0.25), -1.05, 1.05);
      ctx.stroke();
      ctx.restore();
    }
    // 波纹
    for (const r of combat.rings) {
      ctx.save();
      ctx.strokeStyle = rgba(r.color, r.life / r.maxLife);
      ctx.lineWidth = 3;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 弹道
    for (const m of combat.missiles) {
      ctx.save();
      ctx.shadowColor = m.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // 粒子
    for (const p of combat.particles) {
      ctx.fillStyle = rgba(p.color, clamp(p.life / p.maxLife, 0, 1));
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
    // 飘字
    for (const t of combat.texts) {
      ctx.save();
      ctx.globalAlpha = clamp(t.life / t.maxLife, 0, 1);
      ctx.font = `bold ${t.size}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05080f';
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }

  drawLighting(ctx, city, state, amb, env) {
    const lctx = this.lightCtx;
    lctx.clearRect(0, 0, this.width, this.height);

    // 夜色压暗
    const dark = 0.15 + amb.night * 0.64;
    ctx.save();
    ctx.fillStyle = `rgba(3,6,15,${dark})`;
    ctx.fillRect(0, 0, this.width, this.height);

    // 光源层（叠加）
    lctx.globalCompositeOperation = 'lighter';
    const lights = city.getNearbyLights(this.camera.x, this.camera.y, Math.max(this.width, this.height) / (2 * this.camera.zoom) + 120);

    const addLight = (wx, wy, radius, color, intensity) => {
      const s = this.worldToScreen(wx, wy);
      const r = radius * this.camera.zoom;
      if (s.x + r < 0 || s.x - r > this.width || s.y + r < 0 || s.y - r > this.height) return;
      const g = lctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, r);
      g.addColorStop(0, rgba(color, intensity));
      g.addColorStop(0.4, rgba(color, intensity * 0.35));
      g.addColorStop(1, rgba(color, 0));
      lctx.fillStyle = g;
      lctx.beginPath(); lctx.arc(s.x, s.y, r, 0, Math.PI * 2); lctx.fill();
    };

    for (const l of lights) {
      addLight(l.x, l.y, l.r, l.color, l.intensity * (0.35 + amb.night * 0.85));
    }

    // 玩家提灯 / 车灯
    const p = state.player;
    if (p.inVehicle) {
      const v = p.inVehicle;
      addLight(v.x + Math.cos(v.angle) * 120, v.y + Math.sin(v.angle) * 120, 190, '#fff0c2', 0.55);
    } else {
      addLight(p.x, p.y, 105, '#9fe8ff', 0.18 + amb.night * 0.18);
    }

    // 裂隙、香火与特效光
    for (const r of city.rifts) {
      if (r.sealed) continue;
      addLight(r.x, r.y, r.radius * (r.boss ? 3.6 : 2.2), r.boss ? PALETTE.vermilion : PALETTE.violet,
        (r.active || r.boss ? 0.55 : 0.14) * (0.5 + amb.night * 0.7));
    }
    for (const s of city.shrines) {
      if (s.lit) addLight(s.x, s.y, 140, '#ffc86b', 0.45);
    }
    for (const e of state.enemies) {
      if (e.dead) continue;
      addLight(e.x, e.y, e.radius * 3, e.cfg.glow, 0.18 + amb.night * 0.18);
    }
    for (const m of state.combat.missiles) {
      addLight(m.x, m.y, 70, m.color, 0.6);
    }

    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.72;
    ctx.drawImage(this.lightCanvas, 0, 0, this.width, this.height);
    ctx.restore();
  }

  drawWeather(ctx, env, amb, state) {
    const w = this.width, h = this.height;
    // 雨丝
    if (env.rainIntensity > 0.02) {
      ctx.save();
      ctx.strokeStyle = rgba('#a8d8ff', 0.22 * env.rainIntensity + 0.05);
      ctx.lineWidth = 1;
      const scaleX = 1600 / w, scaleY = 1000 / h;
      ctx.beginPath();
      for (const d of env.rainDrops) {
        const x = d.x / scaleX;
        const y = d.y / scaleY;
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.len * 0.22, y + d.len);
      }
      ctx.stroke();
      ctx.restore();
    }
    // 雾气
    if (env.weather === 'mist') {
      ctx.fillStyle = rgba('#9bb2d4', 0.07 + amb.night * 0.04);
      ctx.fillRect(0, 0, w, h);
    }
    // 夜晚浮游妖火
    if (amb.night > 0.4) {
      const scaleX = 1600 / w, scaleY = 1000 / h;
      for (const e of env.embers) {
        ctx.fillStyle = rgba(e.phase > 3 ? PALETTE.violet : PALETTE.cyan, 0.25 * amb.night);
        ctx.beginPath();
        ctx.arc(e.x / scaleX, e.y / scaleY, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Boss 战黑边
    const boss = state.enemies.find((e) => e.cfg.boss && !e.dead && dist(e.x, e.y, state.player.x, state.player.y) < 620);
    if (boss) {
      const bar = 38;
      ctx.fillStyle = '#05070d';
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
    }
  }

  drawVignette(ctx, amb, state) {
    const w = this.width, h = this.height;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(2,4,10,${0.42 + amb.night * 0.22})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 低血量红边
    const p = state.player;
    if (p.hp < p.maxHp * 0.3 && p.state !== 'dead') {
      const pulse = 0.18 + Math.sin(performance.now() * 0.008) * 0.08;
      const r = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.7);
      r.addColorStop(0, 'rgba(255,40,70,0)');
      r.addColorStop(1, `rgba(255,40,70,${pulse})`);
      ctx.fillStyle = r;
      ctx.fillRect(0, 0, w, h);
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
