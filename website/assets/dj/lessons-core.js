// SURGE DJ guided lessons: the lesson script, the tutor state machine and beginner levels. No DOM, no audio (node --test).
//
// A step completes only when ENGINE STATE shows the real action:
//   from(s)      the state the step starts from. The step is "armed" only once this holds, so a console that
//                already looks finished never gives a free pass.
//   done(s, m)   the state after the right action. m.base is a copy of the state at the moment the step armed.
// Targets are control ids from controls.json (d1_play, crossfader, ...), the same names the 3D mesh and the flat
// layout carry as data-ctl, never screen positions, so lessons work in every layout.

export const PROGRESS_KEY = 'surge-dj-lessons';
export const MODE_KEY = 'surge-dj-mode';
export const HINT_AFTER_MS = 15000;

const D = (s, n) => s.decks[n - 1];
const C = (s, n) => s.mixer.ch[n - 1];
const sr = (d) => (d.seconds ? d.len / d.seconds : 44100);
const match = (s) => Math.abs(D(s, 1).bpmNow - D(s, 2).bpmNow);
const bothPlaying = (s) => D(s, 1).playing && D(s, 2).playing;
const mid = (v) => v >= 0.4 && v <= 0.6;

// ---- prep: idempotent "ensure" operations, executed through the real controls by the page
const ensurePlay = (s, n, on) => (D(s, n).name && D(s, n).playing !== on ? [{ press: `d${n}.play` }] : []);
const ensureSet = (s, id, v, cur) => (Math.abs(cur - v) > 0.01 ? [{ set: [id, v] }] : []);
const ensureNoSync = (s, n) => (D(s, n).sync ? [{ press: `d${n}.sync` }] : []);
/** Push deck 2 clearly out of time with deck 1, whatever two tracks the engines built. */
const detune = (s) => {
  const d1 = D(s, 1), d2 = D(s, 2), span = d2.bpm * (d2.range || 0.06) * 0.6, ref = d1.bpmNow || d1.bpm;
  const up = Math.abs(d2.bpm + span - ref) >= Math.abs(d2.bpm - span - ref);   // the side that ends further from deck 1's live BPM
  return [{ set: ['d2.tempo', up ? 0.6 : -0.6] }];
};

