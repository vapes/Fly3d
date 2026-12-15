import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TABLES, ROWS, RISKS, drop, tier, rtp, randomSeed } from './game.js';
import {
  createLantern, createPegs, createFigure, createBowl, createFrame, createSlotStrip, createSky,
  mats, getGlowTexture, PEG_R, LANTERN_R, LANTERN_SY, TIER_COLORS, fmtMult,
} from './models.js';
import { Sfx } from './audio.js';

// ================= Качество графики =================
// На телефонах — облегчённый режим. Принудительно: ?quality=low или ?quality=high
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); // iPadOS притворяется Mac
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const LOD = LOW ? 'low' : 'high';
const TS = Number(QS.get('ts')) || 1;            // отладка: ускорение времени
const FORCED_SEED = QS.get('seed');             // отладка: детерминированные запуски

// ================= Рендер и сцена =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12040a);
// отражения для золота: маленькая «комната» один раз запекается в карту окружения
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.8;
pmrem.dispose();

scene.add(new THREE.HemisphereLight(0xffe0c0, 0x3a0a10, 0.7));
const sun = new THREE.DirectionalLight(0xffe2b0, 1.5);
sun.position.set(4, 10, 12);
scene.add(sun);
const warm = new THREE.PointLight(0xff8a3a, 6, 12, 1.6); // тёплый свет от чаши сокровищ
scene.add(warm);

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 300);

const sky = createSky({ lod: LOD });
scene.add(sky);

// ================= Частицы =================
// Искры и золотые монетки — по одному InstancedMesh: одна отрисовка на систему.
function particleSystem(geo, mat, max) {
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) mesh.setColorAt(i, white);
  mesh.count = 0;
  scene.add(mesh);
  const list = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  return {
    burst(pos, { color = 0xffffff, count = 10, speed = 3, size = 1, life = 1, gravity = -6, up = 0.5 } = {}) {
      const c = new THREE.Color(color);
      for (let i = 0; i < count; i++) {
        if (list.length >= max) list.shift();
        const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5 + up, (Math.random() - 0.3) * 0.6).normalize().multiplyScalar(speed * (0.4 + Math.random()));
        list.push({ p: pos.clone(), v, life: life * (0.7 + Math.random() * 0.6), max: life, gravity, color: c, size: size * (0.6 + Math.random() * 0.8), spin: (Math.random() - 0.5) * 14, rot: Math.random() * 6 });
      }
    },
    update(dt) {
      let n = 0;
      for (const p of list) {
        p.life -= dt;
        if (p.life <= 0) continue;
        p.v.y += p.gravity * dt;
        p.v.multiplyScalar(1 - dt * 0.6);
        p.p.addScaledVector(p.v, dt);
        p.rot += p.spin * dt;
        const k = Math.min(1, (p.life / p.max) * 2);
        q.setFromEuler(e.set(p.rot, p.rot * 0.6, p.rot * 0.3));
        m4.compose(p.p, q, s.setScalar(p.size * k));
        mesh.setMatrixAt(n, m4);
        mesh.setColorAt(n, p.color);
        list[n++] = p;
      }
      list.length = n;
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
const sparks = particleSystem(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), LOW ? 300 : 700);
const coins = particleSystem(new THREE.CylinderGeometry(0.11, 0.11, 0.025, LOW ? 8 : 12), mats().gold, LOW ? 150 : 350);

// ================= Поле =================
const ROW_H = 0.9;                                   // расстояние между рядами (шаг по горизонтали = 1)
const CONTACT = LANTERN_R * LANTERN_SY + PEG_R * 0.9; // насколько ниже штырька центр фонарика в момент касания
// На телефоне фонарик дополнительно чуть крупнее и ближе к камере — пролетает перед штырьками.
const NARROW = () => window.innerWidth < 700;
const lanternScale = () => (NARROW() ? 1.25 : 1);
const lanternZ = () => (NARROW() ? 0.45 : 0.2);
const BOWL_Y = -1.6;
const pegRowStart = (r) => (r * (r + 5)) / 2;         // индекс первого штырька ряда r (в ряду r — r+3 штырька)
const MAX_PEGS = pegRowStart(Math.max(...ROWS));

const pegs = createPegs(MAX_PEGS, { lod: LOD });
scene.add(pegs);
const pegFlash = new Float32Array(MAX_PEGS);
const flashing = new Set();
const PEG_GOLD = new THREE.Color(0xffc14d), PEG_HOT = new THREE.Color(3.2, 2.4, 1.3), _pc = new THREE.Color();

