// node --test: XDJ-RX3 screen parity (task 75, _research/08 section 3) and phone touch targets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTROLS, Core } from './core.js';
import * as S from './screen-core.js';
import { keyCompatible } from './key-core.js';
import { createPainter } from './screen-draw.js';
import { drawJog } from './jog-draw.js';
import { leds } from './bind-core.js';

const SR = 8000;
const track = (name, bpm, extra = {}) => { const L = new Float32Array(SR * 30); for (let i = 0; i < L.length; i += SR / 2) L[i] = 0.8; return { name, bpm, firstBeat: 0, sr: SR, L, R: L, ...extra }; };
const rig = (tracks = [track('Bravo', 140, { key: 'E minor' }), track('Alpha', 128, { key: 'A minor' }), track('Alto', 129, { key: 'F major' }), track('Delta', 150, { key: 'B minor' })]) => {
  const c = new Core({ sr: SR });
  tracks.forEach((t) => c.addTrack(t));
  c.loadTrack(1, c.library[0]); c.render(256);
  return c;
};
const libOf = (c) => c.library.map((t) => ({ name: t.name, bpm: t.bpm, seconds: 30, key: t.key, rating: t.rating, genre: t.genre }));
const model = (c, ui = {}, extra = {}) => ({ state: c.getState(), library: libOf(c), tracks: [c.library[0], null], genres: ['groove', 'hard', 'psy', 'industrial', 'dark'].map((id) => ({ id, label: id, bpm: '130' })), crew: [], ui: { ...S.initUi(), ...ui }, t: 100, ...extra });
const find = (R, key) => R.find((r) => r.key === key);
const tap = (m, key) => { const r = find(S.layout(m), key); assert.ok(r, 'no region ' + key); return S.touch(r, r.x + 1, r.y + 1, m); };
const paint = (m) => {
  const out = [], fills = [];
  const g = { font: '', textAlign: 'left', fillStyle: '', strokeStyle: '', lineWidth: 1, textBaseline: 'middle', fillRect(x, y, w, h) { fills.push({ x, y, w, h, c: this.fillStyle }); }, strokeRect() {}, fillText(str) { if (str) out.push(String(str)); } };
  createPainter({ getContext: () => g })(m, S.layout(m));
  return { text: out, fills };
};

// ------------------------------------------------------------------ engine
test('harmonic keys: same, relative and neighbouring Camelot keys match, others do not', () => {
  assert.ok(keyCompatible('A minor', 'A minor'));
  assert.ok(keyCompatible('A minor', 'C major'));
  assert.ok(keyCompatible('A minor', 'E minor'));
  assert.ok(keyCompatible('A minor', 'D minor'));
  assert.ok(!keyCompatible('A minor', 'B minor'));
  assert.ok(!keyCompatible('A minor', ''));
});

test('HOT CUE AUTO LOAD off keeps saved hot cues off the deck', () => {
  const t = track('H', 128, { hotcues: [{ pos: 800 }, null, null, null, null, null, null, null] });
  const c = rig([t]);
  assert.ok(c.getState().decks[0].hotcues[0]);
  c.press('d1.hotcue_autoload'); c.loadTrack(1, c.library[0]);
  assert.equal(c.getState().decks[0].hotcueAutoload, false);
  assert.equal(c.getState().decks[0].hotcues[0], null);
});

test('NEEDLE LOCK: the needle search is ignored while playing, works paused or with the jog top held', () => {
  const c = rig();
  c.press('d1.needle_lock'); c.press('d1.play'); c.render(SR);
  const p = c.d(1).pos; c.set('d1.needle', 0.8);
  assert.ok(Math.abs(c.d(1).pos - p) < 10, 'locked while playing');
  c.press('d1.jog_touch'); c.set('d1.needle', 0.8);
  assert.ok(c.d(1).pos > 0.75 * c.d(1).track.L.length, 'jog held');
  c.release('d1.jog_touch'); c.press('d1.play'); c.set('d1.needle', 0.2);
  assert.ok(Math.abs(c.d(1).pos / c.d(1).track.L.length - 0.2) < 0.01, 'paused');
});

