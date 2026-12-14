import * as THREE from 'three';
import { mergeStatic } from './merge.js';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, flatShading: true, ...extra });

function shadowAll(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

// ---------- Корабль-площадка ----------

// ---------- Бонус ----------
export function makeLabelTexture(text, color, size = 256) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size / 2;
  const ctx = c.getContext('2d');
  ctx.font = `900 ${size * 0.3}px "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.045;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(text, size / 2, size / 4);
  ctx.fillStyle = color;
  ctx.fillText(text, size / 2, size / 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Геометрия, материалы и текстуры подписей общие для всех колец (колец за раунд много).
const bonusCache = { geo: null, mat: {}, label: {} };
function bonusShared(isMul, text) {
  if (!bonusCache.geo) bonusCache.geo = { ring: new THREE.TorusGeometry(2.6, 0.3, 10, 32), core: new THREE.CircleGeometry(2.35, 32) };
  const key = isMul ? 'mul' : 'add';
  const color = isMul ? 0xffc23d : 0x37e6a0;
  bonusCache.mat[key] ??= {
    ring: new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4 }),
    core: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
  };
  bonusCache.label[text] ??= new THREE.SpriteMaterial({ map: makeLabelTexture(text, isMul ? '#ffd76a' : '#7dffc6'), depthWrite: false });
  return { geo: bonusCache.geo, mat: bonusCache.mat[key], label: bonusCache.label[text] };
}

export function createBonus(ev, { lod = 'high' } = {}) {
  const g = new THREE.Group();
  const isMul = ev.kind === 'mul';
  const text = isMul ? `x${ev.value}` : `+${ev.value}`;
  const sh = bonusShared(isMul, text);

  const ring = new THREE.Mesh(sh.geo.ring, sh.mat.ring);
  ring.rotation.y = Math.PI / 2;
  g.add(ring);

  // на телефонах без полупрозрачной заливки: на одно обращение к видеокарте меньше на кольцо
  const core = new THREE.Mesh(sh.geo.core, sh.mat.core);
  core.rotation.y = Math.PI / 2;
  core.visible = lod !== 'low';
  g.add(core);

  const label = new THREE.Sprite(sh.label);
  label.scale.set(5, 2.5, 1);
  label.position.y = 4.2;
  g.add(label);

  g.userData = { ring, core, label };
  return g;
}

// ---------- Ракета ----------
export function createRocket() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 8), std(0xeeeeee));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), std(0xd8342c));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 1.75;
  g.add(tip);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.9), std(0xd8342c));
    const h = new THREE.Group();
    h.rotation.x = (i * Math.PI) / 2;
    f.position.set(-1.0, 0, 0.5);
    h.add(f);
    g.add(h);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 1.6, 8),
    new THREE.MeshBasicMaterial({ color: 0xffa531, transparent: true, opacity: 0.9 })
  );
  flame.rotation.z = Math.PI / 2;
  flame.position.x = -2.1;
  g.add(flame);
  g.userData.flame = flame;
  return shadowAll(g);
}

// ---------- Облако ----------
export function createCloud(r, detail = 2) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb8c8d8, emissiveIntensity: 0.55, roughness: 1, transparent: true, opacity: 0.95 });
  const n = 4 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const s = 2 + r() * 3.5;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, detail), mat);
    m.position.set(i * 2.8 - n * 1.4 + r() * 1.5, r() * 1.8, (r() - 0.5) * 3);
    g.add(m);
  }
  mergeStatic(g, new Set(), { castShadow: false, receiveShadow: false }); // одно облако — одна отрисовка
  return g;
}
