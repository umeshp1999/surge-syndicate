/* SURGE Syndicate - Mix your set. Mockup module, no libraries, all sound synthesized (no samples).
   createMix(container, opts) -> { start, stop, setBpm, onBeat, state, destroy }
   opts: { bpm: 142, onBeat: fn, debug: true (exposes window.__mix) } */

const STEMS = ['kick', 'bass', 'perc'];
const LABEL = { kick: 'Kick', bass: 'Bass', perc: 'Perc' };
// lowpass range per stem (Hz), x = 0..1 maps logarithmically
const FREQ = { kick: [180, 12000], bass: [90, 5000], perc: [1200, 16000] };
const DEFAULT = { kick: { level: 0.8, x: 0.85 }, bass: { level: 0.6, x: 0.6 }, perc: { level: 0.5, x: 0.8 } };
const MASTER_CAP = 0.7;   // hard ceiling of master gain, before the limiter
const REC_SECONDS = 15;

const CSS = `
.mx{--mx-red:var(--red,#e3141f);--mx-bone:var(--bone,#ebe8e1);--mx-line:var(--line2,rgba(235,232,225,.34));--mx-dim:var(--dim,#8b8f96);
 font-family:var(--mono,'IBM Plex Mono',ui-monospace,monospace);color:var(--mx-bone);width:min(100%,440px);--kick:0}
.mx *{box-sizing:border-box}
.mx-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:10px}
.mx-title{font-family:var(--pixel,'Tektur',sans-serif);font-weight:500;text-transform:uppercase;letter-spacing:.04em;font-size:20px;line-height:1}
.mx-bpm{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--mx-dim);display:flex;align-items:center;gap:8px}
.mx-bpm input{width:84px;accent-color:var(--mx-red)}
.mx button{font:inherit;color:inherit;background:transparent;border:1px solid var(--mx-line);cursor:pointer;min-height:40px;padding:0 14px;font-size:11px;letter-spacing:.14em;text-transform:uppercase}
.mx button:hover{border-color:var(--mx-bone)}
.mx button:disabled{opacity:.4;cursor:not-allowed}
.mx button[aria-pressed=true]{background:var(--mx-bone);color:#000;border-color:var(--mx-bone)}
.mx button.mx-main{background:var(--mx-red);border-color:var(--mx-red);color:#fff}
.mx :focus-visible{outline:2px solid var(--mx-bone);outline-offset:2px}
.mx-pad{position:relative;aspect-ratio:1/1;width:100%;display:grid;grid-template-columns:repeat(3,1fr);background:#050506;
 border:1px solid rgba(235,232,225,calc(.3 + var(--kick)*.35));box-shadow:0 0 calc(var(--kick)*10px) rgba(227,20,31,calc(var(--kick)*.45));touch-action:none;user-select:none}
.mx-zone{position:relative;border-right:1px solid var(--mx-line);cursor:crosshair;overflow:hidden;
 background:linear-gradient(to top,rgba(235,232,225,.05),transparent 70%)}
.mx-zone:last-child{border-right:0}
.mx-zone:focus-visible{outline-offset:-3px}
.mx-zone.is-muted{opacity:.4}
.mx-zname{position:absolute;left:8px;top:8px;font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--mx-dim)}
.mx-fill{position:absolute;left:0;right:0;bottom:0;background:rgba(227,20,31,.14);pointer-events:none}
.mx-hair{position:absolute;pointer-events:none;background:rgba(235,232,225,.18)}
.mx-hv{top:0;bottom:0;width:1px}.mx-hh{left:0;right:0;height:1px}
.mx-puck{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;border:2px solid var(--mx-bone);border-radius:50%;background:var(--mx-red);pointer-events:none}
.mx-read{position:absolute;left:8px;bottom:8px;font-size:9px;letter-spacing:.08em;color:var(--mx-dim);pointer-events:none;line-height:1.5}
.mx-meter{position:absolute;right:6px;top:30px;bottom:30px;width:5px;background:rgba(235,232,225,.08);pointer-events:none}
.mx-meter i{position:absolute;left:0;right:0;bottom:0;height:0;background:var(--mx-bone)}
.mx-mutes{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}
.mx-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center}
.mx-count{font-family:var(--pixel,'Tektur',sans-serif);font-size:18px;min-width:3.2ch;color:var(--mx-red)}
.mx-rec{margin-top:10px;display:none;gap:10px;flex-direction:column}
.mx-rec.is-on{display:flex}
.mx-rec audio{width:100%;height:36px}
.mx-rec a{color:var(--mx-bone);font-size:11px;letter-spacing:.14em;text-transform:uppercase}
.mx-msg{font-size:11px;color:var(--mx-dim);min-height:1.4em;margin-top:8px}
.mx-fine{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint,#4a4e55);margin-top:10px}
.mx-keys{font-size:10px;color:var(--mx-dim);margin-top:6px}
@media (prefers-reduced-motion:reduce){.mx-pad{box-shadow:none!important;border-color:var(--mx-line)!important}}
`;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hz = (stem, x) => { const [a, b] = FREQ[stem]; return a * Math.pow(b / a, clamp(x, 0, 1)); };

