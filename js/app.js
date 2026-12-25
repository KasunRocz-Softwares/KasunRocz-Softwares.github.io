// KasunRocz Softwares — renders projects.json into 3D "worlds" and runs the page's motion.
// To add a project, edit projects.json only. Nothing here needs to change.
import { createSound } from './sound.js';

const ORG = 'KasunRocz-Softwares';
const root = document.documentElement;
const fine = matchMedia('(pointer: fine)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const GLYPHS = '!<>-_\\/[]{}=+*^?#01ABCDEFXZ';
const FALLBACK_ACCENTS = ['#ffb547', '#5cc8ff', '#b197fc', '#ff7eb6', '#7ef29d'];

/* ---------------- Motion preference (OS setting, overridable with the Motion toggle) ---------------- */
let reduce = root.classList.contains('rm');
const motionBtn = document.querySelector('.motion-btn');
function applyMotion() {
  root.classList.toggle('rm', reduce);
  motionBtn?.setAttribute('aria-pressed', String(!reduce));
  motionBtn?.setAttribute('aria-label', reduce ? 'Animations off. Turn on' : 'Animations on. Turn off');
}
applyMotion();
motionBtn?.addEventListener('click', () => {
  reduce = !reduce;
  try { localStorage.setItem('kr-motion', reduce ? 'reduced' : 'full'); } catch { /* storage blocked */ }
  applyMotion();
  universe?.setReduced(reduce);
  measure(); // the worlds' sections are shorter with motion off
  onScroll();
});

/* ---------------- Device quality tier ---------------- */
function pickTier() {
  const conn = navigator.connection || {};
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  const small = innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
  if (conn.saveData || mem <= 2 || (small && (mem <= 4 || cores <= 4))) return 'low';
  if (small || mem <= 4 || cores <= 4) return 'medium';
  return 'high';
}
const tier = pickTier();

/* ---------------- Small DOM helper (textContent only, so JSON/API text is never parsed as HTML) ---------------- */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids) if (kid) n.append(kid);
  return n;
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
}

