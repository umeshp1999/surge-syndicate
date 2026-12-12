// SURGE liquid-metal logo (task 73). The official 'surge / Syndicate' letterforms as molten chrome.
//  - geometry: ray-marched solid from the official vector's signed distance + a rounded height profile
//    (_render/liquid_bake.py). The silhouette is the vector itself: noise and ripples only bend the surface.
//  - placements: [data-liquid] elements (hero title, header, loaders) drawn by ONE shared renderer and copied
//    into 2D canvases; the truss sign is a mesh inside the landing stage scene.
//  - phones: prerendered animated webp loop. Reduced motion / calm: still chrome. No WebGL: the plain image stays.
import * as THREE from '../3d/three.module.min.js';
import { createRipples, pourState, loopPhase, beatGain, pickMode, signPlacement, signScale, swayAt, rectUv, SIGN, SIGN_LOOK } from './liquidlogo-core.js';
import { PHOTO } from '../landing/stage-core.js';

const TRUSS_Y = 104;

const BASE = new URL('.', import.meta.url).href;
const Q = new URLSearchParams(location.search);
const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => !!(window.SURGE_BEAT && SURGE_BEAT.calm);
const frozen = () => reducedMQ.matches || calm() || Q.has('still');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const S = window.__LIQUID = { views: [], sign: null, mode: null, frames: 0, errors: [], hold: false, time: null, log: null };

