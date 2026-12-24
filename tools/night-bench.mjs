// 夜间压力实测（ENG 所有）：17 敌 + 雨 + 夜晚，采样 FPS 与 JS 堆
// 用法：node tools/night-bench.mjs [url] [rounds]
// 目的：为「光斑贴图 / 霓虹离屏缓存」等优化提供先测量后动手的依据
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://localhost:4173/';
const rounds = Number(process.argv[3] || 8);
const outDir = path.resolve('.artifacts');
fs.mkdirSync(outDir, { recursive: true });

const issues = [];
const channel = process.env.SMOKE_CHANNEL ?? 'msedge';
const browser = await chromium.launch(channel ? { channel } : {});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => {
  if (m.type() === 'error') issues.push(`console.error: ${m.text()}`);
});
page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`));

const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const heapMb = async () => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Math.round((metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576);
};

const result = { url, ok: false, samples: [], issues };

try {
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('canvas', { timeout: 20000 });
  if (await page.locator('#btn-start').isVisible()) await page.locator('#btn-start').click();
  await page.waitForTimeout(2500);

  // 切到夜晚 + 雨天，并在玩家周围补怪到 17 个
  result.setup = await page.evaluate(() => {
    const g = window.__game;
    if (!g) return { error: 'no __game' };
    if (g.env) {
      g.env.time = 0.82;
      if ('weather' in g.env) g.env.weather = 'rain';
      if ('rainIntensity' in g.env) g.env.rainIntensity = Math.max(g.env.rainIntensity, 0.85);
    }
    const types = ['wraith', 'fox', 'golem'];
    const before = g.enemies.filter((e) => !e.dead).length;
    for (let i = before; i < 17; i++) {
      const a = (i / 17) * Math.PI * 2;
      g.spawnEnemy(types[i % 3], g.player.x + Math.cos(a) * 260, g.player.y + Math.sin(a) * 260);
    }
    return {
      version: g.version,
      night: Number((g.env?.nightFactor ?? 0).toFixed(2)),
      weather: g.env?.weather,
      enemies: g.enemies.filter((e) => !e.dead).length,
      quality: g.settings?.quality ?? null,
      envKeys: g.env ? Object.keys(g.env).slice(0, 14) : [],
    };
  });

  await page.waitForTimeout(1500);

  for (let i = 0; i < rounds; i++) {
    const s = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const g = window.__game;
          let frames = 0;
          const t0 = performance.now();
          const step = () => {
            frames += 1;
            const dt = performance.now() - t0;
            if (dt < 2000) requestAnimationFrame(step);
            else
              resolve({
                fps: Math.round((frames / dt) * 1000),
                enemies: g.enemies.filter((e) => !e.dead).length,
                particles: g.combat?.particles?.length ?? null,
                night: Number((g.env?.nightFactor ?? 0).toFixed(2)),
                quality: g.settings?.quality ?? null,
                postfx: g.renderer?.postfx?.mode ?? g.postfx?.mode ?? null,
                scene: g.scene,
              });
          };
          requestAnimationFrame(step);
        }),
    );
    s.heapMb = await heapMb();
    result.samples.push(s);
    console.log(JSON.stringify(s));
    // 保持一定操作压力
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(400);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyJ');
  }

  await page.screenshot({ path: path.join(outDir, 'night-bench.png') });
} catch (e) {
  issues.push(`fatal: ${e.message}`);
} finally {
  await browser.close();
}

const fpsList = result.samples.map((s) => s.fps);
result.minFps = Math.min(...fpsList, Infinity);
result.avgFps = Math.round(fpsList.reduce((a, b) => a + b, 0) / Math.max(1, fpsList.length));
result.heapFirst = result.samples[0]?.heapMb ?? null;
result.heapLast = result.samples[result.samples.length - 1]?.heapMb ?? null;
result.ok = issues.length === 0 && result.samples.length > 0;
fs.writeFileSync(path.join(outDir, 'night-bench.json'), JSON.stringify(result, null, 2));
console.log(`SUMMARY minFps=${result.minFps} avgFps=${result.avgFps} heap=${result.heapFirst}->${result.heapLast}MB issues=${issues.length}`);
process.exit(result.ok ? 0 : 1);