/* ---------------- GitHub API (cached for an hour per visitor to stay under the rate limit) ---------------- */
async function gh(path) {
  const key = 'gh:' + path;
  try {
    const hit = JSON.parse(localStorage.getItem(key) || 'null');
    if (hit && Date.now() - hit.t < 3600e3) return hit.d;
  } catch { /* storage unavailable */ }
  const r = await fetch('https://api.github.com/' + path, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch { /* storage full or blocked */ }
  return d;
}

async function liveStats(repo, versionEl, starsEl) {
  try {
    const rel = await gh(`repos/${repo}/releases/latest`);
    if (rel && rel.tag_name) {
      versionEl.textContent = /^\d/.test(rel.tag_name) ? 'v' + rel.tag_name : rel.tag_name;
      versionEl.hidden = false;
    }
  } catch { /* no releases */ }
  try {
    const info = await gh(`repos/${repo}`);
    if (info && info.stargazers_count > 0) {
      starsEl.textContent = `★ ${info.stargazers_count}`;
      starsEl.hidden = false;
    }
  } catch { /* rate limited */ }
}

/* ---------------- World (project) rendering ---------------- */
function btn(href, label, primary, external) {
  if (!href) return null;
  return el('a', { class: `btn ${primary ? 'btn-primary magnetic' : 'btn-ghost'}`, href, rel: 'noopener', target: external ? '_blank' : null, text: label });
}

function listingsRow(p) {
  const list = (p.listings || []).filter((l) => l && l.url);
  if (!list.length) return null;
  const row = el('div', { class: 'listed' }, el('span', { class: 'mono', text: 'Listed on' }));
  list.forEach((l) => {
    const name = l.site || 'Listing';
    const a = el('a', { href: l.url, target: '_blank', rel: 'noopener', title: `${p.name} on ${name}` });
    if (l.badge) {
      const img = el('img', { src: l.badge, alt: `${p.name} on ${name}`, height: 34, loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', () => { img.remove(); a.classList.add('text'); a.textContent = name; });
      a.append(img);
    } else {
      a.classList.add('text');
      a.textContent = name;
    }
    row.append(a);
  });
  return row;
}

function world(p, i) {
  const accent = hexToRgb(p.accent) ? p.accent : FALLBACK_ACCENTS[i % FALLBACK_ACCENTS.length];
  const sector = String(i + 1).padStart(2, '0');

  const version = el('a', { class: 'chip', href: p.website || (p.repo ? `https://github.com/${p.repo}/releases` : null), hidden: true });
  const head = el('div', { class: 'world-head' },
    el('span', { class: 'mono', text: `Sector ${sector}${p.category ? ' · ' + p.category : ''}` }),
    version);

  let media = null;
  if (p.image) {
    const img = el('img', { src: p.image, alt: `${p.name} preview`, loading: 'lazy', decoding: 'async', width: 640, height: 300 });
    media = el('figure', { class: 'world-media' }, img);
    img.addEventListener('error', () => media.remove());
  }

  let icon;
  if (p.icon) {
    icon = el('img', { class: 'world-icon', src: p.icon, alt: '', width: 44, height: 44, loading: 'lazy' });
    icon.addEventListener('error', () => icon.replaceWith(el('span', { class: 'world-icon letter', 'aria-hidden': 'true', text: p.name[0] })));
  } else {
    icon = el('span', { class: 'world-icon letter', 'aria-hidden': 'true', text: p.name[0] });
  }

  const features = (p.features || []).length
    ? el('ul', { class: 'readouts', 'aria-label': 'Features' }, ...p.features.map((f) => el('li', { text: f })))
    : null;

  const stars = el('li', { class: 'tag-star', hidden: true });
  const platforms = el('ul', { class: 'platforms' },
    ...(p.platforms || []).map((t) => el('li', { text: t })),
    p.license ? el('li', { text: p.license }) : null,
    stars);

  const actions = el('div', { class: 'actions' },
    btn(p.download, p.downloadLabel || 'Download', true),
    btn(p.website, p.download ? 'Website' : 'Visit website', !p.download),
    btn(p.repo ? `https://github.com/${p.repo}` : null, 'Source', false, true));

  const panel = el('article', { class: 'world-panel tilt' },
    head, media,
    el('div', { class: 'world-title' }, icon, el('h3', { text: p.name })),
    p.tagline ? el('p', { class: 'world-tagline', text: p.tagline }) : null,
    p.description ? el('p', { class: 'world-copy', text: p.description }) : null,
    features,
    listingsRow(p),
    el('div', { class: 'world-foot' }, platforms, actions));

  const section = el('section', {
    class: 'world' + (i % 2 ? ' right' : ''),
    id: p.id || `world-${i + 1}`,
    'data-kf': '',
    'data-sector': p.name,
    'data-accent': accent,
  }, panel);
  section.style.setProperty('--accent', accent);
  section.style.setProperty('--accent-rgb', hexToRgb(accent));

  if (p.repo) liveStats(p.repo, version, stars);
  return { section, panel, accent };
}

/* Other public org repos with GitHub Pages that aren't in projects.json show up automatically. */
async function discover(known) {
  try {
    const repos = await gh(`orgs/${ORG}/repos?per_page=100&type=public`);
    const self = `${ORG}.github.io`.toLowerCase();
    const extra = repos.filter((r) => r.has_pages && !r.fork && !r.archived && r.name.toLowerCase() !== self && !known.has(r.name.toLowerCase()));
    if (!extra.length) return;
    const list = document.getElementById('workshop-list');
    extra.forEach((r) => list.append(
      el('a', { class: 'mini', href: r.homepage || `https://qulaxy.com/${r.name}/`, rel: 'noopener' },
        el('b', { text: r.name }),
        el('span', { text: r.description || 'Project site' }))));
    document.getElementById('workshop').hidden = false;
    measure();
  } catch { /* offline or rate limited */ }
}

/* ---------------- Word splitting ---------------- */
function splitWords(node, cls, counter = { i: 0 }) {
  [...node.childNodes].forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const frag = document.createDocumentFragment();
      child.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.append(' '); return; }
        const outer = document.createElement('span');
        outer.className = cls;
        if (cls === 'w') {
          const inner = document.createElement('span');
          inner.textContent = part;
          inner.style.setProperty('--i', counter.i++);
          outer.append(inner);
        } else {
          outer.textContent = part;
        }
        frag.append(outer);
      });
      child.replaceWith(frag);
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      splitWords(child, cls, counter);
    }
  });
}
document.querySelectorAll('[data-split]').forEach((n) => splitWords(n, 'w'));
const scrubEl = document.querySelector('[data-scrub]');
if (scrubEl) splitWords(scrubEl, 'sw');
const scrubWords = scrubEl ? [...scrubEl.querySelectorAll('.sw')] : [];

/* ---------------- Text scramble ---------------- */
function scramble(node) {
  const final = node.dataset.text || (node.dataset.text = node.textContent);
  if (reduce) { node.textContent = final; return; }
  cancelAnimationFrame(node._scr);
  let frame = 0;
  const total = 20;
  const step = () => {
    const done = (frame / total) * final.length;
    node.textContent = [...final].map((c, i) => (i < done || c === ' ' ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
    if (frame++ < total) node._scr = requestAnimationFrame(step);
    else node.textContent = final;
  };
  step();
}

/* ---------------- Scroll reveal ---------------- */
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (e.isIntersecting && !e.target.closest('.hero')) { e.target.classList.add('in'); io.unobserve(e.target); }
  });
}, { rootMargin: '0px 0px -12% 0px', threshold: .08 });
const observeReveals = (scope) => scope.querySelectorAll('.reveal:not(.in)').forEach((n) => io.observe(n));

