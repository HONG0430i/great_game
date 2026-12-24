/**
 * 零依赖构建：将静态站点原样复制到 dist/，供 GitHub Pages workflow 发布。
 * 保持原生 ES Modules 与相对路径，因此 /great_game/ 子路径可直接运行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const item of ['index.html', 'favicon.svg', 'styles', 'src', 'assets']) {
  const src = path.join(root, item);
  const dst = path.join(dist, item);
  fs.cpSync(src, dst, { recursive: true });
}

const html = path.join(dist, 'index.html');
if (!fs.existsSync(html)) throw new Error('构建失败：dist/index.html 不存在');
console.log(`BUILD OK -> dist/ (${fs.statSync(html).size} bytes index.html)`);
