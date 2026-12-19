// SURGE DJ - MY MUSIC panel: pick or drop a whole folder, analyse it (tempo, key, waveform) in a worker with progress and
// cancel, remember the analysis (and, where the browser allows, the folder handle) in IndexedDB, plus the SURGE CREW crate.
// Everything is read on this device. Nothing is uploaded.
import { LibraryStore, runScan, listAudio, fingerprint, permissionMessage, parseCrewManifest, isAudioName, pathOf } from './library-core.js';
import { idbKV } from './library-idb.js';

export const PANEL_CSS = `
.lb{position:fixed;z-index:60;right:8px;top:56px;width:min(460px,calc(100vw - 16px));max-height:calc(100% - 64px);overflow:auto;box-sizing:border-box;font:11px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.08em;color:#ebe8e1;background:#0b0b0f;border:1px solid #ebe8e133;padding:12px;display:flex;flex-direction:column;gap:10px}
.lb *{box-sizing:border-box;font:inherit;letter-spacing:inherit}
.lb[hidden],.lb [hidden]{display:none!important}
.lb h2{margin:0;font-weight:700;font-size:12px}
.lb h3{margin:6px 0 0;font-weight:700;font-size:11px;color:#e3141f}
.lb .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.lb button{min-height:44px;min-width:44px;background:#07070a;color:inherit;border:1px solid #ebe8e133;padding:0 12px;cursor:pointer}
.lb button.go{background:#e3141f;border-color:#e3141f;color:#07070a;font-weight:700}
.lb button:focus-visible{outline:2px solid #ebe8e1;outline-offset:2px}
.lb p{margin:0;color:#8d93a1;overflow-wrap:anywhere}
.lb p.warn{color:#ffb000}
.lb progress{width:100%;height:10px;accent-color:#e3141f}
.lb ul{list-style:none;margin:0;padding:0;border-top:1px solid #ebe8e11f}
.lb li{display:grid;grid-template-columns:1fr auto;gap:4px 8px;align-items:center;padding:6px 0;border-bottom:1px solid #ebe8e11f}
.lb li .t{min-width:0;overflow-wrap:anywhere;color:#ebe8e1}
.lb li .m{grid-column:1;color:#8d93a1}
.lb li .b{grid-column:2;grid-row:1 / span 2;display:flex;gap:4px}
.lb canvas{width:100%;height:22px;display:block;background:#000}
.lb label{display:flex;flex-direction:column;gap:2px;flex:none;min-width:0}
.lb .row label{flex:1 1 96px}
.lb select,.lb input[type=range]{width:100%;min-height:44px;background:#07070a;color:inherit;border:1px solid #ebe8e133}
.lb input[type=range]{accent-color:#e3141f;padding:0}
.lb button[aria-pressed=true]{background:#e3141f;border-color:#e3141f;color:#07070a}
.lb .meter{height:14px;background:#000;border:1px solid #ebe8e133;position:relative}
.lb .meter i{position:absolute;left:0;top:0;bottom:0;width:0;background:#35d07f}
.lb .meter i.hot{background:#e3141f}
@media (max-width:760px){.lb{left:8px;right:8px;width:auto}}
`;
const CSS = PANEL_CSS;
const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** A picked/dropped file or a walked handle, as one shape: {name,size,lastModified,webkitRelativePath,read()}. */
const fromFile = (f) => ({ name: f.name, size: f.size, lastModified: f.lastModified, webkitRelativePath: f.webkitRelativePath || f.name, read: async () => f });

async function walkHandle(dir, prefix = dir.name, out = [], depth = 0) {
  for await (const [name, handle] of dir.entries()) {
    if (name.startsWith('.')) continue;
    if (handle.kind === 'directory') { if (depth < 12) await walkHandle(handle, `${prefix}/${name}`, out, depth + 1); }
    else if (isAudioName(name)) { const f = await handle.getFile(); out.push({ name, size: f.size, lastModified: f.lastModified, webkitRelativePath: `${prefix}/${name}`, read: () => handle.getFile() }); }
  }
  return out;
}