/* ---------------- Pointer interactions ---------------- */
function bindPointerFX(scope) {
  if (!fine) return;
  scope.querySelectorAll('.magnetic:not([data-fx])').forEach((n) => {
    n.dataset.fx = '';
    n.addEventListener('pointermove', (e) => {
      if (reduce) return;
      const r = n.getBoundingClientRect();
      n.style.transform = `translate(${(e.clientX - (r.left + r.width / 2)) * .22}px, ${(e.clientY - (r.top + r.height / 2)) * .32}px)`;
    });
    n.addEventListener('pointerleave', () => { n.style.transform = ''; });
  });
  scope.querySelectorAll('.tilt:not([data-fx])').forEach((n) => {
    n.dataset.fx = '';
    n.addEventListener('pointermove', (e) => {
      const r = n.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      n.style.setProperty('--mx', `${px * 100}%`);
      n.style.setProperty('--my', `${py * 100}%`);
      if (!reduce) n.style.transform = `perspective(1100px) rotateX(${(.5 - py) * 5}deg) rotateY(${(px - .5) * 6}deg)`;
    });
    n.addEventListener('pointerleave', () => { n.style.transform = ''; });
  });
}

/* ---------------- Constellation: clickable nodes with project connections ---------------- */
function buildGraph(projects, accents) {
  const tags = new Map();
  const add = (label, pi) => {
    const t = String(label || '').trim();
    if (!t) return;
    const k = t.toLowerCase();
    if (!tags.has(k)) tags.set(k, { label: t, projects: new Set() });
    tags.get(k).projects.add(pi);
  };
  // Most general first, so small screens (which show fewer nodes) keep the platforms and promises.
  projects.forEach((p, pi) => (p.platforms || []).forEach((t) => add(t, pi)));
  projects.forEach((p, pi) => { if (p.license) add(p.license, pi); });
  // Promises come from each project's own data, so they're only linked where they're true.
  projects.forEach((p, pi) => { (p.promises || []).forEach((t) => add(t, pi)); if (p.license) add('Open source', pi); });
  projects.forEach((p, pi) => (p.features || []).forEach((t) => add(t, pi)));
  return {
    hubs: projects.map((p, i) => ({ name: p.name, tagline: p.tagline, accent: accents[i], rgb: hexToRgb(accents[i]) })),
    tags: [...tags.values()].slice(0, innerWidth < 760 ? 18 : 34),
  };
}

function fibonacci(n, i) {
  const phi = Math.acos(1 - (2 * (i + .5)) / n);
  const th = Math.PI * (1 + Math.sqrt(5)) * (i + .5);
  return [Math.cos(th) * Math.sin(phi), Math.sin(th) * Math.sin(phi), Math.cos(phi)];
}

