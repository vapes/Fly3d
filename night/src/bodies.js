// Кузова «Маслкар» и «Ралли». Строятся кодом при загрузке: ширина, высота и линии заданы опорными точками вдоль машины,
// по ним собираются поперечные сечения с проёмами колёс. Колёса, краски, номера и обвес общие с первой моделью.
// Ось z — к носу, y — вверх, x — влево; дорога на высоте DROP, потому что кузов опущен относительно колёс.
import * as THREE from 'three';

const FZ = 1.4857, RZ = -1.314, WY = 0.427, RA = 0.425;     // оси колёс, высота центра колеса в кузове, радиус проёма
const lerp = (a, b, t) => a + (b - a) * t, cl = (x) => Math.min(1, Math.max(0, x)), sm = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
// плавная кривая через точки [z, значение], без выбросов между ними (монотонный кубический сплайн)
function curve(...P) {
  const n = P.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (z) => {
    if (z <= P[0][0]) return P[0][1]; if (z >= P[n - 1][0]) return P[n - 1][1];
    let i = 0; while (z > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = (z - P[i][0]) / h, u = 1 - t;
    return P[i][1] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + P[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u;
  };
}

class Mesher {
  constructor() { this.g = {}; }
  part(mat) { return (this.g[mat] ??= { p: [], n: [], i: [] }); }
  // Сетка f(i, j) → [x, y, z]; mat — имя материала или функция ячейки. mirror: строится ещё и зеркальная половина
  grid(nu, nv, f, mat, { mirror = true, flip = false, normal = null } = {}) {
    const P = []; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) P.push(f(i, j));
    const key = P.map((p) => p.map((v) => Math.round(v * 5000)).join()), N = new Map(), quads = [];
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const m = typeof mat === 'function' ? mat(i, j, P[i * nv + j], P[(i + 1) * nv + j + 1]) : mat; if (!m) continue;
      const a = i * nv + j, b = a + nv; quads.push([m, a, b, b + 1, a + 1]);
    }
    const tri = (a, b, c) => {                             // нормаль копится в совпадающих точках: шва на сдвоенных столбцах нет
      const A = P[a], B = P[b], C = P[c], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of [a, b, c]) { const q = N.get(key[k]) || N.set(key[k], [0, 0, 0]).get(key[k]); q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; }
    };
    for (const [, a, b, c, d] of quads) { tri(a, b, c); tri(a, c, d); }
    for (const side of mirror ? [1, -1] : [1]) {
      const map = {}, f1 = flip !== (side < 0);
      const vert = (m, k) => { const M = (map[m] ??= new Map()); if (M.has(k)) return M.get(k); const g = this.part(m), p = P[k], n = [...(normal?.((k / nv) | 0, k % nv) || N.get(key[k]) || [0, 1, 0])]; if (mirror && Math.abs(p[0]) < 1e-4) n[0] = 0; const s = (flip ? -1 : 1) / (Math.hypot(...n) || 1), id = g.p.length / 3; g.p.push(p[0] * side, p[1], p[2]); g.n.push(n[0] * s * side, n[1] * s, n[2] * s); M.set(k, id); return id; };
      for (const [m, ...q] of quads) { const [a, b, c, d] = q.map((k) => vert(m, k)), I = this.part(m).i; f1 ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d); }
    }
  }
  // Готовая фигура three.js: pos, rot, both — пара слева и справа
  add(mat, geo, pos = [0, 0, 0], rot = [0, 0, 0], both = false) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(1, 1, 1)));
    const g = this.part(mat), P = geo.attributes.position, N = geo.attributes.normal, I = geo.index ? [...geo.index.array] : [...Array(P.count).keys()];
    for (const s of both ? [1, -1] : [1]) { const b = g.p.length / 3; for (let k = 0; k < P.count; k++) { g.p.push(P.getX(k) * s, P.getY(k), P.getZ(k)); g.n.push(N.getX(k) * s, N.getY(k), N.getZ(k)); } for (let k = 0; k < I.length; k += 3) s > 0 ? g.i.push(b + I[k], b + I[k + 1], b + I[k + 2]) : g.i.push(b + I[k], b + I[k + 2], b + I[k + 1]); }
  }
  box(mat, w, h, d, r, pos, rot, both, shape) {            // коробка со скруглёнными рёбрами; shape может её скосить
    const q = 4, g = new THREE.BoxGeometry(w, h, d, 2 * q, 2 * q, 2 * q), P = g.attributes.position, N = g.attributes.normal, H = [w / 2, h / 2, d / 2], v = [0, 0, 0], c = [0, 0, 0];
    const at = (k, x) => { const s = Math.round((x / H[k]) * q), a = Math.abs(s); return Math.sign(s) * (a === q ? H[k] : a === 0 ? 0 : H[k] - r * (1 - Math.sin(((a - 1) / (q - 1)) * Math.PI / 2 ))); };
    for (let k = 0; k < P.count; k++) {
      [P.getX(k), P.getY(k), P.getZ(k)].forEach((x, i) => { v[i] = at(i, x); c[i] = Math.max(-(H[i] - r), Math.min(H[i] - r, v[i])); });
      const n = [v[0] - c[0], v[1] - c[1], v[2] - c[2]], l = Math.hypot(...n) || 1; let o = [c[0] + (n[0] / l) * r, c[1] + (n[1] / l) * r, c[2] + (n[2] / l) * r]; if (shape) o = shape(...o);
      P.setXYZ(k, ...o); N.setXYZ(k, n[0] / l, n[1] / l, n[2] / l);
    }
    this.add(mat, g, pos, rot, both);
  }
  tube(mat, pts, r, both, seg = 24) { this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 8), undefined, undefined, both); }
  build(mats) {
    const out = new THREE.Group();
    for (const [name, g] of Object.entries(this.g)) {
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.p.length / 3) * 2), 2)); b.setIndex(g.i);
      out.add(new THREE.Mesh(b, mats[name]));
    }
    return out;
  }
}

