// SURGE DJ - PRO panel: Camelot wheel + next-track suggestions, stem mute/solo, auto-mix, set recorder.
// All logic lives in suggest-core / automix-core / set-recorder-core (tested in node); this file is only the page.
import { PANEL_CSS } from './library-ui.js';
import { resolveKey, suggestNext, wheelGeometry } from './suggest-core.js';
import { AutoMix, engineIO } from './automix-core.js';
import { SetRecorder, tracklistTxt, cueSheet, stamp } from './set-recorder-core.js';
import { STEM_KEYS } from './core.js';
import { GENRES } from './genres-core.js';
import { PRO_PANEL_IDS } from './pro-ids.js';

const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
const KEYS = Array.from({ length: 12 }, (_, i) => [`${i + 1}A`, `${i + 1}B`]).flat();
const OVERRIDES = 'surge-dj-keys';
const loadOverrides = () => { try { return JSON.parse(localStorage.getItem(OVERRIDES)) || {}; } catch { return {}; } };

const CSS = `${PANEL_CSS}
.lb.pro{width:min(520px,calc(100vw - 16px));left:8px;right:auto}
.lb.pro .deckrow{border-top:1px solid #ebe8e11f;padding-top:6px;display:grid;gap:6px}
.lb.pro .badge{display:inline-block;padding:0 6px;border:1px solid #ebe8e133;color:#ebe8e1}
.lb.pro .badge.est{border-color:#ffb000;color:#ffb000}.lb.pro .badge.unsure{border-color:#e3141f;color:#e3141f}
.lb.pro .stemrow{flex-wrap:nowrap;gap:3px}.lb.pro .stem{flex:1 1 0;min-width:0;padding:0 2px;font-size:9px}.lb.pro .stem[aria-pressed=true]{background:#e3141f;color:#07070a}.lb.pro .stem.solo[aria-pressed=true]{background:#ebe8e1;color:#07070a}
.lb.pro svg.wheel{width:100%;max-width:260px;height:auto;display:block;margin:0 auto;background:#000;border:1px solid #ebe8e11f}
.lb.pro svg.wheel text{font:9px ui-monospace,Consolas,monospace;fill:#8d93a1;text-anchor:middle;dominant-baseline:central}
.lb.pro svg.wheel .cur circle{fill:#e3141f}.lb.pro svg.wheel .cur text{fill:#07070a;font-weight:700}
.lb.pro svg.wheel .ok circle{fill:#ebe8e1}.lb.pro svg.wheel .ok text{fill:#07070a}
.lb.pro svg.wheel circle{fill:#0b0b10;stroke:#ebe8e133}
.lb.pro .tl li{grid-template-columns:2.4em 4.5em 1fr}.lb.pro .tl li .t,.lb.pro .tl li .m{grid-column:auto;grid-row:auto}
.lb.pro input[type=number]{background:#07070a;color:inherit;border:1px solid #ebe8e133;min-height:44px;padding:0 8px;width:100%}
.lb.pro .sug li .b button{min-height:36px;font-size:10px}
`;