const bowl = createBowl({ lod: LOD });
scene.add(bowl);
const decorToad = createFigure(5, { lod: LOD });
const decorCat = createFigure(4, { lod: LOD });
scene.add(decorToad, decorCat);

// вспышки ячеек — небольшой пул спрайтов со своими материалами (чтобы гасить по отдельности)
const slotGlows = Array.from({ length: 8 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  s.visible = false;
  scene.add(s);
  return { s, t: 1 };
});

const store = JSON.parse(localStorage.getItem('lantern3d.v1') || '{}');
store.balance ??= 1000;
store.bet ??= 1;
store.risk = RISKS[store.risk] ? store.risk : 'mid';
store.rows = ROWS.includes(store.rows) ? store.rows : 12;
const save = () => localStorage.setItem('lantern3d.v1', JSON.stringify(store));

let board = null; // текущая раскладка поля

function layout(rows) {
  const topPegY = (rows - 1) * ROW_H;
  const stripY = topPegY + 0.9;
  const figY = stripY + 0.42;
  const yTop = figY + 1.0;
  const yBottom = BOWL_Y - 0.8;
  return { rows, topPegY, stripY, figY, yTop, yBottom, half: (rows + 1) / 2 };
}

function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.isMesh && o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
  });
}

function buildBoard() {
  const rows = store.rows, risk = store.risk;
  const table = TABLES[risk][rows];
  const tiers = table.map(tier);
  if (board) {
    scene.remove(board.frame, board.strip, ...board.figures.map((f) => f.obj));
    disposeTree(board.frame);
    board.strip.geometry.dispose(); board.strip.material.map.dispose(); board.strip.material.dispose();
  }
  const L = layout(rows);
  // штырьки
  const m4 = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < rows; r++) {
    for (let j = 0; j < r + 3; j++) {
      m4.makeTranslation(j - (r + 2) / 2, r * ROW_H, 0);
      pegs.setMatrixAt(i, m4);
      pegs.setColorAt(i, PEG_GOLD);
      pegFlash[i] = 0;
      i++;
    }
  }
  pegs.count = i;
  pegs.instanceMatrix.needsUpdate = true;
  pegs.instanceColor.needsUpdate = true;
  pegs.computeBoundingSphere();
  flashing.clear();

  // полоса ячеек
  const strip = createSlotStrip(table, tiers, { lod: LOD });
  strip.position.set(0, L.stripY, 0.05);
  scene.add(strip);

  // фигурки над щедрыми ячейками
  const figures = [];
  tiers.forEach((t, k) => {
    if (t < 3) return;
    const obj = createFigure(t, { lod: LOD });
    const s = t === 3 ? 0.8 : t === 4 ? 0.72 : 0.85;
    obj.scale.setScalar(s);
    obj.position.set(k - rows / 2, L.figY, 0.1);
    obj.rotation.y = (k < rows / 2 ? 1 : -1) * 0.25;
    scene.add(obj);
    figures.push({ obj, k, baseY: L.figY, jump: 0, baseRot: obj.rotation.y, phase: Math.random() * 6 });
  });

  const frame = createFrame(rows + 1, L.yBottom, L.yTop, { lod: LOD });
  scene.add(frame);

  bowl.position.set(0, BOWL_Y - 0.55, 0.15);
  bowl.scale.setScalar(0.62);
  warm.position.set(0, BOWL_Y + 0.4, 1.2);
  const ds = 1.2 + rows * 0.08;
  const dx = L.half + 0.1 - ds * 0.45;
  decorToad.position.set(-dx, L.yBottom + 0.2, 0.3); decorToad.scale.setScalar(ds); decorToad.rotation.y = 0.35;
  decorCat.position.set(dx, L.yBottom + 0.2, 0.3); decorCat.scale.setScalar(ds); decorCat.rotation.y = -0.35;

  board = { ...L, risk, table, tiers, strip, figures, frame, topY: frame.userData.topY };
  fitCamera();
}