function initConstellation(sphere, graph, worldSections) {
  const nodesEl = sphere.querySelector('.sphere-nodes');
  const svg = sphere.querySelector('.sphere-links');
  const info = document.getElementById('node-info');
  const SVGNS = 'http://www.w3.org/2000/svg';

  // Projects sit on an inner shell, capabilities on the outer shell.
  const nodes = [
    ...graph.hubs.map((h, i) => ({ kind: 'hub', i, label: h.name, hub: h, p: fibonacci(graph.hubs.length, i), r: .48 })),
    ...graph.tags.map((t, i) => ({ kind: 'tag', i, label: t.label, tag: t, p: fibonacci(graph.tags.length, i), r: 1 })),
  ];
  nodes.forEach((n) => {
    n.el = el('button', { class: 'node' + (n.kind === 'hub' ? ' hub' : ''), type: 'button', text: n.label });
    if (n.kind === 'hub') n.el.style.setProperty('--hub-rgb', n.hub.rgb);
    n.el.setAttribute('aria-label', n.kind === 'hub' ? `Project: ${n.label}` : `Capability: ${n.label}`);
    nodesEl.append(n.el);
  });
  const hubs = nodes.filter((n) => n.kind === 'hub');
  const links = [];
  nodes.filter((n) => n.kind === 'tag').forEach((t) => {
    t.tag.projects.forEach((pi) => {
      const h = hubs[pi];
      const line = document.createElementNS(SVGNS, 'line');
      line.setAttribute('stroke', h.hub.accent);
      svg.append(line);
      links.push({ t, h, line });
    });
  });

  let active = null; // the selected node
  let hover = null;
  const related = (n) => {
    const set = new Set([n]);
    links.forEach((l) => { if (l.t === n) set.add(l.h); if (l.h === n) set.add(l.t); });
    return set;
  };

  function showInfo(n) {
    info.replaceChildren();
    if (!n) {
      info.append(el('p', { class: 'mono', text: 'Hover or select a node' }), el('p', { class: 'node-info-title', text: 'Pick any node to see its connections.' }));
      info.style.removeProperty('--hub-rgb');
      return;
    }
    const fly = (h) => {
      const b = el('button', { type: 'button' }, el('i'), document.createTextNode(`Fly to ${h.label} →`));
      b.style.setProperty('--hub-rgb', h.hub.rgb);
      b.addEventListener('click', () => worldSections[h.i]?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }));
      return b;
    };
    if (n.kind === 'hub') {
      const count = links.filter((l) => l.h === n).length;
      info.style.setProperty('--hub-rgb', n.hub.rgb);
      info.append(
        el('p', { class: 'mono', text: 'Project world' }),
        el('p', { class: 'node-info-title', text: n.label }),
        el('p', { class: 'node-info-sub', text: `${n.hub.tagline ? n.hub.tagline + ' ' : ''}Linked to ${count} capabilities.` }),
        el('div', { class: 'node-links' }, fly(n)));
    } else {
      const ps = hubs.filter((h) => n.tag.projects.has(h.i));
      info.style.removeProperty('--hub-rgb');
      info.append(
        el('p', { class: 'mono', text: 'Capability' }),
        el('p', { class: 'node-info-title', text: n.label }),
        el('p', { class: 'node-info-sub', text: ps.length === hubs.length ? 'Shared by every project.' : `Found in ${ps.map((h) => h.label).join(' and ')}.` }),
        el('div', { class: 'node-links' }, ...ps.map(fly)));
    }
  }

  // A star map: each label gets its own space once, then drifts gently around that spot.
  let W = 0, H = 0, visible = false, raf = 0, px = 0, py = 0;

  function layout() {
    W = sphere.clientWidth; H = sphere.clientHeight;
    if (!W || !H) return;
    const tagNodes = nodes.filter((n) => n.kind === 'tag');
    const angle = (i, total) => (i / total) * Math.PI * 2 - Math.PI / 2;
    nodes.forEach((n) => {
      n.w = n.el.offsetWidth; n.h = n.el.offsetHeight;
      const hub = n.kind === 'hub';
      const a = hub ? angle(n.i, hubs.length) : angle(tagNodes.indexOf(n), tagNodes.length);
      n.hx = Math.cos(a) * W * (hub ? .2 : .4); n.hy = Math.sin(a) * H * (hub ? .22 : .43);
      n.x = n.hx; n.y = n.hy;
    });
    const gap = 9;
    for (let it = 0; it < 420; it++) {
      const pull = it < 260 ? .012 : 0;
      nodes.forEach((n) => { n.x += (n.hx - n.x) * pull; n.y += (n.hy - n.y) * pull; });
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const p = nodes[i], q = nodes[j];
          const ox = (p.w + q.w) / 2 + gap - Math.abs(p.x - q.x), oy = (p.h + q.h) / 2 + gap - Math.abs(p.y - q.y);
          if (ox <= 0 || oy <= 0) continue;
          const share = p.kind === q.kind ? .5 : p.kind === 'hub' ? .2 : .8;
          if (ox < oy * 2) { const d = (p.x < q.x ? -1 : 1) * ox; p.x += d * share; q.x -= d * (1 - share); }
          else { const d = (p.y < q.y ? -1 : 1) * oy; p.y += d * share; q.y -= d * (1 - share); }
        }
      }
      nodes.forEach((n) => {
        const mx = Math.max(0, (W - n.w) / 2), my = Math.max(0, (H - n.h) / 2);
        n.x = clamp(n.x, -mx, mx); n.y = clamp(n.y, -my, my);
      });
    }
  }

  function render(now = 0) {
    const focus = active || hover;
    const rel = focus ? related(focus) : null;
    const t = reduce ? 0 : now / 1000;
    nodes.forEach((n, i) => {
      const hub = n.kind === 'hub';
      const par = reduce ? 0 : hub ? 6 : 3;
      n.sx = n.x + Math.sin(t * .7 + i * 1.7) * (reduce ? 0 : 2) + px * par;
      n.sy = n.y + Math.cos(t * .6 + i * 2.3) * (reduce ? 0 : 2) + py * par;
      n.el.style.transform = `translate(-50%, -50%) translate3d(${n.sx.toFixed(1)}px, ${n.sy.toFixed(1)}px, 0)`;
      n.el.style.opacity = !rel || rel.has(n) ? '1' : '.2';
      n.el.style.zIndex = String((hub ? 50 : 0) + (rel && rel.has(n) ? 200 : 0));
      n.el.classList.toggle('is-active', n === active);
      n.el.classList.toggle('is-related', !!(rel && rel.has(n) && n !== focus));
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    links.forEach((l) => {
      const hot = rel && (l.t === focus || l.h === focus);
      l.line.setAttribute('x1', (W / 2 + l.t.sx).toFixed(1));
      l.line.setAttribute('y1', (H / 2 + l.t.sy).toFixed(1));
      l.line.setAttribute('x2', (W / 2 + l.h.sx).toFixed(1));
      l.line.setAttribute('y2', (H / 2 + l.h.sy).toFixed(1));
      l.line.style.strokeOpacity = hot ? '.9' : rel ? '.03' : '.14';
      l.line.classList.toggle('hot', !!hot);
    });
  }

  function loop(now) {
    render(now);
    raf = visible && !reduce ? requestAnimationFrame(loop) : 0;
  }
  function kick() { if (!raf && visible && !reduce) raf = requestAnimationFrame(loop); else render(performance.now()); }

  function select(n) {
    active = n === active ? null : n;
    showInfo(active);
    kick();
  }

  nodes.forEach((n) => {
    n.el.addEventListener('click', () => select(n));
    n.el.addEventListener('pointerenter', () => { hover = n; kick(); });
    n.el.addEventListener('pointerleave', () => { if (hover === n) hover = null; kick(); });
    n.el.addEventListener('focus', () => { hover = n; kick(); });
    n.el.addEventListener('blur', () => { if (hover === n) hover = null; kick(); });
  });

  const relayout = () => { layout(); render(performance.now()); };
  addEventListener('resize', relayout);
  document.fonts?.ready.then(relayout);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(sphere);
  relayout();

  sphere.addEventListener('pointermove', (e) => {
    const r = sphere.getBoundingClientRect();
    px = (e.clientX - r.left) / r.width * 2 - 1;
    py = (e.clientY - r.top) / r.height * 2 - 1;
  });
  sphere.addEventListener('pointerleave', () => { px = py = 0; });
  // clicking empty space clears the selection
  sphere.addEventListener('click', (e) => { if (!e.target.closest('.node')) select(null); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && active) select(null); });
}

