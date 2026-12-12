// SURGE landing (task 50). The warehouse (assets/3d/warehouse.glb) seen through the head-tracked window
// (assets/window/window.js), plus a small post stack (bloom, haze, wet-floor reflection, filmic shoulder, grain),
// the LED boot, the beat-bus driven chase, the scroll walk-in and the local mock automations.
// Flash safety: boot has 3 slow dips in 2.6 s, nothing else flashes; the beat uses the shared bus (<= 3/s, small steps);
// calm / reduced motion = static lights, no flicker, no bob, no grain animation.
import * as THREE from '../3d/three.module.min.js';
import { GLTFLoader } from '../3d/GLTFLoader.js';
import { createWindow } from '../window/window.js';
import { buildStage } from './stage.js';
import { SAFE, windowGeometry } from './stage-core.js';
import { initExtras } from './extras.js';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const Q = new URLSearchParams(location.search);
const AUDIT = Q.has('audit');
const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
const isCalm = () => !!(window.SURGE_BEAT && SURGE_BEAT.calm);
const still = () => Q.has('still') || reducedMQ.matches || isCalm();

const HALL = { W: +(new URLSearchParams(location.search).get('hw') || 11.5), H: 7.2, z0: +1.2, yc: +parseFloat(Q.get('yc') || 3.7), travel: 14.5, zBack: -32 };
const LED = { logo: 3.4, tunnel: 0.95, tunnelBlue: 1.05, grid: 0.9, red: 2.0 };

// Task 56: the stage hero replaces the warehouse (the warehouse code below stays, unused unless ?hall=1).
const STAGE_MODE = !Q.has('hall');
const STAGE_GEO = windowGeometry(0.6);
const DOLLY_M = 3.9 * STAGE_GEO.s;          // window metres of walk-in (= ~3.9 photo metres: through the near audience, to the DJ rig)
let stage = null, photoMode = Q.has('photo'), extras = null;
const L = window.__LANDING ={ ready: false, boot: { t: 0, done: false }, p: 0, stats: {}, audit: { on: AUDIT, rows: [] }, errors: [] };
addEventListener('error', (e) => L.errors.push(String(e.message)));

/* =================================================== renderer, scenes, window =================================================== */
const canvas = $('#c');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
} catch (e) { renderer = null; }
if (!renderer) { fallback('WebGL is not available'); }

function fallback(why) {
  $('#fallback').hidden = false; canvas.style.display = 'none'; $('#veil').classList.add('off');
  L.fallback = why; L.ready = true;
}

const DPR = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 1.5 : 1.5);
if (renderer) {
  renderer.setPixelRatio(DPR);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;      // the composite pass encodes sRGB itself
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.localClippingEnabled = false;
  renderer.setClearColor(0x020306, 1);
}
const scene = new THREE.Scene(), reflScene = new THREE.Scene();
const FOG = new THREE.FogExp2(0x2a3b57, 0.34);
scene.fog = FOG; reflScene.fog = FOG;
const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);   // keeps z <= glass
let win = null;
if (renderer) {
  win = STAGE_MODE
    ? createWindow(renderer, scene, { scrollDolly: false, spring: 7.5, screenWidth: STAGE_GEO.W, eyeZ: STAGE_GEO.eyeZ, dollyDepth: DOLLY_M, far: 60, rangeX: SAFE.x * 1.8, rangeY: SAFE.y * 1.8, headLimit: SAFE })
    : createWindow(renderer, scene, { scrollDolly: false, dollyDepth: 3, far: 20, rangeX: 0.34 * 0.58, rangeY: 0.1 });
  renderer.clippingPlanes = [clipPlane];
  const ctl = $('#ctl'); win.attachControls(ctl);
}

/* ------------------------------------------------ render targets and post shaders ------------------------------------------------ */
let sceneRT, reflRT, bloomRT = [], lumRT, size = { w: 2, h: 2 };
const FS = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
fsScene.add(FS); FS.frustumCulled = false;
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mk = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });

const matPre = mk(`
  uniform sampler2D tIn; uniform vec2 texel; uniform float thr; uniform float knee; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tIn, vUv).rgb * .5 + .125 * (texture2D(tIn, vUv + texel * vec2(1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(1.,-1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,-1.)).rgb);
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - thr + knee, 0., 2. * knee); soft = soft * soft / (4. * knee + 1e-4);
    float w = max(soft, br - thr) / max(br, 1e-4);
    gl_FragColor = vec4(c * w, 1.);
  }`, { tIn: { value: null }, texel: { value: new THREE.Vector2() }, thr: { value: 0.85 }, knee: { value: 0.5 } });
const matDown = mk(`
  uniform sampler2D tIn; uniform vec2 texel; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tIn, vUv).rgb * .5;
    c += .125 * (texture2D(tIn, vUv + texel * vec2(1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(1.,-1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,-1.)).rgb);
    gl_FragColor = vec4(c, 1.);
  }`, { tIn: { value: null }, texel: { value: new THREE.Vector2() } });