export function createProPanel({ dj, say = () => {} }) {
  if (!document.getElementById('pro-css')) document.head.append(h('style', { id: 'pro-css', textContent: CSS }));
  const root = h('aside', { className: 'lb pro', hidden: true });
  const coarse = matchMedia('(pointer: coarse)').matches;
  let overrides = loadOverrides(), am = null, amOff = null, rec = null, lastRec = null, recTimer = 0;

  const entryOf = (d) => dj.library.find((t) => t.name === d?.name);
  const lookup = (name) => { const t = dj.library.find((x) => x.name === name); return t ? { key: resolveKey(t).camelot, source: t.source || t.genre && 'engine' || (t.id !== undefined ? 'rekordbox' : 'file') } : {}; };

  // ---------- header
  root.append(h('div', { className: 'row' }, h('h2', { textContent: 'MIX TOOLS: KEYS, STEMS, AUTO-MIX, SET', style: 'flex:1' }), h('button', { type: 'button', textContent: 'CLOSE', onclick: () => api.close() })));

  // ---------- KEYS
  const keysBox = h('div', { className: 'deckrow' }), wheelHost = h('div'), sugList = h('ul', { className: 'sug' }), sugNote = h('p');
  root.append(h('h3', { textContent: 'KEYS (CAMELOT)' }), keysBox, wheelHost, sugNote, sugList);
  const keyRows = [1, 2].map((n) => {
    const name = h('span'), badge = h('span', { className: 'badge' }), sel = h('select');
    sel.setAttribute('aria-label', `Set the key of deck ${n} by hand`);
    sel.append(h('option', { value: '', textContent: 'key: automatic' }), ...KEYS.map((k) => h('option', { value: k, textContent: k })));
    sel.onchange = () => setManual(n, sel.value);
    keysBox.append(h('div', { className: 'row' }, h('b', { textContent: `DECK ${n}` }), name, badge, sel));
    return { name, badge, sel };
  });
  function setManual(n, value) {
    const e = entryOf(dj.state?.decks[n - 1]); if (!e) return;
    if (value) overrides[e.name] = value; else delete overrides[e.name];
    try { localStorage.setItem(OVERRIDES, JSON.stringify(overrides)); } catch { /* private mode: lasts this session */ }
    e.manualKey = value || undefined; const rk = resolveKey(e); e.key = rk.trusted ? rk.camelot : ''; e.keyLabel = rk.label; e.keySource = rk.source;
    dj.node?.port.postMessage({ t: 'setKey', index: dj.library.indexOf(e), key: e.key, manualKey: e.manualKey });
    say(value ? `DECK ${n} KEY SET TO ${value} BY YOU` : 'KEY BACK TO AUTOMATIC'); paintKeys(true);
  }
  function drawWheel(current) {
    const g = wheelGeometry(current);
    const s = svg('svg', { class: 'wheel', viewBox: '-130 -130 260 260', role: 'img', 'aria-label': current ? `Camelot wheel, ${current} selected` : 'Camelot wheel, no key' });
    for (const k of g.slots) {
      const r = k.minor ? 62 : 100, x = Math.sin(k.angle * Math.PI / 180) * r, y = -Math.cos(k.angle * Math.PI / 180) * r;
      s.append(svg('g', { class: k.state === 'current' ? 'cur' : k.state === 'compatible' ? 'ok' : '' }, svg('circle', { cx: x, cy: y, r: 15 }), svg('text', { x, y }, k.camelot)));
    }
    wheelHost.replaceChildren(s);
  }
  let keysSig = '';
  function paintKeys(force) {
    const st = dj.state; if (!st) return;
    const lead = st.decks.find((d) => d.n === st.master && d.name) || st.decks.find((d) => d.name);
    const sig = JSON.stringify([st.decks.map((d) => d.name), st.master, dj.library.length, Object.keys(overrides).length, force && Math.random()]);
    if (sig === keysSig) return; keysSig = sig;
    st.decks.forEach((d, i) => {
      const e = entryOf(d), r = keyRows[i];
      r.name.textContent = d.name ? `${d.name}  ${Math.round(d.bpm)} BPM` : '(empty)';
      const k = e ? resolveKey(e) : { camelot: null, source: 'none', label: 'no key' };
      r.badge.textContent = k.camelot ? `${k.camelot}${k.source === 'estimate' ? ' ~' : k.source === 'unsure' ? ' ?' : ''}  ${k.label.replace(/^\S+\s/, '')}` : 'no key';
      r.badge.className = `badge ${k.source === 'estimate' ? 'est' : k.source === 'unsure' ? 'unsure' : ''}`;
      r.sel.value = e?.manualKey || ''; r.sel.disabled = !e;
    });
    const le = lead && entryOf(lead), k = le ? resolveKey(le) : null;
    drawWheel(k?.camelot ?? null);
    sugList.replaceChildren();
    if (!le) { sugNote.textContent = 'Load a track to get next-track suggestions.'; return; }
    const s = suggestNext(le, dj.library.filter((t) => t !== le));
    sugNote.textContent = s.mode === 'key' ? `Fits ${k.camelot}, key ${k.label.replace(/^\S+\s/, '')}, at a mixable tempo.${s.skippedNoKey ? ` ${s.skippedNoKey} track(s) skipped: no reliable key.` : ''}` : s.reason;
    if (!s.items.length) sugNote.textContent += ' Nothing else fits yet: add more tracks.';
    const free = lead.n === 1 ? 2 : 1;
    for (const it of s.items.slice(0, 6)) {
      const idx = dj.library.indexOf(it.ref);
      sugList.append(h('li', {}, h('span', { className: 't', textContent: it.name }),
        h('span', { className: 'm', textContent: `${Math.round(it.bpm)} BPM  ${it.camelot ?? 'no key'}${it.relation ? '  ' + it.relation : ''}${it.octave ? '  (half/double time)' : ''}` }),
        h('span', { className: 'b' }, h('button', { type: 'button', textContent: `LOAD D${free}`, onclick: () => { dj.loadToDeck(free, idx); say(`${it.name.toUpperCase().slice(0, 36)} ON DECK ${free}`); } }))));
    }
  }

  // ---------- STEMS
  const stemBox = h('div', { className: 'deckrow' }), stemNote = h('p'), stemBtns = [1, 2].map((n) => {
    const row = h('div', { className: 'row stemrow' }, h('b', { textContent: `D${n}`, style: 'width:2em;flex:none' }));
    const mute = {}, solo = {};
    for (const k of STEM_KEYS) {
      mute[k] = h('button', { type: 'button', className: 'stem', textContent: k.toUpperCase() });
      mute[k].setAttribute('aria-pressed', 'false'); mute[k].setAttribute('aria-label', `Mute ${k} on deck ${n}`);
      mute[k].onclick = () => { dj.press(`d${n}.stem_${k}`); dj.release(`d${n}.stem_${k}`); };
      solo[k] = h('button', { type: 'button', className: 'stem solo', textContent: 'S', title: `Solo ${k}` }); solo[k].style.flex = '0 0 30px';
      solo[k].setAttribute('aria-pressed', 'false'); solo[k].setAttribute('aria-label', `Solo ${k} on deck ${n}`);
      solo[k].onclick = () => { dj.press(`d${n}.shift`); dj.press(`d${n}.stem_${k}`); dj.release(`d${n}.stem_${k}`); dj.release(`d${n}.shift`); };
      row.append(mute[k], solo[k]);
    }
    stemBox.append(row); return { mute, solo, row };
  });
  const genreSel = h('select'), seedIn = h('input', { type: 'number', min: 1, max: 999, value: 7, ariaLabel: 'Track number' }), addBtn = h('button', { type: 'button', className: 'go', textContent: coarse ? 'STEMS NEED A LAPTOP' : 'ADD ENGINE TRACK WITH STEMS', disabled: coarse });
  genreSel.setAttribute('aria-label', 'Genre'); seedIn.setAttribute('aria-label', 'Track number');
  genreSel.append(...GENRES.map((g) => h('option', { value: g, textContent: g.toUpperCase() })));
  addBtn.onclick = async () => {
    addBtn.disabled = true; say('RENDERING ENGINE TRACK WITH STEMS...', 0);
    try { const i = await dj.addGenreTrack(genreSel.value, +seedIn.value || 1, { stems: true, onProgress: (p) => say(`RENDERING ${Math.round(p * 100)}%`, 0) }); say(`READY: ${dj.library[i].name}`); keysSig = ''; paintKeys(); } catch (e) { console.warn(e); say('COULD NOT RENDER THE TRACK'); }
    addBtn.disabled = coarse;
  };
  const padBtns = [1, 2].map((n) => { const b = h('button', { type: 'button', textContent: `D${n} PADS = STEMS`, onclick: () => { dj.press(`d${n}.pm_stems`); dj.release(`d${n}.pm_stems`); } }); b.setAttribute('aria-label', `Put the performance pads of deck ${n} in stems mode`); return b; });
  root.append(h('h3', { textContent: 'STEMS (SURGE ENGINE TRACKS)' }), stemBox, stemNote,
    h('div', { className: 'row' }, ...padBtns),
    h('div', { className: 'row' }, genreSel, h('label', {}, 'No.', seedIn), addBtn),
    h('p', { textContent: 'Pads: in STEMS pad mode pads 1-4 mute, 5-8 solo. Your own files have no stems: this console does not split songs.' }));
  function paintStems() {
    const st = dj.state; if (!st) return; let any = false;
    st.decks.forEach((d, i) => {
      const s = d.stems; const b = stemBtns[i]; if (s?.available) any = true;
      for (const k of STEM_KEYS) { b.mute[k].disabled = b.solo[k].disabled = !s?.available; b.mute[k].setAttribute('aria-pressed', String(!!s?.mute[k])); b.solo[k].setAttribute('aria-pressed', String(!!s?.solo[k])); }
    });
    stemNote.textContent = any ? 'MUTE drops a part; S solos it (press S on several to hear a few together).' : 'No stems on these decks. Add an engine track below (about 160 MB of memory each).';
  }

  // ---------- AUTO-MIX
  const barsSel = h('select'), smart = h('input', { type: 'checkbox' }), amGo = h('button', { type: 'button', className: 'go', textContent: 'START AUTO-MIX' }), amBar = h('progress', { max: 1, value: 0 }), amNote = h('p', { role: 'status' });
  barsSel.setAttribute('aria-label', 'Blend length'); barsSel.append(h('option', { value: 16, textContent: '16 bars' }), h('option', { value: 32, textContent: '32 bars' }));
  smart.setAttribute('aria-label', 'Smart fader');
  const phaseText = { idle: '', arming: 'Choosing the next track...', waiting: 'Next track ready. Waiting for the blend point.', mixing: 'Blending...', manual: 'You have the controls. Auto-mix has let go.', finished: 'Auto-mix finished.' };
  let nextNote = '';
  amGo.onclick = () => {
    if (am?.active) { am.abort(); paintAm(); return; }
    am?.dispose(); am = new AutoMix(engineIO(dj), { bars: +barsSel.value, smartFader: smart.checked });
    am.on((e) => { if (e.type === 'next') nextNote = `Next: ${e.name} (${e.reason})`; if (e.type === 'handover') say(e.id ? 'YOU HAVE THE CONTROLS' : 'AUTO-MIX STOPPED'); paintAm(); });
    if (dj.state && !dj.state.decks.some((d) => d.playing) && !dj.library.length) { say('LOAD OR ADD TRACKS FIRST'); return; }
    am.start(); paintAm();
  };
  function paintAm() {
    const on = !!am?.active; amGo.textContent = on ? 'STOP AUTO-MIX' : 'START AUTO-MIX'; amBar.hidden = am?.phase !== 'mixing'; amBar.value = am?.progress || 0;
    amNote.textContent = `${phaseText[am?.phase || 'idle']} ${nextNote}`.trim();
  }
  dj.on('state', () => { if (am?.active) { am.tick(); paintAm(); } });
  root.append(h('h3', { textContent: 'AUTO-MIX' }),
    h('div', { className: 'row' }, h('label', {}, 'Blend', barsSel), h('label', { style: 'flex-direction:row;align-items:center;gap:6px' }, smart, 'SMART FADER'), amGo), amBar, amNote,
    h('p', { textContent: 'Picks a key-compatible track, syncs it, blends with a bass swap in the middle. Touch any control and it lets go at once.' }));

  // ---------- SET RECORDER
  const recGo = h('button', { type: 'button', className: 'go', textContent: 'REC SET' }), markBtn = h('button', { type: 'button', textContent: 'TRACK MARK', disabled: true }), recNote = h('p', { role: 'status' });
  const tlList = h('ul', { className: 'tl' }), saveRow = h('div', { className: 'row', hidden: true });
  const dl = (name, parts, type) => { const a = h('a', { href: URL.createObjectURL(new Blob(parts, { type })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); };
  const base = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return `surge-set-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
  recGo.onclick = () => {
    if (rec?.on) { stopRec(); return; }
    rec = new SetRecorder({ sr: dj.ctx.sampleRate, lookup }); rec.start(); dj.setPcmTap(true); lastRec = null; saveRow.hidden = true;
    recGo.textContent = 'STOP + SAVE'; markBtn.disabled = false; say('SET RECORDING (kept in memory, up to 60 min)'); recTimer = setInterval(paintRec, 500);
  };
  markBtn.onclick = () => { rec?.mark(); say('TRACK MARK ADDED'); };
  function stopRec() {
    dj.setPcmTap(false); clearInterval(recTimer); const out = rec.stop(); lastRec = out; rec = null;
    recGo.textContent = 'REC SET'; markBtn.disabled = true; paintRec(); if (!out.frames) return;
    const nm = base(); saveRow.replaceChildren(h('button', { type: 'button', textContent: 'WAV', onclick: () => dl(`${nm}.wav`, out.wavParts, 'audio/wav') }), h('button', { type: 'button', textContent: 'TRACKLIST .TXT', onclick: () => dl(`${nm}.txt`, [tracklistTxt(out.tracklist, { title: nm })], 'text/plain') }), h('button', { type: 'button', textContent: 'CUE SHEET', onclick: () => dl(`${nm}.cue`, [cueSheet(out.tracklist, `${nm}.wav`, { title: nm })], 'text/plain') })); saveRow.hidden = false;
    api.lastRecording = out;
  }
  dj.on('pcm', (d) => rec?.push(d.L, d.R));
  dj.on('state', (s) => { if (rec?.on) rec.observe(s); });
  dj.on('trackmark', () => rec?.on && rec.mark());
  function paintRec() {
    const o = rec?.on ? { seconds: rec.seconds, list: rec.entries.filter((e) => e.solid >= 20), excl: rec.excludedFrames / rec.sr, trunc: rec.truncated } : lastRec ? { seconds: lastRec.seconds, list: lastRec.tracklist, excl: lastRec.excludedSeconds, trunc: lastRec.truncated } : null;
    if (!o) { recNote.textContent = 'Records everything the master bus plays, as 16-bit WAV, with a tracklist (TXT + CUE). Stays on this device.'; tlList.replaceChildren(); return; }
    recNote.textContent = `${rec?.on ? 'REC' : 'SAVED'} ${stamp(o.seconds)}  ~${Math.round(o.seconds * (dj.ctx?.sampleRate || 44100) * 4 / 1048576)} MB${o.trunc ? '  (60 min limit reached)' : ''}${o.excl > 0 ? `  Audius audio left out: ${Math.round(o.excl)} s` : ''}`;
    tlList.replaceChildren(...o.list.map((t, i) => h('li', {}, h('span', { textContent: String(i + 1).padStart(2, '0') }), h('span', { textContent: stamp(t.start) }), h('span', { className: 't', textContent: `${t.name}${t.excluded ? '  (Audius, not recorded)' : ''}` }))));
  }
  root.append(h('h3', { textContent: 'SET RECORDER' }), h('div', { className: 'row' }, recGo, markBtn), recNote, tlList, saveRow);
  paintRec();

  dj.on('state', () => { if (!root.hidden) { paintKeys(); paintStems(); } });
  const api = {
    root, lastRecording: null, get automix() { return am; }, get recorder() { return rec; },
    openPanel() { root.hidden = false; keysSig = ''; paintKeys(); paintStems(); paintAm(); root.querySelector('button')?.focus(); },
    close() { root.hidden = true; }, toggle() { if (root.hidden) api.openPanel(); else api.close(); },
  };
  document.body.append(root);
  api.ids = PRO_PANEL_IDS; // every console id this panel can press (the browser test clicks every button and compares)
  return api;
}
