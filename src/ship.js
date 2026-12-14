import * as THREE from 'three';
import { DECK_Y } from './game.js';
import { mergeStatic } from './merge.js';

// Авианосец. Оси: +X — нос, +Y — верх. Полётная палуба на высоте DECK_Y.
// Самолёт садится и взлетает по оси z = 0, поэтому надстройка стоит на левом борту (-Z),
// а стоянка самолётов — на выступе правого борта (+Z), вне полосы.
//
// Производительность: модель собирается ОДИН раз на вариант (стартовый/обычный × качество),
// все детали склеены по материалам (~10 отрисовок на корабль), а каждый новый корабль —
// это clone(), который делит геометрию, материалы и текстуру разметки с шаблоном.

const D = DECK_Y;            // верх полётной палубы
const DECK_T = 0.45;         // толщина палубы
const HULL_TOP = D - DECK_T; // верх корпуса под палубой
const STERN = -24, BOW = 28.5;

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.15, flatShading: true, ...o });

// Полуширина корпуса вдоль длины: прямые борта и плавно заострённый нос
function halfWidth(x) {
  if (x <= 15) return x < -20 ? 4.7 + (x + 24) * 0.075 : 5.0;
  const t = Math.min(1, (x - 15) / (BOW - 1 - 15));
  return Math.max(0.12, 5.0 * Math.sqrt(1 - t * t));
}

// Корпус — «лофт» по шпангоутам. Цвет по вершинам: серый борт, красная подводная часть.
function hullGeometry(hi) {
  const xs = [];
  for (let x = STERN; x < 15; x += hi ? 3 : 6) xs.push(x);
  for (let x = 15; x <= BOW - 1; x += hi ? 1 : 2.5) xs.push(x);
  if (xs[xs.length - 1] !== BOW - 1) xs.push(BOW - 1);

  const gray = new THREE.Color(0x8a95a3), red = new THREE.Color(0xa3352c), dark = new THREE.Color(0x2a2f36);
  // сечение: [доля полуширины, высота, цвет]; нос поднимает днище (наклонный форштевень)
  const section = (x) => {
    const w = halfWidth(x);
    const keel = -3.2 + Math.max(0, x - 17) * 0.32;
    const pts = [
      [1.0, HULL_TOP, gray], [0.97, 1.6, gray], [0.95, 0.06, dark], [0.95, 0.0, red], [0.62, keel, red],
    ];
    const side = pts.map(([k, y, c]) => [w * k, Math.max(y, keel), c]); // у носа днище поднимается
    // правый борт сверху вниз, затем левый снизу вверх
    return [...side, ...side.slice().reverse().map(([z, y, c]) => [-z, y, c])];
  };

  const pos = [], col = [];
  const push = (x, [z, y, c]) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = section(xs[i]), b = section(xs[i + 1]);
    for (let j = 0; j < a.length - 1; j++) {
      // обход против часовой стрелки снаружи — лицевая сторона смотрит наружу
      push(xs[i], a[j]); push(xs[i + 1], b[j + 1]); push(xs[i + 1], b[j]);
      push(xs[i], a[j]); push(xs[i], a[j + 1]); push(xs[i + 1], b[j + 1]);
    }
  }
  // транец (корма) — веер треугольников
  const s0 = section(xs[0]);
  for (let j = 1; j < s0.length - 1; j++) { push(xs[0], s0[0]); push(xs[0], s0[j + 1]); push(xs[0], s0[j]); }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// Контур полётной палубы (x, z): выступ под надстройку слева и угловая палуба справа
const DECK_OUTLINE = [
  [-24, -5.6], [-6, -5.6], [-4, -7.8], [8.5, -7.8], [10.5, -5.6], [16, -5.6], [23, -3.6], [BOW, -1.0],
  [BOW, 1.0], [21, 3.4], [8, 5.6], [-3, 9.2], [-16, 9.0], [-24, 6.4],
];
const XMIN = -24, XMAX = BOW, ZMIN = -7.8, ZMAX = 9.2;