// ---------- общий каркас: кузов, проёмы колёс, торцы с нишами, кабина, салон
function shell(M, o) {
  const NB = 10, NS = 34, NF = 9, NT = 18, NV = NS + NF + NT, R0 = o.round;
  const e = (z) => sm((z - (o.front - 0.55)) / 0.55), er = (z) => sm((o.rear + 0.45 - z) / 0.45);
  const bend = ([x, y, z]) => [x, y, z + e(z) * (-o.bow * x * x + o.lean * (y - 0.6)) - er(z) * (-o.bowR * x * x + o.leanR * (y - 0.6))];
  // сечение: снизу по боку, скругление плеча, верх до середины
  const section = (z, yb, inset = 0) => {
    const ys = o.shoulder(z) - inset * 0.6, xs = o.side(ys, z) - inset, yc = o.top(z) - inset, xh = xs - o.edge(z), yh = yc - o.crown(z), out = [], hood = (x) => yc - (yc - yh) * (x / xh) ** 2 + (o.bulge ? o.bulge(x, z) : 0);
    for (let j = 0; j < NS; j++) { const y = lerp(yb, ys, j / (NS - 1)); out.push([o.side(y, z) - inset, y]); }
    const sl = (2 * (yc - yh)) / xh, tx = o.side(ys, z) - o.side(ys - 0.02, z), C1 = [xs + tx * 0.55 * (yh - ys) / 0.02, lerp(ys, yh, 0.62)], C2 = [xh + (xs - xh) * 0.55, yh - sl * (xs - xh) * 0.55];
    for (let j = 1; j <= NF; j++) { const t = j / (NF + 1), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; out.push([a * xs + b * C1[0] + c * C2[0] + d * xh, a * ys + b * C1[1] + c * C2[1] + d * yh]); }
    for (let j = 0; j < NT; j++) { const x = xh * (1 - j / (NT - 1)); out.push([x, hood(x)]); }
    return out;
  };
  // столбцы вдоль машины: у проёма колеса они сдвоены, поэтому край дуги ровный
  const cols = [], span = (a, b, n, y) => { for (let i = 0; i <= n; i++) { const z = lerp(a, b, i / n); cols.push([z, y ?? o.sill]); } };
  const arch = (zc) => { for (let i = 0; i <= 34; i++) { const a = Math.PI * (1 - i / 34); cols.push([zc + RA * Math.cos(a), WY + RA * Math.sin(a)]); } };
  const z0 = o.rear + R0, z1 = o.front - R0, step = (a, b) => Math.max(4, Math.round((b - a) / 0.02));
  for (let i = 0; i < 7; i++) { const a = ((6 - i) / 6) * Math.PI / 2; cols.push([z0 - R0 * Math.sin(a), o.sill, R0 * (1 - Math.cos(a))]); }
  span(z0, RZ - RA, step(z0, RZ - RA)); arch(RZ); span(RZ + RA, FZ - RA, step(RZ + RA, FZ - RA)); arch(FZ); span(FZ + RA, z1, step(FZ + RA, z1));
  for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI / 2; cols.push([z1 + R0 * Math.sin(a), o.sill, R0 * (1 - Math.cos(a))]); }
  const S = cols.map(([z, y, q]) => section(z, y, q || 0).map(([x, h]) => bend([x, h, z]))), C = o.cabin;
  const inside = (p) => p[1] > 0.7 && p[2] < C.f0 - 0.03 - 0.14 * (C.f0 - C.f1) - 0.16 * (p[0] / C.w0) ** 2 - 0.12 * sm((p[0] - C.w0 + 0.2) / 0.2) && p[2] > C.r0 + 0.03 + 0.14 * (C.r1 - C.r0) + C.bowR * (p[0] / C.w0) ** 2 + 0.12 * sm((p[0] - C.w0 + 0.3) / 0.2) && p[0] < C.w0 - 0.04 - C.taper * sm((C.f0 - 0.2 - p[2]) / (C.f0 - C.r0));
  // нормали считаем по самой поверхности, а не по ячейкам: у края арки они очень узкие и давали рябь
  const near = cols.map(([z, y, q]) => (q == null ? [-0.004, 0.004].map((d) => section(z + d, y).map(([x, h]) => bend([x, h, z + d]))) : null));
  const normal = (i, j) => {
    if (!near[i]) return null; const [a, b] = near[i], p = S[i][Math.max(0, j - 1)], q = S[i][Math.min(NV - 1, j + 1)], u = [0, 1, 2].map((k) => b[j][k] - a[j][k]), v = [0, 1, 2].map((k) => q[k] - p[k]);
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  M.grid(S.length, NV, (i, j) => S[i][j], (i, j, a, b) => (j >= NS && inside(a) && inside(b) ? null : 'paint'), { flip: true, normal });
  // торцы: окрашенная рамка и утопленная чёрная ниша, в ней фары или фонари
  for (const [end, ring, dir] of [[o.nose, S.at(-1), 1], [o.tail, S[0], -1]]) {
    const edge = [], hole = [], z = dir > 0 ? o.front : o.rear, y0 = o.sill;
    for (let j = 0; j < NB; j++) { const x = (j / NB) * ring[0][0]; edge.push(bend([x, y0, z])); hole.push([x / ring[0][0] * end.w, end.y0]); }
    ring.forEach((p, j) => { edge.push(p); hole.push(j < NS ? [end.w, lerp(end.y0, end.y1, j / (NS - 1))] : j < NS + NF ? [end.w, end.y1] : [end.w * (p[0] / ring[NS + NF][0]), end.y1]); });
    const H = hole.map(([x, y]) => { const k = Math.max(0, (x - (end.w - 0.05)) / 0.05), my = (end.y0 + end.y1) / 2, hy = (end.y1 - end.y0) / 2, u = Math.abs(y - my) / hy; const cut = u > 0.72 ? (1 - Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2))) * k * 0.05 : 0; return [x - cut, y]; });
    M.grid(4, edge.length, (i, j) => { const t = i / 3, h = bend([H[j][0], H[j][1], z]); return [0, 1, 2].map((k) => lerp(edge[j][k], h[k], t)); }, 'paint', { flip: dir > 0 });
    M.grid(3, edge.length, (i, j) => { const q = i ? 0.97 : 1, h = bend([H[j][0] * q, lerp((end.y0 + end.y1) / 2, H[j][1], q), z]); return [h[0], h[1], h[2] - dir * [0.0, 0.012, end.deep][i]]; }, 'black', { flip: dir > 0 });
    M.grid(2, 2, (i, j) => { const h = bend([i * end.w, lerp(end.y0, end.y1, j), z]); return [h[0], h[1], h[2] - dir * end.deep]; }, 'trim', { flip: dir < 0 });
  }
  // колёсные ниши и кромки арок
  for (const zc of [FZ, RZ]) {
    const path = [[-RA, o.sill]]; for (let i = 0; i <= 30; i++) { const a = Math.PI * (1 - i / 30); path.push([RA * Math.cos(a), WY + RA * Math.sin(a)]); } path.push([RA, o.sill]);
    M.grid(path.length, 2, (i, j) => [j ? o.side(path[i][1], zc + path[i][0]) - 0.004 : 0.5, path[i][1], zc + path[i][0]], 'trim', { flip: false });
    M.grid(path.length, 2, (i, j) => [0.5, j ? path[i][1] : 0.12, zc + path[i][0]], 'trim');
    const L = o.lip, sec = 12; M.grid(path.length, sec + 1, (i, j) => {
      const [dz, y] = path[i], a = (j / sec) * 2 * Math.PI, l = Math.hypot(dz, Math.max(0, y - WY)) || 1, out = y > WY ? [dz / l, (y - WY) / l] : [Math.sign(dz), 0], k = Math.cos(a), h = Math.sin(a), s = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
      return [o.side(y, zc + dz) + L.x * s(k) + L.out, y + out[1] * L.r * (s(h) + 0.75), zc + dz + out[0] * L.r * (s(h) + 0.75)];
    }, L.mat, { flip: true });
  }
  // пороги, днище
  const zs0 = RZ + RA + 0.03, zs1 = FZ - RA - 0.03;
  M.grid(30, 9, (i, j) => { const z = lerp(zs0, zs1, i / 29), a = (j / 8) * Math.PI, k = Math.min(1, Math.min(i, 29 - i) / 2 + 0.55); return [o.side(o.sill, z) - 0.05 + 0.085 * Math.sin(a) ** 0.6 * k, o.sill + 0.035 - 0.0625 * (1 - Math.cos(a)), z]; }, 'black');
  M.grid(2, 2, (i, j) => [j ? 1.0 : 0, 0.13, i ? o.front - 0.12 : o.rear + 0.12], 'trim');
  // ---------- кабина: контур у основания и у крыши, между ними стёкла и стойки
  const rows = [0, 0.05, 0.075, 0.2, 0.35, 0.5, 0.65, 0.8, C.glassTop - 0.025, C.glassTop, 0.96, 1], per = [], add = (kind, t0, t1, n, m) => { for (let i = 0; i <= n; i++) per.push([kind, lerp(t0, t1, i / n), i < n ? m : null]); };
  const F = C.pillar; add('f', 0, 0.9, 12, 'glass'); add('f', 0.9, 0.925, 1, 'black'); add('f', 0.925, 1, 2, 'paint'); add('c', 0, 1, 5, 'paint');
  C.sides.forEach(([a, b, m]) => { if (m === 'glass') { add('s', a, a + 0.008, 1, 'black'); add('s', a + 0.008, b - 0.008, Math.ceil((b - a) * 24), 'glass'); add('s', b - 0.008, b, 1, 'black'); } else add('s', a, b, Math.ceil((b - a) * 30), m); });
  add('d', 0, 1, 5, 'paint'); add('r', 1, 0.93, 2, 'paint'); add('r', 0.93, 0.9, 1, 'black'); add('r', 0.9, 0, 12, C.back || 'glass');
  const outline = ([k, t], h, inset = 0) => {
    const hz = h + C.arc * h * (1 - h), f = lerp(C.f0, C.f1, h + C.arcF * h * (1 - h)) - inset, r = lerp(C.r0, C.r1, h + C.arcR * h * (1 - h)) + inset, w = lerp(C.w0, C.w1, h * h * 0.45 + h * 0.55 - C.arc * h * (1 - h)) - inset, q = lerp(0.14, F, h), bf = 0.16, br = C.bowR, X = w - q;
    const fz = (x) => f - bf * (x / w) ** 2, rz = (x) => r + br * (x / w) ** 2, zf = fz(X) - q * 0.95, zr = rz(X) + q * 0.95, taper = (z) => w - C.taper * sm((C.f0 - 0.2 - z) / (C.f0 - C.r0)) ** 1.0;
    if (k === 'f') return [X * t, fz(X * t)]; if (k === 'r') return [(X - C.taper) * t, rz((X - C.taper) * t)];
    const c = (ax, az, bx, bz, cx, cz) => { const u = 1 - t; return [u * u * ax + 2 * u * t * bx + t * t * cx, u * u * az + 2 * u * t * bz + t * t * cz]; };
    if (k === 'c') return c(X, fz(X), w - 0.015, fz(X) - q * 0.12, taper(zf), zf);
    if (k === 'd') return c(taper(zr), zr, w - C.taper - 0.01, rz(X) + q * 0.1, X - C.taper, rz(X - C.taper));
    const z = lerp(zf, zr, t); return [taper(z), z];
  };
  const base = (z, x) => { const zz = Math.max(o.rear + 0.1, Math.min(o.front, z)); return o.top(zz) - o.crown(zz) * (x / 0.95) ** 2 - 0.035; }, roof = (x, z) => C.roof(z) - C.rc * (x / C.w1) ** 2;
  const G = (r) => per.map((s) => { const h = rows[r], [x0, zz0] = outline(s, 0), [x1, zz1] = outline(s, 1), [x, z] = outline(s, h); return [x, lerp(base(zz0, x0), roof(x1, zz1) - 0.05, h), z]; });
  const top = 7, L = []; for (let r = 0; r < rows.length; r++) L.push(G(r));
  for (let i = 1; i <= 5; i++) { const t = i / 5, u = 1 - t; L.push(per.map((s) => { const [x, z] = outline(s, 1, 2 * u * t * 0.03 + t * t * 0.12); return [x, roof(x, z) - u * u * 0.05 - 2 * u * t * 0.007, z]; })); }
  for (let i = 1; i <= top; i++) L.push(per.map((s, k) => { const [x, z] = outline(s, 1, 0.12), u = x * (1 - i / top); return [u, roof(u, z), z]; }));
  const solid = (r) => r < 1 || r >= rows.length - 3;
  M.grid(L.length, per.length, (i, j) => L[i][j], (i, j) => { const m = per[j][2]; if (!m) return null; if (m === 'glass' || m === 'black') return i === 0 ? 'black' : i === 1 ? 'black' : i < rows.length - 4 ? m : i === rows.length - 4 ? 'black' : 'paint'; return m; }, { flip: true });
  // салон: ванна, торпедо, кресла, каркас безопасности
  const yF = 0.42, zc = C.seat, rf = C.roof(zc) - 0.12;
  M.grid(5, 2, (i, j) => { const q = [[0, yF], [C.w0 - 0.18, yF], [C.w0 - 0.15, 0.7], [C.w0 - 0.14, 0.85], [C.w0 - 0.13, 0.92]][i]; return [q[0], q[1], j ? C.f0 - 0.25 : C.r0 + 0.3]; }, 'trim');
  M.box('trim', 1.6, 0.3, 0.42, 0.08, [0, 0.86, C.f0 - 0.42]); M.box('trim', 0.5, 0.12, 0.2, 0.04, [0.4, 1.0, C.f0 - 0.55]);
  M.add('black', new THREE.TorusGeometry(0.17, 0.016, 8, 28), [0.4, 0.97, zc + 0.52], [-0.35, 0, 0]);
  M.box('seat', 0.5, 0.16, 0.5, 0.06, [0.4, 0.55, zc + 0.1], [0, 0, 0], true); M.box('seat', 0.5, 0.74, 0.14, 0.06, [0.4, 0.88, zc - 0.2], [-0.24, 0, 0], true, (x, y, z) => [x * (y > 0.12 ? 1 - (y - 0.12) * 1.1 : 1), y, z + Math.abs(x) * 0.25]);
  const bw = C.w1 - 0.1; M.tube('steel', [[bw + 0.1, 0.5, zc - 0.42], [bw + 0.06, 0.95, zc - 0.42], [bw - 0.03, rf - 0.06, zc - 0.42], [bw - 0.14, rf, zc - 0.42], [0, rf, zc - 0.42]], 0.02, true); M.tube('steel', [[bw - 0.05, rf - 0.02, zc - 0.42], [0, 0.9, zc - 0.44], [-bw - 0.04, 0.5, zc - 0.44]], 0.018, true); M.tube('steel', [[bw - 0.05, rf - 0.03, zc - 0.42], [bw - 0.02, 0.8, C.r1 * 0.5 + C.r0 * 0.5 - 0.1]], 0.018, true);
  // зеркала
  const mz = C.f0 - 0.42, mx = C.w0 + 0.12; M.box('paint', 0.18, 0.105, 0.11, 0.045, [mx, 1.03, mz], [0, 0.12, 0], true, (x, y, z) => [x, y * (1 - x * 0.6), z > 0 ? z * (1 - y * y * 20) : z]); M.box('mirror', 0.145, 0.075, 0.008, 0.003, [mx - 0.006, 1.03, mz - 0.057], [0, 0.12, 0], true); M.tube('black', [[C.w0 - 0.06, 0.95, mz + 0.02], [mx - 0.04, 1.0, mz]], 0.016, true, 6);
  return { front: (x, y, d = 0) => { const p = bend([x, y, o.front]); p[2] += d; return p; }, back: (x, y, d = 0) => { const p = bend([x, y, o.rear]); p[2] -= d; return p; } };
}
// брус поперёк машины: бампер, губа; zAt(x) — где его передняя грань
function bar(M, mat, half, y0, y1, zAt, depth, dir, r = 0.03) {
  const nx = 40, sec = 20, H = (y1 - y0) / 2, my = (y0 + y1) / 2;
  M.grid(nx + 5, sec + 1, (i, j) => {
    const t = i <= 1 ? 0 : i >= nx + 3 ? 1 : (i - 2) / nx, k = i === 0 || i === nx + 4 ? 0 : i === 1 || i === nx + 3 ? 0.85 : 1, x = lerp(-half, half, t), a = (j / sec) * 2 * Math.PI, s = (v) => Math.sign(v) * Math.abs(v) ** 0.35;
    return [x, my + H * s(Math.sin(a)) * k, zAt(x) - dir * depth / 2 + dir * (depth / 2) * s(Math.cos(a)) * k];
  }, mat, { mirror: false });
}
const ring = (M, mat, p, r, t) => M.add(mat, new THREE.TorusGeometry(r, t, 8, 36), p, [0, 0, 0], true);
const disc = (M, mat, p, r, d = 0.02) => M.add(mat, new THREE.CylinderGeometry(r, r, d, 32), p, [Math.PI / 2, 0, 0], true);
const wheelBump = (z, w) => Math.max(sm(1 - Math.abs(z - FZ) / w), sm(1 - Math.abs(z - RZ) / w));