/* ---------------- Scroll → scene keyframes, panels, HUD, readout ---------------- */
let universe = null;
let kfEls = [];
let sectors = [];
let accents = [];
const spans = new Map(); // each world section's [top, height], so scrolling never has to measure the page
let stops = []; // [page position, stop number]; a world has two, its way in and its way out
let panels = [];
let maxScroll = 1;
let activeIdx = -1;
const hud = document.getElementById('hud');
const sectorEl = document.querySelector('[data-readout-sector]');
const coordsEl = document.querySelector('[data-readout-coords]');
const visionEl = document.getElementById('vision');

const IN = .16, OUT = .84; // the part of a world's section spent inside its planet

function collectKeyframes() {
  kfEls = [...document.querySelectorAll('[data-kf]')];
  sectors = kfEls.map((n) => n.dataset.sector || 'Section');
  accents = kfEls.map((n) => n.dataset.accent || '#3cf2c8');
  hud.replaceChildren(...kfEls.map((n, i) => el('a', { href: '#' + n.id, 'data-hud': i }, el('span', { text: sectors[i] }), el('i'))));
  activeIdx = -1;
}

function measure() {
  if (!kfEls.length) return;
  maxScroll = Math.max(1, root.scrollHeight - innerHeight);
  stops = [];
  kfEls.forEach((n, i) => {
    const r = n.getBoundingClientRect(), top = r.top + scrollY;
    if (n.classList.contains('world')) {
      spans.set(n, [top, r.height]);
      stops.push([top + r.height * IN, i], [top + r.height * OUT, i]);
    }
    else stops.push([top + r.height / 2, i]);
  });
  const last = stops[stops.length - 1];
  last[0] = Math.min(last[0], maxScroll + innerHeight / 2);
  panels.forEach((p) => { p.dataset.h = p.offsetHeight; p.style.top = `${panelTop(p, 0)}px`; });
}

function computeT() {
  const y = scrollY + innerHeight / 2;
  if (!stops.length || y <= stops[0][0]) return 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const [y0, t0] = stops[i], [y1, t1] = stops[i + 1];
    if (y < y1) return t0 + (t1 - t0) * (y - y0) / (y1 - y0);
  }
  return stops[stops.length - 1][1];
}

// How far through a world's inside the page is: 0 on the way in, 1 on the way out.
function throughWorld(section, middle) {
  const [top, height] = spans.get(section);
  return ((middle - top) / height - IN) / (OUT - IN);
}
// Panels sit centred. One taller than the screen starts at its top and moves to its bottom as you scroll.
function panelTop(panel, q) {
  const h = Number(panel.dataset.h), room = innerHeight - h;
  return room > 120 ? Math.max(84, room / 2) : 84 + (room - 14 - 84) * q;
}

