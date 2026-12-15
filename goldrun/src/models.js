// Низкополигональные модели: инкассаторский грузовик, машины, полицейский вертолёт, амбары, пальмы.
// Все машины смотрят в +x, начало координат — на земле по центру.
import * as THREE from 'three';
import { mergeStatic } from './merge.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
const glow = (color, intensity = 3) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 1 });

export const MAT = {
  tire: std(0x161618, { roughness: 0.9 }),
  rim: std(0x9aa0a8, { metalness: 0.7, roughness: 0.35 }),
  glass: std(0x14202c, { roughness: 0.08, metalness: 0.6 }),
  chrome: std(0xd8dde4, { metalness: 0.9, roughness: 0.2 }),
  dark: std(0x1d1e22, { roughness: 0.8 }),
  head: glow(0xfff1c8, 4),
  tail: glow(0xff2034, 3),
  amber: glow(0xffa21a, 3),
  gold: std(0xffcc4d, { metalness: 0.9, roughness: 0.22, emissive: 0xffa514, emissiveIntensity: 0.55 }),
};

function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

const wheelGeo = new THREE.CylinderGeometry(1, 1, 1, 14);
wheelGeo.rotateX(Math.PI / 2);
const rimGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.04, 10);
rimGeo.rotateX(Math.PI / 2);
function wheel(r, w, x, z, parent) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(wheelGeo, MAT.tire); t.scale.set(r, r, w); t.castShadow = true;
  const rim = new THREE.Mesh(rimGeo, MAT.rim); rim.scale.set(r, r, w);
  g.add(t, rim);
  g.position.set(x, r, z);
  parent.add(g);
  return g;
}

