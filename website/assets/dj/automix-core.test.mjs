// Auto-mix: picks a compatible next track, syncs, blends over N bars with an EQ swap, hands over the moment a person touches a control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from './core.js';
import { renderTrackData } from './genres-core.js';
import { AutoMix, coreIO, engineIO, planMix, pickNext } from './automix-core.js';

const SR = 44100;
const SECTIONS = [['intro', 8], ['main', 8], ['outro', 8]]; // 24 bars, about 45 s
const asTrack = (genre, seed) => { const t = renderTrackData(genre, seed, { sections: SECTIONS }); return { name: t.name, bpm: t.bpm, firstBeat: 0, sr: t.sampleRate, L: t.left, R: t.right, engineKey: t.key.camelot, key: t.key.camelot, genre }; };

test('planMix starts on a 4-bar line so the blend ends with the outgoing track', () => {
  const p = planMix(480, 16); assert.deepEqual([p.startBeat, p.endBeat, p.bars], [416, 480, 16]); // outro of a 120-bar track
  assert.deepEqual([planMix(480, 32).startBeat, planMix(480, 32).endBeat], [352, 480]);
  const q = planMix(100, 16); assert.equal(q.startBeat % 16, 0); assert.ok(q.endBeat <= 100 && q.startBeat >= 0);
  assert.equal(planMix(30, 16).bars, 6, 'short track: the blend shrinks to what is left (whole bars)');
});

test('pickNext: key-compatible first, never a played track, falls back to tempo, then to anything left', () => {
  const lib = [
    { name: 'cur', bpm: 128, engineKey: '8A' }, { name: 'a', bpm: 129, engineKey: '9A' }, { name: 'b', bpm: 128, engineKey: '3A' }, { name: 'c', bpm: 140, engineKey: '8A' },
  ];
  const a = pickNext(lib[0], lib, new Set(['cur'])); assert.equal(a.track.name, 'a'); assert.equal(a.mode, 'key'); assert.equal(a.relation, 'smooth');
  const b = pickNext(lib[0], lib, new Set(['cur', 'a'])); assert.equal(b.track.name, 'b'); assert.equal(b.mode, 'bpm', 'no compatible key left: nearest tempo within reach');
  const c = pickNext(lib[0], lib, new Set(['cur', 'a', 'b'])); assert.equal(c.track.name, 'c'); assert.equal(c.mode, 'any');
  assert.equal(pickNext(lib[0], lib, new Set(lib.map((x) => x.name))), null);
});

function rig(opts = {}) {
  const core = new Core({ sr: SR }), lib = [asTrack('groove', 3), asTrack('groove', 5), asTrack('dark', 2)];
  lib.forEach((t) => core.addTrack(t));
  const am = new AutoMix(coreIO(core), { bars: 8, mixes: 2, ...opts });
  return { core, am, lib };
}
// render in small blocks, ticking the auto-mixer like the page does; returns master audio + a per-block log
function run(r, seconds, { block = 0.05, onBlock } = {}) {
  const out = { L: [], R: [], log: [] }, n = Math.round(block * SR);
  for (let t = 0; t < seconds; t += block) {
    r.am.tick(); const o = r.core.render(n); out.L.push(o.L.slice()); out.R.push(o.R.slice());
    const st = r.core.getState(); out.log.push({ t, phase: r.am.phase, xf: st.mixer.xf, lo: st.mixer.ch.map((c) => c.eq[0]), playing: st.decks.map((d) => d.playing), master: st.master, names: st.decks.map((d) => d.name), perr: st.decks[0].playing && st.decks[1].playing ? Math.abs(((st.decks[0].phase - st.decks[1].phase + 1.5) % 1) - 0.5) : null });
    onBlock?.(t, st);
    if (r.am.phase === 'finished' || r.am.phase === 'manual') break;
  }
  return out;
}
const cat = (blocks) => { const n = blocks.reduce((a, b) => a + b.length, 0), o = new Float32Array(n); let i = 0; for (const b of blocks) { o.set(b, i); i += b.length; } return o; };

