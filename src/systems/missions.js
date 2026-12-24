/** 委托与叙事系统：主线契约、香火点、裂隙净化、悬赏循环 */

import { dist, clamp } from '../core/utils.js';
import { LORE } from '../data/config.js';

export const CONTRACTS = [
  {
    id: 'c1',
    title: '第一夜 · 旧坊异动',
    giver: '夜巡司 · 陈勘',
    brief: '旧坊的香火断了三炷。去东边的旧坊点亮一座香火龛，再清掉游荡的妖祟。',
    objective: '点亮任意 1 座香火龛，清除 3 只妖祟',
    type: 'kill_and_shrine',
    kills: 3,
    shrines: 1,
    reward: { coins: 180, exp: 120, renown: 20 },
    dialogue: [
      '「第七处，岸灯。档案里没有你的名字，但今夜得靠你。」',
      '「旧坊的封印松了。先把香火续上，再镇住那些从缝里爬出来的东西。」',
    ],
  },
  {
    id: 'c2',
    title: '封印之裂',
    giver: '夜巡司 · 陈勘',
    brief: '旧坊与玄陵之间浮出了新的裂隙。靠近紫色裂隙按 E 以镇符封印。',
    objective: '净化 2 处小型裂隙',
    type: 'rift',
    rifts: 2,
    reward: { coins: 260, exp: 180, renown: 35 },
    dialogue: [
      '「裂隙不是凭空开的，底下有东西在推。」',
      '「把镇符拍进缝里，能撑到天亮——但愿能。」',
    ],
  },
  {
    id: 'c3',
    title: '铁面镇墓',
    giver: '夜巡司 · 陈勘',
    brief: '玄陵大结界已经成形。镇墓兽·铁面借着地脉复生，必须在它走出玄陵前斩杀。',
    objective: '前往玄陵，击败「镇墓兽 · 铁面」',
    type: 'boss',
    reward: { coins: 600, exp: 500, renown: 100 },
    dialogue: [
      '「那东西不是妖，是当年镇在城下的第一座石像。」',
      '「它认得你的棍。别给它第二次站起来的机会。」',
    ],
  },
  {
    id: 'c4',
    title: '长夜未尽',
    giver: '夜巡司 · 第七处',
    brief: '临渊市的夜不会真正结束。继续巡夜、点亮香火、清理悬赏，书写自己的传闻。',
    objective: '自由巡夜：完成悬赏与探索',
    type: 'endless',
    reward: { coins: 0, exp: 0, renown: 0 },
    dialogue: ['「霓虹之下，神明未死。夜巡司，出勤。」'],
  },
];

export class MissionSystem {
  constructor() {
    this.index = 0;
    this.completed = [];
    this.kills = 0;
    this.shrinesLit = 0;
    this.riftsSealed = 0;
    this.bounty = { active: false, target: 5, progress: 0, reward: 140 };
    this.dialogue = [];
    this.dialogueTimer = 0;
    this.banner = null;
    this.bannerTimer = 0;
  }

  get current() {
    return CONTRACTS[Math.min(this.index, CONTRACTS.length - 1)];
  }

  get objectiveText() {
    const c = this.current;
    if (c.type === 'kill_and_shrine') {
      return `点亮香火 ${Math.min(this.shrinesLit, c.shrines)}/${c.shrines} · 清除妖祟 ${Math.min(this.kills, c.kills)}/${c.kills}`;
    }
    if (c.type === 'rift') return `净化裂隙 ${Math.min(this.riftsSealed, c.rifts)}/${c.rifts}`;
    if (c.type === 'boss') return '前往玄陵大结界 · 击败镇墓兽·铁面';
    return this.bounty.active
      ? `悬赏：清除妖祟 ${this.bounty.progress}/${this.bounty.target}`
      : '自由巡夜 · 与夜巡司柜台交谈领取悬赏';
  }

  get waypoint() {
    const c = this.current;
    if (c.type === 'kill_and_shrine') return { x: 3300, y: 1100, label: '旧坊' };
    if (c.type === 'rift') return { x: 3300, y: 3300, label: '玄陵方向' };
    if (c.type === 'boss') return { x: 10 * 400 + 200, y: 10 * 400 + 200, label: '玄陵大结界' };
    return null;
  }

  say(lines, duration = 5.0) {
    this.dialogue = Array.isArray(lines) ? lines.slice() : [lines];
    this.dialogueTimer = duration;
  }

  showBanner(title, subtitle = '', duration = 3.4) {
    this.banner = { title, subtitle };
    this.bannerTimer = duration;
  }

  start() {
    this.showBanner(LORE.title, LORE.epigraph, 4.2);
    this.say(CONTRACTS[0].dialogue, 8);
  }