/* =================================================== shader =================================================== */
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FRAG = `
uniform sampler2D uTex, uEnv, uFlowTex;
uniform vec2 uSize, uPhase, uTilt;
uniform vec4 uRip[6];
uniform float uSdfR, uFlow, uLight, uRipple, uFill, uAgit, uPourT, uLinear, uOpacity, uHazeK, uGlow, uFlat, uSmall, uShadow, uSoftPx;
uniform vec3 uHaze;
varying vec2 vUv;

const float BEVEL = 40.0;    // height (texels) of the rounded top
const float WALL = 26.0;     // straight side wall under it

float hsh(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hsh(i), hsh(i + vec2(1,0)), f.x), mix(hsh(i + vec2(0,1)), hsh(i + vec2(1,1)), f.x), f.y); }
vec4 tx(vec2 p){ return texture2D(uTex, p / uSize); }
float sdAt(vec2 p){ return (tx(p).b * 255. - 128.) / 127. * uSdfR; }
float hAt(vec2 p){ vec4 c = tx(p); return c.r + c.g / 255.; }

// molten flow: two noise sheets circling in opposite senses (seamless loop), the first warping the second
float molten(vec2 p){
  vec2 a = uPhase * 1.1, b = vec2(uPhase.y, -uPhase.x) * .9;
  float w = vn(p / 170. + a);
  return (vn(p / 165. + vec2(w * 1.6, w) + b) - .5) * 11. + (vn(p / 75. - a * 1.5 + w) - .5) * 1.4;
}
float ripples(vec2 p){
  float s = 0.;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRip[i];
    if (r.w <= 0.) continue;
    float d = length(p - r.xy * uSize) - r.z * 560.;
    s += sin(d * .05) * exp(-d * d / 6500.) * r.w;          // one broad swell per ripple
  }
  return s * 4.5;
}
// pour: how far the metal has run along the strokes (flow = geodesic distance from each letter's foot, baked)
float flowAt(vec2 p){ return texture2D(uFlowTex, p / uSize).r + (vn(p / 46. + vec2(uPourT * 1.6, uPourT)) - .5) * .022 * uAgit; }
float surf(vec2 p){
  float rip = ripples(p) + uRipple * sin(length(p - uSize * .5) * .045 - uPhase.x * 9.);
  float bead = 0.;
  if (uFill < 1.) bead = 11. * exp(-pow((flowAt(p) - uFill * 1.07 + .02) / .03, 2.));     // the meniscus swells at the front
  return hAt(p) * BEVEL + molten(p) * uFlow * (1. + uAgit * 1.2) + rip + bead;
}
vec3 envAt(vec3 r){
  vec2 e = vec2(atan(r.x, r.z) * .15915494 + .5 + uPhase.x * .045, asin(clamp(r.y, -1., 1.)) * .31830989 + .5);   // the white strips slide along the strokes
  return texture2D(uEnv, e).rgb;
}
vec3 toLin(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }

void main(){
  vec2 p0 = vUv * uSize;
  float aa = max(length(fwidth(p0)) * .55, .35);
  float soft = uSoftPx * (1. - .75 * (1. - smoothstep(.215, .25, vUv.y)));      // depth-of-field softness (screen px); the small line keeps its edge
  aa = max(aa, soft * length(fwidth(p0)) * .707);
  vec2 p = p0;
  float cover, side = 0.;
  float tl = length(uTilt);
  if (tl < .001) {
    cover = sdAt(p0);
  } else {
    // ray march the extruded solid. The front face plane stays put, so the front view is the vector itself.
    float top = WALL + BEVEL, z = top, prevZ = top, best = -1e4;
    bool hit = false;
    for (int i = 0; i <= 22; i++) {
      z = top * (1. - float(i) / 22.);
      vec2 q = p0 + uTilt * (top - z);
      float sd = sdAt(q);
      best = max(best, sd);
      if (sd > 0. && z <= WALL + hAt(q) * BEVEL) { hit = true; p = q; break; }
      prevZ = z;
    }
    if (!hit) { cover = max(sdAt(p0), min(best, -.3 * aa)); p = p0; }
    else {
      float lo = z, hi = prevZ;
      for (int i = 0; i < 4; i++) { float m = .5 * (lo + hi); vec2 q = p0 + uTilt * (top - m); if (sdAt(q) > 0. && m <= WALL + hAt(q) * BEVEL) { lo = m; p = q; } else hi = m; }
      cover = max(sdAt(p0), min(best, aa));
      side = 1. - smoothstep(-5., 0., lo - (WALL + hAt(p) * BEVEL));   // entered below the rounded top = side wall
      side *= 1. - smoothstep(1., 4., sdAt(p0));
    }
  }
  float alpha = smoothstep(-aa, aa, cover);

  // surface normal
  float e = max(2.0, aa * 2.);
  e = max(e, soft * length(fwidth(p0)) * 1.6);
  float hx = surf(p + vec2(e, 0.)) - surf(p - vec2(e, 0.));
  float hy = surf(p + vec2(0., e)) - surf(p - vec2(0., e));
  vec3 n = normalize(vec3(-hx / (2. * e) * 1.45, -hy / (2. * e) * 1.45, 1.));
  if (side > 0.) {
    vec2 g = vec2(sdAt(p + vec2(3., 0.)) - sdAt(p - vec2(3., 0.)), sdAt(p + vec2(0., 3.)) - sdAt(p - vec2(0., 3.)));
    n = normalize(mix(n, vec3(-g / max(length(g), 1e-3), .35), side));
  }
  vec3 r = vec3(2. * n.z * n.xy, 2. * n.z * n.z - 1.);
  r.y += (p.y / uSize.y - .5) * .55;                       // a flat face still sweeps the room top to bottom
  r.x += (p.x / uSize.x - .5) * .9;
  r = normalize(r);
  vec3 env = toLin(envAt(r));
  vec3 col = env * 1.3 + pow(env, vec3(2.5)) * .9;
  col *= vec3(.9, .95, 1.03);                                    // cool silver
  float fres = pow(1. - clamp(n.z, 0., 1.), 3.);
  col += fres * toLin(vec3(.75, .76, .8)) * .35;
  col += (1. - smoothstep(0., 3.5, max(cover, 0.))) * vec3(.16, .17, .2);     // a fine bright lip keeps thin strokes legible
  float sm = uSmall * (1. - smoothstep(.215, .25, p.y / uSize.y));        // the small 'Syndicate' line
  col += uFlat * vec3(.22, .23, .25);                                        // header size: lift towards silver
  col = mix(col, toLin(vec3(.92, .91, .88)) * (.75 + .5 * env), sm);        // bone-chrome, so the hairlines stay readable
  col *= uLight * (1. - side * .45);

  // intro pour: liquid metal runs along each letter from its foot; the empty letter waits as a faint mould, so no shape is ever broken
  float mould = 1.;
  if (uFill < 1.) {
    float f = flowAt(p0), level = uFill * 1.07;
    float pool = (1. - smoothstep(level - .012, level + .012, f)) * step(.0005, uFill);
    float rim = 1. - smoothstep(0., 2.5 * aa, max(cover, 0.));
    col = mix(vec3(.16, .17, .2) * (.6 + rim), col, pool);
    col += exp(-pow((f - level + .012) / .014, 2.)) * pool * vec3(.9, .93, 1.);                // bright meniscus
    mould = mix(.2 + .45 * rim, 1., pool);
  }
  alpha *= mould;

  col = col / (1. + col * .18);                                             // soft highlight shoulder, no hard clip
  col = mix(col, toLin(uHaze), uHazeK * (1. - .7 * sm));
  float a = alpha * uOpacity;
  float glow = exp(min(cover, 0.) / 9.) * (1. - alpha) * uGlow * uOpacity;
  vec3 premul = col * a + toLin(uHaze + .25) * glow;
  float shade = exp(min(cover, 0.) / 8.) * (1. - a) * uOpacity * (uShadow + sm * .45);   // alpha only: a soft dark surround
  if (a < .003 && glow < .002 && shade < .004) discard;
  if (uLinear > .5) gl_FragColor = vec4(premul, a + shade);
  else gl_FragColor = vec4(pow(clamp(col, 0., 1.), vec3(1. / 2.2)) * a, a);
}`;

