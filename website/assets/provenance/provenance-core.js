// DOM-free logic for the provenance page: turn whatever was typed or scanned into a serial, then look it up.
export const EDITION = 40;

const FORMS = [
  /^(?:no\.?|#)?\s*(\d{1,3})(?:\s*\/\s*(\d{1,3}))?$/i, // 14 · 014 · #14 · No. 14 / 40 · 14/40
  /^surge-01-(\d{1,3})$/i,                            // the code printed on the tag / in the QR
];

export function parseSerial(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  if (!s) return null;
  for (const re of FORMS) {
    const m = s.match(re);
    if (!m) continue;
    if (m[2] !== undefined && Number(m[2]) !== EDITION) return null; // "14/41" is not one of ours
    const n = Number(m[1]);
    return n >= 1 && n <= EDITION ? n : null;
  }
  return null;
}

export function findPiece(data, serial) {
  if (!data || !Array.isArray(data.pieces) || serial === null || serial === undefined) return null;
  return data.pieces.find((p) => p.serial === serial) || null;
}
