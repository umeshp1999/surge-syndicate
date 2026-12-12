// Live hero garment: the cloth-simulated SURGE × BAVA tank (Blender-sewn, pattern UVs, baked AO).
// Turns toward the cursor, drags to spin, travels from the hero into the "Details matter" frame,
// and its red kick light pulses with the 138 BPM toggle.
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
import { RoomEnvironment } from './RoomEnvironment.js';
import { SpinInput } from './spin-input.js';
import { HOTSPOTS, growthTarget, stepGrowth, heroScrollFrac, facing, createZoom, screenAnchor } from './cage-core.js';

const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const heroEl = $('#heroSpin'), detEl = $('#detVisual'), loadEl = $('#heroLoad');

const canvas = document.createElement('canvas');
canvas.className = 'stage3d'; canvas.setAttribute('aria-hidden', 'true');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { window.startHeroFallback && window.startHeroFallback(); throw e; }
document.body.append(canvas);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.16;
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20); camera.position.set(0, 0, 3);

// lighting: near-black stage, strong blue key, red kick from behind, warm copper bounce, soft front so the print reads
const L = (c, i, p) => { const l = new THREE.DirectionalLight(c, i); l.position.set(...p); scene.add(l); return l; };
L(0x3552ff, 0.4, [-2.0, 1.0, -2.2]);  // v4 (task 39): now only a hint for chrome/print sheen; the cotton rim is the shader term below   // v3: blue pushed further behind (v2 [-2.4,1,-.4] washed the left third of the face navy) -> mirrors the red rim
const RED_BASE = 0.4, RED_KICK = 2.0;   // v4 (task 39): was 4 + 14 kick, which flooded black cotton maroon at side angles
const red = L(0xe3141f, RED_BASE, [1.8, 0.8, -2.6]);
L(0xff9a6a, 0.55, [2.0, -0.6, 1.4]);
L(0xffffff, 0.75, [0.3, 2.6, 0.6]);
L(0xffffff, 0.4, [0.2, 0.1, 3.0]);   // v2: neutral front fill (was blue-white 0xdfe6ff) so the print stays neutral silver

const pivot = new THREE.Group(); scene.add(pivot);
const tl = new THREE.TextureLoader(); const mgr = new THREE.LoadingManager();
mgr.onProgress = (url, done, total) => { if (loadEl) loadEl.textContent = 'Loading ' + String(Math.round(done / total * 100)).padStart(3, '0') + '%';
  window.surgeProgress && window.surgeProgress(done / total, url, done, total); };   // feeds the boot intro counter (assets/fx/intro.js)
tl.manager = mgr;
const tex = (f, srgb) => { const t = tl.load(f); t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const V = 'thorn';
const color = tex(`assets/3d/tank_${V}_color.webp`, true), orm = tex(`assets/3d/tank_${V}_orm.webp`), nrm = tex(`assets/3d/tank_${V}_normal.webp`);
const outer = new THREE.MeshPhysicalMaterial({
  map: color, aoMap: orm, aoMapIntensity: 1, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
  normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9),
  sheen: 0.12, sheenRoughness: 0.9, sheenColor: new THREE.Color(0x0e0e0e), side: THREE.FrontSide,   // v2: neutral dark grey sheen (was blue-grey 0x2a2c33 -> read navy)
  // v3: neutral self-fill on the ink only. The colour map is ~#0b0b0c on cloth (emits ~nothing) and #d0d0d0 on the print,
  // so this acts like a white front fill on the print area: the blue/red rims stay on the black cotton, the silver stays silver.
  emissive: new THREE.Color(0xffffff), emissiveMap: color, emissiveIntensity: 0.16,
});
// v4 (task 39): coloured rims are a fresnel shader term, not directional light, so black cotton stays black at every yaw
// and red/blue appear only on the silhouette edge (red screen-right, blue screen-left). The kick drives uRimRed.
const rimU = { uRimRed: { value: 0.16 }, uRimBlue: { value: 0.12 } };
outer.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, rimU);
  sh.fragmentShader = 'uniform float uRimRed; uniform float uRimBlue;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
  { vec3 vN = normalize(normal); vec3 vV = normalize(vViewPosition);
    float fr = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 6.0);
    float cloth = 1.0 - clamp(dot(diffuseColor.rgb, vec3(0.3333)) * 6.0, 0.0, 1.0);   // cloth only, not the silver print
    outgoingLight += fr * cloth * (vec3(0.89, 0.08, 0.12) * uRimRed * smoothstep(-0.05, 0.5, vN.x)
                                 + vec3(0.2, 0.32, 1.0) * uRimBlue * smoothstep(-0.05, 0.5, -vN.x)); }
  #include <opaque_fragment>`);
};
const inner = new THREE.MeshStandardMaterial({ color: 0x070708, roughness: 0.95, aoMap: orm, side: THREE.BackSide });

