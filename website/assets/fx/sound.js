/* SURGE sound: one shared WebAudio context for the 138 BPM beat and the UI sounds.
   Strictly OFF by default on every visit (not persisted): no AudioContext exists until the user
   presses the sound toggle (#beatBtn). The same toggle switches beat + UI sounds on and off.
   UI sounds are synthesized (no files): hover tick, click blip, drawer whoosh (open/close), unlock chord.
   Hooks are passive (event delegation + MutationObserver) so page code doesn't need to call them. */
(() => {
  let ctx = null, bus = null, door = null, on = false, lastTick = 0, noiseBuf = null;
  const OPEN_HZ = 20000, MUFFLE_HZ = 260;
  const S = window.SURGE_SOUND = {
    get on() { return on; },
    beats: 0,
    log: [],                                  // names of UI sounds actually played (for tests / debugging)
    ctx: () => ctx,
    // the beat engine and UI sounds share this context; only ever created from the toggle's click
    ensure() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC();
        bus = ctx.createDynamicsCompressor(); bus.threshold.value = -14; bus.ratio.value = 4;
        // master low-pass: wide open normally; the Door Policy shutter closes it to ~260 Hz (bass through a door)
        door = ctx.createBiquadFilter(); door.type = 'lowpass'; door.Q.value = 0.7; door.frequency.value = OPEN_HZ;
        bus.connect(door); door.connect(ctx.destination);
      }
      return ctx;
    },
    // Door Policy: muffle() = bass-only through a closed door; open(sec) sweeps the low-pass back to full range
    muffle() { if (door && ctx) { door.frequency.cancelScheduledValues(ctx.currentTime); door.frequency.setTargetAtTime(MUFFLE_HZ, ctx.currentTime, 0.06); } S.door = 'muffled'; S.log.push('door-muffle'); },
    open(sec = 1.2) {
      if (door && ctx) { const t = ctx.currentTime; door.frequency.cancelScheduledValues(t); door.frequency.setValueAtTime(Math.max(door.frequency.value, 60), t); door.frequency.exponentialRampToValueAtTime(OPEN_HZ, t + sec); }
      S.door = 'open'; S.log.push('door-open');
    },
    door: 'open',
    get doorHz() { return door ? door.frequency.value : null; },
    out: () => bus,
    async setOn(v) {
      on = !!v;
      if (on) { if (!S.ensure()) { on = false; return false; } try { await ctx.resume(); } catch (e) { on = false; } }
      else if (ctx && ctx.state === 'running') { try { await ctx.suspend(); } catch (e) { /* closed */ } }
      return on;
    },
    play(name) {
      if (!on || !ctx || ctx.state !== 'running') return;
      const f = SND[name]; if (!f) return;
      f(ctx.currentTime + 0.005); S.log.push(name); if (S.log.length > 200) S.log.splice(0, 100);
    },
  };

  const env = (g, t, peak, a, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const noise = () => {
    if (!noiseBuf) { const n = ctx.sampleRate * 0.6; noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate); const c = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
  };
  const SND = {
    // hover: a dry 2 ms metal tick, like a relay closing
    tick(t) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = 2600; f.type = 'highpass'; f.frequency.value = 1800;
      env(g, t, 0.035, 0.001, 0.025); o.connect(f).connect(g).connect(bus); o.start(t); o.stop(t + 0.04);
    },
    // click: short downward blip with a sub thump, sits under the kick's register
    blip(t) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(1320, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.06);
      env(g, t, 0.09, 0.002, 0.08); o.connect(g).connect(bus); o.start(t); o.stop(t + 0.1);
    },
    // drawer: band-passed noise sweep, up when opening, down when closing
    'whoosh-open'(t) { whoosh(t, 380, 3200); },
    'whoosh-close'(t) { whoosh(t, 2600, 300); },
    // member unlock: a dark minor chord (D2 / D3 / F3 / A3 / C4) through a closing low-pass, plus a chrome ping
    unlock(t) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 6;
      lp.frequency.setValueAtTime(3800, t); lp.frequency.exponentialRampToValueAtTime(380, t + 1.4);
      const g = ctx.createGain(); env(g, t, 0.16, 0.02, 1.5); lp.connect(g).connect(bus);
      for (const [hz, det] of [[73.42, 0], [146.83, -7], [174.61, 6], [220, -4], [261.63, 9]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det;
        o.connect(lp); o.start(t); o.stop(t + 1.6);
      }
      const p = ctx.createOscillator(), pg = ctx.createGain(); p.type = 'sine'; p.frequency.value = 1760;
      env(pg, t + 0.03, 0.05, 0.002, 0.9); p.connect(pg).connect(bus); p.start(t + 0.03); p.stop(t + 1);
    },
  };
  function whoosh(t, f0, f1) {
    const s = noise(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f1, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    s.connect(bp).connect(g).connect(bus); s.start(t); s.stop(t + 0.36);
  }

  // ---- passive hooks ----
  const HOVER = 'button, a[href], .card, [role="button"], summary, label.opt';
  let hovered = null;
  addEventListener('pointerover', (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = e.target.closest && e.target.closest(HOVER);
    if (el === hovered) return; hovered = el;
    if (!el || !on) return;
    const t = performance.now(); if (t - lastTick < 45) return; lastTick = t;   // rate-limit when sweeping across a grid
    S.play('tick');
  }, { passive: true });
  addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('button, a[href], [role="button"], summary');
    if (el && el.id !== 'beatBtn') S.play('blip');
  }, { passive: true });

  const watch = () => {
    document.querySelectorAll('.drawer').forEach((d) => {
      let was = d.classList.contains('on');
      new MutationObserver(() => { const is = d.classList.contains('on'); if (is !== was) { was = is; S.play(is ? 'whoosh-open' : 'whoosh-close'); } })
        .observe(d, { attributes: true, attributeFilter: ['class'] });
    });
    let mem = document.body.classList.contains('member');
    new MutationObserver(() => { const is = document.body.classList.contains('member'); if (is && !mem) S.play('unlock'); mem = is; })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