const matUp = mk(`
  uniform sampler2D tIn; uniform vec2 texel; uniform float gain; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tIn, vUv).rgb * 4.;
    c += 2. * (texture2D(tIn, vUv + texel * vec2(1.,0.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,0.)).rgb + texture2D(tIn, vUv + texel * vec2(0.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(0.,-1.)).rgb);
    c += texture2D(tIn, vUv + texel * vec2(1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,1.)).rgb + texture2D(tIn, vUv + texel * vec2(1.,-1.)).rgb + texture2D(tIn, vUv + texel * vec2(-1.,-1.)).rgb;
    gl_FragColor = vec4(c / 16. * gain, 1.);
  }`, { tIn: { value: null }, texel: { value: new THREE.Vector2() }, gain: { value: 1 } },
  { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
const matFinal = mk(`
  uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tHalo; uniform float uBloom, uTime, uGrain, uVig, uKick, uHalo, uKnee; uniform vec2 uRes;
  varying vec2 vUv;
  float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
  vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
  void main(){
    vec3 c = texture2D(tScene, vUv).rgb;
    vec3 b = texture2D(tBloom, vUv).rgb;
    float dn = hash(floor(vUv * vec2(9., 5.))) * .5 + hash(floor(vUv * vec2(23., 13.)) + 4.) * .5;   // faint lens dirt: blotchy mask on the bloom
    c += b * uBloom * (.78 + .5 * dn);
    c += texture2D(tHalo, vUv).rgb * vec3(1., .62, .55) * uHalo * (.7 + .6 * dn);   // halation: wide warm fringe round bright lights
    // red kick wash: a soft pool low in the frame, not a full-screen tint (bounded by uKick <= ~0.05)
    vec2 q = vUv - vec2(.5, .2); float pool = exp(-dot(q * vec2(1.4, 3.2), q * vec2(1.4, 3.2)) * 5.);
    c += vec3(.9, .03, .05) * uKick * pool;
    // filmic shoulder (AgX-style): values <= 0.8 pass unchanged (the baked lightmaps are already display-referred), highlights roll to white
    float m = max(c.r, max(c.g, c.b));
    float s = m > uKnee ? uKnee + (1. - uKnee) * (1. - exp(-(m - uKnee) / (1. - uKnee))) : m;
    vec3 col = c * (s / max(m, 1e-4));
    col = mix(col, vec3(s), smoothstep(1., 5., m) * .75);
    // vignette + grain
    vec2 d = vUv - .5; col *= 1. - uVig * dot(d, d) * 1.6;
    float g = hash(gl_FragCoord.xy + fract(uTime * 7.) * 91.) - .5;
    col += g * uGrain * (.4 + .6 * (1. - dot(col, vec3(.333))));
    gl_FragColor = vec4(srgb(clamp(col, 0., 1.)), 1.);
  }`, { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.55 }, tHalo: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.035 }, uVig: { value: 0.55 }, uKick: { value: 0 }, uHalo: { value: 0.22 }, uKnee: { value: 0.8 }, uRes: { value: new THREE.Vector2(1, 1) } });

function pass(mat, target, clear = true) {
  FS.material = mat; renderer.setRenderTarget(target);
  if (clear) { renderer.setClearColor(0x000000, 1); renderer.clear(); }
  renderer.render(fsScene, fsCam);
}
const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
function resizeTargets() {
  const pr = renderer.getPixelRatio(), w = Math.max(2, Math.floor(innerWidth * pr)), h = Math.max(2, Math.floor(innerHeight * pr));
  if (w === size.w && h === size.h && sceneRT) return;
  size = { w, h };
  renderer.setSize(innerWidth, innerHeight, false);
  [sceneRT, reflRT, lumRT, ...bloomRT].forEach((r) => r && r.dispose());
  sceneRT = new THREE.WebGLRenderTarget(w, h, { ...rtOpts, depthBuffer: true, samples: 4 });
  reflRT = new THREE.WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { ...rtOpts, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  bloomRT = [];
  let bw = Math.ceil(w / 2), bh = Math.ceil(h / 2);
  for (let i = 0; i < 6; i++) { bloomRT.push(new THREE.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), { ...rtOpts })); bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); }
  lumRT = new THREE.WebGLRenderTarget(32, 18, { type: THREE.UnsignedByteType, depthBuffer: false });
  floorMat && (floorMat.uniforms.uScreen.value.set(w, h));
}

/* =================================================== the hall =================================================== */
const world = new THREE.Group(), world2 = new THREE.Group();   // hall -> window space (scale s, offset)
scene.add(world); reflScene.add(world2);
let hall = null, mirror = null;
const parts = { logo: [], ribs: [], baked: [], crowd: [], grid: [], red: [], tunnelMats: [] };
let floorMat = null;
const beams = [];
const U = { uClipZ: { value: 0 }, uTime: { value: 0 } };

