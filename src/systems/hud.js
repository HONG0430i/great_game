/** 游戏内 HUD：状态条、小地图、任务追踪、连击、Boss 血条、横幅与对白 */

import { PALETTE, WORLD, TALISMANS } from '../data/config.js';
import { clamp, rgba, formatClock, dist } from '../core/utils.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.notice = null;
    this.noticeTimer = 0;
  }

  notify(text, tone = 'info') {
    this.notice = { text, tone };
    this.noticeTimer = 2.6;
  }

  update(dt) {
    this.noticeTimer = Math.max(0, this.noticeTimer - dt);
    if (this.noticeTimer === 0) this.notice = null;
  }

  render(state) {
    const ctx = this.ctx;
    const w = this.canvas.width / (window.devicePixelRatio || 1);
    const h = this.canvas.height / (window.devicePixelRatio || 1);
    const { player, env, missions, combat, city, enemies } = state;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.drawBars(ctx, player, combat);
    this.drawMinimap(ctx, state, w, h);
    this.drawTopRight(ctx, env, player, state);
    this.drawMissionTracker(ctx, missions, w);
    this.drawBossBar(ctx, enemies, player, w, h);
    this.drawBanner(ctx, missions, w, h);
    this.drawDialogue(ctx, missions, w, h);
    this.drawNotice(ctx, w, h);
    this.drawInteractPrompt(ctx, state, w, h);
    this.drawControlsHint(ctx, w, h);

    ctx.restore();
  }

  drawBars(ctx, p, combat) {
    const x = 28, y = 26, w = 250;
    ctx.save();
    // 半透明底板
    ctx.fillStyle = 'rgba(6,10,20,0.62)';
    ctx.fillRect(x - 12, y - 12, w + 24, 92);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.25);
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 12.5, y - 12.5, w + 25, 93);

    const bar = (yy, ratio, color, label, value) => {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, yy, w, 9);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.fillRect(x, yy, w * clamp(ratio, 0, 1), 9);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(243,234,216,0.8)';
      ctx.font = '10px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, x, yy - 3);
      ctx.textAlign = 'right';
      ctx.fillText(value, x + w, yy - 3);
    };

    bar(y + 10, p.hp / p.maxHp, PALETTE.vermilion, '气血', `${Math.ceil(p.hp)}/${p.maxHp}`);
    bar(y + 38, p.qi / p.maxQi, PALETTE.cyan, '灵力', `${Math.ceil(p.qi)}/${p.maxQi}`);
    bar(y + 66, p.stamina / p.maxStamina, PALETTE.gold, '体力', `${Math.ceil(p.stamina)}`);

    // 当前符箓
    const t = p.talisman;
    ctx.fillStyle = rgba(t.color, 0.16);
    ctx.fillRect(x + w + 20, y - 12, 86, 92);
    ctx.strokeStyle = rgba(t.color, 0.55);
    ctx.strokeRect(x + w + 20.5, y - 11.5, 85, 91);
    ctx.fillStyle = t.color;
    ctx.font = 'bold 32px "Microsoft YaHei", serif';
    ctx.textAlign = 'center';
    ctx.fillText(t.short, x + w + 63, y + 28);
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f3ead8';
    ctx.fillText('Q 切换', x + w + 63, y + 52);
    ctx.fillStyle = rgba(t.color, 0.9);
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillText(t.name.split(' · ')[1] || '', x + w + 63, y + 70);

    // 连击数
    if (combat.combo >= 2) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 36px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.shadowColor = PALETTE.gold;
      ctx.shadowBlur = 14;
      ctx.fillText(`${combat.combo}`, x + 4, y + 142);
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText('连击', x + 48, y + 140);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  drawMinimap(ctx, state, w, h) {
    const { player, city, missions } = state;
    const size = 152;
    const x = w - size - 28;
    const y = h - size - 28;
    const scale = size / 1500;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(7,12,22,0.85)';
    ctx.fillRect(x, y, size, size);

    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(player.angle + Math.PI / 2);
    ctx.translate(-player.x * scale, -player.y * scale);

    // 道路
    ctx.strokeStyle = 'rgba(120,160,210,0.22)';
    ctx.lineWidth = WORLD.road * scale;
    for (let i = 0; i <= WORLD.cols; i++) {
      ctx.beginPath(); ctx.moveTo(i * WORLD.block, 0); ctx.lineTo(i * WORLD.block, WORLD.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * WORLD.block); ctx.lineTo(WORLD.width, i * WORLD.block); ctx.stroke();
    }
    // 建筑
    ctx.fillStyle = 'rgba(70,100,140,0.35)';
    for (const b of city.buildings) ctx.fillRect(b.x, b.y, b.w, b.h);
    // 香火
    for (const s of city.shrines) {
      ctx.fillStyle = s.lit ? '#ffc86b' : 'rgba(255,200,107,0.4)';
      ctx.beginPath(); ctx.arc(s.x, s.y, 22, 0, Math.PI * 2); ctx.fill();
    }
    // 裂隙
    for (const r of city.rifts) {
      if (r.sealed) continue;
      ctx.fillStyle = r.boss ? '#ff3b5c' : '#b06bff';
      ctx.beginPath(); ctx.arc(r.x, r.y, r.boss ? 45 : 22, 0, Math.PI * 2); ctx.fill();
    }
    // 妖祟
    for (const e of state.enemies) {
      if (e.dead) continue;
      ctx.fillStyle = e.cfg.boss ? '#ff3b5c' : '#ff7a90';
      ctx.beginPath(); ctx.arc(e.x, e.y, e.cfg.boss ? 32 : 16, 0, Math.PI * 2); ctx.fill();
    }
    // 任务目标
    const wp = missions.waypoint;
    if (wp) {
      ctx.strokeStyle = '#ffc86b';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(wp.x, wp.y, 60, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    // 外框与玩家指针
    ctx.save();
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.55);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x + size / 2, y + size / 2 - 7);
    ctx.lineTo(x + size / 2 - 5, y + size / 2 + 6);
    ctx.lineTo(x + size / 2 + 5, y + size / 2 + 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(243,234,216,0.75)';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', x + size / 2, y + 12);
    ctx.restore();
  }

  drawTopRight(ctx, env, player, state) {
    const w = this.canvas.width / (window.devicePixelRatio || 1);
    const right = w - 204;
    const y = 26;
    const district = state.city.districtAt(player.x, player.y);
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,20,0.62)';
    ctx.fillRect(right - 14, y - 10, 190, 76);
    ctx.strokeStyle = rgba(district.color, 0.35);
    ctx.strokeRect(right - 13.5, y - 9.5, 189, 75);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3ead8';
    ctx.font = 'bold 15px "Microsoft YaHei", sans-serif';
    ctx.fillText(district.name, right, y + 12);
    ctx.fillStyle = rgba(district.color, 0.85);
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillText(district.subtitle, right, y + 28);

    ctx.fillStyle = '#c8d6ea';
    ctx.font = '12px "Microsoft YaHei", monospace';
    const weather = env.weather === 'rain' ? '雨' : env.weather === 'mist' ? '雾' : '晴';
    ctx.fillText(`${formatClock(env.time)}  ${weather}  ${env.isNight ? '结界·夜' : '巡街·昼'}`, right, y + 50);

    // 灵币与声望
    ctx.fillStyle = PALETTE.gold;
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText(`灵币 ${player.coins}   声望 ${player.renown}   Lv.${player.level}`, right, y + 68);
    ctx.restore();
  }

  drawMissionTracker(ctx, missions, w) {
    const x = 28, y = 138;
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,20,0.58)';
    ctx.fillRect(x - 12, y - 10, 300, 66);
    ctx.strokeStyle = rgba(PALETTE.gold, 0.3);
    ctx.strokeRect(x - 11.5, y - 9.5, 299, 65);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`委托 · ${missions.current.title}`, x, y + 9);
    ctx.fillStyle = '#d8e4f4';
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText(missions.objectiveText, x, y + 30);
    const wp = missions.waypoint;
    if (wp) {
      ctx.fillStyle = rgba(PALETTE.cyan, 0.85);
      ctx.fillText(`指引：${wp.label}`, x, y + 48);
    }
    ctx.restore();
  }

  drawBossBar(ctx, enemies, player, w, h) {
    const boss = enemies.find((e) => e.cfg.boss && !e.dead && dist(e.x, e.y, player.x, player.y) < 620);
    if (!boss) return;
    const bw = 520, x = (w - bw) / 2, y = 58;
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,20,0.78)';
    ctx.fillRect(x - 16, y - 24, bw + 32, 62);
    ctx.strokeStyle = rgba(PALETTE.vermilion, 0.6);
    ctx.strokeRect(x - 15.5, y - 23.5, bw + 31, 61);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe2b8';
    ctx.font = 'bold 15px "Microsoft YaHei", serif';
    ctx.fillText(boss.name + (boss.phase === 2 ? '  ·  狂化' : ''), w / 2, y - 5);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x, y + 6, bw, 11);
    ctx.fillStyle = PALETTE.vermilion;
    ctx.shadowColor = PALETTE.vermilion;
    ctx.shadowBlur = 10;
    ctx.fillRect(x, y + 6, bw * clamp(boss.hp / boss.maxHp, 0, 1), 11);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffc86b';
    ctx.fillRect(x, y + 20, bw * clamp(boss.posture / boss.maxPosture, 0, 1), 3);
    ctx.restore();
  }

  drawBanner(ctx, missions, w, h) {
    if (!missions.banner) return;
    const b = missions.banner;
    const alpha = clamp(missions.bannerTimer / 0.6, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    const y = h * 0.22;
    const g = ctx.createLinearGradient(0, y - 48, 0, y + 48);
    g.addColorStop(0, 'rgba(5,8,16,0)');
    g.addColorStop(0.5, 'rgba(5,8,16,0.75)');
    g.addColorStop(1, 'rgba(5,8,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 48, w, 96);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 30px "Microsoft YaHei", serif';
    ctx.shadowColor = PALETTE.gold;
    ctx.shadowBlur = 18;
    ctx.fillText(b.title, w / 2, y + 4);
    ctx.shadowBlur = 0;
    if (b.subtitle) {
      ctx.fillStyle = '#d8e4f4';
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText(b.subtitle, w / 2, y + 30);
    }
    ctx.restore();
  }

  drawDialogue(ctx, missions, w, h) {
    if (!missions.dialogue.length) return;
    const line = missions.dialogue[0];
    const y = h - 112;
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,20,0.8)';
    ctx.fillRect(w * 0.2, y, w * 0.6, 62);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.4);
    ctx.strokeRect(w * 0.2 + 0.5, y + 0.5, w * 0.6 - 1, 61);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('夜巡司 · 通讯', w * 0.2 + 18, y + 18);
    ctx.fillStyle = '#f3ead8';
    ctx.font = '14px "Microsoft YaHei", sans-serif';
    ctx.fillText(line, w * 0.2 + 18, y + 44);
    ctx.restore();
  }

  drawNotice(ctx, w, h) {
    if (!this.notice) return;
    const a = clamp(this.noticeTimer / 0.5, 0, 1);
    const color = this.notice.tone === 'danger' ? PALETTE.vermilion
      : this.notice.tone === 'warn' ? PALETTE.gold : PALETTE.cyan;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(5,8,16,0.7)';
    ctx.fillRect(w / 2 - 110, h - 152, 220, 28);
    ctx.strokeStyle = rgba(color, 0.6);
    ctx.strokeRect(w / 2 - 109.5, h - 151.5, 219, 27);
    ctx.fillStyle = color;
    ctx.fillText(this.notice.text, w / 2, h - 133);
    ctx.restore();
  }

  drawInteractPrompt(ctx, state, w, h) {
    const { player, city } = state;
    let text = null;
    if (!player.inVehicle) {
      const car = player.nearestEntity(state.vehicles, 66);
      if (car) text = 'E · 驾车';
      if (!text) {
        const stagger = state.enemies.find((e) => !e.dead && e.state === 'stagger' && dist(player.x, player.y, e.x, e.y) < 72);
        if (stagger) text = 'E · 处决';
      }
      if (!text) {
        const lit = city.shrines.find((s) => !s.lit && dist(player.x, player.y, s.x, s.y) < 62);
        if (lit) text = 'E · 点燃香火（回复）';
      }
      if (!text) {
        const rift = city.rifts.find((r) => !r.boss && !r.sealed && dist(player.x, player.y, r.x, r.y) < 72);
        if (rift) text = 'E · 镇符封印裂隙';
      }
      if (!text && dist(player.x, player.y, city.bureau.x, city.bureau.y) < 78) text = 'E · 夜巡司柜台（领取悬赏）';
    } else {
      text = 'E · 下车   |   H · 鸣笛   |   Shift · 加速';
    }
    if (!text) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    const tw = Math.max(180, ctx.measureText(text).width + 30);
    ctx.fillStyle = 'rgba(6,10,20,0.78)';
    ctx.fillRect(w / 2 - tw / 2, h - 66, tw, 30);
    ctx.strokeStyle = rgba(PALETTE.gold, 0.7);
    ctx.strokeRect(w / 2 - tw / 2 + 0.5, h - 65.5, tw - 1, 29);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(text, w / 2, h - 46);
    ctx.restore();
  }

  drawControlsHint(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(243,234,216,0.42)';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WASD 移动 · Shift 疾跑 · Space 闪避 · J 轻击 · K 重击 · L 符术 · F 弹反 · Q 换符 · E 交互 · Tab NEON-OS 终端 · Esc 暂停', 28, h - 16);
    ctx.restore();
  }
}
