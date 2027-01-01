import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const assetsDir = join(root, 'public', 'assets');
const creditsPath = join(root, 'CREDITS.md');

function collectFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectFiles(full));
    else if (entry !== '.gitkeep' && !entry.startsWith('.')) out.push(full);
  }
  return out;
}

const files = collectFiles(assetsDir);
if (files.length === 0) {
  console.log('check-credits: 无外部资源文件，通过。');
  process.exit(0);
}

const credits = readFileSync(creditsPath, 'utf8');
const missing = files.map((f) => basename(f)).filter((name) => !credits.includes(name));

if (missing.length > 0) {
  console.error('check-credits: 以下资源未在 CREDITS.md 登记：', missing.join(', '));
  process.exit(1);
}

console.log(`check-credits: ${files.length} 个外部资源均已登记，通过。`);
