// SURGE stage hero v2 (task 71). The reference club-stage photo as ONE continuous depth mesh (Depth Anything V2 Small, edge-aware, baked to
// assets/stage/depth/grid.bin by _render/stage_depth*.py) over a people-free shell, merged with a subset of the photo-matched 3D set
// (assets/3d/stage.glb: LED-bar faces) in the SAME camera: everything lives in "photo space" (metres from the matched photo camera) under one root
// that stage-core maps to the head-tracked window. No cut-out cards: nothing is ever sliced away, depth edges that stretch fade to the shell.
// Motion: sweeping beams, drifting haze, crowd micro-motion by depth (1-3 px), the DJ's arm sway, red bars/beams on the shared beat bus.
// The mesh writes depth, so beams and the 3D set are occluded by the people in front of them. (v1 card version: stage_v1_cards.js.bak)
import * as THREE from '../3d/three.module.min.js';
import { GLTFLoader } from '../3d/GLTFLoader.js';
import { PHOTO, PAD, TAN_HALF_W, TAN_HALF_H, GLASS_PHOTO_M, windowGeometry, coverFor, layerFade, lightGains, stepLimit, decodeInvGrid, buildMesh, zAt } from './stage-core.js';
import { CODE, textColumns, glyph, scrollState, codeReveal, bootSchedule } from './extras-core.js';

// task 70: soft dark caps that sit on the photo's lit bars and lens glows until each one "switches on"
const CAP_FRAG = `uniform vec3 uColor; uniform float uA, uRound; varying vec2 vP;
void main(){ vec2 q = abs(vP - .5) * 2.; float e = uRound > .5 ? 1. - smoothstep(.25, .95, length(q)) : 1. - smoothstep(.72, 1., max(q.x, q.y));
  gl_FragColor = vec4(uColor, e * uA); }`;
// the photo's own bars and moving-head lenses (1600x900 px): centre x, y, width, height
export const BARS = [[125, 112, 80, 34], [375, 122, 90, 34], [652, 128, 80, 30], [1152, 152, 90, 34], [1416, 160, 80, 32]];
export const LENSES = [[500, 185, 84, 84], [772, 185, 88, 88], [1254, 213, 84, 84]];
const DJ_Z = 8.3;   // fitted depth of the DJ plane (m), where the arm sway is allowed
const LED_COLS = 29, LED_ROWS = 9, CELL = 6;

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const photoToSpace = (px, py, depth) => new THREE.Vector3((px - PHOTO.w / 2) / PHOTO.fpx * depth, -(py - PHOTO.h / 2) / PHOTO.fpx * depth, -depth);

// Task 71: ONE whole-photo depth mesh (every vertex at its own depth from Depth Anything V2 Small, edge-aware) textured with the photo itself, over a
// people-free shell. Vertices carry 1/z; a triangle that the head move would stretch more than ~1 px fades out (the shell shows) instead of smearing.
const MESH_VERT = `
attribute float aInv, aStr;
uniform float uT, uBobAmp, uStretchK;
varying vec2 vUv; varying float vZ, vFade;
void main(){
  float z = 1. / aInv;
  vec3 p = position;
  // crowd micro-motion by depth (px at 1600 wide): nearest heads 3, mid 1.6-2.4, DJ plane ~1, nothing beyond the back row; the phase travels across the crowd
  float amp = mix(3.0, 2.4, smoothstep(2.6, 4.2, z));
  amp = mix(amp, 1.6, smoothstep(4.2, 6.2, z)); amp = mix(amp, 1.0, smoothstep(6.2, 9.0, z)); amp = mix(amp, 0.0, smoothstep(9.0, 14.0, z));
  p.y += uBobAmp * amp / ${PHOTO.fpx.toFixed(2)} * z * sin(uT * 7.2 + z * 0.9 + uv.x * 9.0);   // 138 BPM / 2
  float px = aStr * uStretchK;                                  // on-screen smear of a depth-edge triangle, photo px
  float t = clamp((px - 0.7) / 2.3, 0., 1.);
  vFade = 1. - t * t * (3. - 2. * t);
  vUv = uv; vZ = z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const MESH_FRAG = `