test('AUTO CUE LEVEL moves the cue to the first sound above the threshold; MEMORY takes the memory cue', () => {
  const L = new Float32Array(SR * 10);
  L.fill(0.003, SR, SR * 2); L.fill(0.5, SR * 2);           // -50 dB from 1 s, loud from 2 s
  const t = { name: 'Q', bpm: 120, firstBeat: 0, sr: SR, L, R: L, memory: [{ pos: SR * 5 }] };
  const c = rig([t]);
  const cueAt = (db) => { c.set('d1.cue_level', db); c.loadTrack(1, c.library[0]); return c.d(1).cue / SR; };
  assert.equal(cueAt(-36), 2);
  assert.equal(cueAt(-60), 1);
  assert.equal(cueAt(0), 5);
});

test('VINYL SPEED ADJUST mode: TOUCH slows only the stop, RELEASE slows only the start', () => {
  const after = (mode, start) => {
    const c = rig(); c.set('d1.vsa_mode', mode);
    c.press('d1.play'); c.render(start ? 400 : SR);
    if (!start) { c.press('d1.play'); c.render(400); }
    return c.d(1).sp;
  };
  assert.ok(after('touch', false) > 0.5, 'slow stop');
  assert.ok(after('touch', true) > 0.99, 'instant start');
  assert.ok(after('release', false) < 0.05, 'instant stop');
  assert.ok(after('release', true) < 0.8, 'slow start');
});

test('SHIFT GRID writes a jogged offset into the grid: the deck reads in phase with the master again', () => {
  const c = rig([track('A', 120), track('B', 120)]);
  c.loadTrack(2, c.library[1]);
  c.press('d1.play'); c.press('d2.play'); c.render(SR);
  c.d(2).seekTo(c.d(2).pos + 0.1 * c.d(2).beatLen()); c.render(256);
  c.press('d2.grid_apply');
  let e = c.d(2).phase() - c.d(1).phase(); e -= Math.round(e);
  assert.ok(Math.abs(e) < 0.01, 'phase error ' + e);
  assert.ok(c.d(2).gridShiftSamples !== 0);
});

test('track rating, rating filter, key filter, title sort and play history reach the list', () => {
  const c = rig();
  c.set('br.rating', [3, 4]); c.set('br.rating', [1, 2]);
  assert.equal(c.library[3].rating, 4);
  c.press('br.track_filter'); c.set('br.filter_bpm', 0); c.set('br.filter_rating', 3);
  assert.deepEqual(c.getState().lib.visible, [3]);
  c.set('br.filter_rating', 0); c.press('br.filter_key');                  // master key is E minor
  assert.deepEqual(c.getState().lib.visible.map((i) => c.library[i].key).sort(), ['A minor', 'B minor', 'E minor']);
  c.press('br.track_filter'); c.set('br.sort', 'name');
  assert.deepEqual(c.getState().lib.visible.map((i) => c.library[i].name), ['Alpha', 'Alto', 'Bravo', 'Delta']);
  assert.ok(Array.isArray(c.getState().lib.history));
});

// ------------------------------------------------------------------ screen
test('countdown timer: tap sets 30/60/90/120/off, hold pauses, red under five minutes', () => {
  const c = rig();
  let ui = tap(model(c), 'hdr.timer').ui;
  assert.equal(ui.timer.min, 30);
  assert.equal(S.timerLeft(ui.timer, 160), 30 * 60 - 60);
  const m = model(c, ui, { t: 160 });
  ui = S.hold(find(S.layout(m), 'hdr.timer'), m).ui;
  assert.equal(S.timerLeft(ui.timer, 900), 30 * 60 - 60, 'paused');
  for (let i = 0; i < 4; i++) ui = tap(model(c, ui), 'hdr.timer').ui;
  assert.equal(ui.timer, null);
  const red = paint(model(c, { timer: { min: 5, at: 0, left: null } }, { t: 10 }));
  assert.ok(red.text.includes('04:50'));
});

