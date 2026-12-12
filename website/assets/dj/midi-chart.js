// SURGE DJ — the MIDI implementation chart for driving external DJ software. One source for the page, the
// docs, the mapping files and the tests. DOM-free.
//
//   channel 1 = deck 1, channel 2 = deck 2, channel 3 = mixer / FX / browser / everything else
//   buttons + pads      Note On, velocity 127 pressed / 0 released
//   knobs + faders      CC 0..127
//   switches            CC, one evenly spaced value per printed position
//   TEMPO sliders       14-bit CC pair (MSB then LSB = MSB+32)
//   jogs + rotaries     relative CC: 1..63 forward, 127..65 back (512 jog ticks per revolution)
//   channel 16          feedback only (software -> console): VU meters (CC) and indicators (notes)
import { CONTROLS, BEAT_FX } from './core.js';
import { FX_CH_ORDER, FX_CH_LABELS } from './bind-core.js';
import { PLAY_MODES, QUANT_VALUES, CUE_LEVELS, VSA_MODES } from './screen-core.js';

export const FB_CH = 15; // MIDI channel 16
export const VU = { ch1: 1, ch2: 2, masterL: 3, masterR: 4 };
export const IND = { master_clip: 1, mic_indicator: 2, aux_signal: 3, usb_ind_1: 4, usb_ind_2: 5 };
export const TICKS_PER_REV = 512;
// bank select, data entry, their LSBs, data inc/dec + (N)RPN, channel mode messages
export const RESERVED_CC = new Set([0, 6, 32, 38, 96, 97, 98, 99, 100, 101, 120, 121, 122, 123, 124, 125, 126, 127]);
const TEMPO_MSB = 16;

const n = (labels, values = labels.map((_, i) => i)) => ({ positions: labels, values });
const POSITIONS = [
  [/\.input$/, n(['DECK', 'LINE', 'PHONO'])],
  [/^mix\.xf_curve$/, n(['THRU', 'SMOOTH', 'SHARP'])],
  [/^mix\.ch_fader_curve$/, n(['1', '2', '3'], [1, 2, 3])],
  [/^mix\.eq_mode$/, n(['EQ', 'ISOLATOR'])],
  [/attenuator$/, n(['0 dB', '-6 dB', '-12 dB'])],
  [/^bfx\.select$/, n(BEAT_FX)],
  [/^bfx\.channel$/, n(FX_CH_LABELS, FX_CH_ORDER)],
  [/^aux\.select$/, n(['OFF', 'LINE', 'PORTABLE'])],
  [/^mic\.mode$/, n(['OFF', 'ON', 'TALK OVER'])],
  [/\.quantize_beat$/, n(QUANT_VALUES.map((v) => (v === 1 ? '1 beat' : `1/${1 / v} beat`)), QUANT_VALUES)],
  [/\.play_mode$/, n(PLAY_MODES.map((m) => m.replace('_', ' ').toUpperCase()), PLAY_MODES)],
  [/\.cue_level$/, n(CUE_LEVELS.map((v) => (v ? `${v} dB` : 'MEMORY')), CUE_LEVELS)],
  [/\.vsa_mode$/, n(['TOUCH & RELEASE', 'TOUCH', 'RELEASE'], VSA_MODES)],
  [/^br\.(filter_)?rating$/, n(['0', '1', '2', '3', '4', '5'])],
];

