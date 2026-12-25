// Extra effects layered over the universe: the "kr." particle intro, a particle emblem per project,
// warp streaks, shooting stars, planet hover / click, and a light-weight bloom.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* ---------------- Emblems: drawn on a 2D canvas, then sampled into particles ---------------- */
const SIZE = 256;
const ring = (g, x, y, r, a = 0, b = TAU) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
const dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const path = (g, ...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };

const EMBLEMS = {
  kr(g) { g.font = '800 150px Unbounded, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('kr.', 128, 132); },
  // motorcycle: two fat wheels, one solid body, fork and handlebar
  ring(g) {
    g.lineWidth = 16; ring(g, 56, 176, 36); ring(g, 200, 176, 36);
    g.beginPath(); [56, 176, 70, 112, 112, 126, 156, 96, 178, 128, 140, 180, 100, 180].forEach((v, i, p) => { if (!(i % 2)) g[i ? 'lineTo' : 'moveTo'](v, p[i + 1]); }); g.fill();
    path(g, 200, 176, 164, 78, 134, 70);
  },
  // loudspeaker with sound waves
  waves(g) {
    g.beginPath(); g.moveTo(36, 98); g.lineTo(74, 98); g.lineTo(128, 52); g.lineTo(128, 204); g.lineTo(74, 158); g.lineTo(36, 158); g.fill();
    g.lineWidth = 14; [34, 66, 98].forEach((r) => ring(g, 132, 128, r, -.85, .85));
  },
  // padlock
  crystal(g) {
    ring(g, 128, 96, 42, Math.PI, TAU); path(g, 86, 96, 86, 122); path(g, 170, 96, 170, 122);
    g.fillRect(64, 122, 128, 96); g.clearRect(120, 158, 16, 34); g.beginPath(); g.arc(128, 158, 15, 0, TAU); g.save(); g.clip(); g.clearRect(100, 130, 60, 60); g.restore();
  },
  // radar
  radar(g) { [34, 68, 104].forEach((r) => ring(g, 128, 128, r)); path(g, 128, 128, 204, 58); dot(g, 92, 92, 10); dot(g, 166, 170, 8); dot(g, 128, 128, 10); },
  // test graph
  graph(g) {
    const n = [[128, 40], [62, 104], [194, 104], [40, 196], [108, 190], [176, 200]];
    [[0, 1], [0, 2], [1, 3], [1, 4], [2, 4], [2, 5]].forEach(([a, b]) => path(g, ...n[a], ...n[b]));
    n.forEach(([x, y]) => dot(g, x, y, 17));
  },
  // document
  pages(g) { path(g, 70, 30, 154, 30, 192, 68, 192, 226, 70, 226, 70, 30); path(g, 154, 30, 154, 68, 192, 68); [100, 130, 160, 190].forEach((y, i) => path(g, 96, y, i % 2 ? 148 : 168, y)); },
  // magnifier
  lens(g) { g.lineWidth = 20; ring(g, 108, 106, 68); g.lineWidth = 32; path(g, 160, 160, 218, 218); },
};

function sample(kind, n, height) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineWidth = 9;
  g.lineCap = g.lineJoin = 'round';
  (EMBLEMS[kind] || EMBLEMS.kr)(g);
  const d = g.getImageData(0, 0, SIZE, SIZE).data;
  const px = [];
  for (let y = 0; y < SIZE; y += 2) for (let x = 0; x < SIZE; x += 2) if (d[(y * SIZE + x) * 4 + 3] > 128) px.push(x, y);
  const out = new Float32Array(n * 3);
  const k = height / SIZE;
  for (let i = 0; i < n; i++) {
    const j = ((Math.random() * px.length) / 2 | 0) * 2;
    out[i * 3] = (px[j] - SIZE / 2 + Math.random() * 2) * k;
    out[i * 3 + 1] = (SIZE / 2 - px[j + 1] + Math.random() * 2) * k;
    out[i * 3 + 2] = (Math.random() - .5) * .25;
  }
  return out;
}

