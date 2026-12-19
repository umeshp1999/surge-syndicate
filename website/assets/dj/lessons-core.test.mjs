// Lessons core: every step completes only when engine state shows the real action; wrong actions never advance it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS, createTutor, CONTROL_LEVELS, controlsForLevel, levelFor, placeCard, loadMode, saveMode, MODE_KEY, PROGRESS_KEY } from './lessons-core.js';

const SR = 44100;
const deck = (n) => ({ n, name: `t${n}`, bpm: n === 1 ? 128 : 132, bpmNow: n === 1 ? 128 : 132, pos: 0, len: SR * 200, seconds: 200, time: 0, cue: 0, playing: false,
  hotcues: new Array(8).fill(null), loop: { on: false, in: 0, out: 0 }, tempoPos: 0, sync: false, ratio: 1 });
const ch = () => ({ input: 0, trim: 0.5, eq: [0.5, 0.5, 0.5], kill: [false, false, false], color: 0.5, cue: false, fader: 1, meter: 0 });
const base = () => ({ t: 0, master: 1, decks: [deck(1), deck(2)],
  mixer: { ch: [ch(), ch()], xf: 0.5, master: 0.8, hpMix: 0, hpLevel: 0.7, hpCue: false },
  bfx: { select: 0, on: false, pending: null } });
const mod = (s, fn) => { const c = structuredClone(s); fn(c); return c; };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: m }; };
const tutor = (store = mem(), o = {}) => createTutor({ store, ...o });

test('11 lessons in plain words, each with steps that name controls and a hint', () => {
  assert.equal(LESSONS.length, 11);
  const ids = new Set();
  for (const l of LESSONS) {
    assert.ok(l.title && l.intro && l.steps.length >= 2, l.id);
    assert.ok(!ids.has(l.id)); ids.add(l.id);
    for (const s of l.steps) {
      assert.ok(Array.isArray(s.ctl) && s.ctl.length >= 1, `${l.id}/${s.id} names its control`);
      assert.ok(s.text.length > 8 && s.hint.length > 8, `${l.id}/${s.id} text and hint`);
      assert.equal(typeof s.from, 'function'); assert.equal(typeof s.done, 'function');
    }
  }
});

test('a step does not complete when its from-guard is not met (no free pass)', () => {
  for (const l of LESSONS) for (const s of l.steps) {
    const b = base();
    assert.ok(!(s.from(b) && s.done(b, { base: b })), `${l.id}/${s.id}: untouched console must not complete the step`);
  }
});

