// DOM-free: finds the measurement landmarks of a tank/vest mesh from its front silhouette.
// pos = flat xyz array (model units). Front view = project onto x/y.
export function findLandmarks(pos, bins = 120) {
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { const y = pos[i]; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const height = maxY - minY, step = height / bins;
  const x0 = new Float64Array(bins).fill(Infinity), x1 = new Float64Array(bins).fill(-Infinity);
  for (let i = 0; i < pos.length; i += 3) {
    const b = Math.min(bins - 1, Math.floor((pos[i + 1] - minY) / step)), x = pos[i];
    if (x < x0[b]) x0[b] = x; if (x > x1[b]) x1[b] = x;
  }
  const yOf = (b) => minY + (b + 0.5) * step;
  const w = (b) => (x1[b] > x0[b] ? x1[b] - x0[b] : 0);
  // chest / armpit: widest slice in the body (25%..65% of the height), ties -> lowest
  let cb = -1, cw = -1;
  for (let b = Math.floor(bins * 0.25); b <= Math.floor(bins * 0.65); b++) if (w(b) > cw + 1e-9) { cw = w(b); cb = b; }
  // shoulder point: scanning down from the top, the first slice that is at least 90% of the chest width
  let sb = bins - 1; while (sb > cb && w(sb) < 0.9 * cw) sb--;
  const sl = (b) => ({ y: yOf(b), x0: x0[b], x1: x1[b] });
  // the shoulder edge slopes inward going up, so a bin's extent is its widest (lowest) point: averaging the bin with the
  // one above gives the edge at the bin's centre row, which is where the line is drawn
  const slc = (b) => (b + 1 < bins && w(b + 1) > 0 ? { y: yOf(b), x0: (x0[b] + x0[b + 1]) / 2, x1: (x1[b] + x1[b + 1]) / 2 } : sl(b));
  return { minY, maxY, height, chest: sl(cb), shoulder: slc(sb), hem: { y: minY }, top: { y: maxY } };
}
