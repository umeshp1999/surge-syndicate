// SURGE size guide: the real tank (assets/3d/tank.glb) front-on, with measurement lines drawn on it in 3D.
// createSizeGuide(el, { size:'M', usual:'M', fit:'true' }) -> { setSize, setUsual, setFit, state, ready, destroy, debug }
// Measurements are PLACEHOLDER values (sizeguide-logic.js). Garment is neutral-lit so black cotton reads black.
import * as THREE from '../3d/three.module.min.js';
import { GLTFLoader } from '../3d/GLTFLoader.js';
import { findLandmarks } from './landmarks.js';
import { SIZES, SIZE_TABLE, MEASURES, FITS, recommend, measurementsFor, scaleFor } from './sizeguide-logic.js';

const BASE = 'M'; // the mesh stands for M
const URL3D = new URL('../3d/', import.meta.url);
const BONE = 0xebe8e1, BLOOD = 0xe3141f;

const CSS = `
.sg{--sg-bg:#141416;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:clamp(16px,3vw,40px);color:#ebe8e1;font:14px/1.45 Tektur,"Arial Narrow",system-ui,sans-serif;max-width:100%}
.sg *{box-sizing:border-box}
.sg-stage{position:relative;aspect-ratio:5/4;min-height:300px;background:var(--sg-bg);border:1px solid #2a2a2e;overflow:hidden;touch-action:pan-y}
.sg-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.sg-lab{position:absolute;left:0;top:0;transform:translate(-50%,-50%);padding:3px 7px;background:rgba(0,0,0,.78);border:1px solid #e3141f;color:#ebe8e1;font-size:11px;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;text-align:center;line-height:1.25;pointer-events:none}
.sg-lab b{display:block;font-size:14px;letter-spacing:.02em;color:#fff;font-weight:600}
.sg-ph{position:absolute;left:10px;bottom:8px;font:10px/1 monospace;letter-spacing:.14em;color:#9a9a9f;text-transform:uppercase;pointer-events:none}
.sg-panel{display:flex;flex-direction:column;gap:16px;min-width:0}
.sg-panel h3{margin:0 0 6px;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#9a9a9f;font-weight:500}
.sg-row{display:flex;flex-wrap:wrap;gap:6px}
.sg-btn{appearance:none;background:#0c0c0d;color:#ebe8e1;border:1px solid #3a3a3f;padding:9px 16px;min-width:48px;min-height:44px;font:inherit;letter-spacing:.1em;cursor:pointer}
.sg-btn:hover{border-color:#ebe8e1}
.sg-btn[aria-pressed=true]{background:#ebe8e1;color:#0a0a0a;border-color:#ebe8e1}
.sg-btn:focus-visible{outline:2px solid #e3141f;outline-offset:2px}
.sg table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}
.sg th,.sg td{padding:6px 8px;border-bottom:1px solid #26262a;text-align:right;font-weight:400}
.sg th:first-child,.sg td:first-child{text-align:left}
.sg thead th{font-size:11px;letter-spacing:.14em;color:#9a9a9f}
.sg td.on,.sg th.on{color:#fff;background:#1c1012}
.sg-rec{border:1px solid #e3141f;padding:12px 14px;background:#0c0c0d}
.sg-rec strong{font-size:18px;letter-spacing:.06em}
.sg-note{font-size:12px;color:#9a9a9f}
@media (max-width:820px){.sg{grid-template-columns:minmax(0,1fr)}.sg-stage{aspect-ratio:4/5}.sg-lab{font-size:9px;padding:2px 5px}.sg-lab b{font-size:12px}}
`;
let cssDone = false;
function injectCss() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }

