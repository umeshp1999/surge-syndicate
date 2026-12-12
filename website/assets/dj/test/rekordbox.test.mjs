import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRekordbox, matchFiles, rowsAt, titleAt, deckTrack } from '../rekordbox-core.js';
import { Core } from '../core.js';

const xml = readFileSync(new URL('./rekordbox-sample.xml', import.meta.url), 'utf8');
const lib = () => parseRekordbox(xml);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('collection: names, BPM, key, duration and decoded paths', () => {
  const d = lib();
  assert.equal(d.tracks.length, 4);
  const [a, b, c] = d.tracks;
  assert.deepEqual([a.id, a.name, a.artist, a.bpm, a.key, a.seconds, a.size], ['101', 'Cage Test One', 'Sample Crew', 128, '8A', 30, 1323044]);
  assert.equal(a.path, 'D:/Music/Surge Set/Cage Test One.wav');
  assert.equal(b.name, "Thorn & Chain 'VIP'");
  assert.equal(b.path, 'D:/Music/Surge Set/b-sides/Thorn & Chain.wav');
  assert.equal(c.path, '/Users/sample/Music/No Analysis.mp3'); // macOS paths keep their leading slash
  assert.equal(c.bpm, 0);
});

test('playlists: folder tree, TrackID keys, Location keys, unknown keys dropped', () => {
  const d = lib();
  const [folder, byPath] = d.root.children;
  assert.deepEqual([folder.type, folder.name, byPath.type, byPath.name], ['folder', 'SURGE nights', 'playlist', 'By path']);
  assert.deepEqual(folder.children[0].trackIds, ['102', '101']);
  assert.deepEqual(byPath.trackIds, ['104']);
  assert.equal(d.playlistCount, 2);
});

test('beat grid: TEMPO marks kept, firstBeat is a downbeat', () => {
  const [a, b] = lib().tracks;
  // Inizio 0.969 is beat 3 of a bar at 128 BPM: the downbeat is 2 beats earlier
  near(a.firstBeat, 0.969 - 2 * 60 / 128);
  assert.deepEqual(a.grid, [{ t: 0.969, bpm: 128, beat: 3 }]);
  assert.equal(b.grid.length, 2);
  near(b.firstBeat, 0.1);
});

test('cues: hot cues by letter slot, memory cues and loops', () => {
  const { cues } = lib().tracks[0];
  assert.equal(cues.hot.length, 8);
  assert.deepEqual(cues.hot[0], { t: 7.5 });
  assert.equal(cues.hot[1], null);
  assert.deepEqual(cues.hot[2], { t: 15, end: 16.875 });
  assert.deepEqual(cues.mem, [{ t: 1.875 }, { t: 22.5, end: 24.375 }]);
});

test('a file that is not a rekordbox collection is refused with a readable message', () => {
  assert.throws(() => parseRekordbox('<plist><dict/></plist>'), /not a rekordbox/i);
  assert.throws(() => parseRekordbox('hello'), /not a rekordbox/i);
  assert.throws(() => parseRekordbox('<DJ_PLAYLISTS><COLLECTION>'), /not a rekordbox|unclosed/i);
});

test('file matching: longest path tail wins, size breaks ties, ambiguous names are not guessed', () => {
  const d = lib();
  const f = (path, size = 0) => ({ path, size });
  const files = [f('Surge Set/Cage Test One.wav', 1323044), f('Surge Set/b-sides/thorn & chain.WAV'), f('Other/Cage Test One.wav', 999)];
  const m = matchFiles(d.tracks, files);
  assert.equal(m.get('101'), files[0]);
  assert.equal(m.get('102'), files[1]); // case differs
  assert.equal(m.get('104'), files[2]);
  assert.equal(m.has('103'), false);
  // flat multi-file selection (no folders): size picks between two files of one name
  const flat = [f('Cage Test One.wav', 999), f('Cage Test One.wav', 1323044)];
  const m2 = matchFiles(d.tracks, flat);
  assert.equal(m2.get('101'), flat[1]);
  assert.equal(m2.get('104'), flat[0]);
  const m3 = matchFiles(d.tracks, [f('Cage Test One.wav', 5), f('Cage Test One.wav', 6)]);
  assert.equal(m3.has('101'), false);
});

