// Серфер: суставы — точки, части тела натянуты между ними. Колени и локти считает двухзвенная IK,
// позы — наборы целей, между которыми тело плавно перетекает. При падении точки становятся верле-куклой.
// Локальные оси доски: x — к носу, y — вверх, z — вправо (к камере).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const LEG = [0.44, 0.44], ARM = [0.29, 0.27];

// pelvis, chest — точки; yaw — поворот плеч; hf/hb — кисти передней и задней руки; look — куда голова
const POSES = {
  cruise: { pelvis: [-0.06, 0.74, -0.06], chest: [0.05, 1.2, 0.08], yaw: 0.35, hf: [0.62, 1.12, 0.36], hb: [-0.6, 1.2, 0.18], look: 0.9 },
  low: { pelvis: [-0.08, 0.5, -0.16], chest: [0.12, 0.88, 0.14], yaw: 0.5, hf: [0.72, 0.85, 0.36], hb: [-0.52, 0.62, 0.42], look: 0.9 },
  coil: { pelvis: [-0.1, 0.42, -0.2], chest: [0.14, 0.78, 0.12], yaw: 0.8, hf: [0.6, 0.98, 0.3], hb: [-0.55, 0.95, -0.25], look: 1.1 },
  snap: { pelvis: [-0.16, 0.62, -0.1], chest: [-0.02, 1.05, 0.16], yaw: -0.5, hf: [0.42, 1.2, 0.62], hb: [-0.72, 1.32, 0.05], look: 0.2 },
  grab: { pelvis: [-0.02, 0.42, -0.14], chest: [0.06, 0.78, 0.2], yaw: 0.1, hf: [0.52, 1.28, 0.35], hb: [-0.08, 0.1, 0.3], look: 0.6 },
  float: { pelvis: [0, 0.62, -0.08], chest: [0.02, 1.08, 0.08], yaw: 0.1, hf: [0.66, 1.36, 0.2], hb: [-0.66, 1.34, 0.15], look: 0.5 },
  tube: { pelvis: [-0.14, 0.36, -0.14], chest: [0.12, 0.7, 0.1], yaw: 0.7, hf: [0.7, 0.72, 0.3], hb: [-0.42, 0.95, -0.5], look: 1.2 },
  land: { pelvis: [-0.06, 0.36, -0.16], chest: [0.1, 0.72, 0.2], yaw: 0.3, hf: [0.7, 0.92, 0.35], hb: [-0.62, 0.95, 0.25], look: 0.9 },
  joy: { pelvis: [-0.04, 0.78, -0.02], chest: [-0.02, 1.26, 0.02], yaw: 0.2, hf: [0.36, 1.92, 0.2], hb: [-0.4, 1.88, 0.12], look: 0.1 },
};
const KEYS = ['pelvis', 'chest', 'hf', 'hb'];