test('grid adjust has SHIFT GRID', () => {
  const c = rig();
  assert.deepEqual(tap(model(c, { gridMode: true, active: 2 }), 'grid.shift').engine, [{ id: 'd2.grid_apply', k: 'press' }]);
});

test('rotary held on a track list: ALPHABET JUMP in title order, PAGE JUMP otherwise', () => {
  const c = rig();
  c.set('br.sort', 'name');
  let ui = S.holdButton({ ...S.initUi(), screen: 'browse' }, 'br.rotary_press');
  assert.equal(ui.jump, true);
  let r = S.rotary(ui, 1, 1, model(c, ui));
  assert.deepEqual(r.engine, [{ id: 'br.rotary', k: 'turn', v: 2 }], 'from A to B');
  c.turn('br.rotary', 3);
  r = S.rotary(ui, -1, 1, model(c, ui));
  assert.deepEqual(r.engine, [{ id: 'br.rotary', k: 'turn', v: -1 }], 'from D back to B');
  c.set('br.sort', 'bpm');
  assert.deepEqual(S.rotary(ui, 1, 1, model(c, ui)).engine, [{ id: 'br.rotary', k: 'turn', v: S.ROWS }]);
  assert.ok(paint(model(c, ui)).text.some((t) => t.startsWith('PAGE JUMP')));
  assert.equal(tap(model(c, ui), 'jump.done').ui.jump, false);
  assert.equal(S.button(ui, 'br.back').jump, false);
});

test('INFO shows genre and comment, stars edit the rating and so does the rotary', () => {
  const c = rig([track('Alpha', 128, { key: 'A minor', genre: 'dark', rating: 2 })]);
  const m = model(c, { screen: 'info' });
  assert.deepEqual(tap(m, 'star.4').engine, [{ id: 'br.rating', k: 'set', v: [0, 4] }]);
  assert.deepEqual(S.rotary(m.ui, 1, 1, m).engine, [{ id: 'br.rating', k: 'set', v: [0, 3] }]);
  const out = paint(m).text;
  for (const want of ['GENRE', 'DARK', 'COMMENT', 'RATING']) assert.ok(out.includes(want), want);
  assert.deepEqual(tap(m, 'info.same_key').engine.map((e) => e.id), ['br.filter_key', 'br.track_filter']);
});

test('tapping the selected track opens its LOAD menu, which can also change the sort order', () => {
  const c = rig();
  assert.deepEqual(tap(model(c, { screen: 'browse' }), 'row.0').engine, [{ id: 'br.menu', k: 'press' }]);
  c.press('br.menu');
  assert.deepEqual(tap(model(c, { screen: 'browse' }), 'menu.sort').engine, [{ id: 'br.sort', k: 'set', v: 'name' }]);
});

test('every setting of the SHORTCUT screen and UTILITY menu is on a screen', () => {
  const c = rig();
  const keys = (screen, tabs) => tabs.flatMap((utilTab) => S.layout(model(c, { screen, utilTab })).map((r) => r.key));
  const sc = keys('shortcut', [0, 1, 2, 3]);
  for (const k of ['set.d1.hotauto', 'set.d2.time', 'set.wavecolor', 'set.mysave', 'set.myload', 'set.bright', 'set.jogbright', 'set.d1.vsa', 'set.eq', 'set.fxq', 'set.mono', 'set.curve']) assert.ok(sc.includes(k), 'shortcut ' + k);
  const ut = keys('utility', [0, 1, 2]);
  for (const k of ['set.d1.needle', 'set.d1.cuelevel', 'set.d1.vsamode', 'set.hotcolor', 'set.slipflash', 'set.onair', 'set.wavepos', 'set.wavediv', 'set.saver', 'set.bg', 'set.timer', 'set.version', 'set.matt', 'set.batt']) assert.ok(ut.includes(k), 'utility ' + k);
});

