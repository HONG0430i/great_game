/** 本地存档（localStorage）v2：完整世界状态持久化，向后兼容 v1，自动容错 */

const KEY = 'nightwatch_neon_ash_save_v2';
const KEY_V1 = 'nightwatch_neon_ash_save_v1';

export function saveGame(state) {
  try {
    const data = {
      version: 2,
      savedAt: Date.now(),
      time: state.env?.time ?? state.time ?? 0,
      player: {
        x: state.player.x, y: state.player.y,
        hp: state.player.hp, qi: state.player.qi,
        level: state.player.level, exp: state.player.exp,
        coins: state.player.coins, renown: state.player.renown,
        talismanIndex: state.player.talismanIndex,
      },
      missionIndex: state.missions.index,
      completed: state.missions.completed,
      bossDefeated: !!state.missions.bossDefeated,
      bounty: { ...state.missions.bounty },
      heat: state.heat,
      shrines: (state.city?.shrines ?? state.world?.shrines ?? []).filter((s) => s.lit).map((s) => s.id),
      sealedRifts: (state.city?.rifts ?? []).filter((r) => r.sealed).map((r) => r.id),
      progression: state.progression?.serialize?.() ?? null,
      worldstate: state.worldstate?.serialize?.() ?? null,
      settings: state.settings ? { ...state.settings } : null,
    };
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (data.version === 2) return data;
    }
    // v1 迁移
    const old = localStorage.getItem(KEY_V1);
    if (!old) return null;
    const d = JSON.parse(old);
    if (d.version !== 1) return null;
    return { ...d, version: 2 };
  } catch {
    return null;
  }
}

export function hasSave() {
  return !!loadGame();
}

export function clearSave() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch { /* ignore */ }
}
