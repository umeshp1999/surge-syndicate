// SOURCE screen: MY MUSIC FOLDER and MIC / LINE IN tiles next to the genre engines, crew crate, file, MIDI and rekordbox.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from './core.js';
import * as S from './screen-core.js';

const rig = (extra = {}) => {
  const c = new Core({ sr: 8000 }); c.render(64);
  return { state: c.getState(), library: [], genres: ['groove', 'hard', 'psy', 'industrial', 'dark'].map((id) => ({ id, label: `${id} techno`, bpm: '128-132' })), crew: [], ...extra };
};

for (const compact of [false, true]) {
  test(`source (${compact ? 'phone' : 'desktop'}): the folder and mic tiles exist, fit, are finger sized and overlap nothing`, () => {
    const model = rig({ mine: 12, ui: { ...S.initUi(), screen: 'source', compact } });
    const R = S.layout(model);
    const lib = R.find((r) => r.key === 'library'), mic = R.find((r) => r.key === 'mic');
    assert.equal(S.touch(lib, lib.x, lib.y, model).app, 'libFolder');
    assert.equal(S.touch(mic, mic.x, mic.y, model).app, 'micPanel');
    assert.match(lib.sub, /12 TRACKS/);
    for (const r of R) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1280 && r.y + r.h <= 800, `${r.key} off screen`);
      if (r.style === 'tile') assert.ok(r.h >= 96, `${r.key} is only ${r.h} LCD px high`); // header tabs follow the existing 56 px rule
    }
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.key} overlaps ${b.key}`);
    }
  });
}

test('with nothing scanned the folder tile invites you instead of saying 0 tracks', () => {
  const lib = S.layout(rig({ ui: { ...S.initUi(), screen: 'source' } })).find((r) => r.key === 'library');
  assert.doesNotMatch(lib.sub, /^0 TRACKS/);
  assert.match(lib.sub, /STAYS ON THIS DEVICE/);
});
