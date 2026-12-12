/* SURGE boot intro (classic script, loaded first thing in <body>, before first paint).
   Black screen, liquid metal pours into the official surge Syndicate lockup and settles (assets/brand/liquidlogo.js),
   with a 000-100 counter driven by the real 3D asset loading (tank3d.js LoadingManager -> surgeProgress / surgeReady), then the overlay slices
   away and the tank's own glitch reveal plays.
   Rules: once per session (sessionStorage 'surge-intro'), never for prefers-reduced-motion, never
   holds more than 0.6 s after the assets are ready, any key / click / wheel / touch dismisses it,
   aria-hidden with nothing focusable (keyboard and screen-reader users go straight to the page).
   Flash safety: one stepped slice-out (<3 changes/s overall), the pour is one monotonic fill inside
   the letterforms, red only on tiny HUD details, never full-screen. */
(() => {
  const now = () => performance.now();
  // shared load state: tank3d.js (or the image-sequence fallback) reports here
  const L = window.SURGE_LOAD = { k: 0, assets: false, ready: false, events: 0, url: '', done: 0, total: 0 };
  const subs = new Set();
  window.surgeProgress = (k, url, done, total) => {
    L.k = Math.max(L.k, Math.min(1, +k || 0)); L.events++;
    if (url) L.url = String(url).split('/').pop(); if (total) { L.done = done; L.total = total; }
    subs.forEach((f) => f());
  };
  // ready = 3D assets drawn (tank3d.js) AND the web fonts swapped in and painted. The font swap re-rasterises the
  // whole page; doing it under the intro means the page appears with its final type (no fallback-font flash)
  // and the swap cost is paid as part of loading instead of after the hand-off.
  window.surgeReady = () => {
    if (L.assets) return; L.assets = true; L.k = 1; subs.forEach((f) => f());
    const fin = () => requestAnimationFrame(() => requestAnimationFrame(() => { L.ready = true; subs.forEach((f) => f()); }));
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(fin, fin); else fin();
  };

  const I = window.SURGE_INTRO = { phase: 'init', reason: '', shown: 0, t: { start: now(), ready: null, out: null, cleared: null } };
  const KEY = 'surge-intro';
  let seen = false; try { seen = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* storage blocked: play once per load */ }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { I.phase = 'skipped'; I.reason = 'reduced-motion'; return; }
  if (seen) { I.phase = 'skipped'; I.reason = 'session'; return; }
  try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ }

  const POUR_MIN_MS = 550;        // the pour is never cut shorter than this from the start of the intro
  const HOLD_AFTER_READY = 120;   // max wait after ready before slicing out (+ 360 ms slice + a frame = < 600 ms)
  const OUT_MS = 360, DISMISS_MS = 220, POUR_MS = 750, CAP_MS = 8000;
  const root = document.documentElement; root.classList.add('intro-on');
  const ov = document.createElement('div');
  ov.id = 'intro'; ov.className = 'intro'; ov.setAttribute('aria-hidden', 'true');
  ov.innerHTML = `
    <i class="cn tl"></i><i class="cn tr"></i><i class="cn bl"></i><i class="cn br"></i>
    <div class="in-hud in-tl"><span data-scr="SURGE // SYNDICATE"></span><span data-scr="BOOT SEQ 0333 · MUMBAI"></span></div>
    <div class="in-hud in-tr"><span data-scr="138 BPM"></span><span data-scr="INVITE ONLY"></span></div>
    <div class="in-mark"><span data-liquid="lockup" data-lq-role="loader" style="display:block;width:100%"><img src="assets/brand/surge-lockup.svg" alt="" width="714" height="323" style="width:100%;height:auto;opacity:0"></span></div>
    <div class="in-foot"><div class="in-file">INIT</div><div class="in-bar">${'<i></i>'.repeat(20)}</div><div class="in-num"><b>000</b><span>%</span></div></div>`;
  document.body.prepend(ov);

  const num = ov.querySelector('.in-num b'), file = ov.querySelector('.in-file'), bars = [...ov.querySelectorAll('.in-bar i')];
  const scr = [...ov.querySelectorAll('[data-scr]')].map((el, i) => ({ el, txt: el.dataset.scr, at: 120 + i * 90 }));
  const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/\\<>_+';
  const rnd = (n) => (Math.random() * n) | 0;

  // ---- wordmark: liquid metal pours into the letterforms ----
  let liquid = null;
  const markBox = ov.querySelector('[data-liquid]'), plain = () => { markBox.querySelector('img').style.opacity = '1'; };
  import('../brand/liquidlogo.js')
    .then((m) => m.mountLogo(markBox))
    .then((v) => { liquid = v; if (!v.canvas) plain(); else v.setLoad(0); })
    .catch(plain);                                     // no module / no WebGL: the plain bone lockup

  function scramble(el, txt, k) {   // k 0..1: share of characters locked
    const n = Math.floor(txt.length * k); let s = txt.slice(0, n);
    for (let i = n; i < txt.length; i++) s += txt[i] === ' ' ? ' ' : GLYPHS[rnd(GLYPHS.length)];
    el.textContent = s;
  }

  // ---- loop ----
  let last = now(), shown = 0, readyAt = null, raf = 0, lastFile = '';
  const pad3 = (n) => String(n).padStart(3, '0');
  // the hand-off runs on a timer, not in rAF: a slow GPU drops the frame rate and must not stretch the intro
  function onLoad() { if (L.ready && readyAt === null) { readyAt = now(); I.t.ready = readyAt; setTimeout(() => leave(OUT_MS), Math.max(HOLD_AFTER_READY, POUR_MIN_MS - (readyAt - I.t.start))); } }
  subs.add(onLoad); onLoad();
  I.phase = 'decode';

  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (t - last) / 1000), el = t - I.t.start; last = t;
    // counter: real progress, eased so it never jumps backwards or teleports (faster once ready)
    const target = L.ready ? 100 : L.k * 100;
    shown = Math.min(target, shown + dt * (L.ready ? 700 : 170)); I.shown = shown;
    const s = Math.floor(shown); num.textContent = pad3(s);
    const on = Math.round(shown / 5); bars.forEach((b, i) => { b.className = i < on - 1 ? 'on' : i === on - 1 ? 'hd' : ''; });
    if (L.url && L.url !== lastFile) { lastFile = L.url; file.textContent = 'LOAD ' + L.url + (L.total ? `  ${L.done}/${L.total}` : ''); }
    if (L.assets && !L.ready && file.dataset.rd !== '1') { file.dataset.rd = '1'; file.textContent = 'TANK.GLB  OK  ·  TYPE'; }
    if (L.ready && file.dataset.rd !== '2') { file.dataset.rd = '2'; file.textContent = 'TANK.GLB  OK  ·  ' + (L.total || L.events) + ' ASSETS  ·  READY'; }
    for (const x of scr) if (!x.done) { const k = Math.max(0, Math.min(1, (el - x.at) / 520)); scramble(x.el, x.txt, k); if (k >= 1) x.done = true; }
    if (liquid && liquid.canvas) liquid.setLoad(Math.min(shown / 100, el / POUR_MS));
    // hand-off: once ready, slice out within HOLD_AFTER_READY; hard cap so a stalled load never traps anyone
    if (I.phase === 'decode' && readyAt !== null && shown >= 100 && el >= POUR_MIN_MS) leave(OUT_MS);
  }
  raf = requestAnimationFrame(frame);
  // hard cap so a stalled load never holds anyone (the page's own 9 s fallback then takes over the hero)
  setTimeout(() => { if (I.phase === 'decode') { I.reason = 'cap'; leave(OUT_MS); } }, CAP_MS);

  function leave(ms) {
    if (I.phase !== 'decode') return;
    I.phase = 'out'; I.t.out = now();
    if (liquid && liquid.canvas) liquid.setLoad(1);          // the metal finishes filling and settles while the overlay slices away
    if (L.ready) { I.shown = shown = 100; num.textContent = '100'; bars.forEach((b, i) => { b.className = i < 19 ? 'on' : 'hd'; }); }
    ov.style.setProperty('--out', ms + 'ms'); ov.classList.add('out');
    setTimeout(() => {
      cancelAnimationFrame(raf); subs.delete(onLoad); ov.remove();
      // only now: the tank's own glitch reveal + hero copy fade start (they were held hidden under the overlay)
      root.classList.remove('intro-on');
      I.phase = 'done'; I.t.cleared = now();
      off();
    }, ms);
  }
  const dismiss = () => { if (I.phase !== 'decode') return; I.reason = 'dismissed'; leave(DISMISS_MS); };
  const evs = ['keydown', 'pointerdown', 'wheel', 'touchstart'];
  const off = () => evs.forEach((n) => removeEventListener(n, dismiss, true));
  evs.forEach((n) => addEventListener(n, dismiss, { capture: true, passive: true }));
})();
