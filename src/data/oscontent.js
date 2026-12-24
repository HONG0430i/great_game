/**
 * NEON-OS 内容层：修为脉络、商铺、阵营、图鉴、成就、动态事件与系统应用
 * 纯数据，无副作用；协作 AI 扩充内容时只改本文件。
 */

import { PALETTE } from './config.js';

/** 修为脉络：4 条 × 3 阶，effect 由 ProgressionSystem 聚合为属性修正 */
export const SKILL_PATHS = [
  {
    id: 'staff', name: '棍法 · 断岳', glyph: '棍', color: PALETTE.cyan,
    motto: '一寸短，一寸险；一棍落，一寸安。',
    nodes: [
      { id: 's1', name: '听劲', desc: '轻击伤害 +12%，连招更易衔接', cost: { coins: 160, renown: 10 }, requires: [], effect: { damage: 0.12 } },
      { id: 's2', name: '崩山', desc: '架势伤害 +25%，重击更易破防', cost: { coins: 380, renown: 35 }, requires: ['s1'], effect: { postureDamage: 0.25 } },
      { id: 's3', name: '一炷香', desc: '处决额外回复 12 气血、20 灵力', cost: { coins: 780, renown: 80 }, requires: ['s2'], effect: { healOnKill: 12, damage: 0.08 } },
    ],
  },
  {
    id: 'talisman', name: '符箓 · 敕令', glyph: '符', color: PALETTE.violet,
    motto: '以朱砂写雷，以黄纸借天。',
    nodes: [
      { id: 't1', name: '朱砂', desc: '符术威力 +18%，灵力上限 +15', cost: { coins: 180, renown: 12 }, requires: [], effect: { talismanPower: 0.18, maxQi: 15 } },
      { id: 't2', name: '叠篆', desc: '符术冷却 -20%，灵力回复 +35%', cost: { coins: 420, renown: 40 }, requires: ['t1'], effect: { talismanCooldown: 0.8, qiRegen: 0.35 } },
      { id: 't3', name: '借天', desc: '符术威力再 +30%，施法回复 6 气血', cost: { coins: 880, renown: 90 }, requires: ['t2'], effect: { talismanPower: 0.3, healOnKill: 6 } },
    ],
  },
  {
    id: 'body', name: '体魄 · 守夜', glyph: '体', color: PALETTE.gold,
    motto: '夜巡司没有替补，所以不能倒。',
    nodes: [
      { id: 'b1', name: '熬骨', desc: '气血上限 +28，移速 +6%', cost: { coins: 150, renown: 8 }, requires: [], effect: { maxHp: 28, moveSpeed: 0.06 } },
      { id: 'b2', name: '鹤步', desc: '闪避消耗 -25%，弹反窗口 +30%', cost: { coins: 360, renown: 30 }, requires: ['b1'], effect: { dodgeCost: 0.75, parryWindow: 0.3 } },
      { id: 'b3', name: '不眠', desc: '气血上限再 +45，暴击率 +12%', cost: { coins: 760, renown: 75 }, requires: ['b2'], effect: { maxHp: 45, critChance: 0.12 } },
    ],
  },
  {
    id: 'drive', name: '驭车 · 追风', glyph: '驭', color: PALETTE.jade,
    motto: '城市的脉络是路，路的尽头是今夜。',
    nodes: [
      { id: 'd1', name: '熟路', desc: '车辆极速 +12%，撞击伤害 +20%', cost: { coins: 140, renown: 6 }, requires: [], effect: { vehicleSpeed: 0.12, ram: 0.2 } },
      { id: 'd2', name: '铁壳', desc: '车辆耐久 +60，车载回复加快', cost: { coins: 340, renown: 28 }, requires: ['d1'], effect: { vehicleHp: 60 } },
      { id: 'd3', name: '霓虹渡', desc: '灵币收益 +25%，经验收益 +20%', cost: { coins: 720, renown: 70 }, requires: ['d2'], effect: { coinGain: 0.25, expGain: 0.2 } },
    ],
  },
];

