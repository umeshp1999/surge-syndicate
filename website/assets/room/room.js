// Drop room viewer (task 26): a dark alcove, the product GLB under the shared studio HDRI, one accent light.
// Lazy: three.js, the GLTF loader and the GLB are only fetched when a room opens (dynamic import from shop.html).
import * as THREE from '../3d/three.module.min.js';
import { GLTFLoader } from '../3d/GLTFLoader.js';
import { ROOMS, createOrbit, fitDistance, extentFill, soundRecipe } from './room-core.js';

const base = new URL('../../', import.meta.url).href;

// minimal Radiance RGBE (.hdr) reader (same format as altar.js), kept neutral: a trace of the studio tint only
async function loadHDR(url, sat = 0.12) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let p = 0; const line = () => { let s = ''; while (buf[p] !== 10) s += String.fromCharCode(buf[p++]); p++; return s; };
  while (line() !== '');
  const m = /-Y (\d+) \+X (\d+)/.exec(line()); const H = +m[1], W = +m[2];
  const half = new Uint16Array(W * H * 4), toH = THREE.DataUtils.toHalfFloat, sl = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (buf[p] === 2 && buf[p + 1] === 2 && ((buf[p + 2] << 8) | buf[p + 3]) === W) {
      p += 4;
      for (let c = 0; c < 4; c++) { let x = 0; while (x < W) { let n = buf[p++]; if (n > 128) { n -= 128; const v = buf[p++]; while (n--) sl[(x++) * 4 + c] = v; } else while (n--) sl[(x++) * 4 + c] = buf[p++]; } }
    } else for (let i = 0; i < W * 4; i++) sl[i] = buf[p++];
    const row = (H - 1 - y) * W * 4;
    for (let x = 0; x < W; x++) {
      const e = sl[x * 4 + 3], f = e ? Math.pow(2, e - 136) : 0;
      let r = sl[x * 4] * f, g = sl[x * 4 + 1] * f, b = sl[x * 4 + 2] * f; const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat;
      half[row + x * 4] = toH(r); half[row + x * 4 + 1] = toH(g); half[row + x * 4 + 2] = toH(b); half[row + x * 4 + 3] = toH(1);
    }
  }
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// Short ambience in the room's own pitch. Plays only when the shop's sound is on (the shared SURGE_SOUND toggle).
export function playAmbience(id) {
  const S = window.SURGE_SOUND; if (!S || !S.on || !S.ctx()) return false;
  const ctx = S.ctx(), r = soundRecipe(id), t = ctx.currentTime + 0.02;
  const out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(r.gain, t + 0.5);
  out.gain.exponentialRampToValueAtTime(0.0001, t + r.dur); out.connect(ctx.destination);
  r.tones.forEach((hz, k) => { const o = ctx.createOscillator(); o.type = k ? 'sine' : 'triangle'; o.frequency.value = hz; o.detune.value = k * 7;
    o.connect(out); o.start(t); o.stop(t + r.dur + 0.05); });
  return true;
}