export function buildChart(controls = CONTROLS) {
  const next = {}; // per "kind:channel" counter
  const take = (space, ch, skip) => {
    const k = `${space}:${ch}`;
    let v = next[k] ?? (space === 'cc' ? 1 : 0);
    while (skip(v)) v++;
    next[k] = v + 1;
    if (v > 127) throw new Error('MIDI chart overflow');
    return v;
  };
  return controls.map((c) => {
    const ch = c.id.startsWith('d1.') ? 0 : c.id.startsWith('d2.') ? 1 : 2;
    const base = { id: c.id, label: c.label, type: c.type, ch };
    if (c.type === 'B' || c.id === 'br.preview') return { ...base, kind: 'note', num: take('note', ch, () => false) };
    if (/\.tempo$/.test(c.id)) return { ...base, kind: 'cc14', num: TEMPO_MSB, lsb: TEMPO_MSB + 32 };
    const num = take('cc', ch, (v) => RESERVED_CC.has(v) || v === TEMPO_MSB || v === TEMPO_MSB + 32);
    if (c.type === 'E') return { ...base, kind: 'rel', num };
    const pos = c.type === 'S' ? POSITIONS.find(([re]) => re.test(c.id)) : null;
    if (c.type === 'S' && !pos) throw new Error(`no positions for switch ${c.id}`);
    return { ...base, kind: 'cc', num, ...(pos ? pos[1] : {}) };
  });
}

export const chartById = (chart) => Object.fromEntries(chart.map((e) => [e.id, e]));

const VU_ROWS = { ch1_meter: ['ch1'], ch2_meter: ['ch2'], master_meter: ['masterL', 'masterR'] };

/** One row per controls.json item: the messages it sends / receives, or why it has none. */
export function rigRows(rig, chart) {
  const byId = chartById(chart);
  return rig.map((r) => {
    let messages = (r.engine || []).map((id) => {
      const e = byId[id];
      return { ...e, dir: e.kind === 'note' ? 'out + in (LED)' : 'out' };
    });
    if (VU_ROWS[r.name]) messages = VU_ROWS[r.name].map((k) => ({ id: `vu.${k}`, kind: 'cc', ch: FB_CH, num: VU[k], dir: 'in (meter)' }));
    if (r.name in IND) messages = [{ id: `ind.${r.name}`, kind: 'note', ch: FB_CH, num: IND[r.name], dir: 'in (LED)' }];
    let note = '';
    if (!messages.length) {
      note = r.type.startsWith('jack') ? 'physical connector: no MIDI'
        : r.type === 'screen' || r.type === 'jogdisp' ? 'display: the DJ software shows its own, nothing is sent over MIDI'
        : 'power switch: no MIDI';
    }
    return { name: r.name, type: r.type, label: r.label, messages, note };
  });
}

/** Turns console actions into MIDI byte arrays. Stateful only for jog tick remainders. */
export class Encoder {
  constructor(chart) { this.byId = chartById(chart); this.rest = {}; }
  encode(id, kind, v) {
    const e = this.byId[id];
    if (!e) return [];
    const cc = (num, val) => [0xB0 | e.ch, num, val];
    if (e.kind === 'note') {
      const on = kind === 'press' || (kind === 'set' && typeof v !== 'string' && !!v);
      const off = kind === 'release' || (kind === 'set' && typeof v !== 'string' && !v);
      return on || off ? [[0x90 | e.ch, e.num, on ? 127 : 0]] : [];
    }
    if (e.kind === 'rel') {
      if (kind !== 'turn' || !v) return [];
      let t;
      if (/\.jog_/.test(id)) {
        const exact = (this.rest[id] || 0) + v * TICKS_PER_REV;
        t = Math.round(exact); this.rest[id] = exact - t;
      } else t = Math.sign(v) * Math.max(1, Math.round(Math.abs(v)));
      const out = [];
      while (t) { const s = Math.max(-63, Math.min(63, t)); out.push(cc(e.num, s < 0 ? 128 + s : s)); t -= s; }
      return out;
    }
    if (kind !== 'set') return [];
    if (e.kind === 'cc14') {
      const x = Math.round(Math.max(-1, Math.min(1, v)) * 8191 + 8192);
      return [cc(e.num, x >> 7), cc(e.lsb, x & 127)];
    }
    if (e.values) {
      const i = e.values.indexOf(v);
      return i < 0 ? [] : [cc(e.num, Math.round(i / (e.values.length - 1) * 127))];
    }
    return [cc(e.num, Math.round(Math.max(0, Math.min(1, v)) * 127))];
  }
}
