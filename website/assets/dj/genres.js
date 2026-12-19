// SURGE DJ — genre engines for the decks.
//   import { getTrack } from './assets/dj/genres.js';
//   const t = await getTrack('dark', 7, { onProgress: (p) => ... });
//   t.buffer (stereo AudioBuffer, 44.1 kHz), t.bpm, t.beatgrid, t.key, t.name, t.waveformPeaks
// The audio is synthesised sample by sample in genres-core.js (no samples, no network). It runs in a Web Worker
// (main-thread fallback) and the result is wrapped into an AudioBuffer, so a deck can use it like a loaded file.
import { GENRES, STRUCTURE, STEM_NAMES, renderTrackData, trackName, quantiseStems } from './genres-core.js';
export { GENRES, STRUCTURE, trackName };

export const GENRE_INFO = {
  groove: { label: 'Groove techno', bpm: '128-132', blurb: 'swung hats, rolling bass, minor-7 plucks' },
  hard: { label: 'Hard techno', bpm: '145-155', blurb: 'distorted kick, saturated rumble, screech lead' },
  psy: { label: 'Psy techno', bpm: '138-142', blurb: 'rolling offbeat psy bass, acid squelch, zaps' },
  industrial: { label: 'Industrial techno', bpm: '135-140', blurb: 'metal percussion, noise, clangs, crushed stabs' },
  dark: { label: 'Dark techno', bpm: '128-134', blurb: 'deep rumble, sparse stabs, dark pads, big space' },
};

const cache = new Map();
let worker = null, nextId = 1; const pending = new Map();

function getWorker() {
  if (worker || typeof Worker === 'undefined') return worker;
  try {
    worker = new Worker(new URL('./genres-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id); if (!p) return;
      if (e.data.progress != null) p.onProgress && p.onProgress(e.data.progress);
      else { pending.delete(e.data.id); e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.track); }
    };
    worker.onerror = () => { // worker failed to load: fall back to the main thread for everything pending
      const jobs = [...pending.values()]; pending.clear(); worker = null; noWorker = true;
      jobs.forEach((j) => j.fallback());
    };
  } catch { worker = null; }
  return worker;
}
let noWorker = false;

function renderData(genre, seed, opts) {
  return new Promise((resolve, reject) => {
    const mainThread = () => setTimeout(() => { try { const t = renderTrackData(genre, seed, { sections: opts.sections, stems: !!opts.stems, onProgress: opts.onProgress }); if (t.stems) t.stems = quantiseStems(t.stems); resolve(t); } catch (e) { reject(e); } }, 0);
    const w = noWorker ? null : getWorker();
    if (!w) return mainThread();
    const id = nextId++;
    pending.set(id, { resolve, reject, onProgress: opts.onProgress, fallback: mainThread });
    w.postMessage({ id, genre, seed, sections: opts.sections, stems: !!opts.stems });
  });
}

export function toAudioBuffer(t, ctx) {
  const mk = ctx ? (n, sr) => ctx.createBuffer(2, n, sr) : (n, sr) => new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  const buffer = mk(t.left.length, t.sampleRate);
  buffer.copyToChannel(t.left, 0); buffer.copyToChannel(t.right, 1);
  return buffer;
}

/** Render (or fetch from cache) a full track. `opts.sections` overrides the 120-bar structure (tests).
 *  `opts.stems` also returns t.stems = {drums,bass,melody,fx} of 16-bit {left,right} (~160 MB for a full track: desktop only). */
export async function getTrack(genre, seed = 1, opts = {}) {
  if (!GENRES.includes(genre)) throw new Error('unknown genre: ' + genre);
  const key = `${genre}:${seed}:${opts.sections ? JSON.stringify(opts.sections) : ''}:${opts.stems ? 'stems' : ''}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const t = await renderData(genre, seed, opts);
    const { left, right, ...meta } = t;
    return { ...meta, buffer: toAudioBuffer(t, opts.audioContext), left, right };
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
