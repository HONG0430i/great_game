// 冒烟测试：真实浏览器加载游戏，检查崩溃/报错/画面输出/帧率，产出截图
// 用法：node tools/smoke.mjs [url]
// 依赖：playwright-core（使用本机 Edge：SMOKE_CHANNEL=msedge，默认）
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://localhost:4173/';
const outDir = path.resolve('.artifacts');
fs.mkdirSync(outDir, { recursive: true });

const issues = [];
const browser = await chromium.launch({ channel: process.env.SMOKE_CHANNEL || 'msedge' });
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

let result = { url, ok: false, canvas: false, fps: 0, screenshotBytes: 0, game: null, issues };

try {
  const resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  result.status = resp?.status() ?? 0;
  await page.waitForSelector('canvas', { timeout: 20000 });
  result.canvas = true;

  await page.waitForTimeout(2500);
  result.game = await page.evaluate(() => {
    const g = window.__game;
    if (!g) return null;
    return {
      version: g.version ?? null,
      scene: g.scene ?? null,
      fps: typeof g.fps === 'number' ? Math.round(g.fps) : null,
      entities: g.entities ?? null,
    };
  });

  result.fps = await page.evaluate(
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

  const shot = path.join(outDir, 'smoke.png');
  await page.screenshot({ path: shot });
  result.screenshotBytes = fs.statSync(shot).size;
} catch (e) {
  issues.push(`fatal: ${e.message}`);
} finally {
  await browser.close();
}

// 判定：画面必须有实际像素输出（纯色/白屏截图会被压得很小）
result.ok = result.canvas && result.screenshotBytes > 60000 && issues.length === 0;

fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
