// SURGE DJ 3D console: every control mesh in dj_console.glb bound to the controller (mouse, touch, multitouch,
// wheel), LEDs and meters driven from engine state, live canvas textures on the screen and jog displays.
import * as THREE from 'three';
import { createDJStage } from './stage3d.js';
import * as B from './bind-core.js';
import { drawJog } from './jog-draw.js';
import { classifyPair, pinchDelta, sectionAt, isDoubleTap, magnifierBox, labelOf, valueText, pickRes } from './zoom-core.js';

const RIG_URL = new URL('../3d/controls.json', import.meta.url);
const PAD_COLORS = { red: 0xe3141f, green: 0x22e070, orange: 0xff7a10, blue: 0x2458ff, white: 0xebe8e1, pink: 0xff4fa0, yellow: 0xffd400, cyan: 0x22d3ee };
const AXIS_Y = new THREE.Vector3(0, 1, 0);

export async function createConsole3D({ canvas, ctl }) {
  const [stage, rigFile] = await Promise.all([createDJStage(canvas), fetch(RIG_URL).then((r) => r.json())]);
  const rig = rigFile.controls;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const items = new Map();           // name -> {cfg, bind, node, home, quat, materials, glow}
  const pickable = [];

  for (const cfg of rig) {
    const node = stage.console.getObjectByName(cfg.name);
    if (!node) continue;
    const bind = B.meshBinding(cfg);
    const it = { cfg, bind, node, home: node.position.clone(), quat: node.quaternion.clone(), press: 0, down: 0, spin: 0, leds: [], segs: [] };
    node.traverse((o) => {
      o.userData.ctl = cfg.name;
      const n = o.material?.name || '';
      if (n.startsWith('led_') || n.startsWith('pad_')) it.leds.push(o.material);
      const s = /^seg_.*_(\d+)$/.exec(n);
      if (s) it.segs[+s[1]] = o.material;
    });
    items.set(cfg.name, it);
    if (bind.ids.length || bind.kind === 'display') pickable.push(node);
  }
  for (const it of items.values()) for (const m of it.leds) m.userData.base = m.emissive.clone();

  // ---- canvas textures: touchscreen and jog displays
  const texture = (canvasEl, meshName) => {
    const t = new THREE.CanvasTexture(canvasEl);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = stage.renderer.capabilities.getMaxAnisotropy();
    items.get(meshName).node.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ map: t, toneMapped: false }); });
    return t;
  };
  const screenTex = texture(ctl.screen, 'screen');
  const logo = new Image();
  logo.src = new URL('../brand/surge-wordmark.svg', import.meta.url).href;
  const jogs = [1, 2].map((n) => {
    const c = document.createElement('canvas'); c.width = c.height = 320;
    return { n, canvas: c, tex: texture(c, `d${n}_jog_display`), key: '', px: 320 };
  });
  // ---- live-drawn textures follow the zoom (task 121): the LCD canvas (1x..3x of 1280x800) and each jog display (320..1536 px) are
  // redrawn at the size they are SHOWN at, only when that size steps (pickRes has a dead band), and shrink back when zoomed out.
  const LCD_STEPS = [1, 1.5, 2, 3], JOG_STEPS = [320, 512, 768, 1024, 1536];
  let resTick = 0;
  function resize(tex, w, h, canvasEl) { canvasEl.width = w; canvasEl.height = h; tex.dispose(); tex.needsUpdate = true; }
  function followZoom() {
    if (resTick++ % 6) return;
    const dpr = stage.renderer.getPixelRatio();
    const lcd = pickRes(rectOf('screen').w * dpr / 1280, ctl.screenScale, LCD_STEPS);
    if (lcd !== ctl.screenScale && ctl.setScreenScale(lcd)) { screenTex.dispose(); screenTex.needsUpdate = true; }
    for (const j of jogs) {
      const px = pickRes(rectOf(`d${j.n}_jog_display`).w * dpr, j.px, JOG_STEPS);
      if (px !== j.px) { j.px = px; resize(j.tex, px, px, j.canvas); j.key = ''; }
    }
  }

  function paintJog(j, s) {
    const d = s.decks[j.n - 1];
    const ang = (d.time / 1.8) * 2 * Math.PI;
    const key = [d.name, Math.round(ang * 30), d.sync, s.master, d.slip, d.vinyl, d.loop.on, d.loop.out - d.loop.in, d.jumpBeats, d.hotcues.filter(Boolean).length, d.bpmNow.toFixed(1), d.timeRemain, logo.complete, !!s.ext, j.px].join();
    if (key === j.key) return;
    j.key = key;
    drawJog(j.canvas.getContext('2d'), s, j.n, logo.complete && logo.naturalWidth ? logo : null, j.px);
    j.tex.needsUpdate = true;
  }

  // ---- visuals from engine state
  const tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  function visuals(now, dt) {
    followZoom();
    const s = ctl.model().state, t = now / 1000;
    const lv = B.leds(s, t, still.matches, ctl.ui);
    for (const it of items.values()) {
      const { cfg, bind, node } = it;
      const l = lv[cfg.name];
      if (l) for (const m of it.leds) {
        if (l.color) m.emissive.setHex(PAD_COLORS[l.color]); else m.emissive.copy(m.userData.base);
        m.emissiveIntensity = l.level * (l.color ? 1.6 : 1.8);
      }
      const goal = it.down ? 1 : 0;
      it.press += (goal - it.press) * Math.min(1, dt * 28);
      const m = cfg.motion;
      if (m.type === 'press') {
        const depth = (m.range[1] / 1000) * it.press;
        node.position.copy(it.home).add(tmp.fromArray(m.axis_local_gltf).applyQuaternion(it.quat).multiplyScalar(depth));
      } else if (m.type === 'rotate' || m.type === 'rotate_steps') {
        const { rotateDeg } = B.motion(cfg, ctl.value(bind.ids[0]));
        node.quaternion.copy(it.quat).multiply(q.setFromAxisAngle(AXIS_Y, -rotateDeg * Math.PI / 180));
      } else if (m.type === 'slide' || m.type === 'slide_steps') {
        const { slideMm } = B.motion(cfg, ctl.value(bind.ids[0]));
        node.position.copy(it.home).add(tmp.fromArray(m.axis_local_gltf).multiplyScalar(slideMm / 1000));
      } else if (m.type === 'rotate_endless') {
        node.quaternion.copy(it.quat).multiply(q.setFromAxisAngle(AXIS_Y, -it.spin * 2 * Math.PI));
        if (cfg.name === 'br_rotary') node.position.copy(it.home).add(tmp.fromArray([0, -1, 0]).applyQuaternion(it.quat).multiplyScalar(0.0012 * it.press));
      }
      if (it.segs.length) {
        const meter = cfg.name === 'master_meter' ? Math.max(0, ...(ctl.dj.frame?.meters.master || [0])) : ctl.dj.frame?.meters[`ch${cfg.channel}`] || 0;
        const lit = s.decks.some((d) => d.playing) || ctl.dj.frame?.meters.master[0] > 0.001 ? B.meterSegments(meter) : 0;
        it.segs.forEach((mat, i) => { mat.emissiveIntensity = i < lit ? 1.7 : 0.08; });
      }
    }
    const steady = B.leds(s, 0, true, ctl.ui);
    stage.setGlow({
      d1Pads: Array.from({ length: 8 }, (_, i) => steady[`d1_pad_${i + 1}`].level),
      d2Pads: Array.from({ length: 8 }, (_, i) => steady[`d2_pad_${i + 1}`].level),
      screen: 0.55 + 0.09 * ctl.ui.bright,
    });
    jogs.forEach((j) => { paintJog(j, s); const k = 0.4 + 0.12 * ctl.ui.jogBright; items.get(`d${j.n}_jog_display`).node.traverse((o) => o.isMesh && o.material.color.setScalar(k)); });
  }

  // ---- picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  const toScreen = (v) => { const r = canvas.getBoundingClientRect(); const p = v.clone().project(stage.camera); return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height }; };
  const box = new THREE.Box3();
  function rectOf(name) {
    const node = items.get(name).node;
    node.updateWorldMatrix(true, true);
    box.setFromObject(node);
    const xs = [], ys = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) { const p = toScreen(tmp.set(x, y, z)); xs.push(p.x); ys.push(p.y); }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  function pick(e) {
    const p = local(e);
    ndc.set(p.x / p.w * 2 - 1, 1 - p.y / p.h * 2);
    ray.setFromCamera(ndc, stage.camera);
    const hit = ray.intersectObjects(pickable, true)[0];
    if (hit) return { it: items.get(hit.object.userData.ctl), hit };
    // small caps: allow a few pixels of slop (bigger for fingers)
    const slop = e.pointerType === 'touch' ? 14 : 5;
    let best = null, bd = slop;
    for (const node of pickable) {
      const r = rectOf(node.name);
      const d = Math.hypot(Math.max(r.x - e.clientX, 0, e.clientX - r.x - r.w), Math.max(r.y - e.clientY, 0, e.clientY - r.y - r.h));
      if (d < bd) { bd = d; best = items.get(node.name); }
    }
    return best && { it: best, hit: null };
  }

  /** Jog geometry on screen: centre and radius in px. */
  function jogGeo(it) {
    const c = toScreen(it.node.getWorldPosition(tmp));
    const r = rectOf(it.cfg.name).w / 2;
    return { x: c.x, y: c.y, r };
  }
  const screenUV = (e) => {
    const p = local(e);
    ndc.set(p.x / p.w * 2 - 1, 1 - p.y / p.h * 2);
    ray.setFromCamera(ndc, stage.camera);
    const hit = ray.intersectObject(items.get('screen').node, true)[0];
    return hit && { x: hit.uv.x * 1280, y: hit.uv.y * 800 };
  };
  /** Screen point of a 1280x800 touchscreen coordinate (for tests and hints). */
  function screenPoint(u, v) {
    let mesh;
    items.get('screen').node.traverse((o) => { if (o.isMesh) mesh = o; });
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
    const corner = (tu, tv) => {
      let best = 0, bd = 9;
      for (let i = 0; i < uv.count; i++) { const d = Math.hypot(uv.getX(i) - tu, uv.getY(i) - tv); if (d < bd) { bd = d; best = i; } }
      return new THREE.Vector3().fromBufferAttribute(pos, best).applyMatrix4(mesh.matrixWorld);
    };
    const a = corner(0, 0), b = corner(1, 0), c = corner(0, 1);
    return toScreen(a.clone().addScaledVector(b.sub(a), u / 1280).addScaledVector(c.sub(a.clone()), v / 800));
  }

  /** Screen points of a fader's min and max ends. */
  function slotEnds(it) {
    const axis = new THREE.Vector3().fromArray(it.cfg.motion.axis_local_gltf), m = it.cfg.motion;
    const at = (mm) => toScreen(it.node.parent.localToWorld(it.home.clone().addScaledVector(axis, (mm - m.home) / 1000)));
    return [at(m.range[0]), at(m.range[1])];
  }

  // ---- gestures (one per pointer)
  const gestures = new Map();
  const faderRange = (id) => (id.endsWith('.tempo') ? [-1, 1] : [0, 1]);
  const orbit = { on: false, yaw: 0, pitch: 0 };
  const lastTap = new Map();

  // ---- camera: zoom + pan window (zoom-core.js), double-tap focus, auto-follow. A camera gesture only ever starts on EMPTY plate
  // and only while no control is being played; touching a control cancels any camera gesture, so a pinch never changes a control.
  const zoom = stage.zoom;
  const ndcOf = (x, y) => { const r = canvas.getBoundingClientRect(); return { x: (x - r.left) / r.width * 2 - 1, y: 1 - (y - r.top) / r.height * 2 }; };
  const controlActive = () => [...gestures.values()].some((g) => g.type !== 'cam');
  let follow = false, lastUser = -1e9, lastEmptyTap = null, focusBack = null;
  const userMoved = () => { lastUser = performance.now(); };
  function zoomAtPx(x, y, factor) { if (controlActive()) return; userMoved(); const n = ndcOf(x, y); zoom.zoomAt(n.x, n.y, factor); }
  function viewChanged() { canvas.dispatchEvent(new CustomEvent('djview', { detail: { view: stage.view, zoom: zoom.goal.z } })); }
  /** Console section (deck1 / mixer / deck2 / screen) under a client point, or null off the console. */
  function sectionUnder(x, y) {
    const n = ndcOf(x, y);
    ndc.set(n.x, n.y);
    ray.setFromCamera(ndc, stage.camera);
    const t = (0.03 - ray.ray.origin.y) / ray.ray.direction.y;                // the faceplate is ~3 cm above the feet
    return t > 0 ? sectionAt((ray.ray.origin.x + ray.ray.direction.x * t) * 1000, -(ray.ray.origin.z + ray.ray.direction.z * t) * 1000) : null;
  }
  function focusAt(e) {
    const section = sectionUnder(e.clientX, e.clientY);
    if (!section) return;
    if (stage.view === section && focusBack) { stage.setView(focusBack); focusBack = null; }
    else { focusBack = stage.view === section ? 'all' : stage.view; stage.setView(section); }
    userMoved(); viewChanged();
  }
  // MOVE lock: every finger is a camera finger (one pans, two zoom), whatever is under it.
  let moveLock = false;
  const camGesture = (e, extra = {}) => ({ type: 'cam', pid: e.pointerId, touch: e.pointerType === 'touch', x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(),
    moved: 0, pinched: false, orbit: orbit.on && !e.shiftKey, yaw: orbit.yaw, pitch: orbit.pitch, ...extra });
  function startCam(e) {
    if (controlActive()) return;                                             // another finger is playing: this one is not a camera finger
    gestures.set(e.pointerId, camGesture(e));
  }

  // ---- two fingers that land together: pinch or play? (classifyPair in zoom-core.js). A control touched by a finger that is
  // younger than PAIR_AGE and still alone may turn out to be half of a pinch. Until the pair is decided, touch presses are held back
  // (arm/fire) and drags are not applied, so a pinch never moves a value or sounds a button. A gesture that has been playing for
  // longer than PAIR_AGE is never taken over.
  const PAIR_AGE = 300, PAIR_SETTLE = 300, PRESS_HOLD = 50;
  function arm(g, fn) {
    if (!g.touch) { g.fired = true; fn(); return; }
    g.pend = fn;
    if (g.pair?.state !== 'wait') g.pendT = setTimeout(() => fire(g), PRESS_HOLD);   // a pair decides for itself (toPlay / toPinch)
  }
  function fire(g) {
    clearTimeout(g.pendT);
    const f = g.pend; g.pend = null;
    if (f) { g.fired = true; f(); }
  }
  /** The one young touch gesture that a new finger could pair with, or null. */
  function pairMate(e) {
    if (e.pointerType !== 'touch' || moveLock || gestures.size !== 1) return null;
    const [g] = gestures.values();
    return g.touch && !g.pair && performance.now() - g.t < PAIR_AGE ? g : null;
  }
  function makePair(a, b) {
    const pair = { a, b, state: 'wait' };
    a.pair = b.pair = pair;
    clearTimeout(a.pendT); clearTimeout(b.pendT);
    pair.timer = setTimeout(() => {                                          // out of time: a slow pinch is still a pinch, anything else plays
      const r = classifyPair({ x: pair.a.x, y: pair.a.y }, { x: pair.b.x, y: pair.b.y }, { x: pair.a.lx, y: pair.a.ly }, { x: pair.b.lx, y: pair.b.ly }, { min: 4, give: 1e9 });
      if (r === 'pinch') toPinch(pair); else toPlay(pair);
    }, PAIR_SETTLE);
  }
  function toPlay(pair) {
    if (pair.state !== 'wait') return;
    pair.state = 'play'; clearTimeout(pair.timer);
    for (const g of [pair.a, pair.b]) if (g.type !== 'cam') fire(g);          // the held-back presses sound now
  }
  function toPinch(pair) {
    if (pair.state !== 'wait') return;
    pair.state = 'pinch'; clearTimeout(pair.timer);
    for (const g of [pair.a, pair.b]) {
      if (g.type === 'cam') { g.pinched = true; continue; }
      clearTimeout(g.pendT); clearTimeout(g.magTimer); magHide(g); g.pend = null;
      if (g.type === 'screen') { if (g.fired) ctl.screenUp(g.pid); }
      else if (g.type === 'button') { g.it.down--; if (g.fired) ctl.release(g.id); }
      else if (g.type === 'encoder') { g.it.down--; if (g.fired) ctl.release('br.rotary_press'); }
      else if (g.type === 'jog') { if (g.zone === 'top' && g.fired) ctl.release(`d${g.n}.jog_touch`); }
      if (g.id) { ctl.busy.delete(g.id); if (g.reset) ctl.set(g.id, g.orig); lastTap.delete(g.id); }  // put back a double-tap reset
      gestures.set(g.pid, camGesture({ pointerId: g.pid, pointerType: 'touch', clientX: g.x, clientY: g.y, shiftKey: false }, { lx: g.lx, ly: g.ly, pinched: true, pair }));
    }
    const [a, b] = [gestures.get(pair.a.pid), gestures.get(pair.b.pid)];
    pair.a = a; pair.b = b;
    a.pair = b.pair = pair;
    // catch the zoom up with what the fingers did while the pair was being decided (the fingers drive it directly)
    const d = pinchDelta([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], [{ x: a.lx, y: a.ly }, { x: b.lx, y: b.ly }]);
    const n = ndcOf(d.mid.x, d.mid.y), r = canvas.getBoundingClientRect();
    userMoved(); zoom.zoomAt(n.x, n.y, d.factor); zoom.panBy(d.dx / r.width * 2, -d.dy / r.height * 2); zoom.jump();
  }
  function judge(pair) {
    const { a, b } = pair;
    const r = classifyPair({ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: a.lx, y: a.ly }, { x: b.lx, y: b.ly });
    if (r === 'pinch') toPinch(pair); else if (r === 'play') toPlay(pair);
  }
  function moveCam(e, g) {
    const prev = { x: g.lx, y: g.ly };
    g.lx = e.clientX; g.ly = e.clientY;
    if (g.pair?.state === 'play') return;                                    // this finger rests on a plate while the other plays a control
    const other = [...gestures.entries()].find(([id, o]) => o.type === 'cam' && id !== e.pointerId)?.[1];
    if (other) {                                                             // two empty-plate fingers: pinch + two-finger drag
      const d = pinchDelta([prev, { x: other.lx, y: other.ly }], [{ x: g.lx, y: g.ly }, { x: other.lx, y: other.ly }]);
      const r = canvas.getBoundingClientRect(), n = ndcOf(d.mid.x, d.mid.y);
      g.pinched = other.pinched = true; userMoved();
      zoom.zoomAt(n.x, n.y, d.factor);
      zoom.panBy(d.dx / r.width * 2, -d.dy / r.height * 2);
      zoom.jump();                                                           // fingers drive it directly: no lag under the pinch
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.orbit) { orbit.yaw = g.yaw - dx * 0.006; orbit.pitch = B.clamp(g.pitch + dy * 0.004, -0.15, 0.9); stage.setOrbit(orbit.yaw, orbit.pitch); }
    else if (zoom.goal.z > 1.001 && g.moved > 3) { const r = canvas.getBoundingClientRect(); userMoved(); zoom.panBy((g.lx - prev.x) / r.width * 2, -(g.ly - prev.y) / r.height * 2); zoom.jump(); }
  }
  function followTo(it) {
    if (!follow || performance.now() - lastUser < 5000) return;              // the user's own camera moves win: pause for 5 s
    const r = rectOf(it.cfg.name), s = ndcOf(r.cx, r.cy), z = zoom.goal;
    if (Math.abs(s.x) < 0.55 && Math.abs(s.y) < 0.55 && z.z >= 1.5) return;
    zoom.centerOn(s.x / z.z + z.ox, s.y / z.z + z.oy, Math.max(z.z, Math.min(1.8, zoom.max)));
  }

  // ---- touch magnifier: hold a control and a live enlarged view with its value appears ABOVE the finger
  const MAG = 150;
  const mag = document.createElement('div');
  mag.className = 'mag'; mag.hidden = true;
  mag.innerHTML = `<canvas width="${MAG}" height="${MAG}"></canvas><b></b><i></i>`;
  document.body.appendChild(mag);
  const st = document.createElement('style');
  st.textContent = `.mag{position:fixed;z-index:6;width:${MAG}px;pointer-events:none;background:#050508f2;border:1px solid #ebe8e155;box-shadow:0 6px 24px #000a}
.mag[hidden]{display:none}.mag canvas{display:block;width:${MAG}px;height:${MAG}px}.mag b{display:block;padding:4px 6px 0;font-size:11px;font-weight:400;color:#ebe8e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mag i{display:block;padding:1px 6px 5px;font-style:normal;font-size:15px;color:#e3141f}`;
  document.head.appendChild(st);
  const magCtx = mag.querySelector('canvas').getContext('2d');
  let magG = null;
  const magKinds = ['knob', 'fader', 'switch', 'selector', 'encoder', 'button'];
  function magShow(g) { if (gestures.get(g.pid) === g) { magG = g; mag.hidden = false; } }
  function magHide(g) { if (!g || magG === g) { magG = null; mag.hidden = true; } }
  function magDraw() {
    if (!magG) return;
    const g = magG, cfg = g.it.cfg, r = rectOf(cfg.name), cr = canvas.getBoundingClientRect(), k = canvas.width / cr.width;
    const side = B.clamp(Math.max(r.w, r.h) * 2.6, 60, 240);
    magCtx.fillStyle = '#050508'; magCtx.fillRect(0, 0, MAG, MAG);
    magCtx.drawImage(canvas, (r.cx - side / 2 - cr.left) * k, (r.cy - side / 2 - cr.top) * k, side * k, side * k, 0, 0, MAG, MAG);
    mag.querySelector('b').textContent = labelOf(cfg);
    mag.querySelector('i').textContent = valueText(cfg, ctl.value(g.it.bind.ids[0])) || '\u00a0';
    const box = magnifierBox({ finger: { x: g.lx, y: g.ly }, w: MAG + 2, h: MAG + 44, vw: innerWidth, vh: innerHeight });
    mag.style.left = `${box.x}px`; mag.style.top = `${box.y}px`;
  }

  function down(e) {
    if (e.button > 0 && e.button !== 2) return;
    const found = moveLock ? null : pick(e);
    canvas.setPointerCapture(e.pointerId);
    const mate = pairMate(e);
    if (!found) {
      if (mate) {                                                            // a pinch finger on empty plate next to a young control finger
        const cg = camGesture(e); gestures.set(e.pointerId, cg);
        if (mate.type === 'cam') return;                                     // two camera fingers: the normal pinch
        makePair(mate, cg); return;
      }
      startCam(e); return;
    }
    e.preventDefault();
    if (!mate) for (const [pid, o] of gestures) if (o.type === 'cam') gestures.delete(pid);   // a finger on a control ends every camera gesture
    const { it } = found, { bind, cfg } = it, id = bind.ids[0];
    const g = { type: bind.kind, it, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0, pid: e.pointerId, touch: e.pointerType === 'touch', t: performance.now() };
    gestures.set(e.pointerId, g);
    if (mate) makePair(mate, g);
    if (e.pointerType !== 'mouse' && magKinds.includes(bind.kind) && cfg.name !== 'screen') g.magTimer = setTimeout(() => magShow(g), mate ? PAIR_SETTLE + 20 : 220);
    if (cfg.name === 'screen') { const p = screenUV(e); g.type = 'screen'; if (p) arm(g, () => ctl.screenDown(e.pointerId, p.x, p.y)); return; }
    if (cfg.name.endsWith('_jog_display')) { g.it = items.get(cfg.name.replace('display', 'wheel')); startJog(g, e); return; }
    if (bind.kind === 'jog') { startJog(g, e); return; }
    if (bind.kind === 'button') { it.down++; g.id = id; arm(g, () => ctl.press(id)); return; }
    if (bind.kind === 'encoder') { it.down++; g.steps = 0; g.a = e.clientX - e.clientY; arm(g, () => ctl.press('br.rotary_press')); return; }
    if (e.button === 2 && /eq_(hi|mid|low)$/.test(id) && id.startsWith('mix.')) { ctl.press(id.replace('eq_', 'kill_')); gestures.delete(e.pointerId); return; }
    ctl.busy.add(id); g.id = id; g.start = g.orig = ctl.value(id);
    const now = performance.now();
    if ((bind.kind === 'knob' || bind.kind === 'fader') && !mate && now - (lastTap.get(id) || 0) < 320) { ctl.set(id, B.defaultValue(id)); g.start = B.defaultValue(id); g.locked = true; g.reset = true; }
    lastTap.set(id, now);
    if (bind.kind === 'fader') {
      [g.a, g.b] = slotEnds(it);
      const [lo, hi] = faderRange(id), t = (g.start - lo) / (hi - lo);
      g.grab = { x: e.clientX - (g.a.x + (g.b.x - g.a.x) * t), y: e.clientY - (g.a.y + (g.b.y - g.a.y) * t) };   // no jump when the cap is grabbed
    }
  }

  function startJog(g, e) {
    g.type = 'jog'; g.n = g.it.cfg.deck;
    const geo = jogGeo(g.it);
    g.geo = geo; g.a = Math.atan2(e.clientY - geo.y, e.clientX - geo.x);
    g.zone = B.jogZone(Math.hypot(e.clientX - geo.x, e.clientY - geo.y) / geo.r) || 'ring';
    if (g.zone === 'top') arm(g, () => ctl.press(`d${g.n}.jog_touch`));
  }

  function move(e) {
    const g = gestures.get(e.pointerId);
    if (!g) { hover(e); return; }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.moved = Math.max(g.moved, Math.hypot(dx, dy));
    if (g.pair?.state === 'wait') {                                          // pinch or play? nothing is applied until it is decided
      g.lx = e.clientX; g.ly = e.clientY;
      judge(g.pair);
      if (g.pair.state === 'wait') return;
      if (g.pair.state === 'pinch') { const ng = gestures.get(e.pointerId); if (ng) moveCam(e, ng); return; }
    }
    if (g.type === 'cam') { moveCam(e, g); return; }
    g.lx = e.clientX; g.ly = e.clientY;
    if (g.type === 'screen') { const p = screenUV(e); if (p) ctl.screenMove(e.pointerId, p.x, p.y); }
    else if (g.type === 'jog') {
      const a = Math.atan2(e.clientY - g.geo.y, e.clientX - g.geo.x), d = B.revs(g.a, a);
      g.a = a;
      if (d) { g.it.spin += d; ctl.turn(`d${g.n}.${g.zone === 'top' ? 'jog_turn' : 'jog_ring'}`, d); }
    } else if (g.type === 'encoder') {
      if (g.moved > 6) ctl.cancel('br.rotary_press');
      const steps = Math.trunc((e.clientX - e.clientY - g.a) / 16);
      while (g.steps !== steps) { const s = Math.sign(steps - g.steps); g.steps += s; g.it.spin += s / 20; ctl.turn('br.rotary', s); }
    } else if (g.type === 'knob' && !g.locked) ctl.set(g.id, B.dragValue(g.start, dx, dy));
    else if (g.type === 'fader' && !g.locked) {
      const [lo, hi] = faderRange(g.id);
      ctl.set(g.id, B.slotValue(g.a, g.b, { x: e.clientX - g.grab.x, y: e.clientY - g.grab.y }, lo, hi));
    } else if (g.type === 'switch' || g.type === 'selector') {
      const steps = Math.trunc((dx - dy) / 24);
      if (steps !== (g.steps || 0)) { const dir = Math.sign(steps - (g.steps || 0)); g.steps = steps; ctl.set(g.id, B.nextStep(g.it.cfg, ctl.value(g.id), dir)); }
    }
  }

  function up(e) {
    const g = gestures.get(e.pointerId);
    if (!g) return;
    if (g.pair?.state === 'wait') toPlay(g.pair);                            // a finger lifted before it was a pinch: both are plain taps
    if (g.pend) { if (e.type === 'pointercancel') { clearTimeout(g.pendT); g.pend = null; } else fire(g); }
    if (g.pair?.state === 'play') { const o = g.pair.a === g ? g.pair.b : g.pair.a; if (o) o.pair = null; }
    gestures.delete(e.pointerId);
    clearTimeout(g.magTimer); magHide(g);
    if (g.type === 'cam') {
      const t = performance.now();
      if (e.type === 'pointerup' && !g.pinched && g.moved < 8 && t - g.t < 450) {      // a tap on empty plate; two close taps focus a section
        const tap = { t, x: e.clientX, y: e.clientY };
        if (isDoubleTap(lastEmptyTap, tap)) { lastEmptyTap = null; focusAt(e); } else lastEmptyTap = tap;
      }
      return;
    }
    if (g.type === 'screen') ctl.screenUp(e.pointerId);
    else if (g.type === 'button') { g.it.down--; ctl.release(g.id); }
    else if (g.type === 'encoder') { g.it.down--; if (g.moved <= 6) ctl.release('br.rotary_press'); }
    else if (g.type === 'jog') { if (g.zone === 'top') ctl.release(`d${g.n}.jog_touch`); }
    else if (g.type === 'switch' || g.type === 'selector') { if (g.moved < 6) ctl.set(g.id, B.nextStep(g.it.cfg, ctl.value(g.id), e.shiftKey || e.button === 2 ? -1 : 1)); }
    if (g.id) ctl.busy.delete(g.id);
    if (g.it && !controlActive()) followTo(g.it);
  }

  function wheel(e) {
    if (e.ctrlKey || e.metaKey) {                                            // Ctrl/Cmd + wheel and trackpad pinch: zoom toward the cursor
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoomAtPx(e.clientX, e.clientY, Math.exp(-B.clamp(dy, -80, 80) * 0.006));
      return;
    }
    const found = moveLock ? null : pick(e);
    if (!found) return;
    const { it } = found, { bind } = it, id = bind.ids[0], dir = e.deltaY < 0 ? 1 : -1;
    e.preventDefault();
    if (bind.kind === 'knob') ctl.set(id, B.clamp(ctl.value(id) + dir * 0.05, 0, 1));
    else if (bind.kind === 'fader') { const [lo, hi] = faderRange(id); ctl.set(id, B.clamp(ctl.value(id) + dir * (hi - lo) * (id.endsWith('.tempo') ? 0.005 : 0.05), lo, hi)); }
    else if (bind.kind === 'switch' || bind.kind === 'selector') ctl.set(id, B.nextStep(it.cfg, ctl.value(id), dir));
    else if (bind.kind === 'encoder') { it.spin += dir / 20; ctl.turn('br.rotary', -dir); }
    else if (bind.kind === 'jog') { it.spin += dir * 0.05; ctl.turn(`d${it.cfg.deck}.jog_turn`, dir * 0.05); }
    else if (it.cfg.name === 'screen') ctl.turn('br.rotary', -dir);
  }

  const tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
  function hover(e) {
    if (e.pointerType !== 'mouse') return;
    const found = moveLock ? null : pick(e);
    canvas.style.cursor = moveLock ? 'grab' : found ? (['knob', 'fader', 'jog', 'encoder'].includes(found.it.bind.kind) ? 'grab' : 'pointer') : orbit.on ? 'move' : 'default';
    const cfg = found?.it.cfg;
    tip.hidden = !cfg || cfg.name === 'screen';
    if (!tip.hidden) {
      const v = ['selector', 'switch'].includes(found.it.bind.kind) ? valueText(cfg, ctl.value(found.it.bind.ids[0])) : '';   // TRANS / PHASER etc. are not printed on the plate
      tip.textContent = labelOf(cfg) + (v ? `  \u00b7  ${v}` : '');
      tip.style.left = `${e.clientX + 14}px`; tip.style.top = `${e.clientY + 16}px`;
    }
  }

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // Safari on Mac: a trackpad pinch arrives as gesturestart / gesturechange (scale), not as wheel. Block page zoom only over the console.
  // Touch screens also fire these while our own pointer pinch runs: those are ignored (one source of zoom at a time).
  let gScale = 1;
  const touching = () => [...gestures.values()].some((g) => g.touch);
  canvas.addEventListener('gesturestart', (e) => { e.preventDefault(); gScale = 1; });
  canvas.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    if (touching() || !(e.scale > 0)) return;
    zoomAtPx(e.clientX ?? innerWidth / 2, e.clientY ?? innerHeight / 2, e.scale / gScale);
    gScale = e.scale;
  });
  canvas.addEventListener('gestureend', (e) => e.preventDefault());
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
  addEventListener('keydown', (e) => {                                       // + / - zoom, Home resets (Digit0 is a pad key; Ctrl/Cmd keep page zoom)
    if (canvas.hidden || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea,select')) return;
    const f = { Equal: 1.25, NumpadAdd: 1.25, Minus: 0.8, NumpadSubtract: 0.8 }[e.code];
    if (f) { e.preventDefault(); api.zoomBy(f); } else if (e.code === 'Home') { e.preventDefault(); api.resetZoom(); }
  });

  let last = performance.now();
  const api = {
    stage, items, rectOf, jogGeo, slotEnds, screenPoint, zoom,
    orbit(on) { orbit.on = on; if (!on) { orbit.yaw = orbit.pitch = 0; stage.setOrbit(0, 0); } },
    zoomBy(f) { if (controlActive()) return; userMoved(); zoom.zoomAt(0, 0, f); },
    resetZoom() { if (controlActive()) return; userMoved(); focusBack = null; zoom.reset(); },
    follow(on) { follow = !!on; },
    moveLock(on) { moveLock = !!on; canvas.classList.toggle('movelock', moveLock); canvas.style.cursor = moveLock ? 'grab' : 'default'; },
    get moving() { return moveLock; },
    sectionUnder,
    /** Name of the control a pointer at (x, y) would grab, or null on empty plate (used by the pointer tests). */
    pickAt(x, y, pointerType = 'mouse') { const f = pick({ clientX: x, clientY: y, pointerType }); return f ? f.it.cfg.name : null; },
    get following() { return follow; },
    get paused() { return follow && performance.now() - lastUser < 5000; },
    get magnifier() { return magG ? { label: mag.querySelector('b').textContent, value: mag.querySelector('i').textContent, box: mag.getBoundingClientRect() } : null; },
    render(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      visuals(now, dt);
      if (ctl.frame(now)) screenTex.needsUpdate = true;
      stage.render(now);
      magDraw();                                                             // same task as the render: the GL canvas is still readable
    },
  };
  return api;
}
