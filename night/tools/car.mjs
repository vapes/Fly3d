// Готовит model/car.glb из модели «Car Concept» (KhronosGroup/glTF-Sample-Assets, Models/CarConcept/glTF).
// Нужны пакеты @gltf-transform/core, extensions, functions, meshoptimizer и sharp.
// node car.mjs <CarConcept.gltf> <car.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { join, prune, dedup, weld, meshopt, textureCompress, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(process.argv[2]), root = doc.getRoot(), scene = root.listScenes()[0];

// 1. Логотипы Khronos лицензия не покрывает: убираем текстуру с ними отовсюду
for (const t of root.listTextures()) if (/Khronos/i.test(t.getURI())) t.dispose();
root.listMaterials().forEach((m, i) => {
  if (!m.getEmissiveTexture() && !/light/i.test(m.getName())) m.setEmissiveFactor([0, 0, 0]);
  if (!m.getName()) m.setName('Trim');
});
// 2. Варианты окраски задаём в коде
for (const e of root.listExtensionsUsed()) if (e.extensionName === 'KHR_materials_variants') e.dispose();

// 3. Плоская структура: кузов и четыре колеса (вращаются), внутри — по одному мешу на материал
const groups = {}, nodes = root.listNodes().filter((n) => n.getMesh());
const G = (name, center) => (groups[name] ??= (() => { const g = doc.createNode(name).setTranslation(center); scene.addChild(g); return g; })());
const items = nodes.map((n) => {
  let w = null;
  for (let p = n; p; p = p.getParentNode()) if (/^Wheel(Front|Rear)[LR]$/.test(p.getName())) w = p;
  if (!w) return { n, m: n.getWorldMatrix() };
  // колёса в исходнике вывернуты: снимаем поворот узла, оставляя перевод Z-вверх → Y-вверх
  const c = w.getWorldTranslation(), A = w.getWorldMatrix(), B = n.getWorldMatrix(), m = new Array(16).fill(0); m[15] = 1;
  for (let k = 0; k < 4; k++) {
    const v = [0, 1, 2].map((i) => B[k * 4 + i] - (k === 3 ? c[i] : 0)), l = [0, 1, 2].map((j) => A[j * 4] * v[0] + A[j * 4 + 1] * v[1] + A[j * 4 + 2] * v[2]);
    m[k * 4] = l[0]; m[k * 4 + 1] = l[2]; m[k * 4 + 2] = -l[1];
  }
  for (let i = 0; i < 3; i++) m[12 + i] += c[i];
  return { n, m, w: /BrakePad/.test(n.getName()) ? null : { name: w.getName(), c } };
});
for (const { n, m, w } of items) {
  const g = w ? G(w.name, w.c) : G('Body', [0, 0, 0]), c = w ? w.c : [0, 0, 0];
  const node = doc.createNode().setMesh(n.getMesh()).setMatrix([...m.slice(0, 12), m[12] - c[0], m[13] - c[1], m[14] - c[2], 1]);
  n.setMesh(null); g.addChild(node);
}
for (const c of scene.listChildren()) if (!Object.values(groups).includes(c)) { scene.removeChild(c); }
for (const m of root.listMeshes()) m.setName('');
await doc.transform(prune(), dedup(), join({ keepMeshes: false, keepNamed: false }), weld(), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 88 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(process.argv[3], doc);
console.log(getBounds(scene));
for (const c of scene.listChildren()) console.log(c.getName(), c.getTranslation(), c.listChildren().map((x) => x.getMesh()?.listPrimitives().map((p) => p.getMaterial().getName())).flat().join(', '), c.getMesh()?.listPrimitives().map((p) => p.getMaterial().getName()).join(', '));
