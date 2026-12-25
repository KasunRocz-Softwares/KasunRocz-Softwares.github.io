// The inside of a planet: a landscape in the project's colour, with one gate per feature and an exit
// at the far end. Each planet kind (see README) has its own scenery.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const GAP = 38; // distance between gates

const SKY_V = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const SKY_F = /* glsl */`
  uniform vec3 uLow; uniform vec3 uHigh; uniform vec3 uSun; varying vec3 vP;
  void main(){
    vec3 d = normalize(vP);
    vec3 c = mix(uLow, uHigh, smoothstep(-.02, .5, d.y));
    float s = dot(d, normalize(vec3(.12, .17, -1.)));
    c += uSun * (smoothstep(.985, .989, s) * .75 + pow(max(s, 0.), 22.) * .4);
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }`;

function label(text, { size = 64, color = '#fff', width = 14 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = `600 ${size}px Unbounded, system-ui, sans-serif`;
  g.font = font;
  c.width = Math.min(2048, Math.ceil(g.measureText(text).width) + 60);
  c.height = size * 1.8;
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#000'; g.shadowBlur = 18; g.fillStyle = color;
  g.fillText(text, c.width / 2, c.height / 2, c.width - 40);
  g.fillText(text, c.width / 2, c.height / 2, c.width - 40);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(width, width * c.height / c.width, 1);
  return s;
}

export function createInterior({ name, features, accent, kind, tier }) {
  const scene = new THREE.Scene();
  const color = new THREE.Color(accent);
  const dark = color.clone().multiplyScalar(.1).add(new THREE.Color(0x03040a));
  const haze = color.clone().multiplyScalar(.3).add(new THREE.Color(0x05060e));
  const light = color.clone().lerp(new THREE.Color(0xffffff), .55);
  scene.fog = new THREE.Fog(haze, 50, 210);
  const few = tier === 'low' ? .4 : tier === 'medium' ? .7 : 1;

  const camera = new THREE.PerspectiveCamera(66, 1, .1, 900);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: SKY_V, fragmentShader: SKY_F,
    uniforms: { uLow: { value: haze }, uHigh: { value: dark }, uSun: { value: light } },
  }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(light, 0x05060c, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(30, 40, -60);
  scene.add(sun);

  const names = features.length ? features : [name];
  const end = -60 - names.length * GAP; // the exit's z
  const pathX = (z) => Math.sin(z * .028) * 13;
  const pathY = (z) => 9 + Math.sin(z * .041) * 3;

  /* ---- Ground: a valley that follows the path ---- */
  const HILL = {
    ring: (x, z) => Math.sin(x * .09 + z * .03) * 3 + Math.sin(z * .07) * 1.5,
    waves: (x, z) => Math.sin(Math.hypot(x, (z % 80) + 40) * .28) * 1.6,
    crystal: (x, z) => Math.abs(Math.sin(x * .17) * Math.cos(z * .13)) * 7,
    radar: () => 0,
    graph: (x, z) => Math.sin(x * .12) * Math.sin(z * .1) * 3,
    pages: (x, z) => Math.round(Math.sin(x * .08) * 2 + Math.cos(z * .06) * 2) * 1.6,
    lens: (x, z) => Math.cos(x * .1) * Math.cos(z * .1) * 4,
  }[kind] || (() => 0);
  const height = (x, z) => {
    const off = Math.max(0, Math.abs(x - pathX(z)) - 12);
    return HILL(x, z) * Math.min(1, .25 + off * .04) + off * off * .006 - 2;
  };
  const length = -end + 260;
  const ground = new THREE.PlaneGeometry(230, length, Math.round(56 * few), Math.round(length / 4 * few));
  ground.rotateX(-Math.PI / 2);
  ground.translate(0, 0, 90 - length / 2);
  const p = ground.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  ground.computeVertexNormals();
  scene.add(new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ color: color.clone().multiplyScalar(.2), flatShading: true })));
  const grid = new THREE.Mesh(ground, new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: .17, depthWrite: false }));
  grid.position.y = .06;
  scene.add(grid);

  /* ---- Scenery ---- */
  const line = []; // pairs of points to link up
  const moving = [], pose = new THREE.Object3D();
  function props(geo, mat, count, place, animate) {
    count = Math.ceil(count * few);
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    const list = Array.from({ length: count }, (_, i) => {
      const z = rand(end - 60, 10), side = i % 2 ? 1 : -1;
      return { x: 0, y: 0, z, sx: 1, sy: 1, sz: 1, rx: 0, ry: 0, rz: 0, seed: Math.random() * TAU, ...place(z, side, i) };
    });
    const now = {}; // reused, so animating doesn't create garbage every frame
    const write = (t) => {
      list.forEach((o, i) => {
        const q = animate && t !== null ? Object.assign(now, o, animate(o, t)) : o;
        pose.position.set(q.x, q.y, q.z); pose.rotation.set(q.rx, q.ry, q.rz); pose.scale.set(q.sx, q.sy, q.sz);
        pose.updateMatrix();
        mesh.setMatrixAt(i, pose.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    write(null);
    if (animate) moving.push(write);
    scene.add(mesh);
    return list;
  }
  const solid = (k = .7) => new THREE.MeshLambertMaterial({ color: color.clone().multiplyScalar(k), flatShading: true });
  const lit = (o = .85) => new THREE.MeshBasicMaterial({ color: light, transparent: true, opacity: o });
  const beside = (z, side, near = 14, far = 60) => pathX(z) + side * rand(near, far);

  ({
    ring() { // a road through dunes, with arches over it
      props(new THREE.BoxGeometry(1, .1, 3.4), lit(), 90, (z, s, i) => { const zz = 6 - i * (-end + 40) / (90 * few); return { x: pathX(zz), y: height(pathX(zz), zz) + .3, z: zz, ry: Math.atan(Math.cos(zz * .028) * .364) }; });
      props(new THREE.TorusGeometry(25, .8, 8, 56, Math.PI), solid(.9), 12, (z, s, i) => { const zz = -10 - i * (-end) / (12 * few); return { x: pathX(zz), y: -2, z: zz - 15 }; });
      props(new THREE.ConeGeometry(4, 10, 5), solid(.35), 80, (z, s) => { const x = beside(z, s, 24, 80), k = rand(.5, 2); return { x, y: height(x, z) + 3 * k, z, sx: k, sy: k, sz: k, ry: rand(0, 6) }; });
    },
    waves() { // equaliser towers that move to a beat
      props(new THREE.BoxGeometry(2.2, 1, 2.2), solid(.8), 220, (z, s) => { const x = beside(z, s, 13, 60); return { x, y: height(x, z), z, tall: rand(4, 17) }; },
        (o, t) => { const h = o.tall * (.35 + .65 * Math.abs(Math.sin(t * 2.4 + o.z * .06 + o.seed * .15))); return { sy: h, y: o.y + h / 2 }; });
    },
    crystal() { // a canyon of crystals
      props(new THREE.OctahedronGeometry(1, 0), solid(1), 170, (z, s) => { const x = beside(z, s, 13, 60), k = rand(1.2, 4.5); return { x, y: height(x, z) + k, z, sx: k, sy: k * rand(1.8, 3.6), sz: k, rz: rand(-.35, .35), ry: rand(0, 6) }; });
      props(new THREE.OctahedronGeometry(.7, 0), lit(), 60, (z, s) => ({ x: beside(z, s, 6, 26), y: rand(8, 26), z }), (o, t) => ({ ry: t + o.seed, y: o.y + Math.sin(t + o.seed) }));
    },
    radar() { // towers with sweeping beams
      const towers = props(new THREE.CylinderGeometry(.7, 1.5, 1, 8), solid(.6), 54, (z, s) => { const x = beside(z, s, 16, 60), h = rand(9, 24); return { x, y: height(x, z) + h / 2, z, sy: h, h }; });
      props(new THREE.BoxGeometry(13, .22, .5).translate(6.5, 0, 0), lit(.7), 54, (z, s, i) => { const o = towers[i]; return { x: o.x, y: o.y + o.h / 2 + .5, z: o.z }; }, (o, t) => ({ ry: t * 1.3 + o.seed }));
    },
    graph() { // linked nodes overhead
      const nodes = props(new THREE.IcosahedronGeometry(1, 1), solid(1.1), 110, (z, s) => { const k = rand(.7, 2.4); return { x: beside(z, s, 11, 48), y: rand(3, 32), z, sx: k, sy: k, sz: k }; });
      nodes.forEach((a, i) => nodes.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 21).slice(0, 3).forEach((b) => line.push(a.x, a.y, a.z, b.x, b.y, b.z)));
    },
    pages() { // drifting sheets
      props(new THREE.BoxGeometry(5, 7, .16), new THREE.MeshLambertMaterial({ color: light, flatShading: true }), 130, (z, s) => ({ x: beside(z, s, 13, 55), y: rand(4, 34), z, rx: rand(-.4, .4), ry: rand(-1, 1), rz: rand(-.4, .4) }),
        (o, t) => ({ y: o.y + Math.sin(t * .8 + o.seed) * 1.4, ry: o.ry + Math.sin(t * .5 + o.seed) * .3 }));
    },
    lens() { // great rings and rising bubbles
      props(new THREE.TorusGeometry(1, .05, 10, 56), lit(), 26, (z, s) => { const k = rand(5, 13); return { x: beside(z, s, 17, 48), y: rand(6, 26), z, sx: k, sy: k, sz: k, ry: rand(-1, 1) }; }, (o, t) => ({ ry: o.ry + t * .3 }));
      props(new THREE.IcosahedronGeometry(1, 2), solid(1), 120, (z, s) => { const k = rand(.3, 1.7); return { x: beside(z, s, 9, 50), y: 0, z, sx: k, sy: k, sz: k }; }, (o, t) => ({ y: ((t * 3 + o.seed * 8) % 44) - 3 }));
    },
  }[kind] || (() => {}))();

  // Every world has this, even with nothing to link (a line of no length): a kind of material used by one
  // world only would be compiled on the way into it and make the flight stutter.
  const links = new THREE.BufferGeometry();
  links.setAttribute('position', new THREE.Float32BufferAttribute(line.length ? line : [0, 0, 0, 0, 0, 0], 3));
  const lines = new THREE.LineSegments(links, new THREE.LineBasicMaterial({ color: light, transparent: true, opacity: .5 }));
  lines.frustumCulled = false;
  scene.add(lines);

  /* ---- Gates and exit ---- */
  const ring = new THREE.TorusGeometry(5, .3, 12, 56);
  const gates = names.map((text, i) => {
    const z = -40 - i * GAP, x = pathX(z), y = pathY(z);
    const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color }));
    mesh.position.set(x, y, z);
    const sign = label(text, { width: Math.min(16, 5 + text.length * .55) });
    sign.position.set(x, y + 7.4, z);
    scene.add(mesh, sign);
    return { x, y, z, text, mesh, sign, done: false };
  });
  const exit = { x: pathX(end), y: pathY(end) + 1, z: end };
  const portal = new THREE.Group();
  portal.position.set(exit.x, exit.y, exit.z);
  [8, 7, 6].forEach((r, i) => portal.add(new THREE.Mesh(new THREE.TorusGeometry(r, .22, 6, 6 + i * 2), lit(.9 - i * .2))));
  portal.add(new THREE.Mesh(new THREE.CircleGeometry(7.6, 40), new THREE.MeshBasicMaterial({ color: light, transparent: true, opacity: .22, depthWrite: false })));
  scene.add(portal);
  const out = label('Back to space', { width: 13 });
  out.position.set(exit.x, exit.y + 11, exit.z);
  scene.add(out);

  const title = label(name, { size: 110, color: `#${light.getHexString()}`, width: Math.min(46, 14 + name.length * 2) });
  title.position.set(0, 54, -120);
  scene.add(title);

  /* ---- Drifting motes that stay around the camera ---- */
  const MOTES = Math.round(420 * few), BOX = 60;
  const motePos = new Float32Array(MOTES * 3).map(() => rand(-BOX, BOX));
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: light, size: .16, transparent: true, opacity: .8, depthWrite: false }));
  motes.frustumCulled = false;
  scene.add(motes);

  return {
    scene, camera, gates,
    // p: 0 at the way in, 1 at the exit. Returns the distance moved.
    ride(p, look, bank) {
      const z = 6 + (end - 6) * p, before = camera.position.z;
      camera.position.set(pathX(z), pathY(z), z);
      camera.lookAt(pathX(z - 22), pathY(z - 22), z - 22);
      camera.rotateY(-look.x * .3); // the pointer looks around
      camera.rotateX(look.y * .16);
      camera.rotateZ(bank + (pathX(z - 14) - pathX(z)) * -.008);
      return Math.abs(z - before);
    },
    update(t, dt, calm) {
      const c = camera.position;
      sky.position.copy(c);
      if (!calm) moving.forEach((write) => write(t));
      portal.children.forEach((m, i) => { m.rotation.z = calm ? 0 : t * (i % 2 ? .5 : -.4); });
      title.material.opacity = Math.min(1, Math.max(0, (c.z + 45) / 25)); // greets you, then clears the view
      gates.forEach((g) => {
        const s = g.done ? 1.12 : 1 + (calm ? 0 : Math.sin(t * 3) * .025);
        g.mesh.scale.setScalar(s);
        g.sign.material.opacity = 1 - Math.min(1, Math.max(0, (c.z - g.z - 38) / 14)); // only the next sign, so they never pile up
      });
      const wrap = (v, mid) => mid + ((v - mid + BOX) % (BOX * 2) + BOX * 2) % (BOX * 2) - BOX;
      for (let i = 0; i < MOTES * 3; i += 3) {
        motePos[i] = wrap(motePos[i], c.x);
        motePos[i + 1] = wrap(motePos[i + 1] + (calm ? 0 : dt * .8), c.y);
        motePos[i + 2] = wrap(motePos[i + 2], c.z);
      }
      moteGeo.attributes.position.needsUpdate = true;
    },
    pass(g, done) { g.done = done; g.mesh.material.color.copy(done ? light : color); },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
        if (o.isInstancedMesh) o.dispose();
      });
    },
  };
}
