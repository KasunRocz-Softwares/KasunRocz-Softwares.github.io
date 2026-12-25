// What makes each sector its own place. A project's `planet` kind (see README) picks the entry.
// sky: deep space, gas, highlights, and a second cloud colour.
// planet: palette runs from low ground to high; sea/ridge/bands/crater/glow shape the surface.
// music: root note in Hz, chords as semitones from the root, beats per minute.
export const BIOMES = {
  ring: {
    place: 'The Amber Rings', sky: ['#05070d', '#6e3c1b', '#ffd3a0', '#123a4e'], sun: { dir: [.74, .3, -.6], color: '#fff0dc' },
    planet: { palette: ['#5a2c14', '#a8622c', '#d9a263', '#f3dcb0'], bands: 1, air: '#ffb872', rings: '#e8c08a', at: [-112, -20, -230], size: 92, tilt: .42 },
    debris: 'rock', density: 1, hazard: null, landmarks: ['station'],
    goal: { text: 'Collect 60 energy fragments', event: 'energy', count: 60 },
    music: { root: 55, chords: [[0, 7, 12, 15], [-4, 3, 8, 12], [3, 10, 15, 19], [-2, 5, 10, 14]], bpm: 104 },
    orbit: 'We are dropping between the planet and its rings. Hold her level.',
    surface: 'Dunes for as far as I can see. Follow the road under the arches.',
    late: 'Orbit cleared. The outer belt is thicker, so stay sharp.',
    line: 'Ring debris ahead. Keep your speed up and ride the gaps.',
  },
  waves: {
    place: 'Pulsar Deep', sky: ['#03060f', '#0f4170', '#a9e2ff', '#4b2263'], sun: { dir: [.76, .32, -.57], color: '#eef7ff' },
    planet: { palette: ['#04234a', '#0b4d7d', '#3f7a58', '#d8e6e4'], sea: .56, clouds: .9, air: '#5db8ff', at: [-120, -46, -215], size: 104, tilt: -.2 },
    debris: 'ice', density: .7, hazard: 'pulse', landmarks: ['station'],
    goal: { text: 'Thread 8 pulse waves', event: 'clear', count: 8 },
    music: { root: 65.4, chords: [[0, 7, 14, 16], [-3, 4, 12, 16], [5, 12, 16, 21], [-5, 2, 11, 14]], bpm: 116 },
    orbit: 'Storm systems below. Skim the air to charge your boost.',
    surface: 'The towers down here still keep the beat. Fly between them.',
    late: 'The pulsar has noticed us. The waves are coming faster.',
    line: 'A pulsar is sweeping this sector. Every wave has one opening: find it.',
  },
  crystal: {
    place: 'The Violet Lattice', sky: ['#04040c', '#3b2473', '#e6ccff', '#0e4d62'], sun: { dir: [-.74, .34, -.58], color: '#f6efff' },
    planet: { palette: ['#1b1238', '#4a3690', '#9c86dd', '#f1eaff'], ridge: 1, air: '#a98bff', at: [104, 40, -240], size: 74, tilt: .3 },
    debris: 'crystal', density: .75, hazard: 'laser', landmarks: ['wreck'],
    goal: { text: 'Cross 8 security lattices', event: 'clear', count: 8 },
    music: { root: 58.3, chords: [[0, 7, 12, 14], [1, 8, 13, 17], [-4, 3, 8, 15], [-2, 5, 12, 14]], bpm: 96 },
    orbit: 'Low pass over the crystal highlands. Look at those peaks.',
    surface: 'A canyon of living crystal. Mind the walls.',
    late: 'Second lattice line ahead. This one guards the portal.',
    line: 'Security lattice online. The beams turn: time your crossing.',
  },
  radar: {
    place: 'Cinder Watch', sky: ['#060506', '#6c2114', '#ffa470', '#26303f'], sun: { dir: [.76, .26, -.6], color: '#ffe6d6' },
    planet: { palette: ['#ff5a1c', '#2a0f0b', '#4b231b', '#8a5a48'], ridge: .8, glow: 1, air: '#ff5a32', at: [-108, -40, -205], size: 98, tilt: .1 },
    debris: 'rock', density: .8, hazard: 'mine', landmarks: ['station'],
    goal: { text: 'Destroy 15 hunter mines', event: 'mine', count: 15 },
    music: { root: 49, chords: [[0, 7, 12, 13], [0, 6, 12, 15], [-4, 3, 8, 12], [1, 8, 13, 17]], bpm: 126 },
    orbit: 'That is molten rock down there. Low is fast, but do not linger.',
    surface: 'Watchtowers, still sweeping. Stay above the lava.',
    late: 'Every mine in the belt just woke up.',
    line: 'Hunter mines are waking up. They follow you, so shoot first.',
  },
  graph: {
    place: 'Verdant Relay', sky: ['#03070a', '#12553f', '#cfffd6', '#5c4a18'], sun: { dir: [-.75, .34, -.57], color: '#fbffee' },
    planet: { palette: ['#052b2a', '#17603a', '#5a8f45', '#e3ecc9'], sea: .47, clouds: .7, air: '#7dffc0', at: [112, -30, -222], size: 90, tilt: -.35 },
    debris: 'rock', density: .75, hazard: 'arc', landmarks: ['ring'],
    goal: { text: 'Pass 8 live relay arcs', event: 'clear', count: 8 },
    music: { root: 61.7, chords: [[0, 7, 11, 16], [2, 9, 14, 18], [-3, 4, 9, 16], [5, 12, 16, 19]], bpm: 110 },
    orbit: 'Green world, clean air. The relays follow its coastline.',
    surface: 'The whole network, rooted in the ground. Follow the links.',
    late: 'The far relays are overloaded. Expect longer arcs.',
    line: 'The relay network is arcing between nodes. The station is hollow: fly straight through it.',
  },
  pages: {
    place: 'The Silent Archive', sky: ['#07060c', '#5a254e', '#ffc6dd', '#1d3a68'], sun: { dir: [.75, -.3, -.59], color: '#fff4f6' },
    planet: { palette: ['#3a2433', '#7a5468', '#b8929f', '#f4e6e8'], crater: 1, air: '#ff9ac8', at: [-100, 44, -235], size: 66, tilt: .2 },
    debris: 'metal', density: .95, hazard: null, landmarks: ['wreck', 'wreck'],
    goal: { text: 'Clear 25 pieces of wreckage', event: 'debris', count: 25 },
    music: { root: 51.9, chords: [[0, 7, 12, 15], [-2, 5, 10, 15], [-4, 3, 10, 12], [-5, 2, 7, 11]], bpm: 88 },
    orbit: 'This was the home of the archive. Nobody has flown this orbit in years.',
    surface: 'So this is the archive. Every page they ever kept.',
    late: 'The rest of the fleet is out here. Watch the shadows.',
    line: 'An archive fleet was lost here. Watch for hull plates turning in the dark.',
  },
  lens: {
    place: 'Event Horizon', sky: ['#020406', '#0c3f46', '#c4f7ea', '#5e3514'], sun: { dir: [-.76, .3, -.57], color: '#f4fffb' },
    planet: { palette: ['#0d2b30', '#2c666a', '#86b9b4', '#eefaf6'], ridge: .5, air: '#7fe9da', at: [-150, 34, -260], size: 34, tilt: .5 },
    hole: { at: [44, 22, -205], size: 11 },
    debris: 'rock', density: 1.05, hazard: 'gravity', landmarks: ['wreck'],
    goal: { text: 'Boost for 12 seconds against the pull', event: 'boost', count: 12 },
    music: { root: 43.7, chords: [[0, 7, 12, 19], [-4, 3, 8, 15], [-7, 0, 5, 12], [-2, 5, 10, 17]], bpm: 120 },
    orbit: 'One last world, circling the edge. It will not be here forever.',
    surface: 'Rings, bubbles, a horizon that curves the wrong way. Keep her steady.',
    late: 'The pull is rising. Give the engines everything.',
    line: 'That is a black hole. It will drag you off course, so burn hard and hold your line.',
  },
};
export const KINDS = Object.keys(BIOMES);

Object.entries(BIOMES).forEach(([key, b]) => { b.key = key; });

// Where each stage of a sector begins, as a share of the way through it.
export const STAGES = { orbit: .24, surface: .38, deep: .72, portal: .87 };
