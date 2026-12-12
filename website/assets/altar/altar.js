// Drop Countdown Altar: a chrome thorn-and-cage sculpture that assembles as the next drop nears.
// createAltar(container, {dropAt:'2026-12-31T20:00:00+05:30', windowDays:14, dropNo:2, hdr:url})
import * as THREE from '../3d/three.module.min.js';

const HDR_URL = new URL('../3d/surge_studio.hdr', import.meta.url).href;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- minimal Radiance RGBE (.hdr) parser, handles new-style RLE ----
async function loadHDR(url, sat = 0.12) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let p = 0, line = () => { let s = ''; while (buf[p] !== 10) s += String.fromCharCode(buf[p++]); p++; return s; };
  while (line() !== '');
  const m = /-Y (\d+) \+X (\d+)/.exec(line()); const H = +m[1], W = +m[2];
  const half = new Uint16Array(W * H * 4), toH = THREE.DataUtils.toHalfFloat;
  const sl = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (buf[p] === 2 && buf[p + 1] === 2 && ((buf[p + 2] << 8) | buf[p + 3]) === W) {
      p += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < W) {
          let n = buf[p++];
          if (n > 128) { n -= 128; const v = buf[p++]; while (n--) sl[(x++) * 4 + c] = v; }
          else while (n--) sl[(x++) * 4 + c] = buf[p++];
        }
      }
    } else { for (let i = 0; i < W * 4; i++) sl[i] = buf[p++]; }
    const row = (H - 1 - y) * W * 4; // flip: DataTexture origin is bottom-left
    for (let x = 0; x < W; x++) {
      const e = sl[x * 4 + 3], f = e ? Math.pow(2, e - 136) : 0;
      let r = sl[x * 4] * f, g = sl[x * 4 + 1] * f, b = sl[x * 4 + 2] * f; const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; // neutral silver: keep only a trace of the studio tint
      half[row + x * 4] = toH(r); half[row + x * 4 + 1] = toH(g); half[row + x * 4 + 2] = toH(b); half[row + x * 4 + 3] = toH(1);
    }
  }
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ---- geometry helpers: tapered tube along a curve with custom radius profile ----
function taperTube(curve, r0, r1, seg = 28, rad = 14, cap = true, pow = 1) {
  const frames = curve.computeFrenetFrames(seg, false), pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), N = frames.normals[i], B = frames.binormals[i];
    let r = r0 + (r1 - r0) * Math.pow(t, pow); if (cap && i === seg) r = Math.max(r, 0.0008);
    for (let j = 0; j < rad; j++) {
      const a = j / rad * Math.PI * 2, s = Math.sin(a), co = Math.cos(a);
      pos.push(c.x + r * (co * N.x + s * B.x), c.y + r * (co * N.y + s * B.y), c.z + r * (co * N.z + s * B.z));
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * rad + j, b = i * rad + (j + 1) % rad, c2 = (i + 1) * rad + j, d = (i + 1) * rad + (j + 1) % rad;
    idx.push(a, c2, b, b, c2, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let _s = 7; const rnd = () => (_s = (_s * 16807) % 2147483647) / 2147483647;
const ease = (t) => t * t * (3 - 2 * t), easeOut = (t) => 1 - Math.pow(1 - t, 3);

export async function createAltar(container, opts = {}) {
  const cfg = Object.assign({ windowDays: 14, dropNo: 2, dropAt: new Date(Date.now() + 5 * 864e5).toISOString() }, opts);
  const dropAt = new Date(cfg.dropAt).getTime(), windowMs = cfg.windowDays * 864e5;
  container.classList.add('altar'); if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const canvas = document.createElement('canvas'); canvas.className = 'altar-canvas'; canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y';
  container.append(canvas);
  const hud = document.createElement('div'); hud.className = 'altar-hud';
  hud.innerHTML = '<div class="altar-count" role="timer" aria-live="off"></div><div class="altar-sub"></div>';
  container.append(hud);
  const countEl = hud.firstChild, subEl = hud.lastChild;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
  const pm = new THREE.PMREMGenerator(renderer);
  let envTex = null;
  try { const hdr = await loadHDR(cfg.hdr || HDR_URL); envTex = pm.fromEquirectangular(hdr).texture; scene.environment = envTex; hdr.dispose(); }
  catch (e) { console.warn('altar: HDR failed', e); }
  scene.environmentIntensity = 1.5;
  const key = new THREE.DirectionalLight(0xf4f6fa, 1.6); key.position.set(-3, 3, 2.5); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.4); fill.position.set(3, 1.5, 2); scene.add(fill);
  const back = new THREE.DirectionalLight(0xffffff, 1.0); back.position.set(0.5, 2, -4); scene.add(back);
  const rim = new THREE.PointLight(0xe3141f, 1.0, 10, 1.8); rim.position.set(2.2, 1.0, -2.2); scene.add(rim);
  const rim2 = new THREE.PointLight(0xe3141f, 0, 8, 1.8); rim2.position.set(-1.5, -0.4, -2.5); scene.add(rim2);

  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06 });
  const chromeDark = new THREE.MeshStandardMaterial({ color: 0xb9bcc4, metalness: 1, roughness: 0.16 });
  const root = new THREE.Group(); scene.add(root);
  const turn = new THREE.Group(); root.add(turn);

  // ---- sculpture: SURGE relic = twisted hex cage + hooked thorn spine + thorn-web arcs on a heavy plinth ----
  const pieces = [], H = 3.2, y0 = 0.25, y1 = 3.05;
  // dark steel plinth: low env reflection so the top face reads as dark gunmetal, not grey
  // (envMapIntensity only applies when the material has its own envMap, so give it one)
  const steel = new THREE.MeshStandardMaterial({ color: 0x050506, metalness: 0.95, roughness: 0.82, flatShading: true, envMap: envTex, envMapIntensity: 0.1 });
  const add = (geo, mat, home, rot, kind, ord) => {
    const m = new THREE.Mesh(geo, mat); m.position.copy(home); m.rotation.copy(rot); turn.add(m);
    pieces.push({ m, home: home.clone(), q: m.quaternion.clone(), kind, y: home.y, ord }); return m;
  };
  const NB = 7, cageR = (t) => 0.13 + 0.46 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.75), twist = 1.0;
  const cageAt = (a, t) => { const y = y0 + (y1 - y0) * t, r = cageR(t), th = a + twist * t; return V(Math.cos(th) * r, y, Math.sin(th) * r); };
  // plinth: low, heavy, faceted
  const pl = [[1.25, 0], [1.25, 0.1], [1.05, 0.2], [0.8, 0.3], [0.8, 0.32], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(pl, 8), steel, V(0, -0.32, 0), new THREE.Euler(0, 0.2, 0), 'base', 0);
  // hooked spine: rises from base inside the cage, tip hooks over
  const spineC = new THREE.CatmullRomCurve3([V(0, 0.05, 0), V(0.03, 0.7, 0.02), V(-0.04, 1.4, -0.02), V(0.02, 2.0, 0.03), V(0.22, 2.45, 0.05), V(0.45, 2.45, 0.02), V(0.52, 2.2, 0)]);
  add(taperTube(spineC, 0.12, 0.012, 60, 16, true, 0.9), chrome, V(0, 0, 0), new THREE.Euler(), 'spine', 1);
  // cage bars (slim, twisted), tapering top and bottom
  for (let i = 0; i < NB; i++) {
    const a = i / NB * Math.PI * 2, pts = []; for (let k = 0; k <= 16; k++) pts.push(cageAt(a, k / 16));
    add(taperTube(new THREE.CatmullRomCurve3(pts), 0.02, 0.02, 48, 8, false), chrome, V(0, 0, 0), new THREE.Euler(), 'bar', 2);
  }
  // rings: thin hex-ish bands joining the bars (follow the twist)
  [0.28, 0.52, 0.76].forEach((t, k) => {
    const pts = []; for (let s = 0; s < 7 * 4; s++) { const a = s / 28 * Math.PI * 2; pts.push(cageAt(a, t)); }
    const c = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1);
    const g = new THREE.TubeGeometry(c, 84, 0.026, 8, true);
    add(g, chrome, V(0, 0, 0), new THREE.Euler(), 'ring', 3);
  });
  // 3 groups of 3 rose thorns, hooking upward from the spine
  const THORN_SCALE = 1.5, THORN_R0 = 0.065 * THORN_SCALE; // inner rose thorns: 1.5x the first pass
  [0.7, 1.3, 1.9].forEach((y, g) => {
    for (let j = 0; j < 3; j++) {
      const a = j / 3 * Math.PI * 2 + g * 0.7, d = V(Math.cos(a), 0, Math.sin(a)), L = (0.62 - g * 0.07) * THORN_SCALE;
      const c = new THREE.CatmullRomCurve3([V(0, 0, 0), d.clone().multiplyScalar(L * 0.55).setY(-L * 0.05), d.clone().multiplyScalar(L * 0.8).setY(L * 0.25), d.clone().multiplyScalar(L * 0.72).setY(L * 0.65)]);
      add(taperTube(c, THORN_R0, 0.005, 22, 10, true, 0.7), chrome, V(0, y + j * 0.09, 0).add(d.clone().multiplyScalar(0.07)), new THREE.Euler(), 'thorn', 4);
    }
  });
  const SPURS_PER_ARC = 9;
  // thorn webs: two long arcs sweeping out and up from the cage bottom, last to lock in
  [1, -1].forEach((sd) => {
    const c = new THREE.CatmullRomCurve3([V(0.25 * sd, 0.3, 0.1 * sd), V(0.85 * sd, 0.12, 0.3), V(1.5 * sd, 0.4, 0.15 * sd), V(1.8 * sd, 1.0, -0.1), V(1.62 * sd, 1.7, -0.35)]);
    add(taperTube(c, 0.055, 0.004, 64, 12, true, 0.8), chrome, V(0, 0, 0), new THREE.Euler(), 'arc', 5);
    // hooked spurs along the arc, like the side webs on the tank print: each leaves the arc at an angle,
    // alternates sides (up/out, then down/back in depth) and hooks toward the tip; long near the web, tiny near the tip
    const ref = V(0, 0, 1);
    for (let k = 0; k < SPURS_PER_ARC; k++) {
      const t = 0.14 + 0.78 * (k / (SPURS_PER_ARC - 1)), P = c.getPointAt(t), T = c.getTangentAt(t);
      const n1 = new THREE.Vector3().crossVectors(T, ref).normalize(), n2 = new THREE.Vector3().crossVectors(T, n1).normalize();
      const side = k % 2 ? -1 : 1, dir = n1.clone().multiplyScalar(side * 0.85).addScaledVector(n2, (k % 3 - 1) * 0.5).normalize();
      const L = (0.34 - 0.2 * t) * (0.85 + 0.3 * rnd()), rArc = 0.055 + (0.004 - 0.055) * Math.pow(t, 0.8);
      const s = new THREE.CatmullRomCurve3([P.clone().addScaledVector(dir, -rArc * 0.3),
        P.clone().addScaledVector(dir, L * 0.45).addScaledVector(T, L * 0.05),
        P.clone().addScaledVector(dir, L * 0.8).addScaledVector(T, L * 0.3),
        P.clone().addScaledVector(dir, L * 0.82).addScaledVector(T, L * 0.62)]);
      add(taperTube(s, rArc * 0.95, 0.004, 16, 8, true, 0.7), chrome, V(0, 0, 0), new THREE.Euler(), 'spur', 6);
    }
  });
  // scatter poses + ordering from the base up
  pieces.sort((a, b) => a.ord - b.ord || a.y - b.y);
  const N = pieces.length, W = 0.3;
  pieces.forEach((pc, i) => {
    const a = rnd() * Math.PI * 2, r = 1.6 + rnd() * 1.6;
    pc.s0 = pc.kind === 'base' ? pc.home.clone().add(V(0, -2.5, 0)) : V(Math.cos(a) * r, -0.4 + rnd() * 4.2, Math.sin(a) * r);
    pc.q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
    pc.start = i / (N - 1) * (1 - W); pc.ph = rnd() * 6.28;
  });

  // ---- state ----
  let target = 0, shown = 0, auto = true, tiltX = 0, tiltY = 0, tx = 0, ty = 0, spin = 0, visible = true, time = 0, spinLock = false;
  const q = new THREE.Quaternion();
  function pose(p, t) {
    for (const pc of pieces) {
      const u = Math.min(1, Math.max(0, (p - pc.start) / W)), e = easeOut(u);
      pc.m.position.lerpVectors(pc.s0, pc.home, e);
      if (u < 1 && !reduce) pc.m.position.y += Math.sin(t * 0.7 + pc.ph) * 0.06 * (1 - e);
      q.copy(pc.q0).slerp(pc.q, ease(u)); pc.m.quaternion.copy(q);
      pc.m.scale.setScalar(0.35 + 0.65 * Math.min(1, u * 3));
    }
  }
  const api = {
    get progress() { return shown; },
    setProgress(p, snap = true) { auto = false; target = Math.min(1, Math.max(0, p)); if (snap || reduce) { shown = target; } updateText(); api.render(); },
    resize,
    setSpin(a) { spin = a; spinLock = true; api.render(); }, // fixed turn angle (captures); the slow auto-turn stops
    render() { turn.rotation.y = spin; root.rotation.set(tiltX, 0, 0); root.rotation.y = tiltY; pose(shown, time); renderer.render(scene, camera); },
    destroy() { cancelAnimationFrame(raf); clearInterval(iv); ro.disconnect(); renderer.dispose(); canvas.remove(); hud.remove(); },
    frameStats: { n: 0, sum: 0, max: 0 }, pieces: N,
    spec: { spurs: pieces.filter((p) => p.kind === 'spur').length, thornR0: THORN_R0, thornScale: THORN_SCALE },
    // canvas-pixel position of a point on the plinth's front top face (for measuring how dark it reads)
    plinthTopScreen() {
      turn.rotation.y = spin; root.rotation.set(tiltX, tiltY, 0); root.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      let best = null;
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, w = turn.localToWorld(V(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62)); if (!best || w.z > best.z) best = w; }
      const p = best.project(camera); return { x: (p.x * 0.5 + 0.5) * canvas.width, y: (1 - (p.y * 0.5 + 0.5)) * canvas.height };
    },
  };

  function timeProgress() { return Math.min(1, Math.max(0, 1 - (dropAt - Date.now()) / windowMs)); }
  const pad = (n) => String(n).padStart(2, '0');
  function updateText() {
    const left = dropAt - Date.now(), dn = pad(cfg.dropNo);
    if (left <= 0) { countEl.textContent = `DROP ${dn} — LIVE`; subEl.textContent = 'INVITE-ONLY · THE ALTAR IS COMPLETE'; return; }
    const d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5), m = Math.floor(left % 36e5 / 6e4);
    countEl.textContent = `DROP ${dn} — ${pad(d)}d ${pad(h)}h ${pad(m)}m`;
    subEl.textContent = `ALTAR ${Math.round((auto ? timeProgress() : target) * 100)}% ASSEMBLED · MOCKUP`;
  }
  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    const narrow = w / h < 0.85;
    camera.position.set(0, 1.6, narrow ? 12.5 : 8.4); camera.fov = narrow ? 32 : 30; camera.lookAt(0, 1.25, 0); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }); io.observe(container);
  container.addEventListener('pointermove', (e) => {
    const r = container.getBoundingClientRect();
    ty = ((e.clientX - r.left) / r.width - 0.5) * 0.5; tx = ((e.clientY - r.top) / r.height - 0.5) * 0.18;
  });
  container.addEventListener('pointerleave', () => { tx = ty = 0; });

  let last = performance.now(), raf;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!visible) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now; time += dt;
    if (auto) target = timeProgress();
    shown = reduce ? target : shown + (target - shown) * Math.min(1, dt * 1.6);
    if (!reduce) { if (!spinLock) spin += dt * 0.18; tiltX += (tx - tiltX) * Math.min(1, dt * 3); tiltY += (ty - tiltY) * Math.min(1, dt * 3); }
    const t0 = performance.now(); api.render(); const ft = performance.now() - t0;
    const s = api.frameStats; s.n++; s.sum += dt * 1000; s.max = Math.max(s.max, dt * 1000); s.render = ft;
  }
  raf = requestAnimationFrame(frame);
  const iv = setInterval(updateText, 1000); updateText();
  shown = reduce ? timeProgress() : 0; // fly in from scattered on load
  window.__altar = api; return api;
}

export const altarCSS = `
.altar-hud{position:absolute;left:0;right:0;bottom:6%;text-align:center;pointer-events:none;color:#ebe8e1}
.altar-count{font-family:'Tektur','Michroma',sans-serif;font-weight:500;font-size:clamp(18px,3.2vw,34px);letter-spacing:.08em;text-transform:uppercase;text-shadow:0 0 18px rgba(0,0,0,.9)}
.altar-sub{margin-top:8px;font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:10px;letter-spacing:.2em;color:#e3141f}`;
