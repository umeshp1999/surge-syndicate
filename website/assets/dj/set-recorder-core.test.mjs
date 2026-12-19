import test from 'node:test';
import assert from 'node:assert/strict';
import { SetRecorder, wavHeader, tracklistTxt, cueSheet, stamp } from './set-recorder-core.js';

const SR = 8000; // small rate keeps the fixtures light; the logic is rate independent
const st = (a, b, { xf = 0.5, curve = 0 } = {}) => ({
  master: 1, mixer: { xf, xfCurve: curve, ch: [{ fader: 1, input: 0 }, { fader: 1, input: 0 }] },
  decks: [a, b].map((d, i) => ({ n: i + 1, name: d?.name ?? null, bpm: d?.bpm ?? 0, playing: !!d?.playing })),
});
const A = { name: 'Alpha', bpm: 128, playing: true }, B = { name: 'Bravo', bpm: 130, playing: true };
const lookup = (name) => ({ Alpha: { key: '8A', source: 'engine' }, Bravo: { key: '9A', source: 'file' }, Charlie: { key: '10A', source: 'audius', artist: 'Someone' }, Preview: {} }[name] || {});
function feed(rec, seconds, state, amp = 0.25) { // push audio and observe at 10 Hz
  const n = Math.round(seconds * SR), step = SR / 10;
  for (let i = 0; i < n; i += step) { const len = Math.min(step, n - i), L = new Float32Array(len).fill(amp), R = new Float32Array(len).fill(-amp); rec.observe(state); rec.push(L, R); }
}

test('wavHeader: 16-bit stereo PCM with the right sizes', () => {
  const h = new DataView(wavHeader(SR, 1000));
  const tag = (o) => String.fromCharCode(h.getUint8(o), h.getUint8(o + 1), h.getUint8(o + 2), h.getUint8(o + 3));
  assert.deepEqual([tag(0), tag(8), tag(12), tag(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.equal(h.getUint32(4, true), 36 + 4000); assert.equal(h.getUint32(40, true), 4000);
  assert.equal(h.getUint16(22, true), 2); assert.equal(h.getUint32(24, true), SR); assert.equal(h.getUint16(34, true), 16);
});

test('the recording holds the audio exactly as pushed, in order', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  rec.push(Float32Array.of(0.5, -0.5, 0.25), Float32Array.of(-1, 1, 0));
  const out = rec.stop(), pcm = new Int16Array(out.pcm.reduce((a, c) => { const m = new Int16Array(a.length + c.length); m.set(a); m.set(c, a.length); return m; }, new Int16Array(0)));
  assert.equal(out.frames, 3); assert.deepEqual(Array.from(pcm), [16384, -32767, -16383, 32767, 8192, 0]);
  const bytes = out.wavParts.reduce((a, p) => a + p.byteLength, 0); assert.equal(bytes, 44 + 3 * 4);
});

test('tracklist: a track is listed when it becomes audible, in order, with deck, BPM and key', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  feed(rec, 60, st(A, null, { xf: 0 }));                       // Alpha alone, 0-60 s
  feed(rec, 30, st(A, B, { xf: 0.5 }));                        // blend: both audible, 60-90 s
  feed(rec, 60, st({ ...A, playing: false }, B, { xf: 1 }));   // Bravo alone, 90-150 s
  const out = rec.stop(), L = out.tracklist;
  assert.deepEqual(L.map((x) => x.name), ['Alpha', 'Bravo']);
  assert.ok(Math.abs(L[0].start - 0) < 0.2 && Math.abs(L[1].start - 60) < 0.3, `starts ${L.map((x) => x.start)}`);
  assert.deepEqual([L[0].key, L[0].bpm, L[1].key, L[1].deck], ['8A', 128, '9A', 2]);
  assert.ok(Math.abs(L[0].end - 90) < 0.5 && Math.abs(L[1].end - 150) < 0.5, 'ends when it stops being audible');
});

test('a quick preview (under 20 s audible) is not a track in the set', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  feed(rec, 30, st(A, null, { xf: 0 }));
  feed(rec, 8, st(A, { name: 'Preview', bpm: 126, playing: true }, { xf: 0.5 }));
  feed(rec, 30, st(A, null, { xf: 0 }));
  assert.deepEqual(rec.stop().tracklist.map((x) => x.name), ['Alpha']);
});