test('every new engine control is reachable on the touchscreen', () => {
  const ids = ['hotcue_autoload', 'needle_lock', 'cue_level', 'vsa_mode', 'grid_apply'].flatMap((s) => [`d1.${s}`, `d2.${s}`]).concat(['br.rating', 'br.filter_rating', 'br.filter_key']);
  for (const id of ids) { assert.ok(CONTROLS.some((c) => c.id === id), id); assert.ok(S.SCREEN_IDS.includes(id), id); }
});

test('WAVEFORM COLOR changes the colours drawn, ON AIR DISPLAY can be turned off, DIVISIONS marks the overview', () => {
  const c = rig(); c.press('d1.play'); c.render(SR);
  const wave = S.bandPeaks(c.d(1).track.L, SR);
  const with_ = (ui) => { const m = model(c, ui); m.tracks = [{ ...c.library[0], wave }, null]; return paint(m); };
  const colours = (p) => [...new Set(p.fills.map((f) => f.c))].sort().join();
  assert.notEqual(colours(with_({ waveColor: '3band' })), colours(with_({ waveColor: 'blue' })));
  assert.notEqual(colours(with_({ waveColor: '3band' })), colours(with_({ waveColor: 'rgb' })));
  assert.ok(with_({}).text.includes('ON AIR'));
  assert.ok(!with_({ onAir: false }).text.includes('ON AIR'));
  const marks = (ui) => with_(ui).fills.filter((f) => f.c === '#ffffff88').length;
  assert.ok(marks({ waveDiv: 'time' }) !== marks({ waveDiv: 'phrase' }));
});

test('waveform screen shows the Beat FX channel and BPM, the quantize beat value and A.HOT CUE', () => {
  const c = rig();
  const out = paint(model(c, { tab: 'fx' })).text.join(' | ');
  assert.match(out, /CH MASTER/);
  assert.match(out, /BPM/);
  assert.match(out, /QUANTIZE 1/);
  assert.match(out, /A\.HOT CUE/);
});

test('MY SETTINGS saves the deck, mixer and display settings and loads them back', () => {
  const c = rig();
  c.press('d1.load_lock'); c.set('mix.ch_fader_curve', 3);
  const saved = S.settingsSnapshot(model(c, { waveColor: 'rgb', bright: 5 }));
  const fresh = rig();
  const back = S.settingsApply(saved, model(fresh));
  assert.equal(back.ui.waveColor, 'rgb');
  assert.equal(back.ui.bright, 5);
  for (const e of back.engine) e.k === 'set' ? fresh.set(e.id, e.v) : fresh.press(e.id);
  assert.equal(fresh.d(1).loadLock, true);
  assert.equal(fresh.getState().mixer.faderCurve, 3);
  assert.deepEqual(S.settingsApply(saved, model(fresh)).engine.filter((e) => e.k === 'press'), [], 'idempotent');
});

test('screen saver dims the screen to the wordmark', () => {
  const out = paint(model(rig(), {}, { saver: true }));
  assert.ok(out.text.includes('SURGE DJ'));
  assert.ok(!out.text.includes('DECK 1'));
});

