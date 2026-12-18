// Folder-scan worker: one decoded track in, tempo + key + first beat + waveform out. Cancel = the page terminates this worker.
import { analyseAudio } from './analysis-core.js';

self.onmessage = (e) => {
  const { id, L, R, sr } = e.data;
  try {
    const a = analyseAudio(L, R, sr, { onProgress: (f) => self.postMessage({ id, progress: f }) });
    self.postMessage({ id, result: a }, [a.peaks.buffer]);
  } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
