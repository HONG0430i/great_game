/**
 * 临渊市程序化生成器
 * 确定性种子生成：街区 / 建筑 / 招牌 / 路灯 / 香火 shrine / 裂隙 rift / 车辆与 NPC 锚点
 * 碰撞采用 AABB 圆形推出，渲染与碰撞均按视野裁剪。
 */

import { WORLD, DISTRICTS, SIGNS, PALETTE } from '../data/config.js';
import { makeRng, rand, pick, chance, resolveCircleRect, clamp, dist } from '../core/utils.js';

const HALF_ROAD = WORLD.road / 2;
const PAD = 16;

export class City {
  constructor(seed = WORLD.seed) {
    this.rng = makeRng(seed);
    this.buildings = [];
    this.lights = [];
    this.shrines = [];
    this.rifts = [];
    this.carSpawns = [];
    this.npcSpawns = [];
    this.decals = [];
    this.districts = DISTRICTS;
    this.generate();
  }

  districtAt(x, y) {
    const qx = x < WORLD.width / 2 ? 0 : 1;
    const qy = y < WORLD.height / 2 ? 0 : 1;
    return DISTRICTS[qy * 2 + qx];
  }

  isRoad(x, y) {
    const mx = x % WORLD.block;
    const my = y % WORLD.block;
    return mx < HALF_ROAD || mx > WORLD.block - HALF_ROAD ||
           my < HALF_ROAD || my > WORLD.block - HALF_ROAD;
  }

