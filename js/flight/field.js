// Everything within reach: asteroids and wreckage, energy fragments, hazards, stations, derelicts,
// portals, hyperspace, dust and sparks. Pools are recycled ahead of the ship as it flies.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { NOISE, rand, clamp } from './gfx.js';
import { STAGES } from './sectors.js';

export const DEPTH = 1900; // how far ahead things appear
const pose = new THREE.Object3D(), tmp = new THREE.Color(), v3 = new THREE.Vector3();
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

/* ---- Rocks: a sphere pushed about by noise and craters ---- */
const table = Float32Array.from({ length: 4096 }, Math.random);
const cell = (x, y, z) => table[(x * 73 + y * 179 + z * 283) & 4095];
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t) => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j), w = s(z - k), m = (a, b, t) => a + (b - a) * t;
  return m(m(m(cell(i, j, k), cell(i + 1, j, k), u), m(cell(i, j + 1, k), cell(i + 1, j + 1, k), u), v), m(m(cell(i, j, k + 1), cell(i + 1, j, k + 1), u), m(cell(i, j + 1, k + 1), cell(i + 1, j + 1, k + 1), u), v), w);
}
function rock(seed, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal;
  const pits = Array.from({ length: 9 }, () => ({ d: new THREE.Vector3().randomDirection(), r: rand(.16, .5) }));
  const long = [rand(.75, 1.25), rand(.7, 1), rand(.75, 1.2)];
  const at = (d, out) => {
    const x = d.x + seed, y = d.y + seed * 2, z = d.z - seed;
    let h = .62 + noise(x * 1.5, y * 1.5, z * 1.5) * .5 + noise(x * 3.7, y * 3.7, z * 3.7) * .2 + Math.abs(noise(x * 8, y * 8, z * 8) - .5) * .12 + noise(x * 17, y * 17, z * 17) * .03;
    for (const c of pits) { const q = c.d.distanceTo(d) / c.r; if (q < 1.3) h -= q < 1 ? (1 - q * q) * c.r * .34 - .02 : (1.3 - q) * -.06; }
    return out.set(d.x * long[0], d.y * long[1], d.z * long[2]).multiplyScalar(h);
  };
  const d = new THREE.Vector3(), e = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    t.set(Math.abs(d.y) < .9 ? 0 : 1, Math.abs(d.y) < .9 ? 1 : 0, 0).cross(d).normalize(); u.crossVectors(d, t);
    at(d, a); at(e.copy(d).addScaledVector(t, .03).normalize(), b); at(e.copy(d).addScaledVector(u, .03).normalize(), c);
    p.setXYZ(i, a.x, a.y, a.z);
    b.sub(a).cross(c.sub(a)).normalize(); if (b.dot(d) < 0) b.negate();
    n.setXYZ(i, b.x, b.y, b.z);
  }
  return g;
}
function shard(seed) { // a cluster of six-sided spires
  const all = [], m = new THREE.Matrix4(), o = new THREE.Object3D();
  for (let i = 0; i < 5; i++) {
    const h = i ? rand(.5, 1.1) : 1.7, r = i ? rand(.1, .2) : .28;
    o.position.set(0, 0, 0); o.rotation.set(i ? rand(-.9, .9) : 0, seed, i ? rand(-.9, .9) : 0); o.updateMatrix(); m.copy(o.matrix);
    [new THREE.CylinderGeometry(r, r * .7, h, 6, 1, true).translate(0, h / 2 - .5, 0), new THREE.ConeGeometry(r, r * 1.7, 6, 1, true).translate(0, h - .5 + r * .85, 0), new THREE.ConeGeometry(r * .7, r, 6, 1, true).rotateX(Math.PI).translate(0, -.5 - r * .5, 0)]
      .forEach((g) => all.push(...g.toNonIndexed().applyMatrix4(m).attributes.position.array));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3)); g.computeVertexNormals(); return g;
}
function scrap(seed) { // a torn hull plate
  const g = new THREE.BoxGeometry(1.7, .16, 1.2, 7, 1, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), torn = Math.abs(x) > .7 || Math.abs(z) > .5 ? noise(x * 6 + seed, z * 6, seed * 3) * .5 : 0;
    p.setXYZ(i, x * (1 - torn), p.getY(i) + Math.sin(x * 1.7 + seed) * .22 + z * z * .3 * Math.cos(seed * 4), z * (1 - torn));
  }
  g.computeVertexNormals(); return g;
}