function beamMaterial(color, intensity) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uInt: { value: intensity }, uClipZ: U.uClipZ },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vT; varying float vZ; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); vT = uv.y; vec4 w = modelMatrix * vec4(position, 1.); vZ = w.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uInt, uClipZ; varying vec3 vN; varying vec3 vV; varying float vT; varying float vZ;
      void main(){ if (vZ > uClipZ) discard;
        float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float a = f * smoothstep(0., .4, vT) * (.2 + .8 * vT) * uInt;
        gl_FragColor = vec4(uColor * a, 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
}
function makeBeams() {
  const g = new THREE.Group(); g.name = 'beams';
  // [anchor], [target], colour, intensity, radius at the floor
  const defs = [
    [[-4.6, 6.4, -27.2], [-1.6, 0, -15], 0xbfd4ff, 0.34, 1.7, 'key'],
    [[4.6, 6.4, -27.2], [2.2, 0, -14], 0xbfd4ff, 0.34, 1.7, 'key'],
    [[-6.2, 5.8, -26.8], [-3.4, 0, -19], 0xe3141f, 0.5, 1.2, 'red'],
    [[6.2, 5.8, -26.8], [3.6, 0, -18], 0xe3141f, 0.5, 1.2, 'red'],
    [[0, 7.0, -26.8], [0.4, 0, -12], 0xdce8ff, 0.22, 2.2, 'key'],
    [[-2.2, 6.6, -27.0], [-6.0, 0, -22], 0x7fa4ff, 0.28, 1.4, 'key'],
    [[2.2, 6.6, -27.0], [6.0, 0, -22], 0x7fa4ff, 0.28, 1.4, 'key'],
  ];
  for (const [a, t, col, inten, rad, kind] of defs) {
    const A = new THREE.Vector3(...a), T = new THREE.Vector3(...t), dir = T.clone().sub(A), len = dir.length();
    const geo = new THREE.CylinderGeometry(0.08, rad, len, 28, 1, true); geo.translate(0, -len / 2, 0);   // apex at origin, opens along -y
    const mat = beamMaterial(col, inten);
    const m = new THREE.Mesh(geo, mat); m.position.copy(A);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    m.renderOrder = 5; m.userData = { kind, base: inten, q0: m.quaternion.clone(), phase: Math.random() * 6.28 };
    g.add(m);
  }
  return g;
}

function buildFloorOverlay(floor) {
  floorMat = new THREE.ShaderMaterial({
    uniforms: { tRefl: { value: null }, uScreen: { value: new THREE.Vector2(size.w, size.h) }, uClipZ: U.uClipZ, uWet: { value: 1.0 }, uStr: { value: 2.0 } },
    vertexShader: 'varying vec2 vP; varying vec3 vVN; varying vec3 vVV; varying float vZ; void main(){ vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.); vVV = normalize(-mv.xyz); vVN = normalize(normalMatrix * vec3(0.,1.,0.)); vZ = (modelMatrix * vec4(position,1.)).z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform sampler2D tRefl; uniform vec2 uScreen; uniform float uClipZ, uWet, uStr; varying vec2 vP; varying vec3 vVN; varying vec3 vVV; varying float vZ;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ return .5 * vn(p) + .25 * vn(p * 2.03 + 7.) + .125 * vn(p * 4.1 + 3.) + .0625 * vn(p * 8.3); }
      void main(){
        if (vZ > uClipZ) discard;
        float pud = smoothstep(.50, .66, fbm(vP * .42 + 3.1));
        float dry = .55 + .45 * fbm(vP * 2.2);                       // dry concrete: broad, rough sheen
        float ndv = clamp(abs(dot(normalize(vVN), normalize(vVV))), 0., 1.);
        float F = .05 + .95 * pow(1. - ndv, 4.);
        vec2 uv = gl_FragCoord.xy / uScreen;
        vec2 wob = (vec2(vn(vP * 5.), vn(vP * 5. + 9.)) - .5) * .004 * (1. - pud);
        float bias = (1. - pud) * 3.4 + .4;
        vec3 r = texture2D(tRefl, uv + wob, bias).rgb;
        float k = mix(.20 * dry, 1., pud) * (.25 + .75 * F) * uStr;
        gl_FragColor = vec4(r * k, 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const ov = new THREE.Mesh(floor.geometry, floorMat);
  ov.position.copy(floor.position).add(new THREE.Vector3(0, 0.004, 0)); ov.quaternion.copy(floor.quaternion); ov.scale.copy(floor.scale);
  ov.renderOrder = 2; ov.name = 'floor_wet';
  floor.parent.add(ov);
}

function prepareHall(gltf) {
  hall = gltf.scene;
  const ledMats = {};
  const toBasic = (m, mult, name) => {
    const c = (m.emissive ? m.emissive.clone() : new THREE.Color(1, 1, 1)).multiplyScalar(mult);
    const b = new THREE.MeshBasicMaterial({ color: c }); b.name = name; b.userData.base = c.clone(); return b;
  };
  hall.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, grp = o.userData.led_group, n = o.name;
    o.frustumCulled = false;
    if (m && m.name && m.name.startsWith('bk_') && m.emissiveMap) {
      const em = m.emissiveMap; em.colorSpace = THREE.SRGBColorSpace; em.anisotropy = 8; em.needsUpdate = true;
      o.material = new THREE.MeshBasicMaterial({ map: em }); o.material.userData.baked = true; parts.baked.push(o.material); return;
    }
    if (grp === 'logo') {
      const lm = toBasic(m, LED.logo, 'logo'), su = { value: 0 }; lm.userData.strike = su;
      lm.onBeforeCompile = (sh) => {            // tubes strike segment by segment: each ~20 cm cell has its own turn-on threshold
        sh.uniforms.uStrike = su;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp; uniform float uStrike;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nvec2 sg = floor(vLp.xy * 5.0); float hh = fract(sin(dot(sg, vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= mix(0.05, 1.0, smoothstep(hh - 0.03, hh + 0.03, uStrike * 1.06));');
      };
      o.material = lm; parts.logo.push({ o, letter: o.userData.letter }); return;
    }
    if (grp === 'logo_sleeve') { o.visible = false; return; }
    if (grp === 'tunnel_rib' || grp === 'tunnel_lane') {
      const blue = m.name === 'led_tunnel_blue'; o.material = toBasic(m, blue ? LED.tunnelBlue : LED.tunnel, 'tun');
      parts.ribs.push({ o, rib: o.userData.rib ?? 0, lane: grp === 'tunnel_lane' }); return;
    }
    if (grp === 'grid_logo' || m.name === 'led_grid_on') { o.material = toBasic(m, LED.grid, 'grid'); parts.grid.push({ o, mat: o.material }); return; }
    if (grp === 'booth_strip' || m.name === 'led_red') { o.material = toBasic(m, LED.red, 'red'); parts.red.push(o.material); return; }
    if (m.name === 'led_grid_off') { parts.gridOff = o; o.material = new THREE.MeshBasicMaterial({ color: m.emissive ? m.emissive.clone().multiplyScalar(1.0) : 0x080a10 }); return; }
    if (m.name === 'crowd') {
      const cm = new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: .85, metalness: 0, transparent: false, opacity: 1 });
      o.material = cm; return;
    }
    // hardware: dark metal under the rig lights below
    if (m.isMeshStandardMaterial) { m.envMapIntensity = 0; }
  });
  hall.traverse((o) => { if (o.name && /^crowd_\d+$/.test(o.name)) { o.traverse((c) => { if (c.isMesh) c.material = c.material.clone(); }); parts.crowd.push({ o, y0: o.position.y, ph: Math.random() * 6.283, hz: 0.85 + Math.random() * 0.35, mats: [] }); } });
  for (const c of parts.crowd) c.o.traverse((x) => { if (x.isMesh) c.mats.push(x.material); });
  // lights for the few PBR meshes (crowd, rig hardware): cool hemisphere, blue back key, red kick from the booth
  const hemi = new THREE.HemisphereLight(0x5b73a0, 0x07090d, 0.7);
  const key = new THREE.DirectionalLight(0x9fb9ff, 2.2); key.position.set(0, 6, -30); key.target.position.set(0, 1, -10);
  const redL = new THREE.PointLight(0xe3141f, 0.3, 0.3, 0); redL.position.set(0, 1.5, -26);
  hall.add(hemi, key, key.target, redL); parts.redL = redL; parts.key = key;
  const beamsG = makeBeams(); hall.add(beamsG); parts.beams = beamsG;
  const floor = hall.getObjectByName('static_floor'); parts.floor = floor;
  // mirror: the same geometry and materials, flipped about the floor plane, rendered to reflRT
  mirror = hall.clone(true);
  const mf = mirror.getObjectByName('static_floor'); if (mf) mf.parent.remove(mf);
  const mfw = mirror.getObjectByName('floor_wet'); if (mfw) mfw.parent.remove(mfw);
  mirror.scale.y = -1;           // the flipped group also flips its lights: they become the mirror image of the real rig
  mirror.traverse((o) => { if (o.isPointLight) parts.redL2 = o; });
  // mirrored crowd nodes (matched by name) so the bob stays in sync
  const mc = {}; mirror.traverse((o) => { if (o.name && /^crowd_\d+$/.test(o.name)) mc[o.name] = o; });
  for (const c of parts.crowd) { c.m = mc[c.o.name]; c.mm = []; c.m && c.m.traverse((x) => { if (x.isMesh) c.mm.push(x); }); }
  const mb = mirror.getObjectByName('beams'); parts.mbeams = mb;
  // the mirrored crowd shares materials with the real one except for the clone above: keep them linked
  for (const c of parts.crowd) if (c.m) { let i = 0; c.m.traverse((x) => { if (x.isMesh) x.material = c.mats[i++]; }); }
  buildFloorOverlay(floor);
  const rl = parts.ribs.filter((r) => !r.lane && r.rib > 2); [rl[1], rl[Math.floor(rl.length / 2)], rl[rl.length - 3]].forEach((r, i) => { if (r) r.flick = 5.3 + i * 1.7; });
  makeHaze();
  world.add(hall); world2.add(mirror);
}

const hazeSprites = [];
function makeHaze() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.5, 'rgba(255,255,255,.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  for (let i = 0; i < 9; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 3 === 0 ? 0x6b86c8 : 0x8aa0c8, transparent: true, opacity: 0.06 + (i % 3) * 0.015, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    const z = -8 - i * 2.6, sc = 7 + (i % 4) * 2.2; sp.scale.set(sc * 1.8, sc, 1);
    sp.position.set(-6 + (i * 5.3) % 12, 2.2 + (i % 3) * 1.4, z); sp.userData = { x0: sp.position.x, sp: 0.18 + (i % 4) * 0.06, ph: i * 1.7, amp: 2.5 + (i % 3) };
    hall.add(sp); hazeSprites.push(sp);
  }
}
function applyWorld(s, glassZ, shiftX = 0) {
  // hall -> window space: x,y,z scaled by s; the glass plane (z_window = glassZ, moves with the dolly) sits at hall z0 - travel*dollyT
  for (const w of [world, world2]) {
    w.scale.setScalar(s);
    w.position.set(shiftX * s, -HALL.yc * s, -HALL.z0 * s);
  }
}

/* =================================================== boot, chase, beat, bob =================================================== */
const BOOT_K = [[0, .03], [.3, .03], [.42, .34], [.65, .34], [.78, .07], [1.05, .07], [1.18, .58], [1.4, .58], [1.55, .24], [1.8, .24], [1.95, .8], [2.1, .8], [2.25, .55], [2.5, .55], [2.9, 1]];
function bootK(t) {
  if (t <= 0) return BOOT_K[0][1]; if (t >= BOOT_K[BOOT_K.length - 1][0]) return 1;
  for (let i = 1; i < BOOT_K.length; i++) if (t <= BOOT_K[i][0]) { const [t0, v0] = BOOT_K[i - 1], [t1, v1] = BOOT_K[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
  return 1;
}
const FARBLUE = new THREE.Color(0.22, 0.38, 0.8);
const LETTER_ORDER = { s: 0, u: 1, r: 2, g: 3, e: 4 };
let bootT = 0, lastNow = 0, lastFrame = 0;

function updateLights(now, dt, p) {
  const st = still();
  if (st) { L.boot.done = true; bootT = 99; } else if (!L.boot.done) { bootT += dt; if (bootT > 6.5) L.boot.done = true; }
  L.boot.t = bootT;
  const level = (window.SURGE_BEAT && !st) ? SURGE_BEAT.level : 0, norm = (window.SURGE_BEAT && !st) ? SURGE_BEAT.norm : 0;
  // hall wakes up: exposure of the baked lightmaps rises monotonically over the boot
  const exp = (st ? 1 : (0.30 + 0.70 * smooth(0.5, 3.4, bootT)) * (0.55 + 0.45 * bootK(bootT))) * 1.28;   // the lightmap glow flickers with the logo
  for (const m of parts.baked) m.color.setScalar(exp);
  // logo: flicker-on, per-letter delay 0.14 s, then steady (<= 3 dip pairs in the whole boot, small steps)
  for (const { o, letter } of parts.logo) {
    const k = st ? 1 : bootK(bootT - (LETTER_ORDER[letter] ?? 0) * 0.14);
    o.material.userData.strike.value = k;
  }
  // ceiling tubes: fade in after the logo is up, then a slow chase toward the logo; with sound the kick lifts all of them a little
  const tubeIn = st ? 1 : smooth(2.2, 4.6, bootT);
  const phase = now / 1000 * (Math.PI * 2 / 5.2);                 // one sweep every 5.2 s
  for (const r of parts.ribs) {
    const wave = st ? 0 : Math.sin(phase * 1.0 - r.rib * 0.5);   // travels from the entrance (rib 0) toward the back
    const far = clamp(r.rib / 15), fl = r.flick ? 1 - 0.07 * (0.5 + 0.5 * Math.sin(now / 1000 * r.flick) * Math.sin(now / 1000 * r.flick * 0.37 + r.rib)) : 1;
    const k = tubeIn * (0.82 + 0.18 * wave) * (1 + level * 0.8) * (1 - 0.55 * far) * (st ? 1 : fl);
    r.o.material.color.copy(r.o.material.userData.base).multiplyScalar(k * (r.lane ? 0.8 : 1)).lerp(FARBLUE, far * 0.35 * tubeIn);
  }
  const gridIn = (st ? 1 : smooth(3.0, 5.0, bootT)) * (0.1 + 0.9 * smooth(0.55, 0.95, p));   // the ceiling panel only reads once you walk in
  for (const g of parts.grid) { g.mat.color.copy(g.mat.userData.base).multiplyScalar(gridIn * (1 + level * 0.5)); g.o.visible = gridIn > 0.3; }
  if (parts.gridOff) parts.gridOff.visible = p > 0.5;
  for (const m of parts.red) m.color.copy(m.userData.base).multiplyScalar(0.7 + 0.3 * smooth(1.5, 3.5, bootT) + level * 1.8);
  { const ri = 0.3 * (0.5 + 0.5 * (st ? 1 : smooth(1.0, 3.5, bootT))) * (1 + level * 3); if (parts.redL) parts.redL.intensity = ri; if (parts.redL2) parts.redL2.intensity = ri; }
  // haze beams: faint until the hall has woken up; red beams follow the kick; slow sway (none when still)
  const beamIn = st ? 1 : smooth(2.0, 4.5, bootT);
  for (const [grp, mirrored] of [[parts.beams, false], [parts.mbeams, true]]) {
    if (!grp) continue;
    for (const b of grp.children) {
      const u = b.userData; const sway = st ? 0 : Math.sin(now / 1000 * 0.21 + u.phase) * 0.035;
      b.material.uniforms.uInt.value = u.base * beamIn * (u.kind === 'red' ? 1 + level * 2.6 : 1 + level * 0.5);
      if (!mirrored) { b.quaternion.copy(u.q0); b.rotateX(sway); b.rotateZ(sway * 0.6); } else { b.quaternion.copy(u.q0); b.rotateX(sway); b.rotateZ(sway * 0.6); }
    }
  }
  for (const h of hazeSprites) h.position.x = h.userData.x0 + (st ? 0 : Math.sin(now / 1000 * h.userData.sp + h.userData.ph) * h.userData.amp);
  // crowd bob (a few cm at 138 BPM / 4, none when still) and fade of anyone who has just passed the glass
  const glassHall = HALL.z0 - HALL.travel * p;
  const bob = st ? 0 : 0.03;
  for (const c of parts.crowd) {
    const dy = bob * (0.5 + 0.5 * Math.sin(now / 1000 * Math.PI * 2 * c.hz + c.ph));
    c.o.position.y = c.y0 + dy; if (c.m) c.m.position.y = c.y0 + dy;
    const zc = c.o.position.z, a = clamp((glassHall - 0.8 - zc) / 3.0 + 0.0) ;           // 1 far from the glass, 0 once it reaches it
    const vis = a > 0.01; c.o.visible = vis; if (c.m) c.m.visible = vis;
    for (const m of c.mats) { const tr = a < 0.999; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = a; }
  }
  return { level, norm };
}

/* =================================================== frame loop =================================================== */
let scrollP = 0, docH = 1, visible = true, wallY = 0;
function readScroll() {
  const vh = innerHeight, walk = $('#walk'), end = walk.offsetTop + walk.offsetHeight - vh;
  scrollP = clamp(scrollY / Math.max(1, end));
  L.p = scrollP;
  const after = $('#after').getBoundingClientRect().top;
  visible = after < vh * 0.98 ? (after > -vh * 0.2 || true) : true;
  document.body.classList.toggle('walking', scrollP > 0.04);
  $('#copy').style.opacity = String(1 - smooth(0.0, 0.16, scrollP));
  $('#copy').style.pointerEvents = scrollP > 0.1 ? 'none' : '';
  $('#copy .cta').style.pointerEvents = scrollP > 0.1 ? 'none' : 'auto';
  $('#scrollhint').style.opacity = String(1 - smooth(0.0, 0.06, scrollP));
  // door CTA fades in near the end of the walk and out when the content arrives
  const dc = $('#doorCta'), a = smooth(0.8, 0.95, scrollP) * (1 - smooth(0.9, 0.35, after / vh));
  dc.style.opacity = a.toFixed(3); dc.classList.toggle('live', a > 0.5); dc.style.transform = `translateX(-50%) translateY(${(1 - a) * 14}px)`;
  // chapter captions
  const ch = $('#chap'), chaps = [[0.12, 'The room'], [0.4, 'The floor'], [0.68, 'The logo'], [0.9, 'The door']];
  let i = -1; chaps.forEach(([t], k) => { if (scrollP >= t) i = k; });
  ch.style.opacity = scrollP > 0.1 && scrollP < 0.97 && after > vh * 0.7 ? '1' : '0';
  if (i >= 0) { $('#chapN').textContent = String(i + 1).padStart(2, '0'); $('#chapT').textContent = chaps[i][1]; }
  canvas.style.opacity = String(1 - 0.82 * smooth(1.0, 0.25, after / vh) * 1);
}
addEventListener('scroll', readScroll, { passive: true });
addEventListener('resize', () => { if (renderer) { resizeTargets(); } readScroll(); });

function frame(now) {
  requestAnimationFrame(frame);
  if (!renderer || !(hall || stage) || document.hidden || L.hold) return;     // L.hold: test hook, freezes the last frame for a clean screenshot
  const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0; lastNow = now;
  const after = $('#after').getBoundingClientRect().top;
  if (after < -innerHeight * 0.2 && after < 0 && scrollY > innerHeight * 3.6) return;       // the hall is covered: skip the render
  if (stage) { stageFrame(now, dt); return; }
  const sw = win.state().window;
  const s = Math.max(sw.W / HALL.W, sw.H / HALL.H);
  const travelWin = HALL.travel * s;
  const ease = scrollP * scrollP * (3 - 2 * scrollP) * 0.35 + scrollP * 0.65;
  win.dolly(clamp(ease * travelWin / 3, 0, 1));
  win.update(now);
  const glassZ = -win.dolly() * 3;
  applyWorld(s, glassZ, (sw.W / sw.H > 1.25 ? +(Q.get('sx') || 2.3) : 0) * (1 - 0.6 * scrollP));
  clipPlane.constant = glassZ; U.uClipZ.value = glassZ;
  const { level, norm } = updateLights(now, dt, ease);
  U.uTime.value = now / 1000;
  const cam = win.camera;

  // 1) mirrored hall to reflRT (half res)
  renderer.setClearColor(0x000000, 1);
  renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(reflScene, cam);
  floorMat.uniforms.tRefl.value = reflRT.texture;
  // 2) the hall
  renderer.setRenderTarget(sceneRT); renderer.setClearColor(0x020306, 1); renderer.clear(); renderer.render(scene, cam);
  // 3) bloom: prefilter -> down -> up (additive)
  const b = bloomRT;
  matPre.uniforms.tIn.value = sceneRT.texture; matPre.uniforms.texel.value.set(1 / sceneRT.width, 1 / sceneRT.height);
  pass(matPre, b[0]);
  for (let i = 1; i < b.length; i++) { matDown.uniforms.tIn.value = b[i - 1].texture; matDown.uniforms.texel.value.set(1 / b[i - 1].width, 1 / b[i - 1].height); pass(matDown, b[i]); }
  for (let i = b.length - 1; i > 0; i--) { matUp.uniforms.tIn.value = b[i].texture; matUp.uniforms.texel.value.set(1 / b[i].width, 1 / b[i].height); matUp.uniforms.gain.value = 1; pass(matUp, b[i - 1], false); }
  // 4) composite to the screen
  const f = matFinal.uniforms, st = still();
  f.tScene.value = sceneRT.texture; f.tBloom.value = b[0].texture; f.tHalo.value = b[4].texture; f.uTime.value = st ? 0 : now / 1000; f.uGrain.value = st ? 0.012 : 0.02;
  f.uKick.value = level * 0.12; f.uBloom.value = 0.52;
  pass(matFinal, null, false);
  if (AUDIT) auditFrame(now);
  L.frames = (L.frames || 0) + 1;
}

/* ------------------------------------------------ stage hero frame (task 56) ------------------------------------------------ */
function stageFrame(now, dt) {
  const st = still();
  if (st) { L.boot.done = true; bootT = 99; } else if (!L.boot.done) { bootT += dt; if (bootT > 6.5) L.boot.done = true; }
  L.boot.t = bootT;
  win.dolly(clamp((extras && extras.fly || 0) * 0.72, 0, 1));     // task 71: STATIC camera, scrolling no longer walks in; only the explicit 'step to the decks' lean moves it
  win.update(now);
  const level = (window.SURGE_BEAT && !st) ? SURGE_BEAT.level : 0;
  const ex = extras && extras.ready ? extras.frame(now, dt, { stage, THREE, scrollP, bootT, eye: win.camera.userData.eye, dolly: win.dolly() * DOLLY_M }) : null;
  stage.update({ now, dt, dolly: win.dolly() * DOLLY_M, level, still: st, bootT, aspect: innerWidth / innerHeight, photo: photoMode, extras: ex, eye: win.camera.userData.eye });
  L.eye = win.camera.userData.eye;
  if (photoMode) { L.frames = (L.frames || 0) + 1; return; }       // the reference photo covers the canvas: skip the work
  renderer.setRenderTarget(sceneRT); renderer.setClearColor(0x020306, 1); renderer.clear(); renderer.render(scene, win.camera);
  const b = bloomRT;
  matPre.uniforms.tIn.value = sceneRT.texture; matPre.uniforms.texel.value.set(1 / sceneRT.width, 1 / sceneRT.height);
  pass(matPre, b[0]);
  for (let i = 1; i < b.length; i++) { matDown.uniforms.tIn.value = b[i - 1].texture; matDown.uniforms.texel.value.set(1 / b[i - 1].width, 1 / b[i - 1].height); pass(matDown, b[i]); }
  for (let i = b.length - 1; i > 0; i--) { matUp.uniforms.tIn.value = b[i].texture; matUp.uniforms.texel.value.set(1 / b[i].width, 1 / b[i].height); matUp.uniforms.gain.value = 1; pass(matUp, b[i - 1], false); }
  const f = matFinal.uniforms;
  f.tScene.value = sceneRT.texture; f.tBloom.value = b[0].texture; f.tHalo.value = b[4].texture; f.uTime.value = st ? 0 : now / 1000;
  f.uGrain.value = st ? 0 : 0.006; f.uVig.value = 0; f.uBloom.value = 0.07; f.uHalo.value = 0.03; f.uKnee.value = 0.985; f.uKick.value = level * 0.03;
  pass(matFinal, null, false);
  if (AUDIT) auditFrame(now);
  L.frames = (L.frames || 0) + 1;
}
window.addEventListener('keydown', (e) => {          // hidden check key: P flips between the reference photo and the live scene
  if (e.key !== 'p' && e.key !== 'P') return;
  if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
  photoMode = !photoMode; document.body.classList.toggle('photo', photoMode); L.photo = photoMode;
});
L.setPhoto = (v) => { photoMode = !!v; document.body.classList.toggle('photo', photoMode); L.photo = photoMode; };
L.stage = () => stage;

/* ------------------------------------------------ flash audit (?audit=1): 32x18 readback of the final image each frame ------------------------------------------------ */
const px = new Uint8Array(32 * 18 * 4);
function auditFrame(now) {
  matFinal.uniforms.uGrain.value = 0;
  pass(matFinal, lumRT, false);
  renderer.readRenderTargetPixels(lumRT, 0, 0, 32, 18, px);
  renderer.setRenderTarget(null);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  let sum = 0, logo = 0, nl = 0, red = 0;
  for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4, r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const Y = 0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2]);
    sum += Y; const row = 17 - y;                       // readback rows start at the bottom
    if (x >= 9 && x <= 22 && row >= 8 && row <= 12) { logo += Y; nl++; }
    if (r > 0.55 && g < 0.25 && b < 0.25) red++;
  }
  L.audit.rows.push([Math.round(now), +(sum / 576).toFixed(5), +(logo / nl).toFixed(5), +(red / 576).toFixed(4), SURGE_BEAT ? +SURGE_BEAT.level.toFixed(4) : 0]);
}
L.audit.reset = () => { L.audit.rows.length = 0; };

/* =================================================== load =================================================== */
async function load() {
  const veilBar = $('#veilBar'), veil = $('#veil'), txt = $('#veilTxt');
  try {
    if (STAGE_MODE) {
      txt.textContent = 'Lighting the stage';
      stage = await buildStage({ base: 'assets/', eyeZ: STAGE_GEO.eyeZ, showSet: Q.get('set') || 'none', onProgress: (p) => veil.style.setProperty('--p', p.toFixed(3)) });
      scene.fog = null; scene.add(stage.root);
      try { extras = initExtras({ L, win, getStage: () => stage, isStill: still, go: (href, skipFx) => goThrough(href, skipFx), restartBoot: () => { bootT = 0; L.boot.done = false; }, eyeZ: STAGE_GEO.eyeZ, dollyM: DOLLY_M, query: Q }); } catch (e) { console.error(e); L.errors.push('extras: ' + e); }
      resizeTargets(); readScroll();
      L.stats = { ...stage.stats, mode: 'stage' };
      document.body.classList.toggle('photo', photoMode);
      requestAnimationFrame(() => requestAnimationFrame(() => { bootT = 0; lastNow = 0; veil.classList.add('off'); L.ready = true; L.t0 = performance.now(); }));
      return;
    }
    const res = await fetch('assets/3d/warehouse.glb'); if (!res.ok) throw new Error('warehouse.glb ' + res.status);
    const total = +res.headers.get('content-length') || 3.7e6, rd = res.body.getReader(), chunks = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; veil.style.setProperty('--p', Math.min(1, got / total).toFixed(3)); }
    const buf = new Uint8Array(got); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
    txt.textContent = 'Lighting the room';
    const gltf = await new Promise((ok, no) => new GLTFLoader().parse(buf.buffer, 'assets/3d/', ok, no));
    resizeTargets();
    prepareHall(gltf);
    readScroll();
    let n = 0, tris = 0; hall.traverse((x) => { if (x.isMesh) { n++; const g = x.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    L.stats = { meshes: n, tris: Math.round(tris), crowd: parts.crowd.length, ribs: parts.ribs.length, logoLetters: parts.logo.length, bytes: got };
    requestAnimationFrame(() => requestAnimationFrame(() => { bootT = 0; lastNow = 0; veil.classList.add('off'); L.ready = true; L.t0 = performance.now(); }));
  } catch (e) { console.error(e); L.errors.push(String(e)); fallback(String(e)); }
}
if (renderer) { resizeTargets(); requestAnimationFrame(frame); load(); }
else { /* fallback shown */ }

/* =================================================== sound + beat (same engine as shop.html; the bus does the capping) =================================================== */
let actx = null, beatOn = false, nextT = 0, step = 0, beatTimer = null;
const SPB = 60 / 138;
function kick(t) {
  const o = actx.createOscillator(), g = actx.createGain(), d = actx.createWaveShaper();
  const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3.2); } d.curve = curve;
  o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
  o.connect(d).connect(g).connect(SURGE_SOUND.out() || actx.destination); o.start(t); o.stop(t + 0.4); SURGE_SOUND.beats++;
  SURGE_BEAT.kick(t);
}
function hat(t, open) {
  const n = actx.sampleRate * (open ? 0.12 : 0.04), buf = actx.createBuffer(1, n, actx.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  src.buffer = buf; f.type = 'highpass'; f.frequency.value = 7500; g.gain.value = open ? 0.12 : 0.07;
  src.connect(f).connect(g).connect(SURGE_SOUND.out() || actx.destination); src.start(t);
}
function schedule() {
  while (nextT < actx.currentTime + 0.15) {
    const q = step % 4; if (!SURGE_BEAT.calm) { if (q === 0) kick(nextT); if (q === 2) hat(nextT, true); if (q === 1 || q === 3) hat(nextT, false); }
    nextT += SPB / 4; step++;
  }
}
$('#beatBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget; beatOn = !beatOn; btn.setAttribute('aria-pressed', beatOn);
  clearInterval(beatTimer);
  if (beatOn) {
    if (!(await SURGE_SOUND.setOn(true))) { beatOn = false; btn.setAttribute('aria-pressed', false); return; }
    await SURGE_BEAT.askLights();
    if (!beatOn) return;
    SURGE_BEAT.beatOn = true; SURGE_BEAT.syncAudio();
    actx = SURGE_SOUND.ctx(); nextT = actx.currentTime + 0.05; step = 0; beatTimer = setInterval(schedule, 25); SURGE_SOUND.play('blip');
  } else { SURGE_BEAT.beatOn = false; SURGE_BEAT.syncAudio(); await SURGE_SOUND.setOn(false); }
});

/* =================================================== through the door =================================================== */
let leaving = false;
function goThrough(href, skipFx = false) {                 // shared by the door links, the crowd hotspots and the fly-in to the decks
  if (leaving) return; leaving = true;
  if (window.SURGE_SOUND && SURGE_SOUND.on) SURGE_SOUND.play('whoosh-close');
  if (skipFx || reducedMQ.matches || isCalm()) { location.href = href; return; }
  const d = $('#doorfx'); d.classList.add('on');            // two dark panels close; no light flash
  setTimeout(() => { location.href = href; }, 760);
}
document.querySelectorAll('[data-door]').forEach((a) => a.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault(); goThrough(a.getAttribute('href'));
}));
L.synthBeat = (on) => { if (!on) { clearInterval(beatTimer); beatTimer = null; } };     // the set player replaces the built-in 138 BPM loop
addEventListener('pageshow', (e) => { if (e.persisted) { leaving = false; $('#doorfx').classList.remove('on'); } });