  onKill(enemy, ctx) {
    this.kills++;
    if (this.bounty.active) this.bounty.progress++;
    const mod = ctx.progression?.mod || {};
    const coins = Math.round(enemy.cfg.coins * (mod.coinGain || 1));
    ctx.player.gainExp(enemy.cfg.exp * (mod.expGain || 1));
    ctx.player.coins += coins;
    ctx.player.renown += enemy.cfg.boss ? 30 : 2;
    ctx.combat.floatText(enemy.x, enemy.y - 44, `+${coins} 灵币`, '#ffc86b', 12);
    ctx.progression?.onKill(enemy, ctx);
    ctx.worldstate?.onKill(enemy, ctx);
    this.checkCompletion(ctx);
  }

  onShrineLit(shrine, ctx) {
    this.shrinesLit++;
    ctx.player.heal(60);
    this.showBanner('香火已续', '生命与灵力已回复 · 此处可作为休整点', 2.8);
    this.say('「一炷香火，一寸人间。」', 4);
    ctx.progression?.onShrine();
    ctx.progression?.unlockCodex('shrine');
    ctx.worldstate?.onShrine(ctx);
    this.checkCompletion(ctx);
  }

  onRiftSealed(rift, ctx) {
    this.riftsSealed++;
    ctx.player.coins += 80;
    ctx.player.gainExp(60);
    this.showBanner('裂隙已封', '妖气暂歇 · +80 灵币', 2.8);
    ctx.progression?.onSeal();
    ctx.progression?.unlockCodex('rift');
    ctx.worldstate?.onSeal(ctx);
    this.checkCompletion(ctx);
  }

  checkCompletion(ctx) {
    const c = this.current;
    let done = false;
    if (c.type === 'kill_and_shrine' && this.kills >= c.kills && this.shrinesLit >= c.shrines) done = true;
    if (c.type === 'rift' && this.riftsSealed >= c.rifts) done = true;
    if (c.type === 'boss' && this.bossDefeated) done = true;

    if (done && this.index < CONTRACTS.length - 1) {
      this.completed.push(c.id);
      const r = c.reward;
      const mod = ctx.progression?.mod || {};
      ctx.player.coins += Math.round(r.coins * (mod.coinGain || 1));
      ctx.player.gainExp(r.exp * (mod.expGain || 1));
      ctx.player.renown += r.renown;
      this.index++;
      this.kills = 0;
      this.shrinesLit = 0;
      this.riftsSealed = 0;
      this.showBanner(`委托完成 · ${c.title}`, `+${r.coins} 灵币 · +${r.exp} 经验`, 4);
      this.say([
        '「干得漂亮。档案里依旧不会写你的名字」',
        '「但这条街的人，今晚会多活一天。」',
        '「下一单已经压在桌上了。」',
      ], 7);
      ctx.audio?.sfx('pickup');
      if (this.current.type === 'boss') {
        this.say(CONTRACTS[2].dialogue, 8);
      }
    }

    if (this.bounty.active && this.bounty.progress >= this.bounty.target) {
      ctx.player.coins += this.bounty.reward;
      ctx.player.renown += 15;
      this.showBanner('悬赏达成', `+${this.bounty.reward} 灵币`, 3);
      this.bounty.active = false;
      ctx.audio?.sfx('pickup');
    }
  }

  acceptBounty(ctx) {
    if (this.bounty.active) {
      this.say('「悬赏已经接了，先去办完吧。」', 3.5);
      return;
    }
    this.bounty = { active: true, target: 4 + Math.floor(Math.random() * 4), progress: 0, reward: 140 + Math.floor(Math.random() * 80) };
    this.say('「城里有东西在闹。清掉它们，钱照付。」', 4.5);
    this.showBanner('已接取悬赏', `目标：清除 ${this.bounty.target} 只妖祟`, 3);
    ctx.audio?.sfx('ui');
  }

  update(dt, ctx) {
    this.dialogueTimer = Math.max(0, this.dialogueTimer - dt);
    if (this.dialogueTimer === 0) this.dialogue = [];
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    if (this.bannerTimer === 0) this.banner = null;

    // 香火点交互
    for (const s of ctx.city.shrines) {
      if (s.lit) continue;
      if (dist(ctx.player.x, ctx.player.y, s.x, s.y) < 62 && ctx.input.justPressed('interact')) {
        s.lit = true;
        ctx.audio?.sfx('seal');
        ctx.combat.spawn('ring', s.x, s.y, 110, '#ffc86b');
        this.onShrineLit(s, ctx);
      }
    }

    // 裂隙净化
    for (const r of ctx.city.rifts) {
      if (r.boss || r.sealed) continue;
      if (dist(ctx.player.x, ctx.player.y, r.x, r.y) < 72 && ctx.input.justPressed('interact')) {
        r.sealed = true;
        ctx.audio?.sfx('seal');
        ctx.combat.spawn('ring', r.x, r.y, 120, '#38e8ff');
        this.onRiftSealed(r, ctx);
      }
    }

    // 夜巡司柜台交互
    if (dist(ctx.player.x, ctx.player.y, ctx.city.bureau.x, ctx.city.bureau.y) < 78 &&
        ctx.input.justPressed('interact')) {
      this.acceptBounty(ctx);
    }
  }
}