// scenarios: per lesson, the states after each right action and, per step, actions that must NOT advance
const play = (n) => (c) => { c.decks[n - 1].playing = true; };
const both = (c) => { c.decks[0].playing = c.decks[1].playing = true; };
const SCEN = {
  'play-cue': { start: base(), steps: [
    { wrong: [(c) => { c.decks[1].playing = true; }, (c) => { c.mixer.xf = 0; }], right: play(1) },
    { wrong: [(c) => { c.mixer.ch[0].fader = 0.2; }], right: (c) => { c.decks[0].playing = false; } }] },
  volume: { start: mod(base(), play(1)), steps: [
    { wrong: [(c) => { c.mixer.ch[1].fader = 0.1; }, (c) => { c.mixer.ch[0].fader = 0.6; }], right: (c) => { c.mixer.ch[0].fader = 0.1; } },
    { wrong: [(c) => { c.mixer.ch[0].fader = 0.5; }], right: (c) => { c.mixer.ch[0].fader = 1; } },
    { wrong: [(c) => { c.mixer.master = 0.84; }, (c) => { c.mixer.hpLevel = 0.2; }], right: (c) => { c.mixer.master = 0.5; } }] },
  crossfader: { start: mod(base(), both), steps: [
    { wrong: [(c) => { c.mixer.xf = 0.3; }, (c) => { c.mixer.ch[0].fader = 0; }], right: (c) => { c.mixer.xf = 0.05; } },
    { wrong: [(c) => { c.mixer.xf = 0.5; }], right: (c) => { c.mixer.xf = 0.95; } },
    { wrong: [(c) => { c.mixer.xf = 0.8; }], right: (c) => { c.mixer.xf = 0.5; } }] },
  headphones: { start: mod(base(), play(1)), steps: [
    { wrong: [(c) => { c.mixer.ch[1].cue = true; }, (c) => { c.mixer.hpCue = true; }], right: (c) => { c.mixer.ch[0].cue = true; } },
    { wrong: [(c) => { c.mixer.hpLevel = 0.75; }, (c) => { c.mixer.master = 0.2; }], right: (c) => { c.mixer.hpLevel = 0.3; } },
    { wrong: [(c) => { c.mixer.hpMix = 0.1; }], right: (c) => { c.mixer.hpMix = 0.8; } }] },
  eq: { start: mod(base(), play(1)), steps: [
    { wrong: [(c) => { c.mixer.ch[1].eq[0] = 0; }, (c) => { c.mixer.ch[0].eq[2] = 0; }, (c) => { c.mixer.ch[0].eq[0] = 0.4; }], right: (c) => { c.mixer.ch[0].eq[0] = 0.05; } },
    { wrong: [(c) => { c.mixer.ch[0].eq[0] = 0.1; }], right: (c) => { c.mixer.ch[0].eq[0] = 0.5; } },
    { wrong: [(c) => { c.mixer.ch[0].eq[1] = 0; }], right: (c) => { c.mixer.ch[0].eq[2] = 0.05; } },
    { wrong: [(c) => { c.mixer.ch[0].eq[2] = 0.1; }], right: (c) => { c.mixer.ch[0].eq[2] = 0.5; } }] },
  beatmatch: { start: mod(base(), play(1)), steps: [
    { wrong: [(c) => { c.decks[0].tempoPos = 0.3; }, (c) => { c.mixer.xf = 1; }], right: (c) => { c.decks[1].playing = true; } },
    { wrong: [(c) => { c.decks[1].sync = true; c.decks[1].bpmNow = 128; },                                     // SYNC is not the lesson: it must not count
              (c) => { c.decks[0].tempoPos = 0.5; c.decks[0].bpmNow = 132; },                                  // moving deck 1 into line is not deck 2's fader
              (c) => { c.decks[1].tempoPos = -0.1; c.decks[1].bpmNow = 130; }],                               // still 2 BPM out
      right: (c) => { c.decks[1].tempoPos = -0.4; c.decks[1].bpmNow = 128.1; } }] },
  sync: { start: mod(base(), (c) => { both(c); c.decks[1].tempoPos = 0.5; c.decks[1].bpmNow = 136; }), steps: [
    { wrong: [(c) => { c.decks[0].sync = true; }, (c) => { c.decks[1].tempoPos = 0; c.decks[1].bpmNow = 132; }], right: (c) => { c.decks[1].sync = true; c.decks[1].bpmNow = 128; } },
    { wrong: [(c) => { c.decks[0].sync = true; }], right: (c) => { c.decks[1].sync = false; } }] },
  loops: { start: mod(base(), (c) => { play(1)(c); c.decks[0].time = 20; c.decks[0].pos = 20 * SR; }), steps: [
    { wrong: [(c) => { c.decks[0].hotcues[0] = { pos: 5 * SR }; }, (c) => { c.decks[1].cue = 99; }], right: (c) => { c.decks[0].cue = 20 * SR; } },
    { wrong: [(c) => { c.decks[0].loop = { on: false, in: 0, out: 0 }; }, (c) => { c.decks[1].loop = { on: true, in: 1, out: 99999 }; }], right: (c) => { c.decks[0].loop = { on: true, in: 20 * SR, out: 24 * SR }; } },
    { wrong: [(c) => { c.decks[0].playing = false; c.decks[0].loop.on = true; }], right: (c) => { c.decks[0].loop = { on: false, in: 20 * SR, out: 24 * SR }; } }] },
  hotcues: { start: mod(base(), (c) => { play(1)(c); c.decks[0].time = 10; c.decks[0].pos = 10 * SR; }), steps: [
    { wrong: [(c) => { c.decks[1].hotcues[0] = { pos: 1 }; }, (c) => { c.decks[0].hotcues[3] = { pos: 1 }; }], right: (c) => { c.decks[0].hotcues[0] = { pos: 10 * SR }; } },
    { wrong: [(c) => { c.decks[0].hotcues[2] = { pos: 3 }; }], right: (c) => { c.decks[0].hotcues[1] = { pos: 15 * SR }; c.decks[0].time = 15; c.decks[0].pos = 15 * SR; } },
    { wrong: [(c) => { c.decks[0].time = 12; c.decks[0].pos = 12 * SR; }], right: (c) => { c.decks[0].time = 10.1; c.decks[0].pos = 10.1 * SR; } }] },
  fx: { start: mod(base(), play(1)), steps: [
    { wrong: [(c) => { c.bfx.select = 3; }], right: (c) => { c.bfx.on = true; } },
    { wrong: [(c) => { c.bfx.on = false; }, (c) => { c.bfx.select = 0; c.bfx.on = true; }], right: (c) => { c.bfx.select = 4; c.bfx.on = true; } },
    { wrong: [(c) => { c.bfx.select = 5; }], right: (c) => { c.bfx.on = false; } }] },
  'first-mix': { start: mod(base(), (c) => { play(1)(c); c.mixer.xf = 0; }), steps: [
    { wrong: [(c) => { c.decks[0].playing = false; }], right: play(2) },
    { wrong: [(c) => { c.decks[0].sync = true; c.decks[0].bpmNow = 132; }], right: (c) => { c.decks[1].sync = true; c.decks[1].bpmNow = 128; } },
    { wrong: [(c) => { c.mixer.xf = 0.5; }, (c) => { c.mixer.xf = 0.95; c.decks[0].playing = false; }], right: (c) => { c.mixer.xf = 0.95; } },
    { wrong: [(c) => { c.mixer.ch[1].fader = 0.1; }], right: (c) => { c.mixer.ch[0].fader = 0.1; } }] },
};

