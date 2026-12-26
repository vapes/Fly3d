import * as THREE from 'three';
import { BETS, TRICKS, makeWave, payoutCents, randomSeed } from './game.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SUN, loadSky, buildSky, buildIslands } from './sky.js';
import { Wave, TIP } from './wave.js';
import { Surfer } from './surfer.js';
import { Spray, Trail } from './fx.js';
import * as audio from './audio.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const TS = Number(q.get('ts')) || 1;
const low = q.get('quality') ? q.get('quality') === 'low' : /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const damp = (a, b, r, dt) => mix(a, b, 1 - Math.exp(-r * dt));

// ---------- сцена ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: low, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
let ratio = Math.min(devicePixelRatio || 1, low ? 1.5 : 2);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.15, 1200);
const surfer = new Surfer();
try { await Promise.all([loadSky(), surfer.load()]); } catch (e) { $('load').textContent = 'Не удалось загрузить игру. Обновите страницу.'; throw e; }
{
  const s = new THREE.Scene(); s.add(buildSky());
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, 0.02, 0.1, 1000).texture; scene.environmentIntensity = 0.95; pm.dispose();
}
scene.add(buildSky(), buildIslands());
const sun = new THREE.DirectionalLight(0xfff0dc, 3.6);
sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 512 : 1024); sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 20 });
// свет, отражённый от воды снизу
scene.add(sun, sun.target, new THREE.HemisphereLight(0x8fa9bd, 0x3c8288, 1.5));
const wave = new Wave(low, renderer), spray = new Spray(low ? 1600 : 5200, wave.uniforms.uTex.value), trail = new Trail();
trail.mesh.material.uniforms.uTex = wave.uniforms.uTex;
scene.add(wave.mesh, trail.mesh, surfer.group, spray.points);
let composer = null;
if (!low) {
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.6, 1.6)); composer.addPass(new OutputPass());
}
const draw = () => (composer ? composer.render() : renderer.render(scene, camera));

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(ratio); composer.setSize(w, h); }
  camera.aspect = w / h; camera.fov = clamp(37 + (1.2 - w / h) * 24, 33, 56);
  camera.setViewOffset(w, h, 0, h * (w < h ? 0.13 : 0.11), w, h);   // приподнимаем картинку над панелью
  spray.uniforms.uScale.value = h * ratio / (2 * Math.tan(camera.fov * Math.PI / 360));
}
addEventListener('resize', resize); resize();

