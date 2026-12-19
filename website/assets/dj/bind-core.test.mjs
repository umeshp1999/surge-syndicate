// node --test: how every console control maps to engine ids, motion, gestures, keys and LEDs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONTROLS, Core } from './core.js';
import * as B from './bind-core.js';
import { SCREEN_IDS } from './screen-core.js';
import { PRO_PANEL_IDS } from './pro-ids.js';

const rig = JSON.parse(fs.readFileSync(new URL('../3d/controls.json', import.meta.url))).controls;
const by = Object.fromEntries(rig.map((c) => [c.name, c]));
const ids = new Set(CONTROLS.map((c) => c.id));

test('every engine control id is reachable from a mesh or from the touchscreen', () => {
  const mesh = new Set(rig.flatMap((c) => B.meshBinding(c).ids));
  const missing = [...ids].filter((id) => !mesh.has(id) && !SCREEN_IDS.includes(id) && !PRO_PANEL_IDS.includes(id));
  assert.deepEqual(missing, []);
});

test('every mesh binding names real engine ids and a known gesture kind', () => {
  for (const c of rig) {
    const b = B.meshBinding(c);
    for (const id of b.ids) assert.ok(ids.has(id), `${c.name} -> unknown ${id}`);
    assert.ok(['button', 'knob', 'fader', 'switch', 'selector', 'encoder', 'jog', 'display', 'static'].includes(b.kind), c.name);
    if (c.engine.length) assert.notEqual(b.kind, 'static', c.name);
  }
});

test('knob drag: 200 px up = full turn of the range, sideways also works, clamped', () => {
  assert.equal(B.dragValue(0.5, 0, -100), 1);
  assert.equal(B.dragValue(0.5, 0, 100), 0);
  assert.equal(B.dragValue(0.5, 50, 0), 0.75);
  assert.equal(B.dragValue(0.9, 0, -400), 1);
});

test('knob angle: value 0.5 is the detent, range ends at +-135 deg', () => {
  assert.equal(B.motion(by.ch1_trim, 0.5).rotateDeg, 0);
  assert.equal(B.motion(by.ch1_trim, 0).rotateDeg, -135);
  assert.equal(B.motion(by.ch1_trim, 1).rotateDeg, 135);
});

test('fader slide offsets match the rig: channel fader home is the bottom, tempo + is away from the DJ', () => {
  assert.equal(B.motion(by.ch1_fader, 0).slideMm, 0);        // home -22 = value 0
  assert.equal(B.motion(by.ch1_fader, 1).slideMm, 44);
  assert.equal(B.motion(by.crossfader, 0.5).slideMm, 0);
  assert.equal(B.motion(by.crossfader, 0).slideMm, -22);
  assert.equal(B.motion(by.d1_tempo, 1).slideMm, 43);        // tempo value -1..1
  assert.equal(B.motion(by.d1_tempo, -1).slideMm, -43);
});

test('fader value from a pointer projected on the slot: travel length = full range', () => {
  // slot runs from screen point a (min) to b (max)
  assert.equal(B.slotValue({ x: 10, y: 100 }, { x: 10, y: 0 }, { x: 40, y: 75 }, 0, 1), 0.25);
  assert.equal(B.slotValue({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: -20, y: 0 }, -1, 1), -1);
});

test('switches and selectors step to the engine value of the chosen position', () => {
  assert.equal(B.motion(by.ch1_input, 0).slideMm, -3);
  assert.equal(B.motion(by.ch1_input, 2).slideMm, 3);
  assert.equal(B.motion(by.beatfx_select, 0).rotateDeg, -150);
  assert.equal(B.motion(by.beatfx_select, 13).rotateDeg, 150);
  // printed order A, B, MIC, AUX, 1, 2, MASTER maps to engine channel numbers
  assert.deepEqual(B.FX_CH_ORDER, [3, 4, 5, 6, 0, 1, 2]);
  assert.equal(B.motion(by.beatfx_channel, 2).rotateDeg, 90);   // MASTER is the last printed position
  assert.equal(B.nextStep(by.ch1_input, 2, 1), 0);              // a click cycles and wraps
  assert.equal(B.nextStep(by.beatfx_channel, 2, 1), 3);         // MASTER -> A
});

test('jog: centre and platter are the touch top, the rim is the pitch-bend ring', () => {
  assert.equal(B.jogZone(0.2), 'top');
  assert.equal(B.jogZone(0.75), 'top');
  assert.equal(B.jogZone(0.9), 'ring');
  assert.equal(B.jogZone(1.2), null);
});

test('clockwise finger movement is forward (positive revolutions), across the +-180 seam too', () => {
  // screen coordinates (y down): angle grows clockwise
  assert.ok(Math.abs(B.revs(0, Math.PI / 2) - 0.25) < 1e-9);
  assert.ok(Math.abs(B.revs(3.1, -3.1) - (2 * Math.PI - 6.2) / (2 * Math.PI)) < 1e-9);
  assert.ok(B.revs(1, 0.5) < 0);
});

