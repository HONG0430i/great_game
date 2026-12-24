// 长跑稳定性测试：持续游玩 75s，采样 JS 堆与帧率，检查报错与内存增长
// 用法：node tools/soak.mjs [url] [seconds]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://localhost:4173/';
const seconds = Number(process.argv[3] || 75);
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
const heap = async () => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const v = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
  return Math.round(v / 1024 / 1024);
};

const result = { url, seconds, ok: false, deaths: 0, heapSamples: [], fpsSamples: [], finalScene: null, issues };

try {
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForSelector('canvas', { timeout: 20000 });
  if (await page.locator('#btn-start').isVisible()) await page.locator('#btn-start').click();
  await page.waitForTimeout(1500);

  const fpsSample = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const t0 = performance.now();
          const step = () => {
            frames += 1;
            const dt = performance.now() - t0;
            if (dt < 1000) requestAnimationFrame(step);
            else resolve(Math.round((frames / dt) * 1000));
          };
          requestAnimationFrame(step);
        }),
    );

  const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  const deadline = Date.now() + seconds * 1000;
  let round = 0;
  while (Date.now() < deadline) {
    // 每轮换个方向走，穿插攻击/施法/交互
    const k = keys[round % keys.length];
    await page.keyboard.down(k);
    await page.waitForTimeout(1400);
    await page.keyboard.up(k);
    for (const action of ['KeyJ', 'KeyJ', 'KeyK', 'KeyL', 'Space', 'KeyE']) {
      await page.keyboard.press(action);
      await page.waitForTimeout(120);
    }
    result.fpsSamples.push(await fpsSample());
    result.heapSamples.push(await heap());

    // 阵亡后走一遍复活流程，同时验证该路径不报错
    if ((await page.evaluate(() => window.__game?.scene)) === 'dead') {
      result.deaths += 1;
      if (await page.locator('#btn-respawn').isVisible()) {
        await page.locator('#btn-respawn').click();
        await page.waitForTimeout(600);
      }
    }
    round += 1;
  }

  result.finalScene = await page.evaluate(() => window.__game?.scene ?? null);
  const shot = path.join(outDir, 'soak.png');
  await page.screenshot({ path: shot });
  result.screenshotBytes = fs.statSync(shot).size;
} catch (e) {
  issues.push(`fatal: ${e.message}`);
} finally {
  await browser.close();
}

// 堆是锯齿形（GC 回收），用绝对值判断：末次采样相对基线不应多出 40MB
const baseline = Math.max(...result.heapSamples.slice(0, 3), 0);
const end = result.heapSamples[result.heapSamples.length - 1] ?? 0;
result.heapPeak = Math.max(...result.heapSamples, 0);
result.heapEnd = end;
result.heapGrowthMb = end - baseline;
const minFps = Math.min(...result.fpsSamples, Infinity);
result.minFps = Number.isFinite(minFps) ? minFps : 0;
result.ok = issues.length === 0 && result.finalScene === 'playing' && result.heapGrowthMb < 40 && result.minFps >= 30;

fs.writeFileSync(path.join(outDir, 'soak.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