// ================= Камера =================
let camBase = { y: 0, d: 20 };
const ui = {
  top: document.getElementById('top'),
  panel: document.getElementById('panel'),
  history: document.getElementById('history'),
};
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (!board) return;
  const topPx = ui.top.offsetHeight + (w < 700 ? 30 : 4), botPx = ui.panel.offsetHeight + 4; // на телефоне под шапкой строка истории
  const avail = Math.max(0.3, (h - topPx - botPx) / h);
  const halfW = board.half + (camera.aspect < 1 ? 1.42 : 1.6); // на узком экране — впритык к колоннам
  const yMin = board.yBottom - 0.2, yMax = board.topY;
  const ch = yMax - yMin, cy = (yMax + yMin) / 2;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const d = Math.max(ch / (avail * 2 * tan), (2 * halfW) / (0.97 * camera.aspect * 2 * tan));
  const vh = 2 * d * tan;
  camBase = { y: cy - (vh * (botPx - topPx)) / (2 * h), d };
  camera.updateProjectionMatrix();
  // небо далеко позади: растягиваем, чтобы закрывало весь экран
  const skyZ = -34, vh2 = 2 * (d - skyZ) * tan;
  sky.userData.sky.position.set(0, camBase.y, skyZ);
  sky.userData.sky.scale.set(vh2 * camera.aspect * 1.15, vh2 * 1.15, 1);
  const moonR = Math.min(vh2 * camera.aspect, vh2) * 0.05;
  sky.userData.moon.scale.setScalar(moonR);
  sky.userData.moon.position.set(vh2 * camera.aspect * (camera.aspect > 1 ? 0.33 : 0.25), camBase.y + vh2 * 0.33, skyZ + 0.5);
}
window.addEventListener('resize', fitCamera);
let pointerX = 0;
window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pointerX = (e.clientX / window.innerWidth - 0.5) * 2; });

// ================= Звук и интерфейс =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];

function updateUI() {
  $('balance').textContent = fmt(store.balance);
  $('bet').textContent = fmt(store.bet);
  const busy = flights.length > 0;
  document.querySelectorAll('#risk button').forEach((b) => { b.classList.toggle('active', b.dataset.risk === store.risk); b.disabled = busy && b.dataset.risk !== store.risk; });
  document.querySelectorAll('#rows button').forEach((b) => { b.classList.toggle('active', Number(b.dataset.rows) === store.rows); b.disabled = busy && Number(b.dataset.rows) !== store.rows; });
  $('play').disabled = store.balance < store.bet - 1e-9 || flights.length >= MAX_FLIGHTS;
  $('reset').hidden = !(store.balance < BETS[0] && flights.length === 0);
  $('auto').classList.toggle('on', auto);
}

$('bet-minus').onclick = () => { const i = BETS.findIndex((b) => b >= store.bet - 1e-9); store.bet = BETS[Math.max(0, i - 1)]; sfx.click(); save(); updateUI(); };
$('bet-plus').onclick = () => { const i = BETS.findIndex((b) => b >= store.bet - 1e-9); store.bet = BETS[Math.min(BETS.length - 1, i + 1)]; sfx.click(); save(); updateUI(); };
document.querySelectorAll('#risk button').forEach((b) => (b.onclick = () => {
  if (flights.length || store.risk === b.dataset.risk) return;
  store.risk = b.dataset.risk; sfx.click(); save(); buildBoard(); updateUI();
}));
document.querySelectorAll('#rows button').forEach((b) => (b.onclick = () => {
  const n = Number(b.dataset.rows);
  if (flights.length || store.rows === n) return;
  store.rows = n; sfx.click(); save(); buildBoard(); updateUI();
}));
$('reset').onclick = () => { store.balance = 1000; save(); updateUI(); };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').textContent = sfx.muted ? '🔇' : '🔊';
$('rules').onclick = () => ($('rules-modal').hidden = false);
$('rules-close').onclick = () => ($('rules-modal').hidden = true);
$('rtp-list').innerHTML = '<table><tr><th>Риск</th>' + ROWS.map((r) => `<th>${r} рядов</th>`).join('') + '</tr>' +
  Object.entries(RISKS).map(([k, v]) => `<tr><td>${v.label}</td>` + ROWS.map((r) => `<td>RTP ${(rtp(k, r) * 100).toFixed(1)}%, до x${Math.max(...TABLES[k][r])}</td>`).join('') + '</tr>').join('') + '</table>';

let auto = false, autoTimer = 0;
$('auto').onclick = () => { auto = !auto; autoTimer = 0; sfx.click(); updateUI(); };
$('play').onclick = () => launch();
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) { e.preventDefault(); launch(); }
});