/** Files of a drop, folders included (webkitGetAsEntry). */
export async function entriesFromDrop(dt) {
  const roots = [...(dt.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
  if (!roots.some((r) => r.isDirectory)) return [...dt.files].map(fromFile);
  const out = [];
  const readAll = (reader) => new Promise((res, rej) => { const all = []; const next = () => reader.readEntries((b) => (b.length ? (all.push(...b), next()) : res(all)), rej); next(); });
  const walk = async (entry, prefix, depth) => {
    if (entry.name.startsWith('.')) return;
    if (entry.isFile) { if (isAudioName(entry.name)) { const f = await new Promise((res, rej) => entry.file(res, rej)); out.push({ name: f.name, size: f.size, lastModified: f.lastModified, webkitRelativePath: `${prefix}${entry.name}`, read: async () => f }); } }
    else if (depth < 12) for (const c of await readAll(entry.createReader())) await walk(c, `${prefix}${entry.name}/`, depth + 1);
  };
  for (const r of roots) await walk(r, '', 0);
  return out;
}

function makeAnalyser() {
  let worker = null, seq = 0;
  return (audio, { signal, onProgress }) => new Promise((res, rej) => {
    const id = ++seq;
    const w = worker ||= new Worker(new URL('./analysis-worker.js', import.meta.url), { type: 'module' });
    const stop = () => { w.terminate(); if (worker === w) worker = null; rej(new Error('cancelled')); }; // cancel = the worker is simply dropped
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    w.onmessage = (e) => {
      if (e.data.id !== id) return;
      if ('progress' in e.data) return onProgress(e.data.progress);
      signal.removeEventListener('abort', stop);
      if (e.data.error) rej(new Error(e.data.error)); else res(e.data.result);
    };
    w.onerror = (e) => { signal.removeEventListener('abort', stop); if (worker === w) worker = null; rej(new Error(e.message || 'analysis worker failed')); };
    w.postMessage({ id, L: audio.L, R: audio.R, sr: audio.sr }, [audio.L.buffer, audio.R.buffer]);
  });
}

export function createLibraryUi({ dj, say, decorate, sync, kv = idbKV(), manifestUrl = new URL('./tracks/manifest.json', import.meta.url) }) {
  if (!document.getElementById('lb-css')) document.head.append(h('style', { id: 'lb-css', textContent: CSS }));
  const store = new LibraryStore(kv), analyse = makeAnalyser();
  const entries = new Map();            // path -> entry that can be read now
  const onDeck = new Map();             // fingerprint -> engine library index (a track is added once)
  let records = [], job = null, folderHandle = null, folderName = '', permission = 'none', lastScan = null, crew = { tracks: [], problems: [], empty: '', loaded: false };

  const folderInput = h('input', { type: 'file', multiple: true, hidden: true });
  const status = h('p', { role: 'status' });
  const warn = h('p', { className: 'warn', role: 'status' });
  const bar = h('progress', { max: 1, value: 0, hidden: true });
  const cancelBtn = h('button', { type: 'button', textContent: 'CANCEL SCAN', hidden: true, onclick: () => job?.cancel() });
  const allowBtn = h('button', { type: 'button', className: 'go', textContent: 'ALLOW', hidden: true, onclick: () => regrant() });
  const list = h('ul'), crewList = h('ul'), crewMsg = h('p');
  const pickBtn = h('button', { type: 'button', className: 'go', textContent: 'PICK A MUSIC FOLDER', onclick: () => pick() });
  const clearBtn = h('button', { type: 'button', textContent: 'FORGET THIS LIBRARY', onclick: () => forget() });
  const root = h('aside', { className: 'lb lib', hidden: true });
  root.setAttribute('aria-label', 'My music');
  root.append(
    h('div', { className: 'row' }, h('h2', { textContent: 'MY MUSIC', style: 'flex:1' }), h('button', { type: 'button', textContent: 'CLOSE', onclick: () => api.close() })),
    h('p', { textContent: 'Pick the folder your tracks are in, or drop it on the page. SURGE reads tempo, key and waveform on this device. Nothing is uploaded.' }),
    h('div', { className: 'row' }, pickBtn, allowBtn),
    folderInput, warn, bar, status, h('div', { className: 'row' }, cancelBtn), list, h('div', { className: 'row' }, clearBtn),
    h('h3', { textContent: 'SURGE CREW CRATE' }), crewMsg, crewList,
  );
  document.body.append(root);

  const key = (r) => (r.camelot ? `${r.camelot} ~` : '-'); // "~": a key from audio is an estimate
  function paintList() {
    const ro = records.slice().sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
    list.replaceChildren(...ro.map((r) => {
      const can = entries.has(r.path);
      const btn = (n) => h('button', { type: 'button', textContent: `DECK ${n}`, onclick: () => load(r, n) });
      const cv = h('canvas', { width: 300, height: 22 }); drawPeaks(cv, r.peaks);
      const li = h('li', {}, h('div', { className: 't', textContent: r.name }),
        h('div', { className: 'b' }, btn(1), btn(2)), h('div', { className: 'm', textContent: `${r.bpm ? r.bpm.toFixed(1) : '-'} BPM   KEY ${key(r)}   ${clock(r.seconds)}${can ? '' : '   (pick folder to load)'}` }));
      li.append(cv); cv.style.gridColumn = '1 / -1';
      return li;
    }));
    clearBtn.hidden = !records.length;
  }
  function drawPeaks(cv, peaks) {
    const g = cv.getContext('2d'), n = peaks?.length || 0; g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = '#e3141f';
    for (let x = 0; x < cv.width; x++) { const v = peaks[Math.floor(x / cv.width * n)] || 0, hh = Math.max(1, v * cv.height); g.fillRect(x, (cv.height - hh) / 2, 1, hh); }
  }
  function paintStatus() {
    // 'none' = nothing remembered, or this visit's files were just picked: nothing to warn about
    warn.textContent = permission === 'none' ? '' : permissionMessage(permission, folderName);
    allowBtn.hidden = permission !== 'prompt';
  }

  async function refresh() { records = await store.all(); paintList(); paintStatus(); }

  async function setEntries(list_) { entries.clear(); for (const e of list_) entries.set(pathOf(e), e); }

  async function scan(list_) {
    if (job) { say('A SCAN IS RUNNING - CANCEL IT FIRST'); return null; }
    const files = listAudio(list_);
    if (!files.length) { status.textContent = 'No audio files in that folder (looking for wav, mp3, flac, m4a, aac, ogg, aiff).'; return null; }
    setEntries(files);
    bar.hidden = cancelBtn.hidden = false; bar.value = 0; pickBtn.disabled = true;
    const t0 = performance.now();
    job = runScan({ files, store, decode: async (e) => dj.decode(await (await e.read()).arrayBuffer()), analyse,
      onProgress: (p) => { bar.value = (p.done + (p.fileFraction < 1 ? p.fileFraction : 0)) / Math.max(1, p.total); status.textContent = `${Math.min(p.index + 1, p.total)} / ${p.total}   ${p.file}${p.cached ? `   (${p.cached} from memory)` : ''}`; } });
    const r = await job.done; job = null; pickBtn.disabled = false; bar.hidden = cancelBtn.hidden = true;
    lastScan = { ...r, seconds: Math.round((performance.now() - t0) / 100) / 10 };
    status.textContent = `${r.cancelled ? 'CANCELLED.  ' : 'DONE.  '}${r.analysed} analysed, ${r.cached} from memory, ${r.failed.length} could not be read${r.failed.length ? ': ' + r.failed.map((f) => f.name).join(', ') : ''}.`;
    await refresh(); say(r.cancelled ? 'SCAN CANCELLED' : `${r.analysed + r.cached} TRACKS IN MY MUSIC`); return lastScan;
  }

  async function pick() {
    if (window.showDirectoryPicker) {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'read', id: 'surge-music' });
        folderHandle = dir; folderName = dir.name; permission = 'granted';
        try { await store.setFolder(dir); } catch (e) { console.warn('folder handle not stored', e); }
        return scan(await walkHandle(dir));
      } catch (e) { if (e.name !== 'AbortError') { console.warn(e); say('CANNOT OPEN THAT FOLDER'); } return null; }
    }
    folderInput.toggleAttribute('webkitdirectory', !matchMedia('(pointer: coarse)').matches);
    folderInput.click();
  }
  folderInput.addEventListener('change', () => { const f = [...folderInput.files].map(fromFile); folderInput.value = ''; folderName = ''; folderHandle = null; permission = 'none'; scan(f); });

  async function regrant() {
    if (!folderHandle) return;
    const state = await folderHandle.requestPermission({ mode: 'read' });
    if (state === 'granted') { setEntries(await walkHandle(folderHandle)); say('FOLDER READY'); }
    permission = state; paintList(); paintStatus();
  }

  async function restore() {
    await refresh();
    let h_ = null; try { h_ = await store.getFolder(); } catch (e) { console.warn(e); }
    if (!h_) { permission = records.length ? 'unsupported' : 'none'; paintStatus(); return; }
    folderHandle = h_; folderName = h_.name;
    try { permission = (await h_.queryPermission?.({ mode: 'read' })) || 'unsupported'; } catch { permission = 'unsupported'; }
    if (permission === 'granted') { try { setEntries(await walkHandle(h_)); } catch (e) { console.warn(e); permission = 'denied'; } }
    paintList(); paintStatus();
  }

  async function forget() {
    await store.clear(); entries.clear(); records = []; folderHandle = null; folderName = ''; permission = 'none'; onDeck.clear(); status.textContent = 'Library forgotten on this device.'; paintList(); paintStatus();
  }

  async function load(rec, deck) {
    if (!dj.node) return say('PRESS ENTER THE BOOTH FIRST');
    let idx = onDeck.get(rec.fp);
    if (idx === undefined) {
      const e = entries.get(rec.path);
      if (!e) {
        if (permission === 'prompt') { await regrant(); return load(rec, deck); }
        return say(permission === 'denied' ? 'FOLDER ACCESS WAS BLOCKED - PICK THE FOLDER AGAIN' : 'PICK THE FOLDER AGAIN TO LOAD THIS TRACK');
      }
      say(`READING ${rec.name.toUpperCase().slice(0, 40)}...`, 0);
      try {
        const audio = await dj.decode(await (await e.read()).arrayBuffer());
        idx = await dj.addTrack({ name: rec.name, bpm: rec.bpm || undefined, firstBeat: rec.firstBeat, keyEst: rec.camelot ? { camelot: rec.camelot, name: rec.key, confidence: rec.keyConfidence } : undefined, ...audio }); // an audio guess is keyEst, never key: suggest-core.js decides if it is trusted
        decorate(idx, rec.camelot); onDeck.set(rec.fp, idx);
      } catch (err) { console.warn(err); return say(`CANNOT READ ${rec.name.toUpperCase().slice(0, 40)}`); }
    }
    dj.loadToDeck(deck, idx); say(`${rec.name.toUpperCase().slice(0, 40)}  ON DECK ${deck}`); sync();
  }

  // ---- SURGE CREW crate: assets/dj/tracks/manifest.json, tracks load one at a time
  async function loadCrew() {
    let json = null;
    try { const r = await fetch(manifestUrl); if (r.ok) json = await r.json(); } catch (e) { console.warn('crew manifest', e); }
    crew = { ...parseCrewManifest(json), loaded: true };
    dj.crew = crew.tracks;
    crewMsg.textContent = crew.empty || `${crew.tracks.length} crew tracks. Rights notes come from the crew.`;
    crewMsg.className = crew.empty ? '' : '';
    crewList.replaceChildren(...crew.tracks.map((t) => h('li', {}, h('div', { className: 't', textContent: `${t.artist ? t.artist + ' - ' : ''}${t.title}` }),
      h('div', { className: 'b' }, ...[1, 2].map((n) => h('button', { type: 'button', textContent: `DECK ${n}`, onclick: () => loadCrewTrack(t, n) }))),
      h('div', { className: 'm', textContent: `${t.bpm ? t.bpm + ' BPM   ' : ''}${t.key ? 'KEY ' + t.key + '   ' : ''}RIGHTS: ${t.rights}` }))),
      ...crew.problems.map((p) => h('li', {}, h('div', { className: 't warn', textContent: `NOT SHOWN: ${p}`, style: 'color:#ffb000' }))));
    sync(); return crew;
  }
  async function loadCrewTrack(t, deck) {
    if (!dj.node) return say('PRESS ENTER THE BOOTH FIRST');
    say(`READING ${t.title.toUpperCase().slice(0, 40)}...`, 0);
    try {
      const r = await fetch(new URL(t.file, manifestUrl)); if (!r.ok) throw new Error(`${r.status}`);
      const audio = await dj.decode(await r.arrayBuffer());
      const idx = await dj.addTrack({ name: t.title, bpm: t.bpm, firstBeat: t.firstBeat, key: t.key, ...audio });
      decorate(idx, t.key); dj.loadToDeck(deck, idx); say(`${t.title.toUpperCase().slice(0, 40)}  ON DECK ${deck}`); sync();
    } catch (e) { console.warn(e); say(`CANNOT READ CREW TRACK ${t.title.toUpperCase().slice(0, 30)}`); }
  }

  const api = {
    root, scan, pick, load, forget, restore, loadCrew, refresh, entriesFromDrop, store,
    open() { root.hidden = false; if (!crew.loaded) loadCrew(); root.querySelector('button')?.focus(); },
    close() { root.hidden = true; },
    toggle() { if (root.hidden) api.open(); else api.close(); },
    get records() { return records; }, get lastScan() { return lastScan; }, get permission() { return permission; }, get busy() { return !!job; },
    get crew() { return crew; }, cancel: () => job?.cancel(),
  };
  restore();
  return api;
}