test('a deck that is playing but faded out (crossfader the other way) is not audible', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  feed(rec, 40, st(A, B, { xf: 0, curve: 0 }));   // curve THRU: both full! Bravo audible
  assert.equal(rec.stop().tracklist.length, 2);
  const r2 = new SetRecorder({ sr: SR, lookup }); r2.start();
  feed(r2, 40, st(A, B, { xf: 0, curve: 2 }));    // sharp curve at xf 0: Bravo cut
  assert.deepEqual(r2.stop().tracklist.map((x) => x.name), ['Alpha']);
});

test('TRACK MARK adds a manual line at that moment, named after what is audible', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  feed(rec, 45, st(A, null, { xf: 0 })); rec.mark(); feed(rec, 20, st(A, null, { xf: 0 }));
  const m = rec.stop().marks; assert.equal(m.length, 1); assert.ok(Math.abs(m[0].at - 45) < 0.2); assert.equal(m[0].name, 'Alpha');
});

test('Audius audio is left out of the recording and the tracklist says so', () => {
  const rec = new SetRecorder({ sr: SR, lookup }); rec.start();
  feed(rec, 30, st(A, null, { xf: 0 }), 0.25);
  feed(rec, 30, st({ ...A, playing: false }, { name: 'Charlie', bpm: 128, playing: true }, { xf: 1 }), 0.25);
  feed(rec, 20, st(A, null, { xf: 0 }), 0.25);
  const out = rec.stop(), pcm = out.pcm, flat = new Int16Array(pcm.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of pcm) { flat.set(c, o); o += c.length; }
  const at = (s) => Math.abs(flat[Math.round(s * SR) * 2]);
  assert.ok(at(10) > 4000, 'own audio recorded'); assert.equal(at(45), 0, 'Audius stretch is silent'); assert.ok(at(70) > 4000, 'recording resumes after it');
  const c = out.tracklist.find((x) => x.name === 'Charlie'); assert.ok(c && c.excluded === true && c.source === 'audius');
  assert.match(tracklistTxt(out.tracklist, { sr: SR }), /Charlie.*not recorded/i);
  assert.ok(out.excludedSeconds > 28 && out.excludedSeconds < 32, `excluded ${out.excludedSeconds}`);
});

test('the length cap stops the recording instead of eating memory', () => {
  const rec = new SetRecorder({ sr: SR, lookup, maxSeconds: 5 }); rec.start();
  feed(rec, 8, st(A, null, { xf: 0 }));
  const out = rec.stop(); assert.equal(out.truncated, true); assert.ok(out.frames <= 5 * SR + SR / 10);
});

test('text tracklist and CUE sheet carry the same timestamps', () => {
  const list = [{ n: 1, name: 'Alpha', start: 0, end: 90, bpm: 128, key: '8A', deck: 1 }, { n: 2, name: 'Say "Bravo"', start: 3725.5, end: 4000, bpm: 130, key: '9A', deck: 2 }];
  assert.equal(stamp(3725.5), '1:02:05'); assert.equal(stamp(59.9), '0:00:59');
  const txt = tracklistTxt(list, { sr: SR, title: 'SURGE set' });
  assert.match(txt, /01\s+0:00:00\s+Alpha/); assert.match(txt, /02\s+1:02:05\s+Say "Bravo"/); assert.match(txt, /128 BPM/); assert.match(txt, /9A/);
  const cue = cueSheet(list, 'set.wav', { title: 'SURGE set' });
  assert.match(cue, /FILE "set\.wav" WAVE/); assert.match(cue, /TRACK 01 AUDIO/);
  assert.match(cue, /INDEX 01 00:00:00/); assert.match(cue, /INDEX 01 62:05:37/); // 3725.5 s = 62 min 5.5 s = 37 frames of 75
  assert.match(cue, /TITLE "Say 'Bravo'"/, 'double quotes cannot live inside a CUE title');
});
