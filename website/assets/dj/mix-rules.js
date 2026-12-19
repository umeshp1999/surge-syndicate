// SURGE DJ mix analysis rules: DOM-free, audio-free, run on engine getState() snapshots.
// Shared by the live coach (coach-core.js) and the mix report (#116). A rule is a pure condition on the state
// plus the words and control ids of the tip. Timing (hold, cooldown, one tip at a time) lives in coach-core.js.
//   test(s, mem) -> boolean  mem = per-rule scratch object that survives between calls
//   hold         seconds the condition must stay true before it counts
//   ctl(s)       control ids (controls.json names) the tip is about
//   tip(s)       one short sentence: what to do with which control

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const D = (s, n) => s.decks[n - 1];
export const C = (s, n) => s.mixer.ch[n - 1];
const OTHER = (n) => (n === 1 ? 2 : 1);

/** 0..1: how much of channel n reaches the master (channel fader x crossfader side). xf 0 = deck 1, 1 = deck 2. */
export function audibility(s, n) {
  const xf = s.mixer.xf, w = n === 1 ? Math.min(1, 2 * (1 - xf)) : Math.min(1, 2 * xf);
  return clamp(C(s, n).fader, 0, 1) * w;
}
const HEARD = 0.3;
const live = (s, n) => !!D(s, n).name && D(s, n).playing && audibility(s, n) >= HEARD;
/** Beat offset between the two decks' grids in beats, -0.5..0.5 (track domain, so a tempo gap does not hide it). */
export function beatOffset(s) {
  const t = (d) => (d.pos / (d.len / d.seconds) - d.firstBeat) * d.bpm / 60;
  let e = t(D(s, 1)) - t(D(s, 2)); e -= Math.round(e); return e;
}
export const remaining = (d) => { const sr = d.len / d.seconds, ratio = d.bpm > 0 && d.bpmNow > 0 ? d.bpmNow / d.bpm : 1; return Math.max(0, (d.seconds - d.pos / sr) / ratio); };
const quieter = (s) => (audibility(s, 1) < audibility(s, 2) ? 1 : 2);

export const RULES = [
  { id: 'clip', hold: 0.5,
    test: (s) => !!s.mixer.clip,
    ctl: () => ['master_level'],
    tip: () => 'The master is clipping and will sound harsh. Turn MASTER down a little, or pull the loudest channel\'s TRIM down.' },
  { id: 'ending', hold: 0,
    test: (s) => [1, 2].some((n) => { const d = D(s, n); return live(s, n) && !d.loop.on && d.seconds > 0 && remaining(d) < 20 && !live(s, OTHER(n)); }),
    ctl: (s) => { const n = [1, 2].find((m) => live(s, m) && remaining(D(s, m)) < 20); return [`d${OTHER(n || 1)}_play`]; },
    tip: (s) => { const n = [1, 2].find((m) => live(s, m) && remaining(D(s, m)) < 20) || 1, o = OTHER(n); return `Deck ${n} ends in ${Math.round(remaining(D(s, n)))} s. Press PLAY on deck ${o}, then bring its fader and the crossfader across.`; } },
  { id: 'bass-clash', hold: 4,
    test: (s) => live(s, 1) && live(s, 2) && [1, 2].every((n) => C(s, n).eq[0] > 0.4 && !C(s, n).kill[0]),
    ctl: (s) => [`ch${quieter(s)}_eq_low`],
    tip: (s) => `Both decks are playing their bass at the same time, which sounds muddy. Turn LOW on channel ${quieter(s)} down while the other deck's bass plays.` },
  { id: 'drift', hold: 4,
    test: (s) => live(s, 1) && live(s, 2) && !D(s, 1).sync && !D(s, 2).sync && (Math.abs(D(s, 1).bpmNow - D(s, 2).bpmNow) > 0.5 || Math.abs(beatOffset(s)) > 0.15),
    ctl: (s) => (Math.abs(D(s, 1).bpmNow - D(s, 2).bpmNow) > 0.5 ? [`d${quieter(s)}_tempo`] : [`d${quieter(s)}_jog_wheel`]),
    tip: (s) => {
      const n = quieter(s), gap = D(s, n).bpmNow - D(s, OTHER(n)).bpmNow;
      if (Math.abs(gap) > 0.5) return `Deck ${n} is ${Math.abs(gap).toFixed(1)} BPM ${gap > 0 ? 'faster' : 'slower'}. Move its TEMPO fader ${gap > 0 ? 'down' : 'up'} until the beats stay together, or press SYNC.`;
      return `The kicks on the two decks are not landing together. Nudge deck ${n}'s jog wheel until they line up, or press SYNC.`;
    } },
  { id: 'xf-stuck', hold: 10,
    test: (s, mem) => {
      const x = s.mixer.xf, side = (x >= 0.12 && x <= 0.42) || (x >= 0.58 && x <= 0.88);
      if (!(side && D(s, 1).playing && D(s, 2).playing && D(s, 1).name && D(s, 2).name)) { mem.v = undefined; return false; }
      if (mem.v === undefined || Math.abs(x - mem.v) > 0.03) { mem.v = x; return false; }   // moved: start counting again
      return true;
    },
    ctl: () => ['crossfader'],
    tip: (s) => `The crossfader has sat ${s.mixer.xf < 0.5 ? 'left' : 'right'} of centre for a while. Slide it to the middle to play both decks, or all the way across to finish the mix.` },
];

/** Every rule that is true right now (no timing). The mix report uses this on each sample. */
export function findings(s, mems = {}) { return RULES.filter((r) => r.test(s, (mems[r.id] ||= {}))).map((r) => r.id); }
