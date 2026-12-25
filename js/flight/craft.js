// The player's spacecraft: lofted hull, wings, engines and exhaust, plus the cockpit seen from the seat.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { NOISE, clamp } from './gfx.js';

// Alpha 0 marks a pixel as "ours": the camera's motion blur leaves it sharp.
const sharp = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a *= 0.;'); }; m.customProgramCacheKey = () => 'sharp'; return m; };

// A smooth body through cross-sections [z, half width, top, bottom, squareness]
function loft(sections, around = 36) {
  const pos = [], uv = [], index = [];
  sections.forEach(([z, w, top, bottom, sq = 2.4]) => {
    for (let i = 0; i <= around; i++) {
      const a = i / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / sq);
      pos.push(f(c) * w, f(s) * (s > 0 ? top : bottom), z); uv.push(i / around * 1.6, z * .16);
    }
  });
  for (let j = 0; j < sections.length - 1; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i, b = a + around + 1;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}
// A flat part cut from an outline [[x, z], ...], with bevelled edges
function plate(points, thick, bevel = .04) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .22, uv.getY(i) * .22);
  return g;
}

export function createCraft(tex, screens) {
  const root = new THREE.Group(), outside = new THREE.Group(), cockpit = new THREE.Group();
  root.add(outside, cockpit);
  const skin = (hex, metalness, roughness, extra) => sharp(new THREE.MeshStandardMaterial({ color: hex, metalness, roughness, map: tex.map, bumpMap: tex.bump, bumpScale: 1.4, roughnessMap: tex.rough, envMapIntensity: 1.25, ...extra }));
  const hull = skin(0xc9ced8, .72, .72), dark = skin(0x3b4049, .85, .75), raw = skin(0x8d8478, .95, .6);
  const glow = sharp(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  // the glowing throat of an engine: white-hot in the middle, the engine's colour at the rim
  const fire = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uColor: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; uniform float uTime, uPower; uniform vec3 uColor; ${NOISE}
      void main(){ float r = length(p), n = noise(vec3(p * 5., uTime * 9.)); vec3 k = mix(vec3(1.), uColor, smoothstep(.15, .85, r + n * .25)) * mix(3.4, .5, smoothstep(.1, 1., r)) * (.55 + uPower * .8); gl_FragColor = vec4(k, 0.); }`,
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0a1420, metalness: .2, roughness: .04, clearcoat: 1, envMapIntensity: 2.4, transparent: true, opacity: .84 });
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = outside) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

  add(loft([[-6.4, .02, .02, .02], [-6, .2, .13, .12], [-5, .44, .26, .24], [-3.6, .72, .44, .38], [-2, .95, .62, .52, 2.8], [0, 1.2, .72, .62, 3.2], [2, 1.35, .74, .66, 3.6], [3.4, 1.22, .66, .6, 3.6], [4, .9, .5, .46, 3.2], [4.05, .02, .02, .02]]), hull);
  add(loft([[-3.2, .1, .02, .1], [-2, .42, .3, .2], [-.6, .5, .5, .2], [.8, .46, .42, .2], [2.4, .24, .2, .1], [2.6, .02, .02, .02]], 28), glass, 0, .44, 0);
  add(loft([[-.1, .53, .1, .2, 3], [2.8, .42, .34, .2, 3], [4.1, .2, .16, .1, 3], [4.12, .01, .01, .01]], 24), dark, 0, .55, 0); // spine
  add(loft([[-3.4, .1, .06, .1], [-2, .5, .1, .26, 4], [2.6, .62, .1, .3, 4], [3.6, .3, .1, .1, 4]], 24), dark, 0, -.5, 0); // belly
  const small = new THREE.BoxGeometry(1, 1, 1);
  const bits = new THREE.InstancedMesh(small, dark, 90), o = new THREE.Object3D(); // pipes, hatches and vents
  for (let i = 0; i < 90; i++) {
    const s = i % 2 ? 1 : -1, top = i % 3;
    const x = top ? .55 + Math.random() * .5 : 1.24;
    o.position.set(s * x, top ? .7 * Math.pow(1 - Math.pow(x / 1.3, 3.4), 1 / 3.4) : -.1 + Math.random() * .3, .2 + Math.random() * 2.8);
    o.scale.set(.05 + Math.random() * .14, .04 + Math.random() * .06, .1 + Math.random() * .5); o.rotation.set(0, 0, top ? -s * .18 : 0); o.updateMatrix(); bits.setMatrixAt(i, o.matrix);
  }
  bits.castShadow = true; outside.add(bits);

  const nozzles = [];
  [-1, 1].forEach((s) => {
    const side = new THREE.Group(); side.scale.x = s; outside.add(side);
    const wing = add(plate([[.9, -1.6], [2.4, -.4], [5.4, 1.9], [5.7, 3.1], [4.6, 3], [2.5, 2.9], [.9, 3.1]], .09), hull, 0, -.12, 0, side);
    wing.rotation.z = -.09;
    add(plate([[2.6, .35], [4.9, 2.05], [5.1, 2.5], [2.7, 1.1]], .03, .01), dark, 0, 0, 0, side).rotation.z = -.09;
    add(plate([[1.1, 2.5], [5.1, 2.62], [5.1, 2.7], [1.1, 2.6]], .03, .005), glow, 0, .02, 0, side).rotation.z = -.09; // running light
    const tip = add(plate([[0, 0], [1.1, .5], [1.5, 1.6], [.1, 1.5]], .06), hull, 5.45, -.62, 1.6, side); tip.rotation.z = 1.15;
    const fin = add(plate([[0, 0], [1.5, 1.35], [1.62, 2.1], [0, 1.9]], .07), hull, .95, .42, 1.9, side); fin.rotation.z = 1.05;
    // canards and guns
    add(plate([[.5, -3.9], [1.7, -3], [1.75, -2.65], [.6, -2.9]], .04, .02), dark, 0, -.02, 0, side);
    add(new THREE.CylinderGeometry(.06, .08, 2.6, 10).rotateX(Math.PI / 2), raw, 3.05, -.44, -.5, side);
    add(new THREE.CylinderGeometry(.13, .13, 1, 12).rotateX(Math.PI / 2), dark, 3.05, -.44, .7, side);
    // engine
    const nacelle = [[-.5, .5], [-.35, .62], [.4, .7], [2.2, .68], [2.9, .56], [3.4, .5], [3.45, .42]].map(([z, r]) => new THREE.Vector2(r, z));
    add(new THREE.LatheGeometry(nacelle, 32).rotateX(Math.PI / 2), hull, 1.75, .02, 1, side);
    add(new THREE.TorusGeometry(.58, .07, 10, 32), dark, 1.75, .02, .6, side);
    add(new THREE.CircleGeometry(.5, 24).rotateY(Math.PI), dark, 1.75, .02, .8, side);
    for (let k = 0; k < 7; k++) { const blade = add(new THREE.BoxGeometry(.05, .92, .1), raw, 1.75, .02, .72, side); blade.rotation.z = k / 7 * Math.PI; }
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, petal = add(new THREE.BoxGeometry(.22, .05, .62), dark, 1.75 + Math.cos(a) * .5, .02 + Math.sin(a) * .5, 4.55, side); petal.rotation.z = a + Math.PI / 2; }
    add(new THREE.CircleGeometry(.44, 28), fire, 1.75, .02, 4.4, side);
    nozzles.push([s * 1.75, .02, 4.6]);
  });
  add(new THREE.CircleGeometry(.3, 24), fire, 0, 0, 4.07); nozzles.push([0, 0, 4.1]);

  /* exhaust: a cone of glowing gas with shock diamonds */
  const plumeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPower: { value: 0 }, uColor: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vN, vV; varying float l; void main(){ l = uv.y; vN = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec3 vN, vV; varying float l; uniform float uTime, uPower; uniform vec3 uColor; ${NOISE}
      void main(){ float d = 1. - l, core = pow(abs(dot(vN, vV)), 1.6); float n = noise(vec3(vN.xy * 3., d * 9. - uTime * 26.));
        float dia = .55 + .6 * pow(.5 + .5 * cos(d * 44.), 3.) * (1. - d);
        vec3 k = mix(vec3(1.), uColor, smoothstep(0., .35, d)) * core * pow(max(1. - d, 0.), 1.8) * (.6 + n * .7) * dia * (1.2 + uPower * 2.2);
        gl_FragColor = vec4(k, 1.); }`,
  });
  const plumes = nozzles.map(([x, y, z], i) => {
    const r = i < 2 ? .42 : .26, m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * .25, 1, 24, 12, true).translate(0, -.5, 0).rotateX(-Math.PI / 2), plumeMat);
    m.position.set(x, y, z); outside.add(m); return m;
  });
  const lamp = new THREE.PointLight(0xffffff, 0, 30, 1.6); lamp.position.set(0, .8, 6); root.add(lamp);

  /* cockpit, built around the pilot's eye */
  const EYE = new THREE.Vector3(0, 1.08, -1.4);
  cockpit.position.copy(EYE);
  const panel = sharp(new THREE.MeshStandardMaterial({ color: 0x23272e, metalness: .55, roughness: .8, map: tex.map, bumpMap: tex.bump, bumpScale: .6, envMapIntensity: .7 }));
  const soft = sharp(new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: .1, roughness: .95 }));
  const strut = (a, b, w, mat = panel) => { // a beam between two points
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = add(new THREE.BoxGeometry(w, w * 1.7, A.distanceTo(B)), mat, 0, 0, 0, cockpit);
    m.position.copy(A).add(B).multiplyScalar(.5); m.lookAt(B.applyMatrix4(cockpit.matrixWorld)); return m;
  };
  cockpit.updateMatrixWorld();
  // the frame is wide and thin, as if the canopy wraps round the pilot
  [-1, 1].forEach((s) => {
    strut([s * .62, -.36, -1.15], [s * .5, .52, -.5], .035); strut([s * .5, .52, -.5], [s * .42, .62, .5], .045);
    strut([s * .62, -.36, -1.15], [s * .95, -.4, .4], .07);
    add(new THREE.BoxGeometry(.5, .34, 1.7), panel, s * .92, -.62, -.4, cockpit).rotation.z = s * .25;
    const lever = add(new THREE.CylinderGeometry(.018, .022, .24, 10), soft, s * .56, -.42, -.62, cockpit); lever.rotation.x = -.35;
    add(new THREE.SphereGeometry(.035, 14, 10), soft, s * .56, -.3, -.66, cockpit);
    for (let i = 0; i < 7; i++) add(new THREE.BoxGeometry(.016, .008, .016), glow, s * (.74 + (i % 2) * .05), -.425 - (i % 2) * .012, -.95 + i * .075, cockpit);
  });
  strut([-.5, .52, -.5], [.5, .52, -.5], .035);
  const dash = add(loft([[-1.5, .7, .02, .1, 5], [-1.25, .78, .1, .3, 5], [-.86, .84, .06, .4, 5], [-.84, .1, .01, .01, 5]], 40), panel, 0, -.42, 0, cockpit); dash.scale.set(1, 1, 1);
  const lit = (t) => sharp(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5) }));
  const display = (t, x, w, h, turn) => { add(new THREE.BoxGeometry(w + .03, h + .03, .02), soft, x, -.345, -.838, cockpit).rotation.set(-.4, turn, 0); const m = add(new THREE.PlaneGeometry(w, h), lit(t), x, -.34, -.824, cockpit); m.rotation.set(-.4, turn, 0); };
  display(screens.gauge, 0, .4, .2, 0); display(screens.radar, -.36, .2, .2, .22); display(screens.status, .36, .2, .2, -.22);
  const cabin = new THREE.PointLight(0xffffff, .35, 2.4, 1.5); cabin.position.set(0, -.1, -.5);
  // Lights stay on the ship itself and are dimmed, never hidden: a change in the number of lights makes
  // three.js rebuild every shader, which stops the picture for a moment.
  cockpit.updateMatrix(); cabin.position.applyMatrix4(cockpit.matrix); root.add(cabin); let gone = false;
  cockpit.visible = false;
  cockpit.traverse((m) => { m.castShadow = false; });

  return {
    root, eye: EYE, nozzles, guns: [[-3.05, -.44, -2], [3.05, -.44, -2]], glow, hull,
    show(on) { gone = !on; },
    tint(c) { plumeMat.uniforms.uColor.value.copy(c); fire.uniforms.uColor.value.copy(c); lamp.color.copy(c); cabin.color.copy(c); this.color = c; },
    // seat: 0 outside, 1 in the pilot's seat. power: engine output, 0 to 1.
    update(t, dt, power, seat, calm) {
      plumeMat.uniforms.uTime.value = t; plumeMat.uniforms.uPower.value = power; fire.uniforms.uTime.value = t; fire.uniforms.uPower.value = power;
      const flick = calm ? 1 : .94 + Math.random() * .12;
      plumes.forEach((m, i) => m.scale.set(1, 1, (i < 2 ? 1.6 + power * 6.5 : 1 + power * 3.6) * flick));
      glow.color.copy(this.color).lerp(new THREE.Color(1, 1, 1), .35).multiplyScalar(.9 + power * .7);
      lamp.intensity = gone ? 0 : 8 + power * 40;
      outside.visible = !gone && seat < .82; cockpit.visible = !gone && seat > .82; cabin.intensity = cockpit.visible ? .35 : 0;
      glass.opacity = .84 * (1 - clamp(seat * 1.6, 0, 1));
    },
  };
}