/* =================================================== mock automations (all local; nothing is sent) =================================================== */
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }, del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } } };
const pad2 = (n) => String(Math.max(0, n)).padStart(2, '0');

/* drop countdown + live pieces-left */
(() => {
  const K = 'surge-landing-drop';
  let d; try { d = JSON.parse(store.get(K)); } catch (e) { d = null; }
  const now = Date.now();
  if (!d || !(d.target > now)) { d = { target: now + (3 * 86400 + 4 * 3600 + 12 * 60) * 1000, left: 47, of: 120 }; store.set(K, JSON.stringify(d)); }
  const tick = () => {
    let ms = Math.max(0, d.target - Date.now()), s = Math.floor(ms / 1000);
    $('#cdD').textContent = pad2(Math.floor(s / 86400)); $('#cdH').textContent = pad2(Math.floor(s % 86400 / 3600)); $('#cdM').textContent = pad2(Math.floor(s % 3600 / 60)); $('#cdS').textContent = pad2(s % 60);
  };
  tick(); setInterval(tick, 1000);
  const show = (announce) => {
    $('#leftN').textContent = String(d.left).padStart(3, '0'); $('#leftOf').textContent = d.of;
    $('#leftBar').parentElement.style.setProperty('--w', (d.left / d.of).toFixed(3)); $('#leftBar').style.setProperty('--w', (d.left / d.of).toFixed(3));
    $('#leftBar').style.transform = `scaleX(${(d.left / d.of).toFixed(3)})`;
    if (announce) $('#leftLive').textContent = `${d.left} pieces left (placeholder).`;
  };
  show(false);
  const step = () => {
    if (d.left > 6) { d.left -= 1 + (Math.random() < 0.25 ? 1 : 0); store.set(K, JSON.stringify(d)); show(true); }
    setTimeout(step, 5000 + Math.random() * 9000);
  };
  setTimeout(step, 4500);
  L.drop = d;
})();

