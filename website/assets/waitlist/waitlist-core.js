// Drop 02 waitlist logic (mockup). DOM-free so it can be unit-tested with `node --test`.
// Nothing leaves the device: the only storage is localStorage 'surge-waitlist-drop02'.
export const KEY = 'surge-waitlist-drop02';
export const MEMBER_KEY = 'surge-member'; // set by index.html member mode (task #10)
export const CAPACITY = 60;     // placeholder: spots on the mock list
export const SEED_COUNT = 41;   // placeholder: people already "on the list" before you
// A few visible demo handles so the duplicate check can be tried. Placeholders, not real accounts.
export const SEED_HANDLES = ['nightshift.goa', 'chrome_thorn', 'cage.mode', 'unlisted333', 'kick138'];

export const normalizeHandle = (h) => String(h ?? '').trim().replace(/^@+/, '').toLowerCase();

export function validateHandle(raw) {
  const h = normalizeHandle(raw);
  if (!h) return { ok: false, error: 'Enter your Instagram handle.' };
  if (h.length > 30) return { ok: false, error: 'Instagram handles are 30 characters at most.' };
  if (!/^[a-z0-9._]+$/.test(h)) return { ok: false, error: 'Use letters, numbers, dots and underscores only. No spaces.' };
  if (h.startsWith('.') || h.endsWith('.')) return { ok: false, error: 'A handle cannot start or end with a dot.' };
  if (h.includes('..')) return { ok: false, error: 'A handle cannot have two dots in a row.' };
  return { ok: true, handle: h };
}

// Same rule as index.html: JSON {code}, code = 6+ letters/numbers.
export function isMemberValue(v) {
  try { const m = JSON.parse(v); return !!m && /^[A-Za-z0-9]{6,}$/.test(String(m.code).trim()); } catch (e) { return false; }
}
export const isMember = (store) => { try { return isMemberValue(store.getItem(MEMBER_KEY)); } catch (e) { return false; } };

export function readState(store) {
  try {
    const s = JSON.parse(store.getItem(KEY));
    if (s && s.mine && typeof s.mine.handle === 'string' && Number.isFinite(s.mine.position)) return { mine: s.mine };
  } catch (e) { /* corrupt or private mode: treat as empty */ }
  return { mine: null };
}

export function stats(state, seedCount = SEED_COUNT, capacity = CAPACITY) {
  const mine = state.mine;
  return {
    joined: !!mine, handle: mine ? mine.handle : null, position: mine ? mine.position : null,
    spotsLeft: Math.max(0, capacity - seedCount - (mine ? 1 : 0)), capacity,
    ahead: mine ? mine.position - 1 : null,
  };
}

export function join(store, raw, now = Date.now(), opts = {}) {
  const seedCount = opts.seedCount ?? SEED_COUNT, capacity = opts.capacity ?? CAPACITY;
  const v = validateHandle(raw);
  if (!v.ok) return { ok: false, code: 'invalid', error: v.error };
  const state = readState(store);
  if (state.mine) return { ok: false, code: 'already', error: `This device is already on the list as @${state.mine.handle}. Leave first to change it.` };
  if (SEED_HANDLES.includes(v.handle)) return { ok: false, code: 'duplicate', error: `@${v.handle} is already on the list.` };
  if (seedCount >= capacity) return { ok: false, code: 'full', error: 'The list is full.' };
  const mine = { handle: v.handle, position: seedCount + 1, at: now };
  try { store.setItem(KEY, JSON.stringify({ mine })); } catch (e) { return { ok: false, code: 'storage', error: 'This browser blocked saving. Turn off private mode and try again.' }; }
  return { ok: true, mine };
}

export function leave(store) {
  const state = readState(store);
  if (!state.mine) return { ok: false, code: 'none', error: 'You are not on the list.' };
  try { store.removeItem(KEY); } catch (e) { return { ok: false, code: 'storage', error: 'Could not update saved data.' }; }
  return { ok: true, handle: state.mine.handle };
}
