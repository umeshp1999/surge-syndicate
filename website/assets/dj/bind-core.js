// SURGE DJ — how each console control (controls.json) maps to engine ids, motion, gestures, keys and LEDs.
// No DOM, no three.js (node --test).

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = ([a, b], t) => a + (b - a) * t;

// Beat FX channel selector: printed order A, B, MIC, AUX, 1, 2, MASTER -> engine channel numbers
export const FX_CH_ORDER = [3, 4, 5, 6, 0, 1, 2];
export const FX_CH_LABELS = ['A', 'B', 'MIC', 'AUX', '1', '2', 'MASTER'];

const KIND = { btn: 'button', btn_big: 'button', pad: 'button', button: 'button', knob: 'knob', fader: 'fader', switch3: 'switch', selector: 'selector', encoder: 'encoder', jog: 'jog', screen: 'display', jogdisp: 'display' };

export function meshBinding(ctl) {
  const ids = ctl.engine || [];
  const kind = KIND[ctl.type] || 'static';
  return { name: ctl.name, ids, kind: kind === 'button' && !ids.length ? 'static' : kind };
}

// console power-on positions of everything continuous (engine values)
export function defaultValue(id) {
  if (/\.tempo$/.test(id)) return 0;
  if (/^mix\.ch\d\.fader$/.test(id)) return 1;
  if (/^mix\.ch\d\.input$/.test(id)) return 0;
  if (/\.(trim|color|eq_hi|eq_mid|eq_low)$/.test(id) && !id.startsWith('mic')) return 0.5;
  return { 'mix.crossfader': 0.5, 'mix.xf_curve': 1, 'mix.master_level': 0.8, 'hp.mixing': 0, 'hp.level': 0.7, 'booth.level': 0.7, 'scfx.param': 0.5, 'aux.select': 0, 'aux.trim': 0.5, 'mic.mode': 0,
    'mic.eq_hi': 0.5, 'mic.eq_low': 0.5, 'mic.level1': 0.5, 'mic.level2': 0.5, 'bfx.select': 0, 'bfx.channel': 2, 'bfx.time': 0, 'bfx.level': 0.5, 'd1.jog_adjust': 0.5, 'd2.jog_adjust': 0.5 }[id] ?? 0;
}

/** The engine's value of a continuous control, read back from core.getState(). */
export function stateValue(id, s) {
  let m = /^d([12])\.(tempo|jog_adjust)$/.exec(id);
  if (m) return s.decks[m[1] - 1][m[2] === 'tempo' ? 'tempoPos' : 'jogWeight'];
  m = /^mix\.ch([12])\.(\w+)$/.exec(id);
  if (m) { const c = s.mixer.ch[m[1] - 1]; const eq = { eq_low: 0, eq_mid: 1, eq_hi: 2 }[m[2]]; return eq !== undefined ? c.eq[eq] : c[m[2]]; }
  const x = s.mixer;
  return { 'mix.crossfader': x.xf, 'mix.xf_curve': x.xfCurve, 'mix.master_level': x.master, 'scfx.param': x.scParam, 'hp.mixing': x.hpMix, 'hp.level': x.hpLevel, 'booth.level': x.booth,
    'aux.select': x.auxSel, 'aux.trim': x.auxTrim, 'mic.mode': x.mic.mode, 'mic.eq_hi': x.mic.hi, 'mic.eq_low': x.mic.lo, 'mic.level1': x.mic.l1, 'mic.level2': x.mic.l2,
    'bfx.select': s.bfx.select, 'bfx.channel': s.bfx.channel, 'bfx.level': s.bfx.level }[id];
}

const stepInfo = (ctl, value) => {
  if (ctl.name === 'beatfx_channel') return { i: Math.max(0, FX_CH_ORDER.indexOf(value)), n: 7 };
  const n = ctl.motion.steps;
  return { i: clamp(value | 0, 0, n - 1), n };
};