// ---- Tech section: the same garment geometry split into 4 physical layers ----
// 0 blank (no print) · 1 white underbase (print mask) · 2 silver plastisol (print mask, metallic) · 3 chrome neck tag.
// The print mask is the colour texture itself (print is bright on near-black cloth), used as an alphaMap with alphaTest.
// Neck label: curved woven black tag, chrome rim, the official surge Syndicate lockup, lit by the scene's blue key / red kick.
function makeTag(h, envTex) {
  const W = 0.2 * h, H = 0.1 * h, bulge = 0.024 * h, rim = 0.011 * h;
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 384; const g = cv.getContext('2d');
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const paint = (img) => {
    g.fillStyle = '#0b0b0d'; g.fillRect(0, 0, 768, 384);
    for (let y = 0; y < 384; y += 3) { g.fillStyle = (y / 3) % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.35)'; g.fillRect(0, y, 768, 1.5); } // woven weft
    for (let x = 0; x < 768; x += 4) { g.fillStyle = 'rgba(255,255,255,.03)'; g.fillRect(x, 0, 1, 384); }
    g.setLineDash([10, 8]); g.strokeStyle = 'rgba(190,196,210,.55)'; g.lineWidth = 3; g.strokeRect(16, 16, 736, 352); g.setLineDash([]); // stitched border
    if (img) { const w = 500, hh = w * img.height / img.width; g.drawImage(img, (768 - w) / 2, 44, w, hh); }
    g.textAlign = 'center'; g.fillStyle = '#e3141f'; g.font = '600 30px monospace'; g.fillText('No. ___ / 40', 384, 328);
    map.needsUpdate = true;
  };
  paint(null);
  const im = new Image(); im.onload = () => paint(im); im.src = 'assets/brand/surge-lockup.svg';
  const bend = (geo, w, b) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const u = (2 * p.getX(i)) / w; p.setZ(i, b * (1 - u * u)); } geo.computeVertexNormals(); return geo; };
  const face = new THREE.Mesh(bend(new THREE.PlaneGeometry(W, H, 24, 1), W, bulge),
    new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0.15, envMap: envTex, envMapIntensity: 1.6, side: THREE.DoubleSide }));
  const frame = new THREE.Mesh(bend(new THREE.PlaneGeometry(W + 2 * rim, H + 2 * rim, 24, 1), W + 2 * rim, bulge), // chrome rim sits just behind the woven face
    new THREE.MeshStandardMaterial({ color: 0xaeb4c0, roughness: 0.22, metalness: 1, envMap: envTex, envMapIntensity: 3.2, side: THREE.DoubleSide }));
  frame.position.z = -0.0016 * h; face.position.z = 0.0008 * h;
  const grp = new THREE.Group(); grp.add(frame, face); grp.children.forEach((m) => { m.frustumCulled = false; });
  return grp;
}
const techPivot = new THREE.Group(); techPivot.visible = false; scene.add(techPivot);
const chromeMats = [];
const TECH = { layers: [], gap: 0, tagBase: new THREE.Vector3(), sep: [0, 0, 0, 0], k: 0, active: 0, built: false };
function buildTech(geo, h) {
  const lift = (m, off) => { // push the print shell outward along normals by a hair so it never z-fights the cloth
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normal * ${(off * h).toFixed(6)};`); };
    return m;
  };
  const mask = { alphaMap: color, alphaTest: 0.22, side: THREE.DoubleSide };
  const blankMat = new THREE.MeshPhysicalMaterial({ color: 0x040405, aoMap: orm, roughnessMap: orm, roughness: 1, metalness: 0, normalMap: nrm,
    normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.2, sheenRoughness: 0.8, sheenColor: new THREE.Color(0x111111), side: THREE.FrontSide });
  const underMat = lift(new THREE.MeshStandardMaterial({ ...mask, color: 0xf4f1ea, roughness: 0.85, metalness: 0, normalMap: nrm, normalScale: new THREE.Vector2(0.6, 0.6) }), 0.0012);
  const silverMat = lift(new THREE.MeshStandardMaterial({ ...mask, color: 0xd5d9e0, roughness: 0.24, metalness: 1, envMapIntensity: 5 }), 0.0024);
  const mk = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; };
  const blank = new THREE.Group(); blank.add(mk(geo, blankMat), mk(geo, inner));
  const under = mk(geo, underMat), silver = mk(geo, silverMat);
  const envTex = scene.environment;
  silverMat.envMap = envTex; silverMat.envMapIntensity = 6; // scene.environmentIntensity is 0.16 (hero); the metal layers need their own
  // faint ghost silhouettes so each exploded print layer reads as a full garment-shaped sheet
  const ghostMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const gU = mk(geo, ghostMat(0xffffff)), gS = mk(geo, ghostMat(0x9db4ff));
  under.add(gU); silver.add(gS); TECH.ghosts = [gU, gS];
  const tag = makeTag(h, envTex);
  tag.position.set(0, 0.40 * h, -0.07 * h); tag.rotation.set(0.1, 0, 0.04); // sewn inside the back neck: hidden when assembled
  // soft contact shadow the tag throws on the silver sheet beneath it
  const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d');
  const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.55, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.3 * h, 0.16 * h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, opacity: 0, depthWrite: false }));
  shadow.frustumCulled = false; shadow.renderOrder = 2; TECH.shadow = shadow; techPivot.add(shadow);
  chromeMats.length = 0; // beat bus modulates these (kick -> reflection intensity)
  for (const root of [silver, tag]) root.traverse((o) => { const ms = o.material ? [].concat(o.material) : []; for (const m of ms) if (m.metalness > 0.9 && m.envMapIntensity > 0) chromeMats.push({ mat: m, base: m.envMapIntensity }); });
  TECH.layers = [blank, under, silver, tag]; TECH.gap = 0.3 * h; TECH.tagBase.copy(tag.position); TECH.h = h;
  techPivot.add(...TECH.layers); TECH.built = true;
}
const TAG_XR = 0.85; // lean the tag back toward the neck so the view's yaw doesn't throw it off the garment
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function techProgress() {
  const el = $('#tech'); if (!el) return 1;
  if (innerWidth <= 820 || reduce) return 1;
  const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
}
const frameLog = []; let techShown = false;
function techPass(dt) {
  const st = $('#techStage'); if (!st || !TECH.built) { techPivot.visible = false; return; }
  const r = st.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) { techPivot.visible = false; techShown = false; return; }
  const k = techProgress(); TECH.k = k;
  // layers separate in order: the blank stays put, each later layer lifts off the one below it
  const open = sstep(0.04, 0.92, k);
  TECH.sep = [0, open * 1, open * 2, open * 3].map((v, i) => i === 0 ? 0 : v * (0.35 + 0.65 * sstep(0.0, 0.3 + i * 0.2, k)));
  TECH.active = Math.min(3, Math.floor(k * 4.2));
  const g = TECH.gap;
  TECH.layers.forEach((o, i) => { if (i < 3) o.position.z = TECH.sep[i] * g; });
  TECH.layers[3].position.set(TECH.tagBase.x + TECH.sep[3] * g * TAG_XR, TECH.tagBase.y + TECH.sep[3] * g * 0.18, TECH.tagBase.z + TECH.sep[3] * g);
  const upp = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
  techPivot.scale.setScalar(r.height * 0.5 * upp / TECH.h);
  techPivot.position.set((r.left + r.width / 2 - innerWidth / 2) * upp, -(r.top + r.height * 0.5 - innerHeight / 2) * upp, 0);
  TECH.ghosts.forEach((gm, i) => { gm.material.opacity = 0.07 * open; });
  if (TECH.shadow) { const t = TECH.layers[3].position; TECH.shadow.position.set(t.x - (t.z - TECH.sep[2] * g) * TAG_XR + 0.03 * TECH.h, t.y - 0.05 * TECH.h, TECH.sep[2] * g + 0.003 * TECH.h); TECH.shadow.rotation.copy(TECH.layers[3].rotation); TECH.shadow.material.opacity = 0.95 * sstep(0.35, 0.9, open); }
  TECH.layers[1].position.y = TECH.sep[1] * g * 0.05; TECH.layers[2].position.y = TECH.sep[2] * g * 0.05;
  const ty = (reduce ? 0 : mx * 0.18) - 0.95 + 0.1 * open, tp = 0.16 + (reduce ? 0 : my * 0.06);
  techPivot.rotation.y += (ty - techPivot.rotation.y) * Math.min(1, dt * 4);
  techPivot.rotation.x += (tp - techPivot.rotation.x) * Math.min(1, dt * 4);
  techPivot.visible = true; techShown = true;
  renderer.setScissorTest(true); renderer.setViewport(0, 0, innerWidth, innerHeight);
  renderer.setScissor(Math.max(0, r.left), innerHeight - Math.min(innerHeight, r.bottom), Math.min(innerWidth, r.width), Math.min(innerHeight, r.height) );
  const hv = tank.visible; tank.visible = false; techPivot.visible = true; pivot.visible = false;
  renderer.render(scene, camera); pivot.visible = true; tank.visible = hv; techPivot.visible = false;
}
window.TECH3D = {
  ready: () => ready && TECH.built,
  state: () => ({ k: TECH.k, sep: TECH.sep.slice(), active: TECH.active, shown: techShown }),
  frameMs: () => { const a = frameLog.slice(-60); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; },
};

// ---- Thorn Growth (task 25): chrome thorns grow out of the print area ----
// Instanced tapered thorns are scattered over the bright (printed) texels of the colour map. The vertex shader scales each one
// from its base by uGrow with a per-thorn stagger (aSeed) - same curve as instanceGrow() in cage-core.js: smoothstep(seed*.6, seed*.6+.4, uGrow).
// uGrow = 0 -> mesh hidden (zero cost, print untouched). Driven by hero scroll, press-and-hold on the tank, or the "Grow thorns" button.
const THORN = { mesh: null, count: 0, u: { uGrow: { value: 0 } }, amount: 0, hold: 0, holdX: 0, holdT: 0, toggle: false, override: null };
let tankGeo = null;
function buildThorns(geo, h) {
  const img = color.image; if (!img || !geo.index) return;
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S; const g2 = cv.getContext('2d', { willReadFrequently: true });
  g2.drawImage(img, 0, 0, S, S); const px = g2.getImageData(0, 0, S, S).data;
  const lumAt = (u, v) => { const x = Math.min(S - 1, Math.max(0, (u * S) | 0)), y = Math.min(S - 1, Math.max(0, (v * S) | 0)); const i = (y * S + x) * 4; return (px[i] + px[i + 1] + px[i + 2]) / 765; };
  const P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv, I = geo.index.array, nt = I.length / 3;
  const area = new Float32Array(nt); let tot = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < nt; t++) { a.fromBufferAttribute(P, I[3 * t]); b.fromBufferAttribute(P, I[3 * t + 1]); c.fromBufferAttribute(P, I[3 * t + 2]); tot += b.sub(a).cross(c.sub(a)).length() / 2; area[t] = tot; }
  let seed = 25; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const WANT = 380, pos = [], nor = [];
  for (let tries = 0; tries < 40000 && pos.length < WANT; tries++) {
    const r = rnd() * tot; let lo = 0, hi = nt - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (area[m] < r) lo = m + 1; else hi = m; }
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, i0 = I[3 * lo], i1 = I[3 * lo + 1], i2 = I[3 * lo + 2];
    const tu = UV.getX(i0) * w + UV.getX(i1) * u + UV.getX(i2) * v, tv = UV.getY(i0) * w + UV.getY(i1) * u + UV.getY(i2) * v;
    if (lumAt(tu, tv) < 0.42) continue;   // only out of the silver print, never the black cotton
    const p = new THREE.Vector3(P.getX(i0) * w + P.getX(i1) * u + P.getX(i2) * v, P.getY(i0) * w + P.getY(i1) * u + P.getY(i2) * v, P.getZ(i0) * w + P.getZ(i1) * u + P.getZ(i2) * v);
    const n = new THREE.Vector3(N.getX(i0) * w + N.getX(i1) * u + N.getX(i2) * v, N.getY(i0) * w + N.getY(i1) * u + N.getY(i2) * v, N.getZ(i0) * w + N.getZ(i1) * u + N.getZ(i2) * v).normalize();
    if (pos.some((q) => q.distanceToSquared(p) < (0.018 * h) ** 2)) continue;   // keep them apart: a field of thorns, not a clump
    pos.push(p); nor.push(n);
  }
  const cone = new THREE.ConeGeometry(1, 1, 7, 5, true); cone.translate(0, 0.5, 0);   // base at y=0, tip at y=1
  const mat = new THREE.MeshStandardMaterial({ color: 0xaab0bc, metalness: 1, roughness: 0.26, envMap: scene.environment, envMapIntensity: 3.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, THORN.u);
    sh.vertexShader = 'attribute float aSeed; uniform float uGrow;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float thr = aSeed * 0.6; float gr = uGrow <= 0.0 ? 0.0 : (uGrow >= 1.0 ? 1.0 : smoothstep(thr, thr + 0.4, uGrow));
      transformed.xz *= mix(0.2, 1.0, gr); transformed.y *= gr;
      transformed.x += (aSeed - 0.5) * 3.0 * position.y * position.y * gr;   // each thorn leans a little, like grown not stamped`);
  };
  const mesh = new THREE.InstancedMesh(cone, mat, pos.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3();
  const seeds = new Float32Array(pos.length);
  pos.forEach((p, i) => {
    seeds[i] = rnd(); const L = (0.02 + 0.034 * rnd()) * h;   // 1.4 - 3.7 cm on a 69 cm tank: subtle
    q.setFromUnitVectors(up, nor[i]); sc.set(L * 0.17, L, L * 0.17); m4.compose(pos[i].clone().addScaledVector(nor[i], -0.001 * h), q, sc); mesh.setMatrixAt(i, m4);
  });
  cone.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  mesh.frustumCulled = false; mesh.visible = false; mesh.instanceMatrix.needsUpdate = true;
  THORN.mesh = mesh; THORN.count = pos.length; tank.add(mesh);
  mesh.visible = true; renderer.compile(scene, camera); mesh.visible = false;   // compile the thorn shader now (during load), not as a ~50 ms hitch the first time they show
  chromeMats.push({ mat, base: 3.6 });   // the kick breathes the chrome like the print
}

