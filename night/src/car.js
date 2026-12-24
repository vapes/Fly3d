import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { canvasTex, FONT } from '../../oval/src/models.js';

export const WHEEL_R = 0.384;
export async function loadCar() {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('../model/car.glb', import.meta.url).href);
  return g.scene;
}

// ---------- раскраска: вид сбоку и сверху, накладывается проекцией в координатах машины
function sideTex(c, flip) {
  return canvasTex(2048, 512, (g, w, h) => {          // x: корма → нос (4.4 м), y: 0…1.2 м; для левого борта рисунок зеркальный, а надписи — нет
    g.clearRect(0, 0, w, h);
    const X = (x) => w * (flip ? 1 - x : x);
    g.save(); if (flip) { g.translate(w, 0); g.scale(-1, 1); }
    g.fillStyle = c.dark;                              // тёмный клин от кормы
    g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.44); g.lineTo(w * 0.29, h * 0.47); g.lineTo(w * 0.4, h); g.fill();
    g.fillStyle = c.light;
    for (const [a, b] of [[0.41, 0.014], [0.432, 0.006]]) { g.beginPath(); g.moveTo(w * (a - 0.11), h * 0.47); g.lineTo(w * (a - 0.11 + b), h * 0.47); g.lineTo(w * (a + b), h); g.lineTo(w * a, h); g.fill(); }
    g.restore();
    g.font = `italic 700 235px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = c.light; g.fillText(c.num, X(0.54), h * 0.6);
    g.font = `italic 700 52px ${FONT}`; g.fillText('ТУРБОКВАС', X(0.17), h * 0.6);
  });
}
function topTex(c) {
  return canvasTex(1024, 2048, (g, w, h) => {         // y: нос сверху
    g.clearRect(0, 0, w, h);
    g.fillStyle = c.light; g.fillRect(w * 0.655, 0, w * 0.045, h); g.fillRect(w * 0.715, 0, w * 0.014, h);
  });
}

function paint(src, c, S, T, nodeM, main) {
  const m = src.clone();
  m.color.set(main ? c.paint : 0x0a0b0d); m.metalness = main ? 0.55 : 0.2; m.roughness = main ? 0.36 : 0.32;
  m.clearcoat = 1; m.clearcoatRoughness = 0.035; m.envMapIntensity = 1; m.normalScale?.setScalar(0.22);
  if (!main) return m;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tS: { value: S[0] }, tL: { value: S[1] }, tT: { value: T }, uN: { value: nodeM } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uN; varying vec3 vC, vCN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = (uN * vec4(position, 1.)).xyz; vCN = mat3(uN) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tS, tL, tT; varying vec3 vC, vCN; float vDecal = 0.;')
      .replace('#include <map_fragment>', `
        vec3 cn = normalize(vCN);
        vec2 su = vec2((vC.z + 2.) / 4.4, vC.y / 1.2);
        vec4 ds = vC.x > 0. ? texture2D(tL, vec2(1. - su.x, su.y)) : texture2D(tS, su), dt = texture2D(tT, vec2(vC.x / 2.2 + .5, su.x));
        vec4 d = mix(dt, ds, smoothstep(.5, .62, abs(cn.x)));
        diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a); vDecal = d.a;`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - .75 * vDecal;');
  };
  m.customProgramCacheKey = () => 'night-paint';
  return m;
}

const carbonTex = canvasTex(64, 64, (g) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const u = (i + j) % 4 < 2; const gr = g.createLinearGradient(i * 16, j * 16, i * 16 + (u ? 16 : 0), j * 16 + (u ? 0 : 16)); gr.addColorStop(0, '#0c0d0f'); gr.addColorStop(0.5, '#2b2e33'); gr.addColorStop(1, '#0c0d0f'); g.fillStyle = gr; g.fillRect(i * 16, j * 16, 16, 16); }
}, { repeat: true });

// ---------- обвес: антикрыло на стойках и сплиттер
function kit() {
  const M = new THREE.MeshPhysicalMaterial({ map: carbonTex, roughness: 0.4, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06 });
  const g = new THREE.Group();
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, M); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const uv = (geo, k) => { const p = geo.attributes.position, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + p.getY(i)) * k, (p.getZ(i) + p.getY(i)) * k); return geo; };
  const foil = (chord, thick, camber, span) => {
    const sh = new THREE.Shape(), n = 18, y = (t, s) => -camber * Math.sin(Math.PI * t) + s * thick * (1.48 * Math.sqrt(t) - 0.63 * t - 1.76 * t * t + 1.42 * t ** 3 - 0.51 * t ** 4) * 2.4;
    for (let i = 0; i <= n; i++) { const t = (i / n) ** 1.5; sh[i ? 'lineTo' : 'moveTo'](t * chord, y(t, 1)); }
    for (let i = n; i > 0; i--) { const t = (i / n) ** 1.5; sh.lineTo(t * chord, y(t, -1)); }
    return uv(new THREE.ExtrudeGeometry(sh, { depth: span, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -span / 2).rotateY(Math.PI / 2), 9);
  };
  const w = add(foil(0.36, 0.035, 0.03, 1.86), 0, 1.3, -1.52); w.rotation.x = 0.13;
  const f = add(foil(0.13, 0.014, 0.012, 1.86), 0, 1.352, -1.875); f.rotation.x = 0.5;
  for (const k of [-1, 1]) {
    const e = new THREE.Shape(); e.moveTo(0, 0); e.lineTo(0.5, 0.03); e.lineTo(0.53, 0.25); e.lineTo(0.36, 0.26); e.lineTo(0.02, 0.15);
    add(uv(new THREE.ExtrudeGeometry(e, { depth: 0.012, bevelEnabled: false }).rotateY(Math.PI / 2), 9), k * 0.935 - 0.006, 1.15, -1.47);
    const p = new THREE.Shape(); p.moveTo(0, 0); p.lineTo(0.2, 0); p.quadraticCurveTo(0.2, 0.22, 0.3, 0.4); p.lineTo(0.17, 0.42); p.quadraticCurveTo(0.05, 0.25, 0, 0);
    add(uv(new THREE.ExtrudeGeometry(p, { depth: 0.018, bevelEnabled: false }).rotateY(Math.PI / 2), 9), k * 0.48, 0.9, -1.4);
  }
  const s = new THREE.Shape(); s.moveTo(-0.98, 0); s.quadraticCurveTo(-0.86, 0.5, -0.4, 0.62); s.lineTo(0.4, 0.62); s.quadraticCurveTo(0.86, 0.5, 0.98, 0); s.lineTo(-0.98, 0);
  add(uv(new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false }).rotateX(Math.PI / 2), 9), 0, 0.135, 1.9);
  return g;
}

export function createCar(model, c) {
  const group = new THREE.Group(), src = model.clone(true), wheels = [], S = [sideTex(c), sideTex(c, true)], T = topTex(c), cache = new Map();
  group.add(src, kit()); src.updateMatrixWorld(true);
  const mat = (m, o) => {
    if (/^Paint/.test(m.name)) return paint(m, c, S, T, o.matrixWorld.clone(), /^Paint 1/.test(m.name));
    if (cache.has(m)) return cache.get(m);
    let r = m.clone(); const n = m.name;
    if (n === 'Glass') r = new THREE.MeshPhysicalMaterial({ color: 0x05080c, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.6, envMapIntensity: 1.3, specularIntensity: 1, side: THREE.DoubleSide, depthWrite: false });
    else if (n === 'Headlight') { r.emissive.set(0xdfeaff); r.emissiveIntensity = 55; }
    else if (n === 'Brakelight') { r.emissive.set(0xff0a04); r.emissiveIntensity = 16; }
    else if (n === 'Signallight') r.emissiveIntensity = 0.4;
    else if (n === 'Rim1') { r.color.set(c.rim); r.metalness = 0.9; r.roughness = 0.24; }
    else if (n === 'Rim2') { r.color.set(0xb9bfc8); r.roughness = 0.14; }
    else if (n === 'License') { r.color.set(0x111317); r.map = null; }
    else if (/Interior 3/.test(n)) r.color.set(c.paint).multiplyScalar(0.5);
    cache.set(m, r); return r;
  };
  src.traverse((o) => { if (!o.isMesh) return; o.material = mat(o.material, o); o.castShadow = o.material.transparent !== true; o.receiveShadow = true; });
  for (const n of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) wheels.push(src.getObjectByName(n));
  return { group, wheels, mats: [...cache.values()] };
}
