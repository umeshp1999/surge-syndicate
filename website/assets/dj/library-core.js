// SURGE DJ own-music library (DOM-free: node tests and the page). Nothing here uploads anything.
//  - listAudio / fingerprint: which files of a picked or dropped folder are music, and "is this the same file as last time"
//  - LibraryStore over a tiny key-value interface (memoryKV here, IndexedDB in library-idb.js)
//  - runScan: decode + analyse every file one at a time with progress and cancel, reusing stored analysis
//  - parseCrewManifest: the SURGE CREW crate (tracks.json) with its empty state
import { bpmError } from './analysis-core.js';

const AUDIO = /\.(wav|mp3|m4a|mp4|aac|flac|ogg|opus|aif|aiff|webm)$/i;
export const isAudioName = (name) => AUDIO.test(String(name || ''));
export const pathOf = (file) => file.webkitRelativePath || file.relativePath || file.name;

/** Audio files only, hidden files and macOS resource forks skipped, in path order. */
export function listAudio(files) {
  return [...files]
    .filter((f) => isAudioName(f.name) && !pathOf(f).split('/').some((seg) => seg.startsWith('.')))
    .sort((a, b) => pathOf(a).localeCompare(pathOf(b), undefined, { numeric: true, sensitivity: 'base' }));
}

/** Same path, size and modified time = same file, so its stored analysis is still right. */
export const fingerprint = (file) => `${pathOf(file)}|${file.size}|${file.lastModified}`;

export function memoryKV() {
  const stores = new Map();
  const of = (s) => stores.get(s) || stores.set(s, new Map()).get(s);
  return {
    async get(s, k) { const v = of(s).get(k); return v === undefined ? undefined : structuredClone(v); },
    async put(s, k, v) { of(s).set(k, structuredClone(v)); },
    async all(s) { return [...of(s).values()].map((v) => structuredClone(v)); },
    async delete(s, k) { of(s).delete(k); },
    async clear(s) { of(s).clear(); },
  };
}

export class LibraryStore {
  constructor(kv) { this.kv = kv; }
  get(fp) { return this.kv.get('tracks', fp); }
  put(rec) { return this.kv.put('tracks', rec.fp, rec); }
  all() { return this.kv.all('tracks'); }
  async setFolder(handle) { await this.kv.put('meta', 'folder', { handle, name: handle.name }); }
  async getFolder() { return (await this.kv.get('meta', 'folder'))?.handle ?? null; }
  async clear() { await this.kv.clear('tracks'); await this.kv.delete('meta', 'folder'); }
}

/**
 * Analyse a folder's audio, one file at a time.
 * decode(file) -> {L, R, sr};  analyse({L,R,sr}, {onProgress(0..1), signal}) -> {bpm, firstBeat, key, seconds, peaks}
 * onProgress({index, total, file, fileFraction, done, cached, failed}); job.cancel() stops after the current step.
 */
export function runScan({ files, store, decode, analyse, onProgress }) {
  const ctl = new AbortController(), list = listAudio(files), total = list.length;
  const res = { analysed: 0, cached: 0, failed: [], cancelled: false, total };
  const emit = (index, file, fileFraction) => onProgress?.({ index, total, file: file?.name || '', fileFraction, done: res.analysed + res.cached + res.failed.length, cached: res.cached, failed: res.failed.length });
  const done = (async () => {
    for (let i = 0; i < list.length; i++) {
      if (ctl.signal.aborted) break;
      const file = list[i], fp = fingerprint(file);
      emit(i, file, 0);
      if (await store.get(fp)) { res.cached++; emit(i, file, 1); continue; }
      try {
        const audio = await decode(file);
        if (ctl.signal.aborted) break;
        const a = await analyse(audio, { signal: ctl.signal, onProgress: (f) => emit(i, file, f) });
        await store.put({ fp, path: pathOf(file), name: file.name.replace(/\.[^.]+$/, ''), size: file.size, lastModified: file.lastModified,
          bpm: a.bpm, firstBeat: a.firstBeat, key: a.key?.name || '', camelot: a.key?.camelot || '', keyConfidence: a.key?.confidence ?? 0, seconds: a.seconds, peaks: a.peaks, analysedAt: Date.now() });
        res.analysed++; emit(i, file, 1);
      } catch (e) {
        if (ctl.signal.aborted) break;
        res.failed.push({ name: file.name, reason: String(e?.message || e) }); emit(i, file, 1);
      }
    }
    res.cancelled = ctl.signal.aborted;
    return res;
  })();
  return { done, cancel: () => ctl.abort() };
}

/** What to tell the user about a stored folder handle. '' = nothing to say. */
export function permissionMessage(state, folderName) {
  if (state === 'granted') return '';
  if (state === 'prompt') return `Press ALLOW to let SURGE read "${folderName}" again.`;
  if (state === 'denied') return `Access to "${folderName}" was blocked. Pick the folder again.`;
  return 'This browser does not keep folder access between visits: pick the folder again each visit. Your analysis is still saved.';
}

const EMPTY_CREW = 'NO CREW TRACKS YET. The crew adds audio files next to assets/dj/tracks/manifest.json and lists each one there with a title, artist, file and a rights note.';
/** The SURGE CREW crate. Tracks without a file, a title or a rights note are refused (this repo is public). */
export function parseCrewManifest(json) {
  const list = Array.isArray(json?.tracks) ? json.tracks : [];
  const tracks = [], problems = [];
  list.forEach((t, i) => {
    const label = t?.title || t?.file || `entry ${i + 1}`;
    if (!t?.file) return problems.push(`${label}: no file`);
    if (!t.title) return problems.push(`${label}: no title`);
    if (!String(t.rights || '').trim()) return problems.push(`${label}: no rights note, so it is not shown (the crew must confirm the rights first)`);
    const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : undefined);
    tracks.push({ title: String(t.title), artist: String(t.artist || ''), file: String(t.file), bpm: num(t.bpm), key: t.key ? String(t.key) : undefined, rights: String(t.rights), firstBeat: num(t.firstBeat) });
  });
  return { tracks, problems, empty: tracks.length ? '' : EMPTY_CREW };
}

/** BPM error of each analysed file against a known answer list [{file,bpm}]. */
export function bpmReport(records, truth) {
  const rows = truth.map((t) => {
    const r = records.find((x) => x.path === t.file || x.path.endsWith('/' + t.file));
    const e = bpmError(r?.bpm || 0, t.bpm);
    return { file: t.file, truth: t.bpm, measured: r?.bpm ?? null, ...e };
  });
  const ok = rows.filter((r) => r.octave === 'ok');
  return { rows, worstAbs: Math.max(0, ...rows.map((r) => r.abs)), meanAbsOk: ok.length ? Math.round(ok.reduce((s, r) => s + r.abs, 0) / ok.length * 100) / 100 : null };
}