// ---------- маслкар: длинный капот, покатая крыша, круглые фары в утопленной решётке
function muscle() {
  const M = new Mesher(), W = curve([-2.42, 1.0], [-1.95, 1.075], [-1.31, 1.12], [-0.6, 1.07], [0.2, 1.06], [0.9, 1.09], [1.486, 1.115], [2.0, 1.08], [2.38, 1.01]);
  const at = shell(M, {
    front: 2.38, rear: -2.42, sill: 0.2, round: 0.05, bow: 0.1, bowR: 0.05, lean: -0.16, leanR: 0.22,
    shoulder: curve([-2.42, 0.89], [-1.7, 0.93], [-1.2, 0.93], [-0.4, 0.875], [0.4, 0.87], [1.4, 0.89], [1.95, 0.86], [2.38, 0.755]), top: curve([-2.42, 0.99], [-1.8, 1.02], [-1.0, 1.0], [0.4, 0.975], [1.0, 0.97], [1.55, 0.955], [2.0, 0.905], [2.38, 0.82]),
    edge: () => 0.1, crown: curve([-2.42, 0.02], [0.8, 0.03], [2.38, 0.02]),
    side: (y, z) => W(z) + 0.035 * wheelBump(z, 0.75) * sm((1.0 - y) / 0.4) - 0.1 * cl((y - 0.62) / 0.35) ** 1.6 - 0.075 * cl((0.52 - y) / 0.34) ** 1.5 + 0.012 * sm(1 - Math.abs(y - 0.63) / 0.05),
    bulge: (x, z) => 0.045 * sm((0.36 - Math.abs(x)) / 0.09) * sm((2.05 - z) / 0.5) * sm((z - 0.62) / 0.2),
    lip: { mat: 'paint', x: 0.012, out: -0.004, r: 0.016 }, nose: { w: 0.9, y0: 0.47, y1: 0.735, deep: 0.13 }, tail: { w: 0.9, y0: 0.62, y1: 0.85, deep: 0.05 },
    cabin: { f0: 0.86, f1: 0.14, r0: -2.02, r1: -0.72, w0: 0.95, w1: 0.72, roof: curve([-0.9, 1.31], [-0.3, 1.345], [0.2, 1.325]), rc: 0.045, arc: 0.06, arcF: 0.1, arcR: -0.12, taper: 0.1, bowR: 0.06, pillar: 0.1, glassTop: 0.9, seat: -0.42, sides: [[0, 0.03, 'paint'], [0.03, 0.47, 'glass'], [0.47, 0.5, 'black'], [0.5, 0.7, 'glass'], [0.7, 1, 'paint']] },
  });
  for (let i = 0; i < 6; i++) { const y = 0.505 + i * 0.039; bar(M, 'black', 0.87, y - 0.005, y + 0.005, (x) => at.front(x, y, -0.075)[2], 0.03, 1); }   // решётка
  for (const x of [0.55, 0.755]) { const p = at.front(x, 0.603, -0.035); disc(M, 'black', [p[0], p[1], p[2] - 0.035], 0.098, 0.07); ring(M, 'steel', p, 0.092, 0.009); disc(M, 'lens', [p[0], p[1], p[2] - 0.002], 0.08, 0.01); ring(M, 'head', [p[0], p[1], p[2] + 0.004], 0.066, 0.0065); disc(M, 'head', [p[0], p[1], p[2] + 0.004], 0.02, 0.008); }
  bar(M, 'black', 1.03, 0.335, 0.435, (x) => at.front(x, 0.4, 0.075 - 0.05 * (Math.abs(x) / 1.03) ** 6)[2], 0.12, 1); bar(M, 'trim', 0.62, 0.225, 0.31, (x) => at.front(x, 0.27, 0.012)[2], 0.05, 1);
  bar(M, 'black', 1.02, 0.42, 0.53, (x) => at.back(x, 0.48, 0.075 - 0.05 * (Math.abs(x) / 1.02) ** 6)[2], 0.12, -1); bar(M, 'trim', 0.75, 0.2, 0.33, (x) => at.back(x, 0.27, 0.012)[2], 0.05, -1);
  for (const x of [0.42, 0.56, 0.7]) { const p = at.back(x, 0.735, -0.012); M.box('tail', 0.028, 0.15, 0.02, 0.008, p, [0, 0, 0], true); M.box('lens', 0.1, 0.18, 0.014, 0.006, [p[0], p[1], p[2] + 0.012], [0, 0, 0], true); }
  for (const x of [0.5, 0.63]) M.add('steel', new THREE.CylinderGeometry(0.045, 0.045, 0.22, 24, 1, true), [x, 0.2, -2.36], [Math.PI / 2, 0, 0], true), M.add('trim', new THREE.CylinderGeometry(0.04, 0.04, 0.02, 24), [x, 0.2, -2.42], [Math.PI / 2, 0, 0], true);
  // воздухозаборник на капоте
  M.box('black', 0.5, 0.13, 0.62, 0.05, [0, 1.03, 1.2], [0.06, 0, 0], false, (x, y, z) => [x * (1 + z * 0.25), y > 0 ? y * (0.55 + 0.75 * (z + 0.31)) : y, z]); M.box('trim', 0.44, 0.05, 0.02, 0.008, [0, 1.04, 1.512]);
  for (const x of [0.62]) M.add('steel', new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16), [x, 0.905, 1.98], [0, 0, 0], true);
  return { M, look: { z0: -2.45, len: 4.9, num: [0.47, 0.62, 200], head: [0.65, 0.6, 2.33], tail: [0.56, 0.735, -2.5], wing: [0.1, -0.52], duck: [0.05, -0.55], split: [-0.005, 0.0], lines: 'muscle' } };
}

