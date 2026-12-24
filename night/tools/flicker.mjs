// Мерцание: соседние кадры одного плана и карта того, что в них дрожит.
// node night/tools/flicker.mjs <папка> <имя> <lights | t=9:front> [кадров] [ширина] [высота]
import { createRequire } from 'node:module';
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, resolve } from 'node:path'; import { execSync } from 'node:child_process';
const { chromium } = createRequire(join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');
const [dir, name, plan, n = 9, w = 800, h = 450] = process.argv.slice(2), root = resolve(import.meta.dirname, '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer(async (q, r) => { try { r.end(await readFile(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))).then((b) => (r.writeHead(200, { 'content-type': MIME[extname(new URL(q.url, 'http://x').pathname)] || 'application/octet-stream' }), b))); } catch { r.writeHead(404); r.end(); } }).listen(0);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: +w, height: +h } });
pg.on('pageerror', (e) => console.log('pageerror', e.message)); pg.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 500)));
await pg.goto(`http://localhost:${srv.address().port}/night/index.html?hold&scale=1&seed=${process.env.SEED || 5}`); await pg.waitForFunction(() => window.__night?.ready, null, { timeout: 40000 });
const r = await pg.evaluate(async ([plan, n]) => {
  const g = __night, cv = document.getElementById('scene'), c = document.createElement('canvas'), W = c.width = cv.width, H = c.height = cv.height, x = c.getContext('2d', { willReadFrequently: true });
  if (plan !== 'bet') { g.place('w0'); g.start(); }
  if (plan === 'lights') for (let i = 0; i < 20; i++) g.stepOnly(0.05); else if (plan !== 'bet') { for (let i = 0; i < 70; i++) g.stepOnly(0.05); const [, t, m] = /t=([\d.]+):?(\w*)/.exec(plan); if (m) g.setShot(m); while (g.t < +t) g.stepOnly(1 / 30); }
  g.draw(1 / 60); const F = []; let shot;
  for (let i = 0; i < n; i++) { g.draw(1 / 60); x.drawImage(cv, 0, 0); if (i === (n >> 1)) shot = c.toDataURL(); const d = x.getImageData(0, 0, W, H).data, l = new Float32Array(W * H); for (let k = 0; k < l.length; k++) l[k] = d[k * 4] * 0.3 + d[k * 4 + 1] * 0.59 + d[k * 4 + 2] * 0.11; F.push(l); }
  // вторая разность: плавное движение почти не считается, вспышки считаются
  const m = new Float32Array(W * H); for (let i = 1; i < n - 1; i++) for (let k = 0; k < m.length; k++) m[k] += Math.abs(F[i - 1][k] - 2 * F[i][k] + F[i + 1][k]) / (n - 2);
  let s = 0, hot = 0, cnt = 0; for (let k = (W * H * 0.45) | 0; k < m.length; k++) { s += m[k]; cnt++; if (m[k] > 12) hot++; }
  const im = x.createImageData(W, H); for (let k = 0; k < m.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = Math.min(255, m[k] * 6); im.data[k * 4 + 3] = 255; } x.putImageData(im, 0, 0);
  return { mean: +(s / cnt).toFixed(2), hot: +((hot / cnt) * 100).toFixed(2), map: c.toDataURL(), shot };
}, [plan, +n]);
const { writeFile } = await import('node:fs/promises'); for (const k of ['map', 'shot']) await writeFile(`${dir}/${name}_${k}.png`, Buffer.from(r[k].split(',')[1], 'base64'));
console.log(name, plan, 'дрожание', r.mean, '| ярких мерцающих точек, %', r.hot); await b.close(); srv.close(); process.exit(0);