/* =================================================== assets =================================================== */
let metaP = null, envP = null;
const texP = {};
const loader = new THREE.TextureLoader();
const load = (url) => new Promise((ok, no) => loader.load(url, ok, undefined, () => no(new Error('load ' + url))));
const meta = () => metaP || (metaP = fetch(BASE + 'liquid_meta.json').then((r) => r.json()));
const envTex = () => envP || (envP = load(BASE + 'liquid_env.jpg').then((t) => {
  t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}));
const artTex = (art) => texP[art] || (texP[art] = load(`${BASE}liquid_${art}.png`).then((t) => {
  t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}));

async function material(art, { linear = false, blending = false } = {}) {
  const [m, env, tex, flowT] = await Promise.all([meta(), envTex(), artTex(art), art === 'lockup' ? artTex('lockup_flow') : artTex(art)]);
  const U = {
    uTex: { value: tex }, uEnv: { value: env }, uFlowTex: { value: flowT }, uSoftPx: { value: 0 }, uSize: { value: new THREE.Vector2(m[art].w, m[art].h) }, uSdfR: { value: m[art].sdfR },
    uPhase: { value: new THREE.Vector2(1, 0) }, uTilt: { value: new THREE.Vector2() }, uRip: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    uFlow: { value: 1 }, uLight: { value: 1 }, uRipple: { value: 0 }, uFill: { value: 1 }, uAgit: { value: 0 }, uPourT: { value: 0 },
    uLinear: { value: linear ? 1 : 0 }, uOpacity: { value: 1 }, uHaze: { value: new THREE.Color(0.35, 0.05, 0.05) }, uHazeK: { value: 0 }, uGlow: { value: 0 }, uFlat: { value: 0 }, uSmall: { value: art === 'lockup' ? 0.7 : 0 }, uShadow: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: blending,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  return { mat, U, meta: m[art], tex };
}
const setRipples = (U, ripples, t) => { const a = ripples.uniform(t); U.uRip.value.forEach((v, i) => v.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3])); };
const clock = () => (S.time != null ? S.time : performance.now() / 1000);    // S.time: test hook (deterministic frames)
const beat = () => beatGain({ norm: window.SURGE_BEAT ? SURGE_BEAT.norm : 0, calm: calm(), reduced: reducedMQ.matches });
const webgl = (() => { let v = null; return () => { if (v === null) { try { v = !!document.createElement('canvas').getContext('webgl2'); } catch (e) { v = false; } } return v; }; })();

