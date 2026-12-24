// Снимки игры: node night/tools/shot.mjs <папка> <ширина> <высота> <сценарий…>
// Сценарий: bet | enter (своя машина в заезде) | garage | t=12:nose (момент гонки и камера) | wreck | done. Программный рендер: несколько секунд на кадр.
import { createRequire } from 'node:module';
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, resolve } from 'node:path'; import { execSync } from 'node:child_process';
const { chromium } = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
const [dir, w, h, ...plan] = process.argv.slice(2), root = resolve(import.meta.dirname, '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer(async (q, r) => { const p = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(p.startsWith(root) ? p : ''); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h } }); let bad = 0;
pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) { console.log(m.type(), m.text().slice(0, 900)); if (m.type() === 'error') bad = 1; } }); pg.on('pageerror', (e) => { console.log('pageerror', e.stack); bad = 1; });
await pg.goto(`http://localhost:${srv.address().port}/night/index.html?hold&scale=1&seed=${process.env.SEED || 5}${process.env.LOW ? '&low' : ''}`);
await pg.waitForFunction(() => window.__night?.ready, null, { timeout: 60000 }).catch((e) => { console.log(e.message); process.exit(1); });
if (process.env.CLEAN) await pg.addStyleTag({ content: 'body > :not(canvas) { display: none !important }' });   // CLEAN=1 — кадр без кнопок
for (const s of plan) {
  const r = await pg.evaluate((s) => {
    const g = window.__night, go = () => { if (g.state === 'bet') { g.openGarage(false); g.place('w0'); g.place('s1'); g.start(); for (let i = 0; i < 70; i++) g.stepOnly(0.05); } };
    if (s === 'garage') { g.openGarage(true); g.draw(0.016); } else if (s === 'enter') { g.openGarage(false); g.enter(1); g.draw(0.016); } else if (s === 'bet') { g.openGarage(false); g.draw(0.016); }
    else if (s === 'wreck') { go(); const w = g.plan.wreck.find(Boolean); if (!w) return 'аварии нет'; g.runTo(w.t + 1.9); } else if (s === 'done') { go(); g.runTo(1e9); }
    else { const [, t, m] = /t=([\d.]+):?(\w*)/.exec(s); go(); if (m) g.setShot(m); g.runTo(+t); }
    return `${g.state} t=${g.t.toFixed(1)} ${JSON.stringify(g.info)}`;
  }, s);
  await pg.waitForTimeout(700);
  await pg.screenshot({ path: `${dir}/${s.replace(/\W+/g, '_')}.png`, timeout: 60000 }); console.log(s, r);
}
await b.close(); srv.close(); process.exit(bad);
