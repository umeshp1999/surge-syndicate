/* SURGE shared beat bus (browser glue). Needs beat-core.js and sound.js loaded first.
   One envelope (SURGE_BEAT.norm 0..1, SURGE_BEAT.level 0..maxDelta) feeds everything:
   CSS vars --kick (0..0.22) / --kick-n (0..1) on <html> for the fog, grid and lattice,
   and three.js (tank3d.js reads SURGE_BEAT.norm for the red kick light, rim and chrome reflections).
   Flash limits live in beat-core.js. Extra rules here:
   - a one-time "lights" notice before any beat visual (localStorage surge.lights),
   - UNLISTED calm mode (localStorage surge.calm; prefers-reduced-motion users start calm):
     no pulse, low motion, softer palette, an ambient pad instead of the kick. */
(() => {
  const C = window.SURGE_BEAT_CORE, root = document.documentElement;
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const bus = C.createBeatBus({ bpm: 138 });
  const B = window.SURGE_BEAT = {
    bus, level: 0, norm: 0, calm: false, lightsOk: store.get('surge.lights') === '1', kicks: 0, pulses: 0, pad: false, beatOn: false,
    log: [],            // [timeMs, level] per frame while B.record is on (flash audit)
    record: false,
    external: false,    // true while another engine (the Mix your set module) owns the sound: bus clock = performance time
    now: () => { const c = !B.external && window.SURGE_SOUND && SURGE_SOUND.ctx(); return c ? c.currentTime : performance.now() / 1000; },
    /** switch the bus clock between the shared audio context and performance time; the last kick is forgotten */
    setExternal(v) { v = !!v; if (v === B.external) return; B.external = v; bus.reset(); root.style.setProperty('--kick', '0'); root.style.setProperty('--kick-n', '0'); },
    /** a kick from the mix module (env 0..1 = its kick level; a muted kick sends 0). Same lights opt-in, 3/s cap, calm rule as the 138 BPM beat. */
    mixKick(env) { if (!B.external || !(env > 0.05)) return false; return B.kick(B.now()); },
    /** called by the kick scheduler with the audio time of the kick */
    kick(t) { B.kicks++; if (!B.lightsOk) return false; const ok = bus.kick(t); if (ok) B.pulses++; return ok; },
    setCalm(v, persist = true) {
      B.calm = !!v; bus.setCalm(B.calm); document.body.classList.toggle('calm', B.calm);
      const btn = document.getElementById('calmBtn'); if (btn) btn.setAttribute('aria-pressed', B.calm);
      if (persist) store.set('surge.calm', B.calm ? '1' : '0');
      B.syncAudio(); root.style.setProperty('--kick', '0'); root.style.setProperty('--kick-n', '0');
    },
    /** ask once before beat visuals. Resolves true when beat visuals may run (or calm was chosen). */
    askLights() {
      if (B.calm || B.lightsOk) return Promise.resolve(true);
      return new Promise((res) => {
        const d = document.createElement('div'); d.className = 'lights-note'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'lnT');
        d.innerHTML = '<div class="ln-box"><b id="lnT">Lights warning</b><p>With sound on, the site pulses softly to the 138 BPM kick: the fog, grid and chrome brighten a little on each beat. It never flashes more than 3 times a second and never goes full-screen red. If flashing light bothers you, pick calm mode: no pulse, low motion, an ambient pad instead of the kick.</p><div class="ln-act"><button class="btn" data-a="lights">Lights on</button><button class="btn btn-red" data-a="calm">Calm mode</button></div></div>';
        document.body.appendChild(d); const first = d.querySelector('button'); first.focus();
        const done = (a) => { d.remove(); if (a === 'calm') B.setCalm(true); else { B.lightsOk = true; store.set('surge.lights', '1'); } res(true); };
        d.addEventListener('click', (e) => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a); });
        d.addEventListener('keydown', (e) => { if (e.key === 'Escape') done('calm'); });   // dismissing = the safe choice
      });
    },
    // ---- ambient pad (calm mode replaces the kick with this) ----
    _pad: null,
    syncAudio() {
      const want = B.calm && window.SURGE_SOUND && SURGE_SOUND.on && SURGE_SOUND.ctx() && B.beatOn;
      if (want && !B._pad) B._pad = startPad(); else if (!want && B._pad) { B._pad.stop(); B._pad = null; }
      B.pad = !!B._pad;
    },
  };
  /* D2 / A2 / F3 / C4 drone, sine + one soft triangle, slow low-pass wobble, very quiet: a bed, not a beat */
  function startPad() {
    const ctx = SURGE_SOUND.ctx(), out = SURGE_SOUND.out() || ctx.destination, t = ctx.currentTime;
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.7; lfo.frequency.value = 0.07; lg.gain.value = 160; lfo.connect(lg).connect(lp.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 2.5); lp.connect(g).connect(out);
    const oscs = [[73.42, 'sine', 0], [110, 'sine', -5], [174.61, 'triangle', 4], [261.63, 'sine', -3]].map(([hz, type, det]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.detune.value = det; o.connect(lp); o.start(t); return o;
    });
    lfo.start(t);
    return { stop() { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), n); g.gain.exponentialRampToValueAtTime(0.0001, n + 0.6); oscs.concat(lfo).forEach((o) => o.stop(n + 0.7)); } };
  }

  // initial state: stored choice, else reduced-motion => calm
  const init = () => {
    B.setCalm(C.initialCalm({ reduced: reduced.matches, stored: store.get('surge.calm') }), false);
    const btn = document.getElementById('calmBtn');
    if (btn) btn.addEventListener('click', () => B.setCalm(!B.calm));
    reduced.addEventListener && reduced.addEventListener('change', () => { if (store.get('surge.calm') === null) B.setCalm(reduced.matches, false); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // one rAF loop publishes the envelope; it idles (no style writes) while the level is 0
  let was = 0;
  (function loop() {
    requestAnimationFrame(loop);
    const t = B.now(), lv = bus.level(t);
    B.level = lv; B.norm = lv / bus.maxDelta;
    if (B.record) B.log.push([Math.round(performance.now()), +lv.toFixed(4)]);
    if (lv === 0 && was === 0) return; was = lv;
    root.style.setProperty('--kick', lv.toFixed(4)); root.style.setProperty('--kick-n', B.norm.toFixed(3));
  })();
})();