const mat = (color, rough = 0.6, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const M = {
  skin: mat(0xb8713f, 0.55), shirt: mat(0xff5a36, 0.6), shirt2: mat(0xfff0d8, 0.6), shorts: mat(0x15254f, 0.7),
  hair: mat(0xc98f3a, 0.9), dark: mat(0x15171c, 0.25), deck: mat(0xfff6e2, 0.22), pad: mat(0x23323c, 0.85),
};
// Звено: профиль радиусов вдоль Y от 0 до 1
function limb(profile, m, sx = 1) {
  const pts = [new THREE.Vector2(0.001, profile[0][0] - 0.02)];
  const c = new THREE.SplineCurve(profile.map(([y, r]) => new THREE.Vector2(r, y))).getPoints(18);
  pts.push(...c, new THREE.Vector2(0.001, profile.at(-1)[0] + 0.02));
  const g = new THREE.LatheGeometry(pts, 16); g.scale(1, 1, sx);
  return new THREE.Mesh(g, m);
}
function torsoGeo(rings) {
  const n = 22, pos = [], idx = [];
  rings.forEach(([y, a, b, off]) => { for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); pos.push(Math.sign(c) * Math.abs(c) ** 0.85 * a, y, Math.sign(s) * Math.abs(s) ** 0.85 * b + (off || 0)); } });
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * n + i, b = r * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function boardTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff4dc'; g.fillRect(0, 0, 1024, 256);
  const band = (x, w, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w - 130, 256); g.lineTo(x - 130, 256); g.fill(); };
  band(640, 70, '#ff5a36'); band(724, 44, '#ffb52e'); band(782, 26, '#12a5a0');
  band(150, 44, '#12a5a0'); band(208, 24, '#ffb52e');
  g.fillStyle = '#7a4a22'; g.fillRect(0, 126, 1024, 4);
  g.fillStyle = '#15254f'; g.font = '700 74px Oswald, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.save(); g.translate(405, 128); g.fillStyle = '#fff4dc'; g.fillRect(-60, -46, 120, 92); g.fillStyle = '#ff5a36'; g.fillText('IX', 0, 6); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function buildBoard() {
  const g = new THREE.Group(), L = 1.95, n = 40, k = 12, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = (t - 0.5) * L;
    const w = Math.max(0.002, 0.255 * Math.min(1, (t / 0.16 + 0.16) ** 0.6) * Math.max(0, 1 - Math.max(0, (t - 0.42) / 0.58) ** 2.5) ** 0.8);
    const rock = 0.15 * Math.max(0, (t - 0.55) / 0.45) ** 2.2 + 0.035 * Math.max(0, (0.25 - t) / 0.25) ** 2;
    const th = 0.032 * Math.min(1, 6 * Math.min(t + 0.04, 1.02 - t));
    for (let j = 0; j < k; j++) {
      const a = j / k * Math.PI * 2, z = Math.cos(a) * w, y = Math.sin(a) * th;
      pos.push(x, y + rock + 0.03, z); uv.push(t, 0.5 + Math.cos(a) * w / 0.52);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i * k + j, b = i * k + (j + 1) % k; idx.push(a, b, a + k, b, b + k, a + k); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: boardTexture(), roughness: 0.25, clearcoat: 0.6, side: THREE.DoubleSide })));
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.32), M.pad); pad.position.set(-0.68, 0.075, 0); g.add(pad);
  const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.quadraticCurveTo(-0.06, -0.1, -0.15, -0.14); fs.quadraticCurveTo(-0.1, -0.05, -0.12, 0);
  const fin = new THREE.ExtrudeGeometry(fs, { depth: 0.008, bevelEnabled: false });
  const fins = mergeGeometries([[-0.76, -0.004], [-0.58, -0.17], [-0.58, 0.17]].map(([x, z]) => fin.clone().translate(x, 0.02, z)));
  g.add(new THREE.Mesh(fins, mat(0x12a5a0, 0.3, { side: THREE.DoubleSide })));
  return g;
}
function buildHead() {
  const g = new THREE.Group();
  const add = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); g.add(o); return o; };
  const s = new THREE.SphereGeometry(1, 24, 18);                       // лицо смотрит в +Z
  add(s, M.skin, 0, 0.12, 0, 0.082, 0.108, 0.1);
  add(s, M.skin, 0, 0.062, 0.03, 0.056, 0.05, 0.062);
  add(s, M.skin, 0, 0.108, 0.1, 0.013, 0.024, 0.018);
  add(s, M.skin, 0.083, 0.11, -0.005, 0.012, 0.026, 0.018); add(s, M.skin, -0.083, 0.11, -0.005, 0.012, 0.026, 0.018);
  // очки-маска: дуга вокруг лица
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.96, 0.036, 28, 1, true, -1.25, 2.5), M.dark);
  band.material.side = THREE.DoubleSide; band.position.set(0, 0.137, 0.002); band.scale.set(0.088, 1, 0.104); g.add(band);
  add(s, mat(0x7d3524), 0, 0.058, 0.087, 0.02, 0.005, 0.008);
  // волосы: шапка и пряди, которые треплет ветер
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, 1.75), M.hair);
  cap.position.set(0, 0.137, -0.016); cap.scale.set(0.092, 0.104, 0.108); cap.rotation.x = -0.5; g.add(cap);
  g.locks = [];
  for (let i = 0; i < 17; i++) {
    const a = (i / 16 - 0.5) * 3.1;
    const l = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 10).scale(0.021, 0.062 + (i * 7 % 5) * 0.008, 0.018).translate(0, -0.045, 0), M.hair);
    l.position.set(Math.sin(a) * 0.078, 0.125, -Math.cos(a) * 0.088); l.userData = { a, p: i * 1.7 }; g.locks.push(l); g.add(l);
  }
  return g;
}