/* drop alerts: WhatsApp / Instagram opt-in. Stored in localStorage only. */
(() => {
  const K = 'surge-landing-alert', f = $('#alertForm'), saved = $('#alertSaved'), err = $('#handleErr'), h = $('#handle');
  const ch = () => f.querySelector('input[name=ch]:checked').value;
  const mask = (v, c) => c === 'whatsapp' ? v.replace(/\d(?=\d{3})/g, '•') : '@' + v.replace(/^@/, '').replace(/.(?=.{2})/g, '•');
  const sync = () => {
    const wa = ch() === 'whatsapp';
    $('#handleL').textContent = wa ? 'WhatsApp number (with country code)' : 'Instagram handle'; h.placeholder = wa ? '+91 98XXX XXXXX' : '@yourhandle'; h.inputMode = wa ? 'tel' : 'text';
  };
  f.querySelectorAll('input[name=ch]').forEach((r) => r.addEventListener('change', () => { sync(); err.textContent = ''; }));
  const show = (a) => {
    if (!a) { saved.hidden = true; return; }
    saved.hidden = false;
    saved.textContent = `Saved on this device only: ${a.channel === 'whatsapp' ? 'WhatsApp' : 'Instagram DM'} ${a.shown}. Nothing was sent. Real alerts would read: "SURGE × BAVA tank opens in 10 minutes. Members first."`;
  };
  f.addEventListener('submit', (e) => {
    e.preventDefault(); err.textContent = '';
    const c = ch(), v = h.value.trim();
    const okV = c === 'whatsapp' ? /^\+?\d[\d\s-]{8,16}\d$/.test(v) : /^@?[A-Za-z0-9._]{2,30}$/.test(v);
    if (!okV) { err.textContent = c === 'whatsapp' ? 'Enter a number with country code, e.g. +91 98XXX XXXXX.' : 'Enter a handle: letters, numbers, dots, underscores.'; h.focus(); return; }
    if (!$('#consent').checked) { err.textContent = 'Tick the box to opt in.'; return; }
    const a = { channel: c, shown: mask(v, c), at: Date.now() }; store.set(K, JSON.stringify(a)); show(a);
  });
  $('#alertClear').addEventListener('click', () => { store.del(K); h.value = ''; $('#consent').checked = false; err.textContent = ''; show(null); });
  sync(); try { show(JSON.parse(store.get(K))); } catch (e) { /* none */ }
})();