const SWARM_V = /* glsl */`
  attribute vec3 aShape; attribute float aSeed;
  uniform float uTime, uPR, uForm, uExit, uSize; uniform vec3 uExitTo;
  varying float vA;
  float ease(float x){ return x * x * (3. - 2. * x); }
  void main(){
    float a = uTime * (.15 + aSeed * .25);
    vec3 p = position;
    p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
    float k = ease(clamp(uForm * 1.6 - aSeed * .6, 0., 1.));
    p = mix(p, aShape, k);
    p += vec3(sin(aSeed * 90. + uTime * 2.), cos(aSeed * 50. + uTime * 1.6), sin(aSeed * 20. + uTime)) * (.04 + sin(k * 3.14159) * .7);
    float x = ease(clamp(uExit * 1.6 - aSeed * .6, 0., 1.));
    p = mix(p, uExitTo, x);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((.6 + aSeed * 1.6) * uSize * uPR * (10. / max(-mv.z, .1)), 0., 24.);
    vA = (.45 + .55 * k) * (1. - x * .9);
  }`;
const SWARM_F = /* glsl */`
  uniform vec3 uColor; uniform float uOpacity; varying float vA;
  void main(){
    float d = length(gl_PointCoord - .5);
    if (d > .5) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.), smoothstep(.22, 0., d) * .55), smoothstep(.5, .08, d) * vA * uOpacity);
  }`;

