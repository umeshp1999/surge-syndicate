// SURGE AR / 3D viewer. Procedural chrome thorn ring (real-world metres) or ?glb= model.
// Desktop: studio orbit viewer. Phone with WebXR immersive-ar: hit-test placement at 1:1 scale.
import * as THREE from '../3d/three.module.min.js';
import { GLTFLoader } from '../3d/GLTFLoader.js';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const glbPath = q.get('glb');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stage = $('#stage');

// ---- Minimal Radiance RGBE (new-style RLE) parser -> half-float-free Float32 DataTexture
function parseHDR(buf) {
  const u8 = new Uint8Array(buf); let p = 0;
  const line = () => { let s = ''; while (p < u8.length && u8[p] !== 10) s += String.fromCharCode(u8[p++]); p++; return s; };
  if (!line().startsWith('#?')) throw new Error('not HDR');
  let l; while ((l = line()) !== '') { /* header */ }
  const m = line().match(/-Y (\d+) \+X (\d+)/); const H = +m[1], W = +m[2];
  const rgbe = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    if (u8[p] !== 2 || u8[p + 1] !== 2 || (u8[p + 2] & 0x80)) throw new Error('unsupported HDR encoding');
    p += 4; const row = y * W * 4;
    for (let c = 0; c < 4; c++) {
      let x = 0;
      while (x < W) {
        let n = u8[p++];
        if (n > 128) { n -= 128; const v = u8[p++]; while (n--) rgbe[row + (x++) * 4 + c] = v; }
        else { while (n--) rgbe[row + (x++) * 4 + c] = u8[p++]; }
      }
    }
  }
  const f = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const e = rgbe[i * 4 + 3]; const s = e ? Math.pow(2, e - 136) : 0;
    f[i * 4] = rgbe[i * 4] * s; f[i * 4 + 1] = rgbe[i * 4 + 1] * s; f[i * 4 + 2] = rgbe[i * 4 + 2] * s; f[i * 4 + 3] = 1;
  }
  // flip so row 0 = bottom (three convention)
  const g = new Float32Array(f.length);
  for (let y = 0; y < H; y++) g.set(f.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4);
  const t = new THREE.DataTexture(g, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true; return t;
}

// ---- renderer
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { document.body.classList.add('nogl'); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x000000, 0);
stage.append(renderer.domElement);
renderer.domElement.id = 'gl';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.002, 20);

// lights (blue key, red rim) in addition to the HDRI reflections
const key = new THREE.DirectionalLight(0x3552ff, 0.35); key.position.set(-0.5, 0.35, 0.4); scene.add(key);
const rim = new THREE.DirectionalLight(0xe3141f, 0.45); rim.position.set(0.5, 0.2, -0.6); scene.add(rim);
const fill = new THREE.DirectionalLight(0xffffff, 1.2); fill.position.set(0.1, 0.8, 0.5); scene.add(fill);

const pm = new THREE.PMREMGenerator(renderer);
fetch('assets/3d/surge_studio.hdr').then(r => r.arrayBuffer()).then(b => {
  const hdr = parseHDR(b);
  // neutralise: keep the HDRI's light layout but drop 85% of its chroma, so metal reads silver, not coloured
  const d = hdr.image.data; for (let i = 0; i < d.length; i += 4) { const y = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; for (let c = 0; c < 3; c++) d[i + c] = y + (d[i + c] - y) * 0.15; }
  hdr.needsUpdate = true;
  const es = new THREE.Scene(); es.background = hdr;
  const box = (w, h, x, y, z, I) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(I, I, I), side: THREE.DoubleSide, toneMapped: false })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
  box(1.2, 8, -6, 1, 3, 9); box(1.2, 8, 6, 1, 2, 9); box(10, 1.0, 0, 7, 0, 10); box(8, 0.5, 0, -2.5, 6, 5); box(0.7, 6, 0, 2, -7, 12);
  // thin colour accents only (<15% of the light): one blue and one red strip behind the edges
  const acc = (x, z, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 6), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, toneMapped: false })); m.position.set(x, 1, z); m.lookAt(0, 0, 0); es.add(m); };
  acc(-7, -4, new THREE.Color(0.35, 0.5, 2.2)); acc(7, -4, new THREE.Color(2.4, 0.1, 0.12));
  const env = pm.fromScene(es, 0.02).texture; hdr.dispose();
  scene.environment = env; scene.environmentIntensity = 1.0; document.body.classList.add('envready');
}).catch(e => console.warn('HDRI failed', e));

// ---- chrome material
function scratchMap() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = 'rgb(0,40,0)'; x.fillRect(0, 0, 512, 128);            // green channel = roughness 0.16 (0.16*255=40)
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { const g = 40 + Math.floor(r() * 90); x.strokeStyle = `rgba(0,${g},0,${0.12 + r() * 0.25})`; x.lineWidth = 0.4 + r() * 0.8; const px = r() * 512, py = r() * 128, L = 6 + r() * 60, a = (r() - .5) * 0.5; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L * .3); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const chrome = new THREE.MeshStandardMaterial({ color: 0xf2f2f4, metalness: 1, roughness: 0.4, roughnessMap: scratchMap() }); // 0.4 x map ~ 0.06 polished, up to ~0.2 in micro-scratches

