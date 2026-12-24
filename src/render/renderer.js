/**
 * 2.5D 俯视角渲染管线
 * 分层：地面 → 道路/积水 → 建筑投影 → 深度排序实体(建筑/车/人/妖) → 特效 → 夜色与光源 → 雨雾 → 暗角
 */

import { WORLD, PALETTE } from '../data/config.js';
import { clamp, lerp, rgba, mixHex, dist } from '../core/utils.js';
import { PostFX } from './postfx.js';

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
    this.settings = null;
    this.postfx = new PostFX(this);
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
    this.postfx?.resize();
  }

  updateCamera(dt, target, combat, zoom = 1) {
    const look = 45;
    const tx = target.x + Math.cos(target.angle || 0) * look;
    const ty = target.y + Math.sin(target.angle || 0) * look;
    this.camera.x = lerp(this.camera.x, tx, Math.min(1, dt * 4.5));
    this.camera.y = lerp(this.camera.y, ty, Math.min(1, dt * 4.5));
    // 镜头推近脉冲（处决/破防演出）：剩余时间线性衰减为推近强度
    let pulse = 0;
    if (combat.zoomPulse > 0) {
      combat.zoomPulse = Math.max(0, combat.zoomPulse - dt);
      pulse = 0.17 * (combat.zoomPulse / (combat.zoomPulseMax || 0.5));
    }
    const targetZoom = zoom * (1 + pulse);
    const rate = pulse > 0 ? Math.min(1, dt * 9) : Math.min(1, dt * 3);
    this.camera.zoom = lerp(this.camera.zoom, targetZoom, rate);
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
    this.drawReflections(ctx, city, cx, cy, viewR, amb, env);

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
    this.drawVolumetrics(ctx, city, state, amb, env);
    ctx.restore();

    this.drawLighting(ctx, city, state, amb, env);
    this.drawWeather(ctx, env, amb, state);
    this.postfx.apply(ctx, state);
    this.drawVignette(ctx, amb, state);
  }

  /** 湿沥青上的霓虹倒影：把附近光源沿地面拉出带波纹扰动的竖向光带 */
  drawReflections(ctx, city, cx, cy, viewR, amb, env) {
    if (this.settings?.reflections === false || this.postfx.autoLevel <= 0) return;
    const wet = env.rainIntensity * 0.75 + amb.night * 0.45;
    if (wet < 0.15) return;
    const lights = city.getNearbyLights(cx, cy, viewR);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    let count = 0;
    for (const l of lights) {
      if (count++ > 42) break;
      if (!city.isRoad(l.x, l.y + 30)) continue;
      const len = clamp(l.r * 0.75, 40, 165) * (0.6 + wet * 0.6);
      const wid = clamp(l.r * 0.16, 9, 34);
      const g = ctx.createLinearGradient(0, 0, 0, len);
      const a = clamp(l.intensity * wet * 0.42 * (0.4 + amb.night * 0.8), 0, 0.6);
      g.addColorStop(0, rgba(l.color, a));
      g.addColorStop(0.35, rgba(l.color, a * 0.45));
      g.addColorStop(1, rgba(l.color, 0));
      ctx.fillStyle = g;
      // 分段错开，形成水面破碎感
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const yy = l.y + (i / segs) * len;
        const wobble = Math.sin(env.tick * 2.4 + i * 1.7 + l.x) * (3 + i * 1.6);
        const shrink = 1 - i / (segs + 1.5);
        ctx.fillRect(l.x - wid * shrink / 2 + wobble, yy, wid * shrink, len / segs * 0.82);
      }
    }
    ctx.restore();
  }

  /** 体积光柱：广场、结界与霓虹巨构上方的锥形辉光 */
  drawVolumetrics(ctx, city, state, amb, env) {
    if (this.settings?.quality === 'low' || this.postfx.autoLevel <= 0) return;
    const strength = 0.035 + amb.night * 0.075;
    if (strength < 0.04) return;
    const cx = this.camera.x, cy = this.camera.y;
    const viewR = Math.max(this.width, this.height) / (2 * this.camera.zoom) + 200;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sources = [];
    for (const l of city.getNearbyLights(cx, cy, viewR)) {
      if (l.kind === 'plaza' && dist(l.x, l.y, cx, cy) < viewR) sources.push({ x: l.x, y: l.y, r: 130, c: l.color, a: 1 });
    }
    for (const r of city.rifts) {
      if (r.sealed || dist(r.x, r.y, cx, cy) > viewR) continue;
      sources.push({ x: r.x, y: r.y, r: r.radius * (r.boss ? 2.6 : 1.2), c: r.boss ? PALETTE.vermilion : PALETTE.violet, a: r.active || r.boss ? 1 : 0.35 });
    }
    for (const s of city.shrines) {
      if (s.lit && dist(s.x, s.y, cx, cy) < viewR) sources.push({ x: s.x, y: s.y, r: 70, c: PALETTE.gold, a: 0.7 });
    }
    for (const src of sources.slice(0, 26)) {
      const sway = Math.sin(env.tick * 0.8 + src.x * 0.01) * 8;
      const g = ctx.createLinearGradient(src.x, src.y, src.x, src.y - src.r * 2.4);
      g.addColorStop(0, rgba(src.c, strength * src.a));
      g.addColorStop(1, rgba(src.c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(src.x - src.r * 0.22, src.y);
      ctx.lineTo(src.x + src.r * 0.22, src.y);
      ctx.lineTo(src.x + src.r * 0.72 + sway, src.y - src.r * 2.4);
      ctx.lineTo(src.x - src.r * 0.72 + sway, src.y - src.r * 2.4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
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
    const rx = b.x + ox, ry = b.y + oy;
    // 细节分级：软件渲染/低画质下自动退到骨架层，保证帧率不塌
    const detail = (this.settings?.quality === 'low' || this.postfx.autoLevel <= 0)
      ? 0 : this.settings?.quality === 'medium' ? 1 : 2;

    // 柔和投影（夜间随霓虹偏移）
    ctx.fillStyle = `rgba(2,4,10,${0.32 + amb.night * 0.22})`;
    ctx.fillRect(b.x + b.height * 0.16, b.y + b.height * 0.12, b.w, b.h);

    // 南立面与东立面：渐变 + 楼层线，制造真实"楼高"
    const south = ctx.createLinearGradient(b.x, b.y + b.h, b.x, b.y + b.h + oy);
    south.addColorStop(0, mixHex(b.wall, '#05070e', 0.30));
    south.addColorStop(1, mixHex(b.wall, '#05070e', 0.62));
    ctx.fillStyle = south;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + b.h);
    ctx.lineTo(rx, b.y + b.h + oy);
    ctx.lineTo(rx + b.w, b.y + b.h + oy);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    const east = ctx.createLinearGradient(b.x + b.w, 0, b.x + b.w + ox, 0);
    east.addColorStop(0, mixHex(b.wall, '#05070e', 0.48));
    east.addColorStop(1, mixHex(b.wall, '#05070e', 0.74));
    ctx.fillStyle = east;
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y);
    ctx.lineTo(rx + b.w, ry);
    ctx.lineTo(rx + b.w, ry + b.h);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.fill();

    // 立面横向楼层分隔（随高度加密）
    if (detail >= 1) {
      ctx.strokeStyle = rgba('#9db4d8', 0.045 + amb.night * 0.025);
      ctx.lineWidth = 1;
      const floors = Math.max(2, Math.min(7, Math.floor(b.height / 20)));
      for (let f = 1; f <= floors; f++) {
        const yy = b.y + b.h + (oy / (floors + 1)) * f;
        ctx.beginPath(); ctx.moveTo(b.x, yy); ctx.lineTo(rx + b.w, yy); ctx.stroke();
      }
      // 东立面的竖向窗带
      ctx.strokeStyle = rgba('#9db4d8', 0.04);
      for (let f = 1; f < floors; f++) {
        const xx = b.x + b.w + (ox / (floors + 1)) * f;
        ctx.beginPath(); ctx.moveTo(xx, ry); ctx.lineTo(xx, ry + b.h); ctx.stroke();
      }
    }

    // 屋顶主体与玻璃幕墙
    ctx.fillStyle = b.wall;
    ctx.fillRect(rx, ry, b.w, b.h);
    ctx.fillStyle = b.roof;
    ctx.fillRect(rx + 4, ry + 4, b.w - 8, b.h - 8);
    if (detail >= 1) {
      // 幕墙分格：竖向龙骨 + 横向横梁
      ctx.strokeStyle = rgba('#9db4d8', 0.075 + amb.night * 0.03);
      ctx.lineWidth = 1;
      const pane = 30;
      ctx.beginPath();
      for (let x = rx + 4 + pane; x < rx + b.w - 4; x += pane) { ctx.moveTo(x, ry + 4); ctx.lineTo(x, ry + b.h - 4); }
      for (let y = ry + 4 + pane; y < ry + b.h - 4; y += pane) { ctx.moveTo(rx + 4, y); ctx.lineTo(rx + b.w - 4, y); }
      ctx.stroke();
      // 天台边沿高光（顶/左受光）
      ctx.strokeStyle = rgba('#c8dcff', 0.14 + amb.night * 0.08);
      ctx.beginPath();
      ctx.moveTo(rx + 1, ry + b.h - 1); ctx.lineTo(rx + 1, ry + 1); ctx.lineTo(rx + b.w - 1, ry + 1);
      ctx.stroke();
      ctx.strokeStyle = rgba('#c8dcff', 0.055);
      ctx.beginPath();
      ctx.moveTo(rx + b.w - 1, ry + 1); ctx.lineTo(rx + b.w - 1, ry + b.h - 1); ctx.lineTo(rx + 1, ry + b.h - 1);
      ctx.stroke();
      ctx.strokeRect(rx + 4.5, ry + 4.5, b.w - 9, b.h - 9);
    }

    // 屋顶设备 / 天台纹样（带细小阴影与通风口）
    if (detail >= 2) {
      const eq = ((b.seed % 3) + 1);
      for (let i = 0; i < eq; i++) {
        const ew = 14 + (b.seed + i * 17) % 22;
        const eh = 12 + (b.seed + i * 31) % 18;
        const ex = rx + 12 + i * 36, ey = ry + 12 + ((b.seed >> i) % 24);
        ctx.fillStyle = 'rgba(2,4,9,0.35)';
        ctx.fillRect(ex + 2, ey + 2, ew, eh);
        ctx.fillStyle = 'rgba(120,145,180,0.13)';
        ctx.fillRect(ex, ey, ew, eh);
        ctx.strokeStyle = rgba('#9db4d8', 0.09);
        ctx.strokeRect(ex + 0.5, ey + 0.5, ew - 1, eh - 1);
      }
    }

    // 亮窗：窗框 + 内发光 + 偶发闪烁
    for (const w of b.windows) {
      const flick = 0.9 + 0.1 * Math.sin(env.tick * 0.7 + w.phase);
      const glow = (0.35 + 0.45 * amb.night) * flick;
      if (detail >= 1) {
        ctx.fillStyle = rgba('#040810', 0.8);
        ctx.fillRect(rx + w.x - 1, ry + w.y - 1, w.w + 2, w.h + 2);
      }
      ctx.fillStyle = w.warm ? rgba('#ffcf8a', glow) : rgba('#71e6ff', glow * 0.8);
      ctx.fillRect(rx + w.x, ry + w.y, w.w, w.h);
      if (detail >= 2 && amb.night > 0.4 && w.w > 7) {
        ctx.fillStyle = w.warm ? rgba('#fff0c8', glow * 0.5) : rgba('#d4f6ff', glow * 0.45);
        ctx.fillRect(rx + w.x + 1, ry + w.y + 1, 2, 2);
      }
    }

    // 檐口灯带：霓虹建筑沿屋顶边缘发光
    if (b.neon && detail >= 1) {
      const a = 0.2 + amb.neonStrength * 0.55;
      ctx.save();
      ctx.strokeStyle = rgba(b.neonColor, a);
      ctx.lineWidth = 1.6;
      ctx.shadowColor = b.neonColor;
      ctx.shadowBlur = 8 * amb.neonStrength;
      ctx.beginPath();
      ctx.moveTo(rx + 3, ry + b.h - 3);
      ctx.lineTo(rx + b.w - 3, ry + b.h - 3);
      ctx.stroke();
      ctx.restore();
    }

    // 霓虹招牌：外晕 + 灯管描边 + 悬挂支架
    if (b.neon && b.sign) {
      const pulse = 0.92 + 0.08 * Math.sin(env.tick * 3.1 + b.seed);
      const alpha = (0.45 + 0.55 * amb.neonStrength) * pulse;
      ctx.save();
      let sx = rx + 8, sy = ry + 8, sw = Math.min(b.w - 16, b.sign.length * 16 + 18), sh = 24;
      if (b.signSide === 'bottom') sy = ry + b.h - sh - 8;
      if (b.signSide === 'left') { sx = rx + 8; sy = ry + b.h / 2 - sh / 2; sw = Math.min(b.w - 16, b.sign.length * 13 + 14); }
      if (b.signSide === 'right') { sx = rx + b.w - sw - 8; sy = ry + b.h / 2 - sh / 2; }
      // 支架
      if (detail >= 2) {
        ctx.strokeStyle = rgba('#8ea6c8', 0.3);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx + 6, sy - 4); ctx.lineTo(sx + 6, sy);
        ctx.moveTo(sx + sw - 6, sy - 4); ctx.lineTo(sx + sw - 6, sy);
        ctx.stroke();
      }
      ctx.shadowColor = b.neonColor;
      ctx.shadowBlur = 18 * amb.neonStrength;
      ctx.fillStyle = rgba('#060b16', 0.82);
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = rgba(b.neonColor, alpha);
      ctx.lineWidth = 2;
      ctx.strokeRect(sx + 1, sy + 1, sw - 2, sh - 2);
      if (detail >= 2) {
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = rgba(b.neonColor, alpha * 0.45);
        ctx.strokeRect(sx + 4, sy + 4, sw - 8, sh - 8);
      }
      ctx.fillStyle = rgba(b.neonColor, alpha);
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
    this._drawCharacter(ctx, p.x, p.y, p.angle, hurt ? '#ff3b5c' : '#e8f6ff', 1, p.state, p.walkPhase, true);
    // 挥棍气劲 / 弹反弧
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    if (p.state === 'attack' && p.attack) {
      const extend = p.attack.phase === 'active';
      ctx.strokeStyle = rgba(PALETTE.cyan, extend ? 0.85 : 0.35);
      ctx.lineWidth = extend ? 3.5 : 1.8;
      ctx.shadowColor = PALETTE.cyan;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(0, 0, extend ? 52 : 36, -0.9, 0.9);
      ctx.stroke();
      if (extend) {
        ctx.strokeStyle = rgba('#ffffff', 0.55);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(0, 0, 58, -0.7, 0.7); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = rgba(PALETTE.cyan, 0.35);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(10, -9); ctx.lineTo(34, -11); ctx.stroke();
    }
    if (p.parryTimer > 0) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 3;
      ctx.shadowColor = PALETTE.gold;
      ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(0, 0, 28, -1.1, 1.1); ctx.stroke();
    }
    ctx.restore();
  }

  drawNpc(ctx, n, amb) {
    this._drawCharacter(ctx, n.x, n.y, n.angle || 0, n.color || '#b9c6d8', 0.85, 'idle', n.phase);
  }

  _drawCharacter(ctx, x, y, angle, color, scale, state, phase = 0, weapon = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const running = state === 'run';
    const bob = running ? Math.sin(phase) * 1.6 : 0;
    const stride = running ? Math.sin(phase) * 4 : 0;
    // 地面阴影（受姿态影响）
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(0, 7, 14, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(angle);

    // 双腿
    ctx.strokeStyle = '#0d1626';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2, -5); ctx.lineTo(-5 - stride, 3 + stride * 0.3);
    ctx.moveTo(-2, 5); ctx.lineTo(-5 + stride, 3 - stride * 0.3);
    ctx.stroke();

    // 风衣下摆（梯形，带边缘高光）
    ctx.fillStyle = '#101a2c';
    ctx.beginPath();
    ctx.moveTo(-2, -10); ctx.lineTo(-14, -8 - stride * 0.3);
    ctx.lineTo(-13, 8 - stride * 0.3); ctx.lineTo(-2, 10);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba(color, 0.28);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-14, -8 - stride * 0.3); ctx.lineTo(-13, 8 - stride * 0.3); ctx.stroke();

    // 躯干与肩甲
    ctx.fillStyle = '#16223a';
    ctx.beginPath(); ctx.ellipse(-2, 0, 13, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(2 + bob, 0, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba('#ffffff', 0.12);
    ctx.beginPath(); ctx.ellipse(4 + bob, -3, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
    // 腰带与徽记
    ctx.strokeStyle = rgba(PALETTE.gold, 0.75);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(7, 5); ctx.stroke();
    ctx.fillStyle = rgba(PALETTE.cyan, 0.9);
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3, -2); ctx.lineTo(0, 1); ctx.lineTo(-3, -2); ctx.closePath(); ctx.fill();

    // 手臂
    ctx.strokeStyle = '#1b2a44';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(2, -7); ctx.lineTo(13, -9); ctx.moveTo(2, 7); ctx.lineTo(13, 9); ctx.stroke();

    // 头与兜帽
    ctx.fillStyle = '#f4dfc4';
    ctx.beginPath(); ctx.arc(6 + bob, 0, 5.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.75);
    ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(5 + bob, 0, 6.4, -1.35, 1.35); ctx.stroke();
    ctx.fillStyle = '#0b1424';
    ctx.beginPath(); ctx.arc(8 + bob, -1.6, 1.1, 0, Math.PI * 2); ctx.fill();

    // 量天尺（玩家专属）
    if (weapon) {
      ctx.save();
      ctx.shadowColor = PALETTE.cyan;
      ctx.shadowBlur = 7;
      ctx.strokeStyle = '#d8c39a';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(10, -9); ctx.lineTo(34, -11); ctx.stroke();
      ctx.strokeStyle = rgba(PALETTE.cyan, 0.95);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(24, -10.2); ctx.lineTo(32, -10.8); ctx.stroke();
      ctx.restore();
    }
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

    // 阴影与地面妖气环
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(0, 7, e.radius * 0.95, e.radius * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    const aura = 0.16 + env.ambient.neonStrength * 0.18;
    ctx.strokeStyle = rgba(t.glow, aura);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 4, e.radius * 1.35, e.radius * 0.62, 0, 0, Math.PI * 2); ctx.stroke();
    if (e.burn > 0) {
      ctx.strokeStyle = rgba('#ff7a3d', 0.5);
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 6 + Math.sin(env.tick * 12) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    if (e.paralyzed > 0) {
      ctx.strokeStyle = rgba(PALETTE.cyan, 0.7);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = env.tick * 7 + i * 2.1;
        ctx.moveTo(Math.cos(a) * (e.radius + 4), Math.sin(a) * (e.radius + 4));
        ctx.lineTo(Math.cos(a + 0.5) * (e.radius + 12), Math.sin(a + 0.5) * (e.radius + 12));
      }
      ctx.stroke();
    }

    ctx.rotate(e.angle);
    const pulse = Math.sin(e.anim) * 1.5;
    ctx.shadowColor = t.glow;
    ctx.shadowBlur = 12 + env.ambient.neonStrength * 8;
    ctx.fillStyle = e.hurtFlash > 0 ? '#ffffff' : t.color;

    // 二阶段狂化的血色符环
    if (e.phase === 2) {
      ctx.save();
      ctx.strokeStyle = rgba(PALETTE.vermilion, 0.55 + Math.sin(env.tick * 6) * 0.15);
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 7]);
      ctx.beginPath(); ctx.arc(0, 0, e.radius + 15, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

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
      // 面具/眼与额间镇纹
      ctx.fillStyle = t.glow;
      ctx.fillRect(e.radius * 0.32, -e.radius * 0.36, 6, 3);
      ctx.fillRect(e.radius * 0.32, e.radius * 0.36 - 3, 6, 3);
      ctx.strokeStyle = rgba(t.glow, 0.65);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.45, -e.radius * 0.5);
      ctx.lineTo(e.radius * 0.1, -e.radius * 0.5);
      ctx.moveTo(-e.radius * 0.2, -e.radius * 0.72);
      ctx.lineTo(-e.radius * 0.2, -e.radius * 0.28);
      ctx.stroke();
      ctx.strokeStyle = rgba('#ffffff', 0.2);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, e.radius * 0.6, 0.6, 2.6); ctx.stroke();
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
    const hw = v.w / 2, hh = v.h / 2;

    // 前照灯光锥（夜间更明显）
    const beam = 0.06 + amb.night * 0.16;
    const g = ctx.createLinearGradient(hw, 0, hw + 165, 0);
    g.addColorStop(0, rgba('#fff2c4', beam));
    g.addColorStop(1, rgba('#fff2c4', 0));
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(hw - 2, -9); ctx.lineTo(hw + 165, -46);
    ctx.lineTo(hw + 165, 46); ctx.lineTo(hw - 2, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // 阴影与车轮
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.fillRect(-hw + 5, -hh + 6, v.w, v.h);
    ctx.fillStyle = '#080c15';
    for (const wx of [-hw + 13, hw - 17]) {
      for (const wy of [-hh - 2, hh - 3]) ctx.fillRect(wx, wy, 11, 5);
    }

    // 车体：上亮下暗的金属渐变
    const body = ctx.createLinearGradient(0, -hh, 0, hh);
    const base = v.hp < 50 ? mixHex(v.color, '#3a1c22', 0.5) : v.color;
    body.addColorStop(0, mixHex(base, '#dceaff', 0.16));
    body.addColorStop(0.5, base);
    body.addColorStop(1, mixHex(base, '#02040a', 0.45));
    ctx.fillStyle = body;
    ctx.strokeStyle = rgba('#bcd4ef', 0.4);
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, -hw, -hh, v.w, v.h, 7);
    ctx.fill(); ctx.stroke();

    // 挡风玻璃与斜向反光
    ctx.fillStyle = '#0b1526';
    this._roundRect(ctx, -6, -hh + 4, 20, v.h - 8, 3);
    ctx.fill();
    ctx.strokeStyle = rgba('#8fd4ff', 0.22);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-3, -hh + 6); ctx.lineTo(9, hh - 6); ctx.stroke();
    // 车顶符印 / 行李架
    ctx.strokeStyle = rgba('#9db4d8', 0.25);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-20, -hh + 5); ctx.lineTo(-20, hh - 5); ctx.stroke();

    // 前后灯与辉光
    ctx.save();
    ctx.shadowColor = '#fff4cf';
    ctx.shadowBlur = 10 * (0.4 + amb.night);
    ctx.fillStyle = '#fff4cf';
    ctx.fillRect(hw - 3, -hh + 3, 4, 6);
    ctx.fillRect(hw - 3, hh - 9, 4, 6);
    ctx.shadowColor = PALETTE.vermilion;
    ctx.shadowBlur = 9;
    ctx.fillStyle = PALETTE.vermilion;
    ctx.fillRect(-hw, -hh + 3, 3, 6);
    ctx.fillRect(-hw, hh - 9, 3, 6);
    ctx.restore();

    // 高速时的风线
    if (Math.abs(v.speed) > 300) {
      ctx.strokeStyle = rgba('#cfeaff', 0.16);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const oy = -hh + 5 + i * 10;
        ctx.moveTo(-hw - 26, oy); ctx.lineTo(-hw - 8, oy);
      }
      ctx.stroke();
    }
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
      // 远近两层雨丝，制造景深
      ctx.strokeStyle = rgba('#d8ecff', 0.09 * env.rainIntensity);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < env.rainDrops.length; i += 7) {
        const d = env.rainDrops[i];
        const x = d.x / scaleX, y = (d.y * 1.35) / scaleY;
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.len * 0.3, y + d.len * 1.5);
      }
      ctx.stroke();
      // 地面雨溅：下半屏的细碎亮点
      ctx.fillStyle = rgba('#cfe8ff', 0.16 * env.rainIntensity);
      for (let i = 0; i < 46; i++) {
        const seed = i * 97.3;
        const px = ((seed * 13.7 + env.tick * 90) % (w + 40)) - 20;
        const py = h * 0.55 + ((seed * 29.1) % (h * 0.45));
        const ph = (env.tick * 3 + i * 0.37) % 1;
        ctx.fillRect(px, py - ph * 3, 1.5, 1.5 + ph * 2);
      }
      ctx.restore();
    }
    // 镜头水滴（静态高光，不遮挡视野）
    if (env.rainIntensity > 0.4) {
      ctx.save();
      ctx.strokeStyle = rgba('#dff2ff', 0.055);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const px = (i * 331 + 97) % w, py = (i * 197 + 61) % h;
        ctx.moveTo(px, py); ctx.lineTo(px - 3, py + 16);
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
