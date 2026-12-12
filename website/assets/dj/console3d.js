// SURGE DJ 3D console: every control mesh in dj_console.glb bound to the controller (mouse, touch, multitouch,
// wheel), LEDs and meters driven from engine state, live canvas textures on the screen and jog displays.
import * as THREE from 'three';
import { createDJStage } from './stage3d.js';
import * as B from './bind-core.js';
import { drawJog } from './jog-draw.js';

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
    return { n, canvas: c, tex: texture(c, `d${n}_jog_display`), key: '' };
  });

  function paintJog(j, s) {
    const d = s.decks[j.n - 1];
    const ang = (d.time / 1.8) * 2 * Math.PI;
    const key = [d.name, Math.round(ang * 30), d.sync, s.master, d.slip, d.vinyl, d.loop.on, d.loop.out - d.loop.in, d.jumpBeats, d.hotcues.filter(Boolean).length, d.bpmNow.toFixed(1), d.timeRemain, logo.complete, !!s.ext].join();
    if (key === j.key) return;
    j.key = key;
    drawJog(j.canvas.getContext('2d'), s, j.n, logo.complete && logo.naturalWidth ? logo : null);
    j.tex.needsUpdate = true;
  }

  // ---- visuals from engine state
  const tmp = new THREE.Vector3(), q = new THREE.Quaternion();
  function visuals(now, dt) {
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

  function down(e) {
    if (e.button > 0 && e.button !== 2) return;
    const found = pick(e);
    canvas.setPointerCapture(e.pointerId);
    if (!found) { if (orbit.on) gestures.set(e.pointerId, { type: 'orbit', x: e.clientX, y: e.clientY, yaw: orbit.yaw, pitch: orbit.pitch }); return; }
    e.preventDefault();
    const { it } = found, { bind, cfg } = it, id = bind.ids[0];
    const g = { type: bind.kind, it, x: e.clientX, y: e.clientY, moved: 0 };
    gestures.set(e.pointerId, g);
    if (cfg.name === 'screen') { const p = screenUV(e); g.type = 'screen'; if (p) ctl.screenDown(e.pointerId, p.x, p.y); return; }
    if (cfg.name.endsWith('_jog_display')) { g.it = items.get(cfg.name.replace('display', 'wheel')); startJog(g, e); return; }
    if (bind.kind === 'jog') { startJog(g, e); return; }
    if (bind.kind === 'button') { it.down++; g.id = id; ctl.press(id); return; }
    if (bind.kind === 'encoder') { it.down++; g.steps = 0; g.a = e.clientX - e.clientY; ctl.press('br.rotary_press'); return; }
    if (e.button === 2 && /eq_(hi|mid|low)$/.test(id) && id.startsWith('mix.')) { ctl.press(id.replace('eq_', 'kill_')); gestures.delete(e.pointerId); return; }
    ctl.busy.add(id); g.id = id; g.start = ctl.value(id);
    const now = performance.now();
    if ((bind.kind === 'knob' || bind.kind === 'fader') && now - (lastTap.get(id) || 0) < 320) { ctl.set(id, B.defaultValue(id)); g.start = B.defaultValue(id); g.locked = true; }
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
    if (g.zone === 'top') ctl.press(`d${g.n}.jog_touch`);
  }

  function move(e) {
    const g = gestures.get(e.pointerId);
    if (!g) { hover(e); return; }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.moved = Math.max(g.moved, Math.hypot(dx, dy));
    if (g.type === 'orbit') { orbit.yaw = g.yaw - dx * 0.006; orbit.pitch = B.clamp(g.pitch + dy * 0.004, -0.15, 0.9); stage.setOrbit(orbit.yaw, orbit.pitch); }
    else if (g.type === 'screen') { const p = screenUV(e); if (p) ctl.screenMove(e.pointerId, p.x, p.y); }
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
    gestures.delete(e.pointerId);
    if (g.type === 'screen') ctl.screenUp(e.pointerId);
    else if (g.type === 'button') { g.it.down--; ctl.release(g.id); }
    else if (g.type === 'encoder') { g.it.down--; if (g.moved <= 6) ctl.release('br.rotary_press'); }
    else if (g.type === 'jog') { if (g.zone === 'top') ctl.release(`d${g.n}.jog_touch`); }
    else if (g.type === 'switch' || g.type === 'selector') { if (g.moved < 6) ctl.set(g.id, B.nextStep(g.it.cfg, ctl.value(g.id), e.shiftKey || e.button === 2 ? -1 : 1)); }
    if (g.id) ctl.busy.delete(g.id);
  }

  function wheel(e) {
    const found = pick(e);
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
    const found = pick(e);
    canvas.style.cursor = found ? (['knob', 'fader', 'jog', 'encoder'].includes(found.it.bind.kind) ? 'grab' : 'pointer') : orbit.on ? 'move' : 'default';
    const cfg = found?.it.cfg;
    tip.hidden = !cfg || cfg.name === 'screen';
    if (!tip.hidden) {
      const d = cfg.deck ? `DECK ${cfg.deck}  ` : cfg.channel ? `CH ${cfg.channel}  ` : '';
      tip.textContent = d + (cfg.label || cfg.name.replace(/^(d\d|ch\d)_/, '').replace(/_/g, ' ').toUpperCase());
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
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; });

  let last = performance.now();
  return {
    stage, items, rectOf, jogGeo, slotEnds, screenPoint,
    orbit(on) { orbit.on = on; if (!on) { orbit.yaw = orbit.pitch = 0; stage.setOrbit(0, 0); } },
    render(now) {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      visuals(now, dt);
      if (ctl.frame(now)) screenTex.needsUpdate = true;
      stage.render(now);
    },
  };
}