/* referral invite codes for members: the member key is the same 'surge-member' that shop.html writes */
(() => {
  const MKEY = 'surge-member', valid = (c) => /^[A-Za-z0-9]{6,}$/.test(String(c).trim());
  const read = () => { try { const m = JSON.parse(store.get(MKEY)); return m && valid(m.code) ? m : null; } catch (e) { return null; } };
  const hashStr = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = (seed, i) => { let h = hashStr(seed + ':' + i), o = ''; for (let k = 0; k < 8; k++) { o += A[h % A.length]; h = Math.imul(h ^ (h >>> 7), 2654435761) >>> 0; if (k === 3) o += '-'; } return 'SRG-' + o; };
  const render = () => {
    const m = read(); document.body.classList.toggle('member', !!m);
    $('#referOpen').hidden = !m; $('#referLocked').hidden = !!m;
    if (!m) return;
    const used = JSON.parse(store.get('surge-landing-codes-used') || '[]'), ul = $('#codes'); ul.textContent = '';
    for (let i = 0; i < 3; i++) {
      const c = code(m.code.toUpperCase(), i), li = document.createElement('li'); if (used.includes(c)) li.className = 'used';
      const sp = document.createElement('span'); sp.textContent = c; const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy code ' + c);
      b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(c); b.textContent = 'Copied'; } catch (e) { b.textContent = 'Select it'; } setTimeout(() => { b.textContent = 'Copy'; }, 1600); });
      li.append(sp, b); ul.append(li);
    }
  };
  $('#memberForm').addEventListener('submit', (e) => {
    e.preventDefault(); const v = $('#memberCode').value.trim();
    if (!valid(v)) { $('#memberErr').textContent = 'Use 6 or more letters or numbers.'; return; }
    $('#memberErr').textContent = ''; store.set(MKEY, JSON.stringify({ code: v, since: Date.now() })); render();
    if (window.SURGE_SOUND) SURGE_SOUND.play('unlock');
  });
  $('#leaveMember').addEventListener('click', () => { store.del(MKEY); render(); });
  addEventListener('storage', (e) => { if (e.key === MKEY) render(); });
  render();
})();

