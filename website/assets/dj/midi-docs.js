// SURGE DJ — builds the downloadable files (chart CSV/MD, Mixxx XML + script) from the one MIDI chart.
// DOM-free. midi/make.mjs writes them; test/midi-maps.test.mjs fails if the files drift from the chart.
import { rigRows, VU, IND, FB_CH, TICKS_PER_REV } from './midi-chart.js';

const hex = (v) => '0x' + v.toString(16).toUpperCase().padStart(2, '0');

// ---------------------------------------------------------------- what each control does in Mixxx
// [action, group, key]. Actions: tap (value 1 on press, 0 on release), toggle, pot (setParameter 0..1),
// rate (14-bit), shift, mode, pad, jogtouch, jogturn, jogbend, jogmode, rotary, range, switch, assign.
export function mixxxTable(chart) {
  const t = {};
  for (const e of chart) {
    const m = /^d([12])\.(.+)$/.exec(e.id), ch = /^mix\.ch([12])\.(.+)$/.exec(e.id);
    let x = null;
    if (m) {
      const g = `[Channel${m[1]}]`, s = m[2], pad = /^pad(\d)$/.exec(s);
      const tap = { cue: 'cue_default', loop_in: 'loop_in', loop_out: 'loop_out', reloop: 'reloop_toggle', call_prev: 'loop_halve', call_next: 'loop_double', track_prev: 'start', search_back: 'back', search_fwd: 'fwd',
        grid_snap: 'beats_translate_curpos' }[s];
      const toggle = { play: 'play', sync: 'sync_enabled', master: 'sync_leader', quantize: 'quantize', slip: 'slip_enabled', reverse: 'reverse', master_tempo: 'keylock' }[s];
      if (pad) x = ['pad', g, +pad[1]];
      else if (tap) x = ['tap', g, tap];
      else if (toggle) x = ['toggle', g, toggle];
      else if (s.startsWith('pm_')) x = ['mode', g, s.slice(3)];
      else if (s === 'shift') x = ['shift', g, ''];
      else if (s === 'jog_mode') x = ['jogmode', g, ''];
      else if (s === 'tempo_range') x = ['range', g, 'rateRange'];
      else if (s === 'tempo') x = ['rate', g, 'rate'];
      else if (s === 'jog_touch') x = ['jogtouch', g, ''];
      else if (s === 'jog_turn') x = ['jogturn', g, 'jog'];
      else if (s === 'jog_ring') x = ['jogbend', g, 'jog'];
      else if (s === 'grid_shift') x = ['shiftgrid', g, 'beats_translate'];
      else if (s === 'needle') x = ['pot', g, 'playposition'];
    } else if (ch) {
      const g = `[Channel${ch[1]}]`, s = ch[2], eq = `[EqualizerRack1_${g}_Effect1]`, band = { low: 1, mid: 2, hi: 3 }[s.split('_')[1]];
      if (s === 'trim') x = ['pot', g, 'pregain'];
      else if (s === 'fader') x = ['pot', g, 'volume'];
      else if (s === 'cue') x = ['toggle', g, 'pfl'];
      else if (s === 'color') x = ['pot', `[QuickEffectRack1_${g}]`, 'super1'];
      else if (s.startsWith('eq_')) x = ['pot', eq, `parameter${band}`];
      else if (s.startsWith('kill_')) x = ['toggle', eq, `button_parameter${band}`];
    } else {
      const FX = '[EffectRack1_EffectUnit1]';
      x = {
        'mix.crossfader': ['pot', '[Master]', 'crossfader'], 'mix.master_level': ['pot', '[Master]', 'gain'], 'booth.level': ['pot', '[Master]', 'booth_gain'],
        'hp.mixing': ['pot', '[Master]', 'headMix'], 'hp.level': ['pot', '[Master]', 'headGain'], 'mix.hp_mono': ['toggle', '[Master]', 'headSplit'],
        'mic.mode': ['switch', '[Microphone]', 'talkover'], 'mic.level1': ['pot', '[Microphone]', 'pregain'], 'aux.trim': ['pot', '[Auxiliary1]', 'pregain'],
        'bfx.onoff': ['toggle', FX, 'group_[Master]_enable'], 'bfx.level': ['pot', FX, 'mix'], 'bfx.time': ['pot', FX, 'super1'], 'bfx.channel': ['assign', FX, ''],
        'br.rotary': ['rotary', '[Library]', 'MoveVertical'], 'br.rotary_press': ['tap', '[Library]', 'GoToItem'], 'br.back': ['tap', '[Library]', 'MoveFocusBackward'],
        'br.browse': ['toggle', '[Skin]', 'show_maximized_library'], 'br.load1': ['tap', '[Channel1]', 'LoadSelectedTrack'], 'br.load2': ['tap', '[Channel2]', 'LoadSelectedTrack'],
        'br.preview': ['tap', '[PreviewDeck1]', 'LoadSelectedTrackAndPlay'], 'usb.rec': ['tap', '[Recording]', 'toggle_recording'],
      }[e.id] || null;
    }
    if (x) t[e.id] = x;
  }
  return t;
}