let tank = null, ready = false;
new GLTFLoader(mgr).load('assets/3d/tank.glb', (g) => {
  let geo; g.scene.traverse((o) => { if (o.isMesh) geo = o.geometry; });
  geo.computeBoundingBox(); const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3());
  geo.translate(-c.x, -c.y, -c.z); geo.computeVertexNormals(); tankGeo = geo;
  tank = new THREE.Group();
  tank.add(new THREE.Mesh(geo, outer), new THREE.Mesh(geo, inner));
  tank.userData.h = bb.max.y - bb.min.y;
  pivot.add(tank);
  buildTech(geo, bb.max.y - bb.min.y);
}, undefined, () => window.startHeroFallback && window.startHeroFallback());
mgr.onLoad = () => {
  if (!tank) return;
  try { buildThorns(tankGeo, tank.userData.h); } catch (e) { console.error('thorn growth failed to build', e); }
  initCage();
  ready = true; window.UL3D = api; document.body.classList.add('has3d');
  loadEl && loadEl.remove(); canvas.classList.add('reveal');
  // tell the boot intro only once the tank has actually been drawn (first render compiles the shaders,
  // which can stall the main thread for a while on slow GPUs), so the hand-off lands on a visible tank
  requestAnimationFrame(() => requestAnimationFrame(() => window.surgeReady && window.surgeReady()));
};

