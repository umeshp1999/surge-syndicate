// SURGE DJ touchscreen painter: draws screen-core's regions and the deck data on a 1280x800 canvas.
import { W, H, scrollFor, visible, tempoLabel, timerLeft, TEMPO_RANGES } from './screen-core.js';
import { keyCompatible } from './key-core.js';
import { FX_CH_LABELS, FX_CH_ORDER } from './bind-core.js';

// BLOOD is for graphics; text on black uses RED_TXT and text on a red tile uses white over RED_FILL (contrast >= 4.5, tested)
const RED_TXT = '#ff4750', RED_FILL = '#c4101b';
const BONE = '#ebe8e1', BLOOD = '#e3141f', STEEL = '#8d939c', INK = '#050507', PANEL = '#111116', LINE = '#2a2a32', BLUE = '#4a78ff';
const FONT = "'Tektur','Michroma','Segoe UI',system-ui,sans-serif";
const PAD_NAMES = { hotcue: 'HOT CUE', gatecue: 'GATE CUE', beatloop: 'BEAT LOOP', beatloop2: 'BEAT LOOP 2', sliploop: 'SLIP LOOP', releasefx: 'RELEASE FX', beatjump: 'BEAT JUMP', beatjump2: 'BEAT JUMP 2', stems: 'STEMS' };
export const PAD_LABELS = {
  hotcue: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], gatecue: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
  beatloop: ['1/4', '1/2', '1', '2', '4', '8', '16', '32'], beatloop2: ['3/4', '1', '3/2', '3', '5', '6', '7', '9'],
  sliploop: ['1/16', '1/8', '1/4', '1/2', '1', '2', '1/3', '3/4'],
  releasefx: ['V.BRAKE S', 'B.SPIN S', 'ECHO OUT', 'MUTE', 'V.BRAKE L', 'B.SPIN L', 'BUILD UP', 'DUCK'],
  beatjump: ['<1', '1>', '<2', '2>', '<4', '4>', '<8', '8>'], beatjump2: ['<1/2', '1/2>', '<2', '2>', '<4', '4>', '<16', '16>'],
  stems: ['DRUMS', 'BASS', 'MELODY', 'FX', 'S DRUMS', 'S BASS', 'S MELODY', 'S FX'], // pads 1-4 mute, 5-8 solo (task 65)
};

const WAVE_PALETTES = { '3band': [BLOOD, '#8f2f38', BONE], rgb: ['#ff3b30', '#35d07f', '#4a78ff'], blue: ['#1d3fbf', '#4a78ff', '#b9ccff'] };
export const HOT_CUE_COLORS = ['#35d07f', '#4a78ff', '#ebe8e1', '#e3141f', '#ff7a10', '#ff4fa0', '#ffd400', '#22d3ee']; // A..H
const hotColor = (ui, h, i) => (ui.hotCueColor ? HOT_CUE_COLORS[i] : h.loop ? '#ff8a00' : '#35d07f');
const DIM_INK = '#4a4d55';