function mixxxScript(chart) {
  const table = mixxxTable(chart), IN = {}, note = {};
  for (const e of chart) {
    const x = table[e.id];
    if (e.kind === 'note') note[e.id] = [0x90 | e.ch, e.num];
    if (!x) continue;
    const status = (e.kind === 'note' ? 0x90 : 0xB0) | e.ch;
    IN[`${status}:${e.num}`] = x;
    if (e.kind === 'cc14') IN[`${status}:${e.lsb}`] = ['ratefine', x[1], x[2]];
  }
  // LEDs: [Mixxx group, key, status, note]
  const leds = [];
  for (const d of [1, 2]) {
    const g = `[Channel${d}]`;
    for (const [id, key] of [['play', 'play_indicator'], ['cue', 'cue_indicator'], ['sync', 'sync_enabled'], ['master', 'sync_leader'], ['quantize', 'quantize'], ['slip', 'slip_enabled'], ['reverse', 'reverse'],
      ['master_tempo', 'keylock'], ['loop_in', 'loop_enabled'], ['loop_out', 'loop_enabled'], ['reloop', 'loop_enabled']]) leds.push([g, key, ...note[`d${d}.${id}`]]);
    leds.push([g, 'pfl', ...note[`mix.ch${d}.cue`]]);
    for (const [band, i] of [['low', 1], ['mid', 2], ['hi', 3]]) leds.push([`[EqualizerRack1_${g}_Effect1]`, `button_parameter${i}`, ...note[`mix.ch${d}.kill_${band}`]]);
  }
  leds.push(['[EffectRack1_EffectUnit1]', 'group_[Master]_enable', ...note['bfx.onoff']]);
  leds.push(['[Master]', 'headSplit', ...note['mix.hp_mono']]);
  leds.push(['[Main]', 'peak_indicator', 0x90 | FB_CH, IND.master_clip]);
  const vus = [['[Channel1]', 'vu_meter', VU.ch1], ['[Channel2]', 'vu_meter', VU.ch2], ['[Main]', 'vu_meter_left', VU.masterL], ['[Main]', 'vu_meter_right', VU.masterR]];
  const pads = [1, 2].map((d) => ({ pads: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => note[`d${d}.pad${i}`]), modes: Object.fromEntries(['hotcue', 'beatloop', 'sliploop', 'beatjump'].map((m) => [m, note[`d${d}.pm_${m}`]])) }));
  return `// SURGE DJ console -> Mixxx. GENERATED from website/assets/dj/midi-chart.js - edit that, not this.
var SurgeDJ = {};
SurgeDJ.IN = ${JSON.stringify(IN)};
SurgeDJ.LEDS = ${JSON.stringify(leds)};
SurgeDJ.VU = ${JSON.stringify(vus)};
SurgeDJ.DECKS = ${JSON.stringify(pads)};
SurgeDJ.TICKS = ${TICKS_PER_REV};
SurgeDJ.LOOPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
SurgeDJ.ROLLS = [0.0625, 0.125, 0.25, 0.5, 1, 2, 4, 8];
SurgeDJ.JUMPS = [[1, 'backward'], [1, 'forward'], [2, 'backward'], [2, 'forward'], [4, 'backward'], [4, 'forward'], [8, 'backward'], [8, 'forward']];

SurgeDJ.init = function () {
  SurgeDJ.state = { '[Channel1]': { mode: 'hotcue', shift: false, vinyl: true, msb: 64, held: {} }, '[Channel2]': { mode: 'hotcue', shift: false, vinyl: true, msb: 64, held: {} } };
  SurgeDJ.conns = [];
  var watch = function (group, key, fn) {
    var c = engine.makeConnection(group, key, fn);
    if (c) { SurgeDJ.conns.push(c); c.trigger(); }
  };
  SurgeDJ.LEDS.forEach(function (l) {
    watch(l[0], l[1], function (v) { midi.sendShortMsg(l[2], l[3], v > 0 ? 127 : 0); });
  });
  SurgeDJ.VU.forEach(function (m) {
    watch(m[0], m[1], function (v) { midi.sendShortMsg(${hex(0xB0 | FB_CH)}, m[2], Math.round(Math.min(1, v) * 127)); });
  });
  SurgeDJ.DECKS.forEach(function (deck, d) {
    var group = '[Channel' + (d + 1) + ']';
    deck.pads.forEach(function (p, i) {
      watch(group, 'hotcue_' + (i + 1) + '_status', function (v) {
        if (SurgeDJ.state[group].mode === 'hotcue') { midi.sendShortMsg(p[0], p[1], v > 0 ? 127 : 0); }
      });
    });
    SurgeDJ.paintMode(group);
  });
};

SurgeDJ.shutdown = function () {
  SurgeDJ.conns.forEach(function (c) { c.disconnect(); });
  SurgeDJ.LEDS.forEach(function (l) { midi.sendShortMsg(l[2], l[3], 0); });
  SurgeDJ.VU.forEach(function (m) { midi.sendShortMsg(${hex(0xB0 | FB_CH)}, m[2], 0); });
  SurgeDJ.DECKS.forEach(function (deck) {
    deck.pads.forEach(function (p) { midi.sendShortMsg(p[0], p[1], 0); });
    Object.keys(deck.modes).forEach(function (m) { midi.sendShortMsg(deck.modes[m][0], deck.modes[m][1], 0); });
  });
};

SurgeDJ.paintMode = function (group) {
  var d = script.deckFromGroup(group), deck = SurgeDJ.DECKS[d - 1], mode = SurgeDJ.state[group].mode;
  Object.keys(deck.modes).forEach(function (m) { midi.sendShortMsg(deck.modes[m][0], deck.modes[m][1], m === mode ? 127 : 0); });
  deck.pads.forEach(function (p, i) {
    var on = mode === 'hotcue' && engine.getValue(group, 'hotcue_' + (i + 1) + '_status') > 0;
    midi.sendShortMsg(p[0], p[1], on ? 127 : 0);
  });
};

SurgeDJ.padKey = function (group, n) {
  var st = SurgeDJ.state[group];
  if (st.mode === 'beatloop') { return 'beatloop_' + SurgeDJ.LOOPS[n - 1] + '_toggle'; }
  if (st.mode === 'sliploop') { return 'beatlooproll_' + SurgeDJ.ROLLS[n - 1] + '_activate'; }
  if (st.mode === 'beatjump') { return 'beatjump_' + SurgeDJ.JUMPS[n - 1][0] + '_' + SurgeDJ.JUMPS[n - 1][1]; }
  return 'hotcue_' + n + (st.shift ? '_clear' : '_activate');
};

// Every message from the console lands here.
SurgeDJ.input = function (channel, control, value, status) {
  var x = SurgeDJ.IN[status + ':' + control];
  if (!x) { return; }
  var action = x[0], group = x[1], key = x[2], on = value > 0, st = SurgeDJ.state[group];
  var rel = value < 64 ? value : value - 128;
  var deck = st ? script.deckFromGroup(group) : 0;
  if (action === 'tap') {
    engine.setValue(group, key, on ? 1 : 0);
  } else if (action === 'toggle') {
    if (on) { engine.setValue(group, key, engine.getValue(group, key) > 0 ? 0 : 1); }
  } else if (action === 'switch') {
    engine.setValue(group, key, value > 0 ? 1 : 0);
  } else if (action === 'pot') {
    engine.setParameter(group, key, value / 127);
  } else if (action === 'rate') {
    st.msb = value;
  } else if (action === 'ratefine') {
    var raw = st.msb * 128 + value;
    engine.setValue(group, key, Math.max(-1, Math.min(1, (raw - 8192) / 8191)));
  } else if (action === 'range') {
    if (on) {
      var ranges = [0.06, 0.1, 0.16, 1], now = engine.getValue(group, key);
      var next = ranges.filter(function (r) { return r > now + 0.001; })[0];
      engine.setValue(group, key, next === undefined ? ranges[0] : next);
    }
  } else if (action === 'shift') {
    st.shift = on;
  } else if (action === 'mode') {
    if (on) { st.mode = key; SurgeDJ.paintMode(group); }
  } else if (action === 'pad') {
    // release the same key that was pressed, even if mode or shift changed in between
    if (on) { st.held[key] = SurgeDJ.padKey(group, key); }
    if (st.held[key]) { engine.setValue(group, st.held[key], on ? 1 : 0); }
    if (!on) { delete st.held[key]; }
  } else if (action === 'jogmode') {
    if (on) { st.vinyl = !st.vinyl; }
  } else if (action === 'jogtouch') {
    if (on && st.vinyl) { engine.scratchEnable(deck, SurgeDJ.TICKS, 33 + 1 / 3, 1 / 8, 1 / 8 / 32); } else { engine.scratchDisable(deck); }
  } else if (action === 'jogturn') {
    if (engine.isScratching(deck)) { engine.scratchTick(deck, rel); } else { engine.setValue(group, key, rel / 8); }
  } else if (action === 'jogbend') {
    engine.setValue(group, key, rel / 8);
  } else if (action === 'shiftgrid') {
    engine.setValue(group, key + (rel < 0 ? '_earlier' : '_later'), 1);
  } else if (action === 'rotary') {
    engine.setValue(group, key, rel);
  } else if (action === 'assign') {
    // BEAT FX channel selector, printed order A, B, MIC, AUX, 1, 2, MASTER
    var targets = [null, null, '[Microphone]', '[Auxiliary1]', '[Channel1]', '[Channel2]', '[Master]'];
    var pick = Math.round(value / 127 * 6);
    targets.forEach(function (t, i) { if (t) { engine.setValue(group, 'group_' + t + '_enable', i === pick ? 1 : 0); } });
  }
};
`;
}