// input: cursor look, drag spin, keyboard
// touch: swipe spins with inertia (spin-input.js); .spin has touch-action:pan-y so a vertical swipe still
// scrolls the page (the browser sends pointercancel) and pinch never zooms or spins the tank
let mx = 0, my = 0, viewYaw = 0;
const spin = new SpinInput(() => heroEl.clientWidth, reduce ? { maxSpeed: 0 } : {}); // reduced motion: no coast
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; } });
// press-and-hold without moving grows the thorns (a drag is a spin, not a hold: moving >10 px cancels the hold)
heroEl.addEventListener('pointerdown', (e) => { THORN.hold = true; THORN.holdT = e.timeStamp; THORN.holdX = e.clientX; THORN.holdY = e.clientY; spin.down(e.pointerId, e.clientX, e.timeStamp); if (spin.dragging) { heroEl.setPointerCapture(e.pointerId); heroEl.classList.add('drag'); } else heroEl.classList.remove('drag'); });
heroEl.addEventListener('pointermove', (e) => { if (THORN.hold && Math.hypot(e.clientX - THORN.holdX, e.clientY - THORN.holdY) > 10) THORN.hold = false; spin.move(e.pointerId, e.clientX, e.timeStamp); });
heroEl.addEventListener('pointerup', (e) => { THORN.hold = false; spin.up(e.pointerId, e.timeStamp); heroEl.classList.remove('drag'); });
heroEl.addEventListener('pointercancel', (e) => { THORN.hold = false; spin.cancel(e.pointerId); heroEl.classList.remove('drag'); });
heroEl.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch' || THORN.hold) e.preventDefault(); });   // a touch long-press is a thorn hold, not a menu
heroEl.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') spin.nudge(-0.35); if (e.key === 'ArrowRight') spin.nudge(0.35); });
const api = { view(back) { viewYaw = back ? Math.PI : 0; spin.snap(); }, spin };