function textTexture(lines, { w = 512, h = 128, bg = null, color = '#fff', font = '700 64px Oswald, Arial', glowColor = null, align = 'center' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.textAlign = align; g.textBaseline = 'middle';
  g.font = font;
  const arr = Array.isArray(lines) ? lines : [lines];
  arr.forEach((l, i) => {
    const y = (h / (arr.length + 1)) * (i + 1);
    if (glowColor) { g.shadowColor = glowColor; g.shadowBlur = 18; }
    g.fillStyle = color;
    g.fillText(l, align === 'center' ? w / 2 : 20, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------------- Инкассаторский грузовик ----------------
export function createTruck() {
  const root = new THREE.Group();
  const body = new THREE.Group(); // наклоняется при манёврах
  root.add(body);
  const paint = std(0x24262d, { metalness: 0.5, roughness: 0.35 });
  const cabPaint = std(0x2d3038, { metalness: 0.5, roughness: 0.35 });
  const stripe = std(0xffb92e, { metalness: 0.8, roughness: 0.3, emissive: 0x6a3a00, emissiveIntensity: 0.5 });

  box(7.3, 0.35, 2.3, MAT.dark, 0, 0.75, 0, body);                 // рама
  box(5.5, 2.75, 2.5, paint, -0.85, 2.3, 0, body);                // фургон-сейф
  box(5.52, 0.22, 2.54, stripe, -0.85, 1.55, 0, body);             // золотая полоса
  box(5.3, 0.16, 2.3, MAT.chrome, -0.85, 3.72, 0, body);           // крыша
  box(1.75, 2.05, 2.4, cabPaint, 2.75, 1.95, 0, body);             // кабина
  box(0.55, 1.0, 2.42, cabPaint, 3.55, 1.35, 0, body);             // капот
  box(0.1, 0.85, 2.1, MAT.glass, 3.62, 2.45, 0, body).rotation.z = -0.25; // лобовое
  box(1.0, 0.7, 2.44, MAT.glass, 2.75, 2.5, 0, body);              // боковые окна
  box(0.2, 0.45, 2.5, MAT.chrome, 3.85, 0.95, 0, body);            // бампер
  box(0.06, 0.55, 1.8, MAT.dark, 3.84, 1.45, 0, body);              // решётка
  box(0.08, 0.28, 0.42, MAT.head, 3.85, 1.42, 0.95, body);
  box(0.08, 0.28, 0.42, MAT.head, 3.85, 1.42, -0.95, body);
  box(0.08, 0.3, 0.25, MAT.tail, -3.62, 1.1, 1.05, body);
  box(0.08, 0.3, 0.25, MAT.tail, -3.62, 1.1, -1.05, body);
  box(0.35, 0.22, 0.35, MAT.amber, 2.75, 3.08, 0, body);           // маячок
  // логотип на борту
  const logo = new THREE.MeshBasicMaterial({ map: textTexture(['ЗОЛОТО'], { w: 512, h: 128, color: '#ffcf5a', font: '700 86px Oswald, Arial' }), transparent: true });
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), logo);
    p.position.set(-0.9, 2.55, s * 1.26);
    if (s < 0) p.rotation.y = Math.PI;
    body.add(p);
  }
  // задние двери (вылетают при аварии)
  const doors = [];
  for (const s of [1, -1]) {
    const d = box(0.12, 2.5, 1.22, paint, -3.66, 2.3, s * 0.62, body);
    box(0.04, 0.5, 0.6, MAT.glass, -0.07, 0.6, 0, d);
    doors.push(d);
  }
  // золото внутри (видно, когда двери вылетели)
  const goldInside = new THREE.Group();
  for (let i = 0; i < 6; i++) box(0.9, 0.35, 0.45, MAT.gold, -3.0 + (i % 2) * 0.95, 1.1 + Math.floor(i / 2) * 0.36, (i % 3 - 1) * 0.6, goldInside);
  body.add(goldInside);
  const wheels = [];
  for (const [x, z] of [[2.6, 1.08], [2.6, -1.08], [-1.2, 1.08], [-1.2, -1.08], [-2.6, 1.08], [-2.6, -1.08]]) wheels.push(wheel(0.58, 0.42, x, z, body));
  wheels.forEach((w) => body.remove(w));
  const wheelGroup = new THREE.Group();
  wheels.forEach((w) => wheelGroup.add(w));
  body.add(wheelGroup);
  mergeStatic(body, new Set([wheelGroup, ...doors, goldInside]));
  return { root, body, wheels, doors };
}

// ---------------- Машины трафика ----------------
export const CAR_COLORS = [0xf2f2f2, 0x2ec4b6, 0xff5fa2, 0xffd23f, 0x111318, 0xc0c4cc, 0xe63946, 0x3a86ff, 0xff8c42, 0x7b2cbf, 0x9ef01a, 0x1b4965];
const paintCache = new Map();
function paintMat(c) {
  if (!paintCache.has(c)) paintCache.set(c, std(c, { metalness: 0.55, roughness: 0.32 }));
  return paintCache.get(c);
}

export function createCar(type, color) {
  const g = new THREE.Group();
  const p = paintMat(color);
  const W = { sedan: 1.9, suv: 2.0, pickup: 2.0, van: 2.1, semi: 2.5 }[type];
  if (type === 'semi') {
    // тягач + полуприцеп, длина 14
    box(2.6, 2.9, 2.45, p, 5.6, 2.05, 0, g);
    box(1.0, 1.2, 2.45, p, 6.9, 1.35, 0, g);
    box(0.1, 1.0, 2.2, MAT.glass, 6.95, 2.55, 0, g);
    box(0.25, 0.4, 2.5, MAT.chrome, 7.35, 0.75, 0, g);
    box(0.08, 0.25, 0.4, MAT.head, 7.42, 1.1, 0.9, g); box(0.08, 0.25, 0.4, MAT.head, 7.42, 1.1, -0.9, g);
    box(0.25, 1.1, 0.25, MAT.chrome, 4.2, 3.4, 1.0, g);              // выхлопная труба
    const trailerCol = [0xf4f1ea, 0xd9d9d9, 0x1d3557, 0xb5179e][Math.floor(Math.random() * 4)];
    box(10.4, 3.4, 2.5, std(trailerCol, { roughness: 0.5 }), -1.6, 2.55, 0, g);
    box(9.8, 0.3, 2.2, MAT.dark, -1.4, 0.7, 0, g);
    box(0.08, 0.25, 0.3, MAT.tail, -6.82, 1.0, 1.0, g); box(0.08, 0.25, 0.3, MAT.tail, -6.82, 1.0, -1.0, g);
    for (const x of [6.0, -4.6, -5.9]) for (const z of [1.08, -1.08]) wheel(0.55, 0.4, x, z, g);
  } else {
    const L = { sedan: 4.6, suv: 4.9, pickup: 5.4, van: 5.2 }[type];
    const lowH = type === 'sedan' ? 0.7 : 0.9;
    const base = type === 'sedan' ? 0.35 : 0.45;
    box(L, lowH, W, p, 0, base + lowH / 2, 0, g);
    if (type === 'sedan') {
      box(L * 0.5, 0.6, W * 0.86, MAT.glass, -0.2, base + lowH + 0.3, 0, g);
      box(L * 0.42, 0.08, W * 0.82, p, -0.25, base + lowH + 0.62, 0, g);
    } else if (type === 'suv') {
      box(L * 0.66, 0.85, W * 0.9, MAT.glass, -0.35, base + lowH + 0.42, 0, g);
      box(L * 0.62, 0.1, W * 0.88, p, -0.4, base + lowH + 0.88, 0, g);
    } else if (type === 'pickup') {
      box(L * 0.32, 0.8, W * 0.9, MAT.glass, 0.55, base + lowH + 0.4, 0, g);
      box(L * 0.3, 0.1, W * 0.88, p, 0.55, base + lowH + 0.84, 0, g);
      box(L * 0.4, 0.35, 0.12, p, -1.4, base + lowH + 0.17, W / 2 - 0.06, g);
      box(L * 0.4, 0.35, 0.12, p, -1.4, base + lowH + 0.17, -W / 2 + 0.06, g);
    } else {
      box(L * 0.8, 1.2, W, p, -0.45, base + lowH + 0.6, 0, g);
      box(0.1, 0.7, W * 0.86, MAT.glass, L * 0.35, base + lowH + 0.45, 0, g).rotation.z = -0.4;
      box(L * 0.5, 0.45, W + 0.02, MAT.glass, 0, base + lowH + 0.75, 0, g);
    }
    box(0.08, 0.18, 0.38, MAT.head, L / 2, base + 0.45, W / 2 - 0.3, g);
    box(0.08, 0.18, 0.38, MAT.head, L / 2, base + 0.45, -W / 2 + 0.3, g);
    box(0.08, 0.16, 0.34, MAT.tail, -L / 2, base + 0.5, W / 2 - 0.25, g);
    box(0.08, 0.16, 0.34, MAT.tail, -L / 2, base + 0.5, -W / 2 + 0.25, g);
    const r = type === 'sedan' ? 0.36 : 0.42;
    for (const x of [L * 0.32, -L * 0.32]) for (const z of [W / 2 - 0.15, -W / 2 + 0.15]) wheel(r, 0.3, x, z, g);
  }
  mergeStatic(g);
  return g;
}

// ---------------- Полицейская машина (подъезжает к месту аварии) ----------------
export function createPolice() {
  const g = new THREE.Group();
  const white = std(0xf4f4f4, { metalness: 0.4, roughness: 0.3 });
  const black = std(0x101114, { metalness: 0.4, roughness: 0.3 });
  box(4.9, 0.7, 1.95, black, 0, 0.75, 0, g);
  box(2.2, 0.72, 1.97, white, -0.1, 0.76, 0, g);
  box(2.4, 0.6, 1.7, MAT.glass, -0.2, 1.4, 0, g);
  box(2.0, 0.08, 1.66, white, -0.25, 1.72, 0, g);
  for (const x of [1.55, -1.55]) for (const z of [0.82, -0.82]) wheel(0.38, 0.3, x, z, g);
  const red = glow(0xff1030, 6), blue = glow(0x1050ff, 6);
  const bar = new THREE.Group();
  box(0.3, 0.14, 0.6, red, -0.25, 1.83, 0.33, bar);
  box(0.3, 0.14, 0.6, blue, -0.25, 1.83, -0.33, bar);
  g.add(bar);
  mergeStatic(g, new Set([bar]));
  return { root: g, red, blue };
}

// ---------------- Полицейский вертолёт ----------------
export function createHeli() {
  const root = new THREE.Group();
  const white = std(0xeef0f3, { metalness: 0.5, roughness: 0.35 });
  const navy = std(0x0f1a33, { metalness: 0.5, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), navy);
  body.scale.set(2.6, 1.35, 1.25);
  body.position.y = 0.2;
  body.castShadow = true;
  root.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), white);
  belly.scale.set(2.62, 1.37, 1.27);
  belly.position.y = 0.2;
  root.add(belly);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI), MAT.glass);
  canopy.scale.set(1.3, 1.0, 1.1);
  canopy.rotation.set(0, Math.PI / 2, 0);
  canopy.position.set(1.4, 0.35, 0);
  root.add(canopy);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 5.6, 10), navy);
  boom.rotation.z = Math.PI / 2;
  boom.position.set(-4.2, 0.55, 0);
  root.add(boom);
  box(1.0, 1.4, 0.12, white, -6.9, 1.2, 0, root);
  box(0.9, 0.1, 1.6, white, -6.2, 0.6, 0, root);
  for (const s of [1, -1]) {
    box(3.6, 0.1, 0.1, MAT.chrome, 0, -1.25, s * 1.0, root);
    box(0.1, 0.7, 0.1, MAT.chrome, 0.8, -0.95, s * 0.95, root);
    box(0.1, 0.7, 0.1, MAT.chrome, -0.8, -0.95, s * 0.95, root);
  }
  box(0.4, 0.6, 0.3, MAT.dark, 0, 1.55, 0, root); // мачта винта
  const rotor = new THREE.Group();
  rotor.position.y = 1.9;
  const bladeMat = std(0x222428, { roughness: 0.6 });
  for (let i = 0; i < 2; i++) {
    const b = box(11, 0.06, 0.35, bladeMat, 0, 0, 0);
    b.rotation.y = (i * Math.PI) / 2;
    b.castShadow = true;
    rotor.add(b);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.5, 32), new THREE.MeshBasicMaterial({ color: 0x9aa4b4, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2;
  rotor.add(disc);
  root.add(rotor);
  const tailRotor = new THREE.Group();
  tailRotor.position.set(-6.9, 1.3, 0.12);
  box(0.12, 1.8, 0.04, bladeMat, 0, 0, 0, tailRotor);
  box(1.8, 0.12, 0.04, bladeMat, 0, 0, 0, tailRotor);
  root.add(tailRotor);
  // надпись POLICE
  const label = new THREE.MeshBasicMaterial({ map: textTexture(['ПОЛИЦИЯ'], { w: 512, h: 128, color: '#ffffff', font: '700 80px Oswald, Arial' }), transparent: true });
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), label);
    p.position.set(-0.4, 0.45, s * 1.24);
    if (s < 0) p.rotation.y = Math.PI;
    root.add(p);
  }
  const red = glow(0xff1030, 0), blue = glow(0x2060ff, 0);
  box(0.2, 0.2, 0.2, red, -1.0, -0.6, 1.1, root);
  box(0.2, 0.2, 0.2, blue, -1.0, -0.6, -1.1, root);
  box(0.25, 0.25, 0.25, glow(0xff2020, 4), -6.95, 2.0, 0, root);
  // прожектор
  const lamp = new THREE.Group();
  lamp.position.set(1.9, -0.75, 0);
  box(0.45, 0.4, 0.45, MAT.dark, 0, 0, 0, lamp);
  root.add(lamp);
  return { root, rotor, tailRotor, lamp, red, blue };
}

