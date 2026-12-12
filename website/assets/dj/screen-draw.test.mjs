import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from './core.js';
import * as S from './screen-core.js';
import { createPainter } from './screen-draw.js';

// a canvas stand-in that records where each string lands (glyph width taken as 0.62 em for the wide Tektur face)
function fakeCanvas(out) {
  const g = {
    font: '', textAlign: 'left', fillStyle: '', strokeStyle: '', lineWidth: 1, textBaseline: 'middle',
    fillRect() {}, strokeRect() {},
    fillText(str, x, y, max) {
      if (!str) return;
      const size = Number(/(\d+)px/.exec(this.font)[1]);
      const w = Math.min(max ?? Infinity, str.length * size * 0.62);
      const x0 = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x;
      out.push({ str, x0, x1: x0 + w, y0: y - size * 0.42, y1: y + size * 0.42 });
    },
  };
  return { getContext: () => g };
}

const overlaps = (items) => {
  const hits = [];
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
    if (a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1) hits.push(`${a.str} / ${b.str}`);
  }));
  return hits;
};

const SR = 8000;
const track = (name) => { const L = new Float32Array(SR * 30); for (let i = 0; i < L.length; i += SR / 2) L[i] = 0.8; return { name, bpm: 132, firstBeat: 0, sr: SR, L, R: L }; };
function setup() {
  const c = new Core({ sr: SR });
  c.addTrack(track('Silent Syndicate 01')); c.loadTrack(1, c.library[0]); c.loadTrack(2, c.library[0]);
  c.render(256);
  return c;
}

const paint = (model) => {
  const out = [];
  createPainter(fakeCanvas(out))(model, S.layout(model));
  return out;
};

test('browse rows keep name, key, BPM and length apart', () => {
  const c = setup();
  const library = [{ name: 'SILENT SYNDICATE 01', bpm: 132, seconds: 218, key: 'D minor' }];
  const state = c.getState();
  state.lib.visible = [0];
  state.lib.tags = [0];
  const out = paint({ state, library, tracks: [null, null], genres: [], crew: [], ui: { ...S.initUi(), screen: 'browse' }, t: 0 });
  assert.ok(out.some((o) => o.str === '132 BPM'), 'row is painted');
  assert.deepEqual(overlaps(out), []);
});

test('playback strip text never collides, with every indicator lit', () => {
  const state = setup().getState();
  for (const d of state.decks) Object.assign(d, { playing: true, slip: true, reverse: true, trackNo: 12, playMode: 'single', sync: true, keylock: true, range: 100, ratio: 0.9, loop: { on: true, in: 0, out: d.len / 2 }, memory: [{ pos: d.pos + d.len / 2 }] });
  state.master = 1;
  state.mixer.ch.forEach((ch) => { ch.fader = 1; });
  const t = { key: 'G# minor', firstBeat: 0 };
  const out = paint({ state, library: [], tracks: [t, t], genres: [], crew: [], ui: { ...S.initUi(), screen: 'waveform' }, t: 0 });
  for (const want of ['ON AIR', 'SLIP', 'REV']) assert.ok(out.some((o) => o.str.includes(want)), `${want} shown`);
  const strip = out.filter((o) => (o.y0 > 70 && o.y1 < 148) || (o.y0 > 366 && o.y1 < 444));
  assert.deepEqual(overlaps(strip), []);
});

test('no screen title runs into a header button, while recording too', () => {
  const state = setup().getState();
  for (const screen of S.SCREENS.filter((n) => n !== 'waveform')) {
    const model = { state, library: [], tracks: [null, null], genres: [], crew: [], ui: { ...S.initUi(), screen }, t: 0, rec: 12 };
    const header = S.layout(model).filter((r) => r.y < 60);
    const heads = paint(model).filter((o) => o.y1 < 60 && !header.some((r) => o.x0 >= r.x && o.x1 <= r.x + r.w));
    for (const o of heads) for (const r of header) assert.ok(o.x1 <= r.x || o.x0 >= r.x + r.w, screen + ': ' + o.str + ' runs into ' + r.label);
    assert.deepEqual(overlaps(heads), [], screen);
  }
});

test('external software mode: the screen says so, shows no internal tracks, and SOURCE stays reachable', () => {
  const state = { ...setup().getState(), ext: {} };
  for (const screen of ['waveform', 'browse', 'info']) {
    const model = { state, library: [{ name: 'SILENT SYNDICATE 01', bpm: 132, seconds: 218 }], tracks: [null, null], genres: [], crew: [], ui: { ...S.initUi(), screen }, t: 0 };
    const out = paint(model).map((o) => o.str);
    assert.ok(out.includes('CONTROLLED BY YOUR SOFTWARE'), screen);
    assert.ok(!out.some((str) => str.includes('SYNDICATE')), screen + ' leaks an internal track');
    const regions = S.layout(model);
    assert.ok(regions.some((r) => r.label === 'SOURCE'), screen + ' keeps SOURCE');
    assert.ok(regions.every((r) => r.y < 60), screen + ' has hidden touch targets');
  }
  const source = { state, library: [], tracks: [null, null], genres: [], crew: [], ui: { ...S.initUi(), screen: 'source' }, t: 0 };
  assert.ok(paint(source).some((o) => o.str === 'SOFTWARE CONTROL'), 'the way back');
});