function mixxxXml(chart) {
  const table = mixxxTable(chart), blocks = [];
  for (const e of chart) {
    if (!table[e.id]) continue;
    for (const num of e.kind === 'cc14' ? [e.num, e.lsb] : [e.num]) {
      blocks.push(`      <control>
        <group>${table[e.id][1]}</group>
        <key>SurgeDJ.input</key>
        <description>${e.id}</description>
        <status>${hex((e.kind === 'note' ? 0x90 : 0xB0) | e.ch)}</status>
        <midino>${hex(num)}</midino>
        <options><script-binding/></options>
      </control>`);
    }
  }
  return `<?xml version="1.0" encoding="utf-8"?>
<MixxxControllerPreset mixxxVersion="2.4" schemaVersion="1">
  <info>
    <name>SURGE DJ console</name>
    <author>SURGE Syndicate</author>
    <description>SURGE DJ web console over a virtual MIDI port (loopMIDI / IAC Driver)</description>
  </info>
  <controller id="SURGE">
    <scriptfiles>
      <file filename="SURGE-DJ-scripts.js" functionprefix="SurgeDJ"/>
    </scriptfiles>
    <controls>
${blocks.join('\n')}
    </controls>
    <outputs/>
  </controller>
</MixxxControllerPreset>
`;
}

