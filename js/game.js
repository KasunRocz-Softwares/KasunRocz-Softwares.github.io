// Star Courier: a short flight through every project's sector. Catch sparks, shoot or dodge rocks,
// and thread the gate at the end of each sector. Loaded only when a visitor presses Play.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';

const SECTOR = 13;      // seconds of flying before a sector's gate appears
const FAR = -130;       // where things appear
const BEST = 'kr-game-best';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rand = (a, b) => a + Math.random() * (b - a);

// worlds: [{ name, accent, id }]
export function createGame({ el, worlds, tier, isReduced, sound, onOpen, onClose, onVisit }) {
  /* ---- Page ---- */
  const canvas = el('canvas', { class: 'game-canvas', 'aria-hidden': 'true' });
  const scoreEl = el('b', { text: '0' }), comboEl = el('span', { class: 'game-combo' });
  const shieldEl = el('span', { class: 'game-shields' });
  const sectorEl = el('span', { class: 'game-sector' });
  const toast = el('p', { class: 'game-toast', role: 'status' });
  const muteBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button' });
  const pauseBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Pause' });
  const closeBtn = el('button', { class: 'btn btn-ghost btn-sm', type: 'button', text: 'Exit' });
  const panel = el('div', { class: 'game-panel', 'aria-live': 'polite' });
  const dialog = el('dialog', { class: 'game', 'aria-label': 'Star Courier game' }, canvas,
    el('div', { class: 'game-hud' },
      el('div', { class: 'game-stats' }, el('span', { class: 'game-score' }, scoreEl, comboEl), shieldEl, sectorEl),
      el('div', { class: 'game-buttons' }, muteBtn, pauseBtn, closeBtn)),
    toast, panel);
  document.body.append(dialog);

  /* ---- Scene ---- */
  const low = tier === 'low';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tier === 'high' ? 2 : 1.25));
  renderer.setClearColor(0x04050a);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x04050a, 60, 135);
  const camera = new THREE.PerspectiveCamera(62, 1, .1, 300);
  scene.add(new THREE.HemisphereLight(0xb8ccff, 0x10131f, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-5, 8, 6);
  scene.add(sun);
  const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
  const accent = new THREE.Color(0x3cf2c8), tmpColor = new THREE.Color();
  const pose = new THREE.Object3D();

  const dot = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  const ship = new THREE.Group();
  const hull = new THREE.MeshStandardMaterial({ color: 0xe9eefc, metalness: .3, roughness: .35, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3cf2c8, emissive: 0x3cf2c8, emissiveIntensity: .7, flatShading: true });
  const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); ship.add(m); return m; };
  part(new THREE.ConeGeometry(.42, 2.2, 6).rotateX(-Math.PI / 2), hull, 0, 0, -.3);
  part(new THREE.OctahedronGeometry(.3), trim, 0, .26, 0).scale.set(.8, .7, 1.7);
  [-1, 1].forEach((s) => {
    part(new THREE.BoxGeometry(1.25, .08, .75), hull, s * .75, -.05, .45).rotation.set(0, -s * .45, s * .12);
    part(new THREE.BoxGeometry(.12, .36, .8), trim, s * 1.32, .04, .72);
  });
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0x3cf2c8, ...additive }));
  flame.position.z = 1.1;
  ship.add(flame);
  scene.add(ship);

  // one pool per kind of thing; `on` marks the ones in play
  function pool(count, geo, mat) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const items = Array.from({ length: count }, () => ({ on: false, x: 0, y: 0, z: 0, r: 1, spin: 0, a: 0, color: new THREE.Color() }));
    items.forEach((o, i) => mesh.setColorAt(i, o.color));
    return {
      items,
      spawn(props) { const o = items.find((it) => !it.on); if (o) Object.assign(o, { on: true, a: Math.random() * 6, spin: rand(-2, 2) }, props); return o; },
      clear() { items.forEach((o) => { o.on = false; }); },
      draw(stretch = 1) {
        items.forEach((o, i) => {
          pose.position.set(o.x, o.y, o.z);
          pose.rotation.set(stretch === 1 ? o.a : 0, stretch === 1 ? o.a * .7 : 0, 0);
          pose.scale.set(o.r, o.r, o.r * stretch);
          if (!o.on) pose.scale.setScalar(0);
          pose.updateMatrix();
          mesh.setMatrixAt(i, pose.matrix);
          mesh.setColorAt(i, o.color);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  const rocks = pool(48, new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }));
  const sparks = pool(48, new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial());
  const shots = pool(24, new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial());

  const STARS = low ? 250 : 700;
  const starPos = new Float32Array(STARS * 6);
  for (let i = 0; i < STARS; i++) {
    const a = Math.random() * 7, r = rand(9, 70);
    starPos[i * 6] = starPos[i * 6 + 3] = Math.cos(a) * r;
    starPos[i * 6 + 1] = starPos[i * 6 + 4] = Math.sin(a) * r;
    starPos[i * 6 + 2] = rand(FAR, 10);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.LineSegments(starGeo, new THREE.LineBasicMaterial({ color: 0xaebdff, opacity: .95, ...additive }));
  stars.frustumCulled = false;
  scene.add(stars);

  // a still backdrop: distant stars, and clouds that take on each sector's colour
  const farPos = new Float32Array((low ? 300 : 1100) * 3);
  for (let i = 0; i < farPos.length; i += 3) { farPos[i] = rand(-190, 190); farPos[i + 1] = rand(-120, 120); farPos[i + 2] = -150; }
  const farGeo = new THREE.BufferGeometry();
  farGeo.setAttribute('position', new THREE.BufferAttribute(farPos, 3));
  scene.add(new THREE.Points(farGeo, new THREE.PointsMaterial({ map: dot, color: 0xcdd8ff, size: 1.3, fog: false, ...additive })));
  const clouds = [[-45, 22, 150, .3], [50, -18, 170, .22], [5, 5, 60, .3]].map(([x, y, size, opacity]) => {
    const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, opacity, fog: false, ...additive }));
    c.position.set(x, y, -160); c.scale.set(size, size * .7, 1);
    scene.add(c);
    return c;
  });

  const BITS = low ? 80 : 260;
  const bitPos = new Float32Array(BITS * 3).fill(999), bitCol = new Float32Array(BITS * 3);
  const bits = Array.from({ length: BITS }, () => ({ life: 0, v: new THREE.Vector3(), c: new THREE.Color() }));
  const bitGeo = new THREE.BufferGeometry();
  bitGeo.setAttribute('position', new THREE.BufferAttribute(bitPos, 3));
  bitGeo.setAttribute('color', new THREE.BufferAttribute(bitCol, 3));
  const bitMesh = new THREE.Points(bitGeo, new THREE.PointsMaterial({ map: dot, size: .55, vertexColors: true, ...additive }));
  bitMesh.frustumCulled = false;
  scene.add(bitMesh);
  let nextBit = 0;
  function burst(x, y, z, color, count) {
    if (low || isReduced()) count = Math.ceil(count / 3);
    for (let i = 0; i < count; i++) {
      const k = nextBit = (nextBit + 1) % BITS, b = bits[k];
      bitPos[k * 3] = x; bitPos[k * 3 + 1] = y; bitPos[k * 3 + 2] = z;
      b.life = 1; b.c.copy(color); b.v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 13));
    }
  }

  // each sector ends at its project's gate, with the planet beside it
  const gate = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const planetMat = new THREE.MeshStandardMaterial({ roughness: .6, flatShading: true });
  const shellMat = new THREE.MeshBasicMaterial({ wireframe: true, opacity: .35, ...additive });
  gate.add(new THREE.Mesh(new THREE.TorusGeometry(2.7, .14, 10, 48), ringMat));
  const planet = new THREE.Mesh(new THREE.IcosahedronGeometry(7, 3), planetMat);
  planet.add(new THREE.Mesh(new THREE.IcosahedronGeometry(8.4, 1), shellMat));
  gate.add(planet);
  gate.visible = false;
  scene.add(gate);

  /* ---- State ---- */
  let mode = 'ready'; // ready | playing | paused | over
  let score, combo, streak, shields, sector, clock, spawnIn, sparkIn, hurt, shake, cool, speed = 0, reached, raf = 0, last = 0, toastTimer = 0;
  let bx = 7, by = 3.6;
  const pos = { x: 0, y: 0 }, want = { x: 0, y: 0 }, keys = new Set();
  let firing = false, drag = null;
  let best = 0;
  try { best = Number(localStorage.getItem(BEST)) || 0; } catch { /* storage blocked */ }

  const world = () => worlds[sector % worlds.length];
  function hud() {
    scoreEl.textContent = score.toLocaleString('en');
    comboEl.textContent = combo > 1 ? ` ×${combo}` : '';
    shieldEl.textContent = '◆'.repeat(shields) + '◇'.repeat(Math.max(0, 3 - shields));
    shieldEl.setAttribute('aria-label', `${shields} shields left`);
    shieldEl.setAttribute('role', 'img');
    sectorEl.textContent = `To ${world().name}`;
  }
  function say(text) {
    toast.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 2200);
  }
  function tint() {
    accent.set(world().accent);
    dialog.style.setProperty('--accent', world().accent);
    trim.color.copy(accent); trim.emissive.copy(accent);
    flame.material.color.copy(accent);
    ringMat.color.copy(accent); shellMat.color.copy(accent);
    clouds.forEach((c, i) => c.material.color.copy(accent).lerp(tmpColor.set(0x3a4dff), i === 1 ? .7 : .15));
    planetMat.color.copy(accent).multiplyScalar(.45);
  }

  function reset() {
    [rocks, sparks, shots].forEach((p) => p.clear());
    score = 0; combo = 1; streak = 0; shields = 3; sector = 0; clock = 0; spawnIn = 1; sparkIn = .3; hurt = 0; shake = 0; cool = 0;
    reached = 0; pos.x = pos.y = want.x = want.y = 0; gate.visible = false; firing = false; drag = null; keys.clear();
    ship.visible = true;
    tint(); hud();
  }

  function setMode(m) {
    mode = m;
    pauseBtn.hidden = m === 'over' || m === 'ready';
    pauseBtn.textContent = m === 'paused' ? 'Resume' : 'Pause';
    panel.hidden = m === 'playing';
    if (m !== 'playing') { firing = false; drag = null; keys.clear(); speed = m === 'ready' ? 14 : 0; }
  }

  const fill = (...kids) => panel.replaceChildren(...kids.filter(Boolean));
  const button = (text, fn, primary) => { const b = el('button', { class: `btn ${primary ? 'btn-primary' : 'btn-ghost'}`, type: 'button', text }); b.addEventListener('click', fn); return b; };
  const start = () => { reset(); setMode('playing'); say(`Next stop: ${world().name}`); canvasFocus(); };
  const canvasFocus = () => { document.activeElement?.blur?.(); };

  function readyPanel() {
    const touch = matchMedia('(pointer: coarse)').matches;
    fill(
      el('p', { class: 'kicker', text: '// Mini-game' }),
      el('h2', { text: 'Star Courier' }),
      el('p', { text: `Fly through ${worlds.length === 1 ? 'the project sector' : `all ${worlds.length} project sectors`}. Catch the sparks, avoid the rocks, and thread each gate.` }),
      el('p', { class: 'game-keys', text: touch ? 'Drag anywhere to steer. You fire while touching.' : 'Move the mouse or use the arrow keys to steer. Hold click or Space to fire. P pauses.' }),
      best ? el('p', { class: 'mono', text: `Your best: ${best.toLocaleString('en')}` }) : null,
      el('div', { class: 'g-actions' }, button('Start flying', start, true)));
    panel.querySelector('button').focus();
  }

  function finish(won) {
    setMode('over');
    const record = score > best;
    if (record) { best = score; try { localStorage.setItem(BEST, String(best)); } catch { /* storage blocked */ } }
    const seen = worlds.slice(0, reached);
    const chips = el('div', { class: 'game-worlds' }, ...seen.map((w) => {
      const b = button(w.name, () => { dialog.close(); onVisit(w); });
      b.className = 'game-world';
      b.style.setProperty('--accent', w.accent);
      return b;
    }));
    fill(
      el('p', { class: 'kicker', text: won ? '// Every world reached' : '// Ship lost' }),
      el('h2', { text: score.toLocaleString('en') }),
      el('p', { text: record ? 'New personal best!' : `Your best: ${best.toLocaleString('en')}` }),
      seen.length ? el('p', { class: 'game-keys', text: 'Worlds you reached. Pick one to see what it does:' }) : null,
      seen.length ? chips : null,
      el('div', { class: 'g-actions' }, button('Fly again', start, true), button('Back to the site', () => dialog.close())));
    panel.querySelector('.btn-primary').focus();
    toast.textContent = '';
  }

  function pause() {
    if (mode !== 'playing') return;
    setMode('paused');
    fill(el('h2', { text: 'Paused' }), el('div', { class: 'g-actions' }, button('Keep flying', resume, true)));
    panel.querySelector('button').focus();
  }
  function resume() { setMode('playing'); canvasFocus(); }

  /* ---- Rules, one step ---- */
  function step(dt) {
    clock += dt;
    speed = Math.min(66, 30 + sector * 3.6 + clock * .25);
    const flying = clock < SECTOR;

    // steer: keys nudge the target, pointer sets it
    const kx = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    const ky = (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0);
    want.x = clamp(want.x + kx * 15 * dt, -bx, bx);
    want.y = clamp(want.y + ky * 12 * dt, -by, by);
    const k = 1 - Math.exp(-dt * 10);
    const dx = (want.x - pos.x) * k, dy = (want.y - pos.y) * k;
    pos.x += dx; pos.y += dy;
    const lean = clamp(dx / Math.max(dt, .001) * .05, -.8, .8);
    ship.rotation.z += (-lean - ship.rotation.z) * k;
    ship.rotation.x += (clamp(dy / Math.max(dt, .001) * .03, -.4, .4) - ship.rotation.x) * k;

    cool -= dt;
    if ((firing || keys.has('Space')) && cool <= 0) {
      cool = .17;
      const s = shots.spawn({ x: pos.x, y: pos.y, z: -1.6, r: .13 });
      if (s) s.color.copy(accent).lerp(tmpColor.set(0xffffff), .5);
      sound.blip(760, .07, 'square', .035);
    }

    // some rocks head for where the ship is, so sitting still isn't safe
    if (flying && (spawnIn -= dt) <= 0) {
      spawnIn = rand(.5, 1) * Math.max(.34, .8 - sector * .065);
      const aimed = Math.random() < .4;
      const o = rocks.spawn({ x: aimed ? pos.x : rand(-bx, bx) * 1.1, y: aimed ? pos.y : rand(-by, by) * 1.1, z: FAR, r: rand(.6, 1.35) });
      if (o) o.color.set(0x8a93ad).lerp(accent, .25);
    }
    if (flying && (sparkIn -= dt) <= 0) {
      sparkIn = rand(1.3, 2);
      const repair = shields < 3 && Math.random() < .16;
      const x = rand(-bx, bx) * .85, y = rand(-by, by) * .85, bend = rand(-1, 1);
      for (let i = 0; i < (repair ? 1 : 5); i++) {
        const o = sparks.spawn({ x: clamp(x + Math.sin(i * .6) * bend * 2, -bx, bx), y, z: FAR - i * 5, r: repair ? .62 : .34, repair });
        if (o) repair ? o.color.set(0xffffff) : o.color.copy(accent);
      }
    }

    const move = speed * dt;
    hurt = Math.max(0, hurt - dt);
    shots.items.forEach((s) => {
      if (!s.on) return;
      const from = s.z;
      s.z -= 110 * dt;
      if (s.z < FAR) { s.on = false; return; }
      const hit = rocks.items.find((r) => r.on && r.z < from + r.r + move && r.z > s.z - r.r && Math.hypot(r.x - s.x, r.y - s.y) < r.r + .45);
      if (!hit) return;
      s.on = hit.on = false;
      score += 20 * combo;
      burst(hit.x, hit.y, hit.z, hit.color, 16);
      sound.blip(150, .16, 'sawtooth', .07);
    });
    rocks.items.forEach((o) => {
      if (!o.on) return;
      o.z += move; o.a += o.spin * dt;
      if (o.z > 12) { o.on = false; return; }
      if (hurt > 0 || o.z < -1 - o.r || o.z - move > 1 + o.r || Math.hypot(o.x - pos.x, o.y - pos.y) > o.r * .85 + .5) return;
      o.on = false;
      shields--; combo = 1; streak = 0; hurt = 1.6; shake = 1;
      burst(pos.x, pos.y, 0, tmpColor.set(0xff6f61), 34);
      sound.blip(70, .4, 'sawtooth', .2);
    });
    sparks.items.forEach((o) => {
      if (!o.on) return;
      o.z += move; o.a += 3 * dt;
      if (o.z > 12) { o.on = false; if (!o.repair) streak = 0; return; }
      if (o.z < -1.5 || o.z - move > 1.5 || Math.hypot(o.x - pos.x, o.y - pos.y) > 1.35) return;
      o.on = false;
      if (o.repair) { shields = Math.min(3, shields + 1); say('Shield repaired'); } else {
        streak++;
        if (streak % 8 === 0 && combo < 5) combo++;
        score += 10 * combo;
      }
      burst(o.x, o.y, o.z, o.color, 7);
      sound.blip(520 + (streak % 8) * 70, .12, 'sine', .1);
    });

    if (shields <= 0) {
      burst(pos.x, pos.y, 0, accent, 90);
      ship.visible = false;
      hud();
      finish(false);
      return;
    }

    // the gate
    if (!flying && !gate.visible) {
      gate.visible = true;
      gate.position.set(rand(-bx, bx) * .5, rand(-by, by) * .4, FAR);
      planet.position.set((gate.position.x > 0 ? -1 : 1) * 15, 2, -8);
    }
    if (gate.visible) {
      const before = gate.position.z;
      gate.position.z += move;
      planet.rotation.y += dt * .3;
      if (before < 0 && gate.position.z >= 0) {
        const name = world().name;
        const through = Math.hypot(gate.position.x - pos.x, gate.position.y - pos.y) < 2.7;
        if (through) { score += 250 * combo; burst(gate.position.x, gate.position.y, -1, accent, 60); }
        say(through ? `${name}: perfect gate!` : `Reached ${name}`);
        sound.chime(sector);
        reached++;
        if (reached >= worlds.length) { hud(); finish(true); return; }
        sector++; clock = 0; spawnIn = 1.2;
        tint();
      }
    }
    hud();
  }

  /* ---- Drawing ---- */
  function draw(dt, now) {
    const calm = isReduced();
    if (mode === 'ready' || mode === 'over') speed += (14 - speed) * Math.min(1, dt * 2);
    const flow = mode === 'paused' ? 0 : speed * dt;
    const streakLen = calm ? .15 : .2 + speed * .035;
    for (let i = 0; i < STARS; i++) {
      const o = i * 6;
      starPos[o + 2] += flow * (calm ? .4 : 1);
      if (starPos[o + 2] > 12) starPos[o + 2] = FAR;
      starPos[o + 5] = starPos[o + 2] - streakLen;
    }
    starGeo.attributes.position.needsUpdate = true;

    if (gate.visible && mode !== 'playing' && mode !== 'paused') gate.position.z += flow;
    if (gate.position.z > 30) gate.visible = false;
    if (mode !== 'paused') bits.forEach((b, i) => {
      if (b.life <= 0) return;
      b.life -= dt * 1.5;
      bitPos[i * 3] += b.v.x * dt; bitPos[i * 3 + 1] += b.v.y * dt; bitPos[i * 3 + 2] += (b.v.z + speed * .2) * dt;
      const f = Math.max(0, b.life);
      bitCol[i * 3] = b.c.r * f; bitCol[i * 3 + 1] = b.c.g * f; bitCol[i * 3 + 2] = b.c.b * f;
    });
    bitGeo.attributes.position.needsUpdate = bitGeo.attributes.color.needsUpdate = true;

    rocks.draw(); sparks.draw(); shots.draw(9);
    ship.position.set(pos.x, pos.y + (mode === 'ready' ? Math.sin(now / 700) * .2 : 0), 0);
    // after a hit the hull dims instead of flashing when motion is reduced
    hull.emissive.setHex(hurt > 0 && (calm || Math.sin(now / 45) > 0) ? 0xa32018 : 0);
    flame.scale.setScalar(.6 + (calm ? 0 : Math.random() * .25) + speed * .006);
    shake = Math.max(0, shake - dt * 2.5);
    const s = calm ? 0 : shake * .35;
    camera.position.x = pos.x * .35 + rand(-s, s);
    camera.position.y = 1.3 + pos.y * .3 + rand(-s, s);
    camera.lookAt(pos.x * .25, pos.y * .2, -20);
    renderer.render(scene, camera);
  }

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000 || 0);
    last = now;
    if (mode === 'playing') step(dt);
    draw(dt, now);
    raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const back = camera.aspect < .9 ? 13 : 9.5;
    camera.position.z = back;
    camera.updateProjectionMatrix();
    const half = back * Math.tan(camera.fov * Math.PI / 360);
    by = Math.min(4.4, half * .66);
    bx = Math.min(8, half * camera.aspect * .98);
  }

  /* ---- Input ---- */
  const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
  function onKey(e) {
    if (!dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.type === 'keyup') { keys.delete(e.code); return; }
    if (e.code === 'KeyP' && !e.repeat) { if (mode === 'playing') pause(); else if (mode === 'paused') resume(); return; }
    if (mode !== 'playing' || !GAME_KEYS.includes(e.code)) return;
    if (e.code === 'Space' && e.target.closest?.('button')) return; // Space still presses a focused button
    e.preventDefault();
    keys.add(e.code);
  }
  addEventListener('keydown', onKey);
  addEventListener('keyup', onKey);
  canvas.addEventListener('pointerdown', (e) => {
    if (mode !== 'playing') return;
    firing = true;
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse') drag = { x: e.clientX, y: e.clientY, wx: want.x, wy: want.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'playing') return;
    if (e.pointerType === 'mouse') {
      want.x = clamp((e.clientX / innerWidth * 2 - 1) * bx * 1.15, -bx, bx);
      want.y = clamp((1 - e.clientY / innerHeight * 2) * by * 1.3, -by, by);
    } else if (drag) { // relative, so the finger never has to cover the ship
      want.x = clamp(drag.wx + (e.clientX - drag.x) / innerWidth * bx * 3, -bx, bx);
      want.y = clamp(drag.wy - (e.clientY - drag.y) / innerHeight * by * 4.5, -by, by);
    }
  });
  const release = () => { firing = false; drag = null; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => { if (dialog.open) resize(); });

  const syncMute = () => { muteBtn.textContent = sound.on ? 'Sound on' : 'Sound off'; muteBtn.setAttribute('aria-pressed', String(sound.on)); };
  muteBtn.addEventListener('click', () => { sound.toggle(); syncMute(); if (mode === 'playing') canvasFocus(); });
  pauseBtn.addEventListener('click', () => (mode === 'paused' ? resume() : pause()));
  closeBtn.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => { cancelAnimationFrame(raf); setMode('ready'); speed = 0; onClose(); });

  return {
    get open() { return dialog.open; },
    get speed() { return dialog.open ? clamp(speed / 90, 0, .7) : 0; },
    show() {
      if (dialog.open) return;
      onOpen();
      reset();
      setMode('ready');
      dialog.showModal();
      syncMute();
      resize();
      readyPanel();
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
  };
}