export function createFx({ THREE, renderer, scene, camera, shared, planets, anchors, colors, kinds, tier, glow }) {
  const low = tier === 'low';
  const N = tier === 'high' ? 4200 : tier === 'medium' ? 2400 : 1200;
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  scene.add(camera); // so camera-space effects (logo, streaks) get drawn

  /* ---- Swarms ---- */
  function swarm(shape, orbitRadius, size) {
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * TAU, r = orbitRadius * (.8 + Math.pow(Math.random(), 2) * .7);
      pos.set([Math.cos(a) * r, (Math.random() - .5) * orbitRadius * .12, Math.sin(a) * r], i * 3);
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aShape', new THREE.BufferAttribute(shape, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime, uPR: shared.uPR, uForm: { value: 0 }, uExit: { value: 0 }, uSize: { value: size },
        uExitTo: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(0x3cf2c8) }, uOpacity: { value: 0 },
      },
      vertexShader: SWARM_V, fragmentShader: SWARM_F, ...additive, depthTest: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.visible = false;
    return { points, geo, u: mat.uniforms };
  }

  /* ---- "kr." intro ---- */
  const logoShape = sample('kr', N, 5.2);
  const logo = swarm(logoShape, 9, 2.7);
  logo.u.uColor.value.set(0x8dffe0);
  logo.points.position.z = -12;
  camera.add(logo.points);

  /* ---- Project emblems ---- */
  const shapes = kinds.map((k) => sample(k, N, 4.3));
  const emblem = shapes.length ? swarm(shapes[0], 5.5, 1.6) : null;
  if (emblem) scene.add(emblem.points);
  let shown = -1, since = 0, still = false;
  const shadeTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(2,3,8,1)'); r.addColorStop(.55, 'rgba(2,3,8,.85)'); r.addColorStop(1, 'rgba(2,3,8,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const shade = new THREE.Sprite(new THREE.SpriteMaterial({ map: shadeTex, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  shade.scale.setScalar(7);
  shade.renderOrder = 10;
  shade.visible = false;
  scene.add(shade);
  if (emblem) emblem.points.renderOrder = 11;
  function summon(i) {
    shown = i; since = 0;
    emblem.geo.attributes.aShape.array.set(shapes[i]);
    emblem.geo.attributes.aShape.needsUpdate = true;
    emblem.u.uColor.value.set(colors[i]).lerp(new THREE.Color(0xffffff), .65);
    emblem.points.position.copy(anchors[i]);
    emblem.points.position.z += 2.6;
    shade.position.copy(emblem.points.position);
  }

  /* ---- Warp streaks ---- */
  const STREAKS = low ? 140 : 420;
  const streakBase = Array.from({ length: STREAKS }, () => {
    const a = Math.random() * TAU, r = 3 + Math.random() * 14;
    return [Math.cos(a) * r, Math.sin(a) * r, -Math.random() * 60];
  });
  const streakPos = new Float32Array(STREAKS * 6), streakCol = new Float32Array(STREAKS * 6);
  for (let i = 0; i < STREAKS; i++) streakCol.set([.75, .88, 1, 0, 0, 0], i * 6); // bright head, faded tail
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  streakGeo.setAttribute('color', new THREE.BufferAttribute(streakCol, 3));
  const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ vertexColors: true, opacity: 0, ...additive }));
  streaks.frustumCulled = false;
  camera.add(streaks);
  let travel = 0, warp = 0;

  /* ---- Shooting stars ---- */
  const comets = Array.from({ length: low ? 1 : 3 }, () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array([.8, 1, .95, 0, 0, 0]), 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, opacity: 0, ...additive }));
    const head = glow(0xdffff6, 1.1, 0);
    line.frustumCulled = false;
    camera.add(line, head);
    return { line, head, wait: 1 + Math.random() * 6, t: 1, from: new THREE.Vector3(), dir: new THREE.Vector3() };
  });

  const dest = new THREE.Color(0x3cf2c8), white = new THREE.Color(0xffffff); // cursor trail and finale colours

  /* ---- Cursor trail: stardust that follows the pointer ---- */
  const TRAIL = low ? 0 : 420;
  const trailPos = new Float32Array(TRAIL * 3), trailCol = new Float32Array(TRAIL * 3);
  const dust = Array.from({ length: TRAIL }, () => ({ life: 0, vx: 0, vy: 0, r: 0, g: 0, b: 0 }));
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
  const dotTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(.3, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ map: dotTex, size: .14, vertexColors: true, depthTest: false, ...additive }));
  trail.frustumCulled = false;
  if (TRAIL) camera.add(trail);
  let nextDust = 0, lastX = 9, lastY = 9;

  /* ---- Finale: a giant "kr." in every project's colour over the last section ---- */
  const finale = swarm(logoShape, 8, 2.6);
  finale.points.position.z = -12;
  camera.add(finale.points);
  let fin = 0, finColor = 0;

  /* ---- Asteroid fields in the gaps between worlds, so flights have something to rush past ---- */
  const PER_GAP = tier === 'high' ? 46 : tier === 'medium' ? 20 : 0;
  const rocks = [];
  let belt = null;
  const rockPose = new THREE.Object3D();
  if (PER_GAP && anchors.length) {
    scene.add(new THREE.HemisphereLight(0x8fb8ff, 0x080a14, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-4, 6, 8);
    scene.add(sun); // only the rocks are lit materials, so nothing else changes
    belt = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), PER_GAP * anchors.length);
    belt.frustumCulled = false;
    const tint = new THREE.Color();
    anchors.forEach((a, i) => {
      for (let k = 0; k < PER_GAP; k++) {
        const angle = Math.random() * TAU, r = 9 + Math.random() * 13; // never closer than 9 to the flight line
        rocks.push({
          x: Math.cos(angle) * r * 1.25, y: Math.sin(angle) * r * .8, z: a.z + 12 + Math.random() * 15,
          s: .12 + Math.pow(Math.random(), 3) * .75, rx: Math.random() * TAU, ry: Math.random() * TAU, spin: (Math.random() - .5) * .8,
        });
        belt.setColorAt(rocks.length - 1, tint.set(colors[i]).lerp(new THREE.Color(0x6a7390), .82));
      }
    });
    scene.add(belt);
  }
  let rockTime = 0;

  /* ---- Hover / click on planets ---- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(9, 9);
  const hover = planets.map(() => 0);
  let over = -1;
  const burst = new THREE.Mesh(new THREE.RingGeometry(.96, 1, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, opacity: 0, side: THREE.DoubleSide, ...additive }));
  scene.add(burst);
  let burstT = 1;

  function poke() {
    if (over < 0 || still) return false;
    summon(over);
    burst.position.copy(anchors[over]);
    burst.material.color.set(colors[over]);
    burstT = 0;
    shared.uPulse.value = 1.4;
    return true;
  }

  /* ---- Bloom: the scene again at quarter size, blurred and added on top ---- */
  let bloom = null;
  if (tier === 'high') { // phones and weaker devices skip it
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const a = new THREE.WebGLRenderTarget(4, 4), b = rt(), c = rt(), d = rt(), e = rt();
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    const vert = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    const blur = new THREE.ShaderMaterial({
      uniforms: { tex: { value: null }, step: { value: new THREE.Vector2() }, cut: { value: 0 } },
      vertexShader: vert, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`
        uniform sampler2D tex; uniform vec2 step; uniform float cut; varying vec2 vUv;
        vec3 pick(vec2 o){ return max(texture2D(tex, vUv + o).rgb - cut, 0.); }
        void main(){
          vec3 s = pick(vec2(0.)) * .227;
          s += (pick(step * 1.385) + pick(-step * 1.385)) * .316;
          s += (pick(step * 3.231) + pick(-step * 3.231)) * .070;
          gl_FragColor = vec4(s, 1.);
        }`,
    });
    const add = new THREE.ShaderMaterial({
      uniforms: { near: { value: c.texture }, far: { value: e.texture }, k: { value: 1 } },
      vertexShader: vert, ...additive, depthTest: false,
      fragmentShader: 'uniform sampler2D near, far; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = vec4((texture2D(near, vUv).rgb * .5 + texture2D(far, vUv).rgb * .6) * k, 1.); }',
    });
    const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quad, quadCam); };
    const blurPass = (src, dst, x, y, cut = 0) => { blur.uniforms.tex.value = src.texture; blur.uniforms.step.value.set(x, y); blur.uniforms.cut.value = cut; pass(blur, dst); };
    const size = new THREE.Vector2();
    let w = 0, h = 0;
    bloom = () => {
      renderer.getDrawingBufferSize(size);
      const nw = Math.max(4, size.x >> 2), nh = Math.max(4, size.y >> 2);
      if (nw !== w || nh !== h) { w = nw; h = nh; a.setSize(w, h); b.setSize(w, h); c.setSize(w, h); d.setSize(w >> 1, h >> 1); e.setSize(w >> 1, h >> 1); }
      const pr = shared.uPR.value;
      shared.uPR.value = pr / 4; // keep particles the same relative size in the small copy
      renderer.setRenderTarget(a);
      renderer.render(scene, camera);
      shared.uPR.value = pr;
      blurPass(a, b, 1 / w, 0, .22);
      blurPass(b, c, 0, 1 / h);
      blurPass(c, d, 2 / w, 0);
      blurPass(d, e, 0, 2 / h);
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      pass(add, null);
      renderer.autoClear = true;
    };
  }
  let bloomOn = !!bloom;

  const v = new THREE.Vector3();

  return {
    poke,
    get over() { return over; },
    disableBloom() { bloomOn = false; },
    setPointer(x, y) { ndc.set(x, y); },
    update(dt, { speed, reduce, intro, index, core, toward, ending }) {
      still = reduce;
      if (reduce) { shown = -1; burstT = 1; if (emblem) emblem.u.uOpacity.value = 0; }
      /* intro logo: form, hold, then pour into the core */
      logo.points.visible = !reduce && intro < .6;
      if (logo.points.visible) {
        logo.u.uForm.value = smooth(0, .24, intro);
        logo.u.uExit.value = smooth(.36, .56, intro);
        logo.u.uOpacity.value = smooth(0, .06, intro) * (1 - smooth(.5, .58, intro));
        camera.updateMatrixWorld();
        logo.u.uExitTo.value.copy(core.position);
        logo.points.worldToLocal(logo.u.uExitTo.value);
        logo.points.scale.setScalar(Math.min(1, camera.aspect * 1.05));
      }

      /* emblem: forms on arrival, then drifts back into orbit */
      if (emblem) {
        // on narrow screens the project card covers the planet, so only a tap summons it there
        if (!reduce && intro >= 1 && index >= 0 && index !== shown && camera.aspect > .9) {
          summon(index);
          burst.position.copy(anchors[index]); // every arrival lands with a shockwave
          burst.material.color.set(colors[index]);
          burstT = 0;
        }
        if (index < 0 && over < 0) shown = -1;
        since += dt;
        const form = smooth(0, 1.3, since) * (1 - smooth(3.4, 4.6, since));
        const live = shown >= 0 ? 1 - smooth(5.5, 7, since) : 0;
        emblem.u.uForm.value = form;
        emblem.u.uOpacity.value += (live * (.25 + form * .6) - emblem.u.uOpacity.value) * Math.min(1, dt * 5);
        emblem.points.visible = emblem.u.uOpacity.value > .01;
        shade.material.opacity = emblem.points.visible ? form * .85 : 0;
        shade.visible = shade.material.opacity > .01;
      }

      /* warp streaks */
      warp += ((reduce ? 0 : smooth(.08, .7, speed)) - warp) * Math.min(1, dt * 6);
      streaks.visible = warp > .01;
      if (streaks.visible) {
        travel += dt * (20 + warp * 90);
        for (let i = 0; i < STREAKS; i++) {
          const [x, y, z] = streakBase[i];
          const zz = ((z + travel) % 60 + 60) % 60 - 62;
          const o = i * 6;
          streakPos[o] = streakPos[o + 3] = x;
          streakPos[o + 1] = streakPos[o + 4] = y;
          streakPos[o + 2] = zz;
          streakPos[o + 5] = zz - .3 - warp * 7;
        }
        streakGeo.attributes.position.needsUpdate = true;
        streaks.material.opacity = warp * .8;
      }

      dest.set(toward >= 0 && toward < colors.length ? colors[toward] : 0x3cf2c8);

      /* cursor trail */
      if (TRAIL) {
        trail.visible = !reduce;
        const halfH = Math.tan(camera.fov * Math.PI / 360) * 10, halfW = halfH * camera.aspect;
        const inside = Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
        const moved = inside && Math.abs(lastX) <= 1 ? Math.hypot(ndc.x - lastX, ndc.y - lastY) : 0;
        const spawn = reduce ? 0 : Math.min(14, Math.ceil(moved * 160));
        for (let s = 0; s < spawn; s++) {
          const i = nextDust = (nextDust + 1) % TRAIL, d = dust[i], f = s / spawn;
          trailPos[i * 3] = (lastX + (ndc.x - lastX) * f) * halfW;
          trailPos[i * 3 + 1] = (lastY + (ndc.y - lastY) * f) * halfH;
          trailPos[i * 3 + 2] = -10;
          d.life = 1; d.vx = (Math.random() - .5) * 1.1; d.vy = (Math.random() - .5) * 1.1;
          const w = Math.random() * .6;
          d.r = dest.r + (1 - dest.r) * w; d.g = dest.g + (1 - dest.g) * w; d.b = dest.b + (1 - dest.b) * w;
        }
        lastX = ndc.x; lastY = ndc.y;
        for (let i = 0; i < TRAIL; i++) {
          const d = dust[i];
          d.life = Math.max(0, d.life - dt * 1.1);
          trailPos[i * 3] += d.vx * dt; trailPos[i * 3 + 1] += (d.vy - .35) * dt;
          const k = d.life * d.life;
          trailCol[i * 3] = d.r * k; trailCol[i * 3 + 1] = d.g * k; trailCol[i * 3 + 2] = d.b * k;
        }
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.attributes.color.needsUpdate = true;
      }

      /* finale: reduced motion shows it already formed and still */
      fin += (ending - fin) * (reduce ? 1 : Math.min(1, dt * 1.4));
      finale.points.visible = fin > .02;
      if (finale.points.visible) {
        finale.u.uForm.value = reduce ? 1 : fin;
        finale.u.uOpacity.value = smooth(0, .5, fin);
        const narrow = camera.aspect < .9;
        finale.points.position.y = Math.tan(camera.fov * Math.PI / 360) * 12 * (narrow ? .54 : .48); // above the closing words
        finale.points.scale.setScalar(Math.min(.82, camera.aspect * 1.15));
        finale.u.uSize.value = narrow ? 1.2 : 2.6;
        finale.u.uColor.value.set(0x8dffe0);
        finale.points.rotation.set(0, 0, 0);
        if (!reduce && colors.length) {
          finColor = (finColor + dt * .45) % colors.length;
          const a = Math.floor(finColor);
          finale.u.uColor.value.set(colors[a]).lerp(dest.set(colors[(a + 1) % colors.length]), finColor - a).lerp(white, .3);
          if (Math.abs(ndc.x) <= 1) finale.points.rotation.set(-ndc.y * .2, ndc.x * .35, 0);
        }
      }

      if (belt) {
        rockTime += reduce ? 0 : dt;
        rocks.forEach((r, i) => {
          rockPose.position.set(r.x, r.y, r.z);
          rockPose.rotation.set(r.rx + rockTime * r.spin, r.ry + rockTime * r.spin * .7, 0);
          rockPose.scale.setScalar(r.s);
          rockPose.updateMatrix();
          belt.setMatrixAt(i, rockPose.matrix);
        });
        belt.instanceMatrix.needsUpdate = true;
      }

      /* shooting stars */
      comets.forEach((c) => {
        if (reduce) { c.line.visible = c.head.visible = false; return; }
        if (c.t >= 1) {
          c.wait -= dt;
          if (c.wait > 0) { c.line.visible = c.head.visible = false; return; }
          c.t = 0; c.wait = 3 + Math.random() * 8;
          c.from.set((Math.random() - .3) * 40, 6 + Math.random() * 12, -40);
          c.dir.set(-14 - Math.random() * 12, -7 - Math.random() * 6, 0);
        }
        c.t = Math.min(1, c.t + dt * .9);
        const p = c.line.geometry.attributes.position;
        v.copy(c.from).addScaledVector(c.dir, c.t);
        p.setXYZ(0, v.x, v.y, v.z);
        c.head.position.copy(v);
        v.addScaledVector(c.dir, -.22);
        p.setXYZ(1, v.x, v.y, v.z);
        p.needsUpdate = true;
        const fade = Math.sin(c.t * Math.PI);
        c.line.material.opacity = fade;
        c.head.material.opacity = fade * .8;
        c.line.visible = c.head.visible = true;
      });

      /* planet hover */
      ray.setFromCamera(ndc, camera);
      over = -1;
      planets.forEach((p, i) => {
        const near = camera.position.distanceTo(anchors[i]) < 24;
        if (near && over < 0 && ray.ray.distanceSqToPoint(anchors[i]) < 4.5) over = i;
        hover[i] += ((over === i && !reduce ? 1 : 0) - hover[i]) * Math.min(1, dt * 7);
        p.group.scale.setScalar(1 + hover[i] * .14);
        p.group.visible = reduce || intro > .55; // leave the stage to the logo during the intro
      });
      burstT = Math.min(1, burstT + dt * 1.1);
      burst.scale.setScalar(1.6 + burstT * 9);
      burst.material.opacity = (1 - burstT) * .8;
      burst.visible = burstT < 1;
      burst.quaternion.copy(camera.quaternion);
    },
    render(tint) {
      renderer.render(scene, camera);
      if (bloomOn) bloom(tint);
    },
  };
}
