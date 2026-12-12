// node --test: the touchscreen's screens, what is on each, and what a touch does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTROLS, Core } from './core.js';
import * as S from './screen-core.js';
import { analyze, synthTrack } from './dsp.js';

const SR = 8000;
const track = (name, bpm) => { const L = new Float32Array(SR * 30); for (let i = 0; i < L.length; i += SR / 2) L[i] = 0.8; return { name, bpm, firstBeat: 0, sr: SR, L, R: L }; };
const rig = () => {
  const c = new Core({ sr: SR });
  c.addTrack(track('Alpha', 128)); c.addTrack(track('Bravo', 140)); c.loadTrack(1, c.library[0]);
  c.render(256);
  const model = { state: c.getState(), library: c.library.map((t) => ({ name: t.name, bpm: t.bpm, seconds: 30 })), genres: [{ id: 'groove', label: 'Groove techno', bpm: '128-132' }], crew: [], ui: S.initUi() };
  return { c, model };
};
const ui = (screen, extra = {}) => ({ ...S.initUi(), screen, ...extra });
const hit = (regions, x, y) => S.hit(regions, x, y);

test('all screens of the manual exist', () => {
  assert.deepEqual(S.SCREENS, ['waveform', 'source', 'browse', 'playlist', 'tag_list', 'search', 'info', 'shortcut', 'utility', 'filter', 'cues']);
});

