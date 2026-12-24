// Снимок кадра: node night/tools/shot.mjs out.png [shot=0] [t=1.1] [ширина=1280] [высота=720] [scale=1]
import { createRequire } from 'node:module';
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, resolve } from 'node:path'; import { execSync } from 'node:child_process';
const { chromium } = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
const [out = 'night.png', shot = 0, t = 1.1, w = 1280, h = 720, scale = 1] = process.argv.slice(2), root = resolve(import.meta.dirname, '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer(async (q, r) => { const p = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = await readFile(p.startsWith(root) ? p : ''); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: +w, height: +h } }); let bad = 0;
pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text())) { console.log(m.type(), m.text().slice(0, 1500)); if (m.type() === 'error') bad = 1; } }); pg.on('pageerror', (e) => { console.log('pageerror', e.message); bad = 1; });
const t0 = Date.now();
await pg.goto(`http://localhost:${srv.address().port}/night/index.html?clean&shot=${shot}&t=${t}&scale=${scale}`);
await pg.waitForFunction(() => window.__night?.ready, null, { timeout: 540000 }).catch((e) => { console.log(e.message); bad = 1; });
await pg.screenshot({ path: out, timeout: 300000 }); console.log(out, ((Date.now() - t0) / 1000).toFixed(1) + ' с', JSON.stringify(await pg.evaluate(() => window.__night?.info)));
await b.close(); srv.close(); process.exit(bad);