// Конус света прожектора (аддитивный, плотнее у вершины)
export function createBeam() {
  const geo = new THREE.CylinderGeometry(0.25, 1, 1, 24, 1, true);
  geo.translate(0, -0.5, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color(0xdfe8ff) }, strength: { value: 0.32 } },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = -position.y; vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 color; uniform float strength; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = strength * (1.0 - vY) * (0.25 + edge); gl_FragColor = vec4(color * a, a); }',
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

// ---------------- Амбар ----------------
// Ворота смотрят в -x (локально), сарай уходит в +x на 14 м.
const BARN_COLORS = [0xa3302a, 0x6d7177, 0x2f6b66];
export function createBarn(style = 0) {
  const g = new THREE.Group();
  const wall = std(BARN_COLORS[style % 3], { roughness: 0.85 });
  const trim = std(0xf3efe6, { roughness: 0.8 });
  const roofM = std(0x3a3c42, { metalness: 0.4, roughness: 0.5 });
  const L = 14, W = 10, H = 5;
  // стены (с проёмом под ворота)
  box(L, H, 0.3, wall, L / 2, H / 2, W / 2, g);
  box(L, H, 0.3, wall, L / 2, H / 2, -W / 2, g);
  box(0.3, H, W, wall, L, H / 2, 0, g);
  box(0.3, H, 2.4, wall, 0, H / 2, 3.8, g);
  box(0.3, H, 2.4, wall, 0, H / 2, -3.8, g);
  box(0.3, 0.6, 5.2, wall, 0, H - 0.3, 0, g);
  // фронтон и крыша «двускатная ломаная»
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 - 0.4, 0); shape.lineTo(-W / 2 + 0.6, 2.3); shape.lineTo(0, 3.6); shape.lineTo(W / 2 - 0.6, 2.3); shape.lineTo(W / 2 + 0.4, 0); shape.lineTo(-W / 2 - 0.4, 0);
  const gable = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
  for (const x of [0, L - 0.3]) {
    const m = new THREE.Mesh(gable, wall);
    m.rotation.y = Math.PI / 2;
    m.position.set(x + 0.3, H, 0);
    m.castShadow = true;
    g.add(m);
  }
  const roofPanel = (z0, y0, z1, y1) => {
    const len = Math.hypot(z1 - z0, y1 - y0);
    const m = box(L + 0.8, 0.15, len + 0.1, roofM, L / 2, (y0 + y1) / 2 + H, (z0 + z1) / 2, g);
    m.rotation.x = Math.atan2(y1 - y0, z1 - z0) * -1;
  };
  roofPanel(-W / 2 - 0.4, 0, -W / 2 + 0.6, 2.3); roofPanel(-W / 2 + 0.6, 2.3, 0, 3.6);
  roofPanel(W / 2 + 0.4, 0, W / 2 - 0.6, 2.3); roofPanel(W / 2 - 0.6, 2.3, 0, 3.6);
  // белая окантовка
  box(0.34, 0.25, W + 0.1, trim, 0, 0.12, 0, g);
  box(0.34, H, 0.25, trim, 0, H / 2, W / 2, g);
  box(0.34, H, 0.25, trim, 0, H / 2, -W / 2, g);
  // тёмный интерьер
  box(L - 0.8, 0.05, W - 0.8, std(0x2a2118), L / 2, 0.03, 0, g);
  const lamp = box(0.5, 0.25, 0.5, glow(0xffc46b, 5), 1.0, H + 0.6, 0, g);
  lamp.castShadow = false;
  // сено
  const hay = std(0xd9b44a, { roughness: 1 });
  const bale = new THREE.CylinderGeometry(0.7, 0.7, 1.3, 12);
  for (const [x, z] of [[-1.5, 6.8], [-1.0, 7.5], [3, -6.6]]) {
    const m = new THREE.Mesh(bale, hay); m.rotation.x = Math.PI / 2; m.position.set(x, 0.7, z); m.castShadow = true; g.add(m);
  }
  // ворота на петлях
  const doors = [];
  for (const s of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.1, 0, s * 2.6);
    const panel = box(0.14, 4.3, 2.6, wall, 0, 2.15, -s * 1.3, pivot);
    box(0.16, 0.18, 2.6, trim, 0, 0.3, 0, panel); box(0.16, 0.18, 2.6, trim, 0, -0.3 + 2.2 - 0.25, 0, panel);
    const d1 = box(0.16, 0.16, 4.0, trim, 0, 0, 0, panel); d1.rotation.x = Math.atan2(4.0, 2.6) - Math.PI / 2 + 0.6;
    pivot.userData.side = s;
    g.add(pivot);
    doors.push(pivot);
  }
  mergeStatic(g, new Set(doors));
  return { root: g, doors };
}