// A project's panel materialises once you are inside its world and dissolves before you leave.
function updatePanels() {
  let i = -1, p = 0, side = 0;
  const middle = scrollY + innerHeight / 2; // read once, before the styles change
  panels.forEach((panel, k) => {
    const section = panel.closest('[data-kf]');
    if (!section) return; // the "no projects" message stays put
    const q = throughWorld(section, middle);
    const vis = smooth(.2, .32, q) * (1 - smooth(.72, .84, q));
    if (q >= 0 && q <= 1) { i = k; p = q; side = innerWidth > 960 ? vis * (k % 2 ? .19 : -.19) : 0; }
    panel.style.opacity = vis.toFixed(3);
    panel.style.visibility = vis < .01 ? 'hidden' : '';
    panel.classList.toggle('in-view', vis > .5);
    panel.style.pointerEvents = vis < .15 ? 'none' : '';
    panel.style.top = `${panelTop(panel, clamp((q - .36) / .3, 0, 1)).toFixed(1)}px`;
    // it arrives from ahead and passes by, like everything else in the world
    panel.style.scale = reduce ? '' : (q < .5 ? .82 + .18 * vis : 1.18 - .18 * vis).toFixed(3);
    panel.style.filter = '';
  });
  return [i, p, side];
}

function onScroll() {
  const t = computeT();
  root.style.setProperty('--p', (scrollY / maxScroll).toFixed(4));
  universe?.setProgress(t, ...updatePanels());

  const idx = clamp(Math.round(t), 0, Math.max(0, sectors.length - 1));
  if (idx !== activeIdx && sectors.length) {
    activeIdx = idx;
    [...hud.children].forEach((a, i) => a.classList.toggle('active', i === idx));
    root.style.setProperty('--live', accents[idx]);
    if (sectorEl) {
      sectorEl.dataset.text = `SECTOR ${String(idx).padStart(2, '0')} · ${sectors[idx].toUpperCase()}`;
      scramble(sectorEl);
    }
    if (idx > 0) sound.chime(idx);
  }

  if (visionEl && scrubWords.length) {
    const r = visionEl.getBoundingClientRect();
    const p = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
    const lit = reduce ? scrubWords.length : Math.floor(p * 1.25 * scrubWords.length);
    scrubWords.forEach((w, i) => w.classList.toggle('lit', i < lit));
  }
}

let scrollQueued = false;
addEventListener('scroll', () => {
  if (scrollQueued) return;
  scrollQueued = true;
  requestAnimationFrame(() => { scrollQueued = false; onScroll(); });
}, { passive: true });
addEventListener('resize', () => { measure(); onScroll(); });
addEventListener('load', () => { measure(); onScroll(); });

/* ---------------- Loader: real stages ---------------- */
const STAGES = [
  { key: 'data', label: 'Fetching projects', w: .15 },
  { key: 'fonts', label: 'Loading typefaces', w: .15 },
  { key: 'engine', label: 'Loading 3D engine', w: .42 },
  { key: 'scene', label: 'Compiling shaders', w: .28 },
];
const done = new Set();
const markDone = (key) => done.add(key);
const pctEl = document.querySelector('[data-pct]');
const stageEl = document.querySelector('[data-stage]');
const barEl = document.querySelector('[data-bar]');
let pct = 0;
let stageStart = performance.now();
let lastStage = '';
let forceReady = false;
setTimeout(() => { forceReady = true; }, 7000);

function loaderTick(now) {
  const current = STAGES.find((s) => !done.has(s.key));
  if (current && current.key !== lastStage) { lastStage = current.key; stageStart = now; }
  let goal = STAGES.reduce((a, s) => a + (done.has(s.key) ? s.w : 0), 0);
  if (current) goal += current.w * Math.min(.85, (now - stageStart) / 2500); // creep within the running stage
  const ready = !current || forceReady;
  if (ready) goal = 1;
  pct += (goal * 100 - pct) * (ready ? .2 : .1);
  if (pctEl) pctEl.textContent = String(Math.round(pct)).padStart(3, '0');
  if (barEl) barEl.style.setProperty('--lp', (pct / 100).toFixed(3));
  if (stageEl) stageEl.textContent = ready ? 'Igniting core' : current.label;
  if (ready && pct > 99.3) { onLoaded(); return; }
  requestAnimationFrame(loaderTick);
}
requestAnimationFrame(loaderTick);
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => markDone('fonts'));