  generate() {
    const rng = this.rng;
    const { cols, rows, block } = WORLD;
    const inset = HALF_ROAD + PAD;

    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const bx = gx * block + inset;
        const by = gy * block + inset;
        const bw = block - inset * 2;
        const bh = block - inset * 2;
        const cx = bx + bw / 2;
        const cy = by + bh / 2;
        const district = this.districtAt(cx, cy);

        // 中央广场（出生点与夜巡司驻地）与玄陵大结界，留空作战斗场地
        const isPlaza = (gx === 5 && gy === 5);
        const isArena = (gx === 10 && gy === 10);
        if (isPlaza || isArena) {
          this.decals.push({ x: cx, y: cy, r: 130, type: isPlaza ? 'plaza' : 'arena' });
          if (isArena) {
            this.rifts.push({ id: 'main_rift', x: cx, y: cy, radius: 110, boss: true, active: false });
          }
          this.addLightsAround(cx, cy, district.color, 4);
          continue;
        }

        // 街区生成策略随城区变化
        const splitV = district.id === 'central' ? chance(rng, 0.6) : chance(rng, 0.45);
        const pieces = splitV
          ? [{ x: bx, y: by, w: bw * rand(rng, 0.42, 0.58), h: bh },
             { x: bx + bw * rand(rng, 0.48, 0.62), y: by, w: 0, h: bh }]
          : [{ x: bx, y: by, w: bw, h: bh * rand(rng, 0.42, 0.58) },
             { x: bx, y: by + bh * rand(rng, 0.48, 0.62), w: bw, h: 0 }];

        // 修正第二块尺寸
        if (splitV) pieces[1].w = bx + bw - pieces[1].x;
        else pieces[1].h = by + bh - pieces[1].y;

        for (const p of pieces) {
          if (p.w < 60 || p.h < 60) continue;
          const margin = rand(rng, 0, 6);
          const w = p.w - margin * 2;
          const h = p.h - margin * 2;
          if (w < 55 || h < 55) continue;

          const height = district.id === 'central' ? rand(rng, 65, 135)
            : district.id === 'old' ? rand(rng, 28, 52)
            : district.id === 'harbor' ? rand(rng, 32, 60)
            : rand(rng, 40, 88);

          const baseColors = {
            central: ['#1a2840', '#1d2b45', '#22304b', '#18253b'],
            old: ['#2e2a35', '#342c36', '#292a33'],
            harbor: ['#20323a', '#26353b', '#1e2c33'],
            myth: ['#2a233e', '#302546', '#26203a'],
          };
          const wall = pick(rng, baseColors[district.id]);
          const roofHeight = Math.min(height * 0.45, 34);
          const neon = chance(rng, district.id === 'central' ? 0.72 : 0.42);
          const neonColor = chance(rng, 0.5) ? district.color : pick(rng, [PALETTE.vermilion, PALETTE.gold, PALETTE.cyan]);

          this.buildings.push({
            x: p.x + margin,
            y: p.y + margin,
            w, h,
            height,
            roofHeight,
            wall,
            roof: '#101726',
            district: district.id,
            neon,
            neonColor,
            sign: neon ? pick(rng, SIGNS) : null,
            signSide: pick(rng, ['top', 'bottom', 'left', 'right']),
            windows: this.makeWindows(rng, w, h, height),
            seed: Math.floor(rng() * 1e6),
          });

          if (neon) {
            const lx = p.x + margin + w / 2;
            const ly = p.y + margin + h / 2;
            this.lights.push({ x: lx, y: ly, r: 130 + height, color: neonColor, kind: 'neon', intensity: 0.55 });
          }
        }

        // 路灯：每个街区的四角附近
        if (chance(rng, 0.75)) {
          this.lights.push({ x: bx - 10, y: by - 10, r: 145, color: '#ffd79a', kind: 'lamp', intensity: 0.65 });
        }

        // 香火点：四个城区各 2 个，固定落在部分街区中心（空地）
        if ((gx * 3 + gy * 5) % 12 === 2 && !isPlaza && !isArena) {
          this.shrines.push({
            id: `shrine_${gx}_${gy}`,
            x: cx, y: cy,
            district: district.id,
            lit: false,
            radius: 46,
          });
        }

        // 小型裂隙：夜晚刷新妖祟
        if ((gx * 3 + gy * 7) % 11 === 0 && !isPlaza && !isArena) {
          const px = gx * block + HALF_ROAD;
          const py = gy * block + HALF_ROAD;
          this.rifts.push({ id: `rift_${gx}_${gy}`, x: px, y: py, radius: 46, boss: false, active: false });
        }

        // 车辆锚点（在道路上）
        if (chance(rng, 0.45)) {
          this.carSpawns.push({
            x: gx * block + rand(rng, 90, block - 90),
            y: gy * block + HALF_ROAD + (chance(rng, 0.5) ? -22 : 22),
            angle: chance(rng, 0.5) ? 0 : Math.PI,
          });
        }
        if (chance(rng, 0.35)) {
          this.carSpawns.push({
            x: gx * block + HALF_ROAD + (chance(rng, 0.5) ? -22 : 22),
            y: gy * block + rand(rng, 90, block - 90),
            angle: chance(rng, 0.5) ? Math.PI / 2 : -Math.PI / 2,
          });
        }

        // 行人锚点
        if (chance(rng, 0.35)) {
          this.npcSpawns.push({
            x: gx * block + rand(rng, 80, block - 80),
            y: gy * block + HALF_ROAD + rand(rng, -28, 28),
            district: district.id,
          });
        }
      }
    }

    // 出生点：中央广场
    this.spawn = { x: 5 * block + block / 2, y: 5 * block + block / 2 };
    this.bureau = { x: this.spawn.x - 70, y: this.spawn.y - 60, name: '夜巡司 · 第七处' };
    this.addLightsAround(this.spawn.x, this.spawn.y, PALETTE.cyan, 6);
  }

  addLightsAround(cx, cy, color, count) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.lights.push({
        x: cx + Math.cos(a) * 95,
        y: cy + Math.sin(a) * 95,
        r: 155,
        color,
        kind: 'plaza',
        intensity: 0.7,
      });
    }
  }

  makeWindows(rng, w, h, height) {
    const cols = Math.max(1, Math.floor((w - 18) / 30));
    const rows = Math.max(1, Math.floor((h - 18) / 34));
    const list = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (chance(rng, 0.56)) {
          list.push({
            x: 9 + c * ((w - 18) / cols) + 4,
            y: 9 + r * ((h - 18) / rows) + 5,
            w: Math.min(14, (w - 18) / cols - 9),
            h: Math.min(13, (h - 18) / rows - 10),
            warm: chance(rng, 0.65),
            phase: rng() * Math.PI * 2,
          });
        }
      }
    }
    return list;
  }

  /** 视野内建筑快速筛选 */
  getNearbyBuildings(x, y, radius) {
    const out = [];
    for (const b of this.buildings) {
      if (b.x > x + radius || b.x + b.w < x - radius ||
          b.y > y + radius || b.y + b.h < y - radius) continue;
      out.push(b);
    }
    return out;
  }

  getNearbyLights(x, y, radius) {
    const out = [];
    for (const l of this.lights) {
      if (dist(l.x, l.y, x, y) < radius + l.r) out.push(l);
    }
    return out;
  }

  /** 圆形实体与建筑/世界边界碰撞，返回修正后的位置 */
  collideCircle(x, y, r) {
    let nx = clamp(x, r + 8, WORLD.width - r - 8);
    let ny = clamp(y, r + 8, WORLD.height - r - 8);
    let hit = false;
    for (const b of this.getNearbyBuildings(nx, ny, r + 40)) {
      const res = resolveCircleRect(nx, ny, r, b);
      if (res) {
        nx = res.x;
        ny = res.y;
        hit = true;
      }
    }
    return { x: nx, y: ny, hit };
  }

  /** 判断两点之间是否被建筑阻挡（用于敌人视线/弹道） */
  lineBlocked(x1, y1, x2, y2) {
    const steps = Math.ceil(dist(x1, y1, x2, y2) / 26);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      for (const b of this.getNearbyBuildings(x, y, 4)) {
        if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true;
      }
    }
    return false;
  }
}
