/**
 * NEON-OS · 夜巡司腕上终端
 * 一个真正运行在游戏内的"操作系统"：状态栏、应用坞、窗口、任务栏、桌面网格与键鼠输入路由。
 * 8 个应用与游戏世界双向联动，打开时世界进入冻结（终端态）。
 */

import { PALETTE, WORLD, DISTRICTS, LORE } from '../data/config.js';
import { OS_APPS, SKILL_PATHS, SHOP_ITEMS, FACTIONS, CODEX, ACHIEVEMENTS, INTEL_LINES } from '../data/oscontent.js';
import { clamp, formatClock, rgba } from '../core/utils.js';

const FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
const SERIF = '"STKaiti", "KaiTi", "Songti SC", serif';

export class NeonOS {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.app = 'map';
    this.sel = 0;
    this.hits = [];
    this.navHits = [];
    this.toast = null;
    this.toastTimer = 0;
    this.bootT = 0;
    this.codexCat = '全部';
    this._lastApp = null;
  }

  get isOpen() { return this.open; }

  toggle() {
    this.open = !this.open;
    if (this.open) {
      this.bootT = 0;
      this.sel = 0;
      this.game.audio?.sfx('ui');
    } else {
      this.game.audio?.sfx('ui');
    }
  }
  close() { if (this.open) this.toggle(); }

  notify(text, tone = 'info') {
    this.toast = { text, tone };
    this.toastTimer = 2.4;
  }

  setApp(id) {
    if (!OS_APPS.some((a) => a.id === id)) return;
    if (this.app !== id) { this.app = id; this.sel = 0; this.game.audio?.sfx('ui'); }
  }

  // ---------- 输入 ----------
  update(dt, input, game) {
    this.bootT = Math.min(1, this.bootT + dt * 4);
    this.toastTimer = Math.max(0, this.toastTimer - dt);

    if (input.justPressed('pause')) { this.close(); return; }
    if (input.justPressed('os')) { this.close(); return; }

    for (const a of OS_APPS) {
      if (input.down.has('Digit' + a.key)) { this.setApp(a.id); break; }
    }
    const navs = this.navHits;
    if (navs.length) {
      if (input.down.has('ArrowDown')) { this.sel = (this.sel + 1) % navs.length; }
      if (input.down.has('ArrowUp')) { this.sel = (this.sel - 1 + navs.length) % navs.length; }
      this.sel = clamp(this.sel, 0, Math.max(0, navs.length - 1));
      if (input.down.has('Enter') && this._enterLatch !== true) {
        this._enterLatch = true;
        const h = navs[this.sel];
        if (h) this.activate(h, game);
      }
      if (!input.down.has('Enter')) this._enterLatch = false;
    }

    if (input.mouse.pressed) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const mx = input.mouse.x / dpr;
      const my = input.mouse.y / dpr;
      for (let i = this.hits.length - 1; i >= 0; i--) {
        const h = this.hits[i];
        if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) {
          this.activate(h, game);
          break;
        }
      }
    }
  }

  activate(h, game) {
    if (h.app) { this.setApp(h.app); return; }
    if (h.action === 'close') { this.close(); return; }
    if (h.fn) {
      const r = h.fn(game);
      if (r && typeof r === 'object' && r.msg) this.notify(r.msg, r.ok ? 'good' : 'bad');
      else if (typeof r === 'string') this.notify(r, 'info');
      else this.notify('已执行', 'info');
    }
    h.dirty = true;
  }

  // ---------- 绘制基础件 ----------
  text(ctx, s, x, y, size = 12, color = '#e8f2ff', align = 'left', font = FONT) {
    ctx.font = `${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  }

  badge(ctx, x, y, w, h, color, filled = false) {
    ctx.save();
    ctx.fillStyle = filled ? rgba(color, 0.16) : 'rgba(6,11,22,0.62)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rgba(color, filled ? 0.85 : 0.4);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // 角标
    ctx.strokeStyle = rgba(color, 0.9);
    ctx.lineWidth = 2;
    const c = 7;
    ctx.beginPath();
    ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
    ctx.moveTo(x + w - c, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - c);
    ctx.stroke();
    ctx.restore();
  }

  bar(ctx, x, y, w, h, ratio, color, label = '') {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = rgba(color, 0.9);
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.fillRect(x, y, w * clamp(ratio, 0, 1), h);
    ctx.shadowBlur = 0;
    if (label) this.text(ctx, label, x + w + 8, y + h - 1, 10, rgba(PALETTE.paper, 0.8));
  }

  hit(x, y, w, hh, opts = {}) {
    const h = { x, y, w, h: hh, ...opts };
    this.hits.push(h);
    if (opts.nav) this.navHits.push(h);
    return h;
  }

  // ---------- 主渲染 ----------
  render(ctx, game) {
    if (!this.open) return;
    const R = game.renderer;
    const w = R.width, h = R.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.hits = [];
    this.navHits = [];
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = this.bootT;
    ctx.globalAlpha = a;

    // 桌面：暗化 + 网格 + 扫描线
    ctx.fillStyle = 'rgba(4,8,16,0.86)';
    ctx.fillRect(0, 0, w, h);
    const grid = 44;
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.045);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < w; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0; y < h; y += grid) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
    ctx.fillStyle = rgba(PALETTE.cyan, 0.02);
    for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);

    const dockW = 96;
    const topH = 66;
    const botH = 50;
    const wx = dockW + 20, wy = topH + 16;
    const ww = w - wx - 32, wh = h - wy - botH - 22;

    this.drawStatusBar(ctx, game, w, topH);
    this.drawDock(ctx, game, dockW, topH, h - botH);
    this.drawWindow(ctx, game, wx, wy, ww, wh);
    this.drawTaskbar(ctx, game, h - botH, w, botH);
    this.drawToast(ctx, w, h);

    ctx.restore();
  }

  drawStatusBar(ctx, game, w, h) {
    const p = game.player, env = game.env;
    ctx.fillStyle = 'rgba(8,14,26,0.92)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.3);
    ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(w, h); ctx.stroke();
    // LOGO
    ctx.fillStyle = rgba(PALETTE.cyan, 0.14);
    ctx.fillRect(18, 15, 34, 34);
    ctx.strokeStyle = PALETTE.cyan;
    ctx.strokeRect(18.5, 15.5, 33, 33);
    this.text(ctx, '夜', 35, 40, 21, PALETTE.cyan, 'center', SERIF);
    this.text(ctx, 'NEON-OS', 64, 31, 15, PALETTE.paper, 'left', FONT);
    this.text(ctx, '第七处 · 腕上终端 / KERNEL 2.4', 64, 48, 10, rgba(PALETTE.cyan, 0.7));

    const heat = game.heat || 0;
    const wanted = heat > 75 ? '全城通缉' : heat > 45 ? '镇邪司关注' : heat > 20 ? '有记录' : '清白';
    const items = [
      ['时刻', `${formatClock(env.time)} ${env.isNight ? '结界·夜' : '巡街·昼'}`],
      ['所在', game.city.districtAt(p.x, p.y).name],
      ['灵币', `${p.coins}`],
      ['声望', `${p.renown} · Lv.${p.level}`],
      ['通缉', wanted],
    ];
    let x = w - 30;
    for (let i = items.length - 1; i >= 0; i--) {
      const [k, v] = items[i];
      const col = i === 4 && heat > 45 ? PALETTE.vermilion : PALETTE.paper;
      this.text(ctx, v, x, 30, 13, col, 'right');
      this.text(ctx, k, x, 47, 10, rgba(PALETTE.cyan, 0.6), 'right');
      x -= Math.max(112, ctx.measureText(v).width + 44);
    }
    // 启动进度条
    if (this.bootT < 1) {
      ctx.fillStyle = rgba(PALETTE.cyan, 0.7);
      ctx.fillRect(0, h - 2, w * this.bootT, 2);
    }
  }

  drawDock(ctx, game, dockW, top, bottom) {
    const y0 = top + 14;
    ctx.fillStyle = 'rgba(7,12,22,0.8)';
    ctx.fillRect(8, y0, dockW - 16, bottom - y0 - 8);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.2);
    ctx.strokeRect(8.5, y0 + 0.5, dockW - 17, bottom - y0 - 9);
    const gap = Math.min(74, (bottom - y0 - 30) / OS_APPS.length);
    OS_APPS.forEach((app, i) => {
      const y = y0 + 14 + i * gap;
      const active = this.app === app.id;
      this.badge(ctx, 16, y, dockW - 32, gap - 8, app.color, active);
      this.text(ctx, app.glyph, 16 + (dockW - 32) / 2, y + 26, 22, app.color, 'center', SERIF);
      this.text(ctx, app.name, 16 + (dockW - 32) / 2, y + gap - 14, 10, active ? PALETTE.paper : rgba(PALETTE.paper, 0.6), 'center');
      this.hit(16, y, dockW - 32, gap - 8, { app: app.id, nav: false });
    });
  }

  drawWindow(ctx, game, x, y, w, h) {
    const app = OS_APPS.find((a) => a.id === this.app);
    // 窗体
    ctx.fillStyle = 'rgba(6,12,23,0.94)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rgba(app.color, 0.45);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    // 标题栏
    ctx.fillStyle = rgba(app.color, 0.1);
    ctx.fillRect(x, y, w, 40);
    ctx.strokeStyle = rgba(app.color, 0.3);
    ctx.beginPath(); ctx.moveTo(x, y + 40); ctx.lineTo(x + w, y + 40); ctx.stroke();
    this.text(ctx, app.glyph, x + 18, y + 27, 19, app.color, 'left', SERIF);
    this.text(ctx, `${app.name} / ${app.id.toUpperCase()}`, x + 48, y + 26, 14, PALETTE.paper);
    this.text(ctx, `NEON-OS · ${LORE.enTitle}`, x + w - 74, y + 25, 10, rgba(PALETTE.paper, 0.42), 'right');
    this.badge(ctx, x + w - 62, y + 8, 50, 24, PALETTE.vermilion, false);
    this.text(ctx, '× ESC', x + w - 37, y + 25, 10, PALETTE.vermilion, 'center');
    this.hit(x + w - 62, y + 8, 50, 24, { action: 'close' });

    const cx = x + 20, cy = y + 58, cw = w - 40, ch = h - 76;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cw, ch);
    ctx.clip();
    switch (this.app) {
      case 'map': this.drawMap(ctx, game, cx, cy, cw, ch); break;
      case 'contracts': this.drawContracts(ctx, game, cx, cy, cw, ch); break;
      case 'cultivation': this.drawCultivation(ctx, game, cx, cy, cw, ch); break;
      case 'assets': this.drawAssets(ctx, game, cx, cy, cw, ch); break;
      case 'factions': this.drawFactions(ctx, game, cx, cy, cw, ch); break;
      case 'codex': this.drawCodex(ctx, game, cx, cy, cw, ch); break;
      case 'intel': this.drawIntel(ctx, game, cx, cy, cw, ch); break;
      case 'system': this.drawSystem(ctx, game, cx, cy, cw, ch); break;
    }
    ctx.restore();
  }

  drawTaskbar(ctx, game, y, w, h) {
    ctx.fillStyle = 'rgba(8,14,26,0.95)';
    ctx.fillRect(0, y, w, h);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.3);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    let x = 20;
    for (const app of OS_APPS) {
      const label = `${app.key} ${app.name}`;
      const bw = 86;
      this.badge(ctx, x, y + 8, bw, h - 16, app.color, this.app === app.id);
      this.text(ctx, label, x + bw / 2, y + h / 2 + 4, 11, this.app === app.id ? PALETTE.paper : rgba(PALETTE.paper, 0.65), 'center');
      this.hit(x, y + 8, bw, h - 16, { app: app.id });
      x += bw + 6;
    }
    this.text(ctx, 'Tab 呼出 / 关闭 · 1-8 应用 · ↑↓ 选择 · Enter 确认 · 鼠标点击', w - 20, y + h / 2 + 4, 10, rgba(PALETTE.cyan, 0.6), 'right');
  }

  drawToast(ctx, w, h) {
    if (!this.toast || this.toastTimer <= 0) return;
    const t = this.toast;
    const col = t.tone === 'bad' ? PALETTE.vermilion : t.tone === 'good' ? PALETTE.jade : PALETTE.cyan;
    ctx.save();
    ctx.globalAlpha = clamp(this.toastTimer / 0.5, 0, 1) * this.bootT;
    const bw = 300, bx = w / 2 - bw / 2, by = h - 110;
    this.badge(ctx, bx, by, bw, 36, col, true);
    this.text(ctx, t.text, w / 2, by + 23, 12, col, 'center');
    ctx.restore();
  }

  // ---------- 应用：舆图 ----------
  drawMap(ctx, game, x, y, w, h) {
    const mapW = Math.min(w * 0.72, h * 0.92);
    const mapH = mapW;
    const mx = x + (w - mapW) / 2 - 80, my = y + 12;
    const s = mapW / WORLD.width;
    ctx.fillStyle = 'rgba(4,9,18,0.9)';
    ctx.fillRect(mx, my, mapW, mapH);
    ctx.strokeStyle = rgba(PALETTE.cyan, 0.4);
    ctx.strokeRect(mx + 0.5, my + 0.5, mapW - 1, mapH - 1);

    // 城区底色
    for (const d of DISTRICTS) {
      const qx = d.cx < 0.5 ? 0 : 1, qy = d.cy < 0.5 ? 0 : 1;
      ctx.fillStyle = rgba(d.color, 0.06 + game.worldstate.control[d.id] * 0.07);
      ctx.fillRect(mx + qx * mapW / 2, my + qy * mapW / 2, mapW / 2, mapW / 2);
      this.text(ctx, d.name, mx + qx * mapW / 2 + 12, my + qy * mapW / 2 + 24, 13, rgba(d.color, 0.9), 'left', SERIF);
    }
    // 道路
    ctx.strokeStyle = rgba('#8fb6e0', 0.14);
    ctx.lineWidth = Math.max(1, WORLD.road * s);
    for (let i = 0; i <= WORLD.cols; i++) {
      ctx.beginPath(); ctx.moveTo(mx + i * WORLD.block * s, my); ctx.lineTo(mx + i * WORLD.block * s, my + mapH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx, my + i * WORLD.block * s); ctx.lineTo(mx + mapW, my + i * WORLD.block * s); ctx.stroke();
    }
    // 建筑
    ctx.fillStyle = rgba('#7ba0cc', 0.28);
    for (const b of game.city.buildings) ctx.fillRect(mx + b.x * s, my + b.y * s, Math.max(1, b.w * s), Math.max(1, b.h * s));
    // 香火 / 裂隙
    for (const sh of game.city.shrines) {
      ctx.fillStyle = sh.lit ? PALETTE.gold : rgba(PALETTE.gold, 0.35);
      ctx.beginPath(); ctx.arc(mx + sh.x * s, my + sh.y * s, 3, 0, 6.28); ctx.fill();
    }
    for (const r of game.city.rifts) {
      if (r.sealed) continue;
      ctx.fillStyle = r.boss ? PALETTE.vermilion : PALETTE.violet;
      ctx.beginPath(); ctx.arc(mx + r.x * s, my + r.y * s, r.boss ? 6 : 3, 0, 6.28); ctx.fill();
    }
    // 事件标记
    for (const ev of game.worldstate.events) {
      const ex = mx + ev.x * s, ey = my + ev.y * s;
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(ex, ey, 9 + Math.sin(game.env.tick * 4) * 2, 0, 6.28); ctx.stroke();
      this.text(ctx, ev.glyph, ex, ey + 4, 11, ev.color, 'center', SERIF);
    }
    // 妖祟（罗盘生效时）
    if (game.progression.revealTimer > 0) {
      for (const e of game.enemies) {
        if (e.dead) continue;
        ctx.fillStyle = PALETTE.vermilion;
        ctx.fillRect(mx + e.x * s - 1.5, my + e.y * s - 1.5, 3, 3);
      }
    }
    // 玩家
    const px = mx + game.player.x * s, py = my + game.player.y * s;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = PALETTE.cyan;
    ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(px, py - 8); ctx.lineTo(px - 5, py + 6); ctx.lineTo(px + 5, py + 6); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;

    // 右侧信息面板
    const ix = mx + mapW + 24, iw = w - (mx - x + mapW + 24) - 8;
    this.text(ctx, '区域控制度', ix, y + 28, 13, PALETTE.cyan, 'left', SERIF);
    DISTRICTS.forEach((d, i) => {
      const yy = y + 48 + i * 44;
      this.text(ctx, d.name, ix, yy + 10, 11, PALETTE.paper);
      this.bar(ctx, ix, yy + 16, Math.max(60, iw - 20), 6, game.worldstate.control[d.id], d.color,
        `${Math.round(game.worldstate.control[d.id] * 100)}%`);
    });
    this.text(ctx, '图例', ix, y + 240, 12, PALETTE.gold, 'left', SERIF);
    const leg = [['○', '城市事件', PALETTE.violet], ['●', '香火龛', PALETTE.gold], ['●', '裂隙', PALETTE.violet], ['▲', '当前位置', '#ffffff']];
    leg.forEach((l, i) => this.text(ctx, `${l[0]}  ${l[1]}`, ix, y + 262 + i * 22, 11, l[2]));
    this.text(ctx, game.progression.revealTimer > 0
      ? `探妖罗盘生效中 · ${Math.ceil(game.progression.revealTimer)}s`
      : '探妖罗盘未启用 · 资产应用可购', ix, y + 364, 10, rgba(PALETTE.jade, 0.85));
  }

  // ---------- 应用：委托 ----------
  drawContracts(ctx, game, x, y, w, h) {
    const m = game.missions, c = m.current;
    const colW = Math.min(420, w * 0.48);
    this.text(ctx, '当前契约', x, y + 20, 13, PALETTE.gold, 'left', SERIF);
    this.badge(ctx, x, y + 30, colW, 180, PALETTE.gold, false);
    this.text(ctx, c.title, x + 16, y + 60, 17, PALETTE.paper, 'left', SERIF);
    this.text(ctx, `委托人 · ${c.giver}`, x + 16, y + 82, 11, rgba(PALETTE.cyan, 0.85));
    const lines = this.wrap(c.brief, Math.floor((colW - 32) / 12));
    lines.forEach((l, i) => this.text(ctx, l, x + 16, y + 106 + i * 19, 12, rgba(PALETTE.paper, 0.78)));
    this.text(ctx, `目标：${m.objectiveText}`, x + 16, y + 164, 11, PALETTE.gold);
    this.text(ctx, `奖赏：${c.reward.coins} 灵币 / ${c.reward.exp} 经验 / ${c.reward.renown} 声望`, x + 16, y + 190, 10, rgba(PALETTE.paper, 0.6));

    this.text(ctx, '悬赏榜', x, y + 240, 13, PALETTE.gold, 'left', SERIF);
    this.badge(ctx, x, y + 250, colW, 84, PALETTE.cyan, false);
    const b = m.bounty;
    this.text(ctx, b.active ? `清剿妖祟 ${b.progress}/${b.target}` : '暂无进行中的悬赏', x + 16, y + 278, 13, PALETTE.paper);
    if (b.active) this.bar(ctx, x + 16, y + 292, colW - 32, 7, b.progress / b.target, PALETTE.cyan);
    this.text(ctx, b.active ? `报酬 ${b.reward} 灵币 · 声望 +15` : '前往中央广场 · 夜巡司柜台接取', x + 16, y + 320, 10, rgba(PALETTE.paper, 0.6));
    this.hit(x, y + 250, colW, 84, { fn: (g) => { g.missions.acceptBounty({ player: g.player, audio: g.audio }); return '已在柜台登记悬赏'; }, nav: true });

    // 动态事件
    const ex = x + colW + 24, ew = w - colW - 24;
    this.text(ctx, `城市事件 · ${game.worldstate.events.length} 起进行中`, ex, y + 20, 13, PALETTE.violet, 'left', SERIF);
    if (!game.worldstate.events.length) {
      this.text(ctx, '街面暂且平静。地脉仍在跳。', ex, y + 56, 12, rgba(PALETTE.paper, 0.5));
    }
    game.worldstate.events.forEach((ev, i) => {
      const yy = y + 34 + i * 96;
      this.badge(ctx, ex, yy, ew, 86, ev.color, false);
      this.text(ctx, ev.glyph, ex + 14, yy + 32, 22, ev.color, 'left', SERIF);
      this.text(ctx, `${ev.name} · ${ev.districtName}`, ex + 46, yy + 26, 13, PALETTE.paper);
      this.text(ctx, ev.brief, ex + 46, yy + 46, 10, rgba(PALETTE.paper, 0.65));
      this.bar(ctx, ex + 46, yy + 58, ew - 100, 6, ev.progress / ev.target, ev.color,
        `${ev.progress}/${ev.target}`);
      this.text(ctx, `余 ${Math.ceil(ev.timeLeft)}s · ${ev.reward.coins} 灵币`, ex + ew - 12, yy + 78, 10, rgba(PALETTE.gold, 0.85), 'right');
    });
  }

  wrap(s, n) {
    const out = [];
    let cur = '';
    for (const ch of s) {
      cur += ch;
      if (cur.length >= n) { out.push(cur); cur = ''; }
    }
    if (cur) out.push(cur);
    return out.slice(0, 3);
  }

  // ---------- 应用：修为 ----------
  drawCultivation(ctx, game, x, y, w, h) {
    const p = game.player, pr = game.progression;
    this.text(ctx, `灵币 ${p.coins} · 声望 ${p.renown} · 已修 ${pr.skills.size}/${SKILL_PATHS.flatMap((q) => q.nodes).length}`,
      x, y + 18, 12, PALETTE.gold);
    const pathW = (w - 30) / 4;
    SKILL_PATHS.forEach((path, pi) => {
      const px = x + pi * (pathW + 10);
      this.badge(ctx, px, y + 32, pathW, h - 44, path.color, false);
      this.text(ctx, path.glyph, px + pathW / 2, y + 66, 26, path.color, 'center', SERIF);
      this.text(ctx, path.name, px + pathW / 2, y + 90, 12, PALETTE.paper, 'center');
      this.text(ctx, path.motto, px + pathW / 2, y + 110, 9, rgba(PALETTE.paper, 0.5), 'center');
      path.nodes.forEach((n, ni) => {
        const ny = y + 132 + ni * 96;
        const st = pr.skillStatus(n, p);
        const c = st === 'learned' ? PALETTE.jade : st === 'ready' ? path.color : rgba(PALETTE.paper, 0.28);
        ctx.strokeStyle = rgba(path.color, 0.4);
        ctx.lineWidth = 2;
        if (ni > 0) { ctx.beginPath(); ctx.moveTo(px + pathW / 2, ny - 40); ctx.lineTo(px + pathW / 2, ny - 8); ctx.stroke(); }
        this.badge(ctx, px + 12, ny, pathW - 24, 82, c, st === 'learned');
        this.text(ctx, n.name, px + 22, ny + 22, 13, c, 'left', SERIF);
        const dl = this.wrap(n.desc, Math.floor((pathW - 44) / 10));
        dl.forEach((l, i) => this.text(ctx, l, px + 22, ny + 40 + i * 15, 10, rgba(PALETTE.paper, 0.72)));
        this.text(ctx, st === 'learned' ? '已修得' : `${n.cost.coins} 灵币 / ${n.cost.renown} 声望`,
          px + 22, ny + 72, 10, st === 'ready' ? PALETTE.gold : rgba(PALETTE.paper, 0.45));
        this.hit(px + 12, ny, pathW - 24, 82, {
          nav: true,
          fn: (g) => g.progression.learn(n.id, g),
        });
      });
    });
    // 选中框
    const hit = this.navHits[this.sel];
    if (hit) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(hit.x - 3, hit.y - 3, hit.w + 6, hit.h + 6);
      ctx.setLineDash([]);
    }
  }

  // ---------- 应用：资产 ----------
  drawAssets(ctx, game, x, y, w, h) {
    const pr = game.progression, p = game.player;
    this.text(ctx, `灵币 ${p.coins} · 玄陵商会折扣 ${Math.round(pr.rep.guild * 0.2)}%`, x, y + 18, 12, PALETTE.jade);
    const cols = 2, cardW = (w - 20) / cols, cardH = 86;
    SHOP_ITEMS.forEach((item, i) => {
      const cx = x + (i % cols) * (cardW + 10);
      const cy = y + 32 + Math.floor(i / cols) * (cardH + 10);
      const lv = pr.upgrades.get(item.id) || 0;
      const inv = pr.inventory.get(item.id) || 0;
      const affordable = p.coins >= pr.priceOf(item);
      this.badge(ctx, cx, cy, cardW - 10, cardH, PALETTE.jade, affordable);
      this.text(ctx, item.glyph, cx + 12, cy + 34, 24, PALETTE.jade, 'left', SERIF);
      this.text(ctx, item.name, cx + 48, cy + 24, 13, PALETTE.paper);
      this.text(ctx, item.desc, cx + 48, cy + 44, 10, rgba(PALETTE.paper, 0.7));
      this.text(ctx, item.kind === 'upgrade' ? `强化 ${lv}/${item.max}` : `库存 ${inv}`,
        cx + 48, cy + 64, 10, rgba(PALETTE.cyan, 0.8));
      this.text(ctx, `${pr.priceOf(item)} 灵币`, cx + cardW - 22, cy + 24, 11, affordable ? PALETTE.gold : rgba(PALETTE.vermilion, 0.8), 'right');
      this.text(ctx, item.kind === 'upgrade' ? '点击强化' : '点击购入 / 库存中使用',
        cx + cardW - 22, cy + 64, 9, rgba(PALETTE.paper, 0.45), 'right');
      this.hit(cx, cy, cardW - 10, cardH, {
        nav: true,
        fn: (g) => g.progression.buy(item.id, g),
      });
    });
    // 库存使用区
    const iy = y + 32 + 4 * (cardH + 10) + 8;
    if (iy < y + h - 40) {
      this.text(ctx, '随身物 · 点击使用', x, iy + 14, 12, PALETTE.gold, 'left', SERIF);
      let bx = x;
      for (const item of SHOP_ITEMS.filter((s) => s.kind === 'consumable')) {
        const count = pr.inventory.get(item.id) || 0;
        if (!count) continue;
        this.badge(ctx, bx, iy + 24, 110, 40, PALETTE.cyan, false);
        this.text(ctx, `${item.name} ×${count}`, bx + 55, iy + 49, 11, PALETTE.cyan, 'center');
        this.hit(bx, iy + 24, 110, 40, { fn: (g) => g.progression.use(item.id, g) });
        bx += 118;
      }
    }
  }

  // ---------- 应用：势力 ----------
  drawFactions(ctx, game, x, y, w, h) {
    const pr = game.progression;
    this.text(ctx, '临渊市 · 四股暗流', x, y + 20, 13, PALETTE.vermilion, 'left', SERIF);
    FACTIONS.forEach((f, i) => {
      const cy = y + 36 + i * 108;
      this.badge(ctx, x, cy, w - 10, 96, f.color, false);
      this.text(ctx, f.name, x + 18, cy + 30, 16, PALETTE.paper, 'left', SERIF);
      this.text(ctx, f.motto, x + 18, cy + 52, 11, rgba(f.color, 0.9));
      this.text(ctx, `关系 · ${pr.repTier(f.id).name}`, x + w - 30, cy + 30, 13, f.color, 'right');
      this.bar(ctx, x + 18, cy + 66, w - 120, 9, pr.rep[f.id] / 100, f.color, `${Math.round(pr.rep[f.id])}/100`);
      this.text(ctx, `影响：${f.perk}`, x + 18, cy + 88, 10, rgba(PALETTE.paper, 0.55));
    });
  }

  // ---------- 应用：图鉴 ----------
  drawCodex(ctx, game, x, y, w, h) {
    const pr = game.progression;
    this.text(ctx, `夜巡档案 · 已录 ${pr.codex.size}/${CODEX.length}`, x, y + 18, 12, PALETTE.cyan);
    const cats = ['全部', '妖祟', '地志', '器物', '旧神'];
    let cxp = x;
    for (const c of cats) {
      this.badge(ctx, cxp, y + 28, 62, 26, PALETTE.cyan, this.codexCat === c);
      this.text(ctx, c, cxp + 31, y + 46, 11, PALETTE.paper, 'center');
      this.hit(cxp, y + 28, 62, 26, { fn: () => { this.codexCat = c; return `筛选：${c}`; } });
      cxp += 68;
    }
    const list = CODEX.filter((c) => this.codexCat === '全部' || c.cat === this.codexCat);
    const lw = Math.min(300, w * 0.38);
    list.forEach((c, i) => {
      const cy = y + 66 + i * 34;
      const got = pr.codex.has(c.id);
      this.badge(ctx, x, cy, lw, 30, got ? PALETTE.gold : rgba(PALETTE.paper, 0.25), this.sel === i);
      this.text(ctx, got ? `${c.cat} · ${c.name}` : `${c.cat} · 未录`, x + 12, cy + 20, 11,
        got ? PALETTE.paper : rgba(PALETTE.paper, 0.35));
      this.hit(x, cy, lw, 30, { fn: () => { this.sel = i; return null; }, nav: true });
    });
    const c = list[clamp(this.sel, 0, list.length - 1)];
    if (c) {
      const ex = x + lw + 24, ew = w - lw - 34;
      this.badge(ctx, ex, y + 66, ew, h - 80, PALETTE.gold, false);
      const got = pr.codex.has(c.id);
      this.text(ctx, got ? c.name : '档案残缺', ex + 20, y + 106, 22, PALETTE.gold, 'left', SERIF);
      this.text(ctx, `分类 · ${c.cat}`, ex + 20, y + 132, 11, rgba(PALETTE.cyan, 0.8));
      const lines = this.wrap(got ? c.text : '此条尚未录入。巡夜、伏诛、踏足与修为都会补全档案。', Math.floor((ew - 40) / 13));
      lines.forEach((l, i) => this.text(ctx, l, ex + 20, y + 166 + i * 22, 13, rgba(PALETTE.paper, 0.82)));
    }
  }

  // ---------- 应用：情报 ----------
  drawIntel(ctx, game, x, y, w, h) {
    const ws = game.worldstate, pr = game.progression;
    const cw = (w - 30) / 2;
    this.text(ctx, '街面传闻', x, y + 18, 13, PALETTE.gold, 'left', SERIF);
    ws.intel.slice(0, 8).forEach((it, i) => {
      const cy = y + 28 + i * 34;
      ctx.fillStyle = i === 0 ? rgba(PALETTE.gold, 0.09) : 'rgba(255,255,255,0.02)';
      ctx.fillRect(x, cy, cw, 30);
      this.text(ctx, it.text.slice(0, Math.floor(cw / 11)), x + 10, cy + 20, 11, rgba(PALETTE.paper, 0.78));
    });
    this.text(ctx, '行动日志', x + cw + 20, y + 18, 13, PALETTE.cyan, 'left', SERIF);
    pr.feed.slice(0, 10).forEach((it, i) => {
      const cy = y + 28 + i * 27;
      const col = it.tone === 'good' ? PALETTE.jade : it.tone === 'bad' ? PALETTE.vermilion
        : it.tone === 'event' ? PALETTE.violet : rgba(PALETTE.paper, 0.7);
      this.text(ctx, `› ${it.text}`, x + cw + 26, cy + 18, 11, col);
    });
    const ay = y + h - 118;
    this.text(ctx, `成就 ${pr.achievements.size}/${ACHIEVEMENTS.length}`, x, ay, 12, PALETTE.jade, 'left', SERIF);
    ACHIEVEMENTS.slice(0, 6).forEach((a, i) => {
      const got = pr.achievements.has(a.id);
      this.text(ctx, `${got ? '◆' : '◇'} ${a.name} · ${a.desc}`, x + (i % 2) * (cw + 20), ay + 24 + Math.floor(i / 2) * 24,
        10, got ? PALETTE.jade : rgba(PALETTE.paper, 0.38));
    });
    this.text(ctx, `巡夜时长 ${Math.floor(pr.stats.playTime / 60)} 分 · 伏诛 ${pr.stats.kills} · 处决 ${pr.stats.executions} · 事件 ${pr.stats.events}`,
      x + cw + 20, ay + 96, 10, rgba(PALETTE.cyan, 0.75));
  }

  // ---------- 应用：系统 ----------
  drawSystem(ctx, game, x, y, w, h) {
    const s = game.settings;
    this.text(ctx, '显示与后期', x, y + 20, 13, PALETTE.paper, 'left', SERIF);
    const toggles = [
      ['bloom', '霓虹辉光 Bloom'], ['chroma', '色差 Aberration'], ['reflections', '湿地倒影'],
      ['grain', '胶片颗粒'], ['scanlines', '扫描线'], ['shadows', '动态投影'],
    ];
    toggles.forEach((t, i) => {
      const cx = x + (i % 3) * ((w - 20) / 3), cy = y + 32 + Math.floor(i / 3) * 52;
      const on = !!s[t[0]];
      this.badge(ctx, cx, cy, (w - 40) / 3, 44, on ? PALETTE.cyan : rgba(PALETTE.paper, 0.3), on);
      this.text(ctx, `${on ? '◉' : '○'}  ${t[1]}`, cx + 12, cy + 27, 11, on ? PALETTE.paper : rgba(PALETTE.paper, 0.5));
      this.hit(cx, cy, (w - 40) / 3, 44, {
        nav: true,
        fn: (g) => { g.settings[t[0]] = !g.settings[t[0]]; return `${t[1]} ${g.settings[t[0]] ? '开启' : '关闭'}`; },
      });
    });
    const qy = y + 150;
    this.text(ctx, '画质档位', x, qy, 12, PALETTE.gold, 'left', SERIF);
    ['low', 'medium', 'high', 'ultra'].forEach((q, i) => {
      const bx = x + i * 96;
      this.badge(ctx, bx, qy + 12, 88, 36, PALETTE.gold, s.quality === q);
      this.text(ctx, q.toUpperCase(), bx + 44, qy + 35, 11, PALETTE.paper, 'center');
      this.hit(bx, qy + 12, 88, 36, { fn: (g) => { g.setQuality(q); return `画质 → ${q.toUpperCase()}`; }, nav: true });
    });
    this.text(ctx, `当前 ${s.quality.toUpperCase()} · ${game.fps.toFixed(0)} FPS · 实体 ${game.entities} · 渲染 ${game.renderer.width}×${game.renderer.height}`,
      x, qy + 74, 11, rgba(PALETTE.cyan, 0.8));

    const by = qy + 96;
    this.badge(ctx, x, by, 150, 40, PALETTE.jade, false);
    this.text(ctx, '立即写入档案', x + 75, by + 25, 12, PALETTE.jade, 'center');
    this.hit(x, by, 150, 40, { fn: (g) => ({ ok: g.saveNow(), msg: g._lastSaveOk ? '档案已写入' : '存档失败' }), nav: true });

    this.text(ctx, `${LORE.title} · v${game.version}`, x + 176, by + 18, 13, PALETTE.paper, 'left', SERIF);
    this.text(ctx, '零依赖 ES Modules · Canvas 2D · WebAudio · NEON-OS 2.4', x + 176, by + 36, 10, rgba(PALETTE.paper, 0.55));
    this.text(ctx, `${LORE.epigraph}  —  多 AI 协作共建`, x, y + h - 12, 11, rgba(PALETTE.gold, 0.75), 'left', SERIF);
  }
}
