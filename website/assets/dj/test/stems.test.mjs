// Deck stems: drums / bass / melody / fx mute + solo, through the real Core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core, CONTROLS } from '../core.js';
import { PAD_LABELS } from '../screen-draw.js';
import { leds } from '../bind-core.js';

const SR = 44100, SECS = 40;
const F = { drums: 1000, bass: 110, melody: 440, fx: 3000 };
const AMP = { drums: 0.2, bass: 0.2, melody: 0.15, fx: 0.1 };
function stemTrack(name = 'stem-fixture') {
  const n = SECS * SR, stems = {}, L = new Float32Array(n);
  for (const k of Object.keys(F)) {
    const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = AMP[k] * Math.sin(2 * Math.PI * F[k] * i / SR);
    stems[k] = { L: a, R: a.slice() };
    for (let i = 0; i < n; i++) L[i] += a[i];
  }
  return { name, bpm: 120, firstBeat: 0, sr: SR, L, R: L.slice(), stems };
}
// magnitude of one frequency (Goertzel) in a block
function mag(x, f) { const w = 2 * Math.PI * f / SR; let re = 0, im = 0; for (let i = 0; i < x.length; i++) { re += x[i] * Math.cos(w * i); im += x[i] * Math.sin(w * i); } return 2 * Math.hypot(re, im) / x.length; }
function levels(c, seconds = 0.5) { const o = c.render(Math.round(seconds * SR)); c.mix.xf = 0; return Object.fromEntries(Object.keys(F).map((k) => [k, mag(o.d1L, F[k])])); }
function setup() { const c = new Core({ sr: SR }); c.loadTrack(1, stemTrack()); c.press('d1.play'); c.render(SR); return c; }

test('all stems on: the deck plays the plain mix, every stem present', () => {
  const c = setup(), lv = levels(c);
  for (const k of Object.keys(F)) assert.ok(lv[k] > AMP[k] * 0.9 * 0.5 || lv[k] > 0.02, `${k} present ${lv[k]}`);
  const lv0 = lv; assert.ok(lv0.drums > 0.05 && lv0.bass > 0.05);
});

test('mute drums removes it and leaves the rest untouched', () => {
  const c = setup(), before = levels(c);
  c.press('d1.stem_drums'); c.render(SR); // settle: the new mix is built ahead of the playhead
  const after = levels(c);
  assert.ok(after.drums < before.drums * 0.02, `drums ${before.drums} -> ${after.drums}`);
  for (const k of ['bass', 'melody', 'fx']) assert.ok(Math.abs(after[k] - before[k]) < before[k] * 0.05, `${k} unchanged ${before[k]} -> ${after[k]}`);
  c.press('d1.stem_drums'); c.render(SR); // un-mute
  const back = levels(c);
  assert.ok(Math.abs(back.drums - before.drums) < before.drums * 0.03, 'drums back');
});

test('solo plays one stem only; SHIFT + the same control solos', () => {
  const c = setup(), before = levels(c);
  c.press('d1.shift'); c.press('d1.stem_bass'); c.release('d1.stem_bass'); c.release('d1.shift'); c.render(SR);
  const s = levels(c);
  assert.ok(s.bass > before.bass * 0.9);
  for (const k of ['drums', 'melody', 'fx']) assert.ok(s[k] < before[k] * 0.02, `${k} silent in solo (${s[k]})`);
  assert.equal(c.getState().decks[0].stems.solo.bass, true);
  // soloing a second stem adds it; un-solo of the last returns everything
  c.press('d1.shift'); c.press('d1.stem_fx'); c.release('d1.stem_fx'); c.release('d1.shift'); c.render(SR);
  const s2 = levels(c); assert.ok(s2.fx > before.fx * 0.9 && s2.bass > before.bass * 0.9 && s2.drums < before.drums * 0.02);
  c.press('d1.shift'); c.press('d1.stem_bass'); c.release('d1.stem_bass'); c.press('d1.stem_fx'); c.release('d1.stem_fx'); c.release('d1.shift'); c.render(SR);
  const all = levels(c); for (const k of Object.keys(F)) assert.ok(Math.abs(all[k] - before[k]) < before[k] * 0.03, `${k} back after un-solo`);
});

