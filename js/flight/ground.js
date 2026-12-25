// On the world: after low orbit the courier drops through the clouds and flies a valley on the planet.
// It is the landscape of the project's section on the page, grown to full size: the same scenery for each
// planet kind, and a gate for every feature.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { rand, clamp } from './gfx.js';
import { KINDS } from './sectors.js';

const SPAN = 2600, FLOOR = -78, HAZE = .00085, GATES = 8;
const TAU = Math.PI * 2, { sin, cos, abs, min, max, hypot } = Math;

/* The land's height, written twice: here for the ship and scenery, below for the graphics card. Keep them alike. */
export const pathX = (z) => sin(z * .0021) * 42 + sin(z * .0047) * 14;
const HILL = [
  (x, z) => sin(x * .018 + z * .006) * 14 + sin(z * .014) * 7,
  (x, z) => sin(z * .02) * sin(x * .02) * 6,
  (x, z) => abs(sin(x * .02) * cos(z * .016)) * 30,
  (x, z) => abs(sin(x * .012 + z * .004)) * 12,
  (x, z) => sin(x * .02) * sin(z * .017) * 16,
  (x, z) => Math.floor(sin(x * .011) * 2.5 + cos(z * .008) * 2.5 + .5) * 9,
  (x, z) => cos(x * .017) * cos(z * .017) * 20,
];
const HEIGHT = /* glsl */`
  uniform int uKind;
  float pathX(float z){ return sin(z * .0021) * 42. + sin(z * .0047) * 14.; }
  float hill(float x, float z){
    if (uKind == 0) return sin(x * .018 + z * .006) * 14. + sin(z * .014) * 7.;
    if (uKind == 1) return sin(z * .02) * sin(x * .02) * 6.;
    if (uKind == 2) return abs(sin(x * .02) * cos(z * .016)) * 30.;
    if (uKind == 3) return abs(sin(x * .012 + z * .004)) * 12.;
    if (uKind == 4) return sin(x * .02) * sin(z * .017) * 16.;
    if (uKind == 5) return floor(sin(x * .011) * 2.5 + cos(z * .008) * 2.5 + .5) * 9.;
    return cos(x * .017) * cos(z * .017) * 20.;
  }
  float land(vec2 p){
    float off = max(0., abs(p.x - pathX(p.y)) - 60.), w = 1. - exp(-off * off * .000013);
    return ${FLOOR.toFixed(1)} + hill(p.x, p.y) * min(1., .25 + off * .012) + w * (105. + 85. * sin(p.y * .0042 + p.x * .003) + 48. * abs(sin(p.x * .013 + p.y * .006)));
  }`;