// ---- Cage Zoom (task 25): hotspot rings on the garment fly the view into a macro with a spec card ----
// Rings are real <button>s (aria-label, Tab order, Enter/Space). Esc, the card's Back button, or the browser back button return.
// State + poses live in cage-core.js (unit-tested); this block is the DOM/three wiring.
const zoom = createZoom(), v3 = new THREE.Vector3(), HS = Object.fromEntries(HOTSPOTS.map((h) => [h.id, h]));
const CZ = { dots: {}, card: null, opener: null, y0: 0, request: () => {} };
let lastPose = null;
function zoomPose() {
  const to = zoom.id && HS[zoom.id]; if (!to) return zoom.state === 'idle' ? null : lastPose;
  const from = (zoom.fromId && HS[zoom.fromId]) || to, b = zoom.blend, m = (x, y) => x + (y - x) * b;
  return (lastPose = { yaw: m(from.yaw, to.yaw), pitch: m(from.pitch, to.pitch), zoom: m(from.zoom, to.zoom), local: to.local.map((v, i) => m(from.local[i], v)) });
}
const dotV = new THREE.Vector3();
function updateDots(k) {
  const W = innerWidth, Hh = innerHeight, hh = tank.userData.h, active = zoom.state !== 'idle';
  pivot.updateMatrixWorld();
  for (const h of HOTSPOTS) {
    const el = CZ.dots[h.id]; if (!el) continue;
    dotV.set(h.local[0] * hh, h.local[1] * hh, h.local[2] * hh).applyMatrix4(pivot.matrixWorld).project(camera);
    el.style.transform = `translate(${((dotV.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-dotV.y * 0.5 + 0.5) * Hh).toFixed(1)}px)`;
    const f = facing(h.normal, yaw), show = !active && k < 0.05 && !heroGone ? Math.min(1, Math.max(0, (f - 0.1) / 0.35)) : 0;
    el.style.opacity = show.toFixed(2); el.style.pointerEvents = show > 0.6 ? 'auto' : 'none';
  }
}
let heroGone = false;
addEventListener('scroll', () => { heroGone = scrollY > innerHeight * 0.9; if (zoom.state !== 'idle' && Math.abs(scrollY - CZ.y0) > 140) CZ.request(); }, { passive: true });