test('stems pad mode: pads 1-4 mute, pads 5-8 solo, SHIFT + pad 1-4 also solos', () => {
  const c = setup(); const before = levels(c);
  c.press('d1.pm_stems'); c.release('d1.pm_stems');
  assert.equal(c.getState().decks[0].padMode, 'stems');
  c.press('d1.pad2'); c.release('d1.pad2'); c.render(SR);
  assert.equal(c.getState().decks[0].stems.mute.bass, true);
  assert.ok(levels(c).bass < before.bass * 0.02);
  c.press('d1.pad2'); c.release('d1.pad2'); // un-mute
  c.press('d1.pad7'); c.release('d1.pad7'); c.render(SR); // pad 7 = solo melody
  assert.equal(c.getState().decks[0].stems.solo.melody, true);
  c.press('d1.pad7'); c.release('d1.pad7');
  c.press('d1.shift'); c.press('d1.pad1'); c.release('d1.pad1'); c.release('d1.shift');
  assert.equal(c.getState().decks[0].stems.solo.drums, true);
});

test('a track without stems ignores the controls and says so', () => {
  const c = new Core({ sr: SR }); const t = stemTrack(); delete t.stems; c.loadTrack(1, t);
  c.press('d1.stem_drums');
  const st = c.getState().decks[0].stems; assert.equal(st.available, false); assert.equal(st.mute.drums, false);
});

test('jumping across the track after a mute is still right within a second', () => {
  const c = setup(); c.press('d1.stem_drums'); c.render(SR / 4);
  c.press('d1.needle'); c.set('d1.needle', 0.8); c.render(SR); // far jump into the part that was not rebuilt yet
  const after = levels(c); assert.ok(after.drums < 0.02, `drums after jump ${after.drums}`);
});

test('loading a new track clears stem mutes', () => {
  const c = setup(); c.press('d1.stem_drums'); c.loadTrack(1, stemTrack('second'));
  assert.equal(c.getState().decks[0].stems.mute.drums, false);
});

test('the stem controls are in the registry as local controls (no MIDI numbers shifted)', () => {
  const ids = CONTROLS.map((x) => x.id);
  for (const d of ['d1', 'd2']) for (const k of ['drums', 'bass', 'melody', 'fx']) { const x = CONTROLS.find((q) => q.id === `${d}.stem_${k}`); assert.ok(x && x.local, `${d}.stem_${k}`); }
  assert.ok(CONTROLS.find((q) => q.id === 'd1.pm_stems').local);
  const lastMidi = Math.max(...CONTROLS.map((x, i) => (x.local ? -1 : i)));
  assert.ok(ids.indexOf('d1.stem_drums') > lastMidi, 'after every control that has a MIDI number');
});

test('16-bit stems play like float ones (what the genre engine hands over)', () => {
  const t = stemTrack(); for (const k of Object.keys(t.stems)) for (const ch of ['L', 'R']) t.stems[k][ch] = Int16Array.from(t.stems[k][ch], (v) => Math.round(v * 32767));
  const c = new Core({ sr: SR }); c.loadTrack(1, t); c.press('d1.play'); c.render(SR);
  const before = levels(c); assert.ok(before.drums > 0.05, 'plain mix still plays');
  c.press('d1.stem_drums'); c.render(SR);
  const after = levels(c); assert.ok(after.drums < before.drums * 0.02 && after.bass > before.bass * 0.9, JSON.stringify(after));
});

test('the touchscreen and the pad LEDs know the STEMS pad mode (a missing label crashed the screen)', () => {
  const c = new Core({ sr: SR }); c.loadTrack(1, stemTrack());
  c.press('d1.pm_stems'); c.release('d1.pm_stems');
  const mode = c.getState().decks[0].padMode; assert.ok(PAD_LABELS[mode]?.length === 8, `PAD_LABELS has ${mode}`);
  c.press('d1.pad2'); c.release('d1.pad2'); c.press('d1.pad5'); c.release('d1.pad5');
  const l = leds(c.getState());
  assert.equal(l.d1_pad_2.level, 1, 'muted bass pad lit'); assert.equal(l.d1_pad_5.level, 1, 'soloed drums pad lit'); assert.ok(l.d1_pad_1.level < 0.5, 'other pads dim');
});