export const SHOP_ITEMS = [
  { id: 'pill', name: '灵息丹', glyph: '丹', price: 60, kind: 'consumable', desc: '立即回复 60 气血与 30 灵力', effect: { heal: 60, qi: 30 } },
  { id: 'dew', name: '凝露', glyph: '露', price: 40, kind: 'consumable', desc: '立即回满灵力', effect: { qi: 999 } },
  { id: 'incense', name: '镇邪香', glyph: '香', price: 90, kind: 'consumable', desc: '立刻降低 35 点通缉热度', effect: { heat: -35 } },
  { id: 'compass', name: '探妖罗盘', glyph: '盘', price: 260, kind: 'consumable', desc: '30 秒内舆图显示全城妖祟', effect: { reveal: 30 } },
  { id: 'paper', name: '符纸强化', glyph: '纸', price: 320, kind: 'upgrade', max: 3, desc: '永久提升符术威力 8% / 级', effect: { talismanPower: 0.08 } },
  { id: 'bracer', name: '玄铁护腕', glyph: '腕', price: 300, kind: 'upgrade', max: 3, desc: '永久提升气血上限 20 / 级', effect: { maxHp: 20 } },
  { id: 'boots', name: '疾行符', glyph: '行', price: 280, kind: 'upgrade', max: 2, desc: '永久提升移速 5% / 级', effect: { moveSpeed: 0.05 } },
  { id: 'engine', name: '车用符印', glyph: '印', price: 340, kind: 'upgrade', max: 2, desc: '永久提升车辆极速 8% / 级', effect: { vehicleSpeed: 0.08 } },
];

export const FACTIONS = [
  { id: 'watch', name: '夜巡司 · 第七处', color: PALETTE.cyan, motto: '不入编制，不入史册。', perk: '悬赏报酬与声望' },
  { id: 'guild', name: '玄陵商会', color: PALETTE.gold, motto: '香火也是生意。', perk: '商铺折扣与灵币收益' },
  { id: 'market', name: '灰市 · 归墟', color: PALETTE.jade, motto: '不问来路，只问价钱。', perk: '稀有符箓与情报' },
  { id: 'cult', name: '残神祭众', color: PALETTE.violet, motto: '神明只是醒得比较晚。', perk: '妖祟知识，亦敌亦友' },
];

export const REP_TIERS = [
  { at: 0, name: '陌路' }, { at: 20, name: '相识' }, { at: 45, name: '信任' },
  { at: 70, name: '同盟' }, { at: 92, name: '传闻' },
];

export const CODEX = [
  { id: 'wraith', cat: '妖祟', name: '游魂', text: '地脉渗出的无名执念，白天消散，入夜成群。遇光则散，遇血则聚。' },
  { id: 'fox', cat: '妖祟', name: '妖狐', text: '尾焰能灼穿符纸。旧坊的老人说，它们曾替神明送信。' },
  { id: 'golem', cat: '妖祟', name: '石傀', text: '城下镇墓石像的碎片，被地脉重新拼起。架势极稳，需以重击破之。' },
  { id: 'boss', cat: '妖祟', name: '镇墓兽 · 铁面', text: '第一座镇在城下的石像。它认得夜巡司的棍，也认得这座城的罪。' },
  { id: 'central', cat: '地志', name: '中枢区', text: '霓虹与律法。高楼把夜色切成整齐的方格，也把结界的裂缝藏得很好。' },
  { id: 'old', cat: '地志', name: '旧坊', text: '香火与旧梦。屋檐低到能听见神明翻身。' },
  { id: 'harbor', cat: '地志', name: '港埠', text: '铁锈与潮声。潮水涨落与地脉同频，老水手从不夜航。' },
  { id: 'myth', cat: '地志', name: '玄陵', text: '结界与古神。城市建在裂隙之上，玄陵就是那道裂隙的呼吸口。' },
  { id: 'shrine', cat: '器物', name: '香火龛', text: '一炷香火，一寸人间。点燃后可作休整与重生之处。' },
  { id: 'rift', cat: '器物', name: '地脉裂隙', text: '紫色的缝。镇符能封一时，封不了一世。' },
  { id: 'talisman', cat: '器物', name: '三系符箓', text: '雷控、火燃、镇破。朱砂里掺了夜巡司自己的血。' },
  { id: 'staff', cat: '器物', name: '量天尺', text: '夜巡司制式短棍，可量妖气，也可断骨。' },
  { id: 'os', cat: '器物', name: 'NEON-OS', text: '第七处配发的腕上式终端，跑在一块不该存在的芯片上。' },
  { id: 'first', cat: '旧神', name: '第一座石像', text: '建城之前它就在了。人们先镇住它，再在它背上盖了城。' },
  { id: 'bureau', cat: '旧神', name: '第七处', text: '不写在任何编制里。档案里没有名字，街上有人记得。' },
  { id: 'ash', cat: '旧神', name: '霓烬', text: '霓虹烧尽之后落下的灰。有人说那是神明褪下的旧皮。' },
];

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: '第一炷香', desc: '首次伏诛妖祟', hint: 'stats.kills >= 1' },
  { id: 'seal_5', name: '缝补者', desc: '封印 5 处裂隙', hint: 'stats.seals >= 5' },
  { id: 'combo_15', name: '一气呵成', desc: '达成 15 连击', hint: 'stats.maxCombo >= 15' },
  { id: 'execute', name: '灵息归元', desc: '首次处决破防妖祟', hint: 'stats.executions >= 1' },
  { id: 'driver', name: '霓虹渡', desc: '累计驾驶 3000 距离', hint: 'stats.distance >= 3000' },
  { id: 'rich', name: '香火钱', desc: '持有 2000 灵币', hint: 'coins >= 2000' },
  { id: 'boss', name: '铁面之下', desc: '击败镇墓兽 · 铁面', hint: 'bossDefeated' },
  { id: 'scholar', name: '夜巡档案', desc: '解锁 10 条图鉴', hint: 'codex >= 10' },
  { id: 'adept', name: '四脉初成', desc: '修得 6 项修为', hint: 'skills >= 6' },
  { id: 'wanted', name: '城中之敌', desc: '通缉热度达到 90', hint: 'heat >= 90' },
  { id: 'events', name: '今夜有事', desc: '完成 3 起城市动态事件', hint: 'stats.events >= 3' },
  { id: 'all_districts', name: '走过临渊', desc: '踏遍四个城区', hint: 'districts.size >= 4' },
];

