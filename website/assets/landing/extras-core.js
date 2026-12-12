// SURGE stage hero extras (task 70): DOM-free maths + data for the lights-up boot, night clock, room weather, drop-code hunt,
// beam aim, energy meter, crowd hotspots and the invite/handle bits. Tested with `node --test extras-core.test.mjs`.
// Flash safety lives here as data: every light only ever ramps UP (no dips), each ramp is >= 0.4 s and starts >= 0.4 s after the
// previous one (<= 2.5 events/s), the hotspots and code never blink.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ---------------------------------------------- night clock (real local time) ---------------------------------------------- */
/** before 23:00 calm, 23:00-04:00 peak, 04:00-07:00 dawn light leak (grows to 07:00), after 07:00 calm again. */
export function nightPhase(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 23 || h < 4) return { phase: 'peak', beams: 1.0, haze: 1.12, leak: 0, label: 'Peak time' };
  if (h >= 4 && h < 7) { const t = (h - 4) / 3; return { phase: 'dawn', beams: 0.8 - 0.3 * t, haze: 0.95 - 0.15 * t, leak: Math.max(0.01, smooth(0, 1, t)), label: 'First light' }; }
  return { phase: 'early', beams: 0.55, haze: 0.8, leak: 0, label: h >= 7 && h < 18 ? 'Doors closed' : 'Early doors' };
}
/** a "night" runs 06:00 to 06:00, so the energy meter resets once per night. */
export function nightKey(date = new Date()) {
  const d = new Date(date.getTime() - 6 * 3600 * 1000), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------------------------------------------- room weather (seeded per visit) ---------------------------------------------- */
export function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** haze density x, colour temperature (K), a slight lens drift (px, Hz). All bounded: the room never looks different, only slightly. */
export function roomWeather(seed) {
  const r = mulberry32(seed >>> 0 || 1); r(); r();
  const haze = 0.7 + 0.6 * r(), tempK = Math.round(4800 + 2400 * r()), driftPx = (r() - 0.5) * 8, driftHz = 0.012 + 0.02 * r(), ph = r() * 6.283;
  const k = (tempK - 6000) / 1200;                    // -1 warm .. +1 cool
  return { haze, tempK, driftPx, driftHz, phase: ph, tint: [1 - 0.05 * k, 1, 1 + 0.05 * k] };
}

/* ---------------------------------------------- lights-up boot ---------------------------------------------- */
// bars (5, left to right) switch on one by one, then the three moving-head beams, then the crowd fades up out of the haze.
export const BOOT = { ramp: 0.4, barStart: 0.5, gap: 0.4, beamStart: 2.6, crowdAt: 3.8, crowdRamp: 2.0, barAt: (i) => 0.5 + i * 0.4, beamAt: (i) => 2.6 + i * 0.4 };
export function bootSchedule(t, still = false) {
  if (still) return { bars: [1, 1, 1, 1, 1], beams: [1, 1, 1], crowd: 1, hum: 1, done: true };
  const on = (at, ramp = BOOT.ramp) => smooth(at, at + ramp, t);
  return {
    bars: [0, 1, 2, 3, 4].map((i) => on(BOOT.barAt(i))),
    beams: [0, 1, 2].map((i) => on(BOOT.beamAt(i))),
    crowd: on(BOOT.crowdAt, BOOT.crowdRamp),
    hum: smooth(0.3, 3.4, t),                       // the low hum rises with the rig, never dips
    done: t >= BOOT.crowdAt + BOOT.crowdRamp,
  };
}

/* ---------------------------------------------- drop code hunt ---------------------------------------------- */
export const CODE = 'SRG-0138';
export const normCode = (c) => String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const checkCode = (c) => normCode(c) !== '' && normCode(c) === normCode(CODE);
/** head offset normalised by the safe travel range (1 = the far end of the tiny parallax range), clamped to +-1.2 */
export const headNorm = (offset, lim) => clamp(offset / lim, -1.2, 1.2);
/** how readable the stencil on the flight case is: ~0 at the neutral view, full once the head has moved to the right. */
export const codeReveal = (hx) => 0.04 + 0.96 * smooth(0.35, 0.65, hx);
/** the same code flashes once in the LED bars after the boot: it is the only time the bars carry text apart from the handle. */

/* ---------------------------------------------- LED dot matrix (5x7) ---------------------------------------------- */
const F = { '0': '3E5149453E', '1': '00427F4000', '2': '4261514946', '3': '2141454B31', '4': '1814127F10', '5': '2745454539', '6': '3C4A494930', '7': '0171090503', '8': '3649494936', '9': '0649492912',
  A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E41494972', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F',
  N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543',
  '-': '0808080808', '.': '0060600000', '_': '4040404040', '@': '324979413E', ' ': '0000000000', '…': '0040004000' };
export const glyph = (ch) => { const h = F[String(ch).toUpperCase()] || F[' ']; return [0, 2, 4, 6, 8].map((i) => parseInt(h.slice(i, i + 2), 16)); };
export function textColumns(text) { const out = []; [...String(text)].forEach((ch, i) => { if (i) out.push(0); out.push(...glyph(ch)); }); return out; }
/** one pass, right to left: offset = x of the first column inside a bar `width` columns wide. */
export function scrollState(cols, width, t, speed = 14) { const offset = width - t * speed; return { offset, done: offset + cols.length < 0 }; }

/* ---------------------------------------------- beam aim, energy ---------------------------------------------- */
export const AIM_MAX = 0.14;
export const aimAngle = (v) => AIM_MAX * Math.tanh(v * 1.2);

export const newEnergy = (night) => ({ night, v: 0 });
const GAIN = { dwell: 0.002, beam: 0.03, hotspot: 0.05, code: 0.2, boot: 0.02 };
export function bumpEnergy(e, kind, n = 1) { return { ...e, v: Math.min(1, e.v + (GAIN[kind] || 0.01) * n) }; }
export function loadEnergy(json, night) { try { const o = JSON.parse(json); if (o && o.night === night && typeof o.v === 'number') return { night, v: clamp(o.v) }; } catch (e) { /* none */ } return newEnergy(night); }
export const energyLabel = (v) => (v < 0.25 ? 'Warming up' : v < 0.5 ? 'Filling' : v < 0.85 ? 'Packed' : 'Full send');

/* ---------------------------------------------- crowd hotspots (mock mapping: people in the photo -> shop pieces) ---------------------------------------------- */
// px/py = a point on the person's top in the 1600x900 photo; depth = photo metres of the layer they live in (so parallax matches).
export const HOTSPOTS = [
  { id: 'dj', px: 838, py: 494, depth: 7.5, product: 'thorn', label: 'Thorn Sigil Tank', note: 'On the decks' },
  { id: 'jersey', px: 345, py: 330, depth: 9, product: 'eye', label: 'Eye Sigil Tank', note: 'Up on the riser' },
  { id: 'left', px: 668, py: 455, depth: 7.5, product: 'unlisted', label: 'Unlisted Crew Tee', note: 'Next to the booth' },
  { id: 'right', px: 988, py: 458, depth: 7.5, product: 'caged', label: 'Caged Tee', note: 'Locked drop' },
];
export const shopHref = (id) => `shop.html?open=${id}`;
/** the booth (decks): click target for "step to the decks" */
export const BOOTH = { px: 815, py: 545, depth: 7.5, href: 'dj.html' };   // on the decks themselves, clear of the stencilled flight case below (y 588)

/* ---------------------------------------------- set-time playlist (genre engines, assets/dj/genres.js) ---------------------------------------------- */
export const SECTION_ENERGY = { intro: 0.45, build: 0.75, main: 1, break: 0.35, outro: 0.5 };
export const sectionEnergy = (name) => (SECTION_ENERGY[name] != null ? SECTION_ENERGY[name] : 0.6);
/** crew tracks are not here yet: the engines play the set. Early = groove, peak = psy (138-142 BPM), dawn = dark. */
export function setPlan(phase) { return ({ early: { genre: 'groove', seed: 7 }, peak: { genre: 'psy', seed: 3 }, dawn: { genre: 'dark', seed: 5 } })[phase] || { genre: 'groove', seed: 7 }; }
export const sectionAt = (sections, t) => sections.find((s) => t >= s.start && t < s.end) || sections[sections.length - 1];
/** beats whose time lies in (from, to] */
export function beatsCrossed(grid, from, to) { if (!(to > from)) return 0; const a = Math.floor((from - grid.offset) / grid.beatLength + 1e-9), b = Math.floor((to - grid.offset) / grid.beatLength + 1e-9); return Math.max(0, b - a); }

/* ---------------------------------------------- social: invite + handle ---------------------------------------------- */
const CODE_RE = /^[A-Za-z0-9]{6,32}$/;
export const inviteLink = (code, base) => (code && CODE_RE.test(code) ? `${base}?invite=${String(code).toUpperCase()}` : base);
export const memberHandle = (m) => { if (!m || !m.code) return null; if (m.handle) return String(m.handle).toUpperCase(); return '@' + String(m.code).toUpperCase().slice(0, 4) + '…'; };
export function parseInvite(search) { const v = new URLSearchParams(search).get('invite'); return v && CODE_RE.test(v) ? v.toUpperCase() : null; }
