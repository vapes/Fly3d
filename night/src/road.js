import * as THREE from 'three';

// Мокрый асфальт: зеркальный кадр сцены снизу, лужи, смаз рисунка дороги в движении
export function wetRoad(src, tex, U) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, color: src.color, normalMap: src.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.8, envMapIntensity: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { grain: { value: tex.asphalt } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRM; varying vec4 vR; varying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz; vR = uRM * vec4(vWp, 1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D grain, tRefl; uniform float uBlur; uniform mat4 uCar[3]; uniform vec3 uGlow[3]; varying vec4 vR; varying vec3 vWp; float wet, pud, under = 1., nearCar = 1.; vec3 glow = vec3(0.);
        float n2(vec2 p) { return texture2D(grain, p).r; }`)
      .replace('#include <map_fragment>', `
        // плотная тень под днищем и чёткое пятно под каждым колесом: без них машина «парит»
        for (int i = 0; i < 3; i++) { vec3 l = (uCar[i] * vec4(vWp, 1.)).xyz; if (abs(l.x) > 5. || abs(l.z) > 6.) continue;
          vec2 q = abs(l.xz - vec2(0., .1)) - vec2(.84, 1.9); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.), h = smoothstep(.0, .5, abs(l.y));
          under *= mix(mix(.05, 1., smoothstep(-.35, .22, d)), 1., h); nearCar = min(nearCar, smoothstep(-.1, 2.2, d));
          vec2 w = vec2(abs(l.x) - .98, min(abs(l.z - 1.485), abs(l.z + 1.314))); w = max(abs(w) - vec2(.1, .07), 0.) / vec2(.11, .2);
          under *= mix(mix(.02, 1., smoothstep(0., 1., length(w))), 1., h);
          glow += uGlow[i] * exp(-max(d, 0.) * 2.6) * (1. - h) * (.35 + .65 * smoothstep(-.7, .0, d)); }
        // лужи: крупный шум из той же карты зерна, сильно растянутой вдоль трассы
        float w1 = textureLod(grain, vWp.xz * vec2(.0035, .011), 1.).r, w2 = textureLod(grain, vWp.zx * vec2(.041, .017) + .37, 2.).r;
        float base = textureLod(grain, vec2(.5), 12.).r;
        pud = smoothstep(.0, .16, w1 * .6 + w2 * .4 - base * 1.03);
        wet = mix(.62, 1., pud);
        vec3 alb = vec3(0.); float gr = 0.;
        for (int i = 0; i < 8; i++) { float o = (float(i) / 7. - .5) * uBlur;
          
          #ifdef USE_MAP
            alb += texture2D(map, vMapUv + vec2(o / 40., 0.)).rgb;
          #else
            alb += vec3(1.);
          #endif
          gr += texture2D(grain, vNormalMapUv + vec2(o * .4, 0.)).r; }
        alb /= 8.; gr /= 8.;
        diffuseColor.rgb *= alb * (.06 + gr * 1.55) * mix(.8, .26, wet) * under;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.62, .4, gr), .1, pud);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = vec3(0.); for (int i = 0; i < 4; i++) mapN += texture2D(normalMap, vNormalMapUv + vec2((float(i) / 3. - .5) * uBlur * .4, 0.)).xyz * 2. - 1.;
        mapN /= 4.; mapN.xy *= normalScale * (1. - .93 * pud); normal = normalize(tbn * mapN);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight -= reflectedLight.directSpecular * .85;
        vec3 geoV = normalize(vViewPosition); float nv = clamp(dot(geoV, nonPerturbedNormal), 0., 1.);
        float F = .045 + .955 * pow(1. - nv, 5.), rr = mix(.34, .035, pud) * mix(.16, 1., nearCar);
        vec2 ru = vR.xy / vR.w + mapN.xy * vec2(.02, .05);
        float dist = length(vViewPosition), L = rr * 6.5;
        vec3 R = vec3(0.); float ws = 0.;
        // след блика на мокром асфальте вытянут к зрителю
        for (int i = -7; i <= 7; i++) { float q = float(i) / 7., k = exp(-q * q * 2.6); vec2 o = vec2(sin(float(i) * 2.4) * rr * .022, q * rr * .34);
          R += min(safe3(textureLod(tRefl, ru + o, L).rgb), vec3(60.)) * k; ws += k; }
        R /= ws;
        outgoingLight += R * F * mix(.7, 1., under) * mix(1.15, 1.35, pud);
        outgoingLight += glow * (alb * 1.4 + .06);
        #include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;');      // альфа 0 = полотно: его смаз делает этот материал
  };
  return m;
}

// Зеркальная камера относительно плоскости полотна под машиной
export class Mirror {
  constructor(low = false) {
    this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: low ? 0 : 2 });
    this.cam = new THREE.PerspectiveCamera(); this.M = new THREE.Matrix4();
    this.U = { tRefl: { value: this.rt.texture }, uRM: { value: this.M }, uBlur: { value: 0 }, uCar: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, uGlow: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] } };
  }
  render(renderer, scene, camera, point, normal, hide) {
    const c = this.cam, view = new THREE.Vector3(), cw = camera.position;
    const refl = (v) => v.addScaledVector(normal, -2 * v.dot(normal));
    view.subVectors(cw, point); c.position.copy(refl(view)).add(point);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(cw).sub(point); refl(look).add(point);
    c.up.set(0, 1, 0).applyQuaternion(camera.quaternion); refl(c.up);
    c.lookAt(look); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    this.M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // косая ближняя плоскость: всё, что ниже полотна, в отражение не попадает
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant + 0.02), e = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = au; hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}