export const LESSONS = [
  { id: 'play-cue', title: 'Play and cue', intro: 'Start a track, then stop it at its starting point.',
    prep: (s) => ensurePlay(s, 1, false),
    steps: [
      { id: 'play', ctl: ['d1_play'], key: 'Z', text: 'Press PLAY on deck 1 (the left deck). The track starts.', hint: 'PLAY is the big button at the bottom left of deck 1.',
        from: (s) => !D(s, 1).playing, done: (s) => D(s, 1).playing },
      { id: 'cue', ctl: ['d1_cue'], key: 'X', text: 'Press CUE. The track stops and jumps back to where it started. That is your cue point.', hint: 'CUE sits just left of PLAY. One tap while the track plays.',
        from: (s) => D(s, 1).playing, done: (s) => !D(s, 1).playing },
    ] },
  { id: 'volume', title: 'Volume', intro: 'Each channel has its own volume fader, and the master sets the main level.',
    prep: (s) => [...ensurePlay(s, 1, true), ...ensureSet(s, 'mix.ch1.fader', 1, C(s, 1).fader), ...ensureSet(s, 'mix.crossfader', 0.5, s.mixer.xf)],
    steps: [
      { id: 'down', ctl: ['ch1_fader'], text: 'Pull the channel 1 fader (the long slider in the mixer, left side) down to the bottom. The sound fades out.', hint: 'Drag the channel 1 slider down until the cap is near the bottom.',
        from: (s) => C(s, 1).fader >= 0.9, done: (s) => C(s, 1).fader <= 0.3 },
      { id: 'up', ctl: ['ch1_fader'], text: 'Push it back up to the top. The track comes back.', hint: 'Drag the same channel 1 slider up to the top.',
        from: (s) => C(s, 1).fader <= 0.3, done: (s) => C(s, 1).fader >= 0.9 },
      { id: 'master', ctl: ['master_level'], text: 'Turn the MASTER knob a little. It sets the total volume leaving the console.', hint: 'MASTER is the big knob in the middle of the mixer. Drag it up or down.',
        from: () => true, done: (s, m) => Math.abs(s.mixer.master - m.base.mixer.master) >= 0.1 },
    ] },
  { id: 'crossfader', title: 'Crossfader', intro: 'The crossfader blends between deck 1 and deck 2.',
    prep: (s) => [...ensurePlay(s, 1, true), ...ensurePlay(s, 2, true), ...ensureSet(s, 'mix.ch1.fader', 1, C(s, 1).fader), ...ensureSet(s, 'mix.ch2.fader', 1, C(s, 2).fader), ...ensureSet(s, 'mix.crossfader', 0.5, s.mixer.xf)],
    steps: [
      { id: 'left', ctl: ['crossfader'], key: 'Left arrow', text: 'Slide the CROSSFADER (the wide slider at the bottom) all the way left. You hear only deck 1.', hint: 'Drag the crossfader cap to the far left end.',
        from: (s) => s.mixer.xf > 0.15, done: (s) => s.mixer.xf <= 0.1 },
      { id: 'right', ctl: ['crossfader'], key: 'Right arrow', text: 'Now slide it all the way right. You hear only deck 2.', hint: 'Drag the crossfader cap to the far right end.',
        from: (s) => s.mixer.xf <= 0.1, done: (s) => s.mixer.xf >= 0.9 },
      { id: 'centre', ctl: ['crossfader'], text: 'Bring it back to the middle. Both decks play together.', hint: 'Drag the cap to the centre mark.',
        from: (s) => s.mixer.xf >= 0.9, done: (s) => mid(s.mixer.xf) },
    ] },
  { id: 'headphones', title: 'Headphones', intro: 'Listen to a deck in your headphones before the crowd hears it.',
    prep: (s) => [...ensurePlay(s, 1, true), ...(C(s, 1).cue ? [{ press: 'mix.ch1.cue' }] : [])],
    steps: [
      { id: 'cue-on', ctl: ['ch1_cue'], text: 'Press the CUE button of channel 1 in the mixer. Deck 1 now goes to your headphones.', hint: 'It is the small button just above the channel 1 fader.',
        from: (s) => !C(s, 1).cue, done: (s) => C(s, 1).cue },
      { id: 'level', ctl: ['phones_level'], text: 'Turn the HEADPHONES LEVEL knob to set how loud they are. Keep it low at first.', hint: 'It is in the centre of the mixer, next to MASTER.',
        from: () => true, done: (s, m) => Math.abs(s.mixer.hpLevel - m.base.mixer.hpLevel) >= 0.15 },
      { id: 'mixing', ctl: ['phones_mixing'], text: 'Turn HEADPHONES MIXING. Left is only the cued deck, right adds what the crowd hears.', hint: 'It is the knob above HEADPHONES LEVEL. Turn it clearly to one side.',
        from: () => true, done: (s, m) => Math.abs(s.mixer.hpMix - m.base.mixer.hpMix) >= 0.3 },
    ] },
  { id: 'eq', title: 'EQ: bass, mid, treble', intro: 'Three knobs per channel shape the sound. DJs cut the bass of one track so two tracks do not fight.',
    prep: (s) => [...ensurePlay(s, 1, true), ...[0, 1, 2].flatMap((i) => ensureSet(s, `mix.ch1.${['eq_low', 'eq_mid', 'eq_hi'][i]}`, 0.5, C(s, 1).eq[i]))],
    steps: [
      { id: 'low-cut', ctl: ['ch1_eq_low'], text: 'Turn the LOW knob of channel 1 all the way down. The bass drops out.', hint: 'LOW is the bottom knob of the three on channel 1. Drag it down.',
        from: (s) => C(s, 1).eq[0] >= 0.35, done: (s) => C(s, 1).eq[0] <= 0.2 },
      { id: 'low-back', ctl: ['ch1_eq_low'], text: 'Put it back to the middle (straight up). Double-click resets any knob.', hint: 'Drag LOW up until the mark points straight up.',
        from: (s) => C(s, 1).eq[0] <= 0.2, done: (s) => mid(C(s, 1).eq[0]) },
      { id: 'hi-cut', ctl: ['ch1_eq_hi'], text: 'Now turn the HI knob of channel 1 down. The sparkle goes.', hint: 'HI is the top knob of the three on channel 1.',
        from: (s) => C(s, 1).eq[2] >= 0.35, done: (s) => C(s, 1).eq[2] <= 0.2 },
      { id: 'hi-back', ctl: ['ch1_eq_hi'], text: 'Bring HI back to the middle.', hint: 'Drag HI up until the mark points straight up.',
        from: (s) => C(s, 1).eq[2] <= 0.2, done: (s) => mid(C(s, 1).eq[2]) },
    ] },
  { id: 'beatmatch', title: 'Tempo and beatmatching', intro: 'Two tracks sound good together when their speed (BPM) is the same. The TEMPO slider changes a deck\'s speed.',
    prep: (s) => [...ensurePlay(s, 1, true), ...ensurePlay(s, 2, false), ...ensureNoSync(s, 2), ...detune(s)],
    steps: [
      { id: 'play2', ctl: ['d2_play'], key: 'M', text: 'Press PLAY on deck 2 (the right deck). Two tracks now play at different speeds.', hint: 'Deck 2 PLAY is the big button at the bottom of the right deck.',
        from: (s) => D(s, 1).playing && !D(s, 2).playing, done: (s) => D(s, 2).playing },
      { id: 'tempo', ctl: ['d2_tempo'], text: 'Move deck 2\'s TEMPO slider until both decks show the same BPM (within 0.4). Do not use SYNC yet.', hint: 'Slide TEMPO a little, watch the BPM of deck 2 get closer to deck 1, and stop when they match.',
        from: (s) => bothPlaying(s) && !D(s, 2).sync, done: (s, m) => bothPlaying(s) && !D(s, 2).sync && D(s, 2).tempoPos !== m.base.decks[1].tempoPos && match(s) <= 0.4 },
    ] },
  { id: 'sync', title: 'Sync', intro: 'SYNC does the tempo matching for you.',
    prep: (s) => [...ensurePlay(s, 1, true), ...ensurePlay(s, 2, true), ...ensureNoSync(s, 2), ...detune(s)],
    steps: [
      { id: 'sync-on', ctl: ['d2_sync'], key: 'B', text: 'Press SYNC on deck 2. Its BPM snaps to deck 1.', hint: 'SYNC is the button on the left of deck 2, above PLAY.',
        from: (s) => bothPlaying(s) && !D(s, 2).sync, done: (s) => bothPlaying(s) && D(s, 2).sync && match(s) <= 0.4 },
      { id: 'sync-off', ctl: ['d2_sync'], key: 'B', text: 'Press SYNC again to switch it off. Good DJs also learn to match by ear.', hint: 'Press the same SYNC button on deck 2 once more.',
        from: (s) => D(s, 2).sync, done: (s) => !D(s, 2).sync },
    ] },
  { id: 'loops', title: 'Loops', intro: 'A loop repeats a short part of the track again and again.',
    prep: (s) => [...ensurePlay(s, 1, true), ...(D(s, 1).loop.on ? [{ press: 'd1.reloop' }] : [])],
    steps: [
      { id: 'loop-in', ctl: ['d1_loop_in'], key: 'A', text: 'While deck 1 plays, press LOOP IN on the beat you want the loop to start.', hint: 'LOOP IN is the first of the small buttons above the deck 1 platter.',
        from: (s) => D(s, 1).playing && !D(s, 1).loop.on, done: (s, m) => D(s, 1).playing && !D(s, 1).loop.on && D(s, 1).cue !== m.base.decks[0].cue },
      { id: 'loop-out', ctl: ['d1_loop_out'], key: 'S', text: 'A moment later (two to four beats) press LOOP OUT. The loop starts repeating.', hint: 'LOOP OUT is right next to LOOP IN.',
        from: (s) => D(s, 1).playing && !D(s, 1).loop.on, done: (s) => D(s, 1).loop.on && D(s, 1).loop.out > D(s, 1).loop.in },
      { id: 'reloop', ctl: ['d1_reloop'], key: 'D', text: 'Press RELOOP/EXIT to leave the loop. The track plays on.', hint: 'RELOOP/EXIT is the third button in that row.',
        from: (s) => D(s, 1).loop.on, done: (s) => !D(s, 1).loop.on && D(s, 1).playing },
    ] },
  { id: 'hotcues', title: 'Hot cues', intro: 'Hot cues are bookmarks. One tap jumps to them.',
    prep: (s) => [...ensurePlay(s, 1, true), ...(D(s, 1).hotcues.some(Boolean) ? [{ press: 'd1.shift' }, ...D(s, 1).hotcues.flatMap((h, i) => (h ? [{ press: `d1.pad${i + 1}` }, { release: `d1.pad${i + 1}` }] : [])), { release: 'd1.shift' }] : [])],
    steps: [
      { id: 'set-a', ctl: ['d1_pad_1'], key: '1', text: 'While deck 1 plays, tap pad A (the first pad). It saves a bookmark here.', hint: 'The pads are the coloured square buttons under the platter. Pad A is the first one.',
        from: (s) => D(s, 1).playing && !D(s, 1).hotcues[0], done: (s) => D(s, 1).playing && !!D(s, 1).hotcues[0] },
      { id: 'set-b', ctl: ['d1_pad_2'], key: '2', text: 'A few seconds later tap pad B. A second bookmark.', hint: 'Pad B is right next to pad A.',
        from: (s) => D(s, 1).playing && !!D(s, 1).hotcues[0] && !D(s, 1).hotcues[1], done: (s) => !!D(s, 1).hotcues[1] },
      { id: 'jump', ctl: ['d1_pad_1'], key: '1', text: 'Tap pad A again. The track jumps back to the first bookmark.', hint: 'Tap pad A once more.',
        from: (s) => D(s, 1).playing && !!D(s, 1).hotcues[0] && !!D(s, 1).hotcues[1] && D(s, 1).time - D(s, 1).hotcues[0].pos / sr(D(s, 1)) >= 0.6,
        done: (s) => D(s, 1).playing && Math.abs(D(s, 1).time - D(s, 1).hotcues[0].pos / sr(D(s, 1))) <= 0.5 },
    ] },
  { id: 'fx', title: 'Effects', intro: 'Beat FX add echo, reverb and more, in time with the music.',
    prep: (s) => [...ensurePlay(s, 1, true), ...(s.bfx.on ? [{ press: 'bfx.onoff' }] : [])],
    steps: [
      { id: 'fx-on', ctl: ['beatfx_onoff'], key: 'Space', text: 'Press BEAT FX ON/OFF. The effect starts on the master sound.', hint: 'It is the button at the right of the Beat FX section.',
        from: (s) => !s.bfx.on, done: (s) => s.bfx.on },
      { id: 'fx-pick', ctl: ['beatfx_select'], text: 'Turn the FX SELECT switch to another effect while it plays.', hint: 'FX SELECT is the rotary switch in the Beat FX section. Click or drag it.',
        from: (s) => s.bfx.on, done: (s, m) => s.bfx.on && s.bfx.select !== m.base.bfx.select },
      { id: 'fx-off', ctl: ['beatfx_onoff'], key: 'Space', text: 'Press BEAT FX ON/OFF again to stop the effect.', hint: 'Same button as before.',
        from: (s) => s.bfx.on, done: (s) => !s.bfx.on },
    ] },
  { id: 'first-mix', title: 'Your first full mix', intro: 'Put it together: bring a second track in time, blend it in and take the first one out.',
    prep: (s) => [...ensurePlay(s, 1, true), ...ensurePlay(s, 2, false), ...ensureNoSync(s, 2), ...ensureSet(s, 'mix.crossfader', 0, s.mixer.xf), ...ensureSet(s, 'mix.ch1.fader', 1, C(s, 1).fader), ...ensureSet(s, 'mix.ch2.fader', 1, C(s, 2).fader)],
    steps: [
      { id: 'start-2', ctl: ['d2_play'], key: 'M', text: 'Deck 1 plays to the crowd. Press PLAY on deck 2 to start the next track. The crossfader is on deck 1, so nobody hears it yet.', hint: 'Deck 2 PLAY is the big button on the right deck.',
        from: (s) => D(s, 1).playing && !D(s, 2).playing, done: (s) => D(s, 2).playing },
      { id: 'match', ctl: ['d2_sync'], key: 'B', text: 'Match the speed: press SYNC on deck 2.', hint: 'SYNC is on the left of deck 2, above PLAY.',
        from: (s) => bothPlaying(s) && !D(s, 2).sync, done: (s) => bothPlaying(s) && D(s, 2).sync && match(s) <= 0.4 },
      { id: 'blend', ctl: ['crossfader'], text: 'Slide the CROSSFADER from deck 1 to deck 2 slowly. Deck 2 comes in.', hint: 'Drag the crossfader cap from the far left to the far right.',
        from: (s) => bothPlaying(s) && s.mixer.xf <= 0.15, done: (s) => bothPlaying(s) && s.mixer.xf >= 0.85 },
      { id: 'out', ctl: ['ch1_fader'], text: 'Last move: pull the channel 1 fader down. The old track leaves, deck 2 carries the room.', hint: 'Drag the channel 1 fader (left side of the mixer) to the bottom.',
        from: (s) => s.mixer.xf >= 0.85, done: (s) => C(s, 1).fader <= 0.2 && D(s, 2).playing },
    ] },
];