const PTS = ['pelvis', 'chest', 'head', 'hipF', 'hipB', 'knF', 'knB', 'ftF', 'ftB', 'shF', 'shB', 'elF', 'elB', 'haF', 'haB'];
const LINKS = [['pelvis', 'chest'], ['chest', 'head'], ['pelvis', 'hipF'], ['pelvis', 'hipB'], ['hipF', 'hipB'], ['hipF', 'knF'], ['knF', 'ftF'], ['hipB', 'knB'], ['knB', 'ftB'],
  ['chest', 'shF'], ['chest', 'shB'], ['shF', 'shB'], ['shF', 'pelvis'], ['shB', 'pelvis'], ['shF', 'hipF'], ['shB', 'hipB'], ['shF', 'elF'], ['elF', 'haF'], ['shB', 'elB'], ['elB', 'haB'], ['shF', 'head'], ['shB', 'head']];

export class Surfer {
  constructor() {
    this.group = new THREE.Group();
    this.pos = V(); this.quat = new THREE.Quaternion();      // доска
    this.body = new THREE.Quaternion();                      // тело относительно доски
    this.boardSpin = new THREE.Quaternion();                 // доска крутится отдельно (кикфлип)
    this.boardLift = 0;
    this.pose = this.copy(POSES.cruise); this.target = 'cruise';
    this.wobble = 0; this.t = 0; this.doll = null;
    this.p = Object.fromEntries(PTS.map((k) => [k, V()]));
    this.board = buildBoard(); this.head = buildHead(); this.group.add(this.board, this.head);
    this.torso = new THREE.Mesh(torsoGeo([[-0.03, 0.02, 0.02], [0, 0.125, 0.085], [0.1, 0.14, 0.095], [0.2, 0.13, 0.085], [0.32, 0.158, 0.1], [0.42, 0.182, 0.108], [0.49, 0.165, 0.09], [0.53, 0.09, 0.066], [0.55, 0.05, 0.05], [0.56, 0.01, 0.01]]), M.shirt);
    this.stripe = new THREE.Mesh(torsoGeo([[0.3, 0.158, 0.1], [0.32, 0.162, 0.104], [0.38, 0.178, 0.111], [0.4, 0.18, 0.108]]), M.shirt2);
    this.hips = new THREE.Mesh(torsoGeo([[-0.12, 0.05, 0.04], [-0.07, 0.15, 0.1], [0.02, 0.148, 0.104], [0.09, 0.143, 0.1], [0.1, 0.13, 0.09]]), M.shorts);
    this.neck = limb([[0, 0.055], [0.5, 0.048], [1, 0.046]], M.skin);
    this.parts = [];
    const part = (a, b, profile, m) => { const o = limb(profile, m); this.parts.push([a, b, o]); this.group.add(o); };
    for (const s of ['F', 'B']) {
      part('hip' + s, 'kn' + s, [[0, 0.07], [0.12, 0.084], [0.5, 0.07], [0.92, 0.054], [1.02, 0.05], [1.08, 0.032]], M.skin);
      part('hip' + s, 'kn' + s, [[-0.05, 0.08], [0.12, 0.098], [0.45, 0.092], [0.72, 0.09]], M.shorts);
      part('kn' + s, 'ft' + s, [[-0.1, 0.03], [-0.02, 0.05], [0.08, 0.054], [0.3, 0.06], [0.7, 0.039], [1, 0.034]], M.skin);
      part('sh' + s, 'el' + s, [[-0.16, 0.03], [-0.04, 0.056], [0.12, 0.06], [0.45, 0.053], [0.72, 0.05]], M.shirt);
      part('sh' + s, 'el' + s, [[0.6, 0.04], [0.8, 0.039], [1.05, 0.034]], M.skin);
      part('el' + s, 'ha' + s, [[-0.1, 0.022], [-0.03, 0.035], [0.15, 0.041], [0.6, 0.031], [1, 0.024]], M.skin);
    }
    this.feet = ['F', 'B'].map(() => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), M.skin); o.scale.set(0.045, 0.034, 0.125); return o; });
    this.hands = ['F', 'B'].map(() => {
      const o = new THREE.Group(), s = new THREE.SphereGeometry(1, 10, 8);
      const palm = new THREE.Mesh(s, M.skin); palm.scale.set(0.036, 0.055, 0.018); palm.position.y = 0.04; o.add(palm);
      for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(s, M.skin); f.scale.set(0.0085, 0.036, 0.009); f.position.set((i - 1.5) * 0.017, 0.105 - Math.abs(i - 1.5) * 0.007, 0); o.add(f); }
      const th = new THREE.Mesh(s, M.skin); th.scale.set(0.01, 0.032, 0.011); th.position.set(0.04, 0.055, 0); th.rotation.z = -0.6; o.add(th);
      return o;
    });
    this.group.add(this.torso, this.stripe, this.hips, this.neck, ...this.feet, ...this.hands);
  }
  copy(p) { return { pelvis: V(...p.pelvis), chest: V(...p.chest), hf: V(...p.hf), hb: V(...p.hb), yaw: p.yaw, look: p.look }; }
  reset() { this.doll = null; this.wobble = 0; this.boardLift = 0; this.boardSpin.identity(); this.pose = this.copy(POSES.cruise); this.target = 'cruise'; this.group.visible = true; }

  update(dt, rate = 7) {
    this.t += dt;
    if (this.doll) this.stepDoll(dt); else this.solve(dt, rate);
    this.skin();
  }
  solve(dt, rate) {
    const k = 1 - Math.exp(-dt * rate), T = POSES[this.target], P = this.pose, t = this.t, w = this.wobble;
    for (const key of KEYS) P[key].lerp(this._v ??= V(), 0).set(
      P[key].x + (T[key][0] - P[key].x) * k, P[key].y + (T[key][1] - P[key].y) * k, P[key].z + (T[key][2] - P[key].z) * k);
    P.yaw += (T.yaw - P.yaw) * k; P.look += (T.look - P.look) * k;
    const p = this.p, breathe = Math.sin(t * 2.3) * 0.012;
    p.pelvis.copy(P.pelvis); p.chest.copy(P.chest);
    p.pelvis.y += breathe; p.chest.y += breathe * 1.5;
    // потеря равновесия: таз и грудь ходят в разные стороны, руки мельницей
    p.pelvis.z += Math.sin(t * 7.3) * 0.09 * w; p.chest.z += Math.sin(t * 7.3 + 2.2) * 0.2 * w; p.chest.x += Math.sin(t * 5.1) * 0.13 * w;
    const hf = p.haF.copy(P.hf), hb = p.haB.copy(P.hb);
    hf.y += Math.sin(t * 2.9) * 0.02 + Math.sin(t * 11) * 0.3 * w; hf.z += Math.cos(t * 11) * 0.28 * w;
    hb.y += Math.cos(t * 2.5) * 0.02 + Math.sin(t * 11 + 2.6) * 0.3 * w; hb.z += Math.cos(t * 11 + 2.6) * 0.28 * w;
    for (const q of [p.pelvis, p.chest, hf, hb]) q.applyQuaternion(this.body);

    p.ftF.set(0.36, 0.105, 0.0); p.ftB.set(-0.4, 0.105, 0.0);
    const spine = V().subVectors(p.chest, p.pelvis).normalize();
    // длину позвоночника держим постоянной
    p.chest.copy(p.pelvis).addScaledVector(spine, 0.47);
    const line = V(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).applyQuaternion(this.body);
    line.addScaledVector(spine, -line.dot(spine)).normalize();
    const hipLine = V(Math.cos(P.yaw * 0.4), 0, -Math.sin(P.yaw * 0.4)).applyQuaternion(this.body);
    p.hipF.copy(p.pelvis).addScaledVector(hipLine, 0.085); p.hipB.copy(p.pelvis).addScaledVector(hipLine, -0.085);
    p.shF.copy(p.chest).addScaledVector(line, 0.185).addScaledVector(spine, -0.035);
    p.shB.copy(p.chest).addScaledVector(line, -0.185).addScaledVector(spine, -0.035);
    p.head.copy(p.chest).addScaledVector(spine, 0.085).add(V(0.015, 0.012, 0.015));
    const face = V().crossVectors(line, spine);
    ik(p.hipF, p.ftF, LEG, V(0.55, 0.2, 1), p.knF); ik(p.hipB, p.ftB, LEG, V(0.1, 0.2, 1), p.knB);
    ik(p.shF, p.haF, ARM, V(0.1, -1, -0.2).addScaledVector(face, -0.5), p.elF); ik(p.shB, p.haB, ARM, V(-0.1, -1, -0.2).addScaledVector(face, -0.5), p.elB);
    for (const k2 of PTS) p[k2].applyQuaternion(this.quat).add(this.pos);
    this.lookDir = V(Math.sin(P.look), -0.12, Math.cos(P.look)).applyQuaternion(this.body).applyQuaternion(this.quat);
    this.board.quaternion.copy(this.quat).multiply(this.boardSpin);
    this.board.position.copy(V(0, this.boardLift, 0).applyQuaternion(this.quat)).add(this.pos);
  }

  // ---------- падение ----------
  fall(vel, spin, heightAt) {
    const p = this.p, prev = {}, c = p.pelvis;
    for (const k of PTS) {
      const v = V().subVectors(p[k], c).cross(spin).multiplyScalar(-1).add(vel);
      prev[k] = v;                               // скорости точек
    }
    this.doll = { v: prev, len: LINKS.map(([a, b]) => p[a].distanceTo(p[b])), heightAt, bv: vel.clone().add(V(1.5, 3.4, 1.8)), bs: V(4, 2.5, 7), t: 0, wet: false };
  }
  stepDoll(dt) {
    const D = this.doll, p = this.p; D.t += dt;
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, old = {};
    for (let s = 0; s < n; s++) {
      for (const k of PTS) {
        const v = D.v[k], q = p[k]; old[k] = (old[k] || V()).copy(q);
        const depth = D.heightAt(q.x, q.z) + 0.2 - q.y;
        if (depth > 0) { if (k === 'pelvis') D.wet = true; v.multiplyScalar(Math.exp(-h * 3.5)); v.y += (-9.8 + Math.min(1, depth * 3) * (k === 'head' ? 70 : k === 'chest' ? 40 : 13)) * h; v.x -= 5 * h; v.z += (Math.sin(D.t * 5 + q.x * 3) * 4 + 3) * h; } else v.y -= 9.8 * h;
        q.addScaledVector(v, h);
      }
      for (let it = 0; it < 6; it++) LINKS.forEach(([a, b], i) => {
        const d = V().subVectors(p[b], p[a]), l = d.length() || 1e-4; d.multiplyScalar((l - D.len[i]) / l / 2);
        p[a].add(d); p[b].sub(d);
      });
      for (const k of PTS) D.v[k].subVectors(p[k], old[k]).divideScalar(h).clampLength(0, 16);
    }
    const B = this.board, hy = D.heightAt(B.position.x, B.position.z);
    D.bv.y -= 9.8 * dt;
    if (B.position.y < hy) { D.bv.y = Math.max(D.bv.y, 0) + (hy - B.position.y) * 14 * dt + 1.2 * dt * 9.8; D.bv.multiplyScalar(Math.exp(-dt * 2)); D.bv.x -= 7 * dt; D.bs.multiplyScalar(Math.exp(-dt * 2.5)); }
    B.position.addScaledVector(D.bv, dt);
    B.quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(D.bs.x * dt, D.bs.y * dt, D.bs.z * dt)));
    if (B.position.y < hy + 0.3) {                          // на воде доска ложится плашмя
      const u = V(0, 1, 0).applyQuaternion(B.quaternion);
      B.quaternion.premultiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(u, V(0, 1, 0)), 1 - Math.exp(-dt * 5)));
    }
    this.lookDir = V().subVectors(p.shF, p.shB).cross(V().subVectors(p.chest, p.pelvis)).normalize();
  }

  // ---------- натянуть части тела на точки ----------
  skin() {
    const p = this.p, up = V(0, 1, 0), d = V(), m = new THREE.Matrix4();
    for (const [a, b, o] of this.parts) { d.subVectors(p[b], p[a]); const l = d.length() || 1e-3; o.position.copy(p[a]); o.scale.set(1, l, 1); o.quaternion.setFromUnitVectors(up, d.divideScalar(l)); }
    const orient = (o, at, y, x) => { const z = V().crossVectors(x, y).normalize(); const xx = V().crossVectors(y, z); m.makeBasis(xx, y, z); o.quaternion.setFromRotationMatrix(m); o.position.copy(at); };
    const spine = V().subVectors(p.chest, p.pelvis).normalize();
    const sh = V().subVectors(p.shF, p.shB).normalize(), hp = V().subVectors(p.hipF, p.hipB).normalize();
    orient(this.torso, p.pelvis, spine, sh); this.torso.position.addScaledVector(spine, -0.03);
    this.stripe.position.copy(this.torso.position); this.stripe.quaternion.copy(this.torso.quaternion);
    orient(this.hips, p.pelvis, spine, hp);
    d.subVectors(p.head, p.chest); let l = d.length(); this.neck.position.copy(p.chest); this.neck.scale.set(1, l + 0.06, 1); this.neck.quaternion.setFromUnitVectors(up, d.divideScalar(l));
    const hy = V().copy(spine).lerp(d, 0.5).add(V(0, this.doll ? 0 : 0.6, 0)).normalize(), z = V().copy(this.lookDir); z.addScaledVector(hy, -z.dot(hy)).normalize();
    m.makeBasis(V().crossVectors(hy, z), hy, z); this.head.quaternion.setFromRotationMatrix(m); this.head.position.copy(p.head);
    for (const o of this.head.locks) o.rotation.set(0.55 + Math.sin(this.t * 13 + o.userData.p) * 0.22, 0, Math.sin(o.userData.a) * 0.5 + Math.sin(this.t * 9 + o.userData.p) * 0.16);
    ['F', 'B'].forEach((s, i) => {
      const f = this.feet[i], shin = V().subVectors(p['kn' + s], p['ft' + s]).normalize();
      if (this.doll) orient(f, p['ft' + s], shin, sh); else f.quaternion.copy(this.quat).multiply(new THREE.Quaternion().setFromAxisAngle(up, i ? 0.05 : 0.45));
      f.position.copy(p['ft' + s]).add(V(0, -0.012, 0.05).applyQuaternion(f.quaternion));
      const fore = V().subVectors(p['ha' + s], p['el' + s]).normalize(); this.hands[i].position.copy(p['ha' + s]); this.hands[i].quaternion.setFromUnitVectors(up, fore);
    });
  }
}
function ik(a, b, [l1, l2], pole, out) {
  const d = V().subVectors(b, a); let l = d.length();
  if (l > (l1 + l2) * 0.995) { b.copy(a).addScaledVector(d, (l1 + l2) * 0.995 / l); l = (l1 + l2) * 0.995; }
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const q = pole.addScaledVector(d, -pole.dot(d)).normalize();
  out.copy(a).addScaledVector(d, x).addScaledVector(q, h);
}
