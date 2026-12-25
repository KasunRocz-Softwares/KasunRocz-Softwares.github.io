// Shared graphics for the flight: noise, painted textures, and the HDR camera pipeline
// (bloom, light shafts, motion blur, lens distortion, film tone curve).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

export const NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p * .3183099 + vec3(.1, .17, .13)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 11.3; a *= .5; } return s; }`;

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---- Textures painted once at start ---- */
function canvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return c;
}
function repeating(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Spacecraft plating: matching colour, height, roughness and lit-window maps.
export function plating(size = 1024) {
  const plates = [];
  const split = (x, y, w, h, d) => {
    if (d > 0 && (w > 60 || h > 60) && Math.random() < .93) {
      const k = rand(.32, .68);
      if (w > h) { split(x, y, w * k, h, d - 1); split(x + w * k, y, w * (1 - k), h, d - 1); }
      else { split(x, y, w, h * k, d - 1); split(x, y + h * k, w, h * (1 - k), d - 1); }
    } else plates.push([x, y, w, h, Math.random()]);
  };
  split(0, 0, size, size, 7);
  const speck = (g, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * size, Math.random() * size, rand(1, 3), rand(1, 3)); } };
  const map = canvas(size, size, (g) => {
    plates.forEach(([x, y, w, h, s]) => {
      const v = 176 + s * 50;
      g.fillStyle = `rgb(${v},${v + 2},${v + 6})`; g.fillRect(x, y, w, h);
      const grime = g.createLinearGradient(x, y, x, y + h);
      grime.addColorStop(0, 'rgba(30,26,22,.28)'); grime.addColorStop(.3, 'rgba(30,26,22,0)');
      g.fillStyle = grime; g.fillRect(x, y, w, h);
      if (s > .93) { g.fillStyle = 'rgba(28,32,40,.75)'; g.fillRect(x + 4, y + 4, w - 8, h - 8); }
    });
    g.strokeStyle = 'rgba(12,14,18,.75)'; g.lineWidth = 2;
    plates.forEach(([x, y, w, h]) => g.strokeRect(x, y, w, h));
    for (let i = 0; i < 90; i++) { // streaks left by heat and dust
      const x = Math.random() * size, y = Math.random() * size, l = rand(40, 200), s = g.createLinearGradient(x, y, x, y + l);
      s.addColorStop(0, 'rgba(24,18,14,.3)'); s.addColorStop(1, 'rgba(24,18,14,0)');
      g.fillStyle = s; g.fillRect(x, y, rand(2, 9), l);
    }
    speck(g, 5000, .1);
  });
  const bump = canvas(size, size, (g) => {
    plates.forEach(([x, y, w, h, s]) => {
      const v = 120 + s * 60;
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,.5)';
      if (w > 24 && h > 24) [[6, 6], [w - 8, 6], [6, h - 8], [w - 8, h - 8]].forEach(([a, b]) => g.fillRect(x + a, y + b, 3, 3));
      if (s > .8 && w > 40) for (let k = 10; k < h - 10; k += 9) g.fillRect(x + 10, y + k, w - 20, 4);
    });
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 3;
    plates.forEach(([x, y, w, h]) => g.strokeRect(x, y, w, h));
  });
  const rough = canvas(size, size, (g) => {
    plates.forEach(([x, y, w, h, s]) => { const v = 80 + ((s * 7) % 1) * 100; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, w, h); });
    speck(g, 9000, .25);
  });
  const windows = canvas(size, size, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    plates.forEach(([x, y, w, h, s]) => {
      if (s < .45) return;
      for (let a = x + 8; a < x + w - 8; a += 12) for (let b = y + 8; b < y + h - 8; b += 16) if (Math.random() < .3) { g.fillStyle = Math.random() < .75 ? '#ffe2b0' : '#a8d4ff'; g.fillRect(a, b, 5, 3); }
    });
  });
  return { map: repeating(map, true), bump: repeating(bump), rough: repeating(rough), windows: repeating(windows, true) };
}

// Seamless grain, for rock detail
export function grain(size = 256) {
  const layers = [4, 8, 16, 32, 64].map((n) => ({ n, v: Float32Array.from({ length: n * n }, Math.random) }));
  return repeating(canvas(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0, amp = .5;
      for (const { n, v } of layers) {
        const u = x / size * n, w = y / size * n, i = Math.floor(u), j = Math.floor(w), s = u - i, t = w - j;
        const at = (a, b) => v[(b % n) * n + (a % n)], a = s * s * (3 - 2 * s), b = t * t * (3 - 2 * t);
        sum += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
        amp *= .62;
      }
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = clamp(sum * 185, 0, 255); img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }));
}

/* ---- Camera pipeline ---- */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export function createCamera(renderer, tier) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const options = { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(4, 4, { ...options, depthBuffer: true, samples: tier === 'high' ? 4 : 0 });
  const mips = Array.from({ length: tier === 'low' ? 4 : 5 }, () => new THREE.WebGLRenderTarget(4, 4, options));
  const shafts = new THREE.WebGLRenderTarget(4, 4, options);
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
  const src = () => ({ t: { value: null }, px: { value: new THREE.Vector2() } });

  const down = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uCut;
    void main(){ vec4 q = (texture2D(t, vUv + px * vec2(-1,-1)) + texture2D(t, vUv + px * vec2(1,-1)) + texture2D(t, vUv + px * vec2(-1,1)) + texture2D(t, vUv + px)) * .25; vec3 c = q.rgb;
      c = clamp(c, 0., 24.); if (!(c.r + c.g + c.b >= 0.)) c = vec3(0.); float l = max(c.r, max(c.g, c.b)); c *= mix(1., smoothstep(.8, 2.2, l), uCut);
      gl_FragColor = vec4(c, clamp(q.a, 0., 1.)); }`, { ...src(), uCut: { value: 0 } });
  const up = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
    void main(){ vec3 c = texture2D(t, vUv).rgb * .25;
      for (int i = 0; i < 4; i++) { float s = i < 2 ? 1. : -1.; c += texture2D(t, vUv + px * (i == 0 || i == 2 ? vec2(s, 0) : vec2(0, s))).rgb * .125 + texture2D(t, vUv + px * (i == 0 || i == 2 ? vec2(s, s) : vec2(s, -s))).rgb * .0625; }
      gl_FragColor = vec4(c * .85, 1.); }`, src(), { blending: THREE.AdditiveBlending, transparent: true });
  // light shafts: bright pixels smeared away from the sun
  const rays = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 uSun; uniform float uPower;
    void main(){ vec2 d = (uSun - vUv) / 26. * .85, p = vUv + d * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453); vec3 c = vec3(0.); float w = 1.;
      for (int i = 0; i < 26; i++) { p += d; vec4 s = texture2D(t, p); c += min(s.rgb, vec3(3.)) * smoothstep(.5, 1., s.a) * w * step(0., p.x) * step(p.x, 1.) * step(0., p.y) * step(p.y, 1.); w *= .93; }
      gl_FragColor = vec4(c * uPower / 14., 1.); }`, { t: { value: null }, uSun: { value: new THREE.Vector2() }, uPower: { value: 0 } });
  const U = {
    t: { value: main.texture }, tGlow: { value: mips[0].texture }, tRays: { value: shafts.texture },
    uTime: { value: 0 }, uAspect: { value: 1 }, uBlur: { value: 0 }, uCentre: { value: new THREE.Vector2(.5, .5) },
    uWarp: { value: new THREE.Vector4(.5, .5, 0, 0) }, uFringe: { value: 0 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uHurt: { value: 0 }, uGrain: { value: .035 },
  };
  // the ship and cockpit write alpha 0, so motion blur leaves them sharp
  const finish = pass(`varying vec2 vUv; uniform sampler2D t, tGlow, tRays; uniform float uTime, uAspect, uBlur, uFringe, uHurt, uGrain; uniform vec2 uCentre; uniform vec4 uWarp, uFlash;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main(){
      vec2 uv = vUv;
      vec4 mine = texture2D(t, uv);
      if (uWarp.w > .001 && mine.a > .5) { // space bends around a portal
        vec2 d = (uv - uWarp.xy) * vec2(uAspect, 1.); float r = length(d) / max(uWarp.z, .001);
        float pull = exp(-pow((r - 1.) * 2.4, 2.)) * uWarp.w;
        float a = pull * .5; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a));
        uv = uWarp.xy + (m * d) * (1. - pull * .28) / vec2(uAspect, 1.);
      }
      vec2 off = uv - uCentre; float edge = smoothstep(.08, .75, length(off * vec2(uAspect, 1.)));
      vec4 base = texture2D(t, uv); vec3 c = base.rgb;
      if (mine.a > .5 && uBlur > .001) {
        float j = h(vUv + fract(uTime)); float w = 1.;
        for (int i = 1; i < ${tier === 'low' ? 5 : 13}; i++) { vec4 s = texture2D(t, uv - off * uBlur * edge * (float(i) - j) / ${tier === 'low' ? '5.' : '13.'}); float k = smoothstep(.93, 1., s.a); c += s.rgb * k; w += k; }
        c /= w;
      }
      vec2 f = (vUv - .5) * dot(vUv - .5, vUv - .5) * uFringe;
      if (mine.a > .5) { c.r = max(0., c.r + (min(texture2D(t, uv + f).r, 3.) - min(base.r, 3.)) * .4); c.b = max(0., c.b + (min(texture2D(t, uv - f).b, 3.) - min(base.b, 3.)) * .4); }
      c += texture2D(tGlow, vUv).rgb * .34 + texture2D(tRays, vUv).rgb * mix(.3, 1., clamp(mine.a, 0., 1.));
      c = film(c * 1.05);
      c = mix(c, c * c * (3. - 2. * c), .25);
      float v = length((vUv - .5) * vec2(1.05, 1.)); c *= 1. - smoothstep(.42, .95, v) * .75;
      c = mix(c, vec3(.75, .04, .02), uHurt * smoothstep(.25, .8, v) * .8);
      c = mix(c, uFlash.rgb, uFlash.a);
      c = pow(c, vec3(1. / 2.2)) + (h(vUv * 1.7 + fract(uTime * 1.3)) - .5) * uGrain;
      gl_FragColor = vec4(c, 1.);
    }`, U);

  const run = (material, target, clear = true) => { quad.material = material; renderer.setRenderTarget(target); if (clear) renderer.clear(); renderer.render(quad, flat); };
  return {
    main, U, sun: rays.uniforms,
    resize(w, h) {
      main.setSize(w, h);
      mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
      shafts.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
      U.uAspect.value = w / h;
    },
    develop() {
      mips.forEach((m, i) => {
        const from = i ? mips[i - 1] : main;
        down.uniforms.t.value = from.texture; down.uniforms.px.value.set(.5 / m.width, .5 / m.height); down.uniforms.uCut.value = i ? 0 : 1;
        run(down, m);
      });
      if (rays.uniforms.uPower.value > .001) { rays.uniforms.t.value = mips[1].texture; run(rays, shafts); } else { renderer.setRenderTarget(shafts); renderer.clear(); }
      for (let i = mips.length - 1; i > 0; i--) {
        up.uniforms.t.value = mips[i].texture; up.uniforms.px.value.set(1 / mips[i].width, 1 / mips[i].height);
        run(up, mips[i - 1], false);
      }
      run(finish, null);
    },
  };
}
