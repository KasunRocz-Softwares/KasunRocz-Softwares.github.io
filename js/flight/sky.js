// Everything too far away to reach: nebulae, galaxies, stars, the sun, planets with air, clouds and
// rings, and the black hole. Surfaces are generated on the GPU once per sector, then reused.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
import { NOISE, rand } from './gfx.js';

const DIR = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FLAT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const color = (v) => ({ value: new THREE.Color(v) });

export function createSky(renderer, tier) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, .5, 2000);
  const sun = new THREE.Vector3(0, 0, -1), uSun = { value: sun }, uTime = { value: 0 }, sunColor = color('#fff');

  /* nebula, baked into a cube */
  const size = { high: 1024, medium: 640, low: 384 }[tier];
  const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  const eye = new THREE.CubeCamera(.1, 10, cube), dim = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); // dim: a small copy, for reflections
  eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); eye.updateMatrixWorld(true);
  const paint = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: DIR,
    uniforms: { a: color(0), b: color(0), c: color(0), e: color(0), seed: { value: 0 }, uSun },
    fragmentShader: `varying vec3 vDir; uniform vec3 a, b, c, e, uSun; uniform float seed; ${NOISE}
      vec3 galaxy(vec3 d, vec3 at, vec3 tilt, float size, vec3 tint){
        vec3 u = normalize(cross(at, tilt)), v = cross(u, at); vec2 p = vec2(dot(d, u), dot(d, v) * 2.4) / size; float r = length(p);
        if (r > 1.6 || dot(d, at) < 0.) return vec3(0.);
        float arm = .5 + .5 * cos(atan(p.y, p.x) * 2. - log(r + .02) * 5.);
        return (tint * pow(arm, 2.) * exp(-r * 3.4) * (.5 + noise(vec3(p * 14., 1.))) + vec3(1., .85, .65) * exp(-r * 13.) * 2.) * smoothstep(1.6, .8, r);
      }
      void main(){
        vec3 d = normalize(vDir), q = d * 1.7 + seed;
        vec3 w = vec3(fbm(q), fbm(q + 5.2), fbm(q + 9.1));
        float n = fbm(q + w * 2.1), fine = fbm(q * 3.1 + w * 3.4);
        float gas = smoothstep(.47, .82, n), other = smoothstep(.5, .8, fbm(q * .8 + w * 1.3 + 31.)) , thread = pow(1. - abs(fine * 2. - 1.), 5.);
        float band = exp(-pow(dot(d, normalize(vec3(.35, .86, .28))) * 2.6, 2.));
        vec3 k = a * .3 + e * other * (.25 + fine * .9) * .6 + b * gas * (.3 + fine * .7) * (.35 + band) + c * pow(gas, 2.4) * thread * .8 + c * band * band * .05 * fine;
        k *= 1. - smoothstep(.5, .72, fbm(q * 2.3 + 20.)) * .8 * band;       // dust lanes
        k += c * pow(max(dot(d, uSun), 0.), 7.) * .12 * (.4 + n);            // gas lit by the sun
        k += galaxy(d, normalize(vec3(-.62, .5, -.6)), vec3(.4, 1., .1), .13, vec3(.6, .75, 1.)) + galaxy(d, normalize(vec3(.75, .42, -.3)), vec3(1., .2, .5), .07, vec3(1., .8, .7));
        gl_FragColor = vec4(k, 1.);
      }` });
  const bakeScene = new THREE.Scene();
  bakeScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), paint));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: DIR, uniforms: { t: { value: cube.texture } },
    fragmentShader: 'varying vec3 vDir; uniform samplerCube t; void main(){ gl_FragColor = vec4(textureCube(t, vDir).rgb, 1.); }',
  }));
  dome.renderOrder = -5;
  scene.add(dome);

  /* stars */
  const N = { high: 7000, medium: 3500, low: 1800 }[tier];
  const at = new Float32Array(N * 3), tint = new Float32Array(N * 3), big = new Float32Array(N), v = new THREE.Vector3(), k = new THREE.Color();
  for (let i = 0; i < N; i++) {
    v.randomDirection().multiplyScalar(1200).toArray(at, i * 3);
    const m = Math.pow(Math.random(), 9);
    k.setHSL(Math.random() < .5 ? .6 : .08, .55, .75).multiplyScalar(.35 + m * 7).toArray(tint, i * 3);
    big[i] = 1.3 + m * 3;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(at, 3)); starGeo.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); starGeo.setAttribute('big', new THREE.BufferAttribute(big, 1));
  const uPx = { value: 1 };
  const stars = new THREE.Points(starGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx },
    vertexShader: 'attribute vec3 tint; attribute float big; uniform float uPx; varying vec3 c; void main(){ c = tint; gl_PointSize = big * uPx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec3 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * exp(-r * r * 3.5), 1.); }',
  }));
  stars.frustumCulled = false; stars.renderOrder = -4;
  scene.add(stars);

  /* the sun */
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sunColor, uTime },
    vertexShader: FLAT.replace('vec4(position.xy, 0., 1.)', 'projectionMatrix * modelViewMatrix * vec4(position, 1.)'),
    fragmentShader: `varying vec2 vUv; uniform vec3 sunColor; uniform float uTime; ${NOISE}
      void main(){ vec2 p = vUv - .5; float r = length(p) * 2., a = atan(p.y, p.x);
        float flare = .7 + .6 * noise(vec3(cos(a) * 3., sin(a) * 3., uTime * .15));
        vec3 k = sunColor * (smoothstep(.075, .06, r) * 26. + exp(-r * 13.) * 3.6 * flare + exp(-r * 4.) * .3);
        gl_FragColor = vec4(k * smoothstep(1., .6, r), 1.); }`,
  }));
  disc.renderOrder = -3;
  scene.add(disc);

  /* planet surfaces, baked flat then wrapped round a sphere */
  const wide = { high: 2048, medium: 1024, low: 512 }[tier];
  const map = () => { const t = new THREE.WebGLRenderTarget(wide, wide / 2, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.anisotropy = 8; return t; };
  const land = map(), clouds = map();
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sheetScene = new THREE.Scene();
  sheet.frustumCulled = false; sheetScene.add(sheet);
  const BALL = 'float th = vUv.x * 6.2831853, ph = (1. - vUv.y) * 3.14159265; vec3 d = vec3(-cos(th) * sin(ph), cos(ph), sin(th) * sin(ph));';
  const terrain = new THREE.ShaderMaterial({
    vertexShader: FLAT, depthTest: false,
    uniforms: { p0: color(0), p1: color(0), p2: color(0), p3: color(0), seed: { value: 0 }, bands: { value: 0 }, ridge: { value: 0 }, crater: { value: 0 }, sea: { value: 0 } },
    fragmentShader: `varying vec2 vUv; uniform vec3 p0, p1, p2, p3; uniform float seed, bands, ridge, crater, sea; ${NOISE}
      float pits(vec3 p){ vec3 i = floor(p), f = fract(p); float m = 9.; for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 g = vec3(x, y, z); vec3 o = vec3(hash(i + g), hash(i + g + 31.), hash(i + g + 57.)); m = min(m, length(g + o - f) / (.35 + .65 * hash(i + g + 91.))); } return smoothstep(0., .34, m) - smoothstep(.34, .5, m) * .35; }
      void main(){ ${BALL}
        vec3 q = d * 2.2 + seed; vec3 w = vec3(fbm(q), fbm(q + 4.), fbm(q + 8.));
        float h = fbm(q + w * 1.2), r = 1. - abs(fbm(q * 2. + w) * 2. - 1.);
        h = mix(h, h * .45 + pow(r, 3.) * .55, ridge);
        if (crater > .5) h = h * .45 + .3 * pits(d * 5. + seed) + .18 * pits(d * 13. + seed);
        float lat = d.y * 7. + (w.x - .5) * 1.7;
        float storm = fbm(vec3(d.x * 2., d.y * 16., d.z * 2.) + w * 2.4 + seed);
        h = mix(h, .5 + .28 * sin(lat * 3.1 + storm * 2.) * (.6 + storm) + (storm - .5) * .5, bands);
        float s = clamp(h * 1.25 - .1, 0., 1.);
        vec3 k = mix(mix(p0, p1, smoothstep(.2, .45, s)), mix(p2, p3, smoothstep(.68, .95, s)), smoothstep(.42, .7, s));
        k *= .75 + .5 * fbm(q * 9.);
        if (sea > 0.) { k = h < sea ? p0 * (.5 + h) : mix(p1 * 1.3 + vec3(.1, .08, .02), k, smoothstep(sea, sea + .05, h)); }
        k = mix(k, vec3(.9, .95, 1.), smoothstep(.84, .93, abs(d.y) + (h - .5) * .3) * (1. - bands) * .85);
        gl_FragColor = vec4(k, h); }` });
  const weather = new THREE.ShaderMaterial({
    vertexShader: FLAT, depthTest: false, uniforms: { seed: { value: 0 } },
    fragmentShader: `varying vec2 vUv; uniform float seed; ${NOISE} void main(){ ${BALL} vec3 q = d * vec3(2.4, 4., 2.4) + seed; vec3 w = vec3(fbm(q), fbm(q + 7.), fbm(q + 3.)); gl_FragColor = vec4(vec3(smoothstep(.47, .78, fbm(q * 1.4 + w * 2.2))), 1.); }`,
  });

  const planet = new THREE.Group();
  const air = color('#fff'), ringTint = color('#fff');
  const surface = {
    land: { value: land.texture }, clouds: { value: clouds.texture }, uSun, sunColor, air, uTime,
    sea: { value: 0 }, glow: { value: 0 }, cloudy: { value: 0 }, relief: { value: 1 }, texel: { value: 1 / wide }, uClose: { value: 0 },
  };
  const WORLD = 'varying vec2 vUv; varying vec3 vN, vW, vE, vO; void main(){ vUv = uv; vO = normal; vE = mat3(modelMatrix) * cross(vec3(0., 1., .001), normal); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 72), new THREE.ShaderMaterial({
    uniforms: surface, vertexShader: WORLD,
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vW, vE, vO; uniform sampler2D land, clouds; uniform vec3 uSun, sunColor, air; uniform float uClose, uTime, sea, glow, cloudy, relief, texel; ${NOISE}
      void main(){
        vec4 g = texture2D(land, vUv); vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
        vec3 e = normalize(vE), u = cross(n, e); float fine = .5; if (uClose > .01) { fine = mix(.5, fbm(vO * 70.) * .65 + noise(vO * 420.) * .35, uClose); g.rgb *= .55 + fine * .9; }
        float hx = texture2D(land, vUv + vec2(texel * 1.5, 0.)).a - texture2D(land, vUv - vec2(texel * 1.5, 0.)).a, hy = texture2D(land, vUv + vec2(0., texel * 3.)).a - texture2D(land, vUv - vec2(0., texel * 3.)).a;
        bool wet = sea > 0. && g.a < sea;
        vec3 b = normalize(n - (e * hx + u * hy) * (wet ? 0. : 5. * relief));
        float day = dot(n, uSun), lit = max(dot(b, uSun), 0.) * smoothstep(-.08, .15, day);
        vec3 k = g.rgb * (lit * sunColor * 2.1 + .012);
        if (wet) k += sunColor * pow(max(dot(reflect(-uSun, n), v), 0.), 60.) * 1.6 + air * .03 * lit;
        vec2 drift = vec2(uTime * .0006, 0.);
        float c = clamp(texture2D(clouds, vUv + drift + (fine - .5) * .004).r * (.4 + fine * 1.2), 0., 1.) * cloudy;
        k *= 1. - texture2D(clouds, vUv + drift + vec2(.003, .002)).r * cloudy * .55;
        k = mix(k, sunColor * mix(1.7, 1.05, uClose) * max(day * .92 + .06, 0.), c * .92);
        float night = smoothstep(.08, -.16, day);
        if (glow > 0.) k += vec3(5., 1.1, .16) * smoothstep(.36, .2, g.a) * glow * (.7 + .5 * noise(vec3(vUv * 60., uTime * .3)));
        else if (sea > 0. && !wet) k += vec3(.5, .32, .15) * night * (1. - c) * smoothstep(.6, .85, noise(vec3(vUv * vec2(1050., 525.), 1.))) * smoothstep(.4, .62, noise(vec3(vUv * vec2(90., 45.), 4.)));
        float rim = pow(1. - max(dot(n, v), 0.), 3.2);
        vec3 dusk = mix(vec3(1., .38, .12), vec3(1.), smoothstep(-.05, .35, day));
        k += air * dusk * rim * smoothstep(-.22, .4, day) * mix(1.5, .5, uClose);
        gl_FragColor = vec4(k, 1.);
      }` }));
  // air: how much atmosphere the line of sight passes through, brighter towards the sun
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.13, 96, 48), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uSun, air, uAt: { value: new THREE.Vector3() }, uR: { value: 1 }, uClose: surface.uClose }, vertexShader: WORLD,
    fragmentShader: `varying vec3 vW; uniform vec3 uSun, air, uAt; uniform float uR, uClose;
      void main(){ vec3 r = normalize(vW - cameraPosition), o = uAt - cameraPosition; vec3 near = cameraPosition + r * max(dot(o, r), 0.) - uAt;
        float alt = (length(near) / uR - 1.) / .13, day = dot(normalize(near), uSun);
        float thick = exp(-max(alt, 0.) * mix(5.5, 11., uClose)) * mix(1., .55, uClose) * smoothstep(1., .55, alt);
        vec3 dusk = mix(vec3(1., .36, .1), vec3(1.), smoothstep(-.15, .3, day));
        gl_FragColor = vec4(air * dusk * thick * smoothstep(-.38, .35, day) * (1.1 + 2.6 * pow(max(dot(r, uSun), 0.), 8.)), 1.); }`,
  }));
  const rings = new THREE.Mesh(new THREE.RingGeometry(1.35, 2.5, 160, 1), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { uSun, sunColor, ringTint, uAt: halo.material.uniforms.uAt, uR: halo.material.uniforms.uR, seed: { value: 3 } },
    vertexShader: 'varying vec3 vW; varying float r; void main(){ r = length(position.xy); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; varying float r; uniform vec3 uSun, sunColor, ringTint, uAt; uniform float uR, seed; ${NOISE}
      void main(){ float x = (r - 1.35) / 1.15; float d = fbm(vec3(x * 16., seed, 0.)) * .8 + noise(vec3(x * 150., seed, 2.)) * .45;
        d *= smoothstep(0., .06, x) * smoothstep(1., .85, x) * (1. - .92 * smoothstep(.025, .01, abs(x - .56)));
        vec3 p = vW - uAt; float along = dot(p, uSun); float shade = along < 0. ? smoothstep(uR * .97, uR * 1.03, length(p - uSun * along)) : 1.;
        float back = pow(max(dot(normalize(vW - cameraPosition), uSun), 0.), 6.);
        gl_FragColor = vec4(ringTint * sunColor * (.55 + noise(vec3(x * 40., 1., seed)) * .7 + back * 2.) * (shade * .96 + .04), clamp(d, 0., .95)); }`,
  }));
  rings.rotation.x = Math.PI / 2;
  planet.add(body, halo, rings);
  scene.add(planet);

  const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    uniforms: { uSun, sunColor }, vertexShader: WORLD,
    fragmentShader: `varying vec3 vN, vW; varying vec2 vUv; uniform vec3 uSun, sunColor; ${NOISE} void main(){ vec3 n = normalize(vN); float h = fbm(n * 5.), e = fbm(n * 5. + uSun * .06); float l = max(dot(n, uSun) + (h - e) * 2.6, 0.) * smoothstep(-.05, .1, dot(n, uSun)); gl_FragColor = vec4(vec3(.32, .3, .29) * (.5 + h) * l * sunColor * 1.8, 1.); }`,
  }));
  scene.add(moon);

  /* black hole: light is bent step by step past it, so the disc and the sky behind both distort */
  const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { sky: { value: cube.texture }, uTime, uAt: { value: new THREE.Vector3() }, uScale: { value: 1 } }, vertexShader: WORLD,
    fragmentShader: `varying vec3 vW; uniform samplerCube sky; uniform vec3 uAt; uniform float uTime, uScale; ${NOISE}
      const vec3 UP = vec3(.17, .96, .22);
      void main(){
        vec3 v = normalize(vW - cameraPosition), p = (cameraPosition - uAt) / uScale; vec3 first = v;
        float b = dot(p, v), q = b * b - dot(p, p) + 196.; if (q < 0.) discard;
        float edge = smoothstep(0., 60., q); p += v * max(-b - sqrt(q), 0.);
        vec3 h3 = cross(p, v); float h2 = dot(h3, h3); vec3 glow = vec3(0.); float open = 1., side = dot(p, UP); bool gone = false;
        vec3 ex = normalize(cross(UP, vec3(0., 0., 1.))), ey = cross(UP, ex);
        for (int i = 0; i < ${tier === 'high' ? 80 : 54}; i++) {
          float r = length(p); if (r < 1.) { gone = true; break; } if (r > 15.) break;
          float dt = ${tier === 'high' ? '.17' : '.24'} * clamp(r * .5, .35, 3.);
          v += -1.5 * h2 * p / pow(r, 5.) * dt; vec3 was = p; p += v * dt; float s = dot(p, UP);
          if (s * side < 0.) { // crossed the disc
            vec3 c = mix(was, p, abs(side) / (abs(side) + abs(s))); float cr = length(c);
            if (cr > 2.4 && cr < 9.) {
              float a = atan(dot(c, ey), dot(c, ex)) + uTime * 1.6 / pow(cr * .5, 1.5); vec2 sp = vec2(cos(a), sin(a));
              float den = fbm(vec3(sp * 2.4, cr * 2.6)) * 1.5 * smoothstep(2.4, 3., cr) * smoothstep(9., 4.5, cr);
              float dop = 1. + .75 * dot(normalize(cross(UP, c)), -first);
              vec3 heat = mix(vec3(1., .32, .08), vec3(1., .86, .66), smoothstep(7., 2.6, cr));
              glow += open * heat * den * pow(dop, 3.) * 7. / pow(cr * .42, 1.8); open *= 1. - clamp(den, 0., .85);
            }
          }
          side = s;
        }
        vec3 k = glow + (gone ? vec3(0.) : textureCube(sky, v).rgb * open);
        gl_FragColor = vec4(k, edge);
      }` }));
  hole.renderOrder = -2;
  scene.add(hole);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let reflection = null, spot = null, holeAt = null;
  const place = new THREE.Vector3(), low = new THREE.Vector3(); let spin = 0, was = 0;

  return {
    scene, camera, sun, sunColor: sunColor.value, uPx, planet, hole,
    // The jobs of moving to another sector, to be run one per frame while hyperspace hides them.
    jobs(b) {
      const seed = rand(0, 40);
      // a flat map is painted in strips and the nebula a face at a time, so no single frame has much to do
      const strips = (n, material, target, first) => Array.from({ length: n }, (_, i) => () => {
        if (!i) first?.();
        target.scissorTest = true; target.scissor.set(0, target.height / n * i, target.width, target.height / n);
        sheet.material = material; renderer.setRenderTarget(target); renderer.render(sheetScene, flat); renderer.setRenderTarget(null);
      });
      const face = (target, i) => { renderer.setRenderTarget(target, i); renderer.render(bakeScene, eye.children[i]); renderer.setRenderTarget(null); };
      const faces = Array.from({ length: 6 }, (_, i) => () => {
        if (!i) {
          sun.set(...b.sun.dir).normalize(); sunColor.value.set(b.sun.color);
          paint.uniforms.a.value.set(b.sky[0]); paint.uniforms.b.value.set(b.sky[1]); paint.uniforms.c.value.set(b.sky[2]); paint.uniforms.e.value.set(b.sky[3]); paint.uniforms.seed.value = seed;
          disc.position.copy(sun).multiplyScalar(1000); disc.lookAt(0, 0, 0);
        }
        face(cube, i); face(dim, i);
      });
      return [
        ...faces,
        ...strips(6, terrain, land, () => {
          const p = b.planet, u = terrain.uniforms;
          p.palette.forEach((c, i) => u[`p${i}`].value.set(c));
          u.seed.value = seed; u.bands.value = p.bands || 0; u.ridge.value = p.ridge || 0; u.crater.value = p.crater || 0; u.sea.value = p.sea || 0;
          surface.sea.value = p.sea || 0; surface.glow.value = p.glow || 0; surface.cloudy.value = p.clouds || 0; surface.relief.value = p.bands ? .15 : 1;
          air.value.set(p.air);
          rings.visible = !!p.rings; if (p.rings) ringTint.value.set(p.rings);
          planet.scale.setScalar(p.size); planet.rotation.set(p.tilt * .6, 0, p.tilt);
          halo.material.uniforms.uR.value = p.size;
          spot = p; holeAt = b.hole || null; hole.visible = !!b.hole;
          if (b.hole) { hole.scale.setScalar(b.hole.size * 14); hole.material.uniforms.uScale.value = b.hole.size; }
        }),
        ...strips(4, weather, clouds, () => { weather.uniforms.seed.value = seed; }),
        () => { reflection = pmrem.fromCubemap(dim.texture, reflection); },
      ];
    },
    get reflection() { return reflection?.texture; },
    // p: progress through the sector. The planet swells and slides past as you fly.
    // orbit: 0 far away, 1 skimming low around it, with the ground streaming underneath.
    update(t, view, p, x, y, orbit = 0) {
      uTime.value = t;
      camera.quaternion.copy(view.quaternion); camera.fov = view.fov; camera.aspect = view.aspect; camera.updateProjectionMatrix();
      if (!spot) return;
      place.set(spot.at[0] - x * .05, spot.at[1] - y * .05, spot.at[2] + p * 88);
      if (orbit > 0) {
        if (p > .55 && !holeAt) place.x *= -1; // comes out on the other side
        const R = spot.size; low.set(-x * .03, -R * 1.055 - Math.max(-4, y * .04), -R * .3); place.lerp(low, orbit);
      } else if (p > .55 && !holeAt) place.x *= -1;
      spin += Math.min(.1, Math.max(0, t - was)) * orbit * .085; was = t; surface.uClose.value = orbit;
      planet.position.copy(place); halo.material.uniforms.uAt.value.copy(place);
      body.rotation.set(spin, t * .006, 0);
      moon.position.set(spot.at[0] * -.62, spot.at[1] + spot.size * .75, spot.at[2] - 60 + p * 60); moon.scale.setScalar(spot.size * .13); moon.rotation.y = t * .01;
      if (holeAt) { hole.position.set(holeAt.at[0] - x * .05, holeAt.at[1] - y * .05, holeAt.at[2] + p * 62); hole.material.uniforms.uAt.value.copy(hole.position); }
    },
  };
}
