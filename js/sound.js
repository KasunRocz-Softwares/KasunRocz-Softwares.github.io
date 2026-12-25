// Optional sound, synthesised in the browser (no audio files). Silent until the visitor turns it on.
export function createSound(button, speed) {
  let ctx = null, master = null, wind = null, filter = null, on = false, timer = 0;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // a low, slowly beating drone
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass'; low.frequency.value = 480;
    low.connect(master);
    [55, 55.4, 82.5, 110.2, 220, 330.5].forEach((f, i) => { // the top two carry on small speakers
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = i < 4 ? .05 : .012;
      o.connect(g).connect(low); o.start();
    });

    // filtered noise that swells while the camera is flying
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = .8;
    wind = ctx.createGain(); wind.gain.value = 0;
    noise.connect(filter).connect(wind).connect(master);
    noise.start();
  }

  function follow() {
    const s = speed();
    wind.gain.setTargetAtTime(s * .14, ctx.currentTime, .12);
    filter.frequency.setTargetAtTime(180 + s * 700, ctx.currentTime, .12);
  }

  function set(value) {
    on = value;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? 'Sound on. Turn off' : 'Sound off. Turn on');
    clearInterval(timer);
    if (on) {
      if (!ctx) build();
      ctx.resume();
      timer = setInterval(follow, 80);
    }
    master?.gain.setTargetAtTime(on ? .4 : 0, ctx.currentTime, .25);
    try { localStorage.setItem('sound', on ? '1' : '0'); } catch { /* private mode */ }
  }

  function bell(i) {
    if (!on) return;
    const base = 440 * Math.pow(2, [0, 2, 4, 7, 9][i % 5] / 12);
    [1, 1.5].forEach((m, k) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + k * .09;
      o.frequency.value = base * m;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(.09, t + .05);
      g.gain.exponentialRampToValueAtTime(.001, t + 1.4);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 1.5);
    });
  }

  button.addEventListener('click', () => { set(!on); bell(0); });

  // Browsers only allow audio after a gesture, so a remembered "on" resumes at the first one.
  let saved = false;
  try { saved = localStorage.getItem('sound') === '1'; } catch { /* private mode */ }
  if (saved) {
    const wake = (e) => {
      removeEventListener('pointerdown', wake);
      removeEventListener('keydown', wake);
      if (!on && !e.target.closest?.('.sound-btn')) set(true);
    };
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
  }
  document.addEventListener('visibilitychange', () => { if (ctx && on) ctx[document.hidden ? 'suspend' : 'resume'](); });

  return {
    // a soft two-note bell on arriving somewhere
    chime: bell,
    // one short tone, for the game
    blip(freq, seconds, type, volume) {
      if (!on) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(freq * .6, t + seconds);
      g.gain.setValueAtTime(volume, t);
      g.gain.exponentialRampToValueAtTime(.001, t + seconds);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + seconds);
    },
    get on() { return on; },
    toggle() { button.click(); },
  };
}