// ---------- деньги (в центах) ----------
const START = 100000;
const load = (k, d) => { try { const v = localStorage.getItem(k); return v === null || !Number.isFinite(+v) ? d : +v; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* хранилище недоступно */ } };
let balance = Math.max(0, Math.round(load('surf.balance', START))), betI = clamp(Math.round(load('surf.bet', 3)), 0, BETS.length - 1);
const cents = (i) => Math.round(BETS[i] * 100);
const money = (c) => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- интерфейс ----------
const picks = [...document.querySelectorAll('.pick')];
const ICON = {
  stand: '<svg viewBox="0 0 24 24"><path d="M5 13l5 5 9-11"/></svg>',
  trick: '<svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-3-5.7M17 2v5h-5"/></svg>',
  fall: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
let state = 'offer', cur, bet = null, callT = 0;
const ui = () => {
  while (betI > 0 && cents(betI) > balance && state === 'offer') betI--;
  const c = bet ? bet.cents : cents(betI), open = state === 'offer', can = open && balance >= c;
  $('balance').textContent = money(balance); $('bet').textContent = money(c);
  $('bet-minus').disabled = !open || betI === 0; $('bet-plus').disabled = !open || betI === BETS.length - 1 || cents(betI + 1) > balance;
  $('skip').disabled = !open; $('reset').hidden = !(open && balance < cents(0));
  picks.forEach((b) => {
    const k = b.dataset.pick;
    b.disabled = !can; b.classList.toggle('mine', bet?.pick === k);
    b.querySelector('b').textContent = 'x' + cur.odds[k].toFixed(2);
    b.querySelector('small').textContent = 'выплата ' + money(Math.round(c * cur.odds[k]));
  });
  $('wave-h').textContent = `Волна ${cur.height.toFixed(1).replace('.', ',')} м`;
  $('wave-trick').textContent = `Финт: ${TRICKS[cur.trick].name}`;
};
const call = (s, t = 1.2) => { $('call').textContent = s; $('call').classList.add('show'); callT = t; };
const soundIcon = () => { $('sound').innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/>${audio.isOn() ? '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`; };

// ---------- раунд ----------
const T1 = 1.3, T2 = 2.5, AIR = 1.25;
let v = 0.5, pv = 0.5, phase = 0, rt = 0, st = 0, slow = 1, H = 3, bxT = 0, head = 0, turn = 0, shake = 0, vFrom = 0.5;
let air = null, kind = '', fired = {}, tubeCam = 0, first = Number(q.get('seed'));
const once = (k, f) => { if (!fired[k]) { fired[k] = 1; f(); } };

function offer() {
  cur = makeWave(q.has('seed') && first >= 0 ? first : randomSeed()); first = -1;
  bet = null; state = 'offer'; st = 0; H = cur.height; bxT = 0; surfer.target = 'cruise'; ui();
}
function place(pick) {
  const c = cents(betI);
  if (state !== 'offer' || c > balance) return;
  audio.unlock(); audio.sfx.bet();
  const win = payoutCents(cur, pick, c);
  bet = { pick, cents: c, win }; balance -= c;
  save('surf.balance', balance + win);                  // если закрыть вкладку посреди волны, итог не потеряется
  $('banner').classList.remove('show');
  state = 'ride'; rt = 0; fired = {}; air = null; vFrom = v;
  kind = !cur.attempt ? 'snap' : cur.trick === 'tube' ? 'tube' : 'air';
  ui();
}
function skip() {
  if (state !== 'offer') return;
  audio.unlock(); audio.sfx.skip(); $('banner').classList.remove('show');
  state = 'skip'; st = 0; H = 1; bxT = -14; ui();
}
function result() {
  state = 'result'; st = 0; callT = 0; $('call').classList.remove('show');
  const won = bet.win > 0, o = cur.outcome;
  balance += bet.win; ui();
  const did = { stand: 'Устоял', trick: `${TRICKS[cur.trick].name}!`, fall: 'Упал' }[o];
  $('banner').className = 'show' + (won ? ' win' : '');
  $('banner-title').textContent = won ? '+' + money(bet.win) : did;
  $('banner-sub').textContent = won ? `${did} x${cur.odds[bet.pick].toFixed(2)}` : `Ставка ${money(bet.cents)} не сыграла`;
  won ? audio.sfx.win(cur.odds[bet.pick] >= 3) : audio.sfx.lose();
  const i = document.createElement('i'); i.className = won ? 'won' : ''; i.innerHTML = ICON[o]; i.title = did;
  $('history').prepend(i); while ($('history').children.length > 9) $('history').lastChild.remove();
}
function wipeout(vel, spin) {
  surfer.fall(vel, spin, (x, z) => wave.heightAt(x, z));
  call('Вайпаут!', 1.5);
}

// ---------- кадр ----------
const P = V3(), S = V3(), N = V3(), Q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), UP = V3(0, 1, 0), tmp = V3();
function board(dt) {                                       // положение доски на стенке при текущем v
  wave.frame(0, v, P, S, N);
  const vel = dt > 0 ? (v - pv) / dt * wave.H * 1.5 : 0; pv = v;
  const h = clamp(Math.atan2(vel * 1.5, 9), -0.9, 0.95), ph = head;
  head = damp(head, h, 9, dt); turn = damp(turn, dt > 0 ? (head - ph) / dt : 0, 8, dt);
  const f = V3(Math.cos(head), 0, 0).addScaledVector(S, Math.sin(head)).normalize();
  const n = N.clone().addScaledVector(S, clamp(turn * 0.16, -0.5, 0.5)); n.addScaledVector(f, -n.dot(f)).normalize();
  Q.setFromRotationMatrix(m4.makeBasis(f, n, tmp.crossVectors(f, n).clone()));
}
function setBody(k, dt) {
  // тело стоит между нормалью к воде и вертикалью и заваливается внутрь виража
  const want = N.clone().multiplyScalar(0.4).addScaledVector(UP, 0.6).addScaledVector(S, clamp(turn * 0.28, -0.55, 0.55)).normalize();
  const b = new THREE.Quaternion().setFromUnitVectors(UP, want.applyQuaternion(surfer.quat.clone().invert()));
  surfer.body.slerp(new THREE.Quaternion().slerp(b, k), 1 - Math.exp(-dt * 10));
}

function ride(dt) {
  rt += dt;
  const fall = cur.outcome === 'fall';
  if (rt < T1) { v = mix(vFrom, 0.13, ease(rt / T1)); surfer.target = 'low'; if (rt > 0.8) surfer.target = 'coil'; slow = 1; }
  else if (kind === 'tube') {
    once('go', () => call('Идёт в трубу!'));
    v = mix(0.13, 0.3, ease((rt - T1) / 1)) + Math.sin(rt * 3) * 0.015; surfer.target = 'tube';
    bxT = rt < 4.8 ? 6.5 : 0; slow = rt > 2.4 && rt < 4.6 ? 0.7 : 1;
    surfer.wobble = rt > 3.2 ? 0.45 * ease((rt - 3.2) / 0.5) * (1 - ease((rt - 4.9) / 0.6)) : 0;
    if (fall && rt > 4.1) once('fall', () => { wipeout(V3(-3, 1.5, 1), V3(2, 1, 5)); bxT = 11; shake = 0.6; audio.sfx.crash(); for (let i = 0; i < 6; i++) spray.burst(V3(i * 1.6 - 2, 1, wave.H * 1.1), 18, 4.5, 0.9, -4); });
    if (!fall && rt > 5.2) once('spit', () => { audio.sfx.land(); for (let i = 0; i < 50; i++) spray.add(-3 - Math.random() * 3, 0.4 + Math.random() * wave.H * 0.6, wave.H * (0.4 + Math.random() * 0.7), 9 + Math.random() * 5, Math.random() * 1.5, Math.random(), 0.7, 0.9, 0.4, 0, 2); surfer.target = 'joy'; });
    if (!fall && rt > 5.3) surfer.target = 'joy';
    if (rt > (fall ? 5.4 : 6)) return result();
  } else if (rt < T2) { v = mix(0.13, kind === 'air' ? 0.98 : 0.84, ease((rt - T1) / (T2 - T1)) ** 1.15); surfer.target = 'coil'; }
  else if (kind === 'snap') {
    once('snap', () => { audio.sfx.snap(); spray.burst(P.clone().add(V3(-0.6, 0.2, 0)), 90, 4.2, 0.45, -4); shake = 0.12; });
    v = mix(0.84, 0.42, ease((rt - T2) / 1.1)) + Math.sin(rt * 2) * 0.02; surfer.target = rt < T2 + 0.55 ? 'snap' : 'low';
    const w = ease((rt - T2 - 0.5) / 0.7);
    surfer.wobble = w * (fall ? 1.15 : 1 - ease((rt - T2 - 1.9) / 0.5));
    if (rt > T2 + 0.9) once('wob', () => call('Шатается…'));
    if (fall && rt > T2 + 2) once('fall', () => wipeout(V3(1.5, 2.6, 2.6), V3(5, 1, -3)));
    if (!fall && rt > T2 + 2.4) surfer.target = 'joy';
    if (rt > T2 + (fall ? 3.6 : 2.8)) return result();
  } else {                                                  // вылет
    once('jump', () => {
      call(`${TRICKS[cur.trick].name}…`); audio.sfx.air(); spray.burst(P.clone(), 60, 3.4, 0.35, -4);
      const a = surfer.pos.clone(), qa = surfer.quat.clone(); v = 0.5; pv = v; head = -0.3; turn = 0; board(0);
      air = { a, b: P.clone().addScaledVector(N, 0.03), qa, qb: Q.clone(), h: 2.1 + wave.H * 0.24 };
    });
    const k = (rt - T2) / AIR;
    if (k < 1) {
      slow = k > 0.06 && k < 0.9 ? 0.5 : 0.8;
      const a = clamp((k - 0.06) / 0.84, 0, 1), r = a * a * (3 - 2 * a) * (fall ? 0.66 : 1) * Math.PI * 2;
      surfer.pos.lerpVectors(air.a, air.b, k); surfer.pos.y += 4 * air.h * k * (1 - k); surfer.pos.z += (0.8 + wave.H * 0.22) * Math.sin(k * Math.PI);
      surfer.quat.slerpQuaternions(air.qa, air.qb, ease(k));
      if (cur.trick === 'spin') surfer.quat.multiply(new THREE.Quaternion().setFromAxisAngle(UP, r));
      if (cur.trick === 'flip') {                             // вращение вокруг центра тела, а не доски
        const c = V3(0, 0.65, 0).applyQuaternion(surfer.quat).add(surfer.pos);
        surfer.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(V3(0.1, 0, 1).normalize(), r));
        surfer.pos.copy(V3(0, -0.65, 0).applyQuaternion(surfer.quat)).add(c);
      }
      if (cur.trick === 'shove') { surfer.boardSpin.setFromAxisAngle(V3(1, 0, 0), r); surfer.boardLift = -0.34 * Math.sin(Math.min(1, a * 1.02) * Math.PI); }
      surfer.target = cur.trick === 'shove' ? 'float' : a > 0.12 && a < 0.82 ? 'grab' : 'float';
      surfer.wobble = 0;
      setBody(cur.trick === 'flip' ? 0.1 : 0.5, dt);
      if (fall && k > 0.9) once('fall', () => wipeout(V3(1, -4.5, 1.5), cur.trick === 'spin' ? V3(1, 6, 2) : V3(3, 1, 6)));
      return;
    }
    once('land', () => {
      surfer.boardSpin.identity(); surfer.boardLift = 0; audio.sfx.land();
      spray.burst(P.clone(), 80, 3.2, 0.45, -4); shake = 0.15; v = pv = 0.5; head = -0.3; turn = 0;
      if (!fall) call('Приземлился…');
    });
    slow = 1; const t = rt - T2 - AIR;
    v = 0.5 - 0.22 * Math.sin(Math.min(1, t / 1.6) * Math.PI) * 0.8;
    surfer.target = t < 0.7 ? 'land' : 'joy'; surfer.wobble = t < 1.1 ? 0.8 * (1 - ease(t / 1.1)) : 0;
    if (t > (fall ? 1.5 : 1.3)) return result();
  }
}

const cam = V3(7, 2, 9), look = V3(0, 2, 2), seen = V3(0, 2, 3);
let time = 0, frames = 0, acc = 0, wet = false;
function step(real) {
  const dtS = real * TS;
  slowNow = damp(slowNow, state === 'ride' ? slow : 1, 9, dtS);
  const dt = dtS * slowNow;
  time += dt; st += dtS;
  if (callT > 0 && (callT -= dtS) <= 0) $('call').classList.remove('show');

  wave.H = damp(wave.H, H, state === 'skip' ? 4 : 1.7, dt); wave.bx = damp(wave.bx, bxT, state === 'skip' ? 2.4 : 1.9, dt);
  wave.update(dt, 9);

  if (state === 'ride') ride(dt);
  else {
    slow = 1; surfer.boardLift = 0; surfer.boardSpin.identity();
    if (state === 'offer' || state === 'skip') { phase += dt; const c = 0.47 + 0.25 * Math.sin(phase * 1.05); v = damp(v, c, 2.2, dt); surfer.target = Math.cos(phase * 1.05) > 0.2 || v < 0.3 ? 'low' : 'cruise'; surfer.wobble = damp(surfer.wobble, 0, 4, dt); }
    else { surfer.wobble = damp(surfer.wobble, 0, 4, dt); v = damp(v, 0.45, 1.2, dt); bxT = surfer.doll ? bxT : 0; phase = 0; }
    if (state === 'skip' && st > 1.1) offer();
    if (state === 'result') {
      if (surfer.doll && st > 1.7) $('fade').classList.add('on');
      if (st > (surfer.doll ? 2.1 : 2.2)) {
        if (surfer.doll) { surfer.reset(); trail.clear(); wave.bx = 0; wave.H = 2; v = pv = 0.45; cam.set(12, 3, 12); seen.set(0, 1.6, 3); }
        $('fade').classList.remove('on'); $('banner').classList.remove('show'); offer();
      }
    }
  }
  const flying = air && state === 'ride' && rt >= T2 && rt < T2 + AIR && !surfer.doll;
  if (!surfer.doll && !flying) {
    board(dt);
    surfer.pos.copy(P).addScaledVector(N, 0.03); surfer.quat.slerp(Q, 1 - Math.exp(-dt * 16)); setBody(1, dt);
    // веер из-под канта
    const load2 = Math.min(1, Math.abs(turn) / 1.6), n = (0.4 + load2 * 5) * dt * 60;
    for (let i = Math.floor(n + Math.random()); i > 0; i--) {
      const c = V3(-0.8 + Math.random() * 0.8, 0.02, 0.1).applyQuaternion(surfer.quat).add(surfer.pos), d = -Math.sign(turn) * (1 + load2 * 3.4) * Math.random();
      const drop = Math.random() < 0.5;
      spray.add(c.x, c.y, c.z, -3 - Math.random() * 4, S.y * d + 0.8 + Math.random() * (0.6 + load2 * 2), S.z * d + 0.4 + Math.random(), drop ? 0.02 + Math.random() * 0.02 : 0.3 + load2 * 0.35, 0.4 + Math.random() * 0.5, drop ? 0.8 : 0.28, drop ? 1 : 0);
    }
    trail.update(dt, wave, v, 9, true);
  } else trail.update(dt, wave, Math.min(v, 1), 9, false);
  surfer.update(dt, 7);
  if (surfer.doll?.wet && !wet) { audio.sfx.crash(); shake = 0.5; spray.burst(surfer.p.pelvis.clone(), 160, 4.6, 0.6, -3); }
  wet = !!surfer.doll?.wet;
  if (wet && surfer.doll.t < 2.4 && Math.random() < dt * 30) spray.burst(surfer.p.pelvis.clone(), 2, 1.6, 0.4, -4);

  // спрей с козырька и взрыв белой воды там, где он падает
  const emit = (rate, f) => { for (let i = Math.floor(rate * dt + Math.random()); i > 0; i--) f(); };
  const sc = low ? 0.35 : 1, hk = wave.H / 4;
  emit(620 * sc, () => { const x = wave.bx + 3 - Math.random() * 15; wave.at(x, TIP + 0.3 + Math.random(), tmp); spray.add(tmp.x, tmp.y, tmp.z, -4 * Math.random(), 0.6 + Math.random() * 1.6, -1.5 - Math.random() * 2.5, 0.016 + Math.random() * 0.03, 0.5 + Math.random() * 0.8, 0.8, 1, 5); if (Math.random() < 0.3) spray.add(tmp.x, tmp.y, tmp.z, -4 * Math.random(), 0.5 + Math.random(), -1.5 - Math.random() * 2, (0.25 + Math.random() * 0.5) * hk, 0.5 + Math.random() * 0.6, 0.3, 0, 3); });
  emit(520 * sc, () => { const x = wave.bx - 8 - Math.random() * 24; tmp.set(x, 0.2 + Math.random() * wave.H * 0.35, wave.H * (1.5 + Math.random() * 1.5)); const d = Math.random() < 0.35; spray.add(tmp.x, tmp.y, tmp.z, -4 - Math.random() * 3, (1.5 + Math.random() * 4.5) * hk ** 0.5, Math.random() * 3 - 0.5, d ? 0.07 : (0.5 + Math.random() * 1.1) * hk, 0.6 + Math.random() * 0.8, d ? 0.9 : 0.4, d ? 1 : 0, 8); });
  // там, куда бьёт козырёк
  emit(620 * sc, () => { const x = wave.bx - 5.5 - Math.random() * 10; tmp.set(x, Math.random() * 0.6, wave.H * (1.6 + Math.random() * 0.8)); spray.add(tmp.x, tmp.y, tmp.z, -2 - Math.random() * 4, (1.5 + Math.random() * 4.5) * hk ** 0.5, Math.random() * 2.5, (0.5 + Math.random()) * hk, 0.7 + Math.random() * 0.7, 1, 0, 7); });
  spray.update(dt);
  const c0 = surfer.p.pelvis; wave.uniforms.uRider.value.set(c0.x, c0.y, c0.z, 1);
  sun.target.position.copy(c0); sun.position.copy(SUN).multiplyScalar(9).add(c0);

  // камера
  const tall = innerWidth < innerHeight, inTube = state === 'ride' && kind === 'tube' && rt > 1.9 && rt < 4.9 && !surfer.doll;
  tubeCam = damp(tubeCam, inTube ? 1 : 0, 2, dtS);
  const foc = surfer.doll ? tmp.copy(surfer.p.pelvis).setY(Math.max(surfer.p.pelvis.y, 0.6)) : tmp.copy(surfer.pos).add(V3(0, 0.75, 0));
  foc.x = clamp(foc.x, -2.5, 2); seen.lerp(foc, 1 - Math.exp(-dtS * 5));
  const off = tall ? 1.18 : 1;
  const want = V3((8.2 + Math.sin(time * 0.21) * 1.0) * off, 1.0 + wave.H * 0.24 + Math.sin(time * 0.33) * 0.25, wave.H * 0.85 + 7.2 * off);
  if (flying) want.add(V3(-1.4, 0.5, -0.4));
  want.lerp(V3(11, wave.H * 0.36, wave.H * 0.82), tubeCam);
  cam.lerp(want, 1 - Math.exp(-dtS * 2.4));
  camera.position.copy(cam); look.copy(seen); look.x -= 0.9; look.y += 0.1;
  if (shake > 0.005 && !calm) { camera.position.x += (Math.random() - 0.5) * shake * 0.5; camera.position.y += (Math.random() - 0.5) * shake * 0.5; }
  shake = damp(shake, 0, 4, dtS);
  camera.lookAt(look);
  audio.ambience(clamp(1 + wave.bx / 7, 0, 1) * 0.6 + tubeCam * 0.4, Math.min(1, Math.abs(turn) / 2), tubeCam > 0.5);
}
let slowNow = 1, last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const ms = Math.min(200, now - last); last = now;
  step(Math.min(0.05, ms / 1000)); draw();
  // не тянет — снижаем разрешение
  if (!document.hidden) { acc += ms; if (++frames === 90) { if (acc / 90 > 26 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.8); resize(); } frames = 0; acc = 0; } }
}

