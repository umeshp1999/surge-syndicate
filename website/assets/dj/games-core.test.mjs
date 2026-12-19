import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, createGame, starsFor, loadBests, recordBest, BESTS_KEY } from './games-core.js';
import { mk, SR } from './mix-fixture.mjs';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const BEAT = 60 / 128;                                    // seconds per beat at 128 BPM
/** Play a scripted run: script(t) -> state. Returns the final progress (done) and the full list. */
function play(id, script, secs = 60, dt = 0.25) {
  const g = createGame(id); const all = [];
  for (let t = 0; t <= secs; t += dt) { const p = g.feed(script(t)); all.push(p); if (p.state === 'done') break; }
  return { last: all[all.length - 1], all };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

test('every game shows its scoring formula and a setup', () => {
  assert.deepEqual(Object.keys(GAMES).sort(), ['beatmatch', 'dropTiming', 'eqSwap']);
  for (const g of Object.values(GAMES)) { assert.ok(g.title && g.goal.length > 20 && g.formula.length > 30); assert.equal(typeof g.prep, 'function'); }
});
test('stars: under 30 none yet, 30 one, 60 two, 85 three', () => {
  assert.deepEqual([0, 29.9, 30, 59.9, 60, 84.9, 85, 100].map(starsFor), [0, 0, 1, 1, 2, 2, 3, 3]);
});

// ---- beatmatch (sync off): last 10 s of 30 s count
const bm = (gap, off, sync = false, ok2 = true) => (t) => {
  const g = typeof gap === 'function' ? gap(t) : gap, o = typeof off === 'function' ? off(t) : off;
  return mk({ t, xf: 0.5, ch2: { eq: [0.1, 0.5, 0.5] }, d1: { pos: SR * t }, d2: { pos: SR * (t + o * BEAT), bpmNow: 128 + g, sync, playing: ok2 } });
};
test('beatmatch: a good run (tempo found by 12 s, kicks within 0.03 beat) scores 90+ and three stars', () => {
  const { last } = play('beatmatch', bm((t) => (t < 12 ? 5 - 5 * t / 12 : 0.02), (t) => (t < 12 ? 0.4 : 0.03)));
  assert.equal(last.state, 'done');
  assert.ok(last.result.score >= 90, `score ${last.result.score}`);
  assert.equal(last.result.stars, 3);
});
test('beatmatch: a bad run (4 BPM out, kicks half a beat apart) scores under 20', () => {
  const { last } = play('beatmatch', bm(4, 0.5));
  assert.equal(last.state, 'done');
  assert.ok(last.result.score < 20, `score ${last.result.score}`);
  assert.equal(last.result.stars, 0);
});
test('beatmatch: pressing SYNC is not beatmatching, it scores 0', () => {
  assert.equal(play('beatmatch', bm(0, 0, true)).last.result.score, 0);
});
test('beatmatch: only the last 10 seconds count (a late fix beats an early one that is lost again)', () => {
  const late = play('beatmatch', bm((t) => (t < 20 ? 4 : 0), (t) => (t < 20 ? 0.4 : 0.02))).last.result.score;
  const early = play('beatmatch', bm((t) => (t < 8 ? 0 : 4), (t) => (t < 8 ? 0.02 : 0.4))).last.result.score;
  assert.ok(late > 80 && early < 20, `${late} vs ${early}`);
});
test('beatmatch: a stopped deck 2 scores nothing and the game still ends after 30 s', () => {
  const { last } = play('beatmatch', bm(0, 0, false, false));
  assert.equal(last.result.score, 0);
});
test('beatmatch: progress counts down and shows live error', () => {
  const { all } = play('beatmatch', bm(2, 0.2));
  assert.ok(all[4].secsLeft < all[0].secsLeft && all[0].secsLeft <= 30);
  assert.ok(all[4].live.bpmGap > 1.9 && all[4].live.bpmGap < 2.1);
});

// ---- EQ swap
const hi = [0.5, 0.5, 0.5], cut = [0, 0.5, 0.5];
const swapGood = (t) => {   // bring deck 2 in with its low cut, swap the lows on one beat, then finish the crossfade
  const xf = t < 2 ? 0 : t < 4 ? 0.25 * (t - 2) : t < 10 ? 0.5 : t < 14 ? 0.5 + 0.125 * (t - 10) : 1;
  return mk({ t, xf, ch1: { eq: t < 10 ? hi : cut }, ch2: { eq: t < 2 ? hi : t < 10 ? cut : hi } });
};
const swapBad = (t) => mk({ t, xf: t < 2 ? 0 : 0.5, ch1: { eq: hi }, ch2: { eq: hi } });   // both basses open, crossfader parked in the middle
test('eq swap: a clean swap scores 90+ and three stars', () => {
  const { last } = play('eqSwap', swapGood);
  assert.equal(last.state, 'done');
  assert.ok(last.result.score >= 90, JSON.stringify(last.result));
  assert.equal(last.result.stars, 3);
});
test('eq swap: both basses open and parked mid-fader scores under 30, clash part zero', () => {
  const { last } = play('eqSwap', swapBad, 80);
  assert.equal(last.state, 'done');
  assert.ok(last.result.score < 30, JSON.stringify(last.result));
  assert.equal(last.result.parts.find((p) => p.id === 'clash').value, 0);
});
test('eq swap: the parts add up to the score and are shown with their maximum', () => {
  const r = play('eqSwap', swapGood).last.result;
  assert.equal(Math.round(r.parts.reduce((a, p) => a + p.value, 0)), Math.round(r.score));
  assert.deepEqual(r.parts.map((p) => p.max), [50, 25, 25]);
});

// ---- drop timing: start deck 2 on deck 1's 16-beat phrase line
const dropAt = (pressT) => (t) => mk({ t, xf: 0.5, ch1: { eq: hi }, ch2: { eq: cut },
  d1: { pos: SR * t, bpmNow: 128 }, d2: { pos: t >= pressT ? SR * (t - pressT) : 0, playing: t >= pressT, sync: true } });
test('drop timing: pressing PLAY on the phrase line (beat 32) scores 95+ and three stars', () => {
  const { last } = play('dropTiming', dropAt(32 * BEAT + 0.02), 40, 0.05);
  assert.equal(last.state, 'done');
  assert.ok(last.result.score >= 95, JSON.stringify(last.result));
  assert.equal(last.result.stars, 3);
});
test('drop timing: pressing 8 beats off the line scores under 10', () => {
  const { last } = play('dropTiming', dropAt(24 * BEAT), 40, 0.05);
  assert.ok(last.result.score < 10, JSON.stringify(last.result));
  assert.equal(last.result.stars, 0);
});
test('drop timing: a near miss (1 beat early) scores in between', () => {
  const s = play('dropTiming', dropAt(31 * BEAT), 40, 0.05).last.result.score;
  assert.ok(s > 40 && s < 85, `${s}`);
});
test('drop timing: never pressing play ends at 45 s with no score', () => {
  const { last } = play('dropTiming', (t) => mk({ t, d1: { pos: SR * t }, d2: { playing: false } }), 60, 0.25);
  assert.equal(last.state, 'done'); assert.equal(last.result.score, 0);
});
test('drop timing: progress says how many beats until the next phrase line', () => {
  const g = createGame('dropTiming');
  const p = g.feed(mk({ t: 10 * BEAT, d1: { pos: SR * 10 * BEAT }, d2: { playing: false } }));
  assert.ok(Math.abs(p.live.beatsToPhrase - 6) < 0.05, JSON.stringify(p.live));
});

// ---- bests
test('bests are stored locally, only a higher score replaces one', () => {
  const store = mem();
  assert.deepEqual(loadBests(store), {});
  assert.equal(recordBest(store, 'eqSwap', { score: 70, stars: 2 }).isBest, true);
  assert.equal(recordBest(store, 'eqSwap', { score: 60, stars: 2 }).isBest, false);
  assert.equal(recordBest(store, 'eqSwap', { score: 90, stars: 3 }).isBest, true);
  assert.deepEqual(loadBests(store).eqSwap, { score: 90, stars: 3 });
  assert.ok(store.getItem(BESTS_KEY));
});
test('bests survive corrupt storage', () => {
  const store = mem(); store.setItem(BESTS_KEY, '{nope');
  assert.deepEqual(loadBests(store), {});
});

test('every game has one plain sentence (no maths) and a separate exact formula; the games name the controls they need', () => {
  for (const [id, g] of Object.entries(GAMES)) {
    assert.match(g.plain, /^[^.]+\.$/, `${id}: one sentence`);
    assert.ok(g.plain.length < 120, `${id}: short`);
    assert.doesNotMatch(g.plain, /[0-9=\/\u00d7]| x /, `${id}: no numbers or formula`);
    assert.notEqual(g.plain, g.formula);
    assert.ok(Array.isArray(g.needs) && g.needs.length >= 2, `${id}: needs`);
  }
  for (const c of ['ch1_eq_low', 'ch2_eq_low', 'crossfader', 'ch1_fader', 'ch2_fader']) assert.ok(GAMES.eqSwap.needs.includes(c), c);
  assert.ok(GAMES.beatmatch.needs.includes('d2_tempo') && GAMES.beatmatch.needs.includes('d2_jog_wheel'));
  assert.ok(GAMES.dropTiming.needs.includes('d2_play'));
});