uniform sampler2D uMap; uniform vec3 uExp; uniform float uRedGain, uRig, uCrowd, uDofK, uFocusInv, uAlpha;
uniform vec2 uArmC, uArmP; uniform float uArmR, uArmA;     // DJ arm: centre, shoulder pivot (uv), radius (px), angle (rad)
varying vec2 vUv; varying float vZ, vFade;
void main(){
  vec2 uv = vUv;
  if (uArmR > 0.) {
    float band = 1. - smoothstep(.8, 1.7, abs(vZ - uArmZ()));
    float w = band * (1. - smoothstep(uArmR * .55, uArmR, length((uv - uArmC) * vec2(${PHOTO.w.toFixed(1)}, ${PHOTO.h.toFixed(1)}))));
    float a = uArmA * w; vec2 d = (uv - uArmP) * vec2(${PHOTO.w.toFixed(1)}, ${PHOTO.h.toFixed(1)});
    d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d; uv = uArmP + d / vec2(${PHOTO.w.toFixed(1)}, ${PHOTO.h.toFixed(1)});
  }
  float bias = uDofK * abs(1. / max(vZ, .1) - uFocusInv);            // slight depth of field: mip bias grows with distance from the DJ plane
  vec3 c = texture2D(uMap, uv, bias).rgb;
  float crowd = 1. - smoothstep(9., 13., vZ);
  float idx = clamp((11. - vZ) / 1.9, 0., 5.);
  float cv = clamp(uCrowd * 1.4 - idx * .08, 0., 1.); cv = cv * cv * (3. - 2. * cv);
  float ex = mix(uRig, uRig * (.35 + .65 * cv), crowd);
  c *= uExp * ex; c.r *= uRedGain;
  gl_FragColor = vec4(c, vFade * uAlpha);
}`.replace('uArmZ()', DJ_Z.toFixed(2));
const SHELL_FRAG = `uniform sampler2D uMap; uniform vec3 uExp; uniform float uRedGain; varying vec2 vUv;
void main(){ vec3 c = texture2D(uMap, vUv).rgb * uExp; c.r *= uRedGain; gl_FragColor = vec4(c, 1.); }`;
const SHELL_VERT = `uniform float uPad; varying vec2 vUv; void main(){ vUv = (uv - .5) * uPad + .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

const BEAM_VERT = 'varying vec2 vP; void main(){ vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const BEAM_FRAG = `uniform vec3 uColor; uniform float uInt; varying vec2 vP;
void main(){ float x = abs(vP.x * 2. - 1.), t = vP.y;
  float a = pow(max(1. - x, 0.), 2.2) * smoothstep(0., .06, t) * pow(max(1. - t, 0.), 1.15) * uInt;   // max(): pow(negative) = NaN, which the bloom spread over the frame
  gl_FragColor = vec4(uColor * a, a); }`;
const HAZE_FRAG = `uniform float uT, uInt; uniform vec3 uColor; uniform vec2 uDrift; varying vec2 vP;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return .5 * vn(p) + .25 * vn(p * 2.03 + 7.) + .125 * vn(p * 4.1 + 3.); }
void main(){
  vec2 q = vP * vec2(3.2, 1.8) + uDrift * uT;
  float n = fbm(q + fbm(q * .7 + uT * .02) * 1.4);
  float edge = smoothstep(0., .15, vP.x) * smoothstep(1., .85, vP.x) * smoothstep(0., .2, vP.y) * smoothstep(1., .75, vP.y);
  float a = smoothstep(.38, .85, n) * edge * uInt;
  gl_FragColor = vec4(uColor * a, a); }`;

export async function buildStage({ base = 'assets/', eyeZ = 0.6, djFile = null, onProgress = () => {}, showSet = 'none', lod = null } = {}) {
  const root = new THREE.Group(); root.name = 'stage_root';
  const loader = new THREE.TextureLoader();
  const gmeta = await (await fetch(base + 'stage/depth/grid.json')).json();
  const gbin = new Uint16Array(await (await fetch(base + 'stage/depth/grid.bin')).arrayBuffer());
  const inv = decodeInvGrid(gbin, gmeta);
  const files = { photo: 'stage/mesh/photo.webp', shell: 'stage/mesh/shell.webp' };
  let done = 0;
  const tex = {};
  await Promise.all(Object.entries(files).map(([k, f]) => new Promise((ok, no) => loader.load(base + (k === 'photo' && djFile ? djFile : f), (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; tex[k] = t; onProgress(++done / (Object.keys(files).length + 1)); ok();
  }, undefined, no))));
  const meta = { layers: [], base_depth_m: 38, grid: gmeta };

  // ---- the shell: people-free backdrop far behind everything (depth 38 > the deepest mesh vertex, 36 m)
  const SHELL_D = 38;
  const shellU = { uMap: { value: tex.shell }, uExp: { value: new THREE.Vector3(1, 1, 1) }, uRedGain: { value: 1 }, uPad: { value: PAD } };
  const shell = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: shellU, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, depthWrite: true }));
  shell.name = 'shell'; shell.scale.set(2 * SHELL_D * TAN_HALF_W * PAD, 2 * SHELL_D * TAN_HALF_H * PAD, 1); shell.position.set(0, 0, -SHELL_D); shell.renderOrder = -2; shell.frustumCulled = false;
  root.add(shell);

  // ---- the whole-photo depth mesh
  const stride = lod || ((typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && innerWidth < 900) ? 2 : 1);
  const mg = buildMesh(inv, gmeta, stride);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mg.pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(mg.uv, 2));
  geo.setAttribute('aInv', new THREE.BufferAttribute(mg.aInv, 1)); geo.setAttribute('aStr', new THREE.BufferAttribute(mg.aStr, 1));
  geo.setIndex(new THREE.BufferAttribute(mg.idx, 1));
  const MU = {
    uMap: { value: tex.photo }, uExp: { value: new THREE.Vector3(1, 1, 1) }, uRedGain: { value: 1 }, uRig: { value: 1 }, uCrowd: { value: 1 }, uAlpha: { value: 1 },
    uT: { value: 0 }, uBobAmp: { value: 0 }, uStretchK: { value: 0 }, uDofK: { value: 3.5 }, uFocusInv: { value: 1 / DJ_Z },
    uArmC: { value: new THREE.Vector2(760 / PHOTO.w, 1 - 372 / PHOTO.h) }, uArmP: { value: new THREE.Vector2(772 / PHOTO.w, 1 - 436 / PHOTO.h) }, uArmR: { value: 95 }, uArmA: { value: 0 },
  };
  const meshMat = new THREE.ShaderMaterial({ uniforms: MU, vertexShader: MESH_VERT, fragmentShader: MESH_FRAG, transparent: true, depthWrite: true, depthTest: true });
  const mesh = new THREE.Mesh(geo, meshMat); mesh.name = 'depth_mesh'; mesh.renderOrder = -1; mesh.frustumCulled = false;
  root.add(mesh);
  const cards = [{ name: 'depth_mesh', mesh, U: MU, role: 'mesh' }, { name: 'shell', mesh: shell, U: shellU, role: 'shell' }];
  const byName = {};
  const depthOf = (n) => (n === 'shell' ? SHELL_D : DJ_Z);
  /** depth (photo metres) of the mesh surface at a photo pixel: decals, beams' lenses, hotspots sit ON the surface, so they ride the parallax with it */
  const surfaceZ = (px, py) => zAt(inv, gmeta, px, py);

  /* ------------ 3D set (same matched camera): the glb's own camera node defines the photo space ------------ */
  const set = { sign: [], bars: [], root: null };
  let glbOk = false, glbNote = '';
  try {
    const res = await fetch(base + '3d/stage.glb'); if (!res.ok) throw new Error('stage.glb ' + res.status);
    const buf = await res.arrayBuffer();
    const gltf = await new Promise((ok, no) => new GLTFLoader().parse(buf, base + '3d/', ok, no));
    gltf.scene.updateMatrixWorld(true);
    const cam = gltf.scene.getObjectByName('stage_cam') || (gltf.cameras && gltf.cameras[0]);
    const inv = new THREE.Matrix4();
    if (cam) { cam.updateWorldMatrix(true, false); inv.copy(cam.matrixWorld).invert(); }
    const g = gltf.scene; g.matrixAutoUpdate = false; g.matrix.copy(inv); g.matrixWorldNeedsUpdate = true;
    set.root = g;
    const sel = [];
    g.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.name;
      o.frustumCulled = false;
      const emi = (o.material && o.material.emissive) ? o.material.emissive.clone() : new THREE.Color(1, 1, 1);
      if (/^sign_surge_(tubes|backing|hangers)/.test(n)) {
        if (/tubes/.test(n)) { const m = new THREE.MeshBasicMaterial({ color: emi.clone().multiplyScalar(0.55) }); m.userData.base = m.color.clone(); o.material = m; set.sign.push(o); o.visible = showSet !== 'none'; }
        else { o.material = new THREE.MeshBasicMaterial({ color: 0x050203 }); o.visible = showSet === 'all'; }   // no black backing slab over the photo
        sel.push(o);
      } else if (/^ledbar_\d_face$/.test(n)) {
        const m = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        o.material = m; set.bars.push(o); sel.push(o); o.renderOrder = 4.5;
      } else { o.visible = showSet === 'all'; }
    });
    // meshes under g inherit the matrix chain; the glb's world coords are Blender-converted Y-up, camera node maps them to photo space
    root.add(g); glbOk = true;
  } catch (e) { glbNote = String(e); console.warn('[stage] glb skipped', e); }

  /* ------------ sweeping beams (depth 11.2: behind every person layer, in front of the truss) ------------ */
  const beams = [];
  const heads = [[500, 190, 0xdfe6ff, 0.9], [772, 190, 0xffffff, 1.0], [1254, 218, 0xe8ecff, 0.9]];   // lit lens centres in the photo
  const BEAM_D = 17.5;      // task 71: between the back row (fitted ~14.8 m) and the truss / lenses (~18.7 m)
  heads.forEach(([px, py, col, k], i) => {
    for (let b = 0; b < 3; b++) {
      const geo = new THREE.PlaneGeometry(1, 1, 1, 1); geo.translate(0, -0.5, 0);   // apex at origin, opens along -y
      const mat = new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(col) }, uInt: { value: 0 } }, vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const m = new THREE.Mesh(geo, mat); const a = photoToSpace(px, py, BEAM_D);
      m.position.set(a.x, a.y, a.z); m.renderOrder = 100 + i; m.frustumCulled = false;
      const len = 3.2 + 0.8 * b, wid = 0.55 + 0.25 * b;
      m.scale.set(wid, len, 1);
      m.userData = { base: k * (0.052 - 0.01 * b), head: i, ang0: (i === 1 ? 0 : (i === 0 ? 0.16 : -0.16)) + (b - 1) * 0.12, sweep: 0.09 + 0.02 * b, ph: i * 2.1 + b * 0.9, hz: 0.11 + 0.03 * i };
      root.add(m); beams.push(m);
    }
  });
  /* ------------ drifting smoke planes ------------ */
  const haze = [];
  [[16, 0xb0261f, 0.07, [0.006, 0.002]], [10.4, 0x9a2018, 0.06, [-0.009, 0.001]], [8.2, 0x6e1713, 0.05, [0.011, -0.001]]].forEach(([d, col, k, drift], i) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uInt: { value: 0 }, uColor: { value: new THREE.Color(col) }, uDrift: { value: new THREE.Vector2(...drift) } }, vertexShader: BEAM_VERT, fragmentShader: HAZE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(geo, mat); m.scale.set(2 * d * TAN_HALF_W * PAD, 2 * d * TAN_HALF_H * PAD * 0.8, 1); m.position.set(0, -d * 0.03, -d); m.renderOrder = 50 + i; m.frustumCulled = false;
    m.userData.k = k; root.add(m); haze.push(m);
  });

  /* ------------ task 70: lights-up caps, stencil on the flight case, dot-matrix text in two LED bars ------------ */
  const place = (m, px, py, w, h, depth) => { const p = photoToSpace(px, py, depth); m.position.set(p.x, p.y, p.z); m.scale.set(w / PHOTO.fpx * depth, h / PHOTO.fpx * depth, 1); m.frustumCulled = false; };
  const capGeo = new THREE.PlaneGeometry(1, 1);
  const makeCap = (px, py, w, h, color, round, order) => {
    const mat = new THREE.ShaderMaterial({ uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: 1 }, uRound: { value: round ? 1 : 0 } }, vertexShader: BEAM_VERT, fragmentShader: CAP_FRAG, transparent: true, depthWrite: false, depthTest: false });
    const m = new THREE.Mesh(capGeo, mat); place(m, px, py, w, h, surfaceZ(px, py)); m.renderOrder = order; root.add(m); return m;
  };
  const barCaps = BARS.map(([x, y, w, h]) => makeCap(x, y, w, h, 0x15040a, false, 2.5));
  const lensCaps = LENSES.map(([x, y, w, h]) => makeCap(x, y, w, h, 0x1c0a0d, true, 2.5));

  const STENCIL = { px: 780, py: 588, w: 112, h: 20, depth: surfaceZ(780, 588) };
  const stencilCv = document.createElement('canvas'); stencilCv.width = 512; stencilCv.height = 96;
  { // paint stencil text with bridges (gaps) like spray through a cut mask
    const g = stencilCv.getContext('2d'); g.clearRect(0, 0, 512, 96);
    g.fillStyle = '#ece4d6'; g.font = '700 74px Michroma, "Courier New", monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
    if (g.letterSpacing !== undefined) g.letterSpacing = '4px';
    g.fillText(CODE, 256, 52);
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (let x = 14; x < 512; x += 31) g.fillRect(x, 0, 2, 96);      // vertical bridges
    for (let i = 0; i < 90; i++) g.fillRect(Math.random() * 512, Math.random() * 96, 2 + Math.random() * 3, 1 + Math.random() * 2);   // worn paint
  }
  const stencilTex = new THREE.CanvasTexture(stencilCv); stencilTex.colorSpace = THREE.SRGBColorSpace; stencilTex.anisotropy = 4;
  const stencilMat = new THREE.MeshBasicMaterial({ map: stencilTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, color: 0xf0c8bc });
  const stencil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), stencilMat); place(stencil, STENCIL.px, STENCIL.py, STENCIL.w, STENCIL.h, STENCIL.depth); stencil.renderOrder = 6.5; root.add(stencil);

  const led = [1, 3].map((bi) => {          // slot 0 = bar 2 (member handle), slot 1 = bar 4 (the code, once)
    const cv = document.createElement('canvas'); cv.width = LED_COLS * CELL; cv.height = LED_ROWS * CELL;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0, depthTest: false });   // a dark LED panel with lit dots (additive text vanished on the white-hot tubes)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); const [x, y, w, h] = BARS[bi]; place(m, x, y, w, h, surfaceZ(x, y)); m.renderOrder = 2.6; m.visible = false; root.add(m);
    return { bar: bi, cv, g: cv.getContext('2d'), tex, mesh: m, msg: null };
  });
  /** scroll `text` once across LED slot `slot`; t0 in seconds on the same clock as update({now}) */
  function ledShow(slot, text, t0) { led[slot].msg = { cols: textColumns(text), t0, text }; led[slot].done = false; }
  function drawLed(s, t, on) {
    const msg = s.msg; if (!msg || !(on > 0.5)) { s.mesh.visible = false; return; }
    const st = scrollState(msg.cols, LED_COLS, t - msg.t0);
    if (st.done) { s.mesh.visible = false; s.msg = null; s.done = true; return; }
    const g = s.g; g.fillStyle = '#12040a'; g.fillRect(0, 0, s.cv.width, s.cv.height);
    const x0 = Math.round(st.offset);
    for (let c = 0; c < LED_COLS; c++) {
      const col = msg.cols[c - x0];
      for (let r = 0; r < 7; r++) { const lit = col && (col >> r & 1); g.fillStyle = lit ? '#ff7060' : '#2b0a10'; g.fillRect(c * CELL + 1, (r + 1) * CELL + 1, CELL - 2, CELL - 2); }
    }
    s.mesh.material.opacity = Math.min(1, (t - msg.t0) / 0.35, Math.max(0, (st.offset + msg.cols.length) / 8));   // eased on and off: a small panel, no flash
    s.tex.needsUpdate = true; s.mesh.visible = s.mesh.material.opacity > 0.01;
  }

  const geom = windowGeometry(eyeZ);
  root.scale.set(geom.s, geom.s, geom.s); root.position.set(0, 0, eyeZ);
  const gains = { bars: 1, beams: 1, wash: 1, sign: 1 };

  const DEF_EX = { night: { beams: 1, haze: 1 }, weather: { haze: 1, tint: [1, 1, 1], driftPx: 0, driftHz: 0, phase: 0 }, aim: 0, fly: 0, energy: 0, setLevel: 0, hx: 0, codeReveal: null };
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  function update({ now = 0, dt = 0.016, dolly = 0, level = 0, still = false, bootT = 99, aspect = 16 / 9, photo = false, extras = null, eye = null }) {
    const X = { ...DEF_EX, ...(extras || {}) };
    eye = eye || { x: 0, y: 0, z: eyeZ };
    const boot = bootSchedule(bootT, still), tint = X.weather.tint;
    const cover = coverFor(aspect);
    root.scale.set(geom.s * cover, geom.s * cover, geom.s);
    const t = still ? 0 : now / 1000;
    // slight lens drift (room weather, <= 2 px) and the fly-in's lean toward the DJ's shoulder
    const dpx = still ? 0 : Math.sin(t * Math.PI * 2 * X.weather.driftHz + X.weather.phase) * X.weather.driftPx * 0.5, mpp = geom.W / PHOTO.w * cover;
    root.position.set(dpx * mpp - X.fly * 0.045, still ? 0 : Math.cos(t * Math.PI * 2 * X.weather.driftHz * 0.7 + X.weather.phase) * X.weather.driftPx * 0.25 * mpp, eyeZ);
    const g = lightGains(level, still);
    for (const k of Object.keys(gains)) gains[k] = stepLimit(gains[k], g[k], 0.05);   // per-frame cap on top of the bus (belt and braces)
    // lights-up: bars, then beams, switch on one by one (monotonic ramps, no dips); exposure follows the rig; the crowd fades up last
    const rigProg = (boot.bars.reduce((s, v) => s + v, 0) + boot.beams.reduce((s, v) => s + v, 0)) / 8;
    const rig = still ? 1 : 0.14 + 0.86 * rigProg;
    barCaps.forEach((m, i) => { const a = 1 - boot.bars[i]; m.material.uniforms.uA.value = a; m.visible = a > 0.004 && !photo; });
    lensCaps.forEach((m, i) => { const a = 1 - boot.beams[i]; m.material.uniforms.uA.value = a; m.visible = a > 0.004 && !photo; });
    // the depth mesh + shell: exposure follows the rig (crowd fades up per depth in the shader), light colour from the room weather
    const eyeOff = Math.hypot(eye.x || 0, eye.y || 0, (eye.z || eyeZ) - eyeZ);
    MU.uRig.value = rig; MU.uCrowd.value = still ? 1 : boot.crowd; MU.uExp.value.set(tint[0], tint[1], tint[2]);
    MU.uRedGain.value = gains.wash; MU.uT.value = t;
    MU.uStretchK.value = still ? 0 : eyeOff / eyeZ * PHOTO.fpx * GLASS_PHOTO_M;     // px per unit of 1/z jump: depth-edge triangles fade when this smear exceeds ~1 px
    MU.uBobAmp.value = still ? 0 : (0.85 + 0.15 * clamp(level));
    MU.uArmA.value = still ? 0 : 0.05 * Math.sin(t * 1.9) + 0.02 * Math.sin(t * 4.1);   // ~3 deg: the DJ's arm sways
    shellU.uExp.value.set(rig * tint[0], rig * tint[1], rig * tint[2]); shellU.uRedGain.value = gains.wash;
    // beams: slow sweep, red/white fans follow the bus; hidden once the glass has passed their depth
    const bf = layerFade(BEAM_D, dolly, eyeZ) * (still ? 0 : 1);
    const lit = 1 + 0.35 * X.setLevel;      // the set's section energy lifts the rig a little (small, slow: no flash)
    for (const b of beams) {
      const u = b.userData, aimed = u.head === 1;
      const a = u.ang0 + (still ? 0 : u.sweep * Math.sin(t * Math.PI * 2 * u.hz + u.ph)) + (aimed ? X.aim : 0);
      b.rotation.z = a;
      b.material.uniforms.uInt.value = u.base * gains.beams * bf * (1 + level * 0.4) * boot.beams[u.head] * X.night.beams * lit * (aimed ? 1.5 : 1);
      b.visible = b.material.uniforms.uInt.value > 0.0004;
    }
    for (const h of haze) { const hf = still ? 0 : 1; h.material.uniforms.uT.value = t; h.material.uniforms.uInt.value = h.userData.k * hf * smooth(0.8, 3.4, bootT) * layerFade(-h.position.z, dolly, eyeZ) * X.night.haze * X.weather.haze; }
    // LED sign: flicker-on (three slow dips) once the rig is up, then steady; bars: beat pulse only (rest = the photo's own bars)
    for (const o of set.sign) { const k = still ? 1 : (bootT < 5 ? signStrike(bootT - 3.6) : 1); o.material.color.copy(o.material.userData.base).multiplyScalar(k * gains.sign); o.visible = showSet !== 'none' && !photo && k > 0.02; }   // unlit tubes would read as a black outline
    for (const o of set.bars) { o.material.opacity = still ? 0 : clamp((gains.bars - 1) * 0.5 * lit, 0, 0.45) * mean(boot.bars); o.visible = o.material.opacity > 0.004 && !photo; }
    // the code hunt: the stencil on the flight case reads only from part of the (tiny) head range; dot-matrix text in two LED bars
    const reveal = X.codeReveal == null ? codeReveal(X.hx) : X.codeReveal;
    // opacity law ^2.2: the final pass is sRGB-encoded, so a linear 4 % alpha would read as ~20 % grey; the stencil must be truly faint at the neutral view
    stencilMat.opacity = 0.9 * Math.pow(reveal, 2.2) * layerFade(STENCIL.depth, dolly, eyeZ); stencil.visible = stencilMat.opacity > 0.002 && !photo;
    stencilMat.color.setRGB(0.87 * rig * tint[0], 0.58 * rig * tint[1], 0.5 * rig * tint[2]);     // paint takes the room's exposure and light colour
    led.forEach((s, i) => drawLed(s, now / 1000, photo ? 0 : boot.bars[s.bar]));
    root.visible = !photo;
  }
  const STRIKE = [[0, 0], [0.18, 0.5], [0.3, 0.12], [0.55, 0.85], [0.7, 0.35], [0.95, 1]];
  function signStrike(t) { if (t <= 0) return 0; for (let i = 1; i < STRIKE.length; i++) if (t <= STRIKE[i][0]) { const [t0, v0] = STRIKE[i - 1], [t1, v1] = STRIKE[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); } return 1; }

  const stats = { cards: cards.length, textures: Object.keys(tex).length, glb: glbOk, glbNote, signMeshes: set.sign.length, barFaces: set.bars.length, beams: beams.length, haze: haze.length, gridVerts: mg.nxs * mg.nys, tris: mg.idx.length / 3, stride };
  /** a point of the 1600x900 photo at photo depth `depth`, in world (window) space: for DOM hotspots that follow the parallax */
  const _v = new THREE.Vector3();
  function worldPoint(px, py) { root.updateMatrixWorld(true); return root.localToWorld(_v.copy(photoToSpace(px, py, surfaceZ(px, py)))); }   // the surface depth, not a layer depth: hotspots ride the person
  Object.assign(stats, { barCaps: barCaps.length, lensCaps: lensCaps.length, ledSlots: led.length });
  return { root, update, stats, cards, set, beams, haze, gains, depthOf, meta, ledShow, worldPoint, surfaceZ, STENCIL, barCaps, lensCaps, led, mesh, shell };
}
