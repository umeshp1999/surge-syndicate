// Own-music library: folder scan job, analysis cache, crew crate manifest, permission wording. All DOM-free.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isAudioName, listAudio, fingerprint, memoryKV, LibraryStore, runScan, parseCrewManifest, permissionMessage, bpmReport } from './library-core.js';

const f = (name, size = 100, lastModified = 1, rel) => ({ name, size, lastModified, webkitRelativePath: rel ?? name });

test('only audio files are scanned, hidden/resource files and non-audio are skipped, sorted by path', () => {
  const got = listAudio([f('b.mp3', 1, 1, 'Set/b.mp3'), f('a.WAV', 1, 1, 'Set/a.WAV'), f('cover.jpg'), f('notes.nfo'), f('._a.wav', 1, 1, 'Set/._a.wav'), f('c.flac', 1, 1, 'Set/sub/c.flac'), f('x.txt')]);
  assert.deepEqual(got.map((x) => x.webkitRelativePath), ['Set/a.WAV', 'Set/b.mp3', 'Set/sub/c.flac']);
  assert.ok(isAudioName('x.m4a') && isAudioName('x.OGG') && !isAudioName('x.xml') && !isAudioName('mp3'));
});

test('a fingerprint changes when the file changes and is stable otherwise', () => {
  assert.equal(fingerprint(f('a.wav', 5, 9, 'D/a.wav')), fingerprint(f('a.wav', 5, 9, 'D/a.wav')));
  assert.notEqual(fingerprint(f('a.wav', 5, 9, 'D/a.wav')), fingerprint(f('a.wav', 6, 9, 'D/a.wav')));
  assert.notEqual(fingerprint(f('a.wav', 5, 9, 'D/a.wav')), fingerprint(f('a.wav', 5, 10, 'D/a.wav')));
});

const fake = () => {
  const calls = { decode: [], analyse: [] };
  return {
    calls,
    decode: async (file) => { calls.decode.push(file.name); if (file.name.startsWith('bad')) throw new Error('cannot decode'); return { L: new Float32Array(10), R: new Float32Array(10), sr: 44100 }; },
    analyse: async (audio, { onProgress, signal }) => { calls.analyse.push(1); onProgress(0.5); if (signal.aborted) throw new Error('cancelled'); onProgress(1); return { bpm: 128, firstBeat: 0.1, key: { name: 'A minor', camelot: '8A', confidence: 0.4 }, seconds: 5, peaks: new Float32Array(600) }; },
  };
};

test('a scan analyses every file, reports progress per file, and stores each result', async () => {
  const store = new LibraryStore(memoryKV()), d = fake(), events = [];
  const files = [f('one.wav'), f('two.mp3'), f('three.flac')];
  const r = await runScan({ files, store, ...d, onProgress: (e) => events.push(e) }).done;
  assert.deepEqual({ analysed: r.analysed, cached: r.cached, failed: r.failed.length, cancelled: r.cancelled }, { analysed: 3, cached: 0, failed: 0, cancelled: false });
  assert.equal((await store.all()).length, 3);
  assert.ok(events.some((e) => e.file === 'two.mp3' && e.fileFraction === 0.5));
  assert.equal(events.at(-1).done, 3);
  assert.equal(events.at(-1).total, 3);
});

test('the second scan of the same folder reuses stored analysis (nothing decoded)', async () => {
  const kv = memoryKV(), files = [f('one.wav'), f('two.wav')];
  await runScan({ files, store: new LibraryStore(kv), ...fake() }).done;
  const d = fake();
  const r = await runScan({ files, store: new LibraryStore(kv), ...d }).done; // a "reload": new store, same kv
  assert.equal(r.cached, 2); assert.equal(r.analysed, 0); assert.equal(d.calls.decode.length, 0);
});

test('a changed file is analysed again', async () => {
  const kv = memoryKV();
  await runScan({ files: [f('one.wav', 10, 1)], store: new LibraryStore(kv), ...fake() }).done;
  const d = fake();
  const r = await runScan({ files: [f('one.wav', 11, 1)], store: new LibraryStore(kv), ...d }).done;
  assert.equal(r.analysed, 1); assert.equal(d.calls.decode.length, 1);
});