function initCage() {
  const th = tank.userData.h; CZ.tag = makeTag(th, scene.environment); CZ.tag.position.copy(TECH.tagBase); CZ.tag.rotation.set(0.1, 0, 0.04); CZ.tag.visible = false; tank.add(CZ.tag);
  const rim = CZ.tag.children[0].material; rim.color.set(0x8a909c); rim.envMapIntensity = 1.3;   // macro-distance: a steel rim, not a white frame
  const hint = $('.hint'), dots = document.createElement('div');
  dots.id = 'czDots'; dots.setAttribute('role', 'group'); dots.setAttribute('aria-label', 'Cage Zoom: macro views of the tank');
  HOTSPOTS.forEach((h, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cz-dot'; b.dataset.cz = h.id;
    b.setAttribute('aria-label', `Zoom into ${h.label}`); b.innerHTML = `<i></i><span><b>${String(i + 1).padStart(2, '0')}</b> ${h.label}</span>`;
    b.addEventListener('click', () => openCz(h.id, b)); dots.append(b); CZ.dots[h.id] = b;
  });
  document.body.append(dots);
  const card = document.createElement('aside'); card.id = 'czCard'; card.className = 'cz-card br'; card.hidden = true;
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false'); card.setAttribute('aria-labelledby', 'czT');
  card.innerHTML = `<p class="k" id="czK"></p><h3 id="czT"></h3><dl id="czD"></dl>
    <div class="cz-nav"><button type="button" id="czPrev" aria-label="Previous hotspot">&lsaquo; Prev</button><button type="button" id="czNext" aria-label="Next hotspot">Next &rsaquo;</button></div>
    <button type="button" class="cz-back" id="czBack">Back to full view <kbd>Esc</kbd></button>`;
  document.body.append(card); CZ.card = card;
  if (hint) {
    const t = document.createElement('span'); t.className = 'hv'; t.innerHTML = '<button type="button" id="thornBtn" aria-pressed="false" title="Chrome thorns grow out of the print. Also: scroll, or press and hold on the tank.">Grow thorns</button>';
    hint.append(t); $('#thornBtn').addEventListener('click', (e) => { THORN.toggle = !THORN.toggle; e.currentTarget.setAttribute('aria-pressed', String(THORN.toggle)); });
  }
  const step = (d) => { const i = HOTSPOTS.findIndex((h) => h.id === zoom.id); if (i >= 0) openCz(HOTSPOTS[(i + d + HOTSPOTS.length) % HOTSPOTS.length].id, CZ.opener); };
  $('#czPrev').addEventListener('click', () => step(-1)); $('#czNext').addEventListener('click', () => step(1)); $('#czBack').addEventListener('click', () => CZ.request());
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || zoom.state === 'idle' || zoom.state === 'out') return;
    if (document.querySelector('.udrop.on, .lights-note, .door.on')) return;   // those own Esc while they are open
    e.preventDefault(); CZ.request();
  });
  addEventListener('popstate', () => { if (zoom.state !== 'idle' && !(history.state && history.state.cz)) closeNow(); });
}
function showCard(id) {
  const h = HS[id], i = HOTSPOTS.indexOf(h);
  $('#czK').textContent = `Cage Zoom · ${String(i + 1).padStart(2, '0')} / ${String(HOTSPOTS.length).padStart(2, '0')}`; $('#czT').textContent = h.title;
  $('#czD').innerHTML = h.specs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  CZ.card.hidden = false; document.body.classList.add('cz-on');
}
function openCz(id, opener) {
  if (!HS[id] || !ready) return;
  const first = zoom.state === 'idle' || zoom.state === 'out';
  if (first) { CZ.opener = opener; CZ.y0 = scrollY; history.pushState({ cz: id }, ''); } else history.replaceState({ cz: id }, '');
  zoom.open(id); showCard(id); $('#czBack').focus({ preventScroll: true });
}
function closeNow() {   // fly out + hide the card; focus goes back to the ring that opened it
  CZ.backing = false; if (zoom.state === 'idle') return; zoom.close(); CZ.card.hidden = true; document.body.classList.remove('cz-on');
  const o = CZ.opener; CZ.opener = null; o && o.focus({ preventScroll: true });
}
CZ.request = () => {   // one history.back() per zoom: scroll events fire many times before the popstate lands, and a second back() would leave the page
  if (zoom.state === 'idle' || zoom.state === 'out' || CZ.backing) return;
  if (history.state && history.state.cz) { CZ.backing = true; history.back(); } else closeNow();
};

