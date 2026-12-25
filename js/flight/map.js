// The star map: every sector as a small world on a spiral arm, joined by the courier's route.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { NOISE, rand } from './gfx.js';

const V = 'varying vec3 vN, vO, vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vO = position; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

export function createMap(sectors, tier) { // sectors: [{ biome, accent }]
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(46, 1, .5, 900);
  const uTime = { value: 0 }, n = sectors.length;
  const at = (i) => { const a = -.5 + i * .92, r = 13 + i * 6.4; return new THREE.Vector3(Math.cos(a) * r, Math.sin(i * 1.9) * 3, Math.sin(a) * r); };
  const spots = sectors.map((_, i) => at(i));

  /* the galaxy: two dusty arms around a bright core */
  const N = { high: 16000, medium: 8000, low: 4000 }[tier], pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color(), core = new THREE.Color(1, .74, .46), rim = new THREE.Color(.34, .5, 1);
  for (let i = 0; i < N; i++) {
    const r = Math.pow(Math.random(), .62) * 78, a = (r - 13) / 6.4 * .92 - .5 + (i % 2) * Math.PI + (rand(-1, 1) ** 3) * (1.1 + 5 / (r + 3)), s = 1.4 + r * .035;
    pos.set([Math.cos(a) * r + rand(-s, s), rand(-1, 1) ** 3 * (6 - r * .045), Math.sin(a) * r + rand(-s, s)], i * 3);
    c.copy(core).lerp(rim, Math.min(1, r / 42)).multiplyScalar((.12 + Math.random() ** 6 * 2) * (r < 9 ? 1.6 : 1)).toArray(col, i * 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('tint', new THREE.BufferAttribute(col, 3));
  const uPx = { value: 1 };
  const stars = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx },
    vertexShader: 'attribute vec3 tint; uniform float uPx; varying vec3 c; void main(){ c = tint; vec4 m = modelViewMatrix * vec4(position, 1.); gl_PointSize = clamp(uPx * 170. / -m.z, 1., 9. * uPx); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * exp(-r * r * 3.), 1.); }',
  }));
  scene.add(stars);
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(190, 190).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 p; ${NOISE} void main(){ float r = length(p), a = atan(p.y, p.x); float arm = pow(.5 + .5 * cos((a - (r - 13.) / 6.4 * .92 + .5) * 2.), 3.); float n = fbm(vec3(p * .07, 2.));
      vec3 k = mix(vec3(1., .62, .3), vec3(.12, .2, .62), smoothstep(4., 34., r)) * (arm * n * n * .55 * smoothstep(84., 30., r) + exp(-r * .2) * .9); gl_FragColor = vec4(k, 1.); }`,
  }));
  scene.add(mist);

  /* the worlds */
  const nodes = sectors.map(({ biome: b, accent }, i) => {
    const g = new THREE.Group(), tint = new THREE.Color(accent), q = b.planet; g.position.copy(spots[i]); scene.add(g);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(b.hole ? 1.1 : 1.75, 48, 32), b.hole ? new THREE.MeshBasicMaterial({ color: 0x000000 }) : new THREE.ShaderMaterial({
      uniforms: { a: { value: new THREE.Color(q.palette[0]) }, b: { value: new THREE.Color(q.palette[1]) }, c: { value: new THREE.Color(q.palette[2]) }, air: { value: new THREE.Color(q.air) }, bands: { value: q.bands || 0 }, seed: { value: i * 9.1 } }, vertexShader: V,
      fragmentShader: `varying vec3 vN, vO, vP; uniform vec3 a, b, c, air; uniform float bands, seed; ${NOISE} void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vP), s = normalize(vec3(-.5, .55, .6)); vec3 q = vO * mix(vec3(1.3), vec3(.5, 4., .5), bands) + seed; float h = fbm(q + fbm(q) * 1.4);
        vec3 k = mix(mix(a, b, smoothstep(.3, .5, h)), c, smoothstep(.5, .72, h)) * (max(dot(n, s), 0.) * 2.3 + .05); k += air * pow(1. - max(dot(n, v), 0.), 3.) * (.35 + max(dot(n, s), 0.) * 1.6); gl_FragColor = vec4(k, 1.); }`,
    }));
    g.add(ball);
    if (q.rings || b.hole) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(b.hole ? 1.5 : 2.3, b.hole ? 3.4 : 3.7, 80), new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { k: { value: b.hole ? new THREE.Color(5, 2.4, .9) : new THREE.Color(q.rings) }, hot: { value: b.hole ? 1 : 0 }, uTime },
        vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 p; uniform vec3 k; uniform float hot, uTime; ${NOISE} void main(){ float r = length(p), a = atan(p.y, p.x) + uTime * hot * 1.4 / r; float n = fbm(vec3(r * 9., hot * cos(a) * 2., hot * sin(a) * 2.)); gl_FragColor = vec4(k * (.4 + n) * mix(1., smoothstep(3.4, 1.5, r) * 1.6, hot), smoothstep(.28, .6, n)); }` }));
      ring.rotation.set(-Math.PI / 2 + .35, .3, 0); g.add(ring);
    }
    const halo = new THREE.Mesh(new THREE.RingGeometry(4.3, 4.42, 72), new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide, transparent: true, depthWrite: false })); halo.rotation.x = -Math.PI / 2; g.add(halo);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1, 5), new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: .5 })); g.add(stem); stem.scale.y = Math.abs(spots[i].y) + .01; stem.position.y = -spots[i].y / 2;
    return { g, ball, halo, tint };
  });

  /* the route, with light running along it */
  if (n > 1) {
    const path = new THREE.CatmullRomCurve3(spots);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, n * 24, .1, 6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime },
      vertexShader: 'varying float l; void main(){ l = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying float l; uniform float uTime; void main(){ float dash = step(.4, fract(l * ${n * 9}.)); gl_FragColor = vec4(vec3(.55, .8, 1.) * (dash * .5 + 3. * pow(fract(uTime * .16 - l), 26.)), 1.); }` })));
  }
  const ship = new THREE.Mesh(new THREE.ConeGeometry(.5, 1.7, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3) })); scene.add(ship);

  const look = new THREE.Vector3(), eye = new THREE.Vector3(0, 60, 90), want = new THREE.Vector3(), tmp = new THREE.Vector3();
  let first = true;
  return {
    scene, camera, uPx, spots,
    reset() { first = true; eye.set(0, 130, 40); look.set(0, 0, 0); },
    // picked: the world in focus; here: where the ship is; done: which are complete
    update(t, dt, picked, here, done, tall, calm) {
      uTime.value = t;
      const spot = spots[picked], k = 1 - Math.exp(-dt * (first ? 1.5 : 2.6)), turn = calm ? 0 : Math.sin(t * .1) * .16; if (t > 1e9) first = false;
      const a = Math.atan2(spot.z, spot.x) + turn, far = tall ? 46 : 34;
      want.set(spot.x + Math.cos(a) * far, spot.y + (tall ? 30 : 21), spot.z + Math.sin(a) * far); eye.lerp(want, calm ? 1 : k);
      tmp.set(spot.x * .72, spot.y, spot.z * .72); look.lerp(tmp, calm ? 1 : k);
      camera.position.copy(eye); camera.lookAt(look);
      camera.setViewOffset(1000 * camera.aspect, 1000, tall ? 0 : -150, tall ? 215 : 0, 1000 * camera.aspect, 1000); // clear of the briefing
      nodes.forEach(({ g, ball, halo }, i) => { ball.rotation.y = t * .12; const s = i === picked ? 1.35 : 1; g.scale.lerp(tmp.set(s, s, s), k); halo.material.opacity = i === picked ? 1 : done[i] ? .6 : .2; halo.scale.setScalar(i === picked && !calm ? 1 + Math.sin(t * 3) * .05 : 1); });
      ship.position.copy(spots[here]); ship.position.y += 4.4 + (calm ? 0 : Math.sin(t * 2) * .25); ship.lookAt(tmp.copy(spots[Math.min(here + 1, n - 1)]).setY(ship.position.y).add(new THREE.Vector3(.001, 0, 0)));
      camera.updateMatrixWorld();
    },
  };
}