const el$ = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export function createSizeGuide(root, opts = {}) {
  injectCss();
  const st = { size: opts.size || 'M', usual: opts.usual || opts.size || 'M', fit: opts.fit || 'true' };
  if (!SIZES.includes(st.size) || !SIZES.includes(st.usual) || !FITS.includes(st.fit)) throw new Error('createSizeGuide: bad size/usual/fit');
  root.classList.add('sg'); root.innerHTML = '';

  // ---------- DOM ----------
  const stage = el$('div', 'sg-stage'); stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', 'Front view of the SURGE x BAVA tank with chest, length, shoulder and armhole measurements');
  const canvas = el$('canvas'); stage.append(canvas);
  const labels = el$('div'); stage.append(labels);
  stage.append(el$('div', 'sg-ph', 'Placeholder measurements'));
  const panel = el$('div', 'sg-panel');
  const sizeRow = el$('div', 'sg-row'); sizeRow.setAttribute('role', 'group'); sizeRow.setAttribute('aria-label', 'Show size');
  const usualRow = el$('div', 'sg-row'); usualRow.setAttribute('role', 'group'); usualRow.setAttribute('aria-label', 'Your usual size');
  const fitRow = el$('div', 'sg-row'); fitRow.setAttribute('role', 'group'); fitRow.setAttribute('aria-label', 'Fit you want');
  const mkBtn = (txt, attr, val) => { const b = el$('button', 'sg-btn', txt); b.type = 'button'; b.dataset[attr] = val; return b; };
  SIZES.forEach((s) => sizeRow.append(mkBtn(s, 'sgSize', s)));
  SIZES.forEach((s) => usualRow.append(mkBtn(s, 'sgUsual', s)));
  [['true', 'True to size'], ['boxy', 'Boxy']].forEach(([f, t]) => fitRow.append(mkBtn(t, 'sgFit', f)));
  const table = el$('table'); const rec = el$('div', 'sg-rec'); rec.setAttribute('aria-live', 'polite');
  const sec = (title, node) => { const d = el$('div'); d.append(el$('h3', '', title), node); return d; };
  panel.append(sec('Size shown', sizeRow), sec('Your usual size', usualRow), sec('Fit you want', fitRow), rec, table,
    el$('p', 'sg-note', 'Flat garment measurements in cm. Placeholder values until the pattern spec is final; allow ±1.5 cm.'));
  root.append(stage, panel);

  // ---------- 3D ----------
  let renderer = null, scene, cam, garment, lineGroup, lm = null, disposed = false, hasGL = true;
  let sx = 1, sy = 1, frameHalfH = 0.5, frameHalfW = 0.6, cx = 0, cy = 0;
  const mats = { line: new THREE.MeshBasicMaterial({ color: BONE, depthTest: false, transparent: true, opacity: 0.95 }),
                 tick: new THREE.MeshBasicMaterial({ color: BLOOD, depthTest: false }),
                 ext: new THREE.MeshBasicMaterial({ color: BONE, depthTest: false, transparent: true, opacity: 0.35 }) };
  const THICK = 0.0042;
  const segs = [];
  const labelEls = {};
  MEASURES.forEach((m) => { const l = el$('div', 'sg-lab'); l.dataset.sgLabel = m.key; labels.append(l); labelEls[m.key] = l; });
  let showLines = true;

  const ready = new Promise((resolve, reject) => {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
    } catch (e) { hasGL = false; stage.append(el$('p', 'sg-note', 'Live 3D needs WebGL. The table still has every measurement.')); resolve(false); return; }
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    // neutral white studio: no coloured lights anywhere, so black cotton stays black
    scene.add(new THREE.HemisphereLight(0xffffff, 0x808080, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 1.0); key.position.set(0.6, 1.2, 2.5); scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3); fill.position.set(-1.4, 0.2, 1.8); scene.add(fill);
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); cam.position.set(0, 0, 4); // orthographic: lines sit exactly on the silhouette
    const tl = new THREE.TextureLoader();
    const tex = (f, srgb) => { const t = tl.load(new URL(f, URL3D).href); t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const mat = new THREE.MeshStandardMaterial({ map: tex('tank_thorn_color.webp', true), normalMap: tex('tank_thorn_normal.webp'), normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.82, metalness: 0, envMapIntensity: 0, side: THREE.DoubleSide });
    new GLTFLoader().load(new URL('tank.glb', URL3D).href, (g) => {
      if (disposed) return;
      let geo; g.scene.traverse((o) => { if (o.isMesh) geo = o.geometry; });
      geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3()); geo.translate(-c.x, -c.y, -c.z); geo.computeVertexNormals();
      lm = findLandmarks(geo.attributes.position.array);
      garment = new THREE.Mesh(geo, mat); scene.add(garment);
      lineGroup = new THREE.Group(); lineGroup.position.z = 1; scene.add(lineGroup);
      build(); resize(); draw();
      resolve(true);
    }, undefined, (e) => reject(e));
  });
  ready.catch(() => {});

  function seg(a, b, mat, w = THICK) { // thin plane between two points (z fixed in front of the garment)
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len + w, w), mat);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0); m.rotation.z = Math.atan2(dy, dx); m.renderOrder = 10; lineGroup.add(m); return m;
  }
  function dim(a, b, tickDir) { // a dimension line with red end ticks perpendicular to it
    seg(a, b, mats.line);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len, t = 0.018;
    for (const p of [a, b]) seg([p[0] - nx * t, p[1] - ny * t], [p[0] + nx * t, p[1] + ny * t], mats.tick, THICK * 1.3);
  }
  const P = {}; // model-space (scaled) endpoints of every line, for labels + debug
  function build() {
    while (lineGroup.children.length) { const o = lineGroup.children.pop(); o.geometry.dispose(); }
    const k = scaleFor(st.size, BASE); sx = k.chest; sy = k.length;
    garment.scale.set(sx, sy, sx);
    const X = (x) => x * sx, Y = (y) => y * sy;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const c = lm.chest, s = lm.shoulder, top = Y(lm.maxY), hem = Y(lm.minY);
    const xl = Math.min(X(c.x0), X(s.x0)), xr = Math.max(X(c.x1), X(s.x1)), off = 0.07;
    P.chest = [[X(c.x0), Y(c.y)], [X(c.x1), Y(c.y)]]; dim(...P.chest);
    P.shoulder = [[X(s.x0), Y(s.y)], [X(s.x1), Y(s.y)]]; dim(...P.shoulder);
    P.length = [[xr + off, top], [xr + off, hem]]; dim(...P.length);
    P.armhole = [[xl - off, Y(s.y)], [xl - off, Y(c.y)]]; dim(...P.armhole);
    // thin extension lines from the garment features out to the offset dimension lines
    seg([X(s.x1), top], [xr + off, top], mats.ext, THICK * 0.7); seg([X(c.x1), hem], [xr + off, hem], mats.ext, THICK * 0.7);
    seg([X(s.x0), Y(s.y)], [xl - off, Y(s.y)], mats.ext, THICK * 0.7); seg([X(c.x0), Y(c.y)], [xl - off, Y(c.y)], mats.ext, THICK * 0.7);
    P.mid = Object.fromEntries(Object.entries(P).filter(([k2]) => k2 !== 'mid').map(([k2, v]) => [k2, mid(v[0], v[1])]));
    // frame: fit the largest size (XL) so switching sizes does not rescale the view
    const kx = scaleFor('XL', BASE), fw = (lm.chest.x1 - lm.chest.x0) * kx.chest / 2 + 0.07 + 0.17, fh = lm.height * kx.length / 2 * 1.08;
    frameHalfW = fw; frameHalfH = fh; cx = 0; cy = (lm.maxY + lm.minY) * 0 ;
    lineGroup.visible = showLines;
    garment.position.set(0, 0, 0);
    updateLabels();
  }

  function resize() {
    if (!renderer) return;
    const w = stage.clientWidth || 600, h = stage.clientHeight || 480, aspect = w / h;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    let hw = frameHalfW, hh = frameHalfH; if (hw / hh < aspect) hw = hh * aspect; else hh = hw / aspect;
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh; cam.updateProjectionMatrix();
  }
  const proj = (p) => { const v = new THREE.Vector3(p[0], p[1], 0).project(cam); return [(v.x + 1) / 2 * stage.clientWidth, (1 - v.y) / 2 * stage.clientHeight]; };
  function updateLabels() {
    const rows = measurementsFor(st.size);
    for (const r of rows) {
      const l = labelEls[r.key]; l.innerHTML = `${r.label}<b>${r.cm} cm</b>`; l.style.display = showLines && lm ? '' : 'none';
      if (!P.mid) continue;
      const A = P[r.key][0], B = P[r.key][1], narrow = stage.clientWidth < 520,
        t = r.key === 'chest' ? (narrow ? 0.5 : 0.2) : r.key === 'armhole' ? 0.3 : 0.5; // chest pill sits on plain cotton left of the print (centred on narrow stages); armhole pill rides high so the two never collide
      const [px, py] = proj([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
      // chest/shoulder pills sit above their line, length/armhole pills sit outside beside theirs
      const dy = r.key === 'chest' || r.key === 'shoulder' ? -22 : 0;
      l.style.left = px + 'px'; l.style.top = (py + dy) + 'px';
    }
  }
  function draw() { if (!renderer || disposed || !garment) return; updateLabels(); renderer.render(scene, cam); }
  let raf = 0; const queue = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  const ro = new ResizeObserver(() => { resize(); queue(); }); ro.observe(stage);

  // ---------- UI state ----------
  function sync() {
    for (const b of sizeRow.children) b.setAttribute('aria-pressed', String(b.dataset.sgSize === st.size));
    for (const b of usualRow.children) b.setAttribute('aria-pressed', String(b.dataset.sgUsual === st.usual));
    for (const b of fitRow.children) b.setAttribute('aria-pressed', String(b.dataset.sgFit === st.fit));
    const r = recommend(st.usual, st.fit);
    rec.innerHTML = `<div class="sg-note">We recommend</div><strong data-sg-rec>${r.size}</strong><div>${r.note}</div>`;
    const head = '<tr><th></th>' + SIZES.map((s) => `<th class="${s === st.size ? 'on' : ''}">${s}</th>`).join('') + '</tr>';
    const body = MEASURES.map((m) => `<tr><td>${m.label}</td>` + SIZES.map((s) => `<td class="${s === st.size ? 'on' : ''}">${SIZE_TABLE[s][m.key]}</td>`).join('') + '</tr>').join('');
    table.innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  }
  function setSize(s) { if (!SIZES.includes(s)) throw new Error('bad size ' + s); st.size = s; if (garment) { build(); resize(); } sync(); queue(); root.dispatchEvent(new CustomEvent('sizeguide:size', { detail: { size: s } })); }
  function recompute() { const r = recommend(st.usual, st.fit); setSize(r.size); }
  function setUsual(s) { if (!SIZES.includes(s)) throw new Error('bad size ' + s); st.usual = s; recompute(); }
  function setFit(f) { if (!FITS.includes(f)) throw new Error('bad fit ' + f); st.fit = f; recompute(); }
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sgSize) setSize(b.dataset.sgSize); else if (b.dataset.sgUsual) setUsual(b.dataset.sgUsual); else if (b.dataset.sgFit) setFit(b.dataset.sgFit);
  });
  sync();

  return {
    ready, setSize, setUsual, setFit,
    state: () => ({ ...st, recommended: recommend(st.usual, st.fit).size, webgl: hasGL, ready: !!garment }),
    destroy() { disposed = true; ro.disconnect(); cancelAnimationFrame(raf); renderer && renderer.dispose(); root.innerHTML = ''; root.classList.remove('sg'); },
    // test hooks: line endpoints in stage pixels, toggle lines, re-render
    debug: {
      lines: () => Object.fromEntries(MEASURES.map((m) => [m.key, P[m.key] ? P[m.key].map(proj) : null])),
      stageRect: () => stage.getBoundingClientRect().toJSON(),
      showLines: (v) => { showLines = v; if (lineGroup) lineGroup.visible = v; draw(); },
      render: draw, landmarks: () => lm, scale: () => ({ sx, sy }),
    },
  };
}
