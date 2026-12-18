// #64 fixes: the status message is not painted over the touchscreen content (the page has its own strip),
// and the PLAYLIST path label does not run into the header buttons on the phone layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from './core.js';
import * as S from './screen-core.js';
import { createPainter } from './screen-draw.js';

const core = new Core({ sr: 8000 }); core.render(64);
const rig = (screen, extra = {}) => ({ state: core.getState(), library: [], tracks: [null, null], genres: [{ id: 'groove', label: 'Groove techno', bpm: '130' }], crew: [], t: 0,
  ui: { ...S.initUi(), screen }, ...extra });
const recorder = () => {
  const out = [];
  const g = { font: '', textAlign: 'left', fillRect() {}, strokeRect() {}, fillText(str, x, y, max) {
    if (!str) return;
    const size = Number(/(\d+)px/.exec(this.font)[1]), w = Math.min(max ?? Infinity, str.length * size * 0.62);
    const x0 = this.textAlign === 'right' ? x - w : this.textAlign === 'center' ? x - w / 2 : x;
    out.push({ str, x0, x1: x0 + w, y0: y - size * 0.42, y1: y + size * 0.42 });
  } };
  return { out, paint: createPainter({ getContext: () => g }) };
};

for (const screen of ['source', 'waveform', 'browse', 'playlist']) for (const compact of [false, true]) {
  test(`${screen} ${compact ? 'phone' : 'desktop'}: the status text is not painted on the touchscreen`, () => {
    const m = rig(screen, { status: 'THIS IS A STATUS MESSAGE', ui: { ...S.initUi(), screen, compact } });
    const { out, paint } = recorder();
    paint(m, S.layout(m));
    assert.ok(!out.some((o) => /STATUS MESSAGE/.test(o.str)), 'status leaked onto the screen');
  });
}

test('phone PLAYLIST: the path and count labels sit below the header buttons', () => {
  const rb = { title: 'ALL TRACKS', cursor: 0, canUp: true, folder: true, rows: [] };
  const m = rig('playlist', { rb, ui: { ...S.initUi(), screen: 'playlist', compact: true } });
  const { out, paint } = recorder();
  paint(m, S.layout(m));
  const header = S.layout(m).filter((r) => r.key.startsWith('nav.') || r.key === 'hdr.timer');
  const bottom = Math.max(...header.map((r) => r.y + r.h));
  const label = out.find((o) => o.str === 'ALL TRACKS');
  assert.ok(label, 'path label painted');
  assert.ok(label.y0 >= bottom, `path label top ${label.y0} is inside the header (bottom ${bottom})`);
  const rows = S.layout({ ...m, rb: { ...rb, rows: [{ kind: 'track', name: 'x', track: { id: '1', name: 'x' } }] } }).filter((r) => r.key.startsWith('rb.row'));
  for (const r of rows) assert.ok(label.y1 <= r.y, `label bottom ${label.y1} touches the first row at ${r.y}`);
});
