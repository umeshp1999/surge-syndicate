// SURGE DJ practice games: beatmatch, EQ swap, drop timing. Scores come from engine state only. No DOM, no audio (node --test).
//   createGame(id).feed(state) -> { state: 'running'|'done', secsLeft, live, result? }
//   result = { score 0..100, stars 0..3, parts:[{id,label,value,max}], formula, timedOut }
// The formula text is shown to the player before and after a run, and is the same maths as the code below.
import { audibility, beatOffset, D, C } from './mix-rules.js';

export const BESTS_KEY = 'surge-dj-games';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ONE = (v) => Math.round(v * 10) / 10;
export const starsFor = (score) => (score >= 85 ? 3 : score >= 60 ? 2 : score >= 30 ? 1 : 0);
const trackBeat = (d) => (d.pos / (d.len / d.seconds) - d.firstBeat) * d.bpm / 60;

// idempotent "ensure" operations, run through the real controls by the page (same op format as the lessons)
const play = (s, n, on) => (D(s, n).name && D(s, n).playing !== on ? [{ press: `d${n}.play` }] : []);
const sync = (s, n, on) => (!!D(s, n).sync !== on ? [{ press: `d${n}.sync` }] : []);
const set = (id, v, cur) => (cur === undefined || Math.abs(cur - v) > 0.01 ? [{ set: [id, v] }] : []);
const flat = (s, n) => ['eq_low', 'eq_mid', 'eq_hi'].flatMap((k, i) => set(`mix.ch${n}.${k}`, 0.5, C(s, n).eq[i]));

export const GAMES = {
  beatmatch: {
    title: 'Beatmatch', secs: 30,
    plain: 'The closer the two decks run in tempo and kick timing at the end, the more points you get.',
    needs: ['d2_tempo', 'd2_jog_wheel', 'd1_play', 'd2_play'],
    goal: 'Deck 1 is playing. Deck 2 is out of time on purpose. Use the TEMPO fader and the jog wheel to lock its kicks to deck 1 by ear and by the BPM numbers. SYNC must stay off.',
    formula: 'Every moment of the last 10 s of the 30 s run scores 100 x (1 - 0.5 x BPM gap / 1.0 - 0.5 x beat offset / 0.25), never below 0. The run score is the average. SYNC on, or deck 2 stopped, counts as 0. 30 points = 1 star, 60 = 2, 85 = 3.',
    prep: (s) => [...play(s, 1, true), ...play(s, 2, true), ...sync(s, 1, false), ...sync(s, 2, false), ...set('mix.crossfader', 0.5, s.mixer.xf), ...set('mix.ch1.fader', 1, C(s, 1).fader), ...set('mix.ch2.fader', 1, C(s, 2).fader)],
    /** second stage, after sync is off and the state has settled: push deck 2 out of time with deck 1, on the side that ends further away */
    prep2: (s) => { const d1 = D(s, 1), d2 = D(s, 2), span = d2.bpm * (d2.range || 0.06) * 0.5, ref = d1.bpmNow || d1.bpm, up = Math.abs(d2.bpm + span - ref) >= Math.abs(d2.bpm - span - ref); return [{ set: ['d2.tempo', 1] }, { wait: 150 }, { set: ['d2.tempo', -1] }, { wait: 150 }, { set: ['d2.tempo', up ? 0.5 : -0.5] }]; },   // sweep both ends: after SYNC off the engine holds the synced tempo until the fader crosses it (core.js heldRatio)
  },
  eqSwap: {
    title: 'EQ swap', secs: 45,
    plain: 'Lose points while both basslines are up at once, or while the music goes quiet.',
    needs: ['ch1_eq_low', 'ch2_eq_low', 'ch1_fader', 'ch2_fader', 'crossfader'],
    goal: 'Deck 1 is playing alone. Bring deck 2 in so the two basslines are never open together: keep deck 2\'s LOW down while it fades in, then swap the lows (deck 1 down, deck 2 up) and finish with deck 2 only.',
    formula: '50 points BASS: 50 x (1 - seconds with both LOWs open and both decks heard / 6). 25 points HANDOVER: 25 x deck 2 heard x (1 - deck 1 heard) at the end. 25 points NO DIP: 25 x (1 - seconds with nothing loud / 2). 30 = 1 star, 60 = 2, 85 = 3.',
    prep: (s) => [...play(s, 1, true), ...play(s, 2, true), ...sync(s, 2, true), ...set('mix.crossfader', 0, s.mixer.xf), ...set('mix.ch1.fader', 1, C(s, 1).fader), ...set('mix.ch2.fader', 1, C(s, 2).fader), ...flat(s, 1), ...flat(s, 2)],
  },
  dropTiming: {
    title: 'Drop timing', secs: 45,
    plain: 'The closer your PLAY press lands to the next phrase line, the more points you get.',
    needs: ['d2_play', 'd1_play'],
    goal: 'Deck 1 is playing and the counter counts its beats to the next 16-beat phrase line. Press PLAY on deck 2 so its first beat lands exactly on that line. SYNC keeps the beats matched for you.',
    formula: 'Distance e = how many beats your PLAY press was from the nearest phrase line (every 16 beats of deck 1). Score = 100 x (1 - (e - 0.25) / 3.75), full marks inside 0.25 beat, 0 at 4 beats or more. 30 = 1 star, 60 = 2, 85 = 3.',
    prep: (s) => [...play(s, 1, true), ...play(s, 2, false), ...sync(s, 2, true), ...set('mix.crossfader', 0.5, s.mixer.xf), ...set('mix.ch1.fader', 1, C(s, 1).fader), ...set('mix.ch2.fader', 1, C(s, 2).fader), ...flat(s, 2)],
  },
};

