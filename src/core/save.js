/** 本地存档（localStorage），自动容错 */

const KEY = 'nightwatch_neon_ash_save_v1';

export function saveGame(state) {
  try {
    const data = {
      version: 1,
      savedAt: Date.now(),
      time: state.time,
      player: {
        x: state.player.x, y: state.player.y,
        hp: state.player.hp, qi: state.player.qi,
        level: state.player.level, exp: state.player.exp,
        coins: state.player.coins, renown: state.player.renown,
        talismanIndex: state.player.talismanIndex,
      },
      missionIndex: state.missions.index,
      completed: state.missions.completed,
      shrines: state.world.shrines.filter((s) => s.lit).map((s) => s.id),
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
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (data.version !== 1) return null;
    return data;
  } catch {
    return null;
  }
}

export function hasSave() {
  return !!loadGame();
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