/** 城市动态事件模板：由 WorldStateSystem 按昼夜与区域抽取 */
export const EVENT_TYPES = [
  { id: 'tide', name: '妖潮涌动', glyph: '潮', color: PALETTE.violet, night: true, duration: 70,
    brief: '地脉在{区}翻了个身，裂隙附近的妖祟正成群涌出。',
    objective: 'kill', target: 8, reward: { coins: 260, renown: 18, rep: { watch: 8 } } },
  { id: 'escort', name: '商会护送', glyph: '商', color: PALETTE.gold, night: false, duration: 95,
    brief: '玄陵商会的货在{区}抛锚了。街上不太平，去把路清出来。',
    objective: 'kill', target: 4, reward: { coins: 320, renown: 10, rep: { guild: 12 } } },
  { id: 'missing', name: '失踪者', glyph: '寻', color: PALETTE.cyan, night: true, duration: 110,
    brief: '{区}有人没回家。夜巡司的档案里，这种事通常从香火断掉开始。',
    objective: 'shrine', target: 1, reward: { coins: 180, renown: 14, rep: { watch: 10 } } },
  { id: 'surge', name: '地脉暴动', glyph: '脉', color: PALETTE.vermilion, night: true, duration: 80,
    brief: '{区}的地脉读数飙红。封住裂隙，别让它连成一片。',
    objective: 'seal', target: 2, reward: { coins: 300, renown: 20, rep: { cult: 8 } } },
  { id: 'deal', name: '灰市交易', glyph: '市', color: PALETTE.jade, night: false, duration: 100,
    brief: '归墟的人在{区}摆了摊。清掉闻着味来的东西，账就算你的。',
    objective: 'kill', target: 5, reward: { coins: 420, renown: 8, rep: { market: 14 } } },
  { id: 'ritual', name: '残神夜祭', glyph: '祭', color: PALETTE.violet, night: true, duration: 90,
    brief: '祭众在{区}点起了不该点的灯。破防处决，让它们知道还有人在守夜。',
    objective: 'execute', target: 2, reward: { coins: 340, renown: 22, rep: { cult: 12 } } },
];

export const INTEL_LINES = [
  '「第七处的档案柜里，有一格专门放没有结论的案子。」',
  '「中枢区的霓虹从不在凌晨三点熄灭。那不是省电的问题。」',
  '「旧坊的香火铺子只卖三种香，第四种从不摆出来。」',
  '「港埠的潮位图和玄陵的地脉读数，是同一条曲线。」',
  '「NEON-OS 的芯片编号不属于任何已知厂商。」',
  '「铁面出现前，城下先响了一声，像有人翻了个身。」',
  '「悬赏榜上被划掉的名字，第二天会出现在图鉴里。」',
  '「有人在灰市卖夜巡司的旧徽章，成色很新。」',
];

export const OS_APPS = [
  { id: 'map', name: '舆图', glyph: '图', color: PALETTE.cyan, key: '1' },
  { id: 'contracts', name: '委托', glyph: '契', color: PALETTE.gold, key: '2' },
  { id: 'cultivation', name: '修为', glyph: '修', color: PALETTE.violet, key: '3' },
  { id: 'assets', name: '资产', glyph: '资', color: PALETTE.jade, key: '4' },
  { id: 'factions', name: '势力', glyph: '势', color: PALETTE.vermilion, key: '5' },
  { id: 'codex', name: '图鉴', glyph: '鉴', color: PALETTE.cyan, key: '6' },
  { id: 'intel', name: '情报', glyph: '闻', color: PALETTE.gold, key: '7' },
  { id: 'system', name: '系统', glyph: '核', color: PALETTE.paper, key: '8' },
];