test('one unreadable file is reported and the rest still finish', async () => {
  const r = await runScan({ files: [f('a.wav'), f('bad.mp3'), f('c.wav')], store: new LibraryStore(memoryKV()), ...fake() }).done;
  assert.equal(r.analysed, 2); assert.equal(r.failed.length, 1);
  assert.equal(r.failed[0].name, 'bad.mp3'); assert.match(r.failed[0].reason, /decode/);
});

test('cancel stops after the current file and leaves finished results stored', async () => {
  const store = new LibraryStore(memoryKV()), d = fake(); let job;
  job = runScan({ files: [f('a.wav'), f('b.wav'), f('c.wav'), f('d.wav')], store, ...d, onProgress: (e) => { if (e.done === 1 && e.fileFraction === 1) job.cancel(); } });
  const r = await job.done;
  assert.equal(r.cancelled, true);
  assert.ok(r.analysed >= 1 && r.analysed < 4, `analysed ${r.analysed}`);
  assert.equal((await store.all()).length, r.analysed);
});

test('the folder handle is kept with its name and read back by a new store', async () => {
  const kv = memoryKV(); const handle = { kind: 'directory', name: 'Techno 2026' };
  await new LibraryStore(kv).setFolder(handle);
  const back = await new LibraryStore(kv).getFolder();
  assert.deepEqual(back, handle);
  await new LibraryStore(kv).clear();
  assert.equal(await new LibraryStore(kv).getFolder(), null);
  assert.equal((await new LibraryStore(kv).all()).length, 0);
});

test('permission wording says what to do, in plain words', () => {
  assert.equal(permissionMessage('granted', 'Techno'), '');
  assert.match(permissionMessage('prompt', 'Techno'), /ALLOW/i);
  assert.match(permissionMessage('prompt', 'Techno'), /Techno/);
  assert.match(permissionMessage('denied', 'Techno'), /pick the folder again/i);
  assert.match(permissionMessage('unsupported', ''), /pick the folder again|each visit/i);
});

test('crew manifest: valid tracks load, tracks without a file, title or rights note are refused with the reason', () => {
  const r = parseCrewManifest({ tracks: [
    { title: 'Night Shift', artist: 'SURGE', file: 'night.mp3', bpm: 130, key: '8A', rights: 'Owned by the crew, cleared 2026' },
    { title: 'No Rights', artist: 'X', file: 'x.mp3' },
    { artist: 'Y', file: 'y.mp3', rights: 'ok' },
    { title: 'No File', rights: 'ok' },
  ] });
  assert.equal(r.tracks.length, 1);
  assert.deepEqual(r.tracks[0], { title: 'Night Shift', artist: 'SURGE', file: 'night.mp3', bpm: 130, key: '8A', rights: 'Owned by the crew, cleared 2026', firstBeat: undefined });
  assert.equal(r.problems.length, 3);
  assert.match(r.problems.join('|'), /rights/i);
});

test('an empty or missing crew manifest is an empty state, never invented tracks', () => {
  for (const m of [{ _note: 'x', tracks: [] }, {}, null, 'junk']) {
    const r = parseCrewManifest(m);
    assert.deepEqual(r.tracks, []); assert.match(r.empty, /manifest\.json/);
  }
});

test('bpmReport lists the BPM error of every file against the known truth', () => {
  const rows = bpmReport([{ path: 'a.wav', bpm: 132.1 }, { path: 'b.wav', bpm: 64.5 }, { path: 'c.wav', bpm: 0 }],
    [{ file: 'a.wav', bpm: 132 }, { file: 'b.wav', bpm: 129 }, { file: 'c.wav', bpm: 140 }]);
  assert.equal(rows.rows.length, 3);
  assert.equal(rows.rows[0].octave, 'ok'); assert.equal(rows.rows[1].octave, 'half'); assert.equal(rows.rows[2].octave, 'miss');
  assert.equal(rows.worstAbs, 140);
  assert.equal(rows.meanAbsOk, 0.1);
});
