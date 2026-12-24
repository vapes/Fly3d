import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SAFE } from './safe.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'precision highp float;' + SAFE + fragmentShader, defines, depthTest: false, depthWrite: false, toneMapped: false });
const RT = (o) => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

// Киношная обработка: смаз движения (мир, машины и колёса — каждый со своей скоростью), глубина резкости, свечение, плёнка
export function createPost(nCars, samples, low = false) {
  const main = RT({ depthBuffer: true, samples }); main.depthTexture = new THREE.DepthTexture(8, 8, THREE.FloatType);
  const vel = RT({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), a = RT(), b = RT();
  const M4 = () => Array.from({ length: nCars }, () => new THREE.Matrix4());
  const uv = {
    tD: { value: main.depthTexture }, iVP: { value: new THREE.Matrix4() }, pVP: { value: new THREE.Matrix4() }, near: { value: 0.1 }, far: { value: 1000 },
    inv: { value: M4() }, prev: { value: M4() }, wheels: { value: [] }, spin: { value: 0 }, roadP: { value: new THREE.Vector4() },
  };
  const velM = mat(uv, `
    precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform mat4 iVP, pVP, inv[N], prev[N]; uniform vec3 wheels[4]; uniform float spin, near, far; uniform vec4 roadP;
    void main() {
      float z = texture2D(tD, vUv).r; vec4 w = iVP * vec4(vUv * 2. - 1., z * 2. - 1., 1.); w /= w.w;
      float lin = near * far / (far - z * (far - near)), id = 0.; vec4 pw = w;
      for (int i = 0; i < N; i++) {
        vec3 l = (inv[i] * w).xyz;
        if (abs(l.x) < 1.3 && l.y > .012 && l.y < 1.5 && l.z > -2.15 && l.z < 2.62) {
          id = float(i) + 1.;
          for (int k = 0; k < 4; k++) { vec3 q = l - wheels[k]; if (abs(q.x) < .16 && length(q.yz) < .39) { float c = cos(spin), s = sin(spin); q.yz = mat2(c, s, -s, c) * q.yz; l = q + wheels[k]; id += .5; break; } }
          pw = prev[i] * vec4(l, 1.);
        }
      }
      vec4 p = pVP * pw; vec2 v = z >= 1. ? vec2(0.) : vUv - (p.xy / p.w * .5 + .5);
      // рисунок дороги смазывает её собственный материал: отражения и тени при этом остаются чёткими
      if (id == 0. && abs(dot(w.xyz, roadP.xyz) + roadP.w) < .05 && lin < 60.) { v = vec2(0.); id = .25; }
      gl_FragColor = vec4(clamp(safe1(v.x), -1., 1.), clamp(safe1(v.y), -1., 1.), id, clamp(safe1(lin), near, far));
    }`, { N: nCars });
  const mbM = mat({ t: { value: null }, tV: { value: vel.texture }, res: { value: new THREE.Vector2() } }, `
    precision highp float; varying vec2 vUv; uniform sampler2D t, tV; uniform vec2 res;
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    void main() {
      vec4 c = texture2D(tV, vUv); vec2 v = c.xy; float L = length(v * res);
      vec3 s = safe3(texture2D(t, vUv).rgb); if (L < .7) { gl_FragColor = vec4(s, 1.); return; }
      v *= min(1., res.y * .09 / L); float W = 1.; s = min(s, 40.); float j = ign(gl_FragCoord.xy) - .5;
      for (int i = 0; i < MB; i++) { vec2 u = vUv + v * ((float(i) + .5 + j) / float(MB) - .5); vec4 q = texture2D(tV, u);
        float k = abs(q.z - c.z) < .1 ? 1. : q.a > c.a + .3 && c.z < 1. ? .6 : 0.; s += min(safe3(texture2D(t, u).rgb), 40.) * k; W += k; }
      gl_FragColor = vec4(s / W, 1.);
    }`, { MB: low ? 10 : 24 });
  const dofM = mat({ t: { value: null }, tV: { value: vel.texture }, res: { value: new THREE.Vector2() }, focus: { value: 6 }, ap: { value: 1 } }, `
    precision highp float; varying vec2 vUv; uniform sampler2D t, tV; uniform vec2 res; uniform float focus, ap;
    float coc(float d) { float x = d - focus; x = sign(x) * max(0., abs(x) - 1.7); return clamp(x / d * ap, -1., 1.); }
    float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    void main() {
      float d = texture2D(tV, vUv).a, c = abs(coc(d)), R = res.y * .0125, W = 1.; vec3 s = texture2D(t, vUv).rgb; float j = ign(gl_FragCoord.xy) * .35;
      for (int i = 1; i < TAPS; i++) { float r = sqrt(float(i) / float(TAPS)), a = float(i) * 2.39996 + j; vec2 u = vUv + vec2(cos(a), sin(a)) * r * R / res;
        float e = texture2D(tV, u).a, k = abs(coc(e)); if (e > d) k = min(k, c); float w = smoothstep(r - .12, r + .02, k); s += min(texture2D(t, u).rgb, 60.) * w; W += w; }
      gl_FragColor = vec4(safe3(s / W), 1.);
    }`, { TAPS: low ? 28 : 72 });
  const outM = mat({ t: { value: null }, res: { value: new THREE.Vector2() }, time: { value: 0 }, exposure: { value: 1 } }, `
    precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 res; uniform float time, exposure;
    vec3 aces(vec3 c) { const mat3 A = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      c = A * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081); return clamp(B * c, 0., 1.); }
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main() {
      vec2 q = vUv - .5; float r2 = dot(q, q);
      vec3 c = vec3(texture2D(t, vUv - q * r2 * .005).r, texture2D(t, vUv).g, texture2D(t, vUv + q * r2 * .005).b);
      c = safe3(c) * exposure * (1. - r2 * 1.05); c = aces(c);
      float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(c, c * vec3(.9, 1., 1.14), (1. - smoothstep(0., .5, l)) * .6); c = mix(vec3(l), c, 1.1);
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
      gl_FragColor = vec4(c + (h(floor(vUv * res)) - .5) * .022, 1.);
    }`);
  const bloom = new UnrealBloomPass(new THREE.Vector2(8, 8), 0.2, 0.6, 1.3), fq = new FullScreenQuad();
  const draw = (r, m, to) => { fq.material = m; r.setRenderTarget(to); fq.render(r); };
  return {
    main, uv, dof: dofM.uniforms, out: outM.uniforms, bloom,
    setSize(w, h) { for (const t of [main, vel, a, b]) t.setSize(w, h); bloom.setSize(w, h); for (const m of [mbM, dofM, outM]) m.uniforms.res.value.set(w, h); },
    render(r) {
      draw(r, velM, vel);
      mbM.uniforms.t.value = main.texture; draw(r, mbM, a);
      dofM.uniforms.t.value = a.texture; draw(r, dofM, b);
      bloom.render(r, a, b, 0, false);
      outM.uniforms.t.value = b.texture; draw(r, outM, null);
    },
  };
}
