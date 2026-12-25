// Готовит model/goblin.glb из модели «Fictional supercar - V12 Goblin» (ollitei, CC BY 4.0, Sketchfab, архив glTF).
// Нужны те же пакеты, что и для car.mjs. node goblin.mjs <scene.gltf> <goblin.glb>
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, meshopt, textureCompress, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const src = await io.read(process.argv[2]), nodes = src.getRoot().listNodes(), node = (n) => nodes.find((x) => x.getName() === n);
const tex = (re) => src.getRoot().listTextures().find((t) => re.test(t.getURI())).getImage();
const px = async (re, ch) => sharp(tex(re)).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }).then((r) => ({ d: r.data, w: r.info.width, h: r.info.height }));
const [D, G, A] = await Promise.all([px(/body_diffuse/), px(/body_specular/), px(/body_occlusion/)]), { w, h } = D;

// Оси и посадка: нос вдоль +Z, верх +Y, арки точно над колёсами игры (оси 1.4857 и -1.314, радиус 0.384, кузов опущен на 0.055)
const yF = node('bone_suspension_FL').getTranslation()[1], yR = node('bone_suspension_BL').getTranslation()[1], K = (1.4857 + 1.314) / (yR - yF), dz = 1.4857 + yF * K, dy = 0.055 + 0.384 - 0.378 * K;
const place = (p, flip) => { const [x, y, z] = flip ? [-p[0], p[1], -p[2]] : p; return [x, (z + 0.73) * K + dy, dz - y * K]; };
const turn = (p, flip) => { const [x, y, z] = flip ? [-p[0], p[1], -p[2]] : p; return [x, z, -y]; };

// Текстуры блеска и отражения в формат «металл — шероховатость»; лампы отдельно
const col = Buffer.alloc(w * h * 3), orm = Buffer.alloc(w * h * 3), lamp = Buffer.alloc(w * h * 3);
const isPaint = (i) => G.d[i + 1] > 70 && G.d[i + 1] - G.d[i] > 20 && G.d[i + 1] - G.d[i + 2] > 20;
for (let k = 0; k < w * h; k++) {
  const i = k * 4, j = k * 3, metal = Math.min(G.d[i], G.d[i + 1], G.d[i + 2]) > 150 && Math.max(D.d[i], D.d[i + 1], D.d[i + 2]) < 215;
  for (let c = 0; c < 3; c++) col[j + c] = metal ? G.d[i + c] * 0.8 : D.d[i + c];
  orm[j] = A.d[i]; orm[j + 1] = Math.max(26, 255 - G.d[i + 3]); orm[j + 2] = metal ? 255 : 0;
  const l = Math.max(D.d[i], D.d[i + 1], D.d[i + 2]); lamp[j] = lamp[j + 1] = lamp[j + 2] = l;
}

const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), body = doc.createNode('Goblin'); scene.addChild(body);
const image = async (name, data) => doc.createTexture(name).setMimeType('image/png').setImage(new Uint8Array(await sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()));
const [tCol, tOrm, tLamp] = [await image('col', col), await image('orm', orm), await image('lamp', lamp)];
const M = {
  paint: doc.createMaterial('Paint 1').setOcclusionTexture(tOrm).setMetallicFactor(0.6).setRoughnessFactor(0.34),
  atlas: doc.createMaterial('Atlas').setBaseColorTexture(tCol).setOcclusionTexture(tOrm).setMetallicRoughnessTexture(tOrm).setDoubleSided(true),
  plate: doc.createMaterial('License').setBaseColorFactor([0.01, 0.01, 0.012, 1]).setMetallicFactor(0).setRoughnessFactor(0.5),
  head: doc.createMaterial('Headlight').setBaseColorFactor([0.1, 0.1, 0.11, 1]).setMetallicFactor(0).setRoughnessFactor(0.2).setEmissiveTexture(tLamp).setEmissiveFactor([1, 1, 1]),
  tail: doc.createMaterial('Brakelight').setBaseColorFactor([0.12, 0, 0, 1]).setMetallicFactor(0).setRoughnessFactor(0.2).setEmissiveTexture(tLamp).setEmissiveFactor([1, 1, 1]),
  glass: doc.createMaterial('Glass'), cover: doc.createMaterial('Cover'),
};
const stat = {};
function split(name, flip, pick) {
  const p = node(name).getMesh().listPrimitives()[0], P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0'), I = p.getIndices().getArray(), n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = T.getArray().slice(), lists = {};
  for (let i = 0; i < n; i++) { pos.set(place(P.getElement(i, []), flip), i * 3); nor.set(turn(N.getElement(i, []), flip), i * 3); }
  for (let t = 0; t < I.length; t += 3) {
    const f = [I[t], I[t + 1], I[t + 2]], m = (a, s, c) => (a[f[0] * s + c] + a[f[1] * s + c] + a[f[2] * s + c]) / 3, u = Math.min(w - 1, m(uv, 2, 0) * w | 0), v = Math.min(h - 1, m(uv, 2, 1) * h | 0);
    (lists[pick((v * w + u) * 4, m(pos, 3, 0), m(pos, 3, 1), m(pos, 3, 2))] ??= []).push(...f);
  }
  const mesh = doc.createMesh(), acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf); body.addChild(doc.createNode().setMesh(mesh));
  for (const [k, list] of Object.entries(lists)) {      // только свои вершины
    const map = new Map(), idx = list.map((i) => { if (!map.has(i)) map.set(i, map.size); return map.get(i); }), get = (a, s) => { const o = new Float32Array(map.size * s); for (const [i, j] of map) for (let c = 0; c < s; c++) o[j * s + c] = a[i * s + c]; return o; };
    mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc('VEC3', get(pos, 3))).setAttribute('NORMAL', acc('VEC3', get(nor, 3))).setAttribute('TEXCOORD_0', acc('VEC2', get(uv, 2))).setIndices(acc('SCALAR', new Uint32Array(idx))).setMaterial(M[k])); stat[k] = list.length / 3;
  }
}
split('car_body_car_body_0', true, (i, x, y, z) => {
  const s = Math.max(D.d[i], D.d[i + 1], D.d[i + 2]), lampish = Math.abs(G.d[i] - 242) < 3 && G.d[i + 1] === G.d[i];
  if (isPaint(i)) return 'paint';
  if (z < -2.05 && Math.abs(x) < 0.175 && y > 0.45 && y < 0.72) return 'plate';
  if (lampish && z > 1.9) return 'head';
  if (lampish && z < -1.7) return 'tail';
  return 'atlas';
});
split('car_glass_car_glass_0', false, (i, x, y, z) => (z > 1.6 || z < -1.6 ? 'cover' : 'glass'))      // cover — стёкла фар и фонарей;
await doc.transform(weld(), prune({ keepAttributes: false }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [2048, 1024], quality: 86 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(process.argv[3], doc);
console.log(stat, getBounds(scene), 'K', K.toFixed(4));
