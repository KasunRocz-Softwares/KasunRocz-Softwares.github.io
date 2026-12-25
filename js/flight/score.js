// The flight's sound: a small orchestra that follows the action, the engines, and effects placed
// around the pilot's head. All synthesised, and silent unless the site's sound is on.
import { clamp, rand } from './gfx.js';

export function createScore(sound) {
  let rig = null, tune = null, bar = 0, step = 0, next = 0, heat = 0, lastWhoosh = 0;

  function build({ ctx, out }) {
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const squash = ctx.createDynamicsCompressor(); squash.threshold.value = -20; squash.ratio.value = 4; squash.connect(out);
    const all = gain(0, squash);
    const music = gain(.5, all), fx = gain(.75, all), motor = gain(.5, all);
    // a hall: decaying noise makes the reverb
    const len = ctx.sampleRate * 3.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const hall = ctx.createConvolver(); hall.buffer = ir; hall.connect(gain(.5, all));
    const toHall = gain(.8, hall);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const hiss = (type, f, q, to) => { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = gain(0, to); n.buffer = nb; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; n.connect(b).connect(g); n.start(0, Math.random() * 2); return { b, g }; };
    // engines: two beating low tones, a sub, and the roar of gas
    const muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 900; muffle.connect(motor);
    const tones = [['sawtooth', 41, .1], ['sawtooth', 41.7, .1], ['sine', 30, .34], ['triangle', 123, .05]].map(([type, f, v]) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(gain(v, muffle)); o.start(); return { o, f }; });
    return { ctx, all, music, fx, motor, hall: toHall, nb, muffle, tones, roar: hiss('bandpass', 260, .6, muffle), space: hiss('lowpass', 140, .5, all) };
  }

  function note(type, f, t, dur, vol, { attack = .02, cut = 1800, spread = 0, wet = .5, pan = 0 } = {}) {
    const { ctx, music, hall } = rig, g = ctx.createGain(), l = ctx.createBiquadFilter(), p = ctx.createStereoPanner();
    l.type = 'lowpass'; l.frequency.setValueAtTime(cut * .45, t); l.frequency.linearRampToValueAtTime(cut, t + Math.max(attack, .03)); l.Q.value = .4; p.pan.value = pan;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, t + Math.max(attack, dur * .6)); g.gain.linearRampToValueAtTime(0, t + dur);
    (spread ? [-spread, 0, spread] : [0]).forEach((d) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = d + rand(-2, 2); o.connect(l); o.start(t); o.stop(t + dur + .05); });
    l.connect(g).connect(p); p.connect(music); const w = ctx.createGain(); w.gain.value = wet; p.connect(w).connect(hall);
  }
  function drum(t, f, vol, dur = .7) {
    const { ctx, music, hall } = rig, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + .07); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(music); g.connect(hall); o.start(t); o.stop(t + dur);
  }
  const hz = (semi) => tune.root * Math.pow(2, semi / 12);
  // one sixteenth of the score; instruments join as the flight gets more intense
  function play(t) {
    const chord = tune.chords[bar % tune.chords.length], s16 = 15 / tune.bpm, whole = s16 * 16, s = step % 16;
    if (s === 0) {
      chord.forEach((n, i) => note('sawtooth', hz(n + 12), t, whole * 1.12, .026, { attack: whole * .3, cut: 700 + heat * 1100, spread: 9, wet: .9, pan: (i - 1.5) * .4 })); // strings
      note('sawtooth', hz(chord[0]), t, whole, .055, { attack: .25, cut: 320, spread: 6 }); // basses
      if (heat > .3) chord.slice(1, 3).forEach((n) => note('triangle', hz(n + 24), t, whole * 1.1, .022, { attack: whole * .4, cut: 2400, spread: 14, wet: 1.3 })); // choir
      if (heat > .55) { note('sawtooth', hz(chord[0] - 12 + 12), t, s16 * 7, .07, { attack: .09, cut: 900, spread: 8 }); note('sawtooth', hz(chord[1]), t, s16 * 7, .05, { attack: .1, cut: 1000, spread: 8 }); } // brass
    }
    if (s % 2 === 0 || heat > .7) note('sawtooth', hz(chord[[0, 1, 2, 1, 3, 1, 2, 1][(step >> (heat > .7 ? 0 : 1)) % 8]] + 24), t, s16 * .9, (s % 4 ? .012 : .02) * (.5 + heat), { attack: .008, cut: 1500 + heat * 1500, pan: Math.sin(step) * .5, wet: .35 }); // running strings
    if (bar % 4 === 3 && s === 8 && heat > .3) note('triangle', hz(chord[3] + 24), t, s16 * 8, .04, { attack: .2, cut: 2600, spread: 5, wet: 1 }); // horn call
    if (heat > .4 && (s === 0 || s === 6 || s === 10)) drum(t, s ? 62 : 46, .2 * heat);
    if (heat > .75 && s % 4 === 2) drum(t, 120, .06, .18);
  }

  function noiseHit(t, dur, type, from, to, vol, dest) {
    const { ctx, nb } = rig, n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = nb; n.loop = true; b.type = type; b.Q.value = .9; b.frequency.setValueAtTime(from, t); b.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol * .2, t); g.gain.linearRampToValueAtTime(vol, t + dur * .12); g.gain.exponentialRampToValueAtTime(.001, t + dur); n.connect(b).connect(g).connect(dest); n.start(t, Math.random()); n.stop(t + dur);
  }
  // x, y, z relative to the pilot, in ship lengths or so
  function around(x, y, z) {
    const p = rig.ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 6; p.rolloffFactor = .8;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; p.connect(rig.fx); return p;
  }
  const live = () => rig && sound.on;

  return {
    theme(m) { tune = m; bar = step = 0; },
    // speed and boost 0-1, seat 1 in the cockpit, danger 0-1
    update(speed, boost, seat, danger, running) {
      if (!sound.on) return;
      const g = sound.graph(); if (!g) return;
      if (!rig) rig = build(g);
      const { ctx } = rig, now = ctx.currentTime, set = (p, v, k = .12) => p.setTargetAtTime(v, now, k);
      set(rig.all.gain, running ? 1 : .35, .4);
      heat += (clamp((running ? .3 : .08) + speed * .28 + boost * .3 + danger * .35, 0, 1) - heat) * .02;
      rig.tones.forEach(({ o, f }) => set(o.frequency, f * (.8 + speed * .75 + boost * .3)));
      set(rig.motor.gain, running ? .22 + speed * .22 + boost * .25 : .1); set(rig.muffle.frequency, (seat > .5 ? 380 : 900) + speed * 700 + boost * 900);
      set(rig.roar.g.gain, .05 + speed * .12 + boost * .3); set(rig.roar.b.frequency, 200 + speed * 260 + boost * 500); set(rig.space.g.gain, .05);
      if (!tune) return;
      if (next < now) next = now + .05;
      while (next < now + .25) { play(next); next += 15 / tune.bpm; if (++step % 16 === 0) bar++; }
    },
    stop() { rig?.all.gain.setTargetAtTime(0, rig.ctx.currentTime, .15); },
    whoosh(x, y, size) { if (!live() || rig.ctx.currentTime - lastWhoosh < .09) return; lastWhoosh = rig.ctx.currentTime; noiseHit(lastWhoosh, .5, 'bandpass', 900, 160, clamp(size / 14, .2, 1) * .55, around(x / 5, y / 5, -1)); },
    shot() { if (!live()) return; const { ctx, fx } = rig, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(110, t + .16); g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.001, t + .18); o.connect(g).connect(fx); o.start(t); o.stop(t + .2); noiseHit(t, .12, 'highpass', 3000, 900, .05, fx); },
    boom(x, y, z, size) { if (!live()) return; const p = around(x / 12, y / 12, z / 12), t = rig.ctx.currentTime; noiseHit(t, 1.3, 'lowpass', 1500, 60, size, p); const o = rig.ctx.createOscillator(), g = rig.ctx.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(28, t + .6); g.gain.setValueAtTime(size, t); g.gain.exponentialRampToValueAtTime(.001, t + .8); o.connect(g).connect(p); o.start(t); o.stop(t + .85); },
    crash() { if (!live()) return; const t = rig.ctx.currentTime; noiseHit(t, .9, 'lowpass', 2600, 70, .8, rig.fx); noiseHit(t, .35, 'bandpass', 3200, 700, .3, rig.fx); [0, .22].forEach((d) => drum(t + d, 38, .4)); },
    gem(i) { if (!live() || !tune) return; const c = tune.chords[bar % tune.chords.length]; note('sine', hz(c[i % 4] + 36), rig.ctx.currentTime, .6, .05, { attack: .005, cut: 5000, wet: 1 }); },
    alert() { if (!live()) return; const t = rig.ctx.currentTime; [0, .13].forEach((d) => note('square', 740, t + d, .07, .02, { attack: .003, cut: 2200, wet: .1 })); },
    jump() { if (!live()) return; const t = rig.ctx.currentTime; noiseHit(t, 2.6, 'bandpass', 120, 3800, .5, rig.fx); drum(t + 1.1, 30, .6, 1.8); if (tune) tune.chords[0].forEach((n) => note('sawtooth', hz(n + 12), t + 1.1, 2.6, .045, { attack: .05, cut: 2600, spread: 12, wet: 1.2 })); },
    good() { if (!live() || !tune) return; const t = rig.ctx.currentTime; tune.chords[0].forEach((n, i) => note('triangle', hz(n + 24), t + i * .07, .9, .05, { attack: .01, cut: 4200, wet: 1 })); },
  };
}
