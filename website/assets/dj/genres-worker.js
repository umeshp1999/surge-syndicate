// Web Worker: renders a track off the main thread and transfers the sample buffers back.
import { renderTrackData } from './genres-core.js';

self.onmessage = (e) => {
  const { id, genre, seed, sections } = e.data;
  try {
    const t = renderTrackData(genre, seed, { sections, onProgress: (p) => self.postMessage({ id, progress: p }) });
    self.postMessage({ id, track: t }, [t.left.buffer, t.right.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
