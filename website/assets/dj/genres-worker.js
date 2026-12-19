// Web Worker: renders a track off the main thread and transfers the sample buffers back.
import { renderTrackData, quantiseStems, STEM_NAMES } from './genres-core.js';

self.onmessage = (e) => {
  const { id, genre, seed, sections, stems } = e.data;
  try {
    const t = renderTrackData(genre, seed, { sections, stems: !!stems, onProgress: (p) => self.postMessage({ id, progress: p }) });
    const tr = [t.left.buffer, t.right.buffer];
    if (t.stems) { t.stems = quantiseStems(t.stems); for (const n of STEM_NAMES) tr.push(t.stems[n].left.buffer, t.stems[n].right.buffer); }
    self.postMessage({ id, track: t }, tr);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
