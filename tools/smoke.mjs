// 冒烟测试：真实浏览器加载游戏，检查崩溃/报错/画面输出/帧率，并实际进入游戏操作一轮
// 用法：node tools/smoke.mjs [url]
// 依赖：playwright-core（使用本机 Edge：SMOKE_CHANNEL=msedge，默认）
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://localhost:4173/';
const outDir = path.resolve('.artifacts');
fs.mkdirSync(outDir, { recursive: true });

const issues = [];
// 本地默认用系统 Edge；CI 传 SMOKE_CHANNEL='' 用 playwright 自带 chromium
const channel = process.env.SMOKE_CHANNEL ?? 'msedge';
const browser = await chromium.launch(channel ? { channel } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

page.on('console', (m) => {
  if (m.type() === 'error') issues.push(`console.error: ${m.text()}`);
});
page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => {
  const err = r.failure()?.errorText || '';
  if (err.includes('ERR_ABORTED')) return;
  issues.push(`requestfailed: ${r.url()} ${err}`);
});
page.on('response', (r) => {
  if (r.status() >= 400) issues.push(`http ${r.status()}: ${r.url()}`);
});

const sampleFps = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const t0 = performance.now();
        const step = () => {
          frames += 1;
          const dt = performance.now() - t0;
          if (dt < 2000) requestAnimationFrame(step);
          else resolve(Math.round((frames / dt) * 1000));
        };
        requestAnimationFrame(step);
      }),
  );

const readGame = () =>
  page.evaluate(() => {
    const g = window.__game;
    if (!g) return null;
    return {
      version: g.version ?? null,
      scene: g.scene ?? null,
      fps: typeof g.fps === 'number' ? Math.round(g.fps) : null,
      entities: g.entities ?? null,
      hp: g.player?.hp ?? null,
      x: Math.round(g.player?.x ?? 0),
      y: Math.round(g.player?.y ?? 0),
    };
  });

let result = {
  url,
  ok: false,
  canvas: false,
  titleFps: 0,
  playFps: 0,
  moved: 0,
  screenshotBytes: 0,
  playScreenshotBytes: 0,
  game: null,
  playGame: null,
  issues,
};

try {
  const resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  result.status = resp?.status() ?? 0;
  await page.waitForSelector('canvas', { timeout: 20000 });
  result.canvas = true;

  await page.waitForTimeout(2500);
  result.game = await readGame();
  result.titleFps = await sampleFps();
  const titleShot = path.join(outDir, 'title.png');
  await page.screenshot({ path: titleShot });
  result.screenshotBytes = fs.statSync(titleShot).size;

  // 实际进入游戏：点开始 → 走动 → 攻击 → 施法
  const startBtn = page.locator('#btn-start');
  if (await startBtn.isVisible()) {
    await startBtn.click();
    await page.waitForTimeout(800);
    const before = await readGame();

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyJ');
    await page.waitForTimeout(220);
    await page.keyboard.press('KeyJ');
    await page.keyboard.press('KeyL');
    await page.keyboard.press('Space');
    await page.waitForTimeout(600);

    result.playGame = await readGame();
    result.moved = before && result.playGame ? Math.round(Math.hypot(result.playGame.x - before.x, result.playGame.y - before.y)) : 0;
    result.playFps = await sampleFps();

    const playShot = path.join(outDir, 'playing.png');
    await page.screenshot({ path: playShot });
    result.playScreenshotBytes = fs.statSync(playShot).size;
  } else {
    issues.push('start button not visible');
  }
} catch (e) {
  issues.push(`fatal: ${e.message}`);
} finally {
  await browser.close();
}

const entered = result.playGame?.scene === 'playing';
result.ok =
  result.canvas &&
  result.screenshotBytes > 60000 &&
  result.playScreenshotBytes > 60000 &&
  entered &&
  result.moved > 5 &&
  result.playFps >= 30 &&
  issues.length === 0;

fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
