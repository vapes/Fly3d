import * as THREE from 'three';
import { trackAt, LAP, IN, OUT, APRON, R, HALF, LINE_X, TURN } from './track.js';
import { canvasTex, FONT } from './models.js';
import { mergeStatic } from './merge.js';
import { rng } from './game.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

// Лента вдоль трассы. prof(s) → [[lat, y-добавка, v], …] — поперечный профиль слева направо.
function strip(prof, mat, { s0 = 0, s1 = LAP, step = 3, tile = 20 } = {}) {
  const n = Math.ceil((s1 - s0) / step), pos = [], uv = [], idx = [], t = {};
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, p = prof(s);
    m = p.length;
    for (const [lat, dy, v, abs] of p) {
      trackAt(s, lat, t);
      pos.push(t.x, abs != null ? abs : t.y + dy, t.z); uv.push((s - s0) / tile, v);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = i * m + j; idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
  // порядок обхода: лента «сверху» видна, если профиль идёт от внутреннего края к наружному
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat);
  o.receiveShadow = true;
  return o;
}

export function createWorld({ low = false } = {}) {
  const root = new THREE.Group(), r = rng(12345), T = {};
  const add = (geo, mat, x, y, z, ry = 0, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---------- небо
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.);
        vec3 c = mix(vec3(.80,.90,.97), vec3(.10,.38,.78), pow(y, .55));
        vec2 p = v.xz / (y + .16) * 1.5;
        float q = n(p)*.5 + n(p*2.1)*.27 + n(p*4.3)*.15 + n(p*8.7)*.08;
        c = mix(c, vec3(1.), smoothstep(.5,.78,q) * smoothstep(.02,.2,y) * .85);
        c += vec3(1.,.85,.6) * pow(max(dot(v, normalize(vec3(-.55,.62,.45))),0.), 90.) * .6;
        gl_FragColor = vec4(c,1.);
      }`,
  }));
  sky.renderOrder = -1;
  root.add(sky);

  const st = new THREE.Group();      // всё неподвижное, потом склеивается по материалам
  root.add(st);

  // ---------- трава
  const grass = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#4f9a37'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5bab3f'; g.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,60,10' : '160,210,90'},${0.05 + r() * 0.1})`; g.fillRect(r() * w, r() * h, 2, 3); }
  }, { repeat: true });
  grass.repeat.set(75, 75);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.position.y = -0.06; ground.receiveShadow = true;
  root.add(ground);

  // ---------- полотно
  const asphalt = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#55585e'; g.fillRect(0, 0, w, h);
    // накатанная траектория и поперечные швы
    for (const [y, a, s] of [[0.68, 0.42, 0.14], [0.4, 0.26, 0.12]]) {
      const gr = g.createLinearGradient(0, (y - s) * h, 0, (y + s) * h);
      gr.addColorStop(0, 'rgba(18,18,22,0)'); gr.addColorStop(0.5, `rgba(18,18,22,${a})`); gr.addColorStop(1, 'rgba(18,18,22,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 16000; i++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${r() * 0.09})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {                                     // следы шин
      const x = r() * w * 0.5, y = (0.25 + r() * 0.6) * h, l = 120 + r() * 300;
      g.strokeStyle = `rgba(10,10,12,${0.15 + r() * 0.25})`; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 4, x + l, y - 16 + r() * 20); g.stroke();
    }
    g.fillStyle = 'rgba(20,20,24,.5)'; g.fillRect(0, h * 0.53, w, 2);
    g.fillStyle = '#ffd21f'; g.fillRect(0, h * 0.955, w, 7); g.fillRect(0, h * 0.983, w, 7);
    g.fillStyle = '#f2f2f2'; g.fillRect(0, h * 0.045, w, 6);
  }, { repeat: true });
  const road = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.88 });
  root.add(strip(() => [[IN, 0, 0], [-2, 0, 0.353], [4, 0, 0.706], [OUT, 0, 1]], road, { tile: 40 }));
  const apronM = std(0x7b7e83, { roughness: 0.95 });
  st.add(strip(() => [[APRON, 0, 0], [IN - 0.001, 0, 1]], apronM));

  // ---------- линия старта-финиша
  const chk = canvasTex(128, 512, (g, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 17; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect((i * w) / 4, (j * h) / 17, w / 4 + 1, h / 17 + 1); } });
  root.add(strip(() => [[IN, 0.02, 0], [OUT, 0.02, 1]], new THREE.MeshStandardMaterial({ map: chk, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), { s0: -1.6, s1: 1.6, step: 1.6, tile: 3.2 }));
  // разметка стартовых мест
  const lineM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const [s, l] of [[-7, -3.6], [-14, 2.4], [-21, -3.6]]) st.add(strip(() => [[l - 1.5, 0.02, 0], [l + 1.5, 0.02, 1]], lineM, { s0: s + 3, s1: s + 3.25, step: 0.3 }));

  // ---------- стена с рекламой, сетка, внешний откос
  const ads = [['ТУРБОКВАС', '#d3141d', '#fff'], ['ШИНЫ «ЁЖ»', '#ffd21f', '#111'], ['БОРЩ-КОЛА', '#7c1146', '#ffd9e8'], ['ОВАЛ', '#ffffff', '#0d4fd6'], ['РЕССОРА', '#0d4fd6', '#fff'], ['МАСЛО 5W', '#0f8a4b', '#fff'], ['ГАЙКА+', '#f26a14', '#fff'], ['3 КРУГА', '#ffffff', '#d3141d']];
  const adTex = canvasTex(4096, 64, (g, w, h) => {
    ads.forEach(([s, bg, fg], i) => {
      const x = (i * w) / 8;
      g.fillStyle = bg; g.fillRect(x, 0, w / 8 + 1, h);
      g.fillStyle = fg; g.font = `italic 700 50px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w / 16, h / 2 + 3);
    });
  }, { repeat: true });
  adTex.repeat.x = -1;                      // стена видна изнутри овала
  const wall = strip(() => [[OUT, -0.1, 0], [OUT, 1.25, 1]], new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.6, side: THREE.DoubleSide }), { tile: LAP / 9 });
  wall.castShadow = true; root.add(wall);
  st.add(strip(() => [[OUT, 1.25, 0], [OUT + 0.6, 1.0, 1]], std(0xf3f4f6)));
  const net = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(210,215,222,.75)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 64; i += 32) { g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); } g.stroke(); }, { repeat: true });
  net.repeat.set(2, 6);
  const fence = strip(() => [[OUT + 0.3, 1.1, 0], [OUT + 0.3, 4.4, 0.8], [OUT - 0.6, 5.2, 1]], new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }), { tile: 2 });
  fence.receiveShadow = false; root.add(fence);
  const bankOut = (s) => trackAt(s, OUT, T).y;
  st.add(strip((s) => [[OUT + 0.6, 1.0, 0], [OUT + 0.61, 0, 0.2, bankOut(s) - 0.3], [OUT + 4, 0, 0.5, bankOut(s) - 0.4], [OUT + 15, 0, 1, -0.1]], std(0x5a9a40, { side: THREE.DoubleSide })));
  // столбы сетки
  const nPost = Math.floor(LAP / 8);
  const posts = new THREE.InstancedMesh(box(0.14, 4.2, 0.14), std(0x9aa1aa, { metalness: 0.5, roughness: 0.4 }), nPost);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nPost; i++) { trackAt((i * LAP) / nPost, OUT + 0.35, T); posts.setMatrixAt(i, m4.makeTranslation(T.x, T.y + 3.2, T.z)); }
  root.add(posts);

  // ---------- трибуны
  const conc = std(0xc9ccd1), steel = std(0xe9edf2, { metalness: 0.3, roughness: 0.5 }), dark = std(0x2b3038);
  const crowd = [];
  const COLORS = ['#e8322d', '#1f6fff', '#ffc917', '#ffffff', '#f4f4f4', '#22262d', '#ff7a1a', '#2fae5b', '#d9488b'].map((c) => new THREE.Color(c));
  function stand(x0, x1, z, dir, rows, roof) {
    const base = 2.2, dz = 1.15, dy = 0.72, len = x1 - x0, cx = (x0 + x1) / 2;
    for (let k = 0; k < rows; k++) {
      const y = base + k * dy;
      add(box(len, dy + 0.35, dz + 0.02), conc, cx, y - dy / 2, z + dir * k * dz, 0, st);
      add(box(len, 0.1, 0.4), k % 4 < 2 ? std0 : std1, cx, y + 0.28, z + dir * (k * dz + 0.2), 0, st);
      for (let x = x0 + 0.5; x < x1 - 0.3; x += low ? 1.35 : 0.8) {
        if (((x - x0) % 27) < 1.4 || r() < 0.13) continue;
        crowd.push([x + r() * 0.2, y + 0.62, z + dir * (k * dz + 0.15)]);
      }
    }
    add(box(len, 2.4, 0.5), dark, cx, 1.0, z - dir * 0.7, 0, st);
    const back = z + dir * rows * dz, top = base + rows * dy;
    add(box(len, top + 1, 0.4), steel, cx, (top + 1) / 2, back, 0, st);
    if (roof) {
      const rf = add(box(len + 4, 0.35, rows * dz * 0.85), steel, cx, top + 6.4, z + dir * rows * dz * 0.62, 0, st); rf.rotation.x = dir * 0.07;
      add(box(len + 4, 1.1, 0.3), blue, cx, top + 6.1, z + dir * rows * dz * 0.19, 0, st);
      for (let x = x0; x <= x1 + 0.1; x += len / 8) add(box(0.4, 6.6, 0.4), steel, x, top + 3.4, back - dir * 0.8, 0, st);
    }
  }
  const std0 = std(0x1d63dd), std1 = std(0xd92a26), blue = std(0x1552c4);
  stand(-116, 116, R + 21, 1, low ? 13 : 17, true);
  stand(-70, 70, -(R + 21), -1, low ? 6 : 9, false);
  const cg = new THREE.CapsuleGeometry(0.21, 0.42, 1, 5);
  const people = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ roughness: 1 }), crowd.length);
  const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.15, 0), new THREE.MeshStandardMaterial({ color: 0xd9a57f, roughness: 1 }), low ? 0 : crowd.length);
  crowd.forEach(([x, y, z], i) => {
    people.setMatrixAt(i, m4.makeTranslation(x, y, z)); people.setColorAt(i, COLORS[Math.floor(r() * COLORS.length)]);
    if (!low) heads.setMatrixAt(i, m4.makeTranslation(x, y + 0.52, z));
  });
  root.add(people, heads);

  // вывеска на главной трибуне
  const sign = canvasTex(2048, 128, (g, w, h) => { g.fillStyle = '#1552c4'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `700 100px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★  БОЛЬШОЙ ОВАЛ  ★  АВТОДРОМ  ★', w / 2, h / 2 + 6); });
  const rows = low ? 13 : 17;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(64, 4), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6 }));
  sg.position.set(-30, 2.2 + rows * 0.72 + 7.6, R + 21 + rows * 1.15 * 0.19 - 0.4); sg.rotation.y = Math.PI; root.add(sg);

  // ---------- внутреннее поле: пит-лейн, боксы, газон с логотипом, пруд, автодома
  add(box(190, 0.06, 9), apronM, -6, 0.0, 41, 0, st);
  add(box(150, 0.8, 0.4), std(0xf3f4f6), -6, 0.4, 46.2, 0, st);
  const pitC = [0xd92a26, 0x1d63dd, 0xffc917, 0xf2f2f2];
  const pitM = pitC.map((c) => std(c));
  for (let i = 0; i < 12; i++) {
    const x = -76 + i * 12.4;
    add(box(11.6, 4.4, 9), steel, x, 2.2, 30, 0, st);
    add(box(9, 3.2, 0.3), dark, x, 1.7, 34.6, 0, st);
    add(box(11.8, 0.9, 9.6), pitM[i % 4], x, 4.7, 30, 0, st);
  }
  const logo = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.font = `italic 700 150px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 20; g.strokeStyle = '#1552c4'; g.lineJoin = 'round'; g.strokeText('БОЛЬШОЙ ОВАЛ', w / 2, h / 2 + 10); g.fillStyle = '#fff'; g.fillText('БОЛЬШОЙ ОВАЛ', w / 2, h / 2 + 10);
  });
  const lg = new THREE.Mesh(new THREE.PlaneGeometry(92, 23).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: logo, transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 }));
  lg.position.set(20, 0.03, -2); lg.receiveShadow = true; root.add(lg);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d6f9e, roughness: 0.25, metalness: 0, envMapIntensity: 0.5 }));
  pond.scale.set(34, 1, 13); pond.position.set(-30, 0.02, -34); root.add(pond);
  const shore = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), std(0xd8c795)); shore.scale.set(36, 1, 14.6); shore.position.set(-30, -0.01, -34); st.add(shore);
  for (let i = 0; i < (low ? 14 : 30); i++) {                       // автодома и палатки болельщиков
    const a = r() * 6.28, q = 18 + r() * 34, side = i % 2 ? 1 : -1;
    const x = side * (HALF + 6) + Math.cos(a) * q * 0.8, z = Math.sin(a) * q, ry = r() * 3;
    if (i % 3) { add(box(6.5, 2.6, 2.4), steel, x, 1.7, z, ry, st); add(box(6.55, 0.5, 2.45), pitM[i % 4], x, 1.5, z, ry, st); add(box(6.2, 0.6, 2.2), dark, x, 0.4, z, ry, st); }
    else add(new THREE.ConeGeometry(2.6, 2.6, 4), pitM[(i / 3) % 4 | 0], x, 1.3, z, ry, st);
  }

  // ---------- мачты освещения
  for (let i = 0; i < 12; i++) {
    trackAt((i + 0.5) * (LAP / 12), 0, T);
    const x = T.x - T.nx * 24, z = T.z - T.nz * 24, ry = Math.atan2(T.nx, T.nz);
    if (Math.abs(z - 41) < 8 && Math.abs(x) < 95) continue;
    add(new THREE.CylinderGeometry(0.22, 0.4, 24, 8), steel, x, 12, z, 0, st);
    add(box(5.2, 2.6, 0.4), dark, x, 24.6, z, ry, st);
    add(box(4.8, 2.2, 0.1), lampM, x + T.nx * 0.26, 24.6, z + T.nz * 0.26, ry, st);
  }

  // ---------- вышка с местами: живое табло
  const pyC = document.createElement('canvas'); pyC.width = 256; pyC.height = 1024;
  const pyT = new THREE.CanvasTexture(pyC); pyT.colorSpace = THREE.SRGBColorSpace;
  const pyM = new THREE.MeshBasicMaterial({ map: pyT, toneMapped: false });
  const py = new THREE.Mesh(box(6, 24, 6), [pyM, pyM, dark, dark, pyM, pyM]);
  py.position.set(LINE_X + 26, 15, 47); py.castShadow = true; root.add(py);
  add(box(3, 4, 3), steel, LINE_X + 26, 1.5, 47, 0, st);
  const pylon = {
    draw(lap, list) {
      const g = pyC.getContext('2d');
      g.fillStyle = '#0a0d12'; g.fillRect(0, 0, 256, 1024);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#1552c4'; g.fillRect(0, 0, 256, 120); g.fillStyle = '#fff'; g.font = `700 84px ${FONT}`; g.fillText('ОВАЛ', 128, 68);
      g.fillStyle = '#ffd21f'; g.font = `700 92px ${FONT}`; g.fillText(lap, 128, 190);
      list.forEach(({ css, ink, num, out }, i) => {
        const y = 260 + i * 250;
        g.globalAlpha = out ? 0.35 : 1;
        g.fillStyle = css; g.fillRect(12, y, 232, 230); g.fillStyle = ink; g.font = `700 200px ${FONT}`; g.fillText(num, 128, y + 128);
        g.globalAlpha = 1;
        if (out) { g.strokeStyle = '#ff3b30'; g.lineWidth = 18; g.beginPath(); g.moveTo(30, y + 20); g.lineTo(226, y + 210); g.moveTo(226, y + 20); g.lineTo(30, y + 210); g.stroke(); }
      });
      pyT.needsUpdate = true;
    },
  };

  // ---------- арка над стартом
  trackAt(0, OUT, T);
  const archZ0 = R + APRON - 2, archZ1 = R + OUT + 2;
  for (const z of [archZ0, archZ1]) add(box(0.8, 11, 0.8), steel, LINE_X, 5.5, z, 0, st);
  add(box(0.9, 0.9, archZ1 - archZ0), steel, LINE_X, 10.8, (archZ0 + archZ1) / 2, 0, st);
  const arT = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#d3141d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 32, j * 32, 32, 32); g.fillRect(w - 256 + i * 32, j * 32, 32, 32); }
    g.fillStyle = '#fff'; g.font = `italic 700 104px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ФИНИШ', w / 2, h / 2 + 6);
  });
  const arM = new THREE.MeshStandardMaterial({ map: arT, roughness: 0.6 });
  for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), arM); p.position.set(LINE_X + s * 0.5, 10.8, (archZ0 + archZ1) / 2); p.rotation.y = (s * Math.PI) / 2; root.add(p); }
  // стартовый светофор
  const lights = [];
  for (let i = 0; i < 3; i++) {
    add(box(0.7, 1.4, 1.4), dark, LINE_X, 8.6, R - 4 + i * 2, 0, st);
    const m = new THREE.MeshBasicMaterial({ color: 0x2a0b0b, toneMapped: false });
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), m);
    l.position.set(LINE_X - 0.35, 8.6, R - 4 + i * 2); l.scale.x = 0.4; root.add(l); lights.push(m);
  }

  // ---------- лес, холмы
  const treeN = low ? 220 : 520, spots = [];
  while (spots.length < treeN) {
    const a = r() * 6.28, q = 150 + r() * 190, x = Math.cos(a) * (q + 110), z = Math.sin(a) * q;
    if (Math.abs(x) < 150 && Math.abs(z) < 122) continue;
    spots.push([x, z, 0.8 + r() * 0.9]);
  }
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(4.2, 1), std(0xffffff, { roughness: 1, flatShading: true }), treeN);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.7, 5, 6), std(0x6b4a2f), treeN);
  const q4 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), col = new THREE.Color();
  spots.forEach(([x, z, k], i) => {
    q4.setFromAxisAngle(v1.set(0, 1, 0), r() * 6);
    crown.setMatrixAt(i, m4.compose(v1.set(x, 6.5 * k, z), q4, v2.set(k, k * (1.05 + r() * 0.4), k)));
    crown.setColorAt(i, col.setHSL(0.26 + r() * 0.07, 0.5, 0.2 + r() * 0.12));
    trunk.setMatrixAt(i, m4.compose(v1.set(x, 2 * k, z), q4, v2.set(k, k, k)));
  });
  crown.castShadow = false; root.add(crown, trunk);
  const hillM = [std(0x4f8f6a, { roughness: 1 }), std(0x6fa3a0, { roughness: 1 })];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.28 + r() * 0.1, q = 520 + r() * 160;
    const h = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, 6.29, 0, 1.6), hillM[i % 2]);
    h.scale.set(110 + r() * 70, 26 + r() * 44, 90 + r() * 50); h.position.set(Math.cos(a) * q, -4, Math.sin(a) * q); st.add(h);
  }

  // ---------- дирижабль
  const blimp = new THREE.Group();
  const bT = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = '#f5f6f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#d3141d'; g.fillRect(0, h * 0.62, w, h * 0.09); g.fillStyle = '#1552c4'; g.font = `italic 700 72px ${FONT}`; g.textAlign = 'center'; for (const x of [0.25, 0.75]) g.fillText('ТУРБОКВАС', w * x, h * 0.55); });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ map: bT, roughness: 0.5 })); hull.scale.set(15, 4.6, 4.6); blimp.add(hull);
  const bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(box(w, h, d), m); o.position.set(x, y, z); blimp.add(o); };
  bx(5, 1.3, 1.6, 1, -5, 0, dark); bx(4, 7.5, 0.3, -13, 0, 0, std1); bx(4, 0.3, 7.5, -13, 0, 0, std1);
  root.add(blimp);

  mergeStatic(st);
  root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.matrixAutoUpdate = o === hull || o.parent === blimp; o.updateMatrix(); } });
  return { root, pylon, blimp, lights, people, sky };
}
const lampM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 0.7 });
export { TURN };
