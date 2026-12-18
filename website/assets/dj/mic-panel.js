// SURGE DJ - MIC / LINE IN panel. The audio input is opened ONLY when ENABLE is pressed, starts muted, and STOP gives the
// device back (every track ended). Level, EQ and talk-over run in the console's own mic section (worklet); echo is BEAT FX on
// the MIC channel. A howl watch mutes the mic if it starts to feed back.
import { DEFAULT_MIC, micErrorMessage, micControls, peakDb, FeedbackWatch } from './mic-core.js';
import { PANEL_CSS } from './library-ui.js';

const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function createMicPanel({ dj, say }) {
  if (!document.getElementById('lb-css')) document.head.append(h('style', { id: 'lb-css', textContent: PANEL_CSS }));
  const s = { ...DEFAULT_MIC };
  let stream = null, source = null, analyser = null, raf = 0, deviceId = '', watch = new FeedbackWatch(), time = null, spec = null, tripped = false;

  const note = h('p', { role: 'status' });
  const warn = h('p', { className: 'warn', role: 'alert' });
  const sel = h('select', { ariaLabel: 'Input device' });
  sel.setAttribute('aria-label', 'Input device');
  const enable = h('button', { type: 'button', className: 'go', textContent: 'ENABLE INPUT', onclick: () => open() });
  const stop = h('button', { type: 'button', textContent: 'STOP AND RELEASE', hidden: true, onclick: () => release('INPUT STOPPED: the device is free again.') });
  const toggle = (text, key, after) => { const b = h('button', { type: 'button', textContent: text, onclick: () => { s[key] = !s[key]; after?.(); paint(); push(key === 'echo' ? ['bfx.select', 'bfx.channel', 'bfx.onoff'] : ['mic.mode']); } }); b.setAttribute('aria-pressed', 'false'); return b; };
  const muteBtn = toggle('MUTED', 'muted', () => { if (!s.muted) { tripped = false; watch.reset(); warn.textContent = ''; } });
  const talkBtn = toggle('TALK OVER', 'talkover');
  const echoBtn = toggle('ECHO', 'echo');
  const range = (label, key, ids) => {
    const input = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: s[key], oninput: () => { s[key] = +input.value; push(ids); } });
    input.setAttribute('aria-label', label);
    return h('label', {}, label, input);
  };
  const meterBar = h('i'), meter = h('div', { className: 'meter' }, meterBar); meter.setAttribute('role', 'img'); meter.setAttribute('aria-label', 'Input level');
  const root = h('aside', { className: 'lb mic', hidden: true });
  root.setAttribute('aria-label', 'Mic and line input');
  root.append(
    h('div', { className: 'row' }, h('h2', { textContent: 'MIC / LINE IN', style: 'flex:1' }), h('button', { type: 'button', textContent: 'CLOSE', onclick: () => api.close() })),
    h('p', { textContent: 'The input is only opened when you press ENABLE, and it starts muted. Use headphones, or keep the mic away from the speakers.' }),
    h('label', {}, 'INPUT DEVICE', sel),
    h('div', { className: 'row' }, enable, stop), note, warn, meter,
    h('div', { className: 'row' }, muteBtn, talkBtn, echoBtn),
    h('div', { className: 'row' }, range('LEVEL', 'level', ['mic.level1', 'mic.level2']), range('HI', 'hi', ['mic.eq_hi']), range('LOW', 'lo', ['mic.eq_low'])),
    h('p', { textContent: 'ECHO uses BEAT FX on the MIC channel, so it shares that effect with the console. TALK OVER lowers the music while you speak.' }),
  );
  document.body.append(root);

  function paint() {
    muteBtn.setAttribute('aria-pressed', String(s.muted)); muteBtn.textContent = s.muted ? 'MUTED (TAP TO SPEAK)' : 'LIVE (TAP TO MUTE)';
    talkBtn.setAttribute('aria-pressed', String(s.talkover)); echoBtn.setAttribute('aria-pressed', String(s.echo));
    stop.hidden = !stream; enable.textContent = stream ? 'SWITCH INPUT' : 'ENABLE INPUT';
    if (!tripped) warn.textContent = stream && !s.muted ? 'LIVE: use headphones, or keep the mic away from the speakers.' : '';
  }
  /** Send the panel settings to the console. keys limits it (the BEAT FX ids are only sent when echo changes). */
  function push(keys) { if (!dj.node) return; for (const [id, v] of micControls(s)) if (!keys || keys.includes(id)) dj.set(id, v); }

  async function devices() {
    try {
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
      sel.replaceChildren(...all.map((d, i) => h('option', { value: d.deviceId, textContent: d.label || `Input ${i + 1}` })));
      sel.value = deviceId || stream?.getAudioTracks()[0]?.getSettings().deviceId || all[0]?.deviceId || '';
    } catch (e) { console.warn(e); }
  }

  async function open() {
    if (!dj.ctx) { note.textContent = 'Press ENTER THE BOOTH first, then enable the input.'; return false; }
    release(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no getUserMedia'), { name: 'NotSupportedError' });
      const want = sel.value || deviceId;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { ...(want ? { deviceId: { exact: want } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      stream = null; note.textContent = micErrorMessage(e); warn.textContent = ''; say?.('MIC: ' + micErrorMessage(e).split('.')[0].toUpperCase()); paint(); return false;
    }
    deviceId = stream.getAudioTracks()[0]?.getSettings().deviceId || '';
    source = dj.ctx.createMediaStreamSource(stream);
    analyser = dj.ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.3;
    time = new Float32Array(analyser.fftSize); spec = new Uint8Array(analyser.frequencyBinCount);
    source.connect(dj.node); source.connect(analyser);
    s.muted = true; tripped = false; watch.reset(); push(['mic.mode', 'mic.level1', 'mic.level2', 'mic.eq_hi', 'mic.eq_low']); // starts muted: mic.mode 0 reaches the console before any sound
    note.textContent = `Input open${stream.getAudioTracks()[0]?.label ? ': ' + stream.getAudioTracks()[0].label : ''}. It is muted: press the MUTED button to speak.`;
    await devices(); paint(); loop();
    stream.getAudioTracks()[0]?.addEventListener('ended', () => release('The input was unplugged or taken by another app.'));
    return true;
  }

  function release(msg) {
    cancelAnimationFrame(raf); raf = 0;
    if (stream) for (const t of stream.getTracks()) t.stop();
    try { source?.disconnect(); } catch { /* already gone */ }
    stream = source = analyser = null; s.muted = true; s.echo = false; s.talkover = false;
    if (dj.node) push(['mic.mode', 'bfx.onoff']);
    meterBar.style.width = '0'; if (msg !== null) { note.textContent = msg; warn.textContent = ''; tripped = false; paint(); }
  }

  function loop() {
    if (!analyser) return;
    analyser.getFloatTimeDomainData(time); analyser.getByteFrequencyData(spec);
    const db = peakDb(time), frac = Math.max(0, Math.min(1, (db + 60) / 60));
    meterBar.style.width = `${Math.round(frac * 100)}%`; meterBar.classList.toggle('hot', db > -3);
    if (!s.muted && watch.push(spec) && !tripped) {
      tripped = true; s.muted = true; push(['mic.mode']);
      warn.textContent = 'FEEDBACK: a howl was building, so the mic is muted. Use headphones or move the mic away from the speakers, then unmute.'; say?.('MIC MUTED - FEEDBACK'); paint();
    }
    raf = requestAnimationFrame(loop);
  }

  sel.addEventListener('change', () => { deviceId = sel.value; if (stream) open(); });
  navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (!root.hidden) devices(); });
  addEventListener('pagehide', () => release(null));
  paint();

  const api = {
    root, open, release, push,
    openPanel() { root.hidden = false; devices().catch(() => {}); root.querySelector('button')?.focus(); },
    close() { root.hidden = true; }, toggle() { if (root.hidden) api.openPanel(); else api.close(); },
    get state() { return { ...s, live: !!stream, trackStates: stream ? stream.getTracks().map((t) => t.readyState) : [], deviceId, tripped }; },
    get stream() { return stream; },
  };
  return api;
}
