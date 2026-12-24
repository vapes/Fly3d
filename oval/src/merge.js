import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Склеивает неподвижные меши внутри root в один меш на материал (меньше отрисовок).
// keep — объекты, которые трогать нельзя (анимируемые части); их потомки тоже не трогаются.
export function mergeStatic(root, keep = new Set(), { castShadow = true, receiveShadow = true } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map();
  const remove = [];
  const visit = (obj) => {
    for (const child of [...obj.children]) {
      if (keep.has(child)) continue;
      if (child.isMesh) {
        const m = new THREE.Matrix4().multiplyMatrices(inv, child.matrixWorld);
        const g = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(m);
        const allowed = child.material.vertexColors ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'];
        for (const name of Object.keys(g.attributes)) if (!allowed.includes(name)) g.deleteAttribute(name);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!byMat.has(child.material)) byMat.set(child.material, []);
        byMat.get(child.material).push(g);
        remove.push(child);
      }
      visit(child);
    }
  };
  visit(root);
  for (const m of remove) m.parent.remove(m);
  const prune = (obj) => {
    for (const child of [...obj.children]) {
      if (keep.has(child) || !child.isGroup) continue;
      prune(child);
      if (child.children.length === 0) obj.remove(child);
    }
  };
  prune(root);
  const out = [];
  for (const [material, geos] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    root.add(mesh);
    out.push(mesh);
  }
  return out;
}