/** Where the mesh sits for an engine value: {rotateDeg} (clockwise positive) or {slideMm} from its exported pose. */
export function motion(ctl, value) {
  const m = ctl.motion;
  switch (m.type) {
    case 'rotate': return { rotateDeg: lerp(m.range, clamp(value, 0, 1)) };
    case 'rotate_steps': { const { i, n } = stepInfo(ctl, value); return { rotateDeg: lerp(m.range, i / (n - 1)) }; }
    case 'slide_steps': { const { i, n } = stepInfo(ctl, value); return { slideMm: lerp(m.range, i / (n - 1)) }; }
    case 'slide': { const t = ctl.engine[0]?.endsWith('.tempo') ? (value + 1) / 2 : value; return { slideMm: lerp(m.range, clamp(t, 0, 1)) - m.home }; }
    default: return {};
  }
}

/** A click on a switch or selector: the engine value of the next (dir=1) or previous printed position. */
export function nextStep(ctl, value, dir = 1) {
  const { i, n } = stepInfo(ctl, value);
  const j = ((i + dir) % n + n) % n;
  return ctl.name === 'beatfx_channel' ? FX_CH_ORDER[j] : j;
}

export const dragValue = (start, dx, dy, px = 200) => clamp(start + (dx - dy) / px, 0, 1);

/** Value along a fader slot: a and b are the screen points of the min and max ends. */
export function slotValue(a, b, p, min = 0, max = 1) {
  const x = b.x - a.x, y = b.y - a.y;
  const t = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y), 0, 1);
  return min + (max - min) * t;
}

export const jogZone = (r) => (r <= 0.8 ? 'top' : r <= 1.04 ? 'ring' : null);

/** Revolutions between two screen angles (atan2 with y down: positive = clockwise = forward). */
export function revs(a0, a1) {
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d / (2 * Math.PI);
}

const deckKeys = (d, keys) => Object.fromEntries(Object.entries(keys).map(([code, s]) => [code, { id: `${d}.${s}` }]));
export const KEYMAP = {
  ...deckKeys('d1', { KeyZ: 'play', KeyX: 'cue', KeyC: 'sync', KeyV: 'slip', ShiftLeft: 'shift', KeyA: 'loop_in', KeyS: 'loop_out', KeyD: 'reloop', KeyF: 'quantize',
    Digit1: 'pad1', Digit2: 'pad2', Digit3: 'pad3', Digit4: 'pad4', KeyQ: 'pad5', KeyW: 'pad6', KeyE: 'pad7', KeyR: 'pad8' }),
  ...deckKeys('d2', { KeyM: 'play', KeyN: 'cue', KeyB: 'sync', Comma: 'slip', ShiftRight: 'shift', KeyJ: 'loop_in', KeyK: 'loop_out', KeyL: 'reloop', KeyH: 'quantize',
    Digit7: 'pad1', Digit8: 'pad2', Digit9: 'pad3', Digit0: 'pad4', KeyU: 'pad5', KeyI: 'pad6', KeyO: 'pad7', KeyP: 'pad8' }),
  ArrowLeft: { id: 'mix.crossfader', step: -0.05 }, ArrowRight: { id: 'mix.crossfader', step: 0.05 },
  ArrowUp: { id: 'br.rotary', turn: -1 }, ArrowDown: { id: 'br.rotary', turn: 1 }, Enter: { id: 'br.rotary_press' },
  BracketLeft: { id: 'br.load1' }, BracketRight: { id: 'br.load2' }, Space: { id: 'bfx.onoff' },
};

export const METER_SEGMENTS = 11;
export const meterSegments = (v) => (v > 0 ? clamp(Math.round((20 * Math.log10(v) + 36) / 36 * METER_SEGMENTS), 0, METER_SEGMENTS) : 0);

const IDLE = 0.14;
const HOT_PADS = ['green', 'blue', 'white', 'red', 'orange', 'pink', 'yellow', 'cyan']; // HOT CUE COLOR: A..H
/**
 * LED level (0..1) and optional colour per mesh name. Blinks are 1 Hz (slip in use 1.5 Hz) and become steady
 * with reduced motion, so nothing ever flashes more than 3 times a second.
 */