// Хранилище, откуда выезжает грузовик
export function createDepot() {
  const g = new THREE.Group();
  const concrete = std(0xd8cfc4, { roughness: 0.9 });
  box(22, 9, 14, concrete, 0, 4.5, 0, g);
  box(22.4, 0.6, 14.4, std(0xf2e9dc), 0, 9.1, 0, g);
  for (let i = -3; i <= 3; i++) box(0.9, 7, 0.9, std(0xf4efe8), i * 3, 3.5, -7.3, g);
  box(10, 4.6, 0.2, std(0x3b3326, { metalness: 0.7, roughness: 0.3 }), 0, 2.3, -7.05, g);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.2), new THREE.MeshBasicMaterial({ map: textTexture(['ЗОЛОТОЙ ЗАПАС'], { w: 1024, h: 140, color: '#ffd36b', glowColor: '#ffae00', font: '700 104px Oswald, Arial' }), transparent: true, toneMapped: false }));
  sign.position.set(0, 7.9, -7.4);
  sign.rotation.y = Math.PI;
  g.add(sign);
  mergeStatic(g, new Set([sign]));
  return g;
}

// Неоновый рекламный щит
export function createBillboard(lines, color, bg = '#140a22') {
  const g = new THREE.Group();
  const tex = textTexture(lines, { w: 1024, h: 384, bg, color, glowColor: color, font: '700 120px Oswald, Arial' });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.5), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  face.position.y = 7;
  g.add(face);
  const back = box(12.3, 4.8, 0.3, std(0x2b2b33), 0, 7, -0.2, g);
  back.castShadow = true;
  for (const x of [-4, 4]) box(0.35, 5, 0.35, std(0x55555c, { metalness: 0.6 }), x, 2.5, -0.2, g);
  return g;
}