/* ---------------- Boot: projects → worlds → universe ---------------- */
const worldsList = document.getElementById('worlds-list');
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const booted = fetch('projects.json', { cache: 'no-cache' })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(({ projects = [] }) => projects.filter((p) => p && p.name))
  .catch(() => null)
  .then(async (projects) => {
    markDone('data');
    const list = projects || [];
    if (projects === null || !list.length) {
      worldsList.append(el('section', { class: 'world' },
        el('article', { class: 'world-panel world-error' },
          el('p', { class: 'world-tagline', text: projects === null ? "Couldn't load the project list." : 'Projects are on the way.' }),
          el('p', { class: 'world-copy' }, document.createTextNode('See every project on '),
            el('a', { href: `https://github.com/${ORG}`, text: 'GitHub' }), document.createTextNode('.')))));
    }
    const built = list.map(world);
    worldsList.append(...built.map((b) => b.section));
    panels = [...worldsList.querySelectorAll('.world-panel')];

    const count = document.getElementById('stat-count');
    if (count) count.dataset.count = String(list.length);

    initConstellation(document.getElementById('sphere'), buildGraph(list, built.map((b) => b.accent)), built.map((b) => b.section));
    observeReveals(document);
    bindPointerFX(document);
    collectKeyframes();
    measure();
    onScroll();

    const known = new Set(list.flatMap((p) => [p.id, p.repo && p.repo.split('/')[1]]).filter(Boolean).map((s) => s.toLowerCase()));
    discover(known);

    const worlds = list.map((p, i) => ({ name: p.name, features: p.features, accent: built[i].accent, planet: p.planet }));
    try {
      // the signs inside the worlds are drawn in the display font, so give it a moment to arrive
      const font = Promise.race([document.fonts?.load('600 64px Unbounded'), new Promise((r) => { setTimeout(r, 1500); })]).catch(() => {});
      const [{ createUniverse }] = await Promise.all([import('./scene.js'), font]);
      markDone('engine');
      await nextFrame(); // let the loader show "Compiling shaders" before the GPU work blocks
      universe = createUniverse(document.getElementById('universe'), { mobile: innerWidth < 760, reduce, worlds, tier, onCross: crossPortal, onGate: (k) => sound.chime(k) });
      measure();
      onScroll();
      if (list.length) initGame(list, built);
    } catch (err) {
      console.warn('3D scene unavailable, using static background.', err);
      root.classList.add('no-webgl');
      markDone('engine');
    }
    markDone('scene');
  });

/* ---------------- Mini-game: opened over the page, downloaded on first use ---------------- */
let game = null;
// It needs WebGL, so its buttons appear only once the 3D scene is up.
function initGame(list, built) {
  const buttons = document.querySelectorAll('[data-open="game"]');
  let loading = false;
  const open = async () => {
    if (loading) return;
    loading = true;
    stopTour();
    try {
      const { createGame } = await import('./game.js');
      game ||= createGame({
        el, tier, sound, isReduced: () => reduce,
        worlds: list.map((p, i) => ({ name: p.name, tagline: p.tagline, features: p.features, kind: p.planet, accent: built[i].accent, section: built[i].section })),
        onOpen: () => { root.classList.add('modal'); universe.setPaused(true); },
        onClose: () => { root.classList.remove('modal'); universe.setPaused(false); },
        onVisit: (w) => w.section.scrollIntoView({ behavior: 'instant', block: 'center' }),
      });
      game.show();
    } catch (err) {
      console.warn('The game could not start.', err);
      buttons.forEach((b) => { b.hidden = true; });
    }
    loading = false;
  };
  buttons.forEach((b) => { b.hidden = false; b.addEventListener('click', open); });
}

// Going in or out of a planet: a wash of its colour covers the change of scene.
const portal = document.querySelector('.portal');
function crossPortal(color) {
  portal.style.background = `radial-gradient(circle, #fff, ${color} 55%)`;
  portal.animate([{ opacity: reduce ? .5 : .95 }, { opacity: 0 }], { duration: reduce ? 250 : 750, easing: 'ease-out' });
}

/* ---------------- Cinematic entrance ---------------- */
let loadedOnce = false;
function onLoaded() {
  if (loadedOnce) return;
  loadedOnce = true;
  if (pctEl) pctEl.textContent = '100';
  root.classList.add('loaded');

  let seen = false;
  try { seen = sessionStorage.getItem('kr-intro') === '1'; sessionStorage.setItem('kr-intro', '1'); } catch { /* storage blocked */ }
  const dur = universe ? universe.intro(seen) : 0;
  requestAnimationFrame(() => root.classList.add('scene-ready'));

  const heroAt = reduce || !dur ? 0 : dur * 520; // headline rises just after the core ignites
  const doneAt = reduce || !dur ? 0 : dur * 880;
  setTimeout(() => {
    root.classList.add('hero-in');
    document.querySelectorAll('.hero .reveal').forEach((n) => n.classList.add('in'));
    booted.then(countUp);
  }, heroAt);
  setTimeout(() => root.classList.add('intro-done'), doneAt);
}