// debug / test handle: deterministic thorn amount, zoom state, frame times
window.TANK3D = {
  thorn: { get amount() { return THORN.amount; }, get count() { return THORN.count; }, get visible() { return !!(THORN.mesh && THORN.mesh.visible); }, set(v) { THORN.override = v; } },
  cage: { open: (id) => openCz(id, CZ.dots[id]), close: () => CZ.request(), get state() { return zoom.state; }, get id() { return zoom.id; }, get p() { return zoom.p; } },
  // GPU-bound cost of one full render at the current thorn amount (vsync hides it in rAF deltas): n renders, then gl.finish()
  bench: (n = 40) => { const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // readPixels blocks until the GPU is done (finish() does not on ANGLE)
    sync(); const t0 = performance.now(); for (let i = 0; i < n; i++) renderer.render(scene, camera); sync(); return (performance.now() - t0) / n; },
  frameMs: () => { const a = frameLog.slice(-60); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; },
  info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
};

// layout: lerp between the hero frame and the details frame as you scroll
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
function size() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

let yaw = 0, pitch = 0, last = performance.now(), kickE = 0, wasKick = false;
const clock = { t: 0 };
function frame(now) {
  requestAnimationFrame(frame);
  frameLog.push(now - last); if (frameLog.length > 120) frameLog.shift();
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock.t += dt;
  if (!ready) return;
  const hr = heroEl.getBoundingClientRect(), dr = detEl.getBoundingClientRect();
  const mobile = innerWidth <= 820;
  let t = mobile ? 0 : Math.min(1, Math.max(0, 1 - (dr.top + dr.height / 2 - innerHeight / 2) / (innerHeight * 0.95)));
  const k = ease(t);
  // visible at all?
  const anchor = k > 0.5 ? dr : hr;
  if (anchor.bottom < -50 || anchor.top > innerHeight + 50) { renderer.setScissorTest(false); renderer.clear(); techPass(dt); return; }
  // target screen rect for the garment
  const cx = lerp(hr.left + hr.width / 2, dr.left + dr.width * 0.5, k);
  const cy = lerp(hr.top + hr.height * (mobile ? 0.5 : 0.44), dr.top + dr.height * 0.98, k);       // details: chest close-up, hem below frame; hero sits above the caption + CTA
  const fill = lerp(mobile ? 0.86 : 0.70, 2.15, k);                                // fraction of frame height
  const fh = lerp(hr.height, dr.height, k);
  const upp = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
  const s = fh * fill * upp / tank.userData.h;
  pivot.scale.setScalar(s);
  pivot.position.set((cx - innerWidth / 2) * upp, -(cy - innerHeight / 2) * upp, 0);
  // rotation: cursor look + drag + front/back + a slow idle breath; in details, settle to a 3/4 chest angle
  const look = reduce ? 0 : mx * 0.9;
  const idle = reduce ? 0 : Math.sin(clock.t * 0.6) * 0.12;
  spin.step(dt);
  let tYaw = lerp(viewYaw + spin.yaw + look + idle, -0.42 + mx * 0.25, k);
  let tPitch = lerp((reduce ? 0 : my * 0.16) + 0.04, 0.1, k);
  // Cage Zoom: blend the pose toward the hotspot's macro pose (shortest way round), zp = eased fly progress
  zoom.tick(dt, reduce); const zp = zoom.p, pose = zoomPose();
  if (CZ.tag) CZ.tag.visible = zoom.id === 'tag' && zp > 0.35;   // the woven tag is sewn inside the back neck: only shown for its macro
  if (zoom.state !== 'idle' && k > 0.05) CZ.request();   // the page scrolled on into the Details frame: fly back out
  if (pose && zp > 0) {
    const d = pose.yaw + (reduce ? 0 : mx * 0.12) - tYaw, wrapped = d - Math.PI * 2 * Math.round(d / (Math.PI * 2));
    tYaw += wrapped * zp; tPitch = lerp(tPitch, pose.pitch + (reduce ? 0 : my * 0.05), zp);
  }
  yaw += (tYaw - yaw) * Math.min(1, dt * (zoom.state !== 'idle' ? 9 : spin.dragging || spin.coasting ? 14 : 3.2)); pitch += (tPitch - pitch) * Math.min(1, dt * (zoom.state !== 'idle' ? 9 : 3));
  pivot.rotation.set(pitch, yaw, 0);
  if (pose && zp > 0.0005) {   // scale up and park the hotspot at the screen anchor (left of centre on desktop, the card sits on the right)
    const sF = s * (1 + (pose.zoom - 1) * zp), an = screenAnchor(innerWidth, innerHeight, mobile);
    pivot.scale.setScalar(sF);
    v3.set(pose.local[0], pose.local[1], pose.local[2]).multiplyScalar(tank.userData.h * sF).applyEuler(pivot.rotation);
    pivot.position.x += ((an.x - innerWidth / 2) * upp - v3.x - pivot.position.x) * zp;
    pivot.position.y += (-(an.y - innerHeight / 2) * upp - v3.y - pivot.position.y) * zp;
  }
  // Thorn Growth: scroll through the hero / hold the mouse / button -> uGrow (eased, reversible); mesh hidden at 0
  const holdMs = THORN.hold ? now - THORN.holdT : 0;
  THORN.amount = stepGrowth(THORN.amount, growthTarget({ scrollFrac: heroScrollFrac(scrollY, innerHeight), holdMs, toggle: THORN.toggle, override: THORN.override }), dt, { reduce });
  THORN.u.uGrow.value = THORN.amount; if (THORN.mesh) THORN.mesh.visible = THORN.amount > 0.002;
  updateDots(k);
  // beat: red kick light jumps on every kick
  // shared beat bus (assets/fx/beat.js): norm is 0..1, already flash-limited, and stays 0 in calm mode
  kickE = window.SURGE_BEAT ? SURGE_BEAT.norm : 0;
  red.intensity = RED_BASE + kickE * RED_KICK;
  rimU.uRimRed.value = 0.16 + kickE * 0.4;
  for (const m of chromeMats) m.mat.envMapIntensity = m.base * (1 + 0.35 * kickE);   // chrome reflections breathe with the kick
  // scissor into the details frame as it arrives (the camera "cuts into" the box)
  const sx = lerp(0, dr.left, k), sy = lerp(0, dr.top, k), sw = lerp(innerWidth, dr.width, k), sh = lerp(innerHeight, dr.height, k);
  renderer.setScissorTest(true); renderer.clear();
  renderer.setScissor(sx, innerHeight - sy - sh, sw, sh); renderer.setViewport(0, 0, innerWidth, innerHeight);
  renderer.render(scene, camera);
  techPass(dt); // tech pass sets its own scissor and renders only the layer stack
}
requestAnimationFrame(frame);