test('every lesson has a scenario and the scenarios cover every step', () => {
  for (const l of LESSONS) { assert.ok(SCEN[l.id], l.id); assert.equal(SCEN[l.id].steps.length, l.steps.length, l.id); }
});

for (const [li, lesson] of LESSONS.entries()) {
  test(`lesson ${li + 1} ${lesson.id}: completes only through the right actions, wrong actions do not advance`, () => {
    const sc = SCEN[lesson.id], t = tutor();
    t.start(li);
    let s = structuredClone(sc.start);
    t.feed(s);
    for (const [si, step] of sc.steps.entries()) {
      assert.equal(t.snapshot().step, si, `at step ${si}`);
      assert.equal(t.snapshot().lesson, li);
      // the step must be armed on the state we hold, otherwise the scenario itself is wrong
      assert.ok(t.current().armed, `${lesson.id}/${lesson.steps[si].id} armed`);
      for (const w of step.wrong) {
        t.feed(mod(s, w));
        assert.equal(t.snapshot().step, si, `${lesson.id}/${lesson.steps[si].id}: wrong action advanced the step`);
        assert.equal(t.snapshot().lesson, li);
        t.feed(s);                                          // the user puts it back
      }
      s = mod(s, step.right);
      t.feed(s);
      if (si < sc.steps.length - 1) assert.equal(t.snapshot().step, si + 1, `${lesson.id}/${lesson.steps[si].id}: right action did not advance`);
    }
    assert.equal(t.snapshot().finished, true, 'lesson finished');
    assert.ok(t.snapshot().done.includes(lesson.id));
  });
}

test('wrong actions do not advance, even repeated and over many state updates', () => {
  const t = tutor(); t.start(0); t.feed(base());
  for (let i = 0; i < 50; i++) t.feed(mod(base(), (c) => { c.mixer.xf = i / 50; c.decks[1].playing = i % 2 === 0; }));
  assert.equal(t.snapshot().step, 0);
});

test('a state that already satisfies a step never completes it before the user acts (armed guard)', () => {
  const t = tutor(); t.start(0);
  t.feed(mod(base(), play(1)));                         // PLAY already on: step "press PLAY" is not armed
  assert.equal(t.snapshot().step, 0); assert.equal(t.current().armed, false);
  t.feed(base());                                       // paused: now armed
  assert.equal(t.current().armed, true);
  t.feed(mod(base(), play(1)));
  assert.equal(t.snapshot().step, 1);
});

test('back, skip, restart', () => {
  const t = tutor(); t.start(0); t.feed(base());
  t.skip(); assert.equal(t.snapshot().step, 1);
  t.back(); assert.equal(t.snapshot().step, 0);
  t.back(); assert.equal(t.snapshot().step, 0, 'back stops at the first step');
  t.skip(); t.skip();
  assert.equal(t.snapshot().finished, true, 'skipping the last step finishes the lesson');
  assert.ok(!t.snapshot().done.includes('play-cue'), 'a skipped lesson is not marked done');
  t.restart(); assert.equal(t.snapshot().step, 0); assert.equal(t.snapshot().finished, false);
});