function countUp() {
  document.querySelectorAll('[data-count]').forEach((n) => {
    const to = Number(n.dataset.count);
    if (reduce) { n.textContent = to; return; }
    const t0 = performance.now() + 300;
    const step = (now) => {
      const p = clamp((now - t0) / 1400, 0, 1);
      n.textContent = Math.round(to * (1 - Math.pow(1 - p, 4)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* ---------------- Static page wiring ---------------- */
document.querySelectorAll('[data-scramble]').forEach((n) => {
  n.dataset.text = n.textContent;
  n.addEventListener('mouseenter', () => scramble(n));
  n.addEventListener('focus', () => scramble(n));
});
observeReveals(document);
bindPointerFX(document);

const UI = 'dialog, a, button, .world-panel, .card, .nav, .sphere';
const glowEl = document.querySelector('.cursor-glow');
const ptr = { x: innerWidth / 2, y: innerHeight / 2, gx: innerWidth / 2, gy: innerHeight / 2 };
addEventListener('pointermove', (e) => {
  ptr.x = e.clientX; ptr.y = e.clientY;
  universe?.setPointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
  if (e.pointerType === 'touch') universe?.clearHover();
  const onUi = !!e.target.closest(UI);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.toggle('planet-hover', !!universe?.hovering && !onUi)));
}, { passive: true });
if (fine && glowEl) {
  const follow = () => {
    if (!reduce) {
      ptr.gx += (ptr.x - ptr.gx) * .12;
      ptr.gy += (ptr.y - ptr.gy) * .12;
      glowEl.style.setProperty('--cx', `${ptr.gx}px`);
      glowEl.style.setProperty('--cy', `${ptr.gy}px`);
    }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}

addEventListener('pointerdown', (e) => {
  if (e.target.closest('.sphere, dialog')) return;
  universe?.pulse(.8);
  if (reduce) return;
  const n = e.pointerType === 'touch' ? 8 : 12;
  for (let i = 0; i < n; i++) {
    const s = el('span', { class: 'spark' });
    s.style.left = `${e.clientX}px`;
    s.style.top = `${e.clientY}px`;
    document.body.append(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * .5;
    const d = 28 + Math.random() * 54;
    s.animate([
      { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(0)`, opacity: 0 },
    ], { duration: 650 + Math.random() * 350, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = () => s.remove();
  }
}, { passive: true });

// Planets react to a real click or tap only: the browser sends none for a swipe.
addEventListener('click', (e) => {
  if (e.target.closest(UI)) return;
  const touch = e.pointerType === 'touch';
  universe?.setPointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
  requestAnimationFrame(() => requestAnimationFrame(() => { universe?.poke(); if (touch) universe?.clearHover(); }));
});

const sound = createSound(document.querySelector('.sound-btn'), () => universe?.speed || 0);

/* ---------------- Autopilot tour: one continuous ride down the page; any input hands control back ---------------- */
const tourNote = document.querySelector('.tour-note');
let touring = false;
function stopTour() {
  if (!touring) return;
  touring = false;
  root.classList.remove('touring');
  tourNote.textContent = '';
}
document.querySelectorAll('.tour-btn').forEach((b) => b.addEventListener('click', () => {
  touring = true;
  root.classList.add('touring');
  tourNote.textContent = 'Autopilot · scroll, tap or press a key to stop';
  let y = scrollY, last = performance.now(), pace = 0;
  const step = (now) => {
    if (!touring) return;
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    const reading = panels.some((p) => Number(p.style.opacity) > .6);
    pace += ((reading ? .15 : .5) - pace) * Math.min(1, dt * 2); // screens per second: slower while a card is up
    y += pace * innerHeight * dt;
    scrollTo({ top: y, behavior: 'instant' });
    if (y >= maxScroll) stopTour(); else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));
// the sound button is left out so it can be muted mid-tour
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => addEventListener(type, (e) => { if (!e.target.closest?.('.sound-btn')) stopTour(); }, { passive: true }));
motionBtn?.addEventListener('click', stopTour);

const nav = document.getElementById('nav');
const menuBtn = nav.querySelector('.menu-btn');
menuBtn.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
});
nav.querySelectorAll('.nav-links a, .nav-links button').forEach((a) => a.addEventListener('click', () => {
  nav.classList.remove('open');
  menuBtn.setAttribute('aria-expanded', 'false');
}));

if (coordsEl) {
  setInterval(() => {
    if (!universe || document.hidden) return;
    const p = universe.camera.position;
    coordsEl.textContent = `X ${p.x.toFixed(1)}  Y ${p.y.toFixed(1)}  Z ${p.z.toFixed(1)}`;
  }, 120);
}

const yearEl = document.querySelector('[data-year]');
if (yearEl) yearEl.textContent = new Date().getFullYear();