/* =================================================== DOM placements: one shared renderer =================================================== */
let shared = null, raf = 0;
function sharedGL() {
  if (shared) return shared;
  const renderer = new THREE.WebGLRenderer({ alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  shared = { renderer, scene, cam, quad, w: 0, h: 0 };
  return shared;
}
function draw(view, t) {
  const g = sharedGL(), cv = view.canvas, r = view.box.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2) * (view.role === 'header' ? 1.5 : 1);
  const w = Math.min(1600, Math.round(r.width * view.sx * dpr)), h = Math.min(1000, Math.round(r.height * view.sy * dpr));
  if (w < 4 || h < 4) return false;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  if (w > g.w || h > g.h) { g.w = Math.max(w, g.w); g.h = Math.max(h, g.h); g.renderer.setSize(g.w, g.h, false); }
  const U = view.m.U, still = view.mode === 'still', b = still ? beatGain({}) : beat();
  const ph = loopPhase(still ? 1.3 : t); U.uPhase.value.set(ph[0], ph[1]);
  U.uFlow.value = b.flow * (view.role === 'header' ? 1.5 : 1); U.uLight.value = b.light; U.uRipple.value = b.ripple;
  U.uFlat.value = view.role === 'header' ? 0.7 : 0; U.uSmall.value = view.art === 'lockup' ? clamp(1.05 - view.el.clientWidth / 640, 0.15, 0.6) : 0;
  U.uTilt.value.set(view.tilt.x, view.tilt.y);
  setRipples(U, view.ripples, t);
  if (view.pour) {
    const s = pourState(view.load, view.fullAt ? t - view.fullAt : 0);
    U.uFill.value = s.fill >= 0.999 ? 1 : s.fill; U.uAgit.value = still ? 0 : s.agitation; U.uPourT.value = t - view.born;
  }
  g.quad.material = view.m.mat;
  g.renderer.setViewport(0, 0, w, h); g.renderer.setScissor(0, 0, w, h); g.renderer.setScissorTest(true);
  g.renderer.clear(); g.renderer.render(g.scene, g.cam);
  view.ctx.clearRect(0, 0, w, h); view.ctx.drawImage(g.renderer.domElement, 0, g.h - h, w, h, 0, 0, w, h);
  if (!view.shown) { view.shown = true; view.el.classList.add('lq-on'); }
  view.frames++;
  return true;
}
function loop(now) {
  raf = requestAnimationFrame(loop);
  if (document.hidden || S.hold) return;
  const t = clock();
  for (const v of S.views) {
    if (!v.canvas || !v.visible || !v.el.isConnected) continue;
    if (v.el.closest('.veil.off') && now - (v.offAt || (v.offAt = now)) > 1800) continue;
    if (v.mode === 'still' && v.shown && !v.dirty && !v.pour) continue;
    if (v.role === 'header' && v.shown && (v.tick = !v.tick)) continue;       // header: half rate
    if (v.pour) {
      const k = v.external != null ? v.external : (t - v.born) / 0.9;
      v.load = Math.max(v.load, clamp(k)); if (v.load >= 1 && !v.fullAt) v.fullAt = t;
    }
    // a slow tilt toward the pointer: shows the side walls, never on the header
    if (v.role === 'hero' && v.mode === 'live') { v.tilt.x += (v.aim.x - v.tilt.x) * 0.05; v.tilt.y += (v.aim.y - v.tilt.y) * 0.05; }
    if (draw(v, t)) v.dirty = false;
  }
  S.frames++;
}

/** Put the live chrome over a placeholder `<el data-liquid="lockup|wordmark"><img></el>`. */
export async function mountLogo(el, opts = {}) {
  if (el.__lq) return el.__lq;
  const art = opts.art || el.dataset.liquid || 'lockup', role = opts.role || el.dataset.lqRole || 'hero';
  if (role === 'hero' && getComputedStyle(el).display === 'none') return { el, role, mode: 'hidden', canvas: null };
  let mode = pickMode({ width: innerWidth, webgl: webgl(), reduced: reducedMQ.matches || Q.has('still'), live: Q.has('lqlive') || role === 'loader' });
  const view = el.__lq = { el, art, role, mode, canvas: null, visible: true, shown: false, dirty: true, frames: 0, pour: role === 'loader' && mode === 'live', load: 0, external: null, fullAt: 0, born: clock(), tilt: { x: 0, y: 0 }, aim: { x: 0, y: -0.045 }, ripples: createRipples(), setLoad(k) { view.external = clamp(k); } };
  S.views.push(view); S.mode = S.mode || mode;
  if (mode === 'image') return view;
  if (mode === 'loop') {
    const img = new Image(); img.alt = ''; img.className = 'lq-media'; img.onload = () => { el.classList.add('lq-on'); view.shown = true; };
    img.onerror = () => { img.remove(); view.mode = 'image'; };
    img.src = `${BASE}liquid_${art}_loop.webp`; el.appendChild(img);
    return view;
  }
  try {
    view.m = await material(art);
  } catch (e) { S.errors.push(String(e)); view.mode = 'image'; return view; }
  const cv = document.createElement('canvas'); cv.className = 'lq-media'; cv.setAttribute('aria-hidden', 'true');
  view.canvas = cv; view.ctx = cv.getContext('2d'); view.box = el;
  const { w, h, pad } = view.m.meta;
  view.sx = w / (w - 2 * pad); view.sy = h / (h - 2 * pad);
  el.appendChild(cv);
  view.born = clock();
  new IntersectionObserver((es) => { view.visible = es[es.length - 1].isIntersecting; view.dirty = true; }).observe(el);
  if (!raf) raf = requestAnimationFrame(loop);
  return view;
}

/* =================================================== the truss sign (inside the stage scene) =================================================== */
/** Hang the chrome lockup in the truss of the landing stage. `stage` = buildStage() result; `state()` -> { bootT, still }. */
export async function attachTrussSign(stage, state = () => ({ bootT: 99, still: false })) {
  const m = await material('lockup', { linear: true, blending: true });
  const { U } = m, { w, h, pad } = m.meta;
  const art = signPlacement((w - 2 * pad) / (h - 2 * pad), innerWidth);
  U.uSmall.value = 1.25; U.uGlow.value = SIGN_LOOK.glow; U.uHazeK.value = SIGN_LOOK.haze; U.uShadow.value = SIGN_LOOK.shadow; U.uSoftPx.value = SIGN_LOOK.softPx; U.uHaze.value.set(0.42, 0.07, 0.07);
  const group = new THREE.Group(); group.name = 'liquid_truss_sign';
  group.position.set(art.x, art.y, art.z);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(art.w * w / (w - 2 * pad), art.h * h / (h - 2 * pad)), m.mat);
  mesh.name = 'liquid_sign'; mesh.renderOrder = SIGN_LOOK.renderOrder; mesh.frustumCulled = false; group.add(mesh);
  // two steel cables from the truss down to the first ink under them
  const img = m.tex.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const cg = c.getContext('2d', { willReadFrequently: true }); cg.drawImage(img, 0, 0);
  const inkTop = (fx) => { const x = Math.round(pad + fx * (w - 2 * pad)), col = cg.getImageData(x - 3, 0, 7, h).data; for (let y = 0; y < h; y++) for (let k = 0; k < 7; k++) if (col[(y * 7 + k) * 4 + 2] > 135) return y; return pad; };
  const trussY = (PHOTO.h / 2 - TRUSS_Y) / PHOTO.fpx * SIGN.depth;           // lower chord of the photo's truss
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x9a7f84, transparent: true, depthWrite: false });
  for (const fx of [0.2, 0.83]) {
    const yEnd = art.h / 2 * (h / (h - 2 * pad)) - (inkTop(fx) / h) * art.h * h / (h - 2 * pad) - 0.004;
    const len = trussY - art.y - yEnd;
    const cable = new THREE.Mesh(new THREE.PlaneGeometry(0.00135 * SIGN.depth, len), cableMat);
    cable.position.set((fx - 0.5) * art.w, yEnd + len / 2, -0.02); cable.renderOrder = SIGN_LOOK.renderOrder - 1; cable.frustumCulled = false; group.add(cable);
  }
  stage.root.add(group);
  stage.set.sign.forEach((o) => { o.material.visible = false; });           // the old flat red sign goes

  const ripples = createRipples(), eye = new THREE.Vector3(), corner = new THREE.Vector3();
  let camRef = null, lit = 1;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    camRef = camera;
    const s = state(), still = s.still || frozen(), t = clock();
    const b = still ? beatGain({}) : beat(), sway = swayAt(t, still);
    const ph = loopPhase(still ? 1.3 : t); U.uPhase.value.set(ph[0], ph[1]);
    group.scale.setScalar(signScale(innerWidth)); group.rotation.set(0, sway.y, sway.z); group.updateMatrixWorld(true);
    // view angle of this frame: the camera in the sign's own space, plus a little look-up (it hangs above the eye)
    mesh.worldToLocal(eye.copy(camera.position));
    U.uTilt.value.set(clamp(-eye.x / Math.max(eye.z, 0.1) * 0.6 - sway.y * 0.5, -0.3, 0.3), clamp(-eye.y / Math.max(eye.z, 0.1) * 0.6 + 0.16, -0.3, 0.3));
    lit = still ? 1 : smooth(3.6, 4.8, s.bootT);                              // fades up with the rig: one monotonic ramp, no flicker
    U.uOpacity.value = lit; cableMat.opacity = lit;
    U.uLight.value = 0.92 * b.light * (still ? 1 : 1 + 0.015 * Math.sin(t * 0.9));
    U.uFlow.value = b.flow; U.uRipple.value = b.ripple;
    setRipples(U, ripples, t);
  };
  const toScreen = (x, y) => { corner.set(x, y, 0); mesh.localToWorld(corner); corner.project(camRef); return [(corner.x + 1) / 2 * innerWidth, (1 - corner.y) / 2 * innerHeight]; };
  const screenRect = () => {
    if (!camRef) return null;
    const { width, height } = mesh.geometry.parameters;
    const a = toScreen(-width / 2, height / 2), z = toScreen(width / 2, -height / 2);
    return { left: a[0], top: a[1], width: z[0] - a[0], height: z[1] - a[1] };
  };
  const pointer = (x, y) => {
    if (frozen()) return;
    const r = screenRect(); if (!r) return;
    const [u, v] = rectUv(x, y, r);
    if (u > -0.4 && u < 1.4 && v > -0.7 && v < 1.7) ripples.add(u, v, clock());
  };
  addEventListener('pointermove', (e) => pointer(e.clientX, e.clientY), { passive: true });
  S.sign = { group, mesh, U, ripples, screenRect, pointer, get lit() { return lit; }, art };
  return S.sign;
}