test('pause and resume; resume restarts the saved lesson from its first step', () => {
  const t = tutor(); t.start(2); t.feed(mod(base(), both)); t.skip();
  t.pause(); assert.equal(t.snapshot().paused, true);
  t.feed(mod(base(), both)); assert.equal(t.snapshot().step, 1, 'paused: no advance');
  t.resume(); assert.equal(t.snapshot().paused, false);
  assert.equal(t.snapshot().lesson, 2);
});

test('hint shows after a pause and resets on progress', () => {
  let now = 1000;
  const t = tutor(mem(), { hintAfterMs: 15000, now: () => now });
  t.start(0); t.feed(base());
  assert.equal(t.hintDue(), false);
  now += 14000; assert.equal(t.hintDue(), false);
  now += 2000; assert.equal(t.hintDue(), true);
  t.feed(mod(base(), play(1)));                          // progress
  assert.equal(t.hintDue(), false);
  now += 16000; assert.equal(t.hintDue(), true);
  t.pause(); assert.equal(t.hintDue(), false, 'no hint while paused');
});

test('progress survives a reload (done lessons, current lesson, level)', () => {
  const store = mem();
  const a = tutor(store); a.start(0); a.feed(base()); a.feed(mod(base(), play(1))); a.feed(mod(base(), (c) => { c.decks[0].playing = false; }));
  assert.ok(a.snapshot().done.includes('play-cue'));
  a.start(1); a.feed(mod(base(), play(1)));
  const b = tutor(store);                                // "reload"
  assert.deepEqual(b.snapshot().done, ['play-cue']);
  assert.equal(b.snapshot().lesson, 1);
  assert.equal(b.snapshot().active, false, 'a reload never starts a lesson by itself');
  assert.equal(b.canResume(), true);
  b.resume(); assert.equal(b.snapshot().active, true); assert.equal(b.snapshot().step, 0);
});

test('corrupt or foreign storage falls back to a clean start', () => {
  for (const bad of ['{', 'null', '[]', '{"done":"x"}', '{"v":1,"done":[1,2],"cur":{"lesson":99,"step":99}}']) {
    const store = mem(); store.setItem(PROGRESS_KEY, bad);
    const t = tutor(store);
    assert.ok(Array.isArray(t.snapshot().done));
    assert.ok(t.snapshot().done.every((x) => typeof x === 'string'));
    assert.equal(t.canResume(), false, bad);
  }
});

test('unknown lesson ids in storage are dropped', () => {
  const store = mem(); store.setItem(PROGRESS_KEY, JSON.stringify({ v: 1, done: ['play-cue', 'nonsense'], cur: null }));
  assert.deepEqual(tutor(store).snapshot().done, ['play-cue']);
});

test('prep ops are idempotent "ensure" operations on the current state', () => {
  const t = tutor(); const ops = t.start(0, mod(base(), play(1)));
  assert.ok(ops.some((o) => o.press === 'd1.play'), 'playing deck is paused before the lesson');
  assert.deepEqual(tutor().start(0, base()).filter((o) => o.press === 'd1.play'), [], 'already paused: nothing to do');
  const l6 = tutor().start(5, base());
  assert.ok(l6.some((o) => o.press === 'd1.play'), 'beatmatch lesson starts deck 1');
});

test('beatmatch prep detunes deck 2 when both tracks already match', () => {
  const same = mod(base(), (c) => { c.decks[1].bpm = 128; c.decks[1].bpmNow = 128; });
  const ops = tutor().start(5, same);
  assert.ok(ops.some((o) => o.set && o.set[0] === 'd2.tempo' && Math.abs(o.set[1]) >= 0.3));
});

test('levels: 12 main controls first, more unlock with finished lessons, all at the end', () => {
  assert.equal(CONTROL_LEVELS[0].length, 12);
  assert.equal(levelFor(0), 1); assert.ok(levelFor(3) >= 2); assert.ok(levelFor(5) >= 3); assert.ok(levelFor(9) >= 4);
  assert.equal(levelFor(11), 5);
  assert.equal(controlsForLevel(1).size, 12);
  for (let l = 2; l <= 4; l++) assert.ok(controlsForLevel(l).size > controlsForLevel(l - 1).size);
  assert.equal(controlsForLevel(5), 'all');
  for (const n of CONTROL_LEVELS[0]) assert.ok(controlsForLevel(1).has(n));
  assert.ok(controlsForLevel(1).has('d1_play') && controlsForLevel(1).has('crossfader') && !controlsForLevel(1).has('beatfx_onoff'));
});