function addHistory(mult, t) {
  const el = document.createElement('div');
  el.className = 'chip';
  const [c1, c2] = TIER_COLORS[t];
  el.style.background = `linear-gradient(${c1}, ${c2})`;
  el.style.color = t === 5 || t === 2 ? '#3a1600' : '#fff';
  el.textContent = 'x' + fmtMult(mult);
  ui.history.prepend(el);
  while (ui.history.children.length > (window.innerWidth < 700 ? 6 : 10)) ui.history.lastChild.remove();
}

const _v = new THREE.Vector3();
function popup(pos, text, big, color) {
  _v.copy(pos).project(camera);
  const el = document.createElement('div');
  el.className = 'pop' + (big ? ' big' : '');
  el.style.left = ((_v.x + 1) / 2) * window.innerWidth + 'px';
  el.style.top = ((1 - _v.y) / 2) * window.innerHeight + 'px';
  if (color) el.style.color = color;
  el.textContent = text;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

let bigWinTimer = 0;
function showBigWin(mult, sum) {
  $('bigwin-mult').textContent = 'x' + fmtMult(mult);
  $('bigwin-sum').textContent = '+' + fmt(sum);
  $('bigwin').classList.add('show');
  bigWinTimer = 2.4;
}

// ================= Полёт фонарика =================
const MAX_FLIGHTS = 40;
const flights = [];
let launchCount = 0;
const HOP = 0.21;   // секунд на ряд
const RISE = 0.55;  // взлёт из чаши до первого штырька

function launch() {
  sfx.ensure();
  if (!board || store.balance < store.bet - 1e-9 || flights.length >= MAX_FLIGHTS) return false;
  const seed = FORCED_SEED != null ? (Number(FORCED_SEED) + launchCount) >>> 0 : randomSeed();
  launchCount++;
  const res = drop(store.risk, store.rows, seed);
  store.balance = Math.round((store.balance - store.bet) * 100) / 100;
  save();

  // опорные точки: касание под каждым штырьком пути, затем ячейка
  const pts = [{ x: (Math.random() - 0.5) * 0.3, y: BOWL_Y + 0.2 }];
  let k = 0;
  const hits = [];
  for (let r = 0; r < res.rows; r++) {
    pts.push({ x: k - r / 2 + (Math.random() - 0.5) * 0.08, y: r * ROW_H - CONTACT });
    hits.push(pegRowStart(r) + k + 1);
    k += res.path[r];
  }
  pts.push({ x: res.slot - res.rows / 2, y: board.stripY - 0.05 });

  const obj = createLantern({ lod: LOD });
  obj.position.set(pts[0].x, pts[0].y, lanternZ());
  obj.scale.setScalar(0.01);
  scene.add(obj);
  flights.push({ res, bet: store.bet, obj, pts, hits, t: 0, seg: 0, absorb: -1, spin: (Math.random() - 0.5) * 2 });
  sfx.launch();
  sparks.burst(new THREE.Vector3(0, BOWL_Y + 0.1, 0.4), { color: 0xffc14d, count: 8, speed: 2.5, size: 1, life: 0.6, gravity: -3, up: 1 });
  updateUI();
  return true;
}

function segDur(i) { return i === 0 ? RISE : HOP; }

function updateFlights(dt, time) {
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i];
    const { obj, pts } = f;
    if (f.absorb >= 0) {
      // фонарик входит в ячейку и растворяется в её сиянии
      f.absorb += dt / 0.3;
      obj.position.y += dt * 0.8;
      obj.scale.setScalar(Math.max(0.001, 1 - f.absorb) * lanternScale());
      if (f.absorb >= 1) { scene.remove(obj); flights.splice(i, 1); updateUI(); }
      continue;
    }
    f.t += dt;
    while (f.seg < pts.length - 1 && f.t >= segDur(f.seg)) {
      f.t -= segDur(f.seg);
      f.seg++;
      if (f.seg - 1 < f.hits.length) hitPeg(f, f.seg - 1);
    }
    if (f.seg >= pts.length - 1) { arrive(f); continue; }
    const a = pts[f.seg], b = pts[f.seg + 1];
    const u = Math.min(1, f.t / segDur(f.seg));
    let x, y;
    if (f.seg === 0) {
      // плавный взлёт из чаши
      const e = u * u * (3 - 2 * u);
      x = a.x + (b.x - a.x) * e;
      y = a.y + (b.y - a.y) * e;
      obj.scale.setScalar(Math.min(1, 0.2 + u * 1.6) * lanternScale());
    } else {
      // отскок от штырька: сначала вбок, потом вверх (как будто фонарик всплывает)
      x = a.x + (b.x - a.x) * (1 - (1 - u) ** 4); // быстрее уходит вбок — крупный фонарик не задевает штырёк
      y = a.y + (b.y - a.y) * u * u - 0.07 * Math.sin(Math.PI * Math.min(1, u * 2)) * (1 - u);
    }
    const vx = (x - obj.position.x) / Math.max(dt, 1e-3);
    obj.position.set(x, y, lanternZ());
    obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, THREE.MathUtils.clamp(-vx * 0.06, -0.35, 0.35), Math.min(1, dt * 10));
    obj.rotation.y += dt * f.spin;
    const g = obj.userData.glow;
    g.scale.setScalar(LANTERN_R * (5 + Math.sin(time * 9 + i) * 0.35));
  }
}