/* =================================================== page wiring =================================================== */
const CSS = `
[data-liquid]{position:relative;display:inline-block;line-height:0}
[data-liquid] .lq-media{position:absolute;left:var(--lq-x,-4.48%);top:var(--lq-y);width:var(--lq-w,108.96%);height:var(--lq-h);max-width:none;pointer-events:none}
[data-liquid="lockup"]{--lq-y:-9.91%;--lq-h:119.82%}
[data-liquid="wordmark"]{--lq-y:-12.17%;--lq-h:124.34%}
[data-liquid].lq-on>img:not(.lq-media){visibility:hidden}
[data-lq-role=hero]{display:block;width:min(344px,24vw,42vh);margin:0 0 22px;filter:drop-shadow(0 6px 22px rgba(0,0,0,.85))}
[data-lq-role=hero]>img:not(.lq-media){width:100%;height:auto}
.wm-wrap [data-liquid]{filter:drop-shadow(0 0 8px rgba(0,0,0,.9))}
.veil [data-liquid]{width:min(420px,70vw);margin-bottom:14px}
.veil [data-liquid]>img:not(.lq-media){width:100%;height:auto;opacity:0}
.veil.off{transition:opacity .7s ease .75s}
.has-liquid .copy h1{font-size:clamp(34px,3.5vw,64px)}
@media (max-width:860px){
  [data-lq-role=hero]{display:none}                          /* one big logo on a phone: the sign in the truss */
  .has-liquid .copy h1{font-size:clamp(36px,11vw,56px)}
}
@media (max-width:600px){
  .has-liquid .x-hud{max-width:72vw}                          /* ROOM ENERGY stays on one line */
  .has-liquid .copy{bottom:136px}
  .has-liquid .copy .body{display:none}                       /* the line is on the shop page; here it sat under the head-tracking box */
  .has-liquid .copy .kick{margin-bottom:10px}
  .has-liquid .copy .cta{margin-top:14px}
  .has-liquid .sw{padding:8px 10px;font-size:10px;line-height:1.35}
  .has-liquid .sw button{padding:5px 8px;margin:5px 6px 0 0}
  .has-liquid .sw .sw-status{margin-top:4px;font-size:9px}
  .has-liquid .hs-booth .hs-pill{transform:translate(-50%,calc(-50% - 8px))}
}
@media (max-width:600px) and (max-height:780px){.has-liquid .copy h1{font-size:34px}}
@media (min-width:861px) and (max-height:920px){.has-liquid .copy .b2{display:none}}
@media (min-width:861px) and (max-height:760px){
  [data-lq-role=hero]{width:min(300px,26vw);margin-bottom:10px}
  .has-liquid .copy .kick{margin-bottom:10px}
  .has-liquid .copy .body{margin-top:12px}
  .has-liquid .copy .cta{margin-top:16px}
}
`;
function addCSS() {
  if (document.getElementById('lq-css')) return;
  const s = document.createElement('style'); s.id = 'lq-css'; s.textContent = CSS; document.head.appendChild(s);
}