test('every region is inside 1280x800, big enough to touch, and regions do not overlap', () => {
  const { model } = rig();
  for (const screen of S.SCREENS) {
    const R = S.layout({ ...model, ui: ui(screen) });
    for (const r of R) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1280 && r.y + r.h <= 800, `${screen} ${r.key} off screen`);
      assert.ok(r.w >= 60 && r.h >= 56, `${screen} ${r.key} too small ${r.w}x${r.h}`);
    }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${screen}: ${a.key} overlaps ${b.key}`);
    }
  }
});

test('screen-only controls are all placed on some screen', () => {
  const { model } = rig();
  const found = new Set();
  for (const screen of S.SCREENS) for (const tab of [0, 1, 2]) for (const gridMode of [false, true]) {
    for (const active of [1, 2]) for (const r of S.layout({ ...model, ui: ui(screen, { utilTab: tab, gridMode, active }) })) for (const id of r.ids || []) found.add(id);
  }
  assert.deepEqual(S.SCREEN_IDS.filter((id) => !found.has(id)), []);
  const all = new Set(CONTROLS.map((c) => c.id));
  for (const id of found) assert.ok(all.has(id), id);
});

test('waveform screen: tapping the overview seeks that deck, tapping time toggles remain', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('waveform') });
  const ov = R.find((r) => r.key === 'd1.overview');
  const a = S.touch(hit(R, ov.x + ov.w * 0.25, ov.y + ov.h / 2), ov.x + ov.w * 0.25, ov.y + ov.h / 2, model);
  assert.equal(a.engine[0].id, 'd1.needle');
  assert.ok(Math.abs(a.engine[0].v - 0.25) < 0.01);
  const time = R.find((r) => r.key === 'd1.time');
  assert.deepEqual(S.touch(time, time.x + 1, time.y + 1, model).engine, [{ id: 'd1.time_mode', k: 'press' }]);
  assert.deepEqual(S.hold(time, model).engine, [{ id: 'd1.auto_cue', k: 'press' }]);
});

test('browse: touching a row moves the cursor there, the LOAD buttons on it load a deck and show the waveform', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('browse') });
  const row = R.find((r) => r.key === 'row.1');
  assert.deepEqual(S.touch(row, row.x + 5, row.y + 5, model).engine, [{ id: 'br.rotary', k: 'turn', v: 1 }]);
  const load = R.find((r) => r.key === 'load.2');
  const a = S.touch(load, load.x + 1, load.y + 1, model);
  assert.deepEqual(a.engine, [{ id: 'br.load2', k: 'press' }]);
  assert.equal(a.ui.screen, 'waveform');
});

test('search keyboard types into br.search', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('search') });
  const k = R.find((r) => r.key === 'key.A');
  assert.deepEqual(S.touch(k, k.x + 1, k.y + 1, model).engine, [{ id: 'br.search', k: 'set', v: 'a' }]);
});

test('source screen offers genre engines, crew tracks and a local file', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('source') });
  const g = R.find((r) => r.key === 'genre.groove');
  assert.equal(S.touch(g, g.x, g.y, model).app, 'genre');
  assert.equal(S.touch(R.find((r) => r.key === 'file'), 0, 0, model).app, 'file');
  assert.equal(S.touch(R.find((r) => r.key === 'crew'), 0, 0, model).app, 'crew');
});

test('hardware buttons choose screens: press shows it, press again returns to the waveform', () => {
  let u = S.initUi();
  assert.equal(u.screen, 'waveform');
  u = S.button(u, 'br.browse'); assert.equal(u.screen, 'browse');
  u = S.button(u, 'br.browse'); assert.equal(u.screen, 'waveform');
  u = S.button(u, 'br.tag_list'); u = S.button(u, 'br.back'); assert.equal(u.screen, 'waveform');
  u = S.button(u, 'br.source'); assert.equal(u.screen, 'source');
  u = S.button(u, 'br.shortcut'); assert.equal(u.screen, 'shortcut');
  assert.equal(S.holdButton(u, 'br.menu').screen, 'utility');
  assert.equal(S.holdButton(u, 'br.track_filter').screen, 'filter');
  assert.equal(S.holdButton(u, 'br.back').screen, 'waveform');
});

test('rotary on the waveform screen zooms; hold toggles grid adjust and then the rotary shifts the grid', () => {
  let u = S.initUi();
  let a = S.rotary(u, 1, 1);
  assert.equal(a.engine.length, 0);
  assert.notEqual(a.ui.zoom, u.zoom);
  u = S.holdButton(u, 'br.rotary_press');
  assert.equal(u.gridMode, true);
  a = S.rotary(u, 1, 2);
  assert.deepEqual(a.engine, [{ id: 'd2.grid_shift', k: 'turn', v: 1 }]);
  assert.deepEqual(S.rotary(S.button(S.initUi(), 'br.browse'), -1, 1).engine, [{ id: 'br.rotary', k: 'turn', v: -1 }]);
});

test('the Beat FX X-PAD turns the effect on while touched and drag sets time and level', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('waveform', { tab: 'fx' }) });
  const x = R.find((r) => r.key === 'xpad');
  const down = S.touch(x, x.x + x.w * 0.5, x.y + x.h * 0.25, model).engine;
  assert.deepEqual(down.map((e) => e.id), ['bfx.time', 'bfx.level', 'bfx.onoff']);
  assert.ok(Math.abs(down[0].v - 0.5) < 0.01 && Math.abs(down[1].v - 0.75) < 0.01);
  assert.deepEqual(S.lift(x, model).engine, [{ id: 'bfx.onoff', k: 'set', v: 0 }]);
});

test('3-band waveform: a kick reads as low, a hiss as high', () => {
  const sr = 8000, L = new Float32Array(sr * 2);
  for (let i = 0; i < sr; i++) L[i] = 0.8 * Math.sin(2 * Math.PI * 50 * i / sr);
  for (let i = sr; i < sr * 2; i++) L[i] = i % 2 ? 0.8 : -0.8;
  const w = S.bandPeaks(L, sr);
  assert.equal(w.rate, 100);
  assert.equal(w.low.length, 200);
  assert.ok(w.low[50] > 4 * w.high[50]);
  assert.ok(w.high[150] > 4 * w.low[150]);
});

test('beat grid fit searches around a tempo hint from the second detector', () => {
  const t = synthTrack({ bpm: 128, seconds: 30, sr: 22050, offset: 0.2 });
  assert.ok(Math.abs(analyze(t.L, t.R, 22050, 96).bpm - 96) <= 1.21, 'hint is used');
  assert.ok(Math.abs(analyze(t.L, t.R, 22050, 128.4).bpm - 128) < 0.1, 'and refined');
});

test('browse has the category column and the status of both decks', () => {
  const { model } = rig();
  const R = S.layout({ ...model, ui: ui('browse') });
  for (const key of ['cat.track', 'cat.bpm', 'cat.key', 'cat.history', 'deckstat.1', 'deckstat.2']) assert.ok(R.some((r) => r.key === key), key);
  const bpm = R.find((r) => r.key === 'cat.bpm');
  assert.deepEqual(S.touch(bpm, bpm.x, bpm.y, model).engine, [{ id: 'br.sort', k: 'set', v: 'bpm' }]);
});

test('engine sorts the list by BPM and keeps a play history after a minute of playing', () => {
  const c = new Core({ sr: SR });
  c.addTrack(track('Fast', 150)); c.addTrack(track('Slow', 120));
  c.set('br.sort', 'bpm');
  assert.deepEqual(c.getState().lib.visible, [1, 0]);
  c.set('br.sort', 'history');
  assert.deepEqual(c.getState().lib.visible, []);
  c.loadTrack(1, c.library[0]); c.set('d1.play_mode', 'repeat'); c.press('d1.play'); c.render(SR * 61);
  assert.deepEqual(c.getState().lib.visible, [0]);
});

test('CUE/LOOP LIST shows the saved cues of a deck and touching one seeks there', () => {
  const { c } = rig();
  c.set('d1.needle', 0.5); c.press('d1.memory'); c.press('d1.pad3'); c.render(256);
  const model = { state: c.getState(), library: [], genres: [], crew: [], ui: { ...S.initUi(), screen: 'cues', info: 1 } };
  const R = S.layout(model);
  const items = R.filter((r) => r.key.startsWith('cue.'));
  assert.equal(items.length, 2);
  const hot = items.find((r) => r.label === 'HOT CUE C');
  const a = S.touch(hot, hot.x, hot.y, model);
  assert.equal(a.engine[0].id, 'd1.needle');
  assert.ok(Math.abs(a.engine[0].v - 0.5) < 0.02);
});