// ---- beginner levels: about 12 main controls first, more as lessons are finished
const both = (f) => [1, 2].flatMap((n) => f(n));
export const CONTROL_LEVELS = [
  ['d1_play', 'd2_play', 'd1_cue', 'd2_cue', 'd1_sync', 'd2_sync', 'ch1_fader', 'ch2_fader', 'crossfader', 'master_level', 'd1_jog_wheel', 'd2_jog_wheel'],
  [...both((n) => [`ch${n}_cue`, `ch${n}_trim`, `ch${n}_eq_hi`, `ch${n}_eq_mid`, `ch${n}_eq_low`]), 'phones_cue', 'phones_level', 'phones_mixing', 'master_cue'],
  both((n) => [`d${n}_tempo`, `d${n}_tempo_range`, `d${n}_loop_in`, `d${n}_loop_out`, `d${n}_reloop`, `d${n}_mode_hotcue`, `d${n}_mode_beatloop`, `d${n}_mode_sliploop`, `d${n}_mode_beatjump`, ...Array.from({ length: 8 }, (_, i) => `d${n}_pad_${i + 1}`)]),
  [...['select', 'channel', 'left', 'right', 'tap', 'onoff', 'time', 'depth'].map((x) => `beatfx_${x}`), ...['space', 'dub_echo', 'sweep', 'noise', 'crush', 'filter', 'param'].map((x) => `scfx_${x}`), 'ch1_color', 'ch2_color'],
];
/** How many lessons are finished -> level 1..5 (5 = every control). */
export const levelFor = (n) => (n >= LESSONS.length ? 5 : n >= 9 ? 4 : n >= 5 ? 3 : n >= 3 ? 2 : 1);
/** Names of the controls that are lit at a level (cumulative), or 'all'. */
export function controlsForLevel(level) {
  if (level >= 5) return 'all';
  return new Set(CONTROL_LEVELS.slice(0, Math.max(1, level)).flat());
}