function hitPeg(f, r) {
  const idx = f.hits[r];
  pegFlash[idx] = 1;
  flashing.add(idx);
  const p = f.pts[r + 1];
  sparks.burst(_v.set(Math.round(p.x * 2) / 2, p.y + CONTACT - PEG_R, 0.25), { color: 0xffb040, count: LOW ? 3 : 5, speed: 1.8, size: 0.9, life: 0.35, gravity: -2, up: -0.4 });
  sfx.peg(r);
}

function arrive(f) {
  const { res, bet, obj } = f;
  f.absorb = 0;
  const t = tier(res.mult);
  const win = Math.round(bet * res.mult * 100) / 100;
  store.balance = Math.round((store.balance + win) * 100) / 100;
  save();
  const x = res.slot - res.rows / 2;
  const pos = new THREE.Vector3(x, board.stripY, 0.3);
  // сияние ячейки
  const sg = slotGlows.find((q) => q.t >= 1) || slotGlows[0];
  sg.t = 0; sg.s.visible = true; sg.s.position.copy(pos);
  sg.s.material.color.set(TIER_COLORS[t][0]);
  sg.big = 1.2 + t * 0.35;
  // фигурка радуется
  const fig = board.figures.find((q) => q.k === res.slot);
  if (fig) fig.jump = 1;
  // монеты и искры по уровню
  const nCoins = [0, 4, 8, 14, 24, 40][t];
  if (nCoins) coins.burst(pos, { count: LOW ? Math.ceil(nCoins * 0.6) : nCoins, speed: 3 + t * 0.6, size: 1, life: 1.2, gravity: -7, up: 1.2 });
  sparks.burst(pos, { color: TIER_COLORS[t][0], count: 8 + t * 6, speed: 2.5 + t * 0.5, size: 1.2, life: 0.7, gravity: -2, up: 0.6 });
  if (t >= 4) {
    shake = Math.max(shake, t === 5 ? 0.5 : 0.25);
    fireworks += t === 5 ? 7 : 3;
  }
  sfx.land(t);
  popup(new THREE.Vector3(x, board.stripY + 0.6, 0.3), (t >= 1 ? '+' : '') + fmt(win), t >= 4, t === 0 ? '#e8ddd0' : TIER_COLORS[t][0]);
  addHistory(res.mult, t);
  if (res.mult >= 20) showBigWin(res.mult, win);
  updateUI();
}