/* the fit wall (existing studio images; marked as a mock) */
(() => {
  const T = [
    ['assets/lookbook/cover.webp', 'Cover', '@floor.cat'], ['assets/r/card/thorn_012.webp', 'Thorn tee', '@bava.hq'], ['assets/lookbook/hung.webp', 'Hung', '@night.shift'],
    ['assets/r/card/caged_000.webp', 'Caged tee', '@kala_ghoda'], ['assets/lookbook/pulled.webp', 'Pulled', '@screen.pull'], ['assets/r/card/chain_006.webp', 'Cage-link chain', '@chrome.dept'],
    ['assets/lookbook/macro.webp', 'Macro', '@ink.lab'], ['assets/r/card/eye_000.webp', 'Eye tank', '@bandra.after'], ['assets/lookbook/floor.webp', 'Floor', '@warehouse.17'],
    ['assets/r/card/ring_000.webp', 'Thorn ring', '@molten.mm'], ['assets/lookbook/side.webp', 'Side', '@back.row'], ['assets/r/card/unlisted_000.webp', 'UNLISTED tee', '@unlisted333'],
  ];
  const ul = $('#wallGrid');
  for (const [src, alt, who] of T) {
    const li = document.createElement('li'), im = new Image(); im.src = src; im.alt = `${alt}: studio image used as a placeholder tile`; im.loading = 'lazy'; im.decoding = 'async';
    const sp = document.createElement('span'); sp.innerHTML = `<b></b><em>mock</em>`; sp.firstChild.textContent = who;
    li.append(im, sp); ul.append(li);
  }
})();

// test hooks
L.setP = (p) => { scrollTo(0, p * ($('#walk').offsetTop + $('#walk').offsetHeight - innerHeight)); readScroll(); };
L.win = win; L.parts = parts; L.THREE = THREE;