export function goldBarGeometry() {
  return new THREE.BoxGeometry(0.5, 0.18, 0.24);
}

// ---------------- Неоновая арка-бонус ----------------
// Зелёная: +0.2 … +5, золотая: x2 … x5. Грузовик проезжает сквозь неё.
const gateGeo = new THREE.TorusGeometry(1.7, 0.24, 8, 48);
const gateInner = new THREE.TorusGeometry(1.15, 0.1, 6, 40);
const gateDisc = new THREE.CircleGeometry(1.75, 40);
const gateMats = {
  add: { ring: new THREE.MeshBasicMaterial({ color: 0x3dffa0, toneMapped: false }), disc: new THREE.MeshBasicMaterial({ color: 0x3dffa0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }) },
  mul: { ring: new THREE.MeshBasicMaterial({ color: 0xffc23a, toneMapped: false }), disc: new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }) },
};
const labelCache = new Map();
function gateLabel(text, color) {
  const key = text + color;
  if (!labelCache.has(key)) labelCache.set(key, textTexture([text], { w: 256, h: 128, color, glowColor: color, font: '700 96px Oswald, Arial' }));
  // материал свой у каждой арки (прозрачность анимируется), текстура общая
  return new THREE.SpriteMaterial({ map: labelCache.get(key), transparent: true, depthWrite: false, toneMapped: false });
}
export function createGate(kind, value) {
  // светящееся кольцо, лежащее на асфальте посреди полосы
  const g = new THREE.Group();
  const m = gateMats[kind];
  const flat = new THREE.Group();
  flat.rotation.x = -Math.PI / 2;
  flat.position.y = 0.06;
  const ring = new THREE.Mesh(gateGeo, m.ring);
  ring.scale.z = 0.35;
  const inner = new THREE.Mesh(gateInner, m.ring);
  inner.scale.z = 0.35;
  const disc = new THREE.Mesh(gateDisc, m.disc);
  disc.position.z = -0.03;
  flat.add(ring, inner, disc);
  const text = kind === 'mul' ? `x${value}` : `+${value}`;
  const label = new THREE.Sprite(gateLabel(text, kind === 'mul' ? '#ffd24a' : '#5dffb0'));
  label.scale.set(3.6, 1.8, 1);
  label.position.y = 2.2;
  g.add(flat, label);
  g.userData = { ring: flat, inner, disc, label, kind, labelY: 2.2 };
  return g;
}
