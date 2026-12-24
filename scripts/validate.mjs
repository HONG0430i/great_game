/**
 * 静态校验门禁（CI 与协作 AI 提交前必跑）
 * 用法：node scripts/validate.mjs
 * 检查：JS 语法、相对模块导入解析、HTML 资源引用、关键 DOM ID 完整性
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (name === '.git' || name === 'node_modules' || name === 'dist') continue;
      walk(p, out);
    } else out.push(p);
  }
  return out;
}

const files = walk(root);
const jsFiles = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));

// 1. 语法检查
for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    errors.push(`语法错误 ${path.relative(root, f)}: ${(e.stderr || '').toString().trim()}`);
  }
}

// 2. 相对导入解析
const importRe = /(?:import|export)\s+[^;]*?\s+from\s+['"](\.[^'"]+)['"]/g;
for (const f of jsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(importRe)) {
    const target = path.resolve(path.dirname(f), m[1]);
    if (!fs.existsSync(target)) {
      errors.push(`导入缺失 ${path.relative(root, f)} -> ${m[1]}`);
    }
  }
}

// 3. HTML 资源与 DOM ID
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
  if (!fs.existsSync(path.join(root, m[1]))) errors.push(`HTML 资源缺失: ${m[1]}`);
}
const mainJs = fs.readFileSync(path.join(root, 'src/main.js'), 'utf8');
for (const m of mainJs.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
  if (!html.includes(`id="${m[1]}"`)) errors.push(`DOM ID 缺失: ${m[1]}`);
}

// 4. 质量提示
if (jsFiles.length < 8) warnings.push('模块数量偏少，确认垂直切片是否完整');
if (html.includes('TODO')) warnings.push('index.html 含 TODO 标记');

console.log(`校验文件：${jsFiles.length} 个 JS 模块`);
if (warnings.length) warnings.forEach((w) => console.warn(`WARN: ${w}`));
if (errors.length) {
  errors.forEach((e) => console.error(`ERROR: ${e}`));
  process.exit(1);
}
console.log('PASS: 语法、导入、资源与 DOM 绑定全部通过');