// ---------- управление ----------
picks.forEach((b) => b.addEventListener('click', () => place(b.dataset.pick)));
$('skip').addEventListener('click', skip);
const chg = (d) => { if (state !== 'offer') return; const i = clamp(betI + d, 0, BETS.length - 1); if (d > 0 && cents(i) > balance) return; betI = i; save('surf.bet', betI); audio.unlock(); audio.sfx.click(); ui(); };
$('bet-minus').addEventListener('click', () => chg(-1)); $('bet-plus').addEventListener('click', () => chg(1));
$('reset').addEventListener('click', () => { balance = START; betI = 3; save('surf.balance', balance); save('surf.bet', betI); ui(); });
$('sound').addEventListener('click', () => { audio.setOn(!audio.isOn()); audio.unlock(); soundIcon(); });
const modal = (on) => { $('rules-modal').hidden = !on; (on ? $('rules-close') : $('rules')).focus(); };
$('rules').addEventListener('click', () => modal(true)); $('rules-close').addEventListener('click', () => modal(false));
$('rules-modal').addEventListener('click', (e) => { if (e.target === $('rules-modal')) modal(false); });
addEventListener('keydown', (e) => {
  if (!$('rules-modal').hidden) { if (e.key === 'Escape') modal(false); return; }
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const p = { 1: 'stand', 2: 'trick', 3: 'fall' }[e.key];
  if (p) place(p); else if (e.key === 'ArrowLeft') chg(-1); else if (e.key === 'ArrowRight') chg(1);
  else if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); skip(); }
});
document.addEventListener('visibilitychange', () => { audio.pause(document.hidden); last = performance.now(); });

$('load').remove();
soundIcon(); offer(); wave.H = H; board(0); surfer.pos.copy(P); surfer.quat.copy(Q);
window.__surf = { step: (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); draw(); }, wave, surfer, camera, get state() { return { state, rt, kind, balance, cur, bet }; } };
if (!q.has('manual')) requestAnimationFrame(loop);