export const clock = (s, cs = false) => {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${cs ? r.toFixed(1).padStart(4, '0') : String(Math.floor(r)).padStart(2, '0')}`;
};

export function createPainter(canvas) {
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  let scale = 1;                                           // canvas px per LCD unit (task 121: follows the zoom on the 3D console)
  const text = (str, x, y, size, color = BONE, align = 'left', weight = 500, max) => {
    g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(str, x, y, max);
  };
  const box = (r, fill, stroke, lw = 2) => {
    g.fillStyle = fill; g.fillRect(r.x, r.y, r.w, r.h);
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.strokeRect(r.x + lw / 2, r.y + lw / 2, r.w - lw, r.h - lw); }
  };

  function button(r) {
    box(r, r.active ? RED_FILL : PANEL, r.active ? RED_FILL : LINE);
    const ink = r.active ? '#ffffff' : BONE, cx = r.x + r.w / 2;
    if (r.sub) {
      text(r.label, cx, r.y + r.h * 0.34, 26, ink, 'center', 500, r.w - 16);
      text(r.sub, cx, r.y + r.h * 0.7, 34, ink, 'center', 700, r.w - 16);
    } else text(r.label, cx, r.y + r.h / 2, r.style === 'key' ? 40 : 30, ink, 'center', 600, r.w - 14);
  }

  // detail waveform scrolling under a fixed playhead
  function zoomWave(r, deck, track, ui, t) {
    box(r, '#08080b', deck.n === ui.active ? '#55555f' : LINE);
    if (!track) { text('NO TRACK  -  LOAD ONE FROM BROWSE', r.x + r.w / 2, r.y + r.h / 2, 30, STEEL, 'center'); return; }
    const playX = r.x + r.w * (ui.wavePos === 'center' ? 0.5 : 0.33), pxPerS = r.w / ui.zoom, now = deck.time, mid = r.y + r.h / 2, amp = r.h * 0.46;
    const w = track.wave;
    if (w) for (let x = r.x; x < r.x + r.w; x += 3) {
      const s = now + (x - playX) / pxPerS;
      if (s < 0 || s >= deck.seconds) continue;
      const i0 = Math.floor(s * w.rate), i1 = Math.max(i0 + 1, Math.floor((s + 3 / pxPerS) * w.rate));
      let lo = 0, mi = 0, hi = 0;
      for (let i = i0; i < i1 && i < w.low.length; i++) { if (w.low[i] > lo) lo = w.low[i]; if (w.mid[i] > mi) mi = w.mid[i]; if (w.high[i] > hi) hi = w.high[i]; }
      const bar = (v, color) => { const h = Math.min(1, v) * amp; g.fillStyle = color; g.fillRect(x, mid - h, 2, h * 2); };
      const [cl, cm, ch] = WAVE_PALETTES[ui.waveColor] || WAVE_PALETTES['3band'];
      bar(lo, cl); bar(mi * 0.9, cm); bar(hi * 0.8, ch);
    }
    const beat = 60 / (deck.bpm || 120), first = deck.firstBeat ?? (track.firstBeat || 0); // seconds, grid nudges and tempo changes included
    for (let k = Math.ceil((now - (playX - r.x) / pxPerS - first) / beat); ; k++) {
      const x = playX + (first + k * beat - now) * pxPerS;
      if (x > r.x + r.w) break;
      const bar = ((k % 4) + 4) % 4 === 0;
      g.fillStyle = bar ? BLOOD : '#ffffff55';
      g.fillRect(x, r.y, 2, bar ? 18 : 10); g.fillRect(x, r.y + r.h - (bar ? 18 : 10), 2, bar ? 18 : 10);
    }
    const mark = (pos, color, label) => {
      const x = playX + (pos / deck.len * deck.seconds - now) * pxPerS;
      if (x < r.x || x > r.x + r.w - 26) return;
      g.fillStyle = color; g.fillRect(x, r.y, 3, r.h); g.fillRect(x, r.y, 26, 26);
      text(label, x + 13, r.y + 14, 20, '#000', 'center', 700);
    };
    if (deck.loop.on) {
      const x0 = playX + (deck.loop.in / deck.len * deck.seconds - now) * pxPerS, x1 = playX + (deck.loop.out / deck.len * deck.seconds - now) * pxPerS;
      g.fillStyle = '#ff9a1f40'; g.fillRect(Math.max(r.x, x0), r.y, Math.min(r.x + r.w, x1) - Math.max(r.x, x0), r.h);
    }
    mark(deck.cue, '#ffb000', '>');
    deck.hotcues.forEach((h, i) => h && mark(h.pos, hotColor(ui, h, i), 'ABCDEFGH'[i]));
    g.fillStyle = BONE; g.fillRect(playX - 2, r.y, 4, r.h);
  }

  function overview(r, deck, track, ui, t) {
    box(r, '#0b0b0f', LINE, 1);
    if (!track) return;
    const played = deck.pos / deck.len, w = track.wave;
    if (w) for (let x = 0; x < r.w; x += 3) {
      const i0 = Math.floor(x / r.w * w.low.length), i1 = Math.floor((x + 3) / r.w * w.low.length);
      let v = 0;
      for (let i = i0; i < i1; i += 2) v = Math.max(v, w.low[i] + w.mid[i] * 0.5);
      const h = Math.min(1, v) * (r.h - 10);
      const past = x / r.w < played;
      const lit = deck.timeRemain ? !past : past;
      g.fillStyle = ui.waveColor === 'blue' ? (lit ? '#b9ccff' : '#2b3f86') : lit ? BONE : '#5a5d66';
      g.fillRect(r.x + x, r.y + r.h - 4 - h, 2, h);
    }
    deck.hotcues.forEach((h, i) => { if (h) { g.fillStyle = hotColor(ui, h, i); g.fillRect(r.x + h.pos / deck.len * r.w - 2, r.y, 5, 14); } });
    // divisions: TIME SCALE every 30 s, PHRASE every 16 bars
    const step = ui.waveDiv === 'time' ? 30 : 64 * 60 / (deck.bpm || 120), first = ui.waveDiv === 'time' ? 0 : deck.firstBeat || 0;
    g.fillStyle = '#ffffff88';
    for (let s = first + step; s < deck.seconds; s += step) g.fillRect(r.x + s / deck.seconds * r.w, r.y + r.h - 12, 2, 12);
    // under 30 s left the overall waveform blinks, faster under 15 s (at most 2 Hz)
    const left = deck.seconds - deck.time;
    if (deck.playing && left < 30 && (t * (left < 15 ? 2 : 1)) % 1 < 0.5) { g.strokeStyle = BLOOD; g.lineWidth = 6; g.strokeRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6); }
    g.fillStyle = BLOOD; g.fillRect(r.x + played * r.w - 2, r.y, 4, r.h);
  }

  function deckStrip(model, n, y) {
    const d = model.state.decks[n - 1], t = model.tracks[n - 1];
    const chip = (x, w, label, on, color = BLOOD) => {
      box({ x, y: y + 34, w, h: 28 }, on ? color : '#17171d');
      text(label, x + w / 2, y + 49, 19, on ? '#fff' : STEEL, 'center', 600, w - 6);
    };
    text(d.name ? d.name.toUpperCase() : 'EMPTY DECK', 170, y + 18, 28, BONE, 'left', 700, 360);
    chip(170, 118, `QUANTIZE ${d.quantBeat === 1 ? '1' : `1/${1 / d.quantBeat}`}`, d.quantize);
    chip(292, 72, 'AUTO CUE', d.autoCue, '#6b1118');
    chip(368, 78, 'A.HOT CUE', d.hotcueAutoload, '#6b1118');
    chip(450, 46, 'SYNC', d.sync, BLUE);
    chip(500, 70, 'MASTER', model.state.master === n, '#b06d00');
    if (t?.key) text(`KEY ${t.key.replace(' minor', 'm').replace(' major', '')}`, 540, y + 18, 22, STEEL, 'left', 600, 90);
    const bpm = d.name ? d.bpmNow.toFixed(1) : '---';
    text(bpm, 710, y + 28, 46, BONE, 'center', 700);
    text(`BPM  ${d.ratio >= 1 ? '+' : ''}${((d.ratio - 1) * 100).toFixed(2)}%  ${tempoLabel(d.range)}${d.keylock ? '  MT' : ''}`, 710, y + 56, 18, STEEL, 'center');
    const time = d.name ? clock(d.timeRemain ? d.seconds - d.time : d.time, true) : '--:--';
    text(`${d.timeRemain ? '-' : ''}${time}`, 1062, y + 30, 44, BONE, 'right', 700);
    text(d.timeRemain ? 'REMAIN' : 'TIME', 1062, y + 58, 17, STEEL, 'right');
    const beats1 = d.loop.on ? Math.round((d.loop.out - d.loop.in) / d.len * d.seconds / (60 / (d.bpm || 120))) : 0;
    const flags = [d.loop.on ? `LOOP ${beats1 || ''}`.trim() : '', d.slip ? 'SLIP' : '', d.reverse ? 'REV' : ''].filter(Boolean).join(' ');
    text(flags, 1090, y + 49, 19, d.loop.on ? '#ff9a1f' : RED_TXT, 'left', 700, 84);
    if (d.name) {
      text(`${String(d.trackNo).padStart(3, '0')}  ${d.playMode.replace('_', ' ').toUpperCase()}`, 1090, y + 16, 15, STEEL, 'left', 600, 86);
      const mx = model.state.mixer, side = n === 1 ? 1 - mx.xf : mx.xf;
      if (model.ui.onAir !== false && d.playing && mx.ch[n - 1].fader > 0.02 && (mx.xfCurve === 0 || side > 0.02)) text('ON AIR', 1186, y + 16, 18, RED_TXT, 'left', 700, 82);
      const next = [...d.memory.map((m) => m.pos), ...d.hotcues.filter(Boolean).map((h) => h.pos)].filter((p) => p > d.pos).sort((a, b) => a - b)[0];
      if (next !== undefined) { const beats = Math.floor((next - d.pos) / d.len * d.seconds / (60 / (d.bpm || 120))); text(`${Math.floor(beats / 4)}.${beats % 4} BARS`, 900, y + 58, 16, STEEL, 'center', 600, 90); }
    }
    // beat phase: four boxes, the current beat filled
    const b = d.name ? (Math.floor((d.time - (d.firstBeat ?? (t?.firstBeat || 0))) /(60 / (d.bpm || 120))) % 4 + 4) % 4 : -1;
    for (let i = 0; i < 4; i++) box({ x: 1180 + i * 23, y: y + 36, w: 19, h: 26 }, i === b ? (i === 0 ? BLOOD : BONE) : '#1d1d24');
  }

  function statusPanel(r, model) {
    const d = model.state.decks[r.deck - 1];
    box(r, PANEL, LINE);
    text(`DECK ${r.deck}  ${PAD_NAMES[d.padMode]}`, r.x + 14, r.y + 22, 24, RED_TXT, 'left', 700);
    PAD_LABELS[d.padMode].forEach((label, i) => {
      const tight = r.h < 120, x = r.x + 10 + (i % 4) * 153, y = r.y + (tight ? 36 : 42) + Math.floor(i / 4) * (tight ? 33 : 40);
      const set = d.padMode.includes('cue') ? !!d.hotcues[i] : d.padActive === i;
      const h = r.h < 120 ? 31 : 36, hot = model.ui.hotCueColor && d.padMode.includes('cue');
      box({ x, y, w: 146, h }, set ? (hot ? HOT_CUE_COLORS[i] : d.padMode.includes('cue') ? '#1d6b45' : RED_FILL) : '#1a1a21');
      text(label, x + 73, y + h / 2 + 1, 22, set ? '#fff' : STEEL, 'center', 600, 140);
    });
  }

  function row(r, model) {
    const t = model.library[r.track];
    box(r, r.active ? '#2a0b0f' : PANEL, r.active ? BLOOD : LINE);
    const tagged = model.state.lib.tags.includes(r.track);
    text(t.name.toUpperCase(), r.x + 14, r.y + r.h / 2, 28, model.state.lib.history?.includes(r.track) ? '#35d07f' : BONE, 'left', 600, r.w - 420);
    const master = model.tracks[(model.state.master || 1) - 1];
    if (t.key) text(t.key.replace(' minor', 'm').replace(' major', ''), r.x + r.w - 330, r.y + r.h / 2, 24, keyCompatible(master?.key, t.key) ? '#35d07f' : STEEL, 'right');
    if (t.rating) text('*'.repeat(t.rating), r.x + r.w - 14, r.y + 18, 22, '#ffb000', 'right', 700);
    text(`${t.bpm.toFixed(0)} BPM`, r.x + r.w - 190, r.y + r.h / 2, 30, STEEL, 'right', 600);
    text(clock(t.seconds), r.x + r.w - 70, r.y + r.h / 2, 26, STEEL, 'right');
    if (tagged) text('TAG', r.x + r.w - 14, r.y + r.h - 18, 18, RED_TXT, 'right', 700);
  }

  // imported library row: folder / playlist, or a track with its BPM, key, length and prepared cues
  function rbRow(r) {
    const { kind, name, count, track: t, found } = r.row, cy = r.y + r.h / 2;
    box(r, r.active ? '#2a0b0f' : PANEL, r.active ? BLOOD : LINE);
    if (kind !== 'track') {
      text(kind === 'folder' ? 'FOLDER' : 'LIST', r.x + 14, cy, 20, RED_TXT, 'left', 700, 90);
      text(name.toUpperCase(), r.x + 124, cy, 30, BONE, 'left', 600, 860);
      text(`${count}  >`, r.x + r.w - 16, cy, 30, STEEL, 'right', 600, 200);
      return;
    }
    const hot = t.cues.hot.filter(Boolean).length, mem = t.cues.mem.length;
    text(name.toUpperCase(), r.x + 14, r.y + 34, 28, found || !r.folder ? BONE : STEEL, 'left', 600, 740);
    text((t.artist || '-').toUpperCase(), r.x + 14, r.y + 72, 20, STEEL, 'left', 500, 420);
    text(`${hot} HOT  ${mem} MEM${t.grid.length ? '  GRID' : ''}`, r.x + 460, r.y + 72, 20, hot || mem ? '#35d07f' : STEEL, 'left', 600, 300);
    if (r.folder && !found) text('NO FILE', r.x + 800, r.y + 72, 20, '#ffb000', 'left', 700, 140);
    text(t.key, r.x + 1000, cy, 28, STEEL, 'right', 600, 90);
    text(t.bpm ? `${t.bpm.toFixed(1)} BPM` : '- BPM', r.x + 1150, cy, 28, BONE, 'right', 600, 140);
    text(clock(t.seconds), r.x + r.w - 14, cy, 24, STEEL, 'right', 500, 90);
  }

  function preview(r, model) {
    const t = model.library[r.track];
    box(r, '#0b0b0f', LINE, 1);
    const w = t.wave;
    if (w) for (let x = 0; x < r.w - 8; x += 4) {
      const i = Math.floor(x / r.w * w.low.length), h = Math.min(1, (w.low[i] || 0) + (w.mid[i] || 0) * 0.5) * (r.h - 16);
      g.fillStyle = BLUE; g.fillRect(r.x + 4 + x, r.y + r.h / 2 - h / 2, 3, h);
    }
  }

  function jumpPanel(model) {
    const d = model.state.decks[model.ui.info - 1], t = model.tracks[model.ui.info - 1];
    const lines = d.name ? [['TITLE', d.name], ['BPM', d.bpm.toFixed(1)], ['KEY', t?.key || '-'], ['GENRE', t?.genre || '-'], ['LENGTH', clock(d.seconds)], ['HOT CUES', String(d.hotcues.filter(Boolean).length)], ['MEMORY CUES', String(d.memory.length)], ['COMMENT', t?.comment || '-']] : [['DECK', 'EMPTY']];
    const y0 = model.ui.compact ? 244 : 204, step = model.ui.compact ? 48 : 52;
    lines.forEach(([k, v], i) => { text(k, 40, y0 + i * step, 24, STEEL); text(String(v).toUpperCase(), 300, y0 + i * step, 30, BONE, 'left', 600, 340); });
    if (d.name) text('RATING', 660, model.ui.compact ? 496 : 472, 26, STEEL);
  }

  const TITLES = { source: 'SOURCE', browse: 'BROWSE', playlist: 'PLAYLIST', tag_list: 'TAG LIST', search: 'SEARCH', info: 'INFO', shortcut: 'SHORTCUT', utility: 'UTILITY', filter: 'TRACK FILTER', cues: 'CUE / LOOP LIST', waveform: '' };

  function paint(model, regions) {
    const { ui, state } = model, s = ui.screen;
    g.setTransform?.(scale, 0, 0, scale, 0, 0);
    g.fillStyle = INK; g.fillRect(0, 0, W, H);
    if (model.saver) { // screen saver: a dim wordmark, any touch wakes it
      text('SURGE DJ', W / 2, H / 2, 90, DIM_INK, 'center', 700, W - 80);
      return;
    }
    if (state.ext && s !== 'source') { // the internal decks are idle: showing their tracks would mislead
      regions.forEach(button);
      text('CONTROLLED BY YOUR SOFTWARE', W / 2, H / 2 - 30, 52, BONE, 'center', 700, W - 80);
      text('SOURCE  >  SOFTWARE CONTROL  TO SWITCH BACK', W / 2, H / 2 + 50, 26, STEEL, 'center', 500, W - 80);
      return;
    }
    const headY = ui.compact ? 56 : 36;
    if (TITLES[s]) text(TITLES[s], 740, headY, 34, RED_TXT, 'center', 700, 220);
    if (model.rec) text(`REC ${clock(model.rec)}`, s === 'waveform' ? 668 : 925, headY, s === 'waveform' ? 22 : 26, RED_TXT, 'center', 700, s === 'waveform' ? 118 : 130);
    else if (s === 'waveform') text('SURGE', 668, headY, 30, RED_TXT, 'center', 700, 118);
    if (s === 'waveform') for (const r of regions) if (r.style === 'deck') deckStrip(model, r.deck, r.y);
    for (const r of regions) {
      if (r.style === 'zoomwave') zoomWave(r, state.decks[r.deck - 1], model.tracks[r.deck - 1], ui, model.t);
      else if (r.style === 'overview') overview(r, state.decks[r.deck - 1], model.tracks[r.deck - 1], ui, model.t);
      else if (r.style === 'timer') {
        const t = ui.timer, left = t ? timerLeft(t, model.t) : 0, red = t && left < 300;
        box(r, PANEL, red ? BLOOD : LINE);
        text(t ? clock(left) : 'TIMER', r.x + r.w / 2, r.y + r.h / 2, t ? 30 : 22, red ? RED_TXT : BONE, 'center', 700, r.w - 10);
      } else if (r.style === 'star') {
        const rating = model.library[state.decks[ui.info - 1].trackNo - 1]?.rating || 0, on = r.star <= rating;
        box(r, on ? '#3a2a05' : PANEL, on ? '#ffb000' : LINE);
        text(String(r.star), r.x + r.w / 2, r.y + r.h / 2, 44, on ? '#ffb000' : STEEL, 'center', 700);
      } else if (r.style === 'jumplabel') {
        const name = model.library[visible(model)[state.lib.cursor]]?.name || '';
        box(r, '#2a0b0f', BLOOD);
        text(state.lib.sort === 'name' ? `ALPHABET JUMP  ${name.charAt(0).toUpperCase()}` : `PAGE JUMP  ${state.lib.cursor + 1}`, r.x + r.w / 2, r.y + r.h / 2, 28, BONE, 'center', 700, r.w - 16);
      }
      else if (r.style === 'deck') { box(r, ui.active === r.deck ? RED_FILL : PANEL, LINE); text(`DECK ${r.deck}`, r.x + r.w / 2, r.y + r.h / 2, 30, '#ffffff', 'center', 700); }
      else if (r.style === 'time') box(r, '#00000000', LINE, 1);
      else if (r.style === 'status') statusPanel(r, model);
      else if (r.style === 'deckstat') {
        const d = state.decks[r.deck - 1];
        box(r, PANEL, d.playing ? BLOOD : LINE);
        text(`DECK ${r.deck}  ${d.name ? d.name.toUpperCase() : 'EMPTY'}`, r.x + 16, r.y + 32, 26, BONE, 'left', 700, r.w - 32);
        text(d.name ? `${d.bpmNow.toFixed(1)} BPM    ${clock(d.time)} / ${clock(d.seconds)}    ${d.playing ? 'PLAY' : 'PAUSE'}` : '---', r.x + 16, r.y + 76, 24, STEEL, 'left', 600, r.w - 32);
      }
      else if (r.style === 'xpad') {
        box(r, '#14060a', BLOOD);
        text('X-PAD   TIME >   LEVEL ^', r.x + r.w / 2, r.y + 26, 24, STEEL, 'center', 600);
        const tight = r.h < 120, b = state.bfx;
        text(`${b.name}  ${Math.round(b.timeSec * 1000)} ms  ${b.on ? 'ON' : ''}`, r.x + r.w / 2, r.y + (tight ? 56 : 70), 34, b.on ? BONE : STEEL, 'center', 700, r.w - 20);
        text(`CH ${FX_CH_LABELS[FX_CH_ORDER.indexOf(b.channel)] ?? b.channel}   BPM ${b.bpm.toFixed(1)}${b.tapped ? '  TAP' : ''}`, r.x + r.w / 2, r.y + (tight ? 86 : 104), 22, b.tapped ? '#35d07f' : STEEL, 'center', 600, r.w - 20);
      } else if (r.style === 'row') row(r, model);
      else if (r.style === 'preview') preview(r, model);
      else if (r.style === 'rbrow') rbRow(r);
      else if (r.style === 'tile') {
        box(r, r.fill || PANEL, LINE);
        text(r.label, r.x + r.w / 2, r.y + r.h * 0.4, 34, BONE, 'center', 700, r.w - 20);
        text(r.sub, r.x + r.w / 2, r.y + r.h * 0.72, 22, STEEL, 'center', 500, r.w - 20);
      } else button(r);
    }
    if (s === 'info') jumpPanel(model);
    if (s === 'playlist' && model.rb) {
      const labelY = ui.compact ? 130 : 100; // phone: the header buttons are 104 tall, rows start at 152
      text(model.rb.title.toUpperCase(), 14, labelY, 24, STEEL, 'left', 600, 900);
      text(model.rb.rows.length ? `${model.rb.cursor + 1} / ${model.rb.rows.length}` : 'EMPTY', 1266, labelY, 22, STEEL, 'right', 600, 200);
    }
    if (s === 'search') text(`> ${(state.lib.query || '').toUpperCase()}_`, 30, ui.compact ? 130 : 110, ui.compact ? 32 : 40, BONE, 'left', 700);
    if ((s === 'browse' || s === 'tag_list' || s === 'search') && !visible(model).length && !state.lib.menu) {
      text(s === 'tag_list' ? 'TAG LIST IS EMPTY' : model.library.length ? 'NO MATCH' : 'NO TRACKS YET  -  OPEN SOURCE', 640, s === 'search' ? 250 : 320, 38, STEEL, 'center', 600);
    }
    // model.status is NOT painted here: it printed over tiles and waveforms. The page shows it in its own strip (dj.html #status).
  }
  /** Resize the canvas to k px per LCD unit (resizing clears it: the caller repaints). True when it changed. */
  paint.setScale = (k) => { if (k === scale) return false; scale = k; canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); return true; };
  paint.scale = () => scale;
  return paint;
}
export { scrollFor, TEMPO_RANGES };