// ------------------------------------------------------------------ phone
test('compact (phone) layout: every touch target is at least 96 LCD px (45 CSS px at 390 wide) on every screen', () => {
  const c = rig();
  c.press('d1.memory'); c.press('d1.pad1'); c.press('d1.pad2'); c.render(256);
  const rb = { rows: Array.from({ length: 9 }, (_, i) => ({ kind: 'folder', name: 'F' + i, count: 1 })), cursor: 0, folder: false, title: 'RB' };
  const cases = [];
  for (const screen of S.SCREENS) for (const utilTab of [0, 1, 2, 3]) for (const gridMode of [false, true]) for (const tabName of ['status', 'fx']) cases.push({ ui: { screen, utilTab, gridMode, tab: tabName } });
  cases.push({ ui: { screen: 'browse', jump: true } }, { ui: { screen: 'playlist' }, extra: { rb } }, { ui: { screen: 'browse' }, menu: true });
  for (const k of cases) {
    if (k.menu) c.press('br.menu');
    const R = S.layout(model(c, { ...k.ui, compact: true }, k.extra)).filter((r) => !r.display);
    const at = JSON.stringify(k.ui);
    for (const r of R) {
      assert.ok(r.w >= S.MIN_TARGET && r.h >= S.MIN_TARGET, `${at} ${r.key} ${r.w}x${r.h}`);
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1280 && r.y + r.h <= 800, `${at} ${r.key} off screen`);
    }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${at}: ${a.key} overlaps ${b.key}`);
    }
    if (k.menu) c.press('br.menu');
  }
  assert.ok(S.MIN_TARGET >= 96);
});

test('compact layout still reaches every screen-only control', () => {
  const c = rig();
  const found = new Set();
  for (const screen of S.SCREENS) for (const utilTab of [0, 1, 2, 3]) for (const gridMode of [false, true]) for (const active of [1, 2]) {
    for (const r of S.layout(model(c, { screen, utilTab, gridMode, active, compact: true }))) for (const id of r.ids || []) found.add(id);
  }
  assert.deepEqual(S.SCREEN_IDS.filter((id) => !found.has(id)), []);
});

test('display-only regions never take a touch', () => {
  const R = [{ key: 'a', x: 0, y: 0, w: 10, h: 10, display: true }];
  assert.equal(S.hit(R, 1, 1), null);
});

// ------------------------------------------------------------------ jog display, LEDs
const jogText = (state) => {
  const out = [];
  const g = { fillRect() {}, beginPath() {}, arc() {}, stroke() {}, drawImage() {}, fillText(s) { out.push(String(s)); } };
  drawJog(g, state, 1, null);
  return out;
};
test('jog display: external mode says the deck is controlled by your software; loop and beat jump are shown', () => {
  const c = rig();
  const ext = jogText({ ...c.getState(), ext: {} }).join(' ');
  assert.match(ext, /CONTROLLED BY YOUR SOFTWARE/);
  assert.ok(!/140/.test(ext), 'no internal track data');
  c.press('d1.pm_beatjump'); c.press('d1.pad6'); c.render(256);
  assert.ok(jogText(c.getState()).includes('>> 4'));
  c.render(SR * 2);                                             // the jump read-out clears after 1.5 s
  c.press('d1.pm_beatloop'); c.press('d1.pad5'); c.render(256);
  assert.ok(jogText(c.getState()).includes('LOOP 4'));
});

test('HOT CUE COLOR gives each pad its own colour; SLIP FLASHING blinks the pads while slip is in use', () => {
  const c = rig();
  c.press('d1.pad1'); c.press('d1.pad2'); c.render(256);
  const plain = leds(c.getState(), 0, false), col = leds(c.getState(), 0, false, { hotCueColor: true });
  assert.equal(plain.d1_pad_1.color, plain.d1_pad_2.color);
  assert.notEqual(col.d1_pad_1.color, col.d1_pad_2.color);
  c.press('d1.slip'); c.press('d1.play'); c.press('d1.play'); c.render(256);
  const s = c.getState();
  assert.ok(s.decks[0].ghost !== null);
  const levels = new Set([0, 0.6].map((t) => leds(s, t, false, { slipFlash: true }).d1_pad_1.level));
  assert.equal(levels.size, 2);
});

test('external MIDI mode: the header paints no unlabeled button', () => {
  const c = rig(), m = model(c);
  m.state = { ...m.state, ext: {} };
  const out = paint(m).text;
  assert.ok(out.includes('CONTROLLED BY YOUR SOFTWARE'));
  // the painter draws every region as a button here, so each one needs a label
  assert.deepEqual(S.layout(m).filter((r) => typeof r.label !== 'string').map((r) => r.key), []);
});