export function createGround({ scene, tex, tier, uTime, styles }) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const few = { high: 1, medium: .7, low: .45 }[tier];
  let kind = 0;
  const height = (x, z) => {
    const off = max(0, abs(x - pathX(z)) - 60), w = 1 - Math.exp(-off * off * .000013);
    return FLOOR + HILL[kind](x, z) * min(1, .25 + off * .012) + w * (105 + 85 * sin(z * .0042 + x * .003) + 48 * abs(sin(x * .013 + z * .006)));
  };

  /* ---- Land: one sheet that follows the ship in whole steps, shaped by the graphics card ---- */
  const STEP = tier === 'low' ? 20 : 12, rows = Math.ceil((SPAN + 240) / STEP), cols = Math.round(130 * few);
  const sheet = new THREE.PlaneGeometry(2, 1, cols, rows), sp = sheet.attributes.position;
  for (let i = 0; i < sp.count; i++) { const k = sp.getX(i); sp.setXYZ(i, Math.sign(k) * (abs(k) * 230 + abs(k) ** 3 * 1300), 0, 160 - (0.5 - sp.getY(i)) * rows * STEP); }
  const faces = sheet.index.array; for (let i = 0; i < faces.length; i += 3) [faces[i + 1], faces[i + 2]] = [faces[i + 2], faces[i + 1]]; // face up
  sheet.computeBoundingSphere();
  const L = { uKind: { value: 0 }, uShift: { value: 0 }, uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, tGrain: { value: tex.grain }, uTime };
  const soil = new THREE.MeshStandardMaterial({ roughness: .92, metalness: .02, envMapIntensity: .7 });
  soil.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, L);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n uniform float uShift; varying vec3 vG; ${HEIGHT}`)
      .replace('#include <beginnormal_vertex>', `vec2 g = vec2(position.x, position.z + uShift); float gh = land(g);
        vec3 objectNormal = normalize(vec3(gh - land(g + vec2(5., 0.)), 5., gh - land(g + vec2(0., 5.))));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position.x, gh, position.z); vG = vec3(g.x, gh, g.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vG; uniform vec3 uLow, uHigh, uGlow; uniform sampler2D tGrain; uniform float uTime; ${HEIGHT}`)
      .replace('#include <map_fragment>', `float gA = texture2D(tGrain, vG.xz * .0031).r, gB = texture2D(tGrain, vG.zx * .023).r, gC = texture2D(tGrain, vG.xz * .13 + vG.y * .05).r;
        float away = length(vViewPosition), fine = smoothstep(700., 60., away);
        diffuseColor.rgb = mix(uLow, uHigh, smoothstep(-.1, .9, (vG.y + 80.) / 210. + (gA - .5) * .9)) * (.5 + gB * .75) * mix(1., .55 + gC * .9, fine);`)
      .replace('#include <normal_fragment_maps>', `{ float hh = (gB * 2.2 + gC * .55 * fine) * (uKind == 1 ? .4 : 1.); vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
          vec3 gr = sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2) * 6.; normal = normalize(abs(det) * normal + clamp(gr, -abs(det) * 1.1, abs(det) * 1.1)); }`)
      .replace('#include <emissivemap_fragment>', `{ // the page's glowing grid, brightest along the way through
          vec2 c = vG.xz / 40.; vec2 q = abs(fract(c - .5) - .5) / max(fwidth(c), vec2(.0001)); float side = abs(vG.x - pathX(vG.z));
          float wire = (1. - min(min(q.x, q.y), 1.)) * exp(-side * .009) * smoothstep(1300., 200., away); totalEmissiveRadiance += uGlow * wire * (uKind == 4 ? 1.1 : .4);
          if (uKind == 1) totalEmissiveRadiance += uGlow * pow(.5 + .5 * sin(vG.z * .03 + side * .02 + uTime * 5.), 22.) * exp(-side * .006) * 1.4;
          if (uKind == 2) totalEmissiveRadiance += uGlow * smoothstep(.035, 0., abs(gA - .5)) * 1.3;
          if (uKind == 3) totalEmissiveRadiance += vec3(5., 1.05, .14) * (smoothstep(.022, 0., abs(gA - .5)) + smoothstep(-66., -80., vG.y) * smoothstep(.58, .72, gB) * .35) * (.75 + .35 * sin(uTime * 1.3 + gB * 9.));
          if (uKind == 6) totalEmissiveRadiance += uGlow * smoothstep(.06, 0., abs(fract(vG.y / 22.) - .5)) * .8; }`);
  };
  const land = new THREE.Mesh(sheet, soil); land.frustumCulled = false; land.receiveShadow = true; group.add(land);

  /* ---- Air: horizon haze, high cloud, the sun ---- */
  const A = { uLow: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() }, tGrain: { value: tex.grain }, uTime };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, transparent: true, uniforms: A,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 uLow, uHigh, uSun, uSunColor; uniform sampler2D tGrain; uniform float uTime;
      void main(){ vec3 r = normalize(d); float up = max(r.y, 0.), s = max(dot(r, uSun), 0.);
        vec3 k = mix(uLow, uHigh, pow(smoothstep(0., .62, up), .6)); k += uSunColor * (pow(s, 6.) * .16 + pow(s, 60.) * .5 + smoothstep(.9988, .9994, s) * 14.);
        vec2 c = r.xz / (up + .13); float n = texture2D(tGrain, c * .055 + uTime * .0012).r * .6 + texture2D(tGrain, c * .17 - uTime * .002).r * .4;
        float cloud = smoothstep(.5, .74, n) * smoothstep(.03, .22, up); k = mix(k, uLow * 1.25 + uSunColor * (.12 + pow(s, 8.) * .8), cloud * .75);
        gl_FragColor = vec4(k, mix(1., .8, smoothstep(.2, .75, up) * (1. - cloud))); }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = -20; group.add(dome);

  /* ---- Scenery: pools that are met again further on ---- */
  const light = new THREE.Color(), accent = new THREE.Color();
  const lit = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const soft = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false, blending: THREE.AdditiveBlending });
  const plated = new THREE.MeshStandardMaterial({ color: 0xaab2bd, map: tex.map, bumpMap: tex.bump, bumpScale: 2, roughnessMap: tex.rough, metalness: .7, roughness: .75 });
  const tinted = plated.clone();
  const paper = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: .8, side: THREE.DoubleSide });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .04, metalness: .5, clearcoat: 1, envMapIntensity: 2.4 });
  const pose = new THREE.Object3D(), layers = [];
  const beside = (z, side, near, far) => pathX(z) + side * (near + (far - near) * Math.random() ** 1.4);
  // place(z, side, i) gives an item's position and size; r and top make it something the ship can hit
  function layer(on, geo, mat, count, place, animate, even) {
    count = Math.max(2, Math.ceil(count * (even ? 1 : few)));
    const mesh = new THREE.InstancedMesh(geo, mat, count); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = mat !== lit && mat !== soft; group.add(mesh);
    const l = { on: KINDS.indexOf(on), mesh, animate, fresh: true, place, items: Array.from({ length: count }, () => ({})) };
    layers.push(l); return l;
  }
  const put = (l, i, z) => Object.assign(l.items[i], { y: 0, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0, r: 0, top: 0, lift: 0, seed: Math.random() * TAU }, l.place(z, i % 2 ? 1 : -1, i), { z });
  const turn = (z) => Math.atan(cos(z * .0021) * .088 + cos(z * .0047) * .066);
  const box = new THREE.BoxGeometry(1, 1, 1), rocks = styles.rock.geo;
  const ROCK = (near, far, lo, hi, tall) => (z, s) => { const x = beside(z, s, near, far), k = rand(lo, hi), h = k * rand(1, tall); return { x, y: height(x, z) + h * .2, sx: k, sy: h, sz: k, ry: rand(0, 6), r: k * .7, top: h * .9 }; };

  // ring: great arches over a lit road through the dunes
  layer('ring', new THREE.TorusGeometry(126, 8, 10, 64, Math.PI), plated, 6, (z) => ({ x: pathX(z), y: FLOOR - 26, ry: turn(z) }), null, true);
  layer('ring', new THREE.TorusGeometry(116, 1.1, 6, 64, Math.PI), lit, 6, (z) => ({ x: pathX(z), y: FLOOR - 26, ry: turn(z) }), null, true);
  layer('ring', box, lit, 76, (z) => ({ x: pathX(z), y: height(pathX(z), z) + .8, sx: 2.4, sy: .5, sz: 13, ry: turn(z) }), null, true);
  layer('ring', rocks[0], styles.rock.mat, 70, ROCK(78, 460, 14, 44, 3.4));
  // waves: a city of equaliser towers that move to the beat
  const beat = (o, t) => o.tall * (.4 + .6 * abs(sin(t * 2.2 + o.z * .008 + o.seed * .15)));
  const towers = layer('waves', box, plated, 120, (z, s) => { const x = beside(z, s, 68, 420); return { x, y: height(x, z) - 6, tall: rand(40, 210), sx: rand(14, 26), sz: rand(14, 26), r: 13, top: 60 }; },
    (o, t) => { const h = beat(o, t); return { sy: h, lift: h / 2, top: h }; });
  layer('waves', box, lit, 120, (z, s, i) => ({ ...towers.items[i] }), (o, t, i) => { const q = towers.items[i]; return { x: q.x, y: q.y, sx: q.sx + .8, sz: q.sz + .8, sy: 2.4, lift: beat(q, t) + 1 }; });
  // crystal: a canyon of glowing spires
  layer('crystal', styles.crystal.geo[0], styles.crystal.mat, 80, (z, s) => { const x = beside(z, s, 72, 400), k = rand(26, 78); return { x, y: height(x, z) + k * .3, sx: k, sy: k * rand(1, 1.7), sz: k, ry: rand(0, 6), rz: rand(-.25, .25), r: k * .22, top: k }; });
  layer('crystal', styles.crystal.geo[1], styles.crystal.mat, 50, (z, s) => { const x = beside(z, s, 40, 200), k = rand(5, 13); return { x, y: height(x, z) + k * .3, sx: k, sy: k * 1.4, sz: k, ry: rand(0, 6), rz: rand(-.4, .4) }; });
  layer('crystal', new THREE.OctahedronGeometry(2.6, 0), lit, 44, (z, s) => ({ x: beside(z, s, 30, 170), y: rand(-20, 120), sy: 1.7 }), (o, t) => ({ ry: t + o.seed, lift: sin(t + o.seed) * 7 }));
  // radar: watchtowers sweeping beams across the lava fields
  const watch = layer('radar', new THREE.CylinderGeometry(4.4, 9, 1, 10), plated, 44, (z, s) => { const x = beside(z, s, 76, 380), h = rand(80, 210); return { x, y: height(x, z) + h / 2 - 6, sy: h, r: 8, top: h / 2, h }; });
  layer('radar', new THREE.CylinderGeometry(11, 7, 9, 10), tinted, 44, (z, s, i) => { const o = watch.items[i]; return { x: o.x, y: o.y + o.h / 2 + 3 }; });
  layer('radar', new THREE.ConeGeometry(15, 230, 12, 1, true).rotateZ(Math.PI / 2).translate(115, 0, 0), soft, 44, (z, s, i) => { const o = watch.items[i]; return { x: o.x, y: o.y + o.h / 2 + 3 }; }, (o, t) => ({ ry: t * .9 + o.seed, rz: -.07 }));
  layer('radar', rocks[1], styles.rock.mat, 46, ROCK(80, 460, 12, 40, 2.6));
  // graph: a network of linked spheres on tall stems
  const nodes = layer('graph', new THREE.IcosahedronGeometry(1, 4), glass, 64, (z, s) => { const x = beside(z, s, 66, 330), k = rand(6, 19); return { x, y: rand(5, 150), sx: k, sy: k, sz: k, r: k, top: 400 }; });
  layer('graph', new THREE.CylinderGeometry(.9, 2.4, 1, 7), plated, 64, (z, s, i) => { const o = nodes.items[i], g = height(o.x, z) - 5; return { x: o.x, y: (o.y + g) / 2, sy: max(1, o.y - g) }; });
  layer('graph', new THREE.CylinderGeometry(.55, .55, 1, 5).rotateX(Math.PI / 2), lit, 64, () => ({ x: 0 }), (o, t, i) => { const a = nodes.items[i], b = nodes.items[(i + 2) % nodes.items.length]; return { from: a, to: b }; });
  // pages: an archive of drifting sheets between its shelves
  layer('pages', new THREE.BoxGeometry(38, 54, .7), paper, 80, (z, s) => ({ x: beside(z, s, 66, 330), y: rand(-10, 170), rx: rand(-.4, .4), ry: rand(-1, 1), rz: rand(-.4, .4), r: 16, top: 25 }), (o, t) => ({ lift: sin(t * .8 + o.seed) * 9, ry: o.ry + sin(t * .4 + o.seed) * .004 }));
  layer('pages', box, tinted, 44, (z, s) => { const x = beside(z, s, 96, 420), h = rand(70, 230); return { x, y: height(x, z) + h / 2 - 8, sx: rand(26, 60), sy: h, sz: rand(12, 24), ry: rand(-.3, .3), r: 16, top: h / 2 }; });
  // lens: great turning rings and rising bubbles
  layer('lens', new THREE.TorusGeometry(1, .035, 10, 72), plated, 24, (z, s) => { const k = rand(34, 92); return { x: beside(z, s, 100, 320), y: rand(10, 120), sx: k, sy: k, sz: k, ry: rand(-1, 1) }; }, (o, t) => ({ rx: t * .2 + o.seed, rz: t * .1 }));
  layer('lens', new THREE.TorusGeometry(1, .009, 6, 72), lit, 24, (z, s) => { const k = rand(24, 70); return { x: beside(z, s, 100, 300), y: rand(10, 120), sx: k, sy: k, sz: k }; }, (o, t) => ({ rx: t * -.25 + o.seed, ry: o.seed }));
  layer('lens', new THREE.IcosahedronGeometry(1, 4), glass, 90, (z, s) => { const k = rand(2, 12); return { x: beside(z, s, 44, 300), y: -90, sx: k, sy: k, sz: k }; }, (o, t) => ({ lift: (t * 16 + o.seed * 60) % 300 }));
  // every world: loose stones on the ground, and a line of any length keeps speed readable
  const stones = layer('ring', rocks[2], styles.rock.mat, 70, ROCK(14, 190, 1.4, 6.5, 1.2)); stones.on = -1; stones.items.forEach((o) => { o.small = true; });

  /* ---- Gates: one per feature, with its name above ---- */
  const hoop = new THREE.TorusGeometry(27, 1, 10, 72), frame = new THREE.TorusGeometry(30, 2.2, 8, 48);
  const gates = Array.from({ length: GATES }, () => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 112;
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: 0xffffff }), sign = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
    sign.scale.set(150, 150 * 112 / 1024, 1); sign.position.y = 45; const body = new THREE.Mesh(frame, plated); body.castShadow = true;
    g.add(new THREE.Mesh(hoop, mat), body, sign); group.add(g);
    return { g, mat, sign, map, c, on: false, done: false, x: 0, y: 0, z: 0, text: '' };
  });
  function letter(o, text) {
    const g = o.c.getContext('2d'); g.clearRect(0, 0, 1024, 112); g.font = '600 58px Unbounded, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#000'; g.shadowBlur = 16; g.fillStyle = '#fff';
    g.fillText(text, 512, 58, 980); g.fillText(text, 512, 58, 980); o.map.needsUpdate = true;
  }

  const active = (l) => l.on === -1 || l.on === kind;
  const sunDir = new THREE.Vector3();
  return {
    group, gates, height, pathX, sun: sunDir, haze: A.uLow.value, HAZE,
    // Set up the world for a sector whose surface runs from z = from down to z = to. A list of small jobs.
    jobs(b, color, names, from, to) {
      const list = names.slice(0, GATES);
      return [() => {
        kind = max(0, KINDS.findIndex((k) => b.key === k)); L.uKind.value = kind;
        accent.set(color); light.copy(accent).lerp(new THREE.Color(1, 1, 1), .35);
        const p = b.planet, air = new THREE.Color(p.air); L.uLow.value.set(p.palette[p.sea || p.glow ? 0 : 1]).multiplyScalar(1.15); L.uHigh.value.set(p.palette[p.sea ? 1 : 2]); L.uGlow.value.copy(accent);
        soil.roughness = kind === 1 ? .52 : kind === 6 ? .55 : .92; soil.metalness = kind === 1 ? .15 : .02;
        A.uLow.value.copy(air).lerp(new THREE.Color(b.sky[2]), .25).multiplyScalar(p.glow ? .2 : .3); A.uHigh.value.set(b.sky[1]).multiplyScalar(.5).lerp(new THREE.Color(b.sky[3]), .35);
        sunDir.set(...b.sun.dir); sunDir.y = max(.24, abs(sunDir.y)); sunDir.normalize(); A.uSun.value.copy(sunDir); A.uSunColor.value.set(b.sun.color);
        lit.color.copy(light).multiplyScalar(2.6); soft.color.copy(accent).multiplyScalar(.16); tinted.color.copy(accent).lerp(new THREE.Color(.75, .75, .78), .55); glass.color.copy(accent).lerp(new THREE.Color(1, 1, 1), .25);
        layers.forEach((l) => { l.mesh.visible = active(l); });
      }, () => {
        layers.forEach((l) => { if (!l.mesh.visible) return; const n = l.items.length, start = from - 330; l.items.forEach((_, i) => put(l, i, start - (i + (l.animate || n < 10 ? .5 : Math.random())) * SPAN / n)); l.fresh = true; });
        gates.forEach((o, i) => {
          o.on = i < list.length; o.done = false; o.g.visible = o.on; if (!o.on) return;
          o.z = from - 1300 - i * (from - to - 2700) / max(1, list.length - .5); o.x = pathX(o.z); o.y = -12 + sin(o.z * .006) * 20; o.text = list[i];
          o.g.position.set(o.x, o.y, o.z); o.g.rotation.y = turn(o.z); o.mat.color.copy(accent).multiplyScalar(3);
        });
      }, ...list.map((text, i) => () => letter(gates[i], text))];
    },
    pass(o) { o.done = true; o.mat.color.copy(light).multiplyScalar(7); },
    // drop: how far below its place the land still is, while the ship comes down or climbs away
    update(t, ship, eye, drop, calm) {
      group.position.y = -drop; dome.position.set(eye.x, eye.y + drop, eye.z);
      const at = Math.round(ship.z / STEP) * STEP; land.position.z = at; L.uShift.value = at;
      layers.forEach((l) => {
        if (!active(l)) return;
        let dirty = l.fresh || (l.animate && !calm); const n = l.items.length;
        for (let i = 0; i < n; i++) if (l.items[i].z > ship.z + 170) { put(l, i, l.items[i].z - SPAN); dirty = true; if (i > n) break; }
        if (!dirty) return; l.fresh = false;
        l.items.forEach((o, i) => {
          if (l.animate) Object.assign(o, l.animate(o, calm ? 0 : t, i));
          if (o.from) { // a link between two nodes
            const a = o.from, b = o.to, d = hypot(b.x - a.x, b.y - a.y, b.z - a.z); pose.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); pose.lookAt(b.x, b.y, b.z); pose.scale.set(1, 1, d < 500 ? d : 0);
          } else { pose.position.set(o.x, o.y + o.lift, o.z); pose.rotation.set(o.rx, o.ry, o.rz); pose.scale.set(o.sx, o.sy, o.sz); }
          pose.updateMatrix(); l.mesh.setMatrixAt(i, pose.matrix);
        });
        l.mesh.instanceMatrix.needsUpdate = true;
      });
      gates.forEach((o) => { if (!o.on) return; const d = ship.z - o.z; o.g.visible = d > -60 && d < SPAN; o.sign.material.opacity = clamp((1500 - d) / 400, 0, 1); });
    },
    // the first solid thing the ship is touching, if any
    hit(ship, swept) {
      for (const l of layers) if (active(l)) for (const o of l.items) if (o.r > 3 && abs(o.z - ship.z) < swept + o.r * .8 && abs(o.x - ship.x) < o.r + 2 && ship.y < o.y + (o.animate ? 0 : o.lift * (o.tall ? 0 : 1)) + o.top && (o.top < 300 ? ship.y > o.y - 60 - o.top : abs(ship.y - o.y) < o.r + 2)) return o;
      return null;
    },
  };
}