// ================= Главный цикл =================
let shake = 0, fireworks = 0, fwTimer = 0;
const clock = new THREE.Clock();
let time = 0;
const debug = { cam: null };

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05) * TS;
  time += dt;

  // автозапуск
  if (auto) {
    autoTimer -= dt;
    if (autoTimer <= 0) {
      autoTimer = 0.5;
      if (!launch() && store.balance < store.bet - 1e-9) { auto = false; updateUI(); }
    }
  }

  updateFlights(dt, time);

  // вспышки штырьков гаснут
  if (flashing.size) {
    for (const idx of flashing) {
      pegFlash[idx] = Math.max(0, pegFlash[idx] - dt * 3.5);
      pegs.setColorAt(idx, _pc.copy(PEG_GOLD).lerp(PEG_HOT, pegFlash[idx]));
      if (pegFlash[idx] <= 0) flashing.delete(idx);
    }
    pegs.instanceColor.needsUpdate = true;
  }

  // сияние ячеек
  for (const g of slotGlows) {
    if (g.t >= 1) { g.s.visible = false; continue; }
    g.t = Math.min(1, g.t + dt * 1.4);
    g.s.scale.setScalar(g.big * (0.8 + g.t * 1.4));
    g.s.material.opacity = (1 - g.t) * 0.95;
  }

  // фигурки: покачиваются, кошки машут лапкой, при выигрыше подпрыгивают и крутятся
  if (board) for (const f of board.figures) {
    const o = f.obj;
    let y = f.baseY + Math.sin(time * 2 + f.phase) * 0.03;
    if (f.jump > 0) {
      f.jump = Math.max(0, f.jump - dt * 1.2);
      const j = 1 - f.jump;
      y += Math.sin(Math.PI * Math.min(1, j * 1.6)) * 0.6;
      o.rotation.y = f.baseRot + Math.PI * 2 * Math.min(1, j * 1.3) ** 0.7;
    } else o.rotation.y = f.baseRot;
    o.position.y = y;
    if (o.userData.paw) o.userData.paw.rotation.z = 0.25 + Math.sin(time * (f.jump > 0 ? 14 : 5) + f.phase) * 0.35;
  }
  if (decorCat.userData.paw) decorCat.userData.paw.rotation.z = 0.25 + Math.sin(time * 4) * 0.35;
  decorToad.position.y = (board ? board.yBottom + 0.2 : 0) + Math.abs(Math.sin(time * 1.3)) * 0.04;

  // далёкие небесные фонарики медленно поднимаются
  const pts = sky.userData.pts, pa = pts.geometry.attributes.position, spd = pts.userData.speed;
  for (let i = 0; i < spd.length; i++) {
    let y = pa.getY(i) + spd[i] * dt;
    if (y > camBase.y + 40) { y = camBase.y - 25; pa.setX(i, (Math.random() - 0.5) * 70); }
    pa.setY(i, y);
    pa.setX(i, pa.getX(i) + Math.sin(time * 0.5 + i) * dt * 0.08);
  }
  pa.needsUpdate = true;

  // салют для крупных выигрышей
  if (fireworks > 0) {
    fwTimer -= dt;
    if (fwTimer <= 0) {
      fwTimer = 0.22;
      fireworks--;
      const c = [0xffd56b, 0xff4a3a, 0xffffff, 0xff9a3a][Math.floor(Math.random() * 4)];
      sparks.burst(new THREE.Vector3((Math.random() - 0.5) * (board.half * 2), board.stripY - 1 - Math.random() * board.rows * 0.4, 1), { color: c, count: LOW ? 20 : 36, speed: 4.5, size: 1.4, life: 1.1, gravity: -2.5, up: 0 });
      sfx.noise(0.25, 0.2, 2500, 0.7, 0, 'highpass');
    }
  }

  sparks.update(dt);
  coins.update(dt);

  if (bigWinTimer > 0) { bigWinTimer -= dt / TS; if (bigWinTimer <= 0) $('bigwin').classList.remove('show'); }

  // камера: лёгкое покачивание и параллакс от мыши — видно, что сцена объёмная
  shake = Math.max(0, shake - dt * 1.5);
  const sx = Math.sin(time * 0.23) * 0.9 + pointerX * 1.2;
  const sy = Math.sin(time * 0.31) * 0.25;
  if (debug.cam) {
    camera.position.set(...debug.cam.pos);
    camera.lookAt(...debug.cam.look);
  } else {
    // камера чуть ниже центра и смотрит немного вверх — как будто стоишь и провожаешь фонарики взглядом
    camera.position.set(sx + (Math.random() - 0.5) * shake * 0.3, camBase.y - camBase.d * 0.12 + sy + (Math.random() - 0.5) * shake * 0.3, camBase.d);
    camera.lookAt(sx * 0.15, camBase.y, 0);
  }

  renderer.render(scene, camera);
}

buildBoard();
updateUI();
requestAnimationFrame(tick);
// панель может изменить высоту после загрузки шрифтов
setTimeout(fitCamera, 300);

// для отладки и проверок
window.__lantern = {
  launch,
  get flights() { return flights.length; },
  get balance() { return store.balance; },
  get drawCalls() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  get quality() { return LOD; },
  set debugCam(v) { debug.cam = v; },
};