// ---------------------------------------------------------------- chart files
const msg = (e) => {
  if (e.kind === 'note') return `Note On ch${e.ch + 1} #${e.num} (${hex(0x90 | e.ch)} ${hex(e.num)}), 127 / 0`;
  if (e.kind === 'cc14') return `CC ch${e.ch + 1} #${e.num} (MSB) + #${e.lsb} (LSB), 14-bit, centre 8192`;
  const what = e.kind === 'rel' ? 'relative: 1..63 forward, 127..65 back' : e.values ? e.positions.map((p, i) => `${Math.round(i / (e.values.length - 1) * 127)}=${p}`).join(', ') : '0..127';
  return `CC ch${e.ch + 1} #${e.num} (${hex(0xB0 | e.ch)} ${hex(e.num)}), ${what}`;
};

function chartRows(chart, rig) {
  const mix = mixxxTable(chart), rows = [], seen = new Set();
  const label = (id) => chart.find((c) => c.id === id)?.label;
  for (const r of rigRows(rig, chart)) {
    if (!r.messages.length) { rows.push([r.name, '-', r.label || r.name, '-', r.note, '-']); continue; }
    for (const m of r.messages) {
      seen.add(m.id);
      rows.push([r.name, m.id, label(m.id) || r.label || r.name, m.dir, msg(m), mix[m.id] ? `${mix[m.id][1]} ${mix[m.id][2]}`.trim() : '-']);
    }
  }
  // controls that only exist on the console's touchscreen
  for (const e of chart) if (!seen.has(e.id)) rows.push(['(touchscreen)', e.id, e.label, e.kind === 'note' ? 'out + in (LED)' : 'out', msg(e), mix[e.id] ? `${mix[e.id][1]} ${mix[e.id][2]}`.trim() : '-']);
  return rows;
}