test('keyboard map: only real ids, no key bound twice, both decks have transport and 8 pads', () => {
  const codes = Object.keys(B.KEYMAP);
  for (const code of codes) assert.ok(ids.has(B.KEYMAP[code].id), `${code} -> ${B.KEYMAP[code].id}`);
  const bound = new Set(codes.map((k) => B.KEYMAP[k].id));
  for (const d of ['d1', 'd2']) for (const s of ['play', 'cue', 'sync', 'pad1', 'pad2', 'pad3', 'pad4', 'pad5', 'pad6', 'pad7', 'pad8']) assert.ok(bound.has(`${d}.${s}`), `${d}.${s}`);
  assert.ok(bound.has('mix.crossfader'));
});

const lit = (state, t = 0, still = false) => B.leds(state, t, still);
const stateOf = (fn) => { const c = new Core({ sr: 8000 }); const L = new Float32Array(8000 * 20); for (let i = 0; i < L.length; i += 4000) L[i] = 0.8; c.addTrack({ name: 'a', bpm: 120, firstBeat: 0, sr: 8000, L, R: L }); c.loadTrack(1, c.library[0]); fn(c); c.render(256); return c.getState(); };

test('LEDs follow the engine: play, sync, master, key lock, pad mode, hot cues and loops', () => {
  const idle = lit(stateOf(() => {}));
  const s = lit(stateOf((c) => { c.press('d1.play'); c.press('d1.pad2'); c.release('d1.pad2'); c.press('d1.quantize'); }));
  assert.equal(s.d1_play.level, 1);
  assert.equal(s.d1_master.level, 1);
  assert.equal(s.d1_quantize.level, 1);
  assert.equal(s.d1_master_tempo.level, 1);
  assert.equal(s.d1_mode_hotcue.level, 1);
  assert.ok(s.d1_mode_beatloop.level < 0.3);
  assert.ok(s.d1_pad_2.level > 0.8, 'set hot cue pad lit');
  assert.equal(s.d1_pad_2.color, 'green');
  assert.equal(s.d1_pad_1.level, 0, 'empty hot cue pad is unlit');
  assert.ok(idle.d1_slip.level < 0.3);
});

test('blinking LEDs stay at or under 2 Hz and are steady with reduced motion', () => {
  const state = stateOf((c) => { c.press('scfx.space'); c.press('bfx.onoff'); });
  let flips = 0, prev = lit(state, 0).scfx_space.level;
  for (let t = 0.01; t <= 1.0001; t += 0.01) { const v = lit(state, t).scfx_space.level; if (v !== prev) flips++; prev = v; }
  assert.ok(flips > 0 && flips <= 4, `${flips} level changes per second`);
  for (let t = 0; t < 1; t += 0.1) assert.equal(lit(state, t, true).scfx_space.level, 1);
});

test('meters: 11 segments, silent = none, full scale = all', () => {
  assert.equal(B.meterSegments(0), 0);
  assert.equal(B.meterSegments(1), 11);
  assert.ok(B.meterSegments(0.1) > 0 && B.meterSegments(0.1) < 11);
});

test('engine exposes every setting so each control can be checked from state', () => {
  const s = stateOf(() => {});
  for (const k of ['shift', 'jogWeight', 'vinylAdj', 'loadLock', 'quantBeat', 'scan', 'bend', 'gridShift', 'padActive']) assert.ok(k in s.decks[0], `deck.${k}`);
  for (const k of ['faderCurve', 'eqMode', 'masterAtt', 'boothAtt', 'hpMono', 'auxSel', 'auxTrim']) assert.ok(k in s.mixer, `mixer.${k}`);
  assert.deepEqual(s.rec.stopped, [false, false]);
  assert.ok('frac' in s.bfx && 'tapped' in s.bfx);
});

test('USB STOP ejects its stick, pressing again mounts it', () => {
  assert.deepEqual(stateOf((c) => c.press('usb.stop2')).rec.stopped, [false, true]);
  assert.deepEqual(stateOf((c) => { c.press('usb.stop2'); c.press('usb.stop2'); }).rec.stopped, [false, false]);
});

test('Beat FX on MIC processes the microphone only when that position is chosen', () => {
  const out = (ch) => {
    const c = new Core({ sr: 8000 });
    c.set('bfx.select', 0); c.set('bfx.level', 1); c.set('bfx.channel', ch); c.press('bfx.onoff'); c.set('mic.mode', 1);
    const mic = new Float32Array(128); mic[0] = 0.5;
    c.ext.mic = mic; const L = Array.from(c.render(128).L);
    c.ext.mic = new Float32Array(128); for (let i = 0; i < 80; i++) L.push(...c.render(128).L);
    return L.slice(2000).reduce((a, v) => a + Math.abs(v), 0);
  };
  for (const v of [3, 4, 5, 6]) { const c = new Core({ sr: 8000 }); c.set('bfx.channel', v); assert.equal(c.getState().bfx.channel, v); }
  assert.ok(out(0) < 1e-3, 'on deck 1 the mic has no echo tail');
  assert.ok(out(5) > 0.01, 'on MIC the echo tail is there');
});