export async function createRoom(container, id, { reduce = false, onStatus = () => {} } = {}) {
  const cfg = ROOMS[id]; if (!cfg) throw new Error('no room ' + id);
  const t0 = performance.now(), stats = { id, glbBytes: 0, loadMs: 0, glbMs: 0, tris: 0 };
  const canvas = document.createElement('canvas'); canvas.className = 'room-canvas';
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Interactive 3D room. Drag to turn the product, arrow keys also turn it.'); canvas.tabIndex = 0;
  container.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.2; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.01, 60);

  onStatus('Lighting the room');
  // Reflection world for chrome: the shared studio HDRI (neutral) plus softboxes, so metal gets bright panels to mirror, not a black void
  const pm = new THREE.PMREMGenerator(renderer);
  try {
    const hdr = await loadHDR(base + cfg.hdr), envScene = new THREE.Scene(); envScene.background = hdr;
    const box = (w, h, x, y, z, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.material.color.setRGB(k, k, k * 1.04); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
    box(9, 6, 0, 9, 1, 12);       // overhead softbox
    box(1.6, 11, -9, 1, 3, 16);   // tall strip, front left
    box(1.2, 11, 9, 1, 2, 11);    // tall strip, front right
    box(0.9, 12, 3, 0, -9, 14);   // thin rim strip behind
    box(8, 1.4, 0, -4, 8, 1.2);   // low front card, lifts the underside
    scene.environment = pm.fromScene(envScene, 0.02).texture; hdr.dispose();
    envScene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  } catch (e) { console.warn('room: HDR failed', e); }
  scene.environmentIntensity = cfg.skin === 'tank' ? 0.22 : 1.0;   // true-black cotton must stay black; chrome wants the full softboxes
  const accent = new THREE.Color(cfg.accent);
  const key = new THREE.DirectionalLight(0xe6edff, cfg.skin === 'tank' ? 0.7 : 1.2); key.position.set(-2.5, 3, 3); scene.add(key);   // blue-white key
  const dark = cfg.skin === 'tank';   // black cotton drinks coloured light as a navy cast: keep the accent to a thin edge
  const rim = new THREE.PointLight(accent, dark ? 2.5 : 14, 14, 1.8); scene.add(rim);               // the room's own colour, from behind
  const rimL = new THREE.PointLight(0xdce8ff, dark ? 1.5 : 6, 12, 1.8); scene.add(rimL);            // steel rim on the other edge
  const wallSpot = new THREE.SpotLight(accent, dark ? 4 : 16, 14, 0.5, 1, 1.6); scene.add(wallSpot, wallSpot.target);   // grazes the back wall behind the piece

  onStatus('Loading the piece');
  const g0 = performance.now();
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(base + cfg.glb, res, (e) => { stats.glbBytes = e.total || e.loaded || 0; }, rej));
  stats.glbMs = Math.round(performance.now() - g0);
  const model = gltf.scene, holder = new THREE.Group(), pivot = new THREE.Group();
  if (cfg.skin === 'tank') {
    // the GLB is a bare blank: the true-black cotton and silver print come from the hero's texture set (same recipe as tank3d.js)
    const tl = new THREE.TextureLoader(), tex = (n, srgb) => new Promise((res, rej) => tl.load(base + `assets/3d/tank_thorn_${n}.webp`, (t) => { t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, rej));
    const [color, orm, nrm] = await Promise.all([tex('color', true), tex('orm'), tex('normal')]);
    const outer = new THREE.MeshPhysicalMaterial({ map: color, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
      normalMap: nrm, normalScale: new THREE.Vector2(0.9, 0.9), sheen: 0.12, sheenRoughness: 0.9, sheenColor: new THREE.Color(0x0e0e0e),
      emissive: new THREE.Color(0xffffff), emissiveMap: color, emissiveIntensity: 0.16, side: THREE.FrontSide });
    const inner = new THREE.MeshStandardMaterial({ color: 0x070708, roughness: 0.95, aoMap: orm, side: THREE.BackSide });
    const meshes = []; model.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) { m.material = outer; const back = new THREE.Mesh(m.geometry, inner); m.add(back); }
  }
  holder.add(model); pivot.add(holder); scene.add(pivot);
  model.traverse((o) => { if (o.isMesh) { const ix = o.geometry.index; stats.tris += (ix ? ix.count : o.geometry.attributes.position.count) / 3; } });
  // normalise: centre the piece and scale it to 1 unit across its longest side, so every room uses the same numbers
  let box = new THREE.Box3().setFromObject(model); const c = box.getCenter(new THREE.Vector3()), sz0 = box.getSize(new THREE.Vector3());
  const unit = 1 / Math.max(sz0.x, sz0.y, sz0.z);
  holder.scale.setScalar(unit); model.position.sub(c); holder.updateMatrixWorld(true);
  const size = sz0.clone().multiplyScalar(unit);
  model.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => { m.fog = false; }); });
  // real vertices (subsampled) for the framing maths and the fill proof
  const pts = []; { const v = new THREE.Vector3(); model.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position) return;
    const a = o.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 1500)); o.updateWorldMatrix(true, false);
    for (let i = 0; i < a.count; i += step) { v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); pts.push(v.x, v.y, v.z); } }); }
  const ptsF = new Float32Array(pts);

  // ---- the alcove: a concrete recess with a back wall, two side walls, a ceiling and a wet floor that falls away into black
  const A = 1, floorY = -size.y / 2 - 0.09, top = Math.max(size.y / 2 + 1.0, 1.5), half = 1.45, backZ = -1.9;
  scene.fog = new THREE.FogExp2(0x000000, 0.27);
  const concrete = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512; const g = cv.getContext('2d');
    g.fillStyle = '#5a5a5e'; g.fillRect(0, 0, 512, 512);
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 9000; i++) { const v = 60 + rnd() * 70 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},${0.05 + rnd() * 0.16})`; const r = 1 + rnd() * 9; g.fillRect(rnd() * 512, rnd() * 512, r, r * (0.6 + rnd())); }
    g.fillStyle = 'rgba(0,0,0,.5)'; for (const y of [0, 256]) g.fillRect(0, y, 512, 3);       // board-form seams
    g.fillStyle = 'rgba(0,0,0,.55)'; for (const x of [128, 384]) for (const y of [64, 192, 320, 448]) { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }   // tie holes
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x4c4c52, map: concrete, bumpMap: concrete, bumpScale: 2.2, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.12 });
  const wall = (w, h, x, y, z, ry, rx = 0, rep = 1.4) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat.clone());
    m.material.map = m.material.bumpMap = concrete.clone(); m.material.map.needsUpdate = true; m.material.map.repeat.set(w / rep, h / rep);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); scene.add(m); return m; };
  const H = top - floorY, cy = (top + floorY) / 2, W = half * 2, D = -backZ + 6;
  wall(W, H, 0, cy, backZ, 0);                                          // back wall
  wall(D, H, -half, cy, backZ + D / 2, Math.PI / 2);                    // left
  wall(D, H, half, cy, backZ + D / 2, -Math.PI / 2);                    // right
  wall(W, D, 0, top, backZ + D / 2, 0, Math.PI / 2);                    // ceiling, facing down
  // the floor: dark wet concrete. A mirrored copy of the piece shows through it; the plane is huge so no edge is ever visible.
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x050506, map: concrete, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.84, envMapIntensity: 0.25 });
  floorMat.map = concrete.clone(); floorMat.map.needsUpdate = true; floorMat.map.repeat.set(10, 10);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = floorY; floor.renderOrder = 2; scene.add(floor);
  const mirror = new THREE.Group(), mpivot = new THREE.Group(); mirror.position.y = floorY * 2; mirror.scale.y = -1;
  const mclone = model.clone(true); const mholder = new THREE.Group(); mholder.scale.setScalar(unit); mholder.add(mclone); mpivot.add(mholder); mirror.add(mpivot); scene.add(mirror);
  // soft contact shadow where the piece stands
  const sh = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(0.5, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv); })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false, fog: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = floorY + 0.003; shadow.scale.set(Math.max(size.x, size.z) * 1.5, Math.max(size.x, size.z) * 1.5, 1); shadow.renderOrder = 3; scene.add(shadow);
  // a real fixture: an LED slot in the ceiling lip, in the room's colour, plus a faint beam and two haze banks
  const slot = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.02, 0.05), new THREE.MeshBasicMaterial({ color: accent, toneMapped: false, fog: false }));
  slot.position.set(0, top - 0.015, backZ + 0.15); scene.add(slot);
  const soft = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv); })();
  const haze = [[0.0, 0.1, -1.2, 2.6, 0.1], [0.4, -0.4, -0.5, 2.2, 0.07]].map(([x, y, z, s, o], i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s * 0.7), new THREE.MeshBasicMaterial({ map: soft, color: i ? 0x9db4cc : accent, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    m.position.set(x, y, z); m.userData.x0 = x; m.userData.ph = i * 2.1; m.renderOrder = 4; scene.add(m); return m; });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(0.5, top - floorY, 32, 1, true), new THREE.MeshBasicMaterial({ map: soft, color: accent, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  beam.position.set(0.55, (top + floorY) / 2, -1.0); beam.rotation.z = 0.12; beam.renderOrder = 4; scene.add(beam);
  rim.position.set(0.9, size.y * 0.5 + 0.3, -1.3); rimL.position.set(-1.1, size.y * 0.3, -1.1);
  wallSpot.position.set(0.2, 1.4, 2.4); wallSpot.target.position.set(0, 0, backZ);

  const orbit = createOrbit({ reduce });
  let w = 1, h = 1, dist = 3, running = true, raf = 0, last = performance.now(), dirty = true, tHaze = 0;
  const fov = camera.fov, ELEV = 6, FILL = 0.74;   // camera looks down 6 degrees; the piece spans 74% of the stage half-size (inside the 65-80% target)
  function resize() {
    const r = container.getBoundingClientRect(); w = Math.max(2, Math.round(r.width)); h = Math.max(2, Math.round(r.height));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    dist = fitDistance(ptsF, fov, w / h, FILL, orbit.pitch + ELEV); dirty = true;
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  // pointer drag (mouse and pen; touch is served by the Cycles frames on phones)
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; orbit.drag(e.clientX - drag.x, e.clientY - drag.y, w); drag.x = e.clientX; drag.y = e.clientY; dirty = true; });
  const up = (e) => { drag = null; canvas.style.cursor = ''; try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* gone */ } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); orbit.zoomBy(Math.exp(-e.deltaY * 0.01)); dirty = true; }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key];
    if (k) { e.preventDefault(); orbit.drag(k[0], k[1], w); dirty = true; } });

  function frame(now) {
    raf = running ? requestAnimationFrame(frame) : 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const before = orbit.yaw + orbit.pitch + orbit.zoom; orbit.step(dt);
    const moving = Math.abs(orbit.yaw + orbit.pitch + orbit.zoom - before) > 1e-4 || orbit.ty !== orbit.yaw;
    if (!reduce) { tHaze += dt; haze.forEach((m) => { m.position.x = m.userData.x0 + Math.sin(tHaze * 0.12 + m.userData.ph) * 0.18; }); }   // haze drifts slowly, no flicker
    if (!moving && !dirty && reduce) return;
    dirty = false;
    pivot.rotation.set(orbit.pitch * Math.PI / 180, orbit.yaw * Math.PI / 180, 0, 'XYZ'); mpivot.rotation.copy(pivot.rotation);
    const d = dist / orbit.zoom, e = ELEV * Math.PI / 180; camera.position.set(0, d * Math.sin(e), d * Math.cos(e)); camera.lookAt(0, -0.02, 0);
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);
  renderer.compile(scene, camera); stats.loadMs = Math.round(performance.now() - t0);
  onStatus('');

  return {
    stats, orbit, accent: cfg.accent, canvas,
    // share of the stage half-size the real vertices span at the current distance (worst yaw): the framing proof
    fill: () => extentFill(ptsF, fov, w / h, dist / orbit.zoom, orbit.pitch + ELEV),
    size: () => ({ w, h, dist }),
    setView(name) { orbit.setView(name); dirty = true; },
    tris: () => stats.tris,
    dispose() { running = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); pm.dispose();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
      canvas.remove(); },
  };
}
