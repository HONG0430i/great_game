/**
 * 《夜巡司 · 霓烬》全局配置与数值表
 * 所有可调数值集中于此，协作 AI 修改平衡性时只需改本文件。
 */

export const PALETTE = {
  ink: '#070b14',
  deep: '#0d1424',
  asphalt: '#182133',
  asphaltWet: '#1d2b42',
  sidewalk: '#2a344a',
  cyan: '#38e8ff',
  vermilion: '#ff3b5c',
  gold: '#ffc86b',
  violet: '#b06bff',
  jade: '#5ef2b3',
  paper: '#f3ead8',
  fog: '#0b1220',
};

export const WORLD = {
  width: 4800,
  height: 4800,
  block: 400,
  road: 100,
  cols: 12,
  rows: 12,
  seed: 20261224,
};

export const TIME = {
  /** 一整个昼夜循环的秒数（现实时间） */
  cycle: 360,
  /** 0..1 表示一天中的进度，0.25 = 06:00, 0.5 = 12:00, 0.75 = 18:00 */
  start: 0.68,
  nightStart: 0.75,
  nightEnd: 0.25,
};

export const BALANCE = {
  player: {
    radius: 15,
    maxHp: 120,
    maxQi: 100,
    maxStamina: 100,
    walkSpeed: 175,
    sprintSpeed: 285,
    dodgeSpeed: 460,
    dodgeDuration: 0.28,
    dodgeIFrames: 0.22,
    dodgeCost: 22,
    qiRegen: 7.5,
    staminaRegen: 26,
    parryWindow: 0.18,
    invulnAfterHit: 0.55,
  },
  combat: {
    lightCombo: [
      { windup: 0.07, active: 0.10, recover: 0.13, range: 70, arc: 1.7, damage: 18, posture: 16, knock: 90 },
      { windup: 0.08, active: 0.11, recover: 0.14, range: 76, arc: 2.0, damage: 22, posture: 20, knock: 110 },
      { windup: 0.12, active: 0.14, recover: 0.24, range: 88, arc: 2.5, damage: 34, posture: 34, knock: 220 },
    ],
    heavy: { windup: 0.28, active: 0.14, recover: 0.30, range: 96, arc: 2.2, damage: 46, posture: 58, knock: 280 },
    hitstop: 0.055,
    finisherDamage: 120,
    comboTimeout: 1.15,
    /** 处决演出：冻结 → 慢动作 → 镜头推近，全部按真实时间计时 */
    execution: {
      hitstop: 0.14,       // 硬直冻结（秒，真实 dt 递减）
      slowmo: 0.34,        // 冻结结束后的慢动作时长（秒）
      slowmoScale: 0.22,   // 慢动作期间世界 dt 缩放
      zoomPulse: 0.55,     // 镜头推近脉冲时长（秒）
      zoomAmount: 0.17,    // 推近强度（camera.zoom 的额外倍率）
      shake: 12,
      audioDuck: 0.45,     // 处决音之后压制低权重音效的窗口（秒）
    },
    /** 破防演出：短促反馈 */
    stagger: {
      hitstop: 0.09,
      zoomPulse: 0.30,
    },
  },
  vehicle: {
    accel: 300,
    reverseAccel: 160,
    maxSpeed: 430,
    boostSpeed: 560,
    friction: 0.985,
    turnRate: 2.6,
    maxHp: 160,
  },
  heat: {
    decayPerSec: 1.6,
    gainPerKill: 18,
    threshold: 60,
  },
};

export const TALISMANS = [
  {
    id: 'thunder',
    name: '雷符 · 惊蛰',
    short: '雷',
    cost: 26,
    cooldown: 0.55,
    color: PALETTE.cyan,
    radius: 155,
    damage: 40,
    posture: 32,
    desc: '释放环形雷涌，击退并麻痹周围妖祟',
  },
  {
    id: 'fire',
    name: '火符 · 离明',
    short: '火',
    cost: 32,
    cooldown: 0.75,
    color: PALETTE.vermilion,
    radius: 185,
    damage: 56,
    posture: 20,
    desc: '向面朝方向投掷爆燃符箓，留下灼烧余烬',
  },
  {
    id: 'seal',
    name: '镇符 · 定岳',
    short: '镇',
    cost: 38,
    cooldown: 1.2,
    color: PALETTE.gold,
    radius: 130,
    damage: 24,
    posture: 80,
    desc: '镇压一切妖气，大幅削减架势并回复少量生命',
  },
];

export const DISTRICTS = [
  { id: 'central', name: '中枢区', subtitle: '霓虹与律法', color: '#38e8ff', cx: 0.25, cy: 0.25 },
  { id: 'old', name: '旧坊', subtitle: '香火与旧梦', color: '#ffc86b', cx: 0.75, cy: 0.25 },
  { id: 'harbor', name: '港埠', subtitle: '铁锈与潮声', color: '#5ef2b3', cx: 0.25, cy: 0.75 },
  { id: 'myth', name: '玄陵', subtitle: '结界与古神', color: '#b06bff', cx: 0.75, cy: 0.75 },
];

export const SIGNS = [
  '夜巡司', '老陈面馆', '霓虹里', '长生堂', '镇夜茶室', '玄药铺', '临渊日报',
  '九霄典当', '归墟KTV', '白露香烛', '铁面修车', '山海便民', '不见天', '听雨楼',
  '雷火五金', '渡口', '考古事务所', '阴司咖啡',
];

export const LORE = {
  title: '夜巡司 · 霓烬',
  enTitle: 'NIGHTWATCH : NEON ASH',
  epigraph: '霓虹之下，神明未死。',
  intro: [
    '临渊市，一座建在上古裂隙之上的现代都会。',
    '白日里它车水马龙，入夜后结界垂落，旧神与妖祟便从地底的缝隙里醒来。',
    '你隶属「夜巡司」——不写在任何编制里的第七处。',
    '今夜，旧坊的封印裂了。带上棍与符，去把城市守回来。',
  ],
};