test('a file another track matches better is not borrowed by a namesake', () => {
  const d = lib(); // 101 is "Surge Set/Cage Test One.wav", 104 is "Other/Cage Test One.wav"
  const only = { path: 'Surge Set/Cage Test One.wav', size: 1323044 };
  const m = matchFiles(d.tracks, [only]);
  assert.equal(m.get('101'), only);
  assert.equal(m.has('104'), false);
  // picked flat (name only): the size says whose file it is
  const flat = { path: 'Cage Test One.wav', size: 999 };
  assert.deepEqual([...matchFiles(d.tracks, [flat]).keys()], ['104']);
});

test('navigation: root lists all tracks and playlists, folders drill down', () => {
  const d = lib();
  assert.deepEqual(rowsAt(d, []).map((r) => [r.kind, r.name]), [['all', 'ALL TRACKS'], ['folder', 'SURGE nights'], ['playlist', 'By path']]);
  assert.equal(rowsAt(d, ['all']).length, 4);
  assert.deepEqual(rowsAt(d, [0]).map((r) => r.name), ['Opening']);
  assert.deepEqual(rowsAt(d, [0, 0]).map((r) => [r.kind, r.track.id]), [['track', '102'], ['track', '101']]);
  assert.equal(titleAt(d, [0, 0]), 'SURGE nights / Opening');
  assert.equal(titleAt(d, []), 'REKORDBOX');
});

// ---- applying to a deck: real Core, sample positions
const SR = 8000;
const audio = (seconds = 30) => { const L = new Float32Array(SR * seconds).fill(0.5); return { sr: SR, L, R: L }; };
const loaded = (i, sr = SR) => {
  const c = new Core({ sr });
  const t = deckTrack(lib().tracks[i], audio());
  c.loadTrack(1, t);
  return { c, d: c.d(1) };
};

test('loading applies BPM, grid, hot cues, memory cues and loops to the deck', () => {
  const { c, d } = loaded(0);
  assert.equal(d.bpm, 128);
  near(d.fb, Math.round((0.969 - 2 * 60 / 128) * SR * 1e6) / 1e6, 0.01);
  assert.equal(d.hotcues[0].pos, 7.5 * SR);
  assert.deepEqual(d.hotcues[2], { pos: 15 * SR, loop: { in: 15 * SR, out: 16.875 * SR } });
  assert.deepEqual(d.memory, [{ pos: 1.875 * SR }, { pos: 22.5 * SR, loop: { in: 22.5 * SR, out: 24.375 * SR } }]);
  assert.equal(d.cue, 1.875 * SR); // cued at the first memory cue
  assert.equal(d.pos, d.cue);
  c.press('d1.pm_hotcue'); c.release('d1.pm_hotcue'); c.press('d1.pm_hotcue'); c.release('d1.pm_hotcue'); // back to HOT CUE mode
  c.press('d1.pad1');
  assert.equal(d.pos, 7.5 * SR);
});

test('cue positions follow the deck sample rate when the file is resampled', () => {
  const { d } = loaded(0, SR * 2);
  assert.equal(d.hotcues[0].pos, 7.5 * SR * 2);
});

test('a second TEMPO mark changes BPM and grid from that point on', () => {
  const { c, d } = loaded(1);
  assert.equal(d.bpm, 140);
  d.seekTo(20 * SR);
  assert.equal(d.bpm, 150);
  near(d.phase(), ((20 - 13.814) * 150 / 60) % 1, 1e-6);
  assert.equal(c.getState().decks[0].bpm, 150);
  near(c.getState().decks[0].firstBeat, 13.814, 1e-9);
});

test('two tracks with one name stay distinct by id (track number, prev/next)', () => {
  const c = new Core({ sr: SR });
  for (const id of ['1', '2', '3']) c.addTrack({ id, name: id === '3' ? 'Other' : 'Intro', bpm: 130, firstBeat: 0, ...audio(3) });
  c.loadTrack(1, c.library[1]);
  assert.deepEqual([c.getState().decks[0].id, c.getState().decks[0].trackNo], ['2', 2]);
  c.loadRelative(1, 1);
  assert.equal(c.d(1).track.id, '3');
});

test('a track without analysis still loads (BPM measured from the audio)', () => {
  const { d } = loaded(2);
  assert.ok(d.bpm > 0);
  assert.deepEqual(d.memory, []);
});