const HEAD = ['console part', 'control id', 'label', 'direction', 'MIDI message', 'Mixxx target'];

export function files(chart, rig) {
  const rows = chartRows(chart, rig);
  const csv = [HEAD, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n') + '\n';
  const md = `# SURGE DJ — MIDI implementation chart

Generated from \`midi-chart.js\`. Channel 1 = deck 1, channel 2 = deck 2, channel 3 = mixer, FX, browser.
Channels are shown 1-16, hex status bytes are what goes over the wire.

## Feedback the console understands (software -> console)

- Any button or pad note above, sent back with velocity > 0, lights that control; velocity 0 clears it. \`d1.play\` / \`d2.play\` also set the deck's playing state.
- VU meters, CC on channel ${FB_CH + 1}: ${Object.entries(VU).map(([k, v]) => `#${v} ${k}`).join(', ')} (0..127).
- Indicators, notes on channel ${FB_CH + 1}: ${Object.entries(IND).map(([k, v]) => `#${v} ${k}`).join(', ')}.

## Chart

| ${HEAD.join(' | ')} |
|${HEAD.map(() => '---').join('|')}|
${rows.map((r) => `| ${r.map((c) => String(c).replace(/\|/g, '/')).join(' | ')} |`).join('\n')}
`;
  return { 'surge-midi-chart.csv': csv, 'surge-midi-chart.md': md, 'SURGE-DJ.midi.xml': mixxxXml(chart), 'SURGE-DJ-scripts.js': mixxxScript(chart) };
}
