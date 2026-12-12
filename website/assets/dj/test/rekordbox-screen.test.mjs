import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRekordbox, rowsAt } from '../rekordbox-core.js';
import { Core } from '../core.js';
import * as S from '../screen-core.js';
import { createPainter } from '../screen-draw.js';

const doc = parseRekordbox(readFileSync(new URL('./rekordbox-sample.xml', import.meta.url), 'utf8'));
const state = new Core({ sr: 8000 }).getState();
const model = (screen, rb) => ({ state, library: [], tracks: [null, null], genres: [{ id: 'groove', label: 'Groove techno', bpm: '130' }], crew: [], ui: { ...S.initUi(), screen }, t: 0, rb });
const rb = (path, extra = {}) => ({ title: 'REKORDBOX', cursor: 0, canUp: path.length > 0, folder: true, rows: rowsAt(doc, path).map((r) => ({ ...r, found: r.track?.id !== '103' })), ...extra });
const tap = (R, key) => S.touch(R.find((r) => r.key === key), 0, 0, model('playlist', null));
const inside = (R) => R.forEach((r) => assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= S.W && r.y + r.h <= S.H, r.key + ' leaves the screen'));
const apart = (R) => R.forEach((a, i) => R.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.key} covers ${b.key}`)));

test('SOURCE offers the rekordbox import, firing on release so the file picker may open', () => {
  const R = S.layout(model('source', null));
  const tile = R.find((r) => r.key === 'rekordbox');
  assert.equal(tile.tapUp, true);
  assert.equal(S.touch(tile, 0, 0, model('source', null)).app, 'rbImport');
  assert.equal(R.find((r) => r.key === 'file').tapUp, true);
  apart(R); inside(R);
});

test('PLAYLIST shows the tree with up, page, load, folder and XML actions', () => {
  const R = S.layout(model('playlist', rb(['all'], { cursor: 1 })));
  assert.deepEqual(R.filter((r) => r.style === 'rbrow').length, 4);
  assert.equal(tap(R, 'rb.row0').app, 'rbTap');
  assert.equal(tap(R, 'rb.row1').arg, 1);
  assert.equal(R.find((r) => r.key === 'rb.row1').active, true);
  for (const [key, app, arg] of [['rb.up', 'rbUp'], ['rb.prev', 'rbPage', -5], ['rb.next', 'rbPage', 5], ['rb.load1', 'rbLoad', 1], ['rb.load2', 'rbLoad', 2], ['rb.folder', 'rbFolder'], ['rb.xml', 'rbImport']]) {
    const r = tap(R, key);
    assert.equal(r.app, app, key); assert.equal(r.arg, arg, key);
  }
  assert.equal(R.find((r) => r.key === 'rb.folder').tapUp, true);
  apart(R); inside(R);
});

test('without an import PLAYLIST keeps the genre engines and adds the import button', () => {
  const R = S.layout(model('playlist', null));
  assert.ok(R.some((r) => r.key === 'genre.groove'));
  assert.equal(S.touch(R.find((r) => r.key === 'rb.xml'), 0, 0, model('playlist', null)).app, 'rbImport');
  apart(R); inside(R);
});

test('rekordbox rows paint without text collisions', () => {
  const out = [];
  const g = { font: '', textAlign: 'left', fillRect() {}, strokeRect() {},
    fillText(str, x, y, max) {
      if (!str) return;
      const size = Number(/(\d+)px/.exec(this.font)[1]), w = Math.min(max ?? Infinity, str.length * size * 0.62);
      const x0 = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x;
      out.push({ str, x0, x1: x0 + w, y0: y - size * 0.42, y1: y + size * 0.42 });
    } };
  const long = rb(['all']);
  long.rows = long.rows.map((r) => ({ ...r, name: 'A very long rekordbox track name that goes on and on (Extended Club Mix)', track: { ...r.track, artist: 'An equally long artist name and friends' } }));
  const m = { ...model('playlist', long), status: 'REKORDBOX: 4 TRACKS, 2 PLAYLISTS. NOW PICK YOUR MUSIC FOLDER' };
  createPainter({ getContext: () => g })(m, S.layout(m));
  assert.ok(out.some((o) => o.str === 'NO FILE'), 'missing files are marked');
  const hits = [];
  out.forEach((a, i) => out.slice(i + 1).forEach((b) => { if (a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1) hits.push(`${a.str} / ${b.str}`); }));
  assert.deepEqual(hits, []);
});