export function createField({ scene, tex, tier, uTime }) {
  const few = { high: 1, medium: .65, low: .4 }[tier];
  const fine = tier === 'high' ? 11 : tier === 'medium' ? 7 : 5;

  /* stone: grain projected from three sides, so there are no seams at any size */
  const stone = (color, extra, tone) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .95, metalness: .04, envMapIntensity: .5, ...extra });
    m.onBeforeCompile = (s) => {
      s.uniforms.tGrain = { value: tex.grain };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vO, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; vON = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vO, vON; uniform sampler2D tGrain;
        float grainAt(float k){ vec3 w = pow(abs(normalize(vON)), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = vO * k; return texture2D(tGrain, q.yz).r * w.x + texture2D(tGrain, q.zx).r * w.y + texture2D(tGrain, q.xy).r * w.z; }`)
        .replace('#include <map_fragment>', `float gA = grainAt(.55), gB = grainAt(2.1); diffuseColor.rgb *= ${tone};`)
        .replace('#include <normal_fragment_maps>', `{ float hh = gA * .7 + gB * .35; vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          float scale = length(sx) * 6.; vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2) * scale; normal = normalize(abs(det) * normal + clamp(gr, -abs(det) * 1.4, abs(det) * 1.4)); }`);
    };
    m.customProgramCacheKey = () => 'stone' + tone;
    return m;
  };
  // crystal: mirror faces, with light gathering at the edges and glowing from inside
  function gemstone() {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x8d6cf0, roughness: .06, metalness: .35, clearcoat: 1, envMapIntensity: 2.6, emissive: 0x3a1c96 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vO; ${NOISE}`).replace('#include <emissivemap_fragment>', 'float inner = noise(vO * 7. + normal * 2.); totalEmissiveRadiance *= .15 + pow(inner, 3.) * 3.4 + 2.2 * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);');
    };
    m.customProgramCacheKey = () => 'gemstone';
    return m;
  }
  const shapes = [1, 2, 3].map((s) => rock(s * 7.3, fine));
  const STYLES = {
    rock: { geo: shapes, mat: stone(0x8f8479, {}, '(.35 + gA * .75) * (.6 + gB * .6)') },
    ice: { geo: shapes, mat: stone(0xb9dcf2, { roughness: .34, metalness: .08, envMapIntensity: 1.3 }, 'mix(vec3(.28,.45,.6), vec3(1.05), gA * .7 + gB * .4)') },
    crystal: { geo: [1, 2, 3].map(shard), mat: gemstone() },
    metal: { geo: [1, 2, 3].map(scrap), mat: new THREE.MeshStandardMaterial({ color: 0x9a938c, map: tex.map, bumpMap: tex.bump, bumpScale: 1.5, roughnessMap: tex.rough, metalness: .85, roughness: .8 }) },
  };

  // Things that drift: near ones can hit the ship, far ones only give scale
  function drift(count, near) {
    count = Math.round(count * few);
    const meshes = shapes.map((g) => { const m = new THREE.InstancedMesh(g, STYLES.rock.mat, Math.ceil(count / 3)); m.frustumCulled = false; m.castShadow = near; m.receiveShadow = true; scene.add(m); return m; });
    const items = Array.from({ length: count }, (_, i) => ({ mesh: meshes[i % 3], slot: Math.floor(i / 3), on: false, x: 0, y: 0, z: 0, r: 1, vx: 0, vy: 0, a: 0, b: 0, sa: 0, sb: 0, hp: 1, wait: 0, stretch: 1 }));
    return { meshes, items };
  }
  const near = drift(92, true), far = drift(140, false);
  let style = 'rock', swirl = 0, density = 1;

  let span = 1; // length of this sector
  const landed = (z) => -z > span * STAGES.surface - 500 && -z < span * STAGES.deep + 150;
  function placeNear(o, z, ship, eager) {
    const aimed = Math.random() < eager, a = rand(0, 6.283), d = aimed ? rand(0, 46) : rand(40, 330);
    const t = (ship.z - z) / Math.max(120, ship.speed);
    Object.assign(o, { on: true, z, x: (aimed ? clamp(ship.x + ship.vx * t * .35, -90, 90) : 0) + Math.cos(a) * d, y: (aimed ? clamp(ship.y + ship.vy * t * .35, -70, 70) : 0) + Math.sin(a) * d, r: aimed ? rand(4, 12) : rand(5, 30) * (d > 160 ? 1.4 : 1), vx: rand(-5, 5) - Math.sin(a) * swirl, vy: rand(-5, 5) + Math.cos(a) * swirl, a: rand(0, 6), b: rand(0, 6), sa: rand(-.7, .7), sb: rand(-.7, .7) });
    if (landed(z)) { o.on = false; o.wait = .2; return; } // nothing drifts over the ground
    if (!aimed && -z > span * STAGES.orbit && -z < span * (STAGES.deep + .05)) o.y = Math.abs(o.y) * .85 + 16; // low orbit: keep the ground in view
    o.hp = o.r > 14 ? 4 : o.r > 8 ? 2 : 1;
    o.passed = false;
  }
  function write(o, ship) {
    const s = o.on ? o.r * clamp((o.z0 ?? 0) + (ship.z - o.z < DEPTH - 260 ? 1 : (DEPTH - (ship.z - o.z)) / 260), 0, 1) : 0;
    pose.position.set(o.x, o.y, o.z); pose.rotation.set(o.a, o.b, 0); pose.scale.setScalar(Math.max(s, 0)); pose.updateMatrix(); o.mesh.setMatrixAt(o.slot, pose.matrix);
  }

  /* energy fragments */
  const gems = Array.from({ length: 70 }, () => ({ on: false, x: 0, y: 0, z: 0, a: 0, heal: false }));
  const gemMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), gems.length);
  gemMesh.frustumCulled = false; scene.add(gemMesh);
  gems.forEach((_, i) => gemMesh.setColorAt(i, tmp.set(1, 1, 1)));

  /* sparks, embers and halos share one buffer that is refilled every frame */
  const MAX = Math.round(1800 * few), gp = new Float32Array(MAX * 3), gc = new Float32Array(MAX * 3), gs = new Float32Array(MAX);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3)); glowGeo.setAttribute('tint', new THREE.BufferAttribute(gc, 3)); glowGeo.setAttribute('size', new THREE.BufferAttribute(gs, 1));
  const uPx = { value: 600 };
  const glows = new THREE.Points(glowGeo, new THREE.ShaderMaterial({
    ...additive, uniforms: { uPx },
    vertexShader: 'attribute vec3 tint; attribute float size; uniform float uPx; varying vec3 c; void main(){ c = tint; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = min(size * uPx / max(-m.z, .1), 700.); if (m.z > -.5) gl_PointSize = 0.; }',
    fragmentShader: 'varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(c * (exp(-r * r * 9.) + .22 * exp(-r * 4.) * (1. - r)), 1.); }',
  }));
  glows.frustumCulled = false; scene.add(glows);
  let used = 0;
  const glow = (x, y, z, size, c, k) => { if (used >= MAX) return; gp[used * 3] = x; gp[used * 3 + 1] = y; gp[used * 3 + 2] = z; gc[used * 3] = c.r * k; gc[used * 3 + 1] = c.g * k; gc[used * 3 + 2] = c.b * k; gs[used++] = size; };
  const sparks = Array.from({ length: Math.round(700 * few) }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, fade: 1, k: 1, c: new THREE.Color() }));
  let nextSpark = 0;
  function burst(x, y, z, c, count, speed, size, drag = 0, k = 4) {
    for (let i = 0; i < count * few; i++) {
      const s = sparks[nextSpark = (nextSpark + 1) % sparks.length]; v3.randomDirection().multiplyScalar(speed * Math.pow(Math.random(), .6));
      Object.assign(s, { life: 1, x, y, z, vx: v3.x, vy: v3.y, vz: v3.z + drag, size: size * rand(.4, 1.3), fade: rand(.6, 1.7), k }); s.c.copy(c);
    }
  }

  /* fragments thrown off when something breaks */
  const chips = Array.from({ length: Math.round(110 * few) }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, a: 0, s: 1 }));
  const chipMesh = new THREE.InstancedMesh(rock(4, 2), STYLES.rock.mat, chips.length); chipMesh.frustumCulled = false; scene.add(chipMesh);
  let nextChip = 0;
  function shatter(o) {
    for (let i = 0; i < 12 * few; i++) {
      const c = chips[nextChip = (nextChip + 1) % chips.length]; v3.randomDirection();
      Object.assign(c, { life: 1, x: o.x + v3.x * o.r * .5, y: o.y + v3.y * o.r * .5, z: o.z + v3.z * o.r * .5, vx: v3.x * rand(20, 70), vy: v3.y * rand(20, 70), vz: v3.z * rand(20, 60), r: o.r * rand(.1, .32), a: rand(0, 6), s: rand(-6, 6) });
    }
  }

  /* gunfire */
  const bolts = Array.from({ length: 24 }, () => ({ on: false, x: 0, y: 0, z: 0, d: new THREE.Vector3(), far: 0 }));
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const boltMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .16, 16, 6).rotateX(Math.PI / 2), boltMat, bolts.length); boltMesh.frustumCulled = false; scene.add(boltMesh);

  /* hunter mines */
  const mines = Array.from({ length: 10 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, a: 0, r: 5 }));
  const mineMat = new THREE.MeshStandardMaterial({ color: 0x4a4440, metalness: .9, roughness: .5, map: tex.map, bumpMap: tex.bump }), hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, .9, .3) });
  const mineParts = [new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3, 1), mineMat, 10), new THREE.InstancedMesh(new THREE.TorusGeometry(3.15, .28, 8, 32), hot, 10), new THREE.InstancedMesh(new THREE.CylinderGeometry(.1, .5, 11, 6), mineMat, 10), new THREE.InstancedMesh(new THREE.CylinderGeometry(.1, .5, 11, 6).rotateZ(Math.PI / 2), mineMat, 10)];
  mineParts.forEach((m) => { m.frustumCulled = false; scene.add(m); });

  /* energy barriers: one sheet of light across the lane, with a way through */
  const KIND = { pulse: 0, laser: 1, arc: 2 };
  const barriers = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.ShaderMaterial({
      ...additive, side: THREE.DoubleSide,
      uniforms: { uTime, uKind: { value: 0 }, uHole: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uP: { value: Array.from({ length: 5 }, () => new THREE.Vector2()) }, uColor: { value: new THREE.Color() }, uIn: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform float uTime, uKind, uTurn, uIn; uniform vec3 uHole, uColor; uniform vec2 uP[5]; ${NOISE}
        float seg(vec2 q, vec2 a, vec2 b){ vec2 d = b - a; float t = clamp(dot(q - a, d) / dot(d, d), 0., 1.); vec2 m = a + d * t; float w = sin(t * 3.14159); m += (vec2(noise(vec3(m * .09, uTime * 7.)), noise(vec3(m * .09 + 40., uTime * 7.))) - .5) * 26. * w; return length(q - m); }
        void main(){ float r = length(p), k = 0.; float edge = smoothstep(208., 120., r);
          if (uKind < .5) { float d = length(p - uHole.xy) - uHole.z; if (d < -2.5) discard;
            float n = noise(vec3(p * .05, uTime * 1.4)); k = (.06 + .22 * pow(.5 + .5 * sin(r * .22 - uTime * 9.), 6.) + .3 * pow(n, 4.)) * edge + 2.6 * exp(-abs(d) * .55) + .5 * exp(-abs(d) * .09); }
          else if (uKind < 1.5) { for (int i = 0; i < 2; i++) { float a = uTurn + float(i) * 1.5708; float d = abs(dot(p, vec2(-sin(a), cos(a)))); k += (3.4 * exp(-d * .9) + .35 * exp(-d * .09)) * edge; } k += 2. * exp(-r * .12); }
          else { for (int i = 0; i < 4; i++) { float d = seg(p, uP[i], uP[i + 1]); k += 3. * exp(-d * .8) + .3 * exp(-d * .07); } k *= .75 + .5 * noise(vec3(uTime * 22.)); }
          gl_FragColor = vec4(mix(uColor, vec3(1.), clamp(k * .16, 0., .7)) * k * uIn * 1.6, 1.); }` }));
    m.visible = false; m.frustumCulled = false; scene.add(m);
    return { on: false, z: 0, kind: 0, mesh: m, turn: 0, spin: 1, hole: m.material.uniforms.uHole.value, p: m.material.uniforms.uP.value, hit: false };
  });
  const segment = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); };

  /* portal: a machine ring holding a field of energy */
  const portal = new THREE.Group(), R = 92;
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa1ad, map: tex.map, bumpMap: tex.bump, bumpScale: 2, roughnessMap: tex.rough, metalness: .85, roughness: .75, emissiveMap: tex.windows, emissive: 0xffffff, emissiveIntensity: 1.6 });
  const plain = new THREE.MeshStandardMaterial({ color: 0x565c66, map: tex.map, bumpMap: tex.bump, bumpScale: 2, metalness: .9, roughness: .7 });
  const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(17, 21, 30), steel, 36), claws = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 34, 12), plain, 12);
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; pose.position.set(Math.cos(a) * (R + 13), Math.sin(a) * (R + 13), 0); pose.rotation.set(0, 0, a + Math.PI / 2); pose.scale.set(1, i % 3 ? 1 : 1.5, i % 3 ? 1 : 1.35); pose.updateMatrix(); blocks.setMatrixAt(i, pose.matrix); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pose.position.set(Math.cos(a) * (R + 38), Math.sin(a) * (R + 38), -6); pose.rotation.set(0, 0, a - Math.PI / 2); pose.scale.setScalar(1); pose.updateMatrix(); claws.setMatrixAt(i, pose.matrix); }
  const outer = new THREE.Group(); outer.add(claws, new THREE.Mesh(new THREE.TorusGeometry(R + 30, 2.4, 10, 96), plain), new THREE.Mesh(new THREE.TorusGeometry(R + 48, 1, 8, 96), pMat));
  const fieldMat = new THREE.ShaderMaterial({
    ...additive, side: THREE.DoubleSide, uniforms: { uTime, uColor: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float uTime; uniform vec3 uColor; ${NOISE}
      void main(){ float r = length(p); if (r > 1.) discard; float a = atan(p.y, p.x) + 2.6 / (r + .25) + uTime * .5; vec2 s = vec2(cos(a), sin(a)) * r;
        float n = fbm(vec3(s * 3.4, uTime * .5 + r * 2.)), m = fbm(vec3(s * 8., uTime * .9)); float vein = pow(1. - abs(n * 2. - 1.), 7.);
        float k = vein * 1.7 + pow(m, 3.) * .9 + smoothstep(.8, 1., r) * 1.8 + .1; vec3 c = mix(uColor, vec3(1.), vein * .55) * k * (.35 + r * .8) + vec3(1.) * exp(-r * 8.) * 1.5;
        gl_FragColor = vec4(c, 1.); }`,
  });
  portal.add(blocks, outer, new THREE.Mesh(new THREE.TorusGeometry(R + 1.5, 1.6, 12, 128), pMat), new THREE.Mesh(new THREE.CircleGeometry(R, 96), fieldMat));
  portal.visible = false; scene.add(portal);

  /* stations and wrecks */
  function station(big) {
    const g = new THREE.Group(), r = big ? 240 : 170, wheel = new THREE.Group();
    const wide = (m, u, v) => { const c = m.clone(); ['map', 'bumpMap', 'roughnessMap', 'emissiveMap'].forEach((k) => { if (c[k]) { c[k] = c[k].clone(); c[k].repeat.set(u, v); } }); return c; };
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(r, 17, 20, 120), wide(steel, 18, 1.5)), new THREE.Mesh(new THREE.TorusGeometry(r - 32, 3, 8, 96), plain), new THREE.Mesh(new THREE.TorusGeometry(r + 18, .9, 6, 120), pMat));
    const pods = new THREE.InstancedMesh(new THREE.BoxGeometry(34, 46, 52), steel, 12);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pose.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); pose.rotation.set(0, 0, a); pose.scale.setScalar(i % 3 ? .8 : 1.2); pose.updateMatrix(); pods.setMatrixAt(i, pose.matrix); }
    wheel.add(pods); g.add(wheel); g.userData.wheel = wheel;
    if (!big) { // a hub, spokes and solar wings; the big one stays hollow to fly through
      for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, r, 10), wide(steel, 1, 4)); s.rotation.z = i / 6 * Math.PI * 2; s.position.set(-Math.sin(s.rotation.z) * r / 2, Math.cos(s.rotation.z) * r / 2, 0); wheel.add(s); }
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 190, 28).rotateX(Math.PI / 2), wide(steel, 3, 3)), new THREE.Mesh(new THREE.CylinderGeometry(12, 44, 40, 28).rotateX(Math.PI / 2).translate(0, 0, 112), plain));
      const solar = new THREE.MeshStandardMaterial({ color: 0x14245c, metalness: .7, roughness: .22, bumpMap: tex.bump, bumpScale: 1 });
      [-1, 1].forEach((s) => { const w = new THREE.Mesh(new THREE.BoxGeometry(150, 46, 1.4), solar); w.position.set(s * 125, 0, -120); g.add(w); }); const boom = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 400, 8).rotateZ(Math.PI / 2), plain); boom.position.z = -120; g.add(boom);
    }
    return g;
  }
  function wreck(seed) { // a freighter broken in two, ribs showing
    const g = new THREE.Group(), hullMat = steel.clone(); hullMat.emissiveIntensity = .25; hullMat.color.set(0x6d6660); hullMat.metalness = .7;
    [-1, 1].forEach((s) => {
      const half = new THREE.Group(); half.position.set(s * 14, s * 10, s * 120); half.rotation.set(s * .1, s * .16 + seed * .05, s * .3); g.add(half);
      for (let i = 0; i < 5; i++) { const w = 62 - Math.abs(i - 1) * 5, b = new THREE.Mesh(new THREE.BoxGeometry(w, 40 + (i % 2) * 14, 40), hullMat); b.position.set(0, (i % 2) * 4, s * (20 + i * 41)); half.add(b); }
      for (let i = 0; i < 9; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(29 - i * .8, 1.6, 6, 14, rand(2.5, 5)), plain); rib.position.z = -s * i * 7; rib.rotation.z = rand(0, 6); half.add(rib); }
      for (let i = 0; i < 6; i++) { const mast = new THREE.Mesh(new THREE.BoxGeometry(2, rand(20, 60), 2), plain); mast.position.set(rand(-24, 24), 34, s * rand(20, 180)); half.add(mast); }
      if (s > 0) for (let i = 0; i < 4; i++) { const bell = new THREE.Mesh(new THREE.CylinderGeometry(9, 15, 26, 24, 1, true).rotateX(-Math.PI / 2), plain); bell.position.set(i % 2 ? 16 : -16, i < 2 ? 12 : -12, 218); half.add(bell); }
    });
    return g;
  }
  const marks = { station: [station(false)], ring: [station(true)], wreck: [wreck(1), wreck(4)] };
  Object.values(marks).flat().forEach((g) => { g.visible = false; scene.add(g); });

  function nextStop(g) {
    const s = g.userData.stops.shift(); g.visible = !!s; if (!s) return;
    const [z, i] = s, side = i % 2 ? 1 : -1;
    if (g === marks.ring[0]) { g.position.set(0, 0, z); g.rotation.set(0, 0, 0); } else if (g === marks.station[0]) { g.position.set(side * 330, 50 - (i % 3) * 60, z); g.rotation.set(.25, -side * .75, .12); } else { g.position.set(side * 175, -70 + (i % 3) * 70, z); g.rotation.set(.3 * side, side * .55, .25 + i); }
  }

  /* data beacons: a project's features, found along the way */
  const beacons = Array.from({ length: 6 }, () => {
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffffff, ...additive });
    [9, 12, 15].forEach((r, i) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .22, 6, 64), mat); t.rotation.set(i * 1.1, i * .8, 0); g.add(t); });
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), wireframe: true })));
    g.visible = false; scene.add(g);
    return { on: false, mesh: g, mat, x: 0, y: 0, z: 0, text: '', done: false };
  });

  /* dust that streaks past, and banks of glowing haze */
  const DUST = Math.round(900 * few), dp = new Float32Array(DUST * 6), dustAt = Array.from({ length: DUST }, () => ({ x: 0, y: 0, z: 1e9 }));
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dustMat = new THREE.LineBasicMaterial({ color: 0xffffff, opacity: .5, ...additive });
  const dust = new THREE.LineSegments(dustGeo, dustMat); dust.frustumCulled = false; scene.add(dust);
  const hazeMat = (seed) => new THREE.ShaderMaterial({
    ...additive, uniforms: { uColor: { value: new THREE.Color() }, k: { value: 0 }, seed: { value: seed }, t: { value: tex.grain } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 m = modelViewMatrix * vec4(0., 0., 0., 1.); m.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float k, seed; uniform sampler2D t; void main(){ vec2 p = vUv - .5; float r = length(p) * 2.; float n = texture2D(t, p * .32 + seed).r * .7 + texture2D(t, p * .9 - seed).r * .3; gl_FragColor = vec4(uColor * pow(n, 3.) * 2. * smoothstep(1., .1, r) * k, 1.); }`,
  });
  const haze = Array.from({ length: tier === 'low' ? 0 : tier === 'high' ? 16 : 8 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hazeMat(i * 7.7)); m.frustumCulled = false; scene.add(m); return { mesh: m, z: 1e9 }; });

  /* hyperspace */
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 2400, 48, 1, true).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uTime, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, k: { value: 0 }, calm: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime, k, calm; uniform vec3 uA, uB; ${NOISE}
      void main(){ float a = vUv.x * 6.28318, z = vUv.y * 60.; vec2 c = vec2(cos(a), sin(a)); float t = uTime * mix(46., 6., calm);
        float s = noise(vec3(c * 26., z * .16 + t * .3)), n = fbm(vec3(c * 3., z * .1 + t * .1 + s * .3)); float l = pow(s, 7.) * 7. + pow(n, 3.) * 2.2;
        float far = smoothstep(0., .22, abs(vUv.y - .5)); vec3 col = mix(uA, uB, n) * l + vec3(1.) * pow(s, 14.) * 16. + mix(uA, vec3(1.), .6) * smoothstep(.1, .5, abs(vUv.y - .5)) * 1.1;
        gl_FragColor = vec4(col * (.5 + far * .6), k); }`,
  }));
  tunnel.frustumCulled = false; tunnel.visible = false; tunnel.renderOrder = 5; scene.add(tunnel);

  const accent = new THREE.Color(), warm = new THREE.Color(1, .55, .2), white = new THREE.Color(1, 1, 1), healing = new THREE.Color(.5, 1, .75), dim = new THREE.Color();

  const api = {
    near: near.items, gems, bolts, mines, barriers, portal, beacons, R, glow, burst, shatter, uPx, tunnel, accent, STYLES, marks,
    // set the scene for a sector of the given length, starting at the origin
    begin(b, color, length, features) {
      span = length;
      accent.set(color); style = b.debris; density = b.density; swirl = b.hazard === 'gravity' ? 26 : 3;
      const S = STYLES[style];
      [...near.meshes, ...far.meshes].forEach((m, i) => { m.geometry = S.geo[i % 3]; m.material = S.mat; });
      chipMesh.material = style === 'metal' || style === 'crystal' ? S.mat : S.mat;
      const start = { x: 0, y: 0, z: 0, vx: 0, vy: 0, speed: 200 };
      near.items.forEach((o, i) => { o.on = i / near.items.length < density; if (o.on) placeNear(o, -rand(1500, 1500 + DEPTH), start, .15); o.wait = 0; });
      far.items.forEach((o) => { o.on = true; api.placeFar(o, -rand(-60, DEPTH)); });
      [gems, bolts, mines, barriers].forEach((l) => l.forEach((o) => { o.on = false; }));
      barriers.forEach((o) => { o.mesh.visible = false; });
      // the same few structures are met again and again, further along the way
      const all = Object.values(marks).flat(), used = b.landmarks.reduce((l, k) => { const g = marks[k].find((m) => !l.includes(m)); return g ? [...l, g] : l; }, []);
      all.forEach((g) => { g.visible = false; g.userData.stops = []; });
      [.1, .19, .31, .79, .92].forEach((f, i) => used[i % used.length].userData.stops.push([-length * f, i]));
      used.forEach(nextStop);
      portal.visible = true; portal.position.set(rand(-30, 30), rand(-20, 20), -length);
      fieldMat.uniforms.uColor.value.copy(accent);
      pMat.color.copy(accent).lerp(white, .25).multiplyScalar(4);
      boltMat.color.copy(accent).lerp(white, .5).multiplyScalar(6);
      barriers.forEach((o) => o.mesh.material.uniforms.uColor.value.copy(accent));
      if (style === 'crystal') { S.mat.color.copy(accent); S.mat.emissive.copy(accent).multiplyScalar(.28); }
      dustMat.color.copy(accent).lerp(white, .65);
      haze.forEach((h) => { h.z = 1e9; h.mesh.material.uniforms.uColor.value.set(b.sky[Math.random() < .6 ? 1 : 3]); });
      dustAt.forEach((d) => { d.z = 1e9; });
      beacons.forEach((o, i) => {
        const text = features[i]; o.on = !!text; o.done = false; o.text = text || ''; o.mesh.visible = o.on;
        const a = rand(0, 6.28); o.x = Math.cos(a) * rand(15, 55); o.y = Math.sin(a) * rand(12, 40); o.z = -length * [.09, .17, .32, .77, .83, .93][i];
        o.mesh.position.set(o.x, o.y, o.z); o.mat.color.copy(accent).multiplyScalar(2.6);
      });
      sparks.forEach((s) => { s.life = 0; }); chips.forEach((c) => { c.life = 0; });
    },
    placeFar(o, z) {
      const a = rand(0, 6.283), flat = style === 'rock' ? .35 : .8, d = rand(480, 1900);
      Object.assign(o, { x: Math.cos(a) * d, y: Math.sin(a) * d * flat + (Math.abs(Math.sin(a) * d * flat) < 160 && Math.abs(Math.cos(a) * d) < 380 ? 260 : 0), z, r: rand(14, 60) * (d > 900 ? 2 : 1), a: rand(0, 6), b: rand(0, 6), fresh: true });
    },
    string(x, y, z, heal) { // a curving run of fragments
      const bend = rand(-9, 9), rise = rand(-7, 7);
      for (let i = 0; i < (heal ? 1 : 7); i++) { const g = gems.find((q) => !q.on); if (g) Object.assign(g, { on: true, x: x + Math.sin(i * .5) * bend, y: y + Math.sin(i * .5) * rise, z: z - i * 34, a: rand(0, 6), heal }); }
    },
    mine(ship) { const m = mines.find((q) => !q.on); if (m) { const a = rand(0, 6.28); Object.assign(m, { on: true, x: ship.x + Math.cos(a) * rand(30, 120), y: ship.y + Math.sin(a) * rand(30, 90), z: ship.z - 1300, vx: 0, vy: 0, a: 0 }); } },
    barrier(kind, z, ship) {
      const b = barriers.find((q) => !q.on); if (!b) return;
      Object.assign(b, { on: true, z, kind: KIND[kind], turn: rand(0, 3), spin: rand(.35, .7) * (Math.random() < .5 ? -1 : 1), hit: false });
      b.hole.set(clamp(ship.x + rand(-55, 55), -65, 65), clamp(ship.y + rand(-40, 40), -48, 48), 25);
      b.p.forEach((q, i) => q.set(-150 + i * 75, rand(-75, 75)));
      const u = b.mesh.material.uniforms; u.uKind.value = b.kind; b.mesh.position.set(0, 0, z); b.mesh.visible = true;
    },
    // is this point touching the barrier's light?
    touches(b, x, y) {
      if (b.kind === 0) return Math.hypot(x - b.hole.x, y - b.hole.y) > b.hole.z - 1;
      if (b.kind === 1) return [0, Math.PI / 2].some((k) => Math.abs(-Math.sin(b.turn + k) * x + Math.cos(b.turn + k) * y) < 4.5);
      return b.p.slice(1).some((q, i) => segment(x, y, b.p[i], q) < 5.5);
    },
    shoot(x, y, z, dir) { const b = bolts.find((q) => !q.on); if (b) { Object.assign(b, { on: true, x, y, z, far: 0 }); b.d.copy(dir); } },
    update(t, dt, ship, length, calm, eager) {
      used = 0;
      const more = ship.z > -length + 900; // stop filling the lane near the portal
      near.items.forEach((o) => {
        if (!o.on) { if (o.wait > 0 && more && (o.wait -= dt) <= 0) placeNear(o, ship.z - DEPTH, ship, eager); }
        else {
          o.x += o.vx * dt; o.y += o.vy * dt; o.a += o.sa * dt; o.b += o.sb * dt;
          if (o.z > ship.z + 50) { if (more) placeNear(o, ship.z - DEPTH - rand(0, 160), ship, eager); else o.on = false; }
        }
        write(o, ship);
      });
      let moved = false;
      const low = !far.meshes[0].visible;
      if (!low) far.items.forEach((o) => {
        if (o.z > ship.z + 80) api.placeFar(o, o.z > 1e8 ? ship.z - rand(-60, DEPTH) : ship.z - DEPTH - rand(0, 120));
        const fading = ship.z - o.z > DEPTH - 300;
        if (o.fresh || fading) { write(o, ship); o.fresh = fading; moved = true; }
      });
      near.meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
      if (moved) far.meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });

      gems.forEach((g, i) => {
        if (g.on && g.z > ship.z + 30) g.on = false;
        g.a += dt * 2.4;
        const beat = 1 + (calm ? 0 : Math.sin(t * 6 + i) * .15);
        pose.position.set(g.x, g.y, g.z); pose.rotation.set(g.a, g.a * .7, 0); pose.scale.set(1.1 * beat, 1.9 * beat, 1.1 * beat); if (!g.on) pose.scale.setScalar(0); pose.updateMatrix(); gemMesh.setMatrixAt(i, pose.matrix);
        const c = g.heal ? healing : accent; gemMesh.setColorAt(i, tmp.copy(c).lerp(white, .4).multiplyScalar(5));
        if (g.on) { glow(g.x, g.y, g.z, 17 * beat, c, .9); if (!calm) for (let k = 0; k < 2; k++) glow(g.x + Math.sin(g.a * 2 + k * 3) * 3.4, g.y + Math.cos(g.a * 1.7 + k * 3) * 3.4, g.z, 1.6, white, 2); }
      });
      gemMesh.instanceMatrix.needsUpdate = true; gemMesh.instanceColor.needsUpdate = true;

      mines.forEach((m, i) => {
        if (m.on) {
          const d = ship.z - m.z; if (d < -40) m.on = false;
          if (d < 1100) { m.vx += clamp(ship.x - m.x, -40, 40) * dt * 1.1; m.vy += clamp(ship.y - m.y, -40, 40) * dt * 1.1; m.vx *= 1 - dt * .9; m.vy *= 1 - dt * .9; }
          m.x += m.vx * dt; m.y += m.vy * dt; m.a += dt * 2;
          glow(m.x, m.y, m.z, 30, tmp.set(1, .12, .04), .7 + (calm ? 0 : Math.max(0, Math.sin(t * clamp(5 + 3000 / Math.max(d, 80), 5, 26))) * 1.8));
        }
        pose.position.set(m.x, m.y, m.z); pose.rotation.set(m.a * .6, m.a, 0); pose.scale.setScalar(m.on ? 1.35 : 0); pose.updateMatrix(); mineParts.forEach((q) => q.setMatrixAt(i, pose.matrix));
      });
      mineParts.forEach((q) => { q.instanceMatrix.needsUpdate = true; });

      barriers.forEach((b) => {
        if (!b.on) return;
        b.turn += b.spin * dt * (calm ? .5 : 1);
        const u = b.mesh.material.uniforms; u.uTurn.value = b.turn; u.uIn.value = clamp((DEPTH - (ship.z - b.z)) / 400, 0, 1);
        if (b.kind === 2) b.p.forEach((q) => glow(q.x, q.y, b.z, 34, accent, 2));
        if (b.z > ship.z + 30) { b.on = false; b.mesh.visible = false; }
      });

      bolts.forEach((b, i) => {
        if (b.on) { const s = (ship.speed + 1500) * dt; b.x += b.d.x * s; b.y += b.d.y * s; b.z += b.d.z * s; b.far += s; if (b.far > 1500) b.on = false; glow(b.x, b.y, b.z, 7, accent, 1.6); }
        pose.position.set(b.x, b.y, b.z); if (b.on) pose.lookAt(b.x + b.d.x, b.y + b.d.y, b.z + b.d.z); pose.scale.setScalar(b.on ? 1 : 0); pose.updateMatrix(); boltMesh.setMatrixAt(i, pose.matrix);
      });
      boltMesh.instanceMatrix.needsUpdate = true;

      chips.forEach((c, i) => { if (c.life > 0) { c.life -= dt * .55; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.s * dt; } pose.position.set(c.x, c.y, c.z); pose.rotation.set(c.a, c.a * .8, 0); pose.scale.setScalar(c.life > 0 ? c.r * Math.min(1, c.life * 3) : 0); pose.updateMatrix(); chipMesh.setMatrixAt(i, pose.matrix); });
      chipMesh.instanceMatrix.needsUpdate = true;
      sparks.forEach((s) => { if (s.life <= 0) return; s.life -= dt * s.fade; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const slow = 1 - dt * 1.4; s.vx *= slow; s.vy *= slow; glow(s.x, s.y, s.z, s.size * (.4 + s.life * .6), s.c, Math.max(0, s.life * s.life) * s.k); });

      beacons.forEach((b, i) => { if (!b.on) return; b.mesh.rotation.set(t * .5 + i, t * .8, 0); glow(b.x, b.y, b.z, 60, accent, .5); if (b.z > ship.z + 40) { b.on = false; b.mesh.visible = false; } });
      Object.values(marks).flat().forEach((g) => { if (!g.visible) { if (!low && g.userData.stops?.length) nextStop(g); return; } if (g.position.z > ship.z + 420) { nextStop(g); return; } if (g.userData.wheel) g.userData.wheel.rotation.z = t * .06; else { g.rotation.z += dt * .01; if (!calm && Math.random() < .05) glow(g.position.x + rand(-30, 30), g.position.y + rand(-20, 20), g.position.z, 40, warm, 2.5); } });
      outer.rotation.z = t * .12; blocks.rotation.z = -t * .03;

      // dust: longer streaks the faster you go
      const len = calm ? 1.5 : 1.5 + Math.max(0, ship.speed - 60) * .075;
      dustAt.forEach((d, i) => {
        if (d.z > ship.z + 20) { const first = d.z > 1e8, a = rand(0, 6.28), r = 7 + Math.pow(Math.random(), .7) * 130; d.x = ship.x + Math.cos(a) * r; d.y = ship.y + Math.sin(a) * r; d.z = ship.z - (first ? rand(0, 700) : rand(560, 720)); }
        const k = i * 6; dp[k] = dp[k + 3] = d.x; dp[k + 1] = dp[k + 4] = d.y; dp[k + 2] = d.z; dp[k + 5] = d.z - len;
      });
      dustGeo.attributes.position.needsUpdate = true; dustMat.opacity = calm ? .25 : .22 + Math.min(.5, ship.speed / 900);
      haze.forEach((h, i) => {
        if (h.z > ship.z - 40) { const first = h.z > 1e8, a = rand(0, 6.28), d = rand(150, 420); h.z = ship.z - (first ? rand(200, 2200) : 2300); h.mesh.position.set(Math.cos(a) * d, Math.sin(a) * d * .7, h.z); h.mesh.scale.setScalar(rand(420, 900)); }
        const away = ship.z - h.z; h.mesh.material.uniforms.k.value = .3 * clamp((away - 60) / 420, 0, 1) * clamp((2300 - away) / 700, 0, 1);
      });

      glowGeo.setDrawRange(0, used);
      ['position', 'tint', 'size'].forEach((k) => { glowGeo.attributes[k].needsUpdate = true; });
    },
    // hyperspace swallows everything but the ship
    hyper(k, from, to, calm, ship) {
      const u = tunnel.material.uniforms; tunnel.visible = k > .001; u.k.value = k; u.calm.value = calm ? 1 : 0;
      tunnel.position.set(ship.x, ship.y, ship.z); u.uA.value.copy(from); u.uB.value.copy(to);
      glows.visible = dust.visible = k < .98;
    },
    dim,
    // on a world's surface the far belt, haze and structures of space are put away
    ground(on) { far.meshes.forEach((m) => { m.visible = !on; }); haze.forEach((h) => { h.mesh.visible = !on; }); portal.visible = !on; if (on) Object.values(marks).flat().forEach((g) => { g.visible = false; }); else { far.items.forEach((o) => { o.z = 1e9; }); haze.forEach((h) => { h.z = 1e9; }); } },
  };
  return api;
}
