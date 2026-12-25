// Star Courier: pilot a ship through every project's sector, find its lost data beacons and reach the
// portal. This file is the flight, the camera, the instruments and the story; js/flight/ holds the
// graphics and sound. Loaded only when a visitor presses Play.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { createCamera, plating, grain, clamp, ease, rand } from './flight/gfx.js';
import { createSky } from './flight/sky.js';
import { createCraft } from './flight/craft.js';
import { createField, DEPTH } from './flight/field.js';
import { createScore } from './flight/score.js';
import { createMap } from './flight/map.js';
import { createGround } from './flight/ground.js';
import { BIOMES, KINDS, STAGES } from './flight/sectors.js';

const LENGTH = 28000;       // one sector, in metres or so
const LANE = 95;            // how far from the middle the ship may stray
const JUMP = 4.4;           // seconds in hyperspace
const BEST = 'kr-flight-best', CHART = 'kr-flight-chart';
const ACTS = [0, STAGES.orbit, STAGES.surface, STAGES.deep, STAGES.portal], ACT_NAMES = ['Approach', 'Low orbit', 'On world', 'Deep field', 'Portal run'];
const KMS = 41;             // speed shown on the instruments, per unit flown
const WALLS = { pulse: 'Pulse wave', laser: 'Laser lattice', arc: 'Relay arc' };
// Camera moves for the filmed moments, relative to the ship. k runs 0 to 1; g is the way to the planet.
// Each gives where the camera is, what it looks at, and how wide the lens is.
const SHOTS = {
  vista: (k, g) => [-g.x * (62 - k * 14) + 6 - k * 9, -g.y * 50 + 5 + k * 2, -g.z * (62 - k * 14), g.x * 90, g.y * 90, g.z * 90, 42],
  engines: (k) => [4.6 - k * 2, 1.4 + k * .7, 13.5 - k * 3.5, -.5, .1, 0, 44],
  nose: (k) => [-7 + k * 4, -.8 + k * 2.2, -13 - k * 2, 0, .3, 0, 46],
  flyby: (k) => [9, -3 + k * 2, -170 + k * 300, 0, 0, 0, 34],
  wing: (k) => [8.6 - k * 1.5, 1.5 + k * 1.4, 4.5 + k * 5, -2, .4, -24, 56],
  canopy: (k) => [-2.4 - k, 2.3 + k * .4, -6.5 + k * 1.5, .4, .7, 0, 40],
  above: (k) => [7 - k * 7, 34 - k * 17, 20 + k * 6, 0, 0, -9, 50],
  descent: (k) => [-24 + k * 18, 15 - k * 5, 44 - k * 14, 4, -16, -70, 52],
  dive: (k) => [-16 + k * 22, 12 - k * 6, 40 - k * 8, 6, -10, -90, 58],
  skim: (k) => [13 - k * 4, 2 - k * .6, 12 + k * 10, -8, -1, -60, 54],
  gate: (k) => [15 - k * 6, -7 + k * 4, 36 - k * 8, 0, 9, -220, 46],
  away: (k) => [-7 - k * 26, 3 + k * 13, 24 + k * 120, 0, 0, -30, 46],
};
const LAUNCH = [['vista', 3.6], ['engines', 2.4], ['canopy', 2.2], ['flyby', 2.2], ['wing', 2]];
const ENTRANCES = [
  [['vista', 3.2], ['flyby', 2.1], ['wing', 1.9]],
  [['above', 2.4], ['vista', 2.8], ['engines', 2]],
  [['nose', 2.3], ['vista', 2.9], ['wing', 1.9]],
  [['flyby', 2.2], ['vista', 2.9], ['above', 2.1]],
];
const approach = (rate, dt) => 1 - Math.exp(-rate * dt);