test('a 3-track auto-mix runs start to finish with a bass swap, no clipping, no gaps', () => {
  const r = rig(), ev = []; r.am.on((e) => ev.push(e));
  r.am.start();
  // jump the first track to a few bars before its blend point to keep the test short (a person does the same with a hot cue)
  const lead = r.core.d(1); lead.seekTo(Math.round((planMix(lead.track.L.length / SR * lead.track.bpm / 60, 8).startBeat - 12) * 60 / lead.track.bpm * SR));
  const o = run(r, 200);
  assert.equal(r.am.phase, 'finished', `ended in ${r.am.phase}`);
  assert.equal(r.am.history.length, 3, 'three different tracks were played');
  assert.equal(new Set(r.am.history.map((h) => h.name)).size, 3);
  assert.equal(ev.filter((e) => e.type === 'mix-start').length, 2); assert.equal(ev.filter((e) => e.type === 'mix-end').length, 2);
  assert.ok(ev.filter((e) => e.type === 'next').every((e) => e.mode && e.reason), 'each choice says how it was made');
  const L = cat(o.L), R = cat(o.R);
  let peak = 0, nan = 0; for (let i = 0; i < L.length; i++) { if (!Number.isFinite(L[i]) || !Number.isFinite(R[i])) nan++; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
  assert.equal(nan, 0); assert.ok(peak < 1.0, `peak ${peak}`);
  // the bass swap really happened in the middle of the first blend: leader low cut, incoming low open, in that order
  const firstRun = []; for (const x of o.log) { if (x.phase === 'mixing') firstRun.push(x); else if (firstRun.length) break; } // the first blend only: deck 1 -> deck 2
  assert.ok(firstRun.length > 20);
  const first = firstRun[0], mid = firstRun[Math.floor(firstRun.length / 2) + 3], last = firstRun.at(-1);
  const startErr = firstRun.slice(2, 5).map((x) => x.perr); assert.ok(startErr.every((e) => e !== null && e < 0.04), `the incoming deck is on the beat once its platter is up to speed (60 ms), not a tick late (beat phase error ${startErr})`);
  assert.ok(first.lo[1] < 0.1 && first.lo[0] > 0.4, `start: incoming (deck 2) low cut ${first.lo}`);
  assert.ok(mid.lo[1] > 0.4 && mid.lo[0] < 0.1, `after the middle the lows have swapped ${mid.lo}`);
  assert.ok(last.xf > 0.8, `fader ends on the incoming side (${last.xf})`);
  // no dead gap: every 0.5 s window of the whole mix stays within 15 dB of the median
  const win = SR / 2, rmsArr = []; for (let i = 0; i + win < L.length; i += win) { let s = 0; for (let j = i; j < i + win; j++) s += L[j] * L[j]; rmsArr.push(Math.sqrt(s / win)); }
  const med = [...rmsArr].sort((a, b) => a - b)[Math.floor(rmsArr.length / 2)];
  assert.ok(Math.min(...rmsArr.slice(2, -2)) > med * 0.18, `quietest window ${Math.min(...rmsArr.slice(2, -2))} vs median ${med}`);
});

test('the moment a person touches a control, auto-mix lets go and stops moving anything', () => {
  const r = rig(), ev = []; r.am.on((e) => ev.push(e));
  r.am.start();
  const lead = r.core.d(1); lead.seekTo(Math.round((planMix(lead.track.L.length / SR * lead.track.bpm / 60, 8).startBeat - 8) * 60 / lead.track.bpm * SR));
  run(r, 60, { onBlock: () => { if (r.am.phase === 'mixing' && !r.touched && r.core.getState().mixer.xf !== r.core.getState().mixer.xf + 1 && r.am.progress > 0.2) { r.touched = true; r.core.set('mix.crossfader', 0.37); } } });
  assert.equal(r.am.phase, 'manual');
  const h = ev.find((e) => e.type === 'handover'); assert.ok(h && h.id === 'mix.crossfader' && h.during === 'mixing');
  const before = JSON.stringify(r.core.getState().mixer);
  for (let i = 0; i < 40; i++) { r.am.tick(); r.core.render(2205); }
  assert.equal(r.core.getState().mixer.xf, 0.37, 'the fader stays where the person put it');
  assert.equal(JSON.stringify(r.core.getState().mixer.ch.map((c) => c.eq)), JSON.stringify(JSON.parse(before).ch.map((c) => c.eq)), 'EQs untouched after handover');
});

test('the auto-mixer\'s own moves are not mistaken for a person', () => {
  const r = rig(); r.am.start(); run(r, 3);
  assert.notEqual(r.am.phase, 'manual');
});

test('smart fader keeps the blend level steadier than a plain linear fade', () => {
  const dev = (smart) => {
    const r = rig({ smartFader: smart }); r.am.start();
    const lead = r.core.d(1); lead.seekTo(Math.round((planMix(lead.track.L.length / SR * lead.track.bpm / 60, 8).startBeat - 4) * 60 / lead.track.bpm * SR));
    const o = run(r, 60); const L = cat(o.L);
    const idx = o.log.map((x, i) => (x.phase === 'mixing' ? i : -1)).filter((i) => i >= 0), a = Math.round(idx[0] * 0.05 * SR), b = Math.round((idx.at(-1) + 1) * 0.05 * SR);
    const win = Math.round(SR * 0.5), v = []; for (let i = a; i + win < b; i += win) { let s = 0; for (let j = i; j < i + win; j++) s += L[j] * L[j]; v.push(10 * Math.log10(s / win + 1e-12)); }
    return Math.max(...v) - Math.min(...v);
  };
  const plain = dev(false), smart = dev(true);
  assert.ok(smart <= plain + 0.25, `level swing: smart ${smart.toFixed(2)} dB vs plain ${plain.toFixed(2)} dB`);
});

test('engineIO: moves go out tagged auto, input events reach auto-mix, dispose stops watching', () => {
  const sent = [], watch = [], subs = new Set(), lib = [{ name: 'x', _audio: { L: new Float32Array(2), R: new Float32Array(2), sr: 48000 } }];
  const dj = { library: lib, state: { decks: [], master: 1 }, ctx: { sampleRate: 48000 }, sendAuto: (...a) => sent.push(a), watchInput: (on) => watch.push(on), loadToDeck: (...a) => sent.push(['load', ...a]),
    on: (ev, f) => { assert.equal(ev, 'input'); subs.add(f); return () => subs.delete(f); } };
  const io = engineIO(dj), am = new AutoMix(io, {}); io.press('d1.play'); io.tap('d2.sync'); io.set('mix.crossfader', 0.5); io.load(2, lib[0], true);
  assert.deepEqual(sent, [['d1.play', 'press'], ['d2.sync', 'press'], ['d2.sync', 'release'], ['mix.crossfader', 'set', 0.5], ['load', 2, 0, { play: true }]]);
  assert.equal(io.sr, 48000); assert.equal(io.audio(lib[0]).sr, 48000); assert.deepEqual(watch, [true]);
  am.phase = 'mixing'; [...subs][0]({ id: 'd1.cue', kind: 'press' }); assert.equal(am.phase, 'manual');
  am.dispose(); assert.deepEqual(watch, [true, false]); assert.equal(subs.size, 0);
});