// ---------- ралли: угловатый хэтчбек с раздутыми арками, квадратные фары, высокая крыша
function rally() {
  const M = new Mesher(), W = curve([-1.98, 1.02], [-1.3, 1.045], [0, 1.045], [1.4, 1.04], [2.16, 0.99]);
  const box = (z) => Math.max(...[FZ, RZ].map((c) => sm((0.7 - Math.abs(z - c)) / 0.17)));
  const at = shell(M, {
    front: 2.16, rear: -1.98, sill: 0.22, round: 0.04, bow: 0.05, bowR: 0.03, lean: -0.12, leanR: -0.1,
    shoulder: curve([-1.98, 0.93], [-0.5, 0.925], [1.0, 0.92], [1.75, 0.895], [2.16, 0.805]), top: curve([-1.98, 1.01], [0, 1.005], [1.05, 0.995], [1.75, 0.95], [2.16, 0.86]),
    edge: () => 0.065, crown: () => 0.018,
    side: (y, z) => W(z) + 0.095 * box(z) * sm((0.96 - y) / 0.1) - 0.045 * cl((y - 0.68) / 0.3) - 0.03 * cl((0.5 - y) / 0.3) - 0.01 * sm(1 - Math.abs(y - 0.7) / 0.07),
    lip: { mat: 'black', x: 0.022, out: 0.004, r: 0.03 }, nose: { w: 0.88, y0: 0.6, y1: 0.785, deep: 0.05 }, tail: { w: 0.9, y0: 0.7, y1: 0.88, deep: 0.04 },
    cabin: { f0: 1.06, f1: 0.4, r0: -1.93, r1: -1.6, w0: 0.965, w1: 0.8, roof: curve([-1.7, 1.42], [-0.6, 1.465], [0.4, 1.435]), rc: 0.03, arc: 0.02, arcF: 0.05, arcR: 0.02, taper: 0.03, bowR: 0.05, pillar: 0.08, glassTop: 0.9, seat: -0.25, sides: [[0, 0.03, 'paint'], [0.03, 0.46, 'glass'], [0.46, 0.5, 'black'], [0.5, 0.84, 'glass'], [0.84, 1, 'paint']] },
  });
  for (let i = 0; i < 4; i++) { const y = 0.63 + i * 0.041; bar(M, 'black', 0.4, y - 0.006, y + 0.006, (x) => at.front(x, y, -0.018)[2], 0.02, 1); }
  const sq = (p, w, h, t, mat) => { for (const [x, y, a, b] of [[0, h / 2, w, t], [0, -h / 2, w, t], [w / 2, 0, t, h + t], [-w / 2, 0, t, h + t]]) M.box(mat, a, b, 0.012, 0.005, [p[0] + x, p[1] + y, p[2]], [0, 0, 0], true); };
  for (const x of [0.53, 0.75]) { const p = at.front(x, 0.692, -0.012); M.box('lens', 0.195, 0.15, 0.03, 0.012, [p[0], p[1], p[2] - 0.012], [0, 0, 0], true); sq([p[0], p[1], p[2] + 0.006], 0.165, 0.12, 0.011, 'head'); }
  // бампер с воздухозаборником и противотуманками, люстра из четырёх фар на капоте не горит: только корпуса
  bar(M, 'paint', 1.035, 0.33, 0.53, (x) => at.front(x, 0.45, 0.11 - 0.05 * (Math.abs(x) / 1.03) ** 8)[2], 0.16, 1); bar(M, 'trim', 0.5, 0.37, 0.48, (x) => at.front(x, 0.45, 0.118)[2], 0.05, 1); bar(M, 'black', 1.0, 0.2, 0.325, (x) => at.front(x, 0.3, 0.075 - 0.05 * (Math.abs(x) / 1.0) ** 8)[2], 0.12, 1);
  for (const x of [0.72]) { const p = at.front(x, 0.43, 0.098); disc(M, 'black', p, 0.068, 0.04); ring(M, 'steel', [p[0], p[1], p[2] + 0.02], 0.062, 0.007); disc(M, 'lens', [p[0], p[1], p[2] + 0.016], 0.056, 0.012); }
  bar(M, 'paint', 1.045, 0.36, 0.58, (x) => at.back(x, 0.48, 0.1 - 0.05 * (Math.abs(x) / 1.04) ** 8)[2], 0.15, -1); bar(M, 'black', 0.95, 0.18, 0.355, (x) => at.back(x, 0.3, 0.05)[2], 0.1, -1);
  for (const x of [-0.45, -0.15, 0.15, 0.45]) M.box('black', 0.014, 0.13, 0.24, 0.005, [x, 0.2, -2.0]);
  { const p = at.back(0.69, 0.79, -0.004); M.box('lens', 0.36, 0.15, 0.024, 0.01, [p[0], p[1], p[2] + 0.014], [0, 0, 0], true); sq([p[0], p[1], p[2] - 0.002], 0.31, 0.1, 0.014, 'tail'); }
  for (const x of [0.6]) M.add('steel', new THREE.CylinderGeometry(0.06, 0.06, 0.2, 24, 1, true), [x, 0.22, -2.06], [Math.PI / 2, 0, 0]), M.add('trim', new THREE.CylinderGeometry(0.054, 0.054, 0.02, 24), [x, 0.22, -2.1], [Math.PI / 2, 0, 0]);
  // жабры на капоте, воздухозаборник на крыше, брызговики
  for (let i = 0; i < 5; i++) M.box('black', 0.3, 0.014, 0.045, 0.006, [0.42, 0.988 - i * 0.0055, 1.3 + i * 0.075], [0.4, 0, 0], true);
  M.box('black', 0.42, 0.09, 0.34, 0.035, [0, 1.475, 0.1], [0.04, 0, 0], false, (x, y, z) => [x, y > 0 ? y * (0.5 + (z + 0.17) * 1.8) : y, z]);
  for (const z of [FZ - 0.5, RZ - 0.5]) M.box('trim', 0.26, 0.2, 0.014, 0.005, [0.98, 0.21, z], [0.08, 0, 0], true);
  return { M, look: { z0: -2.12, len: 4.4, num: [0.47, 0.6, 215], head: [0.64, 0.69, 2.15], tail: [0.69, 0.79, -2.05], wing: [0.42, -0.3], duck: [0.46, -0.12], split: [0.01, -0.2], lines: 'rally' } };
}

export function buildBodies() {
  const P = (name, o) => new THREE.MeshPhysicalMaterial({ name, ...o });
  const mats = {
    paint: P('Paint 1', { color: 0x888888 }), black: P('Paint 2', { color: 0x0a0b0d }), glass: P('Glass', {}), trim: P('Trim', { color: 0x0b0c0e, roughness: 0.75, metalness: 0, side: THREE.DoubleSide }), seat: P('Interior', { color: 0x1c1f25, roughness: 0.85 }),
    steel: P('Steel', { color: 0xaab0b8, roughness: 0.22, metalness: 1 }), mirror: P('Mirror', { color: 0xffffff, roughness: 0.04, metalness: 1 }), lens: P('Lens', { color: 0x14171c, roughness: 0.08, metalness: 0.3, clearcoat: 1 }),
    head: P('Headlight', { color: 0xffffff }), tail: P('Brakelight', { color: 0x400000 }),
  };
  return [muscle, rally].map((f) => { const { M, look } = f(); const g = M.build(mats); g.userData = look; return g; });
}