export function leds(s, t = 0, still = false, opts = {}) {
  const out = {};
  const blink = (hz = 1) => (still || (t * hz) % 1 < 0.5 ? 1 : IDLE);
  const put = (name, on, color) => { out[name] = { level: on === true ? 1 : on === false ? IDLE : on, color }; };
  for (const d of s.decks) {
    const D = `d${d.n}`, has = !!d.name;
    put(`${D}_play`, d.playing ? 1 : has ? blink() : false);
    put(`${D}_cue`, has);
    put(`${D}_sync`, d.sync);
    put(`${D}_master`, s.master === d.n);
    put(`${D}_slip`, d.slip ? (d.ghost !== null ? blink(1.5) : 1) : false);
    put(`${D}_quantize`, d.quantize);
    put(`${D}_direction`, d.reverse);
    put(`${D}_master_tempo`, d.keylock);
    put(`${D}_tempo_range`, false);
    put(`${D}_jog_mode`, d.vinyl);
    put(`${D}_vinyl_speed_adj`, d.vinylAdj);
    for (const n of ['loop_in', 'loop_out', 'reloop']) put(`${D}_${n}`, d.loop.on ? blink() : false);
    for (const n of ['memory', 'delete']) put(`${D}_${n}`, false);
    const mode = d.padMode;
    for (const m of ['hotcue', 'beatloop', 'sliploop', 'beatjump']) {
      const mine = mode.startsWith(m) || (m === 'hotcue' && mode === 'gatecue') || (m === 'sliploop' && mode === 'releasefx');
      const second = mode === 'gatecue' || mode === 'beatloop2' || mode === 'releasefx' || mode === 'beatjump2';
      put(`${D}_mode_${m}`, mine ? (second ? blink() : 1) : false);
    }
    for (let i = 0; i < 8; i++) {
      const name = `${D}_pad_${i + 1}`;
      if (!has) put(name, 0, 'red');
      else if (mode === 'hotcue' || mode === 'gatecue') { const h = d.hotcues[i]; put(name, h ? 1 : 0, opts.hotCueColor ? HOT_PADS[i] : h?.loop ? 'orange' : 'green'); }
      else if (mode === 'stems') { const k = ['drums', 'bass', 'melody', 'fx'][i % 4], on = i < 4 ? d.stems?.mute[k] : d.stems?.solo[k]; put(name, on ? 1 : 0.3, i < 4 ? 'red' : 'white'); }
      else {
        const color = mode.startsWith('beatloop') ? 'red' : mode === 'sliploop' ? 'blue' : mode === 'releasefx' ? 'red' : 'white';
        put(name, d.padActive === i ? (mode.startsWith('beatloop') ? blink() : 1) : 0.3, color);
      }
      // SLIP FLASHING: the pads blink while slip is in use (1 Hz; steady with reduced motion)
      if (opts.slipFlash && d.slip && d.ghost !== null) out[name].level = blink(1) === 1 ? Math.max(out[name].level, 0.6) : 0;
    }
  }
  const m = s.mixer;
  m.ch.forEach((c, i) => put(`ch${i + 1}_cue`, c.cue));
  put('master_cue', m.hpCue);
  put('phones_cue', m.hpCue);
  ['space', 'dub_echo', 'sweep', 'noise', 'crush', 'filter'].forEach((n, i) => put(`scfx_${n}`, m.scfx === i ? blink() : false));
  put('beatfx_onoff', s.bfx.on ? blink() : s.bfx.pending ? blink() : false);
  put('beatfx_tap', s.bfx.tapped);
  put('mic_indicator', m.mic.mode === 0 ? 0 : m.mic.mode === 2 ? blink() : 1);
  put('aux_signal', m.auxSel ? 1 : 0);
  put('master_clip', m.clip ? blink(1.5) : 0);
  put('master_rec', s.rec.on ? blink() : false);
  [1, 2].forEach((n) => put(`usb_ind_${n}`, s.rec.stopped[n - 1] ? 0 : 1));
  // driving external software: every light is whatever the software sent back (midi-link.js state())
  if (s.ext) for (const n of Object.keys(out)) out[n] = { level: s.ext[n]?.level ?? (/^(mic_indicator|aux_signal|master_clip|usb_ind_)/.test(n) ? 0 : IDLE), color: out[n].color };
  return out;
}