const heard = (s, n) => audibility(s, n) >= 0.3;
const lowOpen = (s, n) => C(s, n).eq[0] > 0.4 && !C(s, n).kill[0];

export function createGame(id) {
  const def = GAMES[id]; if (!def) throw new Error(`unknown game ${id}`);
  let t0 = null, last = null, result = null, live = {};
  const acc = { w: 0, sum: 0, clash: 0, dip: 0, holdOk: 0, a1: 1, a2: 0, started: false, prevPlaying: null, phraseErr: null };
  const finish = (r) => { result = { ...r, score: ONE(r.score), stars: starsFor(r.score), formula: def.formula }; };
  const out = (t) => ({ state: result ? 'done' : 'running', secsLeft: Math.max(0, def.secs - (t - t0)), live, ...(result ? { result } : {}) });

  function feed(s) {
    const t = s.t;
    if (result) return out(last ?? t);
    if (t0 === null) { t0 = t; last = t; }
    const dt = clamp(t - last, 0, 0.5); last = t;
    const el = t - t0;

    if (id === 'beatmatch') {
      const ok = D(s, 1).playing && D(s, 2).playing && !D(s, 1).sync && !D(s, 2).sync;
      const gap = Math.abs(D(s, 1).bpmNow - D(s, 2).bpmNow), off = Math.abs(beatOffset(s));
      const q = ok ? 100 * Math.max(0, 1 - 0.5 * gap / 1 - 0.5 * off / 0.25) : 0;
      live = { bpmGap: gap, offset: off, quality: q, synced: D(s, 1).sync || D(s, 2).sync };
      if (el >= def.secs - 10) { acc.w += dt; acc.sum += q * dt; }
      if (el >= def.secs) finish({ score: acc.w > 0 ? acc.sum / acc.w : 0, parts: [{ id: 'match', label: 'Average match over the last 10 s', value: ONE(acc.w > 0 ? acc.sum / acc.w : 0), max: 100 }] });
    } else if (id === 'eqSwap') {
      const a1 = audibility(s, 1), a2 = audibility(s, 2);
      if (heard(s, 1) && heard(s, 2) && lowOpen(s, 1) && lowOpen(s, 2)) acc.clash += dt;
      if (Math.max(a1, a2) < 0.5) acc.dip += dt;
      acc.a1 = a1; acc.a2 = a2;
      const done = a2 >= 0.9 && a1 <= 0.1;
      acc.holdOk = done ? acc.holdOk + dt : 0;
      live = { clashSecs: acc.clash, dipSecs: acc.dip, a1, a2 };
      if (acc.holdOk >= 1 || el >= def.secs) {
        const parts = [
          { id: 'clash', label: 'Bass kept apart', value: ONE(50 * clamp(1 - acc.clash / 6, 0, 1)), max: 50 },
          { id: 'handover', label: 'Handover to deck 2', value: ONE(25 * clamp(a2, 0, 1) * clamp(1 - a1, 0, 1)), max: 25 },
          { id: 'dip', label: 'No drop in energy', value: ONE(25 * clamp(1 - acc.dip / 2, 0, 1)), max: 25 },
        ];
        finish({ score: parts.reduce((a, p) => a + p.value, 0), parts, timedOut: acc.holdOk < 1 });
      }
    } else {
      const d1 = D(s, 1), beat = trackBeat(d1), toLine = 16 - (((beat % 16) + 16) % 16);
      const p2 = D(s, 2).playing;
      live = { beat, beatsToPhrase: toLine, deck1Playing: d1.playing };
      if (acc.prevPlaying === false && p2) {
        const e = Math.abs(beat - Math.round(beat / 16) * 16);
        const score = d1.playing ? 100 * (1 - clamp((e - 0.25) / 3.75, 0, 1)) : 0;
        finish({ score, parts: [{ id: 'press', label: `Press was ${ONE(e)} beats from the phrase line`, value: ONE(score), max: 100 }] });
      } else if (el >= def.secs) finish({ score: 0, parts: [{ id: 'press', label: 'No press in time', value: 0, max: 100 }], timedOut: true });
      acc.prevPlaying = p2;
    }
    return out(t);
  }
  return { id, def, feed, get result() { return result; } };
}

export function loadBests(store) { try { const o = JSON.parse(store?.getItem(BESTS_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } }
export function recordBest(store, id, { score, stars }) {
  const all = loadBests(store), prev = all[id], isBest = !prev || score > prev.score;
  if (isBest) { all[id] = { score, stars }; store?.setItem(BESTS_KEY, JSON.stringify(all)); }
  return { isBest, best: all[id] };
}