// ---- procedural thorn ring. Units: metres. Inner diameter 20 mm. Axis = Y (finger axis).
function taperedTube(curve, r0, r1, seg = 28, rad = 12) {
  const frames = curve.computeFrenetFrames(seg, false);
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, P = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i];
    const r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    for (let j = 0; j < rad; j++) {
      const a = j / rad * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      uv.push(i / seg, j / rad);
      pos.push(P.x + r * (c * N.x + s * B.x), P.y + r * (c * N.y + s * B.y), P.z + r * (c * N.z + s * B.z));
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * rad + j, b = i * rad + (j + 1) % rad, c = (i + 1) * rad + j, d = (i + 1) * rad + (j + 1) % rad;
    idx.push(a, c, b, b, c, d);
  }
  // tip cap
  const tip = pos.length / 3; const P = curve.getPointAt(1); pos.push(P.x, P.y, P.z); uv.push(1, 0);
  for (let j = 0; j < rad; j++) idx.push(seg * rad + j, tip, seg * rad + (j + 1) % rad);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function buildRing() {
  const ring = new THREE.Group(); ring.name = 'chrome-thorn-ring';
  const rIn = 0.010, T = 0.0016, W = 0.0062;            // inner radius 10 mm (20 mm ID), band 1.6 mm thick, 6.2 mm wide
  const rOut = rIn + T;
  // band profile (r, y) with rounded comfort-fit edges
  const e = 0.0009;  // comfort-fit edge radius
  const P = [];
  const arc = (cx, cy, a0, a1) => { for (let i = 0; i <= 6; i++) { const a = a0 + (a1 - a0) * i / 6; P.push(new THREE.Vector2(cx + Math.cos(a) * e, cy + Math.sin(a) * e)); } };
  arc(rIn + e, -W / 2 + e, Math.PI, Math.PI * 1.5);          // inner-bottom corner
  arc(rOut - e, -W / 2 + e, Math.PI * 1.5, Math.PI * 2);     // outer-bottom corner
  arc(rOut - e, W / 2 - e, 0, Math.PI / 2);                  // outer-top
  arc(rIn + e, W / 2 - e, Math.PI / 2, Math.PI);             // inner-top
  P.push(P[0].clone());
  const band = new THREE.Mesh(new THREE.LatheGeometry(P, 160), chrome); band.name = 'band'; ring.add(band);

  // rose thorns: 3 groups (120 deg) of 3, short (4-6 mm), ~3 mm base blended into the band, rising up/around the band with a slight hook
  for (let g = 0; g < 3; g++) {
    const gA = g * Math.PI * 2 / 3 + Math.PI / 2;
    [[-1, 0.0011, 4.4e-3], [0, 0, 5.8e-3], [1, -0.0011, 4.4e-3]].forEach(([k, y0, L]) => {
      const a = gA + k * 0.2;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), tan = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), up = new THREE.Vector3(0, 1, 0);
      const base = dir.clone().multiplyScalar(rOut - 0.0007).setY(y0);
      const pt = (f, r, t, u) => base.clone().addScaledVector(dir, L * f * r).addScaledVector(tan, L * t).addScaledVector(up, L * u);
      const pts = [pt(0, 1, 0, 0), pt(0.5, 0.85, 0.10, 0.22 * k), pt(0.85, 0.6, 0.34, 0.42 * k), pt(1.0, 0.3, 0.62, 0.52 * k)];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
      const m = new THREE.Mesh(taperedTube(curve, 0.0015, 0.00004, 24, 14), chrome); m.name = 'thorn'; ring.add(m);
    });
  }
  return ring;
}

// ---- model
const view = { yaw: 0.6, pitch: 0.28, dist: 0.075, min: 0.03, max: 0.35 };
const holder = new THREE.Group(); scene.add(holder);   // spun / placed
let model = null, modelRadius = 0.014;
function setModel(obj) {
  model = obj; holder.add(obj);
  const box = new THREE.Box3().setFromObject(obj); const s = box.getBoundingSphere(new THREE.Sphere());
  modelRadius = s.radius; obj.position.sub(s.center); // centre on origin (viewer only)
  $('#dims').textContent = ((box.max.x - box.min.x) * 1000).toFixed(1) + ' × ' + ((box.max.y - box.min.y) * 1000).toFixed(1) + ' × ' + ((box.max.z - box.min.z) * 1000).toFixed(1) + ' mm';
  document.body.classList.add('modelready'); fit();
}
if (glbPath) {
  new GLTFLoader().load(glbPath, g => { g.scene.traverse(o => { if (o.isMesh && o.material && o.material.metalness !== undefined && /chrome|silver|metal/i.test(o.material.name || '')) o.material.envMapIntensity = 1.2; }); setModel(g.scene); },
    undefined, () => { $('#note').textContent = 'Could not load ' + glbPath + ' - showing the placeholder ring.'; setModel(buildRing()); });
} else setModel(buildRing());

