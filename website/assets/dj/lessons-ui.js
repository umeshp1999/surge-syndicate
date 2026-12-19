// SURGE DJ lessons UI: LEARN / PROFESSIONAL choice, coach card, glow + dimming, lessons menu.
// Teaching state lives in lessons-core.js; this file only draws it and runs prep ops through the real controls.
// Targets are control ids (controls.json names). The host maps an id to a screen rectangle for the current layout:
//   host = { layout(): '3d'|'flat', rect(id): {x,y,w,h}|null, reveal(id), view(): {w,h,top,bottom} }
import { LESSONS, createTutor, controlsForLevel, levelFor, loadMode, saveMode, placeCard } from './lessons-core.js';

const SIMPLE_KEY = 'surge-dj-simple';
const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createLessonsUi({ ctl, host, store = localStorage, doc = document }) {
  const tutor = createTutor({ store });
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 760px)');
  const body = doc.body;
  let mode = loadMode(store), simple = store.getItem(SIMPLE_KEY) !== '0';
  let view = 'none';            // none | welcome | lesson | done | loading | paused
  let hinting = false, level = 1, lastSig = '', lastRect = null, started = false, prepping = false, menuOpen = false;
  let lastState = null, extra = [];

  // ---- elements
  const modebtn = doc.getElementById('modebtn'), lessonsbtn = doc.getElementById('lessonsbtn'), simplebtn = doc.getElementById('simplebtn');
  const live = el('div', 'sr-only', body); live.setAttribute('role', 'status'); live.id = 'coachlive'; live.dataset.teach = '';

  const coach = el('section', '', body); coach.id = 'coach'; coach.dataset.teach = ''; coach.hidden = true; coach.tabIndex = -1;
  coach.setAttribute('role', 'region'); coach.setAttribute('aria-label', 'Lesson coach');
  const top = el('div', 'c-top', coach), cTitle = el('span', '', top), cStep = el('span', '', top);
  const cText = el('p', 'c-text', coach); cText.setAttribute('aria-live', 'polite'); cText.setAttribute('aria-atomic', 'true');
  const cKey = el('p', 'c-key', coach), cHint = el('p', 'c-hint', coach); cHint.hidden = true;
  const btns = el('div', 'c-btns', coach);
  const button = (parent, label, fn, cls = '', aria) => { const b = el('button', cls, parent, label); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; };
  const bBack = button(btns, 'BACK', () => act(() => tutor.back()), '', 'Previous step');
  const bSkip = button(btns, 'SKIP', () => act(() => tutor.skip()), '', 'Skip this step');
  const bShow = button(btns, 'HINT', () => { hinting = true; render(); }, '', 'Show a hint');
  const bRestart = button(btns, 'RESTART', () => startLesson(tutor.snapshot().lesson), '', 'Restart this lesson');
  const bPause = button(btns, 'PAUSE', () => togglePause(), '', 'Pause the lesson');
  const bClose = button(btns, '\u2715', () => closeCoach(), 'x', 'Close the lesson (progress is saved)');
  const done = el('div', 'c-done', coach); done.hidden = true;
  const bNext = button(done, 'NEXT LESSON', () => { const n = nextIndex(); if (n >= 0) startLesson(n); else closeCoach(); }, 'go');
  const bAll = button(done, 'ALL LESSONS', () => openMenu(true));
  const bWelcome = button(done, 'CONTINUE', () => startLesson(tutor.snapshot().lesson), 'go');

  const menu = el('div', '', body); menu.id = 'lessons'; menu.dataset.teach = ''; menu.hidden = true;
  menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Lessons');
  el('h2', '', menu, 'LESSONS');
  const mInfo = el('p', '', menu);
  const mList = el('ol', '', menu);
  const mRow = el('div', 'row', menu);
  const bResume = button(mRow, 'RESUME', () => { openMenu(false); begin(() => tutor.resume()); });
  button(mRow, 'CLOSE', () => openMenu(false));

  const guide = el('canvas', '', body); guide.id = 'guide'; guide.dataset.teach = ''; guide.hidden = true; guide.setAttribute('aria-hidden', 'true');

  // ---- helpers
  const snap = () => tutor.snapshot();
  const ready = () => !!lastState && lastState.decks.every((d) => d.name);
  const nextIndex = () => { const s = snap(); const i = LESSONS.findIndex((l, k) => k > s.lesson && !s.done.includes(l.id)); return i >= 0 ? i : LESSONS.findIndex((l) => !s.done.includes(l.id)); };
  const targets = () => (mode === 'learn' && snap().active && !snap().paused && !snap().finished ? tutor.current().step.ctl : []);
  const announce = (t) => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 30); };

  async function runOps(ops) {
    prepping = true;
    for (const o of ops) {
      if (o.press) ctl.press(o.press);
      if (o.release) ctl.release(o.release);
      if (o.set) ctl.set(o.set[0], o.set[1]);
      if (o.press) { await sleep(45); ctl.release(o.press); }
      await sleep(25);
    }
    prepping = false;
    ctl.dj.requestState();
  }
  /** Start something on the tutor once the practice tracks are loaded. */
  function begin(fn) {
    if (!ready()) { view = 'loading'; render(); setTimeout(() => begin(fn), 400); return; }
    const ops = fn();
    hinting = false; view = 'lesson';
    runOps(ops).then(() => { const t = tutor.current().step.ctl[0]; host.reveal(t); render(); });
    render();
  }
  function startLesson(i) { openMenu(false); begin(() => tutor.start(i, lastState)); }
  function act(fn) { fn(); hinting = false; if (snap().finished) view = 'done'; else view = 'lesson'; host.reveal(tutor.current().step.ctl[0]); render(); }
  function togglePause() {
    if (snap().paused) { tutor.unpause(); view = snap().finished ? 'done' : 'lesson'; } else { tutor.pause(); view = 'paused'; }
    render();
  }
  function closeCoach() { tutor.stop(); view = 'none'; hinting = false; render(); }

  function openMenu(on) {
    menuOpen = on && mode === 'learn';
    menu.hidden = !menuOpen;
    lessonsbtn?.setAttribute('aria-expanded', String(menuOpen));
    if (menuOpen) {
      const s = snap();
      mInfo.textContent = `${s.done.length} of ${LESSONS.length} finished. Level ${s.level} of 5: ${s.level >= 5 ? 'every control is lit' : 'finish more lessons to light up more controls'}.`;
      mList.textContent = '';
      LESSONS.forEach((l, i) => {
        const b = button(el('li', '', mList), '', () => startLesson(i));
        b.dataset.lesson = l.id;
        el('span', 'tick', b, s.done.includes(l.id) ? '\u2713' : String(i + 1));
        el('span', '', b, l.title.toUpperCase());
        el('small', '', b, `${l.steps.length} steps`);
        b.setAttribute('aria-label', `Lesson ${i + 1}: ${l.title}${s.done.includes(l.id) ? ', finished' : ''}`);
      });
      bResume.hidden = !tutor.canResume();
      mList.querySelector('button')?.focus();
    }
  }

  // ---- mode
  function setMode(m, remember = true) {
    mode = m; if (remember) saveMode(store, m);
    body.dataset.mode = m;
    modebtn.textContent = m === 'learn' ? 'LEARN' : 'PRO';
    modebtn.setAttribute('aria-pressed', String(m === 'learn'));
    modebtn.setAttribute('aria-label', m === 'learn' ? 'Learn mode. Switch to professional' : 'Professional mode. Switch to learn');
    if (m === 'pro') { openMenu(false); if (snap().active) tutor.pause(); view = 'none'; }
    else if (snap().active && snap().paused && view !== 'paused') { tutor.unpause(); view = snap().finished ? 'done' : 'lesson'; }
    else if (!snap().active) view = tutor.canResume() || snap().done.length ? 'welcome' : 'none';
    lastSig = ''; render();
  }
  const setSimple = (on) => { simple = on; store.setItem(SIMPLE_KEY, on ? '1' : '0'); simplebtn.textContent = on ? 'FULL CONSOLE' : 'SIMPLE'; lastSig = ''; render(); };

  modebtn.addEventListener('click', () => setMode(mode === 'learn' ? 'pro' : 'learn'));
  lessonsbtn.addEventListener('click', () => openMenu(menu.hidden));
  simplebtn.addEventListener('click', () => setSimple(!simple));
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || mode !== 'learn') return;
    if (menuOpen) { openMenu(false); lessonsbtn.focus(); return; }
    if (snap().active && !snap().finished) togglePause();
  });

  // first visit: ask once
  function askMode() {
    const g = el('div', '', body); g.id = 'modegate'; g.setAttribute('role', 'dialog'); g.setAttribute('aria-modal', 'true'); g.setAttribute('aria-labelledby', 'mg-h');
    const h = el('h2', '', g, 'HOW DO YOU WANT TO PLAY?'); h.id = 'mg-h';
    const row = el('div', 'choices', g);
    const choose = (m) => { g.remove(); setMode(m); if (m === 'learn') { setSimple(true); begin(() => tutor.start(snap().lesson, lastState)); } };
    for (const [m, title, sub] of [['learn', 'LEARN', 'Short step-by-step lessons, a simple console with the main controls, hints when you get stuck.'], ['pro', 'PROFESSIONAL', 'I can already DJ. The full console, no lessons, no tips, no glow.']]) {
      const b = el('button', '', row); b.type = 'button'; b.dataset.choice = m;
      el('b', '', b, title); el('span', '', b, sub);
      b.addEventListener('click', () => choose(m));
    }
    el('p', '', g, 'You can switch any time with the button in the top bar. Switching never touches your music or your controls.');
    row.querySelector('button').focus();
    g.addEventListener('keydown', (e) => { if (e.key === 'Tab') { const bs = [...row.querySelectorAll('button')]; const i = bs.indexOf(doc.activeElement); e.preventDefault(); bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); } });
  }

  // ---- drawing
  function renderCoach() {
    const s = snap(), cur = tutor.current();
    const show = mode === 'learn' && view !== 'none';
    coach.hidden = !show;
    body.classList.toggle('coach-docked', show && phone.matches);
    if (!show) { body.style.setProperty('--coach', '0px'); return; }
    done.hidden = !(view === 'done' || view === 'welcome');
    const inLesson = view === 'lesson' || view === 'paused';
    btns.hidden = !inLesson;
    cHint.hidden = !(inLesson && hinting && view === 'lesson');
    bBack.disabled = s.step === 0; bShow.hidden = view === 'paused';
    bPause.textContent = s.paused ? 'RESUME' : 'PAUSE'; bPause.setAttribute('aria-label', s.paused ? 'Resume the lesson' : 'Pause the lesson');
    let text = '', title = '', stepText = '', key = '';
    if (view === 'loading') { title = 'LESSONS'; text = 'Building the practice tracks. One moment.'; btns.hidden = true; done.hidden = true; }
    else if (view === 'welcome') {
      title = 'WELCOME BACK'; const n = tutor.canResume() ? s.lesson : Math.max(0, LESSONS.findIndex((l) => !s.done.includes(l.id)));
      text = s.done.length >= LESSONS.length ? 'All lessons finished. Open ALL LESSONS to practise any of them again.' : `${s.done.length} of ${LESSONS.length} lessons finished. Next: ${LESSONS[n].title}.`;
      bWelcome.hidden = s.done.length >= LESSONS.length; bNext.hidden = true; if (!bWelcome.hidden) { tutor.canResume(); bWelcome.onclick = () => { if (tutor.canResume()) begin(() => tutor.resume()); else startLesson(n); }; }
    } else if (view === 'done') {
      const l = LESSONS[s.lesson], more = nextIndex() >= 0 && !(nextIndex() === s.lesson && s.done.includes(l.id) && s.done.length >= LESSONS.length);
      title = `LESSON ${s.lesson + 1} OF ${LESSONS.length}`; stepText = s.done.includes(l.id) ? 'DONE' : 'SKIPPED';
      text = s.done.includes(l.id) ? `${l.title}: done. ${level < s.level ? 'New controls are lit.' : ''}` : `${l.title}: skipped. You can come back to it from ALL LESSONS.`;
      bNext.hidden = !more; bNext.textContent = s.done.length >= LESSONS.length ? 'FINISH' : 'NEXT LESSON'; bWelcome.hidden = true;
      if (s.done.length >= LESSONS.length) { text = `${l.title}: done. That was the last lesson. Every control is now lit.`; bNext.hidden = true; }
    } else {
      title = `LESSON ${s.lesson + 1} OF ${LESSONS.length}: ${cur.lesson.title.toUpperCase()}`; stepText = `STEP ${s.step + 1}/${s.steps}`;
      text = view === 'paused' ? 'Paused. Your music keeps playing. Press RESUME to carry on.' : cur.step.text;
      key = view === 'paused' ? '' : cur.step.key ? `Keyboard: ${cur.step.key}` : (host.layout() === '3d' && cur.step.ctl.some((c) => !/^(d\d_(play|cue|sync|loop_|pad_|reloop)|crossfader|beatfx_onoff)/.test(c)) ? 'Tip: the FLAT layout can be used with the keyboard.' : '');
      cHint.textContent = `Hint: ${cur.step.hint}`;
    }
    cTitle.textContent = title; cStep.textContent = stepText; cText.textContent = text;
    cKey.textContent = key; cKey.hidden = !key;
    // docked card reserves its own row; the floating one is placed beside the target in frame()
    if (body.classList.contains('coach-docked')) body.style.setProperty('--coach', `${coach.offsetHeight}px`);
    else body.style.setProperty('--coach', '0px');
  }

  function renderFlatClasses(set, tgts, hint) {
    const root = doc.getElementById('panel');
    for (const e of root.querySelectorAll('.t-glow,.t-dim')) e.classList.remove('t-glow', 't-dim', 't-hint');
    if (mode !== 'learn') return;
    if (simple && set !== 'all') for (const e of root.querySelectorAll('[data-ctl]')) { if (!set.has(e.dataset.ctl) && !tgts.includes(e.dataset.ctl)) (e.closest('.p-ctl') || e).classList.add('t-dim'); }
    for (const n of tgts) { const e = root.querySelector(`[data-ctl="${n}"]`); if (e) { e.classList.add('t-glow'); e.classList.toggle('t-hint', hint); (e.closest('.p-ctl') || e).classList.remove('t-dim'); } }
    const z = tgts.map((n) => root.querySelector(`[data-ctl="${n}"]`)?.closest('.p-page')).find(Boolean);
    root.querySelectorAll('.p-tab').forEach((t) => t.classList.toggle('t-glow', !!z && z.hidden && z.classList.contains(`p-${t.dataset.zone}`)));
  }

  function draw3D(set, tgts, hint, now) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (guide.width !== w || guide.height !== h) { guide.width = w; guide.height = h; }
    const g = guide.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    if (mode !== 'learn' || (!tgts.length && !(simple && set !== 'all'))) return;
    const rr = (x, y, ww, hh, rad) => { g.beginPath(); g.roundRect(x, y, ww, hh, rad); };
    if (simple && set !== 'all') {
      g.fillStyle = 'rgba(7,7,10,0.55)'; g.fillRect(0, 0, innerWidth, innerHeight);
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
      for (const n of [...set, ...tgts]) { const b = host.rect(n); if (b) { rr(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 6); g.fill(); } }
      g.globalCompositeOperation = 'source-over';
    }
    const pulse = still.matches ? 1 : 0.65 + 0.35 * Math.sin(now / 1000 * 2.6);
    for (const n of tgts) {
      const b = host.rect(n); if (!b) continue;
      g.strokeStyle = `rgba(255,176,0,${pulse})`; g.lineWidth = hint ? 4 : 3; g.shadowColor = '#ffb000'; g.shadowBlur = hint ? 22 : 12;
      const pad = hint ? 8 : 5; rr(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 8); g.stroke(); g.shadowBlur = 0;
    }
  }

  let placed = '';
  function placeFloating(tgts, set) {
    if (coach.hidden || body.classList.contains('coach-docked')) { coach.style.left = ''; coach.style.top = ''; placed = ''; return; }
    const b = tgts.length ? host.rect(tgts[0]) : null, v = host.view();
    const card = { w: coach.offsetWidth, h: coach.offsetHeight };
    const key = [b && Math.round(b.x), b && Math.round(b.y), b && Math.round(b.w), card.w, card.h, v.w, v.h, set === 'all' ? 'all' : set.size, tgts.join()].join();
    if (key === placed) return;
    placed = key;
    // other lit controls: the card keeps off them where it can
    const avoid = (set === 'all' || !simple ? [] : [...set]).filter((n) => !tgts.includes(n)).map((n) => host.rect(n)).filter((r) => r && r.w > 0);
    const p = b && b.w > 0 ? placeCard(b, card, v, 14, avoid) : { x: v.w - card.w - 12, y: v.h - (v.bottom || 0) - card.h - 12 };
    coach.style.left = `${Math.round(p.x)}px`; coach.style.top = `${Math.round(p.y)}px`;
  }

  function render() { renderCoach(); lastSig = ''; placed = ''; }

  /** Per frame: keep glow, scrim and card in step with the layout and camera. */
  function frame(now) {
    const s = snap(), tg = targets();
    if (mode === 'learn' && s.active && !s.paused && !s.finished && tutor.hintDue() && !hinting) { hinting = true; tutor.markHintShown(); renderCoach(); announce(`Hint: ${tutor.current().step.hint}`); }
    const l = levelFor(s.done.length);
    if (l !== level) { level = l; lastSig = ''; }
    let set = controlsForLevel(level); const layout = host.layout();
    if (extra.length && set !== 'all') set = new Set([...set, ...extra]);   // a practice game lights what it needs
    const useGuide = layout === '3d' && mode === 'learn';
    guide.hidden = !useGuide;
    const sig = [mode, simple, level, layout, tg.join(), hinting, s.paused, view, s.step, extra.join()].join('|');
    if (layout === 'flat') {
      if (sig !== lastSig) { renderFlatClasses(set, tg, hinting); lastSig = sig; }
      placeFloating(tg, set);
    } else {
      if (lastSig !== sig) { renderFlatClasses(set, [], false); lastSig = sig; }
      if (useGuide) draw3D(set, tg, hinting, now);
      placeFloating(tg, set);
    }
  }

  // ---- engine feed
  ctl.dj.on('state', (st) => {
    lastState = st;
    if (mode !== 'learn' || prepping) return;
    const r = tutor.feed(st);
    if (r.advanced) {
      hinting = false;
      if (r.finished) { view = 'done'; announce('Lesson done.'); }
      else { announce(`Done. Next: ${tutor.current().step.text}`); host.reveal(tutor.current().step.ctl[0]); }
      render();
    }
  });

  // the header can wrap on phones: tell the layout how tall it is
  const header = doc.querySelector('header');
  const measure = () => doc.documentElement.style.setProperty('--head', `${Math.ceil(header.getBoundingClientRect().height)}px`);
  new ResizeObserver(measure).observe(header); measure();

  setMode(mode || 'learn', false); body.dataset.mode = mode || 'learn';
  simplebtn.textContent = simple ? 'FULL CONSOLE' : 'SIMPLE';
  lessonsbtn.setAttribute('aria-expanded', 'false');
  view = 'none';

  return {
    tutor, frame, snapshot: snap, get busy() { return prepping; }, get mode() { return mode; }, get simple() { return simple; }, get view() { return view; },
    setMode, setSimple, startLesson, openMenu, askMode,
    /** Control ids a practice game needs: they stay lit (not dimmed) even in the simple console. */
    setExtra(ids) { const next = [...(ids || [])]; if (next.join() !== extra.join()) { extra = next; lastSig = ''; } },
    /** Called when the practice tracks are loaded and the console is live. */
    onStart(forced) {
      started = true;
      if (forced) { setMode(forced); if (forced === 'learn') { setSimple(true); begin(() => tutor.start(snap().lesson, lastState)); } return; }
      if (mode === null || !loadMode(store)) { body.dataset.mode = 'learn'; askMode(); return; }
      setMode(mode, false);
      if (mode === 'learn') { view = 'welcome'; render(); }
    },
  };
}