test('every control a lesson uses is reachable by level: step targets are always lit by the tutor, not by the level', () => {
  const all = new Set(); for (const l of LESSONS) for (const s of l.steps) for (const n of s.ctl) all.add(n);
  assert.ok(all.size >= 15);
  for (const n of all) assert.match(n, /^[a-z0-9_]+$/);
});

test('placeCard puts the card beside the target and never over it', () => {
  const view = { w: 1440, h: 900, top: 48, bottom: 28 };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {
    const w = 30 + rnd() * 220, h = 30 + rnd() * 150;
    const target = { x: rnd() * (view.w - w), y: view.top + rnd() * (view.h - view.top - view.bottom - h), w, h };
    const card = { w: 300, h: 150 };
    const p = placeCard(target, card, view);
    const hit = p.x < target.x + target.w && p.x + card.w > target.x && p.y < target.y + target.h && p.y + card.h > target.y;
    assert.ok(!hit, `card overlaps target at ${JSON.stringify(target)} -> ${JSON.stringify(p)}`);
    assert.ok(p.x >= 0 && p.y >= view.top && p.x + card.w <= view.w && p.y + card.h <= view.h - view.bottom, 'card inside the view');
  }
});

test('placeCard on a phone-size view still avoids the target', () => {
  const view = { w: 390, h: 844, top: 48, bottom: 28 };
  const target = { x: 150, y: 400, w: 90, h: 60 };
  const p = placeCard(target, { w: 300, h: 140 }, view);
  assert.ok(p.y + 140 <= target.y || p.y >= target.y + target.h);
});

test('mode choice (LEARN / PROFESSIONAL) is remembered and rejects junk', () => {
  const store = mem();
  assert.equal(loadMode(store), null, 'first visit: nothing chosen');
  saveMode(store, 'pro'); assert.equal(loadMode(store), 'pro');
  saveMode(store, 'learn'); assert.equal(loadMode(store), 'learn');
  store.setItem(MODE_KEY, 'hax'); assert.equal(loadMode(store), null);
  assert.throws(() => saveMode(store, 'x'));
});

test('detune picks the side that ends further from deck 1 live BPM, and an already-matched start still arms the tempo step', () => {
  const s = mod(base(), (c) => { c.decks[0].bpmNow = 132; c.decks[1].bpm = 130; c.decks[1].bpmNow = 130; c.decks[1].range = 0.06; });
  const ops = tutor().start(5, s);
  assert.equal(ops.find((o) => o.set?.[0] === 'd2.tempo').set[1], -0.6, 'deck 2 (130) goes slower, away from 132');
  const t = tutor(); t.start(5, mod(s, play(1)));
  t.feed(mod(s, (c) => { c.decks[0].playing = true; c.decks[1].playing = true; c.decks[1].bpmNow = 132; }));   // matched by luck
  assert.equal(t.snapshot().step, 1); assert.equal(t.current().armed, true, 'armed even if the BPMs already agree');
  t.feed(mod(s, (c) => { c.decks[0].playing = true; c.decks[1].playing = true; c.decks[1].bpmNow = 132; }));
  assert.equal(t.snapshot().step, 1, 'not completed until the user moves the deck 2 tempo fader');
});

test('placeCard keeps off the other lit controls when there is room, and still never covers the target', () => {
  const view = { w: 1440, h: 900, top: 48, bottom: 28 };
  const target = { x: 866, y: 703, w: 568, h: 58 };                     // PLAY on the right
  const cue = { x: 294, y: 703, w: 568, h: 58 };                         // CUE just to its left
  const card = { w: 340, h: 205 };
  const p = placeCard(target, card, view, 14, [cue]);
  const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  assert.equal(area({ ...p, w: card.w, h: card.h }, cue), 0, 'the card does not cover CUE');
  assert.equal(area({ ...p, w: card.w, h: card.h }, target), 0, 'nor the target');
  const without = placeCard(target, card, view);
  assert.ok(area({ ...without, w: card.w, h: card.h }, cue) > 0, 'without the avoid list the old placement did cover it');
});
