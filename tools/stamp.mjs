// Добавляет ?v=<версия> ко всем локальным ссылкам на .js/.css в собранном сайте,
// чтобы после деплоя браузер не брал старые модули из кеша.
// Использование: node tools/stamp.mjs _site <версия>
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [root = '_site', ver = String(Date.now())] = process.argv.slice(2);
const v = encodeURIComponent(ver.slice(0, 12));
const local = (u) => !/^[a-z]+:|^\/\//i.test(u) && !u.includes('?');

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'vendor') walk(p); continue; }
    let s = readFileSync(p, 'utf8');
    const before = s;
    if (p.endsWith('.html')) {
      s = s.replace(/\b(href|src)="([^"]+\.(?:js|css))"/g, (m, a, u) => (local(u) ? `${a}="${u}?v=${v}"` : m));
    } else if (p.endsWith('.js')) {
      // import … from './x.js', export … from '../x.js', import './x.js', import('./x.js')
      s = s.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+\.js)\2/g, (m, k, q, u) => (local(u) ? `${k}${q}${u}?v=${v}${q}` : m));
    } else continue;
    if (s !== before) writeFileSync(p, s);
  }
}
walk(root);
console.log(`stamped ${root} with v=${v}`);