// ---- view: orbit / zoom
function fit() { view.dist = modelRadius * 3.1 * (innerWidth < 760 ? 1.9 : 1); view.min = modelRadius * 1.6; view.max = modelRadius * 14; }
function place() {
  const cp = Math.cos(view.pitch);
  camera.position.set(Math.sin(view.yaw) * cp, Math.sin(view.pitch), Math.cos(view.yaw) * cp).multiplyScalar(view.dist);
  camera.lookAt(0, 0, 0);
}
const pts = new Map(); let lastPinch = 0, dragged = false, idle = 0;
const el = renderer.domElement; el.style.touchAction = 'none';
el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); lastPinch = 0; idle = 0; });
el.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return; const o = pts.get(e.pointerId); const n = [e.clientX, e.clientY];
  if (pts.size === 1) { view.yaw -= (n[0] - o[0]) * 0.008; view.pitch = Math.max(-1.3, Math.min(1.3, view.pitch + (n[1] - o[1]) * 0.006)); dragged = true; }
  pts.set(e.pointerId, n);
  if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (lastPinch) view.dist = clampD(view.dist * lastPinch / d); lastPinch = d; }
});
const up = e => { pts.delete(e.pointerId); lastPinch = 0; idle = 0; };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
el.addEventListener('wheel', e => { e.preventDefault(); view.dist = clampD(view.dist * Math.exp(e.deltaY * 0.001)); }, { passive: false });
const clampD = d => Math.max(view.min, Math.min(view.max, d));

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  camera.aspect = w / h; camera.fov = w / h < 0.8 ? 42 : 32; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---- AR
let xrSession = null, hitSource = null, refSpace = null, reticle, placed = false;
const arBtn = $('#arBtn'), arMsg = $('#arMsg');
reticle = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.04, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe3141f, transparent: true, opacity: .9 }));
reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
let arRoot = null;
async function detectXR() {
  if (!navigator.xr || !navigator.xr.isSessionSupported) return arMsg.textContent = 'AR is not available in this browser. On an Android phone, open this page in Chrome. iPhone: WebXR AR is not supported in Safari yet, so use the 3D viewer here.', false;
  try { if (!await navigator.xr.isSessionSupported('immersive-ar')) throw 0; }
  catch (e) { arMsg.textContent = 'This device or browser cannot start WebXR AR, so the 3D viewer is shown instead. Try Chrome on an ARCore Android phone.'; return false; }
  arBtn.hidden = false; arMsg.textContent = 'Tap "View in your space", point at a table, then tap to place the ring at real size (about 23 mm across the band).'; return true;
}
detectXR();
arBtn.addEventListener('click', async () => {
  if (xrSession) return xrSession.end();
  try {
    const s = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'local-floor'], domOverlay: { root: document.body } });
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(s); xrSession = s;
    refSpace = await s.requestReferenceSpace('viewer'); hitSource = await s.requestHitTestSource({ space: refSpace });
    document.body.classList.add('inxr'); placed = false; holder.visible = false;
    model.position.set(0, modelRadius, 0); // ring stands on its edge on the surface
    s.addEventListener('select', () => { if (reticle.visible) { holder.position.setFromMatrixPosition(reticle.matrix); holder.quaternion.setFromRotationMatrix(reticle.matrix); holder.visible = true; placed = true; } });
    s.addEventListener('end', () => { xrSession = null; hitSource = null; renderer.xr.enabled = false; document.body.classList.remove('inxr'); holder.visible = true; holder.position.set(0, 0, 0); holder.quaternion.identity(); model.position.set(0, 0, 0); recenter(); reticle.visible = false; resize(); });
  } catch (e) { arMsg.textContent = 'Could not start AR: ' + (e.message || e); }
});
function recenter() { const box = new THREE.Box3().setFromObject(model); const c = box.getCenter(new THREE.Vector3()); model.position.sub(c); }

// ---- loop
const clock = new THREE.Clock();
renderer.setAnimationLoop((t, frame) => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (frame && hitSource) {
    const hits = frame.getHitTestResults(hitSource);
    if (hits.length) { const pose = hits[0].getPose(renderer.xr.getReferenceSpace()); reticle.visible = !placed; reticle.matrix.fromArray(pose.transform.matrix); }
    else reticle.visible = false;
  } else if (!xrSession) {
    idle += dt;
    if (!reduce && pts.size === 0) view.yaw += dt * 0.35;
    place();
  }
  renderer.render(scene, camera);
});
window.__ar = { view, renderer, get model() { return model; } };