export function auto() {
  addCSS();
  if (document.querySelector('[data-lq-role=hero]')) document.documentElement.classList.add('has-liquid');
  const els = [...document.querySelectorAll('[data-liquid]')];
  const jobs = els.map((el) => mountLogo(el).then((v) => {
    const veil = el.closest('.veil');
    if (veil && v.pour) new MutationObserver(() => { const p = parseFloat(veil.style.getPropertyValue('--p')); if (p >= 1) v.external = null; }).observe(veil, { attributes: true, attributeFilter: ['style'] });
    return v;
  }));

  let last = null;
  addEventListener('pointermove', (e) => {
    last = e;
    if (frozen()) return;
    for (const v of S.views) {
      if (!v.canvas || !v.visible || v.role === 'loader') continue;
      const [u, w] = rectUv(e.clientX, e.clientY, v.el.getBoundingClientRect());
      if (u > -0.35 && u < 1.35 && w > -0.6 && w < 1.6) v.ripples.add(u, w, clock());
      v.aim.x = clamp((e.clientX / innerWidth - 0.5) * -0.14, -0.06, 0.06);
      v.aim.y = clamp((e.clientY / innerHeight - 0.5) * 0.09 - 0.045, -0.08, 0);   // side walls stay ~1 px: letterforms read exact
    }
  }, { passive: true });
  reducedMQ.addEventListener('change', () => S.views.forEach((v) => { v.dirty = true; }));

  // landing page: hang the sign once the stage exists (?sign=0 or ?set=none leaves the photo untouched for match tests)
  const L = window.__LANDING;
  if (L && Q.get('sign') !== '0' && Q.get('set') !== 'none') {
    const wait = setInterval(() => {
      if (L.fallback) { clearInterval(wait); return; }
      const stage = L.ready && L.stage && L.stage(); if (!stage) return;
      clearInterval(wait);
      attachTrussSign(stage, () => ({ bootT: L.boot.t, still: Q.has('still') || reducedMQ.matches || calm() })).catch((e) => { S.errors.push('sign: ' + e); console.warn('[liquid] sign skipped', e); });
    }, 100);
  }
  return Promise.all(jobs);
}
if (!Q.has('lqmanual')) auto();