// ---- where the coach card goes: beside the target, never over it, and clear of the other lit controls when it can
const overlap = (p, card, r) => Math.max(0, Math.min(p.x + card.w, r.x + r.w) - Math.max(p.x, r.x)) * Math.max(0, Math.min(p.y + card.h, r.y + r.h) - Math.max(p.y, r.y));
export function placeCard(target, card, view, gap = 14, avoid = []) {
  const margin = 8, top = (view.top || 0) + margin, bottom = view.h - (view.bottom || 0) - margin, left = margin, right = view.w - margin;
  const clampX = (x) => Math.min(Math.max(x, left), right - card.w), clampY = (y) => Math.min(Math.max(y, top), bottom - card.h);
  const cx = target.x + target.w / 2, cy = target.y + target.h / 2;
  const inside = (p) => p.x >= left && p.y >= top && p.x + card.w <= right && p.y + card.h <= bottom;
  const hit = (p) => p.x < target.x + target.w && p.x + card.w > target.x && p.y < target.y + target.h && p.y + card.h > target.y;
  const near = (p) => !(p.x < target.x + target.w + gap - 1 && p.x + card.w > target.x - gap + 1 && p.y < target.y + target.h + gap - 1 && p.y + card.h > target.y - gap + 1);
  const cover = (p) => avoid.reduce((a, r) => a + overlap(p, card, r), 0);
  const sides = [
    { x: target.x + target.w + gap, y: clampY(cy - card.h / 2), side: 'right' },
    { x: target.x - gap - card.w, y: clampY(cy - card.h / 2), side: 'left' },
    { x: clampX(cx - card.w / 2), y: target.y + target.h + gap, side: 'below' },
    { x: clampX(cx - card.w / 2), y: target.y - gap - card.h, side: 'above' },
  ].filter((p) => inside(p) && near(p));
  // the side that covers the least lit controls wins; ties go to the order right, left, below, above
  let best = null;
  for (const p of sides) { const c = cover(p); if (!best || c < best.c) best = { ...p, c }; }
  if (best && best.c === 0) return { x: best.x, y: best.y, side: best.side };
  // crowded: scan the view for the spot with the least covered area, then the nearest to the target
  for (let y = top; y <= bottom - card.h; y += 12) for (let x = left; x <= right - card.w; x += 12) {
    const p = { x, y, side: 'corner' };
    if (hit(p)) continue;
    const c = cover(p), d = Math.hypot(x + card.w / 2 - cx, y + card.h / 2 - cy);
    if (!best || c < best.c || (c === best.c && d < best.d)) best = { ...p, c, d };
  }
  return best ? { x: best.x, y: best.y, side: best.side } : { x: left, y: top, side: 'corner' };
}

