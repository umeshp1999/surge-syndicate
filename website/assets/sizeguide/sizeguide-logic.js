// DOM-free size-guide maths. PLACEHOLDER values: replace with the real pattern spec before launch.
export const SIZES = ['S', 'M', 'L', 'XL'];

// flat garment measurements in cm (placeholder)
export const SIZE_TABLE = {
  placeholder: true,
  // M is the 3D mesh itself (measured off tank.glb: chest 53.3, length 69.4, shoulder 48.9, armhole 29.5 cm);
  // the other sizes scale the mesh, so shoulder follows chest and armhole follows length (within ~0.3 cm)
  S:  { chest: 50, length: 67, shoulder: 46.0, armhole: 28.5 },
  M:  { chest: 53, length: 69, shoulder: 49.0, armhole: 29.5 },
  L:  { chest: 56, length: 71, shoulder: 52.0, armhole: 30.5 },
  XL: { chest: 59, length: 73, shoulder: 54.5, armhole: 31.0 },
};

export const MEASURES = [
  { key: 'chest', label: 'Chest width', hint: 'flat, armhole to armhole' },
  { key: 'length', label: 'Body length', hint: 'top of strap to hem' },
  { key: 'shoulder', label: 'Drop shoulder', hint: 'seam to seam across the top' },
  { key: 'armhole', label: 'Armhole depth', hint: 'strap seam straight down' },
];

export const FITS = ['true', 'boxy'];

function checkSize(s) { if (!SIZES.includes(s)) throw new Error(`unknown size "${s}" (use ${SIZES.join('/')})`); }
function checkFit(f) { if (!FITS.includes(f)) throw new Error(`unknown fit "${f}" (use ${FITS.join('/')})`); }

// true = your usual size; boxy = one size up for the oversized drop (capped at the largest)
export function recommend(usual, fit) {
  checkSize(usual); checkFit(fit);
  const i = SIZES.indexOf(usual);
  const j = fit === 'boxy' ? Math.min(SIZES.length - 1, i + 1) : i;
  const size = SIZES[j];
  const chestDeltaCm = SIZE_TABLE[size].chest - SIZE_TABLE[usual].chest;
  let note;
  if (fit === 'true') note = `True to size: take your usual ${usual}.`;
  else if (j === i) note = `XL is the largest size: it is already the roomiest cut we make.`;
  else note = `Boxy: go one size up to ${size} (+${chestDeltaCm} cm chest) for the oversized drop.`;
  return { size, usual, fit, chestDeltaCm, note, placeholder: true };
}

export function measurementsFor(size) {
  checkSize(size);
  return MEASURES.map((m) => ({ key: m.key, label: m.label, hint: m.hint, cm: SIZE_TABLE[size][m.key] }));
}

// per-measure ratio of `size` to the base size (the size the 3D mesh stands for)
export function scaleFor(size, base) {
  checkSize(size); checkSize(base);
  const out = {};
  for (const m of MEASURES) out[m.key] = SIZE_TABLE[size][m.key] / SIZE_TABLE[base][m.key];
  return out;
}