// worlds: [{ name, tagline, features, accent, kind, section }]
export function createGame({ el, worlds, tier, isReduced, sound, onOpen, onClose, onVisit }) {
  /* ---- Page ---- */
  const btn = (text, fn, cls = 'btn-ghost btn-sm') => { const b = el('button', { class: `btn ${cls}`, type: 'button', text }); b.addEventListener('click', fn); return b; };
  const canvas = el('canvas', { class: 'game-canvas', 'aria-hidden': 'true' });
  const screen = (w, h, cls) => { const c = el('canvas', { class: cls, 'aria-hidden': 'true' }); c.width = w; c.height = h; return c; };
  const radarCv = screen(256, 256, 'fl-radar'), gaugeCv = screen(512, 256), statusCv = screen(256, 256);
  const meter = (name) => { const fillEl = el('i'), value = el('b', { text: '0' }); return { value, fillEl, node: el('div', { class: `fl-meter fl-${name.toLowerCase()}` }, el('span', { text: name }), value, el('em', {}, fillEl)) }; };
  const speedM = meter('Velocity'), shieldM = meter('Shield'), energyM = meter('Boost');
  const scoreEl = el('b', { text: '0' }), comboEl = el('span'), coordEl = el('p', { class: 'fl-coords' });
  const sectorEl = el('b'), placeEl = el('span'), progressEl = el('i'), goalEl = el('p', { class: 'fl-goal' }), logsEl = el('p', { class: 'fl-goal' });
  const aheadEl = el('p', { class: 'fl-ahead' });
  const aim = el('div', { class: 'fl-aim' }), threat = el('div', { class: 'fl-threat' }, el('span')), marker = el('div', { class: 'fl-marker' }, el('span'));
  const tags = [0, 1, 2, 3, 4, 5].map(() => el('div', { class: 'fl-tag' }, el('span')));
  const comms = el('div', { class: 'fl-comms', role: 'status' }), title = el('div', { class: 'fl-title' });
  const muteBtn = btn('', () => { sound.toggle(); syncMute(); focusFlight(); }), viewBtn = btn('Cockpit', () => { swapView(); focusFlight(); });
  const pauseBtn = btn('Pause', () => (mode === 'paused' ? resume() : pause())), closeBtn = btn('Exit', () => dialog.close());
  const hold = (text, on, off) => { const b = el('button', { class: 'btn btn-ghost', type: 'button', text }); b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); on(); }); ['pointerup', 'pointercancel'].forEach((t) => b.addEventListener(t, off)); return b; };
  const pads = el('div', { class: 'fl-pads' }, hold('Roll', () => dodge(ship.vx < 0 ? -1 : 1), () => {}), hold('Boost', () => keys.add('ShiftLeft'), () => keys.delete('ShiftLeft')));
  const skipBtn = btn('Skip', () => skipFilm(), 'btn-ghost btn-sm fl-skip');
  const mapBtn = btn('Map', () => openMap());
  const nodesEl = el('nav', { class: 'fl-nodes', 'aria-label': 'Star map' }, ...worlds.map((w, i) => { const b = el('button', { type: 'button', class: 'fl-node' }, el('i', { text: String(i + 1) }), el('span', { text: w.name })); b.style.setProperty('--accent', w.accent); b.addEventListener('click', () => pick(i)); return b; }));
  const panel = el('div', { class: 'game-panel', 'aria-live': 'polite' });
  const hudEl = el('div', { class: 'fl-hud', 'aria-hidden': 'true' }, aim, threat, marker, ...tags,
    el('div', { class: 'fl-sector' }, sectorEl, placeEl, el('em', {}, progressEl), goalEl, logsEl),
    el('div', { class: 'fl-left' }, speedM.node, coordEl), el('div', { class: 'fl-right' }, el('p', { class: 'fl-score' }, scoreEl, comboEl), shieldM.node, energyM.node),
    el('div', { class: 'fl-mid' }, radarCv, aheadEl));
  const dialog = el('dialog', { class: 'game', 'aria-label': 'Star Courier game' }, canvas, el('div', { class: 'fl-bars', 'aria-hidden': 'true' }), hudEl, title, comms,
    el('div', { class: 'game-buttons fl-buttons' }, mapBtn, viewBtn, muteBtn, pauseBtn, closeBtn), pads, nodesEl, skipBtn, panel);
  document.body.append(dialog);

  /* ---- State ---- */
  let engine = null, mode = 'loading'; // loading | ready | playing | paused | over
  const ship = { x: 0, y: 0, z: 0, vx: 0, vy: 0, speed: 160, yaw: 0, pitch: 0, roll: 0 };
  const stick = { x: 0, y: 0 }, keys = new Set();
  let sector = 0, score = 0, combo = 1, streak = 0, shield = 100, energy = 60, goal = 0, goalDone = false, logs = [], quiet = 0;
  let gemIn = 0, wallAt = 0, mineIn = 0, cool = 0, gun = 0, firing = false, drag = null, roll = null;
  let film = null, landed = false, veil = 0, drop = 0, act = 0, orbit = 0, entry = 0, found = 0, begunAt = 0, picked = 0, mapFrom = 'ready', endTimer = 0;
  let chart = {};
  try { chart = JSON.parse(localStorage.getItem(CHART)) || {}; } catch { /* storage blocked */ }
  let jump = null, arriving = 0, seat = 0, inside = false, shake = 0, hurt = 0, safe = 0, boost = 0, danger = 0, time = 0;
  let raf = 0, last = 0, drawnAt = 0, titleTimer = 0, queue = [], commsUntil = 0, warned = 0, best = 0, res = 1, ceiling = 1, steady = 0, slow = 0, frames = 0;
  try { best = Number(localStorage.getItem(BEST)) || 0; } catch { /* storage blocked */ }
  const world = (i = sector) => worlds[i % worlds.length];
  const biome = (i = sector) => BIOMES[world(i).kind] || BIOMES[KINDS[i % KINDS.length]];

  /* ---- Story ---- */
  const say = (from, text, secs = 4.6) => { queue.push({ from, text, secs }); };
  function runComms() {
    if (time < commsUntil) return;
    const m = queue.shift();
    if (!m) { if (comms.childNodes.length) comms.replaceChildren(); return; }
    comms.replaceChildren(el('b', { text: m.from }), el('span', { text: m.text }));
    commsUntil = time + m.secs;
  }
  function headline(big, small) { title.replaceChildren(el('span', { text: small }), el('b', { text: big })); title.classList.remove('on'); void title.offsetWidth; title.classList.add('on'); clearTimeout(titleTimer); titleTimer = setTimeout(() => title.classList.remove('on'), 3600); }
  function progressGoal(event, by = 1) {
    const g = biome().goal; if (goalDone || g.event !== event) return;
    goal += by;
    if (goal >= g.count) { goalDone = true; score += 1000; shield = Math.min(100, shield + 35); engine.score.good(); say('Ship', 'Objective complete. Shield recharged.', 3); }
  }

  /* ---- Engine: built once, on the first flight ---- */
  const frameGap = () => new Promise((r) => { setTimeout(r, 0); });
  async function build(report) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.autoClear = false; renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 1);
    renderer.shadowMap.enabled = tier !== 'low'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    report('Painting the hull'); await frameGap();
    const tex = { ...plating(tier === 'high' ? 1024 : 512), grain: grain() };
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .5, 9000), uTime = { value: 0 };
    const lens = createCamera(renderer, tier), sky = createSky(renderer, tier);
    const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const screens = { radar: texture(radarCv), gauge: texture(gaugeCv), status: texture(statusCv) };
    report('Assembling the ship'); await frameGap();
    const craft = createCraft(tex, screens); scene.add(craft.root);
    report('Shaping the asteroids'); await frameGap();
    const space = new THREE.Group(); scene.add(space);
    const field = createField({ scene: space, tex, tier, uTime }); scene.add(field.tunnel);
    const ground = createGround({ scene, tex, tier, uTime, styles: field.STYLES });
    const key = new THREE.DirectionalLight(0xffffff, 5.4), fill = new THREE.DirectionalLight(0xffffff, 1.5), air = new THREE.HemisphereLight(0xffffff, 0x080808, .45);
    if (tier !== 'low') { key.castShadow = true; key.shadow.mapSize.setScalar(tier === 'high' ? 2048 : 1024); Object.assign(key.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 420 }); key.shadow.bias = -.0006; key.shadow.normalBias = .06; }
    scene.add(key, key.target, fill, fill.target, air);
    const flash = new THREE.PointLight(0xffffff, 0, 400, 1.4); scene.add(flash);
    scene.fog = new THREE.FogExp2(0x000000, .0002);
    engine = { map: createMap(worlds.map((w, i) => ({ biome: biome(i), accent: w.accent })), tier), renderer, scene, camera, uTime, lens, sky, craft, field, space, ground, key, fill, air, flash, screens, score: createScore(sound) };
    report('Charting the sectors'); await frameGap();
    [...sky.jobs(biome(0)), ...landscape(0)].forEach((job) => job()); dress(0); field.begin(biome(0), world(0).accent, LENGTH, []);
    // Draw every kind of thing once, unseen: the first real draw is when the browser waits for the GPU.
    const hidden = [], culled = [];
    scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    ground.update(0, ship, camera.position, 0, false); lens.main.setSize(64, 64); sky.hole.visible = true; sky.update(0, camera, 0, 0, 0);
    const extra = Object.values(field.STYLES).flatMap((s) => [true, false].map((shaded) => [s, shaded])).map(([s, shaded]) => { const m = new THREE.InstancedMesh(s.geo[0], s.mat, 1); m.frustumCulled = false; m.receiveShadow = m.castShadow = shaded; // drifting stones take shadows, chips don't
      m.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); scene.add(m); return m; });
    renderer.setRenderTarget(lens.main); renderer.render(sky.scene, sky.camera); await frameGap();
    renderer.setRenderTarget(lens.main); renderer.render(scene, camera);
    renderer.setRenderTarget(lens.main); renderer.render(engine.map.scene, engine.map.camera); lens.sun.uPower.value = .1; lens.develop();
    extra.forEach((m) => { scene.remove(m); m.dispose(); }); hidden.forEach((o) => { o.visible = false; }); culled.forEach((o) => { o.frustumCulled = true; });
    sky.hole.visible = !!biome(0).hole; await frameGap();
  }
  const landscape = (i) => { const w = world(i); return engine.ground.jobs(biome(i), w.accent, w.features?.length ? w.features : [w.name], -LENGTH * STAGES.surface, -LENGTH * STAGES.deep); };
  const moveTo = (i) => [...engine.sky.jobs(biome(i)), ...landscape(i), () => dress(i)];
  const goTo = (i) => { if (dressed !== i) moveTo(i).forEach((j) => j()); else landscape(i).forEach((j) => j()); };
  // down on the world, or back in space
  function land(on) {
    if (landed === on) return; landed = on; const { ground, field, scene, sky } = engine;
    ground.group.visible = on; field.ground(on); sky.planet.visible = !on;
    if (on) { scene.fog.color.copy(ground.haze); scene.fog.density = ground.HAZE; } else haze();
  }
  const haze = () => { engine.scene.fog.color.set(biome(dressed).sky[1]).multiplyScalar(.12); engine.scene.fog.density = .0002; };
  // light, haze and reflections for a sector
  let dressed = -1;
  function dress(i) {
    dressed = i;
    const { scene, key, fill, air, sky, craft } = engine, b = biome(i); land(false);
    scene.environment = sky.reflection; key.color.set(b.sun.color); fill.color.set(b.sky[2]).lerp(new THREE.Color(1, 1, 1), .5); air.color.set(b.sky[2]); air.groundColor.set(b.sky[1]);
    haze();
    craft.tint(new THREE.Color(world(i).accent)); dialog.style.setProperty('--accent', world(i).accent);
    engine.score.theme(b.music);
  }
  function enter(i) { // put the ship at the start of sector i
    sector = i; land(false); ship.x = ship.y = ship.z = ship.vx = ship.vy = 0;
    const w = world(), b = biome(), features = [...(w.features || [])].sort(() => Math.random() - .5).slice(0, 6);
    engine.field.begin(b, w.accent, LENGTH, features);
    goal = 0; goalDone = false; gemIn = 1; veil = drop = 0; wallAt = -2600; mineIn = 9; warned = 0; act = 0; orbit = 0; found = 0;
  }
  /* ---- Filmed moments: the ship flies itself and can't be hurt ---- */
  function rollFilm(shots) {
    if (isReduced()) return;
    film = { shots, t: 0, all: shots.reduce((n, [, d]) => n + d, 0) }; arriving = film.all; safe = film.all + 1.5; firing = false;
  }
  function skipFilm() { if (film) film.t = Math.max(film.t, film.all - .9); }
  function arrive(launch) {
    entry = .5; safe = 2.6; queue = []; commsUntil = 0;
    const w = world(), b = biome();
    rollFilm(launch ? LAUNCH : ENTRANCES[sector % ENTRANCES.length]);
    headline(w.name, `Sector ${sector + 1} of ${worlds.length} · ${b.place}`);
    if (launch) say('Control', 'The network has gone dark. You are the last courier flying.', 4.2);
    say('Navigator', b.line);
    if (w.tagline) say(w.name, w.tagline, 4);
    say('Ship', `Objective: ${b.goal.text}.`, 4);
  }
  // the stages of a sector
  function stage() {
    const p = -ship.z / LENGTH, b = biome();
    orbit = ease(ACTS[1], ACTS[1] + .04, p) * (1 - ease(ACTS[3] + .012, ACTS[3] + .05, p));
    const now = ACTS.findLastIndex((from) => p >= from);
    if (now === act || jump) return;
    act = now;
    if (act === 1) { rollFilm([['descent', 3.8], ['wing', 1.9]]); headline('Low orbit', b.place); say('Navigator', b.orbit); say('Ship', 'Fly low to skim the air and charge your boost.', 4); }
    if (act === 2) { rollFilm([['dive', 3.4], ['skim', 2.2]]); headline(world().name, `On the surface · ${b.place}`); say('Navigator', b.surface); say('Ship', 'Fly through the gates. Each one is a feature of this world.', 4.4); }
    if (act === 3) { rollFilm([['vista', 2.6], ['engines', 1.8]]); say('Navigator', b.late); }
    if (act === 4) { rollFilm([['gate', 2.8], ['engines', 1.8]]); say('Navigator', 'Portal in sight. Bring her in.', 3); }
  }
  // coming down through the clouds and climbing out again
  function touchdown() {
    const p = -ship.z / LENGTH, [, , down, up] = ACTS, flying = mode !== 'ready' && !jump;
    veil = flying ? Math.max(1 - Math.abs(p - down) / .014, 1 - Math.abs(p - up) / .014, 0) : 0; veil = ease(0, .8, veil);
    drop = 560 * (1 - ease(down, down + .03, p)) + 620 * ease(up - .02, up, p);
    land(flying && p >= down && p < up);
  }

  /* ---- Modes ---- */
  function setMode(m) {
    mode = m; dialog.dataset.mode = m;
    panel.hidden = m === 'playing'; pauseBtn.hidden = viewBtn.hidden = mapBtn.hidden = m !== 'playing' && m !== 'paused'; nodesEl.hidden = m !== 'map'; clearTimeout(endTimer); pauseBtn.textContent = m === 'paused' ? 'Resume' : 'Pause';
    if (m !== 'playing') { firing = false; drag = null; keys.clear(); }
  }
  const fill = (...kids) => panel.replaceChildren(...kids.filter(Boolean));
  const focusFlight = () => { if (mode === 'playing') document.activeElement?.blur?.(); };
  function start(from = 0) {
    score = 0; combo = 1; streak = 0; shield = 100; energy = 60; logs = []; jump = null; roll = null; hurt = shake = boost = 0; stick.x = stick.y = 0; ship.yaw = ship.pitch = ship.roll = 0; seat = 0; inside = false; viewBtn.textContent = 'Cockpit';
    goTo(from);
    begunAt = from; ship.speed = isReduced() ? 215 : 80;
    engine.craft.show(true); enter(from); setMode('playing'); arrive(true); focusFlight();
  }

  /* ---- Star map ---- */
  function openMap() {
    if (!['ready', 'playing', 'paused', 'over'].includes(mode)) return;
    mapFrom = mode === 'playing' ? 'paused' : mode; if (engine.map.spots.length <= picked) picked = 0;
    picked = mapFrom === 'ready' ? Math.max(0, worlds.findIndex((w) => !chart[w.name])) : sector % worlds.length;
    comms.replaceChildren(); commsUntil = 0; title.classList.remove('on'); engine.map.reset(); setMode('map'); pick(picked);
  }
  function closeMap() { if (mapFrom === 'paused') { setMode('paused'); pausedPanel(); } else { toReady(); } }
  function pick(i) {
    picked = i; const w = world(i), b = biome(i), got = chart[w.name]; dialog.style.setProperty('--accent', w.accent);
    [...nodesEl.children].forEach((n, k) => { n.classList.toggle('on', k === i); n.classList.toggle('done', !!chart[world(k).name]); n.setAttribute('aria-pressed', String(k === i)); });
    fill(el('p', { class: 'kicker', text: `// Star map · sector ${i + 1} of ${worlds.length}` }), el('h2', { text: w.name }), el('p', { text: b.place }),
      w.tagline ? el('p', { class: 'fl-note', text: w.tagline }) : null,
      el('p', { class: 'mono', text: `${b.goal.text} · ${got ? `restored, ${got.logs}/${Math.min(6, w.features?.length || 0)} beacons` : 'still dark'}` }),
      el('div', { class: 'g-actions' }, btn('Fly here', () => start(picked), 'btn-primary'),
        worlds.length > 1 ? btn('Next world', () => pick((picked + 1) % worlds.length), 'btn-ghost') : null,
        btn(mapFrom === 'paused' ? 'Back to flight' : 'Back', closeMap, 'btn-ghost')));
    panel.scrollTop = 0; if (document.activeElement === document.body) panel.querySelector('.btn-primary').focus();
  }
  function toReady() {
    jump = film = null; arriving = 0; inside = false; seat = 0; viewBtn.textContent = 'Cockpit'; engine.craft.show(true);
    goTo(0);
    enter(0); ship.speed = 170; setMode('ready'); readyPanel();
  }

  function readyPanel() {
    const touch = matchMedia('(pointer: coarse)').matches;
    const row = (k, v) => el('li', {}, el('kbd', { text: k }), el('span', { text: v }));
    fill(el('p', { class: 'kicker', text: '// Flight briefing' }), el('h2', { text: 'Star Courier' }),
      el('p', { text: `${worlds.length === 1 ? 'One sector has' : `${worlds.length} sectors have`} gone dark. Fly each one, recover its lost data beacons, and take the portal to the next.` }),
      el('ul', { class: 'fl-keys' }, ...(touch ? [['Drag', 'Steer. Guns fire while you touch'], ['Boost', 'Burn stored energy'], ['Roll', 'Dodge'], ['Cockpit', 'Change view']] : [['Mouse', 'Steer (or arrows, WASD)'], ['Click', 'Fire (or Space)'], ['Shift', 'Boost'], ['Q E', 'Barrel roll, untouchable'], ['X', 'Air brake'], ['C', 'Cockpit or outside view'], ['M', 'Star map']]).map(([k, v]) => row(k, v))),
      best ? el('p', { class: 'mono', text: `Your best: ${best.toLocaleString('en')}` }) : null,
      el('div', { class: 'g-actions' }, btn('Launch', () => start(), 'btn-primary'), sound.on ? null : btn('Launch with sound', () => { sound.toggle(); syncMute(); start(); }, 'btn-ghost'), btn('Star map', openMap, 'btn-ghost')));
    panel.querySelectorAll('.g-actions .btn')[0].focus();
  }
  function finish(won) {
    endAt = 0; film = null; arriving = 0;
    setMode('over'); queue = []; comms.replaceChildren(); title.classList.remove('on');
    const record = score > best, reached = won ? worlds.length : sector, total = worlds.slice(begunAt).reduce((n, w) => n + Math.min(6, w.features?.length || 0), 0);
    if (record) { best = score; try { localStorage.setItem(BEST, String(best)); } catch { /* storage blocked */ } }
    const ending = !won ? `The ship was lost in ${biome().place}. The portals behind you are still lit.` : logs.length >= total ? 'Every beacon answered. The whole network is alight, and it knows your name.' : logs.length >= total / 2 ? 'The network is alive again. A few beacons are still out there, calling.' : 'You made it through, but most of the beacons stayed silent.';
    const seen = worlds.slice(0, Math.max(reached, won ? 1 : sector + 1));
    fill(el('p', { class: 'kicker', text: won ? '// Every sector restored' : '// Signal lost' }), el('h2', { text: score.toLocaleString('en') }), el('p', { text: ending }),
      el('p', { class: 'mono', text: `${record ? 'New personal best' : `Your best: ${best.toLocaleString('en')}`} · beacons ${logs.length} / ${total}` }),
      el('p', { class: 'fl-note', text: 'See the real projects behind the sectors:' }),
      el('div', { class: 'game-worlds' }, ...seen.map((w) => { const b = btn(w.name, () => { dialog.close(); onVisit(w); }); b.className = 'game-world'; b.style.setProperty('--accent', w.accent); return b; })),
      el('div', { class: 'g-actions' }, won ? btn('Fly again', () => start(), 'btn-primary') : btn('Retry this sector', () => start(sector), 'btn-primary'), btn('Star map', openMap, 'btn-ghost'), btn('Back to the site', () => dialog.close(), 'btn-ghost')));
    // let the last shot play before the results
    panel.hidden = !isReduced();
    if (won) headline('The network is alive', `${logs.length} of ${total} beacons recovered`);
    clearTimeout(endTimer); endTimer = setTimeout(() => { if (mode !== 'over') return; panel.hidden = false; panel.querySelector('.btn-primary').focus(); }, isReduced() ? 0 : won ? 5200 : 2300);
  }
  function pausedPanel() { dialog.style.setProperty('--accent', world().accent); fill(el('h2', { text: 'Paused' }), el('div', { class: 'g-actions' }, btn('Keep flying', resume, 'btn-primary'), btn('Star map', openMap, 'btn-ghost'))); panel.querySelector('button').focus(); }
  function pause() { if (mode !== 'playing') return; setMode('paused'); pausedPanel(); }
  function resume() { setMode('playing'); focusFlight(); }
  function swapView() { inside = !inside; viewBtn.textContent = inside ? 'Outside' : 'Cockpit'; }
  function dodge(side) { if (mode !== 'playing' || roll || jump || film) return; roll = { side, t: 0 }; safe = Math.max(safe, .6); engine.score.whoosh(side * 20, 0, 12); }

  /* ---- Damage and rewards ---- */
  const red = new THREE.Color(1, .3, .08), hotWhite = new THREE.Color(1, .85, .6);
  function harm(amount, x, y, z) {
    if (safe > 0 || mode !== 'playing') return;
    shield -= amount; combo = 1; streak = 0; hurt = 1; shake = Math.min(1.6, shake + amount / 18); safe = 1; quiet = 0;
    engine.field.burst(x, y, z, red, 60, 90, 5, -ship.speed * .8); engine.score.crash();
    if (shield > 0 && shield < 35) say('Ship', 'Shield critical.', 2.4);
    if (shield <= 0) {
      shield = 0; engine.field.burst(ship.x, ship.y, ship.z - 6, hotWhite, 320, 130, 3.4, -40, 7); engine.field.burst(ship.x, ship.y, ship.z, red, 260, 60, 7, -20, 2.2); engine.score.boom(0, 0, -4, 1);
      engine.craft.show(false); inside = false; viewBtn.textContent = 'Cockpit'; engine.flash.position.set(ship.x, ship.y, ship.z); engine.flash.intensity = 60000; ship.speed = 30; finish(false);
    }
  }
  function destroy(o, points) {
    const f = engine.field; f.burst(o.x, o.y, o.z, hotWhite, 34, 70, o.r * .7, 0, 5); f.burst(o.x, o.y, o.z, red, 40, 40, o.r * 1.1, 0, 1.6); f.shatter(o);
    engine.flash.position.set(o.x, o.y, o.z); engine.flash.intensity = 24000; engine.score.boom(o.x - ship.x, o.y - ship.y, o.z - ship.z, .6);
    score += points * combo;
  }

  /* ---- One step of flight ---- */
  const dir = new THREE.Vector3(), aimAt = new THREE.Vector3();
  function fly(dt) {
    const { field } = engine, calm = isReduced(), b = biome(), held = (...c) => c.some((k) => keys.has(k));
    const kx = (held('ArrowRight', 'KeyD') ? 1 : 0) - (held('ArrowLeft', 'KeyA') ? 1 : 0), ky = (held('ArrowUp', 'KeyW') ? 1 : 0) - (held('ArrowDown', 'KeyS') ? 1 : 0);
    let sx = clamp(stick.x + kx, -1, 1), sy = clamp(stick.y + ky, -1, 1);
    const left = LENGTH + ship.z, gate = field.portal.position;
    if (left < 1100 && !jump) { // the portal's guidance beam takes hold
      const pull = ease(1100, 250, left) * .85, tx = clamp((gate.x - ship.x) / 60, -1, 1), ty = clamp((gate.y - ship.y) / 60, -1, 1); sx += (tx - sx) * pull; sy += (ty - sy) * pull;
    }
    if (jump || film) { sx = sy = 0; }
    if (film) { sx = clamp(-ship.x / 90, -.5, .5); sy = clamp(-ship.y / 90, -.5, .5); }
    // the lane's edge turns the ship back rather than stopping it
    if (Math.abs(ship.x) > LANE * .7) sx -= Math.sign(ship.x) * ease(LANE * .7, LANE, Math.abs(ship.x)) * (Math.sign(sx) === Math.sign(ship.x) ? Math.abs(sx) + .25 : 0);
    if (Math.abs(ship.y) > LANE * .55) sy -= Math.sign(ship.y) * ease(LANE * .55, LANE * .8, Math.abs(ship.y)) * (Math.sign(sy) === Math.sign(ship.y) ? Math.abs(sy) + .25 : 0);

    const wantsBoost = held('ShiftLeft', 'ShiftRight') && energy > 1 && !jump && !film;
    boost += ((wantsBoost ? 1 : 0) - boost) * approach(wantsBoost ? 3.2 : 1.8, dt);
    if (wantsBoost) { energy = Math.max(0, energy - 17 * dt); progressGoal('boost', dt); } else energy = Math.min(100, energy + 5 * dt);
    const cruise = (film && film.shots === LAUNCH ? film.t < 4.6 ? 70 : 430 : 215 + sector * 12) * (1 + orbit * .3), target = jump ? 900 : (cruise + boost * 290) * (held('KeyX') ? .5 : 1);
    ship.speed += (target - ship.speed) * approach(target > ship.speed ? 1.5 : 1.1, dt);

    ship.yaw += (-sx * .5 - ship.yaw) * approach(4.2, dt); ship.pitch += (sy * .42 - ship.pitch) * approach(4.2, dt);
    let vx = -Math.sin(ship.yaw) * ship.speed * .8, vy = Math.sin(ship.pitch) * ship.speed * .8;
    if (roll) { roll.t += dt / .62; vx += roll.side * 150 * Math.sin(Math.min(1, roll.t) * Math.PI); if (roll.t >= 1) roll = null; }
    if (b.hazard === 'gravity' && !jump) { const g = (landed ? 9 : 30) * (1 - boost * .7) * (.7 + .3 * Math.sin(time * .9)); vx += g; vy += g * .4; }
    ship.vx += (vx - ship.vx) * approach(5, dt); ship.vy += (vy - ship.vy) * approach(5, dt);
    ship.x = clamp(ship.x + ship.vx * dt, -LANE * 1.1, LANE * 1.1); ship.y = clamp(ship.y + ship.vy * dt, -LANE * .85, LANE * .85);
    const before = ship.z; ship.z -= ship.speed * dt;
    const lean = calm ? 0 : clamp(-ship.vx / 95, -1.05, 1.05) + (roll ? -roll.side * Math.PI * 2 * ease(0, 1, roll.t) : 0);
    ship.roll = roll ? lean : ship.roll + (Math.atan2(Math.sin(lean - ship.roll), Math.cos(lean - ship.roll))) * approach(6, dt);

    safe = Math.max(0, safe - dt); quiet += dt;
    if (quiet > 5) shield = Math.min(100, shield + 4 * dt);
    if (jump) return;
    stage();
    if (orbit > .6 && !landed && ship.y < -26 && !film) { // skimming the atmosphere
      energy = Math.min(100, energy + 26 * dt); if (!calm) { shake = Math.max(shake, .34); field.burst(ship.x + rand(-3, 3), ship.y - .6, ship.z - 5, red, 3, 9, 1.6, -ship.speed * .5, 2.4); }
    }

    if (landed) {
      const { ground } = engine, floor = ground.height(ship.x, ship.z) - drop + 5;
      if (ship.y < floor) { ship.y = floor; ship.vy = Math.max(30, Math.abs(ship.vy) * .6); ship.pitch = Math.max(ship.pitch, .16); field.burst(ship.x, ship.y - 3, ship.z - 3, hotWhite, 14, 40, 2, -ship.speed * .6, 4); harm(9, ship.x, ship.y - 2, ship.z - 4); }
      const o = safe <= 0 && drop < 4 && ground.hit(ship, before - ship.z); if (o) { ship.vx += Math.sign(ship.x - o.x || 1) * 90; harm(18, (o.x + ship.x) / 2, ship.y, ship.z - 4); }
      ground.gates.forEach((g) => {
        if (!g.on || g.done || ship.z > g.z) return;
        g.done = true; if (Math.hypot(ship.x - g.x, ship.y - g.y) > 29) { combo = 1; return; }
        ground.pass(g); streak++; combo = Math.min(8, combo + 1); score += 150 * combo; energy = Math.min(100, energy + 18); ship.speed += 130; engine.score.good(); field.burst(g.x, g.y, g.z, field.accent, 80, 70, 4, -ship.speed * .7, 4); say('Gate', g.text, 1.8);
      });
    }

    /* what appears ahead */
    const more = left > 1500, soon = (ship.z - 1500) / -LENGTH, aground = soon > ACTS[2] && -ship.z / LENGTH < ACTS[3] + .02; // over land, or about to be
    if (more && (gemIn -= dt) <= 0) { gemIn = rand(1.5, 2.6); const heal = shield < 60 && Math.random() < .3; field.string(aground ? engine.ground.pathX(ship.z - 1200) + rand(-26, 26) : clamp(ship.x + rand(-45, 45), -65, 65), aground ? rand(-40, 24) : orbit > .5 ? rand(-48, -24) : clamp(ship.y + rand(-32, 32), -45, 45), ship.z - 1100, heal); }
    if (WALLS[b.hazard] && left > 2300 && !film && !aground && orbit < .05 && ship.z < wallAt) { field.barrier(b.hazard, ship.z - 1500, ship); wallAt = ship.z - rand(620, 860); }
    if (b.hazard === 'mine' && more && !film && !aground && (mineIn -= dt) <= 0) { field.mine(ship); mineIn = rand(1.1, 2); }

    /* guns, with a little help aiming */
    cool -= dt;
    dir.set(-Math.sin(ship.yaw) * Math.cos(ship.pitch), Math.sin(ship.pitch), -Math.cos(ship.yaw) * Math.cos(ship.pitch));
    if ((firing || held('Space')) && cool <= 0 && !film) {
      cool = .11; gun ^= 1; let close = .055, prey = null;
      const seek = (o) => { if (!o.on || o.z > ship.z - 40 || o.z < ship.z - 1200) return; aimAt.set(o.x - ship.x, o.y - ship.y, o.z - ship.z).normalize(); const a = 1 - aimAt.dot(dir); if (a * 6 < close) { close = a * 6; prey = o; } };
      field.mines.forEach(seek); if (!prey) field.near.forEach(seek);
      const gx = ship.x + (gun ? 3 : -3); if (prey) { const t = Math.hypot(prey.x - ship.x, prey.y - ship.y, prey.z - ship.z) / 1500; dir.set(prey.x + prey.vx * t - gx, prey.y + prey.vy * t - ship.y, prey.z - ship.z).normalize(); }
      field.shoot(gx, ship.y - .4, ship.z - 4, dir); engine.score.shot();
    }
    const reach = (ship.speed + 1500) * dt + 6;
    field.bolts.forEach((s) => {
      if (!s.on) return;
      const m = field.mines.find((o) => o.on && Math.abs(o.z - s.z) < reach && Math.hypot(o.x - s.x, o.y - s.y) < 8);
      if (m) { m.on = false; s.on = false; destroy(m, 100); progressGoal('mine'); return; }
      const o = field.near.find((q) => q.on && Math.abs(q.z - s.z) < reach * .6 + q.r && Math.hypot(q.x - s.x, q.y - s.y) < q.r + 1.5);
      if (!o) return;
      s.on = false; field.burst(s.x, s.y, o.z + o.r, hotWhite, 8, 50, 3, 0, 4);
      if (--o.hp <= 0) { o.on = false; o.wait = 1.5; destroy(o, 25); progressGoal('debris'); }
    });

    /* what we meet */
    const swept = before - ship.z; danger = 0; let first = null;
    field.near.forEach((o) => {
      if (!o.on) return;
      const dx = o.x - ship.x, dy = o.y - ship.y, dz = ship.z - o.z, off = Math.hypot(dx, dy);
      if (film && dz > 0 && dz < 260 && off < o.r + 16) { const k = 90 * dt / (off || 1); o.x += (dx || 1) * k; o.y += dy * k; } // clear the way for the camera
      if (dz < 0 && !o.passed) { o.passed = true; if (off < o.r + 40) engine.score.whoosh(dx, dy, o.r); }
      if (dz > -swept - o.r * .6 && dz < o.r * .7 && off < o.r * .82 + 2.2) { if (safe <= 0) { o.on = false; o.wait = 1; harm(12 + o.r, (o.x + ship.x) / 2, (o.y + ship.y) / 2, ship.z - 4); field.shatter(o); } return; }
      if (dz > 30 && dz < 900) { const t = dz / ship.speed; if (Math.hypot(dx + (o.vx - ship.vx) * t, dy + (o.vy - ship.vy) * t) < o.r + 5 && (!first || t < first.t)) first = { o, t, name: b.debris === 'metal' ? 'Wreckage' : b.debris === 'crystal' ? 'Crystal shard' : 'Asteroid' }; }
    });
    field.mines.forEach((m) => { if (!m.on) return; const d = Math.hypot(m.x - ship.x, m.y - ship.y, m.z - ship.z); if (d < 13 + swept) { m.on = false; destroy({ ...m, r: 9 }, 0); harm(26, m.x, m.y, m.z); return; } const t = (ship.z - m.z) / ship.speed; if (t > 0 && t < 3 && (!first || t < first.t)) first = { o: m, t, name: 'Hunter mine' }; });
    field.barriers.forEach((w) => {
      if (!w.on || w.hit || ship.z > w.z) return;
      w.hit = true;
      if (safe <= 0 && field.touches(w, ship.x, ship.y)) harm(24, ship.x, ship.y, ship.z - 3); else { score += 150 * combo; progressGoal('clear'); engine.score.whoosh(0, 10, 14); }
    });
    field.gems.forEach((g) => {
      if (!g.on) return; const dx = ship.x - g.x, dy = ship.y - g.y, dz = ship.z - g.z, d = Math.hypot(dx, dy, dz);
      if (d < 62) { const k = approach(7, dt); g.x += dx * k; g.y += dy * k; }
      if (Math.abs(dz) > swept + 6 || Math.hypot(ship.x - g.x, ship.y - g.y) > 11) return;
      g.on = false; streak++; if (streak % 14 === 0 && combo < 8) combo++;
      if (g.heal) { shield = Math.min(100, shield + 25); say('Ship', 'Shield restored.', 2); }
      energy = Math.min(100, energy + 4); score += 10 * combo; progressGoal('energy'); engine.score.gem(streak);
      field.burst(g.x, g.y, ship.z - 5, field.accent, 14, 26, 2.6, -ship.speed * .9, 4);
    });
    field.beacons.forEach((q) => {
      if (!q.on || q.done || Math.abs(q.z - ship.z) > swept + 14 || Math.hypot(q.x - ship.x, q.y - ship.y) > 24) return;
      q.done = true; q.on = false; q.mesh.visible = false; logs.push(q.text); found++; score += 200 * combo; engine.score.good(); field.burst(q.x, q.y, q.z, field.accent, 90, 60, 5, -ship.speed * .8, 5);
      say('Beacon recovered', `${world().name}: ${q.text}`, 3.4);
    });
    if (first) { danger = clamp(1.4 - first.t * .6, 0, 1); if (first.t < 1.3 && time - warned > 1.2) { warned = time; engine.score.alert(); } }
    fly.first = first;

    if (ship.z <= -LENGTH) {
      if (Math.hypot(ship.x - gate.x, ship.y - gate.y) < 30) { score += 500; }
      jump = { t: 0, done: false, jobs: null, from: new THREE.Color(world().accent), to: new THREE.Color(world(sector + 1).accent) }; engine.score.jump(); shield = Math.min(100, shield + 20);
      const old = chart[world().name]; chart[world().name] = { logs: Math.max(old?.logs || 0, found) }; try { localStorage.setItem(CHART, JSON.stringify(chart)); } catch { /* storage blocked */ }
      queue = []; commsUntil = 0; film = null; if (sector + 1 < worlds.length) say('Navigator', `${world().name} restored. Jumping to ${world(sector + 1).name}.`, 3.6);
    }
  }
  function hyperspace(dt) {
    if (!jump) { engine.field.hyper(0, engine.field.accent, engine.field.accent, false, ship); return 0; }
    jump.t += dt; const k = ease(0, .5, jump.t) * (jump.done ? 1 - ease(JUMP - .7, JUMP, jump.t) : 1);
    if (jump.t > .9 && !jump.done) {
      if (sector + 1 >= worlds.length) { jump = null; finish(true); return 1; }
      jump.jobs ||= [...moveTo(sector + 1), () => { enter(sector + 1); jump.done = true; }];
      jump.wait = (jump.wait || 0) + 1; if (jump.wait % 4 === 0 || jump.t > 2.6) jump.jobs.shift()?.(); // one small job every few frames
    }
    if (!jump.done && jump.t > JUMP - .8) jump.t = JUMP - .8; // a slow device stays in hyperspace until the sector is ready
    if (jump.t >= JUMP && jump.done) { jump = null; ship.speed = 560; arrive(); return 0; }
    engine.field.hyper(k, jump.from, jump.to, isReduced(), ship);
    return k;
  }

  /* ---- Camera: outside, cockpit, or a sweep past the ship on arrival ---- */
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), P2 = new THREE.Vector3(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), shipQ = new THREE.Quaternion(), softQ = new THREE.Quaternion(), E = new THREE.Euler();
  let headYaw = 0, headPitch = 0, endAt = 0;
  function shoot(dt, hyper) {
    const { camera, craft } = engine, calm = isReduced(), root = craft.root, tall = camera.aspect < .9;
    E.set(ship.pitch, ship.yaw, ship.roll, 'YXZ'); shipQ.setFromEuler(E); root.position.set(ship.x, ship.y, ship.z); root.quaternion.copy(shipQ); root.updateMatrixWorld();
    const wantSeat = (inside && !film) || (hyper > 0 && !calm && mode === 'playing') ? 1 : 0;
    seat = calm ? wantSeat : clamp(seat + (wantSeat ? 1 : -1) * dt / .85, 0, 1); const s = ease(0, 1, seat);
    // outside: hangs behind, turning and banking less than the ship does
    E.set(ship.pitch * .5, ship.yaw * .55, calm ? 0 : clamp(ship.roll, -1.2, 1.2) * (roll ? .12 : .34), 'YXZ'); softQ.setFromEuler(E);
    P.set(0, tall ? 4.4 : 3.5, (tall ? 21 : 14.5) + boost * 3.4).applyQuaternion(softQ).add(root.position);
    at.set(0, tall ? 0 : 1.2, -40).applyQuaternion(softQ).add(root.position); P2.set(0, 1, 0).applyQuaternion(softQ); Q.setFromRotationMatrix(M.lookAt(P, at, P2));
    let lensFov = 0, show = 0;
    if (film && mode === 'playing') {
      let t = film.t, i = 0; while (i < film.shots.length - 1 && t >= film.shots[i][1]) t -= film.shots[i++][1];
      const [name, d] = film.shots[i], k = clamp(t / d, 0, 1), g = P2.copy(engine.sky.planet.position).normalize(), c = SHOTS[name](k, { x: g.x, y: g.y, z: g.z }), far = tall ? 1.45 : 1;
      show = i === film.shots.length - 1 ? 1 - ease(.5, 1, k) : 1; lensFov = c[6] * (tall ? 1.25 : 1);
      P2.set(c[0] * far, c[1] * far, c[2] * far).add(root.position); at.set(c[3], c[4], c[5]).add(root.position);
    } else if (mode !== 'playing' && mode !== 'paused') {
      const a = 2.5 + Math.sin(time * .13) * .7, r = tall ? 21 : 15; show = 1;
      if (mode === 'over') { endAt += dt; const c = SHOTS.away(ease(0, 9, endAt)); P2.set(c[0], c[1], c[2]).add(root.position); at.copy(root.position); }
      else { at.copy(root.position); P2.set(Math.sin(a) * r, 1.2 + Math.sin(a * 1.3) * 2.6, Math.cos(a) * r).add(at); M.lookAt(P2, at, UP); at.set(tall ? 0 : -5.5, tall ? 5 : 0, 0).applyMatrix4(M).add(root.position); }
    }
    if (show > 0) { Q2.setFromRotationMatrix(M.lookAt(P2, at, UP)); P.lerp(P2, show); Q.slerp(Q2, show); }
    if (s > 0) { // the pilot's head lags behind the turn a little
      headYaw += (ship.yaw * .32 - headYaw) * approach(5, dt); headPitch += (ship.pitch * .3 - headPitch) * approach(5, dt);
      P2.copy(craft.eye); if (!calm) { const v = .0016 + boost * .006 + hyper * .01; P2.x += Math.sin(time * 61) * v + ship.vx * .00016; P2.y += Math.sin(time * 73) * v; P2.z += boost * .05; }
      root.localToWorld(P2); E.set(headPitch - .03, headYaw, 0, 'YXZ'); Q2.copy(shipQ).multiply(softQ.setFromEuler(E));
      P.lerp(P2, s); P.y += Math.sin(s * Math.PI) * 1.6; Q.slerp(Q2, s);
    }
    if (landed) P.y = Math.max(P.y, engine.ground.height(P.x, P.z) - drop + 3);
    camera.position.copy(P); camera.quaternion.copy(Q);
    shake = Math.max(0, shake - dt * 1.9);
    if (!calm) { const v = shake * shake * .5 + (boost * .05 + hyper * .12) * (1 - s * .8); camera.position.x += Math.sin(time * 47) * v; camera.position.y += Math.sin(time * 59 + 1) * v; camera.rotateZ(Math.sin(time * 38) * shake * .02); }
    camera.near = seat > .6 ? .05 : .5;
    const wide = (tall ? 74 : 60) + s * 8 + (calm ? 0 : boost * 15 + hyper * 22); const lensTo = lensFov ? lensFov * show + wide * (1 - show) : wide; camera.fov = lensFov ? lensTo : camera.fov + (wide - camera.fov) * approach(5, dt); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  /* ---- Instruments ---- */
  const V = new THREE.Vector3(), V2 = new THREE.Color();
  function pin(node, x, y, z, show, text, size) {
    const { camera } = engine; V.set(x, y, z).project(camera); const on = show && V.z < 1 && Math.abs(V.x) < 1.05 && Math.abs(V.y) < 1.05;
    node.style.visibility = on ? '' : 'hidden'; if (!on) return;
    node.style.transform = `translate(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - V.y) / 2 * innerHeight).toFixed(1)}px)`;
    if (size) node.style.setProperty('--s', `${size.toFixed(0)}px`);
    if (text != null && node.firstChild.textContent !== text) node.firstChild.textContent = text;
  }
  function instruments(hyper) {
    const { field, camera } = engine, flying = mode === 'playing' && !jump && arriving < .8, lens = innerHeight / 2 / Math.tan(camera.fov * Math.PI / 360);
    dir.set(-Math.sin(ship.yaw) * Math.cos(ship.pitch), Math.sin(ship.pitch), -Math.cos(ship.yaw) * Math.cos(ship.pitch));
    pin(aim, ship.x + dir.x * 420, ship.y + dir.y * 420, ship.z + dir.z * 420, flying);
    const f = flying && fly.first; if (f) { const d = ship.z - f.o.z; pin(threat, f.o.x, f.o.y, f.o.z, true, f.t < 1.4 ? `IMPACT ${f.t.toFixed(1)}s` : f.name, clamp(f.o.r * 2.4 * lens / d, 26, 260)); threat.classList.toggle('hot', f.t < 1.4); } else threat.style.visibility = 'hidden';
    const g = field.portal.position; pin(marker, g.x, g.y + field.R + 58, g.z, flying && !landed && ship.z - g.z > 500, `PORTAL ${((ship.z - g.z) / 10).toFixed(0)} km`);
    field.beacons.forEach((b, i) => pin(tags[i], b.x, b.y + 20, b.z, flying && b.on && ship.z - b.z < 1900 && ship.z - b.z > 40, 'DATA BEACON'));
    if (time - drawnAt < .1) return; drawnAt = time;
    const set = (n, t) => { if (n.textContent !== t) n.textContent = t; }, kms = Math.round((ship.speed + hyper * 40000) * KMS / 10) * 10;
    set(speedM.value, `${kms.toLocaleString('en')} km/s`); speedM.fillEl.style.scale = `${clamp(ship.speed / 620, 0, 1)} 1`;
    set(shieldM.value, `${Math.ceil(shield)}%`); shieldM.fillEl.style.scale = `${shield / 100} 1`; shieldM.node.classList.toggle('low', shield < 35);
    set(energyM.value, `${Math.round(energy)}%`); energyM.fillEl.style.scale = `${energy / 100} 1`;
    set(scoreEl, score.toLocaleString('en')); set(comboEl, combo > 1 ? ` ×${combo}` : '');
    const done = clamp(-ship.z / LENGTH, 0, 1), b = biome();
    set(sectorEl, world().name); set(placeEl, `Sector ${sector + 1}/${worlds.length} · ${b.place}`); progressEl.style.scale = `${done} 1`;
    set(goalEl, goalDone ? `✓ ${b.goal.text}` : `${b.goal.text} · ${Math.min(b.goal.count, Math.floor(goal))}/${b.goal.count}`); set(logsEl, `Beacons ${found}/${field.beacons.filter((q) => q.text).length} · ${ACT_NAMES[act]}`);
    set(coordEl, `X ${(ship.x * 10).toFixed(0)}  Y ${(ship.y * 10).toFixed(0)}  Z ${(-ship.z * 10 + sector * LENGTH * 10).toFixed(0)}`);
    const wall = field.barriers.filter((w) => w.on && !w.hit && w.z < ship.z).sort((p, q) => q.z - p.z)[0];
    set(aheadEl, jump ? 'HYPERDRIVE' : landed ? (() => { const g = engine.ground.gates.find((q) => q.on && !q.done); return g ? `Next gate · ${((ship.z - g.z) / 10).toFixed(0)} km` : 'Climb for the sky'; })() : orbit > .6 && ship.y < -26 ? 'Skimming the air · boost charging' : wall ? `${WALLS[b.hazard]} · ${((ship.z - wall.z) / 10).toFixed(0)} km` : f ? `${f.name} · ${((ship.z - f.o.z) / 10).toFixed(0)} km` : b.hazard === 'gravity' ? 'Gravity pull: starboard' : 'Lane clear');

    const accent = world().accent, c = radarCv.getContext('2d'); c.clearRect(0, 0, 256, 256); c.fillStyle = 'rgba(4,8,14,.6)'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill();
    c.strokeStyle = accent; c.globalAlpha = .35; c.lineWidth = 2; [42, 84, 125].forEach((r) => { c.beginPath(); c.arc(128, 212, r * 1.6, 3.5, 5.92); c.stroke(); }); c.globalAlpha = 1;
    const dot = (x, d, r, col) => { const a = clamp(x / 150, -1, 1), y = 212 - d / 1500 * 190; if (d > 0 && y > 8) { c.fillStyle = col; c.beginPath(); c.arc(128 + a * (40 + d / 1500 * 70), y, r, 0, 7); c.fill(); } };
    field.near.forEach((o) => o.on && Math.abs(o.x - ship.x) < 150 && Math.abs(o.y - ship.y) < 60 && dot(o.x - ship.x, ship.z - o.z, clamp(o.r / 3, 2, 6), 'rgba(255,255,255,.55)'));
    field.gems.forEach((o) => o.on && dot(o.x - ship.x, ship.z - o.z, 2.5, accent)); field.mines.forEach((o) => o.on && dot(o.x - ship.x, ship.z - o.z, 5, '#ff4a2a')); field.beacons.forEach((o) => o.on && dot(o.x - ship.x, ship.z - o.z, 6, '#fff'));
    c.fillStyle = accent; c.beginPath(); c.moveTo(128, 200); c.lineTo(138, 222); c.lineTo(118, 222); c.fill();
    if (seat < .5) return;
    const p = gaugeCv.getContext('2d'); p.fillStyle = '#04080e'; p.fillRect(0, 0, 512, 256); p.lineWidth = 14; p.strokeStyle = 'rgba(255,255,255,.14)'; p.beginPath(); p.arc(256, 210, 168, Math.PI, 0); p.stroke(); p.strokeStyle = accent; p.beginPath(); p.arc(256, 210, 168, Math.PI, Math.PI * (1 + clamp(ship.speed / 620, .01, 1))); p.stroke();
    p.fillStyle = '#fff'; p.textAlign = 'center'; p.font = '600 58px Unbounded, sans-serif'; p.fillText(kms > 1e5 ? 'JUMP' : kms.toLocaleString('en'), 256, 186); p.font = '22px "JetBrains Mono", monospace'; p.fillStyle = accent; p.fillText('KM/S', 256, 222); p.fillRect(40, 240, 432 * done, 6);
    const q = statusCv.getContext('2d'); q.fillStyle = '#04080e'; q.fillRect(0, 0, 256, 256); [['SHIELD', shield, shield < 35 ? '#ff4a2a' : '#fff'], ['BOOST', energy, accent]].forEach(([n, v, col], i) => { q.fillStyle = col; q.font = '22px "JetBrains Mono", monospace'; q.textAlign = 'left'; q.fillText(n, 20, 46 + i * 112); q.textAlign = 'right'; q.fillText(`${Math.round(v)}`, 236, 46 + i * 112); q.globalAlpha = .2; q.fillRect(20, 62 + i * 112, 216, 26); q.globalAlpha = 1; for (let k = 0; k < 12; k++) if (v > k / 12 * 100) q.fillRect(20 + k * 18, 62 + i * 112, 15, 26); });
    Object.values(engine.screens).forEach((t) => { t.needsUpdate = true; });
  }

  function chartRoom(dt) {
    const { renderer, map, lens, uTime } = engine, tall = innerWidth / innerHeight < .9, U = lens.U; time += dt; uTime.value = time % 1000;
    map.camera.aspect = innerWidth / innerHeight; map.uPx.value = innerHeight / 900 * (engine.ratio || 1);
    map.update(time, dt, picked, mapFrom === 'ready' ? picked : sector % worlds.length, worlds.map((w) => !!chart[w.name]), tall, isReduced());
    U.uBlur.value = U.uFringe.value = U.uHurt.value = U.uWarp.value.w = U.uFlash.value.w = lens.sun.uPower.value = 0; U.uTime.value = time % 100;
    renderer.setRenderTarget(lens.main); renderer.clear(); renderer.render(map.scene, map.camera); lens.develop();
    map.spots.forEach((p, i) => { V.copy(p); V.y -= 4.6; V.project(map.camera); const n = nodesEl.children[i], on = V.z < 1 && Math.abs(V.x) < .97 && Math.abs(V.y) < .95; n.style.visibility = on ? '' : 'hidden'; n.style.transform = `translate(-50%, 0) translate(${((V.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - V.y) / 2 * innerHeight).toFixed(1)}px)`; });
    dialog.classList.remove('fl-film', 'fl-seat'); engine.score.update(0, 0, 0, 0, false);
  }

  /* ---- Every frame ---- */
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const real = (now - last) / 1000 || 0; last = now; if (!engine || mode === 'loading') return;
    const { renderer, scene, camera, sky, field, craft, lens, uTime, score: audio } = engine, calm = isReduced(), dt = mode === 'paused' ? 0 : Math.min(.05, real);
    // hold the frame rate by lowering resolution if this device can't keep up
    if (jump) frames = slow = 0; // changing resolution takes a moment, so never in hyperspace
    else if (dt && real < .2) { slow += real; if (++frames === 50) {
      const pace = slow / 50; frames = slow = 0;
      if (pace > .0205 && res > .5) { ceiling = steady ? res * .95 : ceiling; steady = 0; res = Math.max(.5, res * .85); resize(); }
      else if (res < ceiling && ++steady > 8 && film) { res = Math.min(ceiling, res * 1.12); steady = 1; resize(); } // try sharper again after a calm spell, when a film scene hides the change
    } }
    time += dt; uTime.value = time % 1000; entry = Math.max(0, entry - dt);
    if (mode === 'map') { chartRoom(Math.min(.05, real)); return; }
    if (film && mode === 'playing') { film.t += dt; arriving = film.all - film.t; if (arriving <= 0) { film = null; arriving = 0; } }
    if (mode === 'playing') { fly(dt); if (mode === 'playing') runComms(); }
    else if (dt) { ship.speed += ((mode === 'over' ? 60 : 170) - ship.speed) * approach(1, dt); ship.z -= ship.speed * dt; boost *= 1 - dt; if (mode === 'ready') { ship.x = Math.sin(time * .3) * 6; ship.y = Math.sin(time * .43) * 3; ship.roll = Math.sin(time * .3 + 2) * .16; ship.vx = ship.vy = ship.yaw = ship.pitch = 0; if (ship.z < -LENGTH * .36) enter(0); } }
    const hyper = hyperspace(dt); touchdown(); const { ground } = engine;
    if (dt) field.update(time, dt, ship, LENGTH, calm, mode === 'playing' ? .42 + Math.min(.3, sector * .05) : 0);
    shoot(dt, hyper);
    const power = clamp((ship.speed - 60) / 520, 0, 1) * .6 + boost * .4 + hyper * .4; craft.update(time, dt, power, seat, calm);
    sky.update(time, camera, clamp(-ship.z / LENGTH, 0, 1), ship.x, ship.y, orbit);
    if (landed) ground.update(time, ship, camera.position, drop, calm);
    engine.air.intensity = landed ? 1.25 : .45 + orbit * .45; engine.air.groundColor.set(biome().sky[1]).lerp(V2.set(biome().planet.air), orbit);
    engine.key.target.position.set(ship.x, ship.y, ship.z); engine.key.position.copy(engine.key.target.position).addScaledVector(landed ? ground.sun : sky.sun, 200); engine.fill.target.position.copy(engine.key.target.position); engine.fill.position.copy(camera.position).add(V.set(-14, 22, 10));
    engine.flash.intensity *= Math.exp(-dt * 7); hurt = Math.max(0, hurt - dt * 1.3);

    const U = lens.U; U.uTime.value = time % 100; U.uHurt.value = Math.max(hurt, mode === 'playing' && shield < 35 ? .22 + (calm ? 0 : Math.sin(time * 5) * .1) : 0);
    U.uBlur.value = calm ? 0 : (clamp((ship.speed - 170) / 520, 0, 1) * .16 + hyper * .22) * (film ? .3 : 1); U.uFringe.value = calm ? 0 : .01 + boost * .02 + hyper * .05 + hurt * .09;
    dir.set(ship.vx, ship.vy, -Math.max(ship.speed, 1)).normalize(); V.copy(camera.position).addScaledVector(dir, 900).project(camera);
    if (V.z < 1) U.uCentre.value.set(clamp((V.x + 1) / 2, -.2, 1.2), clamp((V.y + 1) / 2, -.2, 1.2));
    const g = field.portal.position, d = ship.z - g.z; V.copy(g).project(camera); const tan = Math.tan(camera.fov * Math.PI / 360);
    U.uWarp.value.set((V.x + 1) / 2, (V.y + 1) / 2, field.R * 1.15 / Math.max(d, 20) / tan / 2, !calm && field.portal.visible && d > 10 && V.z < 1 ? ease(3200, 900, d) * .9 : 0);
    U.uFlash.value.w = calm ? 0 : jump ? Math.max(1 - Math.abs(jump.t - .42) / .4, 0) * .5 + (jump.done ? ease(JUMP - .4, JUMP, jump.t) * .5 : 0) : entry;
    if (veil > 0) { const c = ground.haze, k = veil * .97; U.uFlash.value.set(Math.sqrt(c.r) * .95, Math.sqrt(c.g) * .95, Math.sqrt(c.b) * .95, k); } else {
    // the flash is the sector's own colour, never full white
    const F = field.accent; U.uFlash.value.x = .35 + F.r * .5; U.uFlash.value.y = .35 + F.g * .5; U.uFlash.value.z = .35 + F.b * .5; }
    V.copy(landed ? ground.sun : sky.sun).multiplyScalar(500).project(sky.camera); const facing = V.z < 1 ? ease(1.7, .7, Math.max(Math.abs(V.x), Math.abs(V.y))) : 0; lens.sun.uSun.value.set((V.x + 1) / 2, (V.y + 1) / 2); lens.sun.uPower.value = facing * .55 * (1 - hyper);

    renderer.setRenderTarget(lens.main); renderer.clear();
    if (hyper < .99) { renderer.render(sky.scene, sky.camera); renderer.clearDepth(); }
    near(hyper < .99); renderer.setRenderTarget(lens.main); renderer.render(scene, camera); lens.develop();
    instruments(hyper);
    dialog.classList.toggle('fl-film', (mode === 'playing' && (arriving > .5 || !!jump)) || (mode === 'over' && panel.hidden)); skipBtn.hidden = !(film && mode === 'playing' && arriving > .9); dialog.classList.toggle('fl-seat', seat > .6);
    audio.update(clamp(ship.speed / 620, 0, 1), boost + hyper, seat, danger, mode === 'playing');
  }
  // in hyperspace only the ship is lit; the field waits outside
  let shown = true; function near(v) { if (v === shown) return; shown = v; engine.space.visible = v; }

  function resize() {
    const ratio = Math.min(devicePixelRatio, tier === 'high' ? 1.4 : tier === 'medium' ? 1.25 : 1) * res, w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio);
    const { renderer, camera, lens, sky, field } = engine; engine.ratio = ratio; renderer.setSize(w, h, false); lens.resize(w, h); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); field.uPx.value = h * .8; sky.uPx.value = Math.max(1, ratio);
  }

  /* ---- Input ---- */
  const FLIGHT = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyX', 'ShiftLeft', 'ShiftRight'];
  function onKey(e) {
    if (!dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.type === 'keyup') { keys.delete(e.code); return; }
    if (e.code === 'KeyP' && !e.repeat) { if (mode === 'playing') pause(); else if (mode === 'paused') resume(); return; }
    if (e.code === 'KeyM' && !e.repeat) { if (mode === 'map') closeMap(); else openMap(); return; }
    if (mode === 'map' && /^Arrow(Left|Right)$/.test(e.code)) { e.preventDefault(); pick((picked + (e.code === 'ArrowRight' ? 1 : worlds.length - 1)) % worlds.length); return; }
    if (mode !== 'playing') return;
    if (film && (e.code === 'Space' || e.code === 'Enter') && !e.target.closest?.('button')) { e.preventDefault(); skipFilm(); return; }
    if (!e.repeat) { if (e.code === 'KeyC') swapView(); if (e.code === 'KeyQ') dodge(-1); if (e.code === 'KeyE') dodge(1); }
    if (!FLIGHT.includes(e.code) || (e.code === 'Space' && e.target.closest?.('button'))) return; // Space still presses a focused button
    e.preventDefault(); keys.add(e.code);
  }
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  canvas.addEventListener('pointerdown', (e) => { if (mode !== 'playing') return; firing = !film; canvas.setPointerCapture(e.pointerId); if (e.pointerType !== 'mouse') drag = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'playing') return; const soft = (v) => Math.sign(v) * Math.pow(Math.min(1, Math.abs(v)), 1.35);
    if (e.pointerType === 'mouse') { stick.x = soft((e.clientX / innerWidth * 2 - 1) * 1.35); stick.y = soft((1 - e.clientY / innerHeight * 2) * 1.35); }
    else if (drag) { stick.x = clamp((e.clientX - drag.x) / 75, -1, 1); stick.y = clamp((drag.y - e.clientY) / 75, -1, 1); }
  });
  const release = (e) => { firing = false; if (e.pointerType !== 'mouse') { drag = null; stick.x = stick.y = 0; } };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  addEventListener('blur', pause); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  addEventListener('resize', () => { if (dialog.open && engine) resize(); });
  function syncMute() { muteBtn.textContent = sound.on ? 'Sound on' : 'Sound off'; muteBtn.setAttribute('aria-pressed', String(sound.on)); }
  dialog.addEventListener('cancel', (e) => { if (mode === 'map') { e.preventDefault(); closeMap(); } });
  dialog.addEventListener('close', () => { cancelAnimationFrame(raf); clearTimeout(endTimer); film = null; engine?.score.stop(); sound.duck(false); queue = []; comms.replaceChildren(); onClose(); });

  async function open() {
    if (!engine) {
      setMode('loading'); const note = el('p', { class: 'mono', text: 'Starting' }); fill(el('p', { class: 'kicker', text: '// Star Courier' }), el('h2', { text: 'Preparing for launch' }), note);
      await new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 30)); });
      try { await build((t) => { note.textContent = t; }); } catch (err) { console.warn('The flight could not start.', err); engine = null; fill(el('h2', { text: 'No launch today' }), el('p', { text: 'This browser could not start the 3D flight. Try a recent browser with graphics acceleration on.' }), el('div', { class: 'g-actions' }, btn('Back to the site', () => dialog.close(), 'btn-primary'))); return; }
    }
    if (!dialog.open) return;
    resize(); toReady(); last = performance.now(); raf = requestAnimationFrame(frame);
  }
  return {
    get open() { return dialog.open; },
    show() { if (dialog.open) return; onOpen(); dialog.showModal(); syncMute(); sound.duck(true); open(); },
  };
}