// ---- remembered choices
const asStore = (s) => s || (typeof localStorage !== 'undefined' ? localStorage : null);
export function loadMode(store) {
  try { const v = asStore(store)?.getItem(MODE_KEY); return v === 'learn' || v === 'pro' ? v : null; } catch { return null; }
}
export function saveMode(store, mode) {
  if (mode !== 'learn' && mode !== 'pro') throw new Error('mode must be learn or pro');
  try { asStore(store)?.setItem(MODE_KEY, mode); } catch { /* private mode: the choice just is not remembered */ }
}

// ---- the tutor
export function createTutor({ store, lessons = LESSONS, hintAfterMs = HINT_AFTER_MS, now = () => Date.now() } = {}) {
  const st = asStore(store);
  const ids = lessons.map((l) => l.id);
  let done = [], cur = null;                       // cur: {lesson, step} to resume
  let active = false, paused = false, finished = false, lesson = 0, step = 0, armed = false, m = {}, last = null, progressAt = now();

  try {
    const j = JSON.parse(st?.getItem(PROGRESS_KEY) || 'null');
    if (j && typeof j === 'object' && !Array.isArray(j)) {
      if (Array.isArray(j.done)) done = j.done.filter((x) => typeof x === 'string' && ids.includes(x));
      const c = j.cur;
      if (c && Number.isInteger(c.lesson) && c.lesson >= 0 && c.lesson < lessons.length && Number.isInteger(c.step) && c.step >= 0 && c.step < lessons[c.lesson].steps.length) cur = { lesson: c.lesson, step: c.step };
    }
  } catch { /* unreadable: start clean */ }
  lesson = cur ? cur.lesson : Math.max(0, ids.findIndex((id) => !done.includes(id)));

  const save = () => { try { st?.setItem(PROGRESS_KEY, JSON.stringify({ v: 1, done, cur: active && !finished ? { lesson, step } : cur })); } catch { /* ignore */ } };
  const stepDef = () => lessons[lesson].steps[step];
  const tryArm = (s) => { if (!armed && s && stepDef().from(s)) { armed = true; m = { base: structuredClone(s) }; } };
  const touch = () => { progressAt = now(); };
  const enter = (i, j) => { lesson = i; step = j; active = true; paused = false; finished = false; armed = false; m = {}; touch(); tryArm(last); save(); };
  const prepOps = () => (last ? lessons[lesson].prep?.(last) || [] : []);

  const api = {
    snapshot: () => ({ active, paused, finished, lesson, step, done: done.slice(), level: levelFor(done.length), lessonId: lessons[lesson]?.id, steps: lessons[lesson]?.steps.length }),
    current: () => ({ lesson: lessons[lesson], step: stepDef(), armed }),
    canResume: () => !active && !!cur,
    /** Start a lesson from its first step; returns the prep ops to run through the real controls. */
    start(i, state) {
      if (state) last = state;
      cur = null; enter(i, 0);
      return prepOps();
    },
    restart() { return api.start(lesson); },
    resume() { return api.start(cur ? cur.lesson : lesson); },
    pause() { paused = true; },
    unpause() { paused = false; touch(); },
    stop() { active = false; paused = false; save(); },
    back() { if (active && step > 0) enter(lesson, step - 1); },
    skip() {
      if (!active) return;
      if (step < lessons[lesson].steps.length - 1) enter(lesson, step + 1);
      else { finished = true; cur = null; touch(); save(); }
    },
    /** Engine state update. Returns {advanced, finished}. */
    feed(s) {
      last = s;
      if (!active || paused || finished) return { advanced: false, finished };
      tryArm(s);
      if (!armed || !stepDef().done(s, m)) return { advanced: false, finished: false };
      if (step < lessons[lesson].steps.length - 1) { enter(lesson, step + 1); return { advanced: true, finished: false }; }
      finished = true; cur = null; if (!done.includes(lessons[lesson].id)) done.push(lessons[lesson].id); touch(); save();
      return { advanced: true, finished: true };
    },
    hintDue: () => active && !paused && !finished && now() - progressAt >= hintAfterMs,
    markHintShown: () => { progressAt = now(); },
  };
  // a resumed tutor keeps `cur` until the user chooses; nothing starts by itself
  return api;
}