function deckShape() {
  // в плоскости фигуры y = -z, чтобы после поворота rotateX(-π/2) получилось правильное z
  const s = new THREE.Shape();
  DECK_OUTLINE.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  return s;
}

// Разметка палубы — одна текстура на все корабли
const deckTexCache = {};
function deckTexture(hi, number) {
  const key = `${hi}-${number}`;
  if (deckTexCache[key]) return deckTexCache[key];
  const W = hi ? 1024 : 512;
  const H = Math.round((W * (ZMAX - ZMIN)) / (XMAX - XMIN));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sx = W / (XMAX - XMIN), sz = H / (ZMAX - ZMIN);
  const X = (x) => (x - XMIN) * sx, Z = (z) => (z - ZMIN) * sz;

  // покрытие с потёртостями
  g.fillStyle = '#30353d';
  g.fillRect(0, 0, W, H);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (hi ? 260 : 90); i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    g.fillRect(rnd() * W, rnd() * H, (2 + rnd() * 10) * sx, (0.5 + rnd() * 3) * sz);
  }
  // следы шин в зоне посадки
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < (hi ? 30 : 12); i++) {
    const x0 = -21 + rnd() * 14, z0 = (rnd() - 0.5) * 2.4;
    g.lineWidth = (0.15 + rnd() * 0.2) * sz;
    g.beginPath(); g.moveTo(X(x0), Z(z0)); g.lineTo(X(x0 + 3 + rnd() * 8), Z(z0 + (rnd() - 0.5) * 0.6)); g.stroke();
  }

  // жёлтая кромка по контуру
  g.strokeStyle = '#e8c33c';
  g.lineWidth = 0.35 * sz;
  g.beginPath();
  DECK_OUTLINE.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z))));
  g.closePath(); g.stroke();

  // зона посадки: боковые линии и пунктирная осевая
  g.strokeStyle = '#f2f2f2';
  g.lineWidth = 0.22 * sz;
  for (const z of [-3.4, 3.4]) { g.beginPath(); g.moveTo(X(-23), Z(z)); g.lineTo(X(12), Z(z)); g.stroke(); }
  g.setLineDash([2.2 * sx, 1.6 * sx]);
  g.lineWidth = 0.3 * sz;
  g.beginPath(); g.moveTo(X(-23), Z(0)); g.lineTo(X(27), Z(0)); g.stroke();
  g.setLineDash([]);
  // поперечные «пороги» в начале полосы
  for (let i = 0; i < 8; i++) {
    g.fillStyle = '#f2f2f2';
    g.fillRect(X(-22.6), Z(-3 + i * 0.8), 2.4 * sx, 0.45 * sz);
  }
  // аэрофинишёры
  g.strokeStyle = '#8f949b';
  g.lineWidth = 0.12 * sz;
  for (const x of [-15, -12.5, -10, -7.5]) { g.beginPath(); g.moveTo(X(x), Z(-3.6)); g.lineTo(X(x), Z(3.6)); g.stroke(); }

  // катапульты на носу
  g.strokeStyle = '#9aa0a8';
  g.lineWidth = 0.14 * sz;
  for (const z of [-1.8, 1.8]) { g.beginPath(); g.moveTo(X(6), Z(z)); g.lineTo(X(26), Z(z)); g.stroke(); }
  g.fillStyle = '#4b525c';
  for (const z of [-1.8, 1.8]) g.fillRect(X(4.5), Z(z - 1.1), 0.8 * sx, 2.2 * sz);

  // подъёмники (жёлто-чёрная штриховая рамка)
  const elevator = (x0, z0, x1, z1) => {
    g.setLineDash([0.6 * sx, 0.6 * sx]);
    g.strokeStyle = '#e8c33c';
    g.lineWidth = 0.2 * sz;
    g.strokeRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz);
    g.setLineDash([]);
  };
  elevator(-14, 5.4, -7, 8.6);
  elevator(12, -5.4, 17, -3.6);

  // места стоянки — жёлтые круги с номерами
  g.strokeStyle = '#e8c33c';
  g.fillStyle = '#e8c33c';
  g.lineWidth = 0.15 * sz;
  g.font = `700 ${Math.round(0.9 * sz)}px Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  [[-18, 6.8, '1'], [-2, 7.0, '2'], [14, 3.8, '3']].forEach(([x, z, t]) => {
    g.beginPath(); g.arc(X(x), Z(z), 1.3 * sz, 0, Math.PI * 2); g.stroke();
    g.fillText(t, X(x), Z(z));
  });

  // бортовой номер на носу — крупно, читается с кормы
  g.save();
  g.translate(X(21.5), Z(0));
  g.rotate(Math.PI / 2);
  g.font = `900 ${Math.round(3.4 * sx)}px "Segoe UI", Arial, sans-serif`;
  g.fillStyle = 'rgba(242,242,242,0.92)';
  g.fillText(number, 0, 0);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = hi ? 8 : 2;
  return (deckTexCache[key] = tex);
}

function numberPlate(text) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = '900 52px "Segoe UI", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#e9edf2';
  g.fillText(text, 64, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const box = (w, h, d, m, x, y, z, ry = 0) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.rotation.y = ry;
  return b;
};
function rod(a, b, r, m) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 6), m);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Небольшой самолёт на стоянке (палубный, со сложенными крыльями)
function parkedPlane(m, x, z, ry) {
  const g = new THREE.Group();
  g.add(box(3.2, 0.55, 0.55, m.parked, 0, 0.55, 0));
  g.add(box(0.7, 0.35, 0.5, m.glass, 0.5, 0.9, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.9, 0.1, 0.9, m.parked, 0.2, 0.55, s * 0.7));           // корень крыла
    g.add(box(0.9, 1.3, 0.1, m.parked, 0.2, 1.1, s * 1.15));            // сложенная консоль
  }
  g.add(box(0.6, 0.9, 0.08, m.parked, -1.4, 1.0, 0));
  g.add(box(0.5, 0.08, 1.4, m.parked, -1.4, 0.7, 0));
  g.add(box(0.15, 0.3, 0.15, m.dark, 0.9, 0.15, 0.45), box(0.15, 0.3, 0.15, m.dark, 0.9, 0.15, -0.45), box(0.12, 0.25, 0.12, m.dark, -1.3, 0.15, 0));
  g.position.set(x, D, z);
  g.rotation.y = ry;
  return g;
}

function buildShip(launch, hi) {
  const ship = new THREE.Group();
  const m = {
    hull: mat(0xffffff, { vertexColors: true }),
    deckSide: mat(0x59616c),
    deckTop: new THREE.MeshStandardMaterial({ map: deckTexture(hi, launch ? '01' : '42'), roughness: 0.85, metalness: 0.05 }),
    island: mat(launch ? 0x6c7886 : 0x66717f),
    windows: mat(0x0d2238, { emissive: 0x174e78, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.5 }),
    dark: mat(0x22262c),
    parked: mat(0x8d98a6),
    glass: mat(0x9fd7f5, { roughness: 0.15, metalness: 0.4 }),
    yellow: mat(0xe8c33c),
    number: new THREE.MeshBasicMaterial({ map: numberPlate(launch ? '01' : '42'), transparent: true, depthWrite: false }),
  };

  // --- корпус ---
  ship.add(new THREE.Mesh(hullGeometry(hi), m.hull));

  // --- полётная палуба: толща + верх с текстурой ---
  const deckGeo = new THREE.ExtrudeGeometry(deckShape(), { depth: DECK_T, bevelEnabled: false });
  deckGeo.rotateX(-Math.PI / 2);
  deckGeo.translate(0, HULL_TOP, 0);
  ship.add(new THREE.Mesh(deckGeo, m.deckSide));

  const topGeo = new THREE.ShapeGeometry(deckShape());
  topGeo.rotateX(-Math.PI / 2);
  topGeo.translate(0, D + 0.01, 0);
  const p = topGeo.attributes.position, uv = topGeo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) - XMIN) / (XMAX - XMIN), 1 - (p.getZ(i) - ZMIN) / (ZMAX - ZMIN));
  }
  const top = new THREE.Mesh(topGeo, m.deckTop);
  top.userData.noShadowCast = true;
  ship.add(top);

  // --- борта: ворота ангара, иллюминаторы, якоря, бортовой номер ---
  for (const s of [-1, 1]) {
    const w = halfWidth(0) + 0.02;
    for (const x of hi ? [-16, -9, -2, 5] : [-12, 2]) ship.add(box(4.2, 1.3, 0.1, m.dark, x, HULL_TOP - 1.1, s * w));
    if (hi) for (let x = -21; x < 14; x += 1.4) ship.add(box(0.35, 0.22, 0.06, m.dark, x, HULL_TOP - 0.25, s * w));
    // спасательные плоты/шлюпки под свесом палубы
    if (hi) for (const x of [-19, -6, 9]) ship.add(box(1.6, 0.45, 0.5, m.yellow, x, HULL_TOP - 0.3, s * (w + 0.25)));
    // якорь и клюз на носу
    const ax = 23.5, aw = halfWidth(ax);
    ship.add(box(0.5, 0.5, 0.1, m.dark, ax, 1.9, s * (aw + 0.02), -s * 0.5));
    // бортовой номер
    const nx = 19, nw = halfWidth(nx);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3), m.number);
    const slope = (halfWidth(nx + 0.5) - halfWidth(nx - 0.5));
    plate.position.set(nx, 1.6, s * (nw + 0.05));
    plate.rotation.y = s > 0 ? -Math.atan(slope) : Math.PI + Math.atan(slope);
    plate.userData.noShadowCast = true;
    ship.add(plate);
  }

  // --- надстройка («остров») на левом выступе ---
  const IZ = -6.7;
  ship.add(box(9, 2.8, 2.0, m.island, 2.5, D + 1.4, IZ));           // нижний ярус
  ship.add(box(7, 1.8, 1.8, m.island, 2.0, D + 3.7, IZ));           // средний ярус
  ship.add(box(5.4, 1.1, 2.3, m.island, 1.2, D + 5.15, IZ));        // ходовой мостик
  ship.add(box(5.5, 0.45, 2.36, m.windows, 1.2, D + 5.25, IZ));     // остекление мостика
  ship.add(box(5.8, 0.15, 2.6, m.dark, 1.2, D + 5.78, IZ));         // крыша-козырёк
  if (hi) {
    for (let x = -1.2; x <= 6; x += 1.2) ship.add(box(0.5, 0.35, 0.05, m.windows, x, D + 2.2, IZ + 1.02));
    for (let x = -0.8; x <= 4.8; x += 1.2) ship.add(box(0.5, 0.35, 0.05, m.windows, x, D + 4.0, IZ + 0.92));
  }
  // фазированные антенны на гранях мостика
  for (const s of [-1, 1]) ship.add(box(0.12, 0.9, 0.9, m.dark, 1.2 + s * 2.75, D + 4.5, IZ, 0));
  // дымовая труба с наклоном назад
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 2.6, hi ? 8 : 5), m.island);
  funnel.scale.set(1.3, 1, 0.9);
  funnel.position.set(5.0, D + 4.6, IZ);
  funnel.rotation.z = 0.12;
  ship.add(funnel);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.3, hi ? 8 : 5), m.dark);
  cap.scale.set(1.3, 1, 0.9);
  cap.position.set(5.15, D + 6.0, IZ);
  cap.rotation.z = 0.12;
  ship.add(cap);

  // мачта с реями и антеннами
  const mx = 1.6, mTop = D + 10.5;
  ship.add(rod(V(mx, D + 5.8, IZ), V(mx, mTop, IZ), 0.09, m.dark));
  ship.add(rod(V(mx, D + 7.4, IZ - 1.2), V(mx, D + 7.4, IZ + 1.2), 0.05, m.dark));
  ship.add(rod(V(mx, D + 8.8, IZ - 0.8), V(mx, D + 8.8, IZ + 0.8), 0.05, m.dark));
  if (hi) {
    ship.add(rod(V(mx, D + 5.8, IZ - 0.9), V(mx, D + 7.4, IZ), 0.04, m.dark));
    ship.add(rod(V(mx, D + 5.8, IZ + 0.9), V(mx, D + 7.4, IZ), 0.04, m.dark));
    for (const s of [-1, 1]) ship.add(rod(V(mx, D + 7.4, IZ + s * 1.2), V(mx, D + 6.2, IZ + s * 1.2), 0.02, m.dark));
    ship.add(rod(V(-1.0, D + 5.8, IZ), V(-1.0, D + 8.0, IZ), 0.03, m.dark));
    ship.add(rod(V(3.6, D + 5.8, IZ + 0.6), V(3.6, D + 7.3, IZ + 0.6), 0.03, m.dark));
  }
  ship.add(box(1.2, 0.12, 1.2, m.dark, mx, D + 8.0, IZ)); // площадка

  // вращающийся радар — единственная подвижная деталь
  const radar = new THREE.Group();
  radar.name = 'radar';
  radar.position.set(mx, mTop + 0.1, IZ);
  radar.add(box(2.2, 0.5, 0.08, m.dark, 0, 0.25, 0.2));
  radar.add(box(0.15, 0.3, 0.3, m.dark, 0, 0, 0));
  ship.add(radar);

  // --- палубное хозяйство ---
  ship.add(parkedPlane(m, -15, 7.2, 0.35), parkedPlane(m, -9.5, 7.4, 0.2));
  if (hi) ship.add(parkedPlane(m, 2.5, 7.0, 0.5));
  // тягач и пожарная машина у надстройки
  ship.add(box(1.1, 0.5, 0.7, m.yellow, -2.5, D + 0.25, -4.7));
  ship.add(box(0.5, 0.35, 0.6, m.dark, -2.3, D + 0.6, -4.7));
  if (hi) ship.add(box(1.6, 0.8, 0.8, mat(0xc0392b), -5.4, D + 0.4, -4.8));
  // отбойники за катапультами (подняты)
  for (const z of [-1.8, 1.8]) {
    const jbd = box(0.12, 0.9, 2.2, m.dark, 4.7, D + 0.35, z);
    jbd.rotation.z = 0.6;
    ship.add(jbd);
  }

  // --- огни: три фазы бегущей волны по кромке полосы ---
  const phases = [0, 1, 2].map((i) => {
    const g = new THREE.Group();
    g.name = `lights${i}`;
    return g;
  });
  const lightMats = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x3dff8a }));
  const lightGeo = new THREE.SphereGeometry(0.16, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  let k = 0;
  for (let x = -22; x <= 24; x += hi ? 3 : 4.5, k++) {
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(lightGeo, lightMats[k % 3]);
      l.position.set(x, D + 0.02, s * 3.9);
      phases[k % 3].add(l);
    }
  }
  for (const ph of phases) { ship.add(ph); mergeStatic(ph, new Set(), { castShadow: false, receiveShadow: false }); }
  // красные огни на мачте и топ надстройки
  ship.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff3b30 })).translateX(mx).translateY(mTop + 0.6).translateZ(IZ));

  // склеиваем всё неподвижное
  const keep = new Set([radar, ...phases]);
  const merged = mergeStatic(ship, keep, { castShadow: true, receiveShadow: true });
  for (const mesh of merged) {
    if (mesh.material === m.deckTop || mesh.material === m.number) mesh.castShadow = false;
  }
  radar.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return ship;
}

const templates = {};
export function createShip({ launch = false, lod = 'high' } = {}) {
  const key = `${launch}-${lod}`;
  if (!templates[key]) templates[key] = buildShip(launch, lod !== 'low');
  const ship = templates[key].clone(); // геометрия и материалы общие с шаблоном
  ship.userData = {
    radar: ship.getObjectByName('radar'),
    lightPhases: [0, 1, 2].map((i) => ship.getObjectByName(`lights${i}`)),
  };
  return ship;
}