function distCurve(amount) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); }
  return c;
}

export function createMix(container, opts = {}) {
  if (!document.getElementById('mx-style')) {
    const s = document.createElement('style'); s.id = 'mx-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let bpm = clamp(opts.bpm || 142, 138, 150);
  const beatCbs = new Set(); if (opts.onBeat) beatCbs.add(opts.onBeat);

  // ---- UI ----
  const uid = 'mx' + Math.random().toString(36).slice(2, 7);
  const root = document.createElement('section'); root.className = 'mx'; root.setAttribute('aria-label', 'Mix your set');
  root.innerHTML = `
  <div class="mx-head"><h3 class="mx-title">Mix your set</h3>
   <label class="mx-bpm" for="${uid}-bpm"><span class="mx-bpmv">${bpm} BPM</span><input id="${uid}-bpm" type="range" min="138" max="150" step="1" value="${bpm}" aria-label="Tempo"></label></div>
  <div class="mx-pad" role="group" aria-label="Mix pad">
   ${STEMS.map((s) => `<div class="mx-zone" data-stem="${s}" tabindex="0" role="slider" aria-label="${LABEL[s]}. Up and down set level, left and right set filter."
     aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
     <span class="mx-zname">${LABEL[s]}</span><div class="mx-fill"></div><div class="mx-hair mx-hv"></div><div class="mx-hair mx-hh"></div>
     <div class="mx-puck"></div><div class="mx-meter"><i></i></div><div class="mx-read"></div></div>`).join('')}
  </div>
  <div class="mx-mutes">${STEMS.map((s) => `<button type="button" data-mute="${s}" aria-pressed="false">Mute ${LABEL[s].toLowerCase()}</button>`).join('')}</div>
  <div class="mx-actions">
   <button type="button" class="mx-main" data-act="start">Start set</button>
   <button type="button" data-act="rec" disabled>Record 15 s</button>
   <span class="mx-count" aria-live="off"></span>
  </div>
  <p class="mx-keys">Keys: Tab to a stem, arrows move level and filter, M mutes.</p>
  <div class="mx-msg" role="status" aria-live="polite">Sound is off. Press Start set.</div>
  <div class="mx-rec"><audio controls></audio><a download="surge-set.webm">Download recording</a></div>
  <p class="mx-fine">Mockup. Synthesized in your browser. Recordings stay on your device.</p>`;
  container.appendChild(root);
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)];
  const startBtn = $('[data-act=start]'), recBtn = $('[data-act=rec]'), countEl = $('.mx-count'), msg = $('.mx-msg');
  const recBox = $('.mx-rec'), audioEl = $('.mx-rec audio'), dlLink = $('.mx-rec a'), pad = $('.mx-pad');

  const st = {};
  for (const s of STEMS) st[s] = { level: DEFAULT[s].level, x: DEFAULT[s].x, muted: false, zone: $(`.mx-zone[data-stem=${s}]`), muteBtn: $(`[data-mute=${s}]`) };

  // ---- audio graph (built lazily on Start) ----
  let ctx = null, master, comp, dest, stemNodes = {}, noiseBuf, kickDist, timer = null, playing = false;
  let nextT = 0, step = 0, lastKickAt = -10, lastKickEnv = 0, recInfo = null, lastRecording = null;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = MASTER_CAP * 0.85;
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 20; comp.attack.value = 0.003; comp.release.value = 0.12;
    const lim = ctx.createGain(); lim.gain.value = 0.89;            // ceiling about -1 dBFS
    master.connect(comp); comp.connect(lim); lim.connect(ctx.destination);
    dest = ctx.createMediaStreamDestination(); lim.connect(dest);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    kickDist = distCurve(4);
    for (const s of STEMS) {
      const input = ctx.createGain();      // sidechain duck (bass only) lives here
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = s === 'bass' ? 3 : 0.8;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const an = ctx.createAnalyser(); an.fftSize = 256;
      input.connect(filter); filter.connect(gain); gain.connect(master); gain.connect(an);
      stemNodes[s] = { input, filter, gain, an, buf: new Uint8Array(an.fftSize) };
    }
    for (const s of STEMS) applyStem(s, true);
  }

  function applyStem(s, instant) {
    if (!ctx) return;
    const n = stemNodes[s], v = st[s], t = ctx.currentTime;
    const g = v.muted ? 0 : Math.pow(v.level, 1.6) * 0.9;   // taper so mid positions are usable
    v.targetGain = g; v.targetHz = hz(s, v.x);
    if (instant) { n.gain.gain.value = g; n.filter.frequency.value = v.targetHz; }
    else { n.gain.gain.setTargetAtTime(g, t, 0.02); n.filter.frequency.setTargetAtTime(v.targetHz, t, 0.03); }
  }

  // ---- voices ----
  function kick(t) {
    const n = stemNodes.kick, o = ctx.createOscillator(), g = ctx.createGain(), ws = ctx.createWaveShaper();
    ws.curve = kickDist; ws.oversample = '2x';
    o.type = 'sine'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09); o.frequency.exponentialRampToValueAtTime(38, t + 0.32);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.0, t + 0.003); g.gain.exponentialRampToValueAtTime(0.5, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(ws); ws.connect(g); g.connect(n.input); o.start(t); o.stop(t + 0.4);
    // click transient
    const c = ctx.createBufferSource(), cg = ctx.createGain(), cf = ctx.createBiquadFilter(); c.buffer = noiseBuf; cf.type = 'bandpass'; cf.frequency.value = 3000;
    cg.gain.setValueAtTime(0.25, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012); c.connect(cf); cf.connect(cg); cg.connect(n.input); c.start(t, 0, 0.02);
    // sidechain: duck the bass
    const bg = stemNodes.bass.input.gain; bg.cancelScheduledValues(t); bg.setValueAtTime(0.15, t); bg.linearRampToValueAtTime(1, t + 0.17);
  }
  const bassNotes = [49, 49, 49, 58.27, 49, 49, 65.41, 49];   // G1 line, minor feel
  function bass(t, i) {
    const n = stemNodes.bass, f = bassNotes[i % bassNotes.length];
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = f; o2.frequency.value = f / 2;
    lp.type = 'lowpass'; lp.Q.value = 6; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(140, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(n.input); o.start(t); o2.start(t); o.stop(t + 0.17); o2.stop(t + 0.17);
  }
  function noiseHit(t, { f = 8000, type = 'highpass', dur = 0.04, vol = 0.3, q = 0.7 }) {
    const n = stemNodes.perc, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(n.input); s.start(t, Math.random() * 0.5, dur + 0.02);
  }
  function perc(t, sIdx) {
    const q = sIdx % 16;
    if (q % 4 === 2) noiseHit(t, { f: 7000, dur: 0.16, vol: 0.32 });          // open hat, off-beat
    else if (q % 2 === 1) noiseHit(t, { f: 9500, dur: 0.03, vol: 0.12 });     // ghost 16ths
    if (q === 4 || q === 12) { noiseHit(t, { f: 1500, type: 'bandpass', dur: 0.11, vol: 0.55, q: 1.2 }); noiseHit(t + 0.012, { f: 1800, type: 'bandpass', dur: 0.09, vol: 0.4, q: 1.2 }); }  // clap
    if (q === 6 || q === 14) { // ride ping
      const n = stemNodes.perc, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 5200;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6200; bp.Q.value = 2;
      g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(bp); bp.connect(g); g.connect(n.input); o.start(t); o.stop(t + 0.24);
    }
  }

  function emitBeat(t) {
    const env = st.kick.muted ? 0 : clamp(Math.pow(st.kick.level, 1.2), 0, 1);
    setTimeout(() => {
      lastKickAt = performance.now(); lastKickEnv = env;
      for (const cb of beatCbs) { try { cb(env); } catch (e) { console.error(e); } }
    }, Math.max(0, (t - ctx.currentTime) * 1000));
  }

  function tick() {
    const spb = 60 / bpm / 4;
    while (nextT < ctx.currentTime + 0.14) {
      const q = step % 16;
      if (q % 4 === 0) { kick(nextT); emitBeat(nextT); }
      if (q % 4 !== 0) bass(nextT, step);            // rolling 3-of-4 bass between kicks
      perc(nextT, step);
      nextT += spb; step++;
    }
  }

  // ---- control ----
  let starting = false;
  async function start() {
    if (playing || starting) return;
    starting = true;
    try {
      // host hook: runs before any sound (stop other audio, show a notice). Return false to cancel.
      if (opts.beforeStart && (await opts.beforeStart()) === false) return;
      if (!ctx) build();
      await ctx.resume();
    } finally { starting = false; }
    nextT = ctx.currentTime + 0.06; step = 0; timer = setInterval(tick, 25); playing = true;
    if (opts.onStart) opts.onStart();
    startBtn.textContent = 'Stop set'; startBtn.classList.remove('mx-main'); startBtn.setAttribute('aria-pressed', 'true'); recBtn.disabled = false;
    msg.textContent = 'Set running. Move across the pad.';
  }
  function stop() {
    if (!playing) return;
    if (recInfo) stopRec();
    clearInterval(timer); playing = false; ctx.suspend();
    startBtn.textContent = 'Start set'; startBtn.classList.add('mx-main'); startBtn.removeAttribute('aria-pressed'); recBtn.disabled = true;
    msg.textContent = 'Sound is off. Press Start set.';
    if (opts.onStop) opts.onStop();
  }
  function setBpm(v) {
    bpm = clamp(Math.round(+v) || 142, 138, 150);
    $('.mx-bpmv').textContent = bpm + ' BPM'; $(`#${uid}-bpm`).value = bpm; return bpm;
  }
  function onBeat(cb) { beatCbs.add(cb); return () => beatCbs.delete(cb); }

  // ---- recording ----
  function stopRec() {
    if (!recInfo) return; clearInterval(recInfo.iv); clearTimeout(recInfo.to);
    if (recInfo.mr.state !== 'inactive') recInfo.mr.stop();
  }
  function startRec() {
    if (!playing || recInfo) return;
    if (typeof MediaRecorder === 'undefined') { msg.textContent = 'Recording is not supported in this browser.'; return; }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    const mr = new MediaRecorder(dest.stream, type ? { mimeType: type, audioBitsPerSecond: 128000 } : undefined);
    const chunks = [], t0 = performance.now();
    recInfo = { mr, iv: 0, to: 0 };
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      const dur = (performance.now() - t0) / 1000, blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
      const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
      if (lastRecording && lastRecording.url) URL.revokeObjectURL(lastRecording.url);
      const url = URL.createObjectURL(blob);
      lastRecording = { blob, url, size: blob.size, type: blob.type, duration: dur };
      audioEl.src = url; dlLink.href = url; dlLink.download = `surge-set-${bpm}bpm.${ext}`;
      recBox.classList.add('is-on'); countEl.textContent = ''; recBtn.textContent = 'Record 15 s'; recBtn.disabled = !playing;
      msg.textContent = `Recorded ${dur.toFixed(1)} s. Saved only on this device.`;
      recInfo = null;
    };
    mr.start(250);
    recBtn.textContent = 'Recording'; recBtn.disabled = true;
    const tick = () => { const left = Math.max(0, REC_SECONDS - (performance.now() - t0) / 1000); countEl.textContent = Math.ceil(left) + ' s'; };
    tick(); recInfo.iv = setInterval(tick, 200); recInfo.to = setTimeout(stopRec, REC_SECONDS * 1000);
    msg.textContent = 'Recording 15 s. Keep mixing.';
  }

  // ---- pad interaction ----
  function paint(s) {
    const v = st[s], z = v.zone;
    z.querySelector('.mx-puck').style.left = (v.x * 100) + '%'; z.querySelector('.mx-puck').style.top = ((1 - v.level) * 100) + '%';
    z.querySelector('.mx-hv').style.left = (v.x * 100) + '%'; z.querySelector('.mx-hh').style.top = ((1 - v.level) * 100) + '%';
    z.querySelector('.mx-fill').style.height = (v.level * 100) + '%';
    const f = Math.round(hz(s, v.x)); z.querySelector('.mx-read').innerHTML = `LVL ${Math.round(v.level * 100)}<br>LP ${f >= 1000 ? (f / 1000).toFixed(1) + 'k' : f}`;
    z.setAttribute('aria-valuenow', Math.round(v.level * 100)); z.setAttribute('aria-valuetext', `level ${Math.round(v.level * 100)} percent, filter ${f} hertz${v.muted ? ', muted' : ''}`);
    z.classList.toggle('is-muted', v.muted); v.muteBtn.setAttribute('aria-pressed', v.muted);
  }
  function setStem(s, patch) { Object.assign(st[s], patch); st[s].level = clamp(st[s].level, 0, 1); st[s].x = clamp(st[s].x, 0, 1); paint(s); applyStem(s); }
  function fromPointer(e, s) {
    const r = st[s].zone.getBoundingClientRect();
    setStem(s, { x: (e.clientX - r.left) / r.width, level: 1 - (e.clientY - r.top) / r.height });
  }
  for (const s of STEMS) {
    const z = st[s].zone; let down = false;
    z.addEventListener('pointerdown', (e) => { down = true; z.setPointerCapture(e.pointerId); fromPointer(e, s); });
    z.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || down) fromPointer(e, s); });
    z.addEventListener('pointerup', () => { down = false; });
    z.addEventListener('pointercancel', () => { down = false; });
    z.addEventListener('keydown', (e) => {
      const k = e.key, big = e.shiftKey ? 0.15 : 0.05;
      if (k === 'ArrowUp') setStem(s, { level: st[s].level + big });
      else if (k === 'ArrowDown') setStem(s, { level: st[s].level - big });
      else if (k === 'ArrowRight') setStem(s, { x: st[s].x + big });
      else if (k === 'ArrowLeft') setStem(s, { x: st[s].x - big });
      else if (k === 'm' || k === 'M') setStem(s, { muted: !st[s].muted });
      else if (k === 'Home') setStem(s, { level: 0 }); else if (k === 'End') setStem(s, { level: 1 });
      else return;
      e.preventDefault();
    });
    st[s].muteBtn.addEventListener('click', () => setStem(s, { muted: !st[s].muted }));
    paint(s);
  }
  startBtn.addEventListener('click', () => (playing ? stop() : start()));
  recBtn.addEventListener('click', startRec);
  $(`#${uid}-bpm`).addEventListener('input', (e) => setBpm(e.target.value));

  // ---- meters + kick outline (small, never full-screen; <=2.5 flashes/s at 150 BPM; none if reduced motion) ----
  let raf = 0;
  (function frame() {
    raf = requestAnimationFrame(frame);
    if (ctx && playing) for (const s of STEMS) {
      const n = stemNodes[s]; n.an.getByteTimeDomainData(n.buf); let pk = 0; for (let i = 0; i < n.buf.length; i++) pk = Math.max(pk, Math.abs(n.buf[i] - 128));
      st[s].zone.querySelector('.mx-meter i').style.height = Math.min(100, (pk / 128) * 110) + '%';
    }
    const env = reduce ? 0 : Math.exp(-(performance.now() - lastKickAt) / 90) * lastKickEnv;
    root.style.setProperty('--kick', env.toFixed(3));
  })();

  function state() {
    const out = { playing, bpm, ctxState: ctx ? ctx.state : 'none', masterGain: master ? master.gain.value : 0, masterCap: MASTER_CAP, stems: {}, lastRecording: lastRecording && { size: lastRecording.size, type: lastRecording.type, duration: lastRecording.duration } };
    for (const s of STEMS) { const v = st[s]; out.stems[s] = { level: v.level, x: v.x, muted: v.muted, targetGain: v.targetGain, gain: ctx ? stemNodes[s].gain.gain.value : 0, filterHz: ctx ? stemNodes[s].filter.frequency.value : hz(s, v.x) }; }
    return out;
  }
  function destroy() { stop(); cancelAnimationFrame(raf); root.remove(); }

  const api = { start, stop, setBpm, onBeat, state, destroy, get lastRecording() { return lastRecording; } };
  if (opts.debug) window.__mix = api;
  return api;
}
