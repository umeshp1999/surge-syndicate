// SURGE DJ touchscreen: which screen is up, what is on it (hit regions in 1280x800) and what a touch does.
// Information architecture follows _research/08 section 3. No DOM (node --test); screen-draw.js paints it.
import { TEMPO_RANGES } from './core.js';

export const W = 1280, H = 800;
export const SCREENS = ['waveform', 'source', 'browse', 'playlist', 'tag_list', 'search', 'info', 'shortcut', 'utility', 'filter', 'cues'];
export const ROWS = 5;
/** Compact (phone) layout: smallest touch target in LCD px. 96 px of the 1280x800 screen is 45 CSS px at 390 wide. */
export const MIN_TARGET = 96;
const DECKS = ['d1', 'd2'];
export const SCREEN_IDS = [
  ...DECKS.flatMap((d) => ['quantize_beat', 'auto_cue', 'time_mode', 'play_mode', 'load_lock', 'needle', 'grid_shift', 'grid_snap', 'grid_reset', 'grid_apply', 'hotcue_autoload', 'needle_lock', 'cue_level', 'vsa_mode'].map((s) => `${d}.${s}`)),
  'br.rating', 'br.filter_bpm', 'br.filter_key', 'br.filter_rating',
  ...[1, 2].flatMap((n) => ['hi', 'mid', 'low'].map((b) => `mix.ch${n}.kill_${b}`)),
  'br.preview', 'bfx.quantize', 'mix.ch_fader_curve', 'mix.eq_mode', 'mix.master_attenuator', 'mix.booth_attenuator', 'mix.hp_mono',
];
export const PLAY_MODES = ['single', 'continue', 'repeat', 'all_repeat'];
export const QUANT_VALUES = [0.125, 0.25, 0.5, 1];
export const CUE_LEVELS = [0, -36, -42, -48, -54, -60, -66, -72, -78]; // 0 = MEMORY
export const VSA_MODES = ['touch_release', 'touch', 'release'];
export const WAVE_COLORS = ['3band', 'rgb', 'blue'];
export const BACKGROUNDS = ['#111116', '#1c0d10', '#0d1220', '#101a14'];
export const SORTS = ['track', 'name', 'bpm', 'key', 'history'];
export const TIMER_MINUTES = [30, 60, 90, 120];

// display settings (UI only, saved by MY SETTINGS); engine settings live in core.js
const UI_SETTINGS = ['waveColor', 'bg', 'hotCueColor', 'slipFlash', 'onAir', 'waveDiv', 'wavePos', 'bright', 'jogBright', 'saver'];
export const initUi = () => ({ screen: 'waveform', tab: 'status', zoom: 8, gridMode: false, utilTab: 0, active: 1, info: 1, bright: 3, jogBright: 3, wavePos: 'left', shift: false,
  waveColor: '3band', bg: 0, hotCueColor: false, slipFlash: false, onAir: true, waveDiv: 'phrase', saver: true, jump: false, timer: null, compact: false });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const press = (id) => ({ id, k: 'press' });
const set = (id, v) => ({ id, k: 'set', v });
const turn = (id, v) => ({ id, k: 'turn', v });
const res = (engine = [], ui, app, arg) => ({ engine, ui, app, arg });

export const hit = (regions, x, y) => regions.find((r) => !r.display && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null;
const merge = (r, model) => ({ engine: r?.engine || [], ui: r?.ui || model.ui, app: r?.app, arg: r?.arg });
export const touch = (region, x, y, model) => merge(region?.on?.(x, y), model);
export const drag = (region, x, y, model) => merge(region?.onDrag?.(x, y), model);
export const hold = (region, model) => merge(region?.onHold?.(), model);
export const lift = (region, model) => merge(region?.onUp?.(), model);

export function button(ui, id) {
  const go = (screen) => ({ ...ui, screen: ui.screen === screen ? 'waveform' : screen, gridMode: false, jump: false });
  const map = { 'br.source': 'source', 'br.browse': 'browse', 'br.tag_list': 'tag_list', 'br.playlist': 'playlist', 'br.search': 'search', 'br.shortcut': 'shortcut' };
  if (map[id]) return go(map[id]);
  if (id === 'br.back') return { ...ui, screen: 'waveform', gridMode: false, jump: false };
  if (id === 'br.load1' || id === 'br.load2') return { ...ui, screen: 'waveform', jump: false };
  return ui;
}

const trackList_ = (ui) => ui.screen === 'browse' || ui.screen === 'tag_list';
export function holdButton(ui, id) {
  if (id === 'br.menu') return { ...ui, screen: 'utility' };
  if (id === 'br.track_filter') return { ...ui, screen: 'filter' };
  if (id === 'br.back') return { ...ui, screen: 'waveform', gridMode: false, jump: false };
  if (id === 'br.rotary_press' && ui.screen === 'waveform') return { ...ui, gridMode: !ui.gridMode };
  if (id === 'br.rotary_press' && trackList_(ui)) return { ...ui, jump: !ui.jump };
  return ui;
}

const initial = (t) => String(t?.name || '').charAt(0).toUpperCase();
/** Rows the cursor moves in ALPHABET JUMP (title order: next / previous initial) or PAGE JUMP (other orders). */
function jumpDelta(model, dir) {
  if (model.state.lib.sort !== 'name') return dir * ROWS;
  const list = visible(model).map((i) => initial(model.library[i])), at = model.state.lib.cursor;
  let j = at;
  if (dir > 0) { while (j < list.length - 1 && list[j] === list[at]) j++; }
  else {
    j = at - 1;
    while (j >= 0 && list[j] === list[at]) j--;
    while (j > 0 && list[j - 1] === list[j]) j--;
    j = Math.max(0, j);
  }
  return j - at;
}

function rate(model, stars) {
  const d = model.state.decks[model.ui.info - 1];
  return d.trackNo ? [set('br.rating', [d.trackNo - 1, clamp(stars, 0, 5)])] : [];
}

export function rotary(ui, dir, deck = ui.active, model) {
  if (ui.screen === 'info' && model) { // INFO: the rotary edits the star rating
    const d = model.state.decks[ui.info - 1];
    return res(rate({ ...model, ui }, (model.library[d.trackNo - 1]?.rating || 0) + dir), ui);
  }
  if (ui.screen !== 'waveform') return res([turn('br.rotary', ui.jump && trackList_(ui) && model ? jumpDelta(model, dir) : dir)], ui);
  if (ui.gridMode) return res([turn(`d${deck}.grid_shift`, dir)], ui);
  return res([], { ...ui, zoom: clamp(dir > 0 ? ui.zoom / 1.25 : ui.zoom * 1.25, 2, 32) });
}

// ---- countdown timer (set length): tap cycles 30/60/90/120/off, hold pauses
export const timerLeft = (timer, t) => (timer.left ?? Math.max(0, timer.min * 60 - (t - timer.at)));
export function timerCycle(timer, t) {
  const min = TIMER_MINUTES[timer ? TIMER_MINUTES.indexOf(timer.min) + 1 : 0];
  return min ? { min, at: t, left: null } : null;
}
export function timerPause(timer, t) {
  if (!timer) return null;
  return timer.left === null ? { ...timer, left: timerLeft(timer, t) } : { ...timer, at: t - (timer.min * 60 - timer.left), left: null };
}

// ---- MY SETTINGS
const DECK_SETTINGS = [['autoCue', 'auto_cue'], ['timeRemain', 'time_mode'], ['loadLock', 'load_lock'], ['hotcueAutoload', 'hotcue_autoload'], ['needleLock', 'needle_lock'], ['vinylAdj', 'vinyl_speed_adj'],
  ['quantBeat', 'quantize_beat', true], ['playMode', 'play_mode', true], ['cueLevel', 'cue_level', true], ['vsaMode', 'vsa_mode', true]];
const MIXER_SETTINGS = [['eqMode', 'mix.eq_mode'], ['faderCurve', 'mix.ch_fader_curve'], ['masterAtt', 'mix.master_attenuator', [0, -6, -12]], ['boothAtt', 'mix.booth_attenuator', [0, -6, -12]]];
export function settingsSnapshot(model) {
  const { ui, state } = model;
  return { v: 1, ui: Object.fromEntries(UI_SETTINGS.map((k) => [k, ui[k]])),
    decks: state.decks.map((d) => Object.fromEntries(DECK_SETTINGS.map(([f]) => [f, d[f]]))),
    mixer: Object.fromEntries([...MIXER_SETTINGS.map(([f]) => [f, state.mixer[f]]), ['hpMono', state.mixer.hpMono], ['fxQuant', state.bfx.quant]]) };
}
/** The UI state and the engine events that bring the decks and mixer back to a saved snapshot (only what differs). */
export function settingsApply(data, model) {
  const { ui, state } = model, engine = [];
  const next = { ...ui };
  for (const k of UI_SETTINGS) if (data.ui?.[k] !== undefined) next[k] = data.ui[k];
  state.decks.forEach((d, i) => DECK_SETTINGS.forEach(([f, id, valued]) => {
    const v = data.decks?.[i]?.[f];
    if (v !== undefined && v !== d[f]) engine.push(valued ? set(`d${i + 1}.${id}`, v) : press(`d${i + 1}.${id}`));
  }));
  MIXER_SETTINGS.forEach(([f, id, steps]) => { const v = data.mixer?.[f]; if (v !== undefined && v !== state.mixer[f]) engine.push(set(id, steps ? Math.max(0, steps.indexOf(v)) : v)); });
  if (data.mixer && data.mixer.hpMono !== undefined && data.mixer.hpMono !== state.mixer.hpMono) engine.push(press('mix.hp_mono'));
  if (data.mixer && data.mixer.fxQuant !== undefined && data.mixer.fxQuant !== state.bfx.quant) engine.push(press('bfx.quantize'));
  return { ui: next, engine };
}

/** Tracks in the order the engine lists them (indices into model.library). */
export function visible(model) {
  const lib = model.state.lib;
  return (lib.visible || model.library.map((_, i) => i)).filter((i) => model.library[i]);
}
export const scrollFor = (cursor, n, rows = ROWS) => clamp(cursor - Math.floor(rows / 2), 0, Math.max(0, n - rows));

// Vertical metrics. Compact (phone) rows are at least MIN_TARGET high.
const metrics = (ui) => (ui.compact ? { top: 112, head: 104, foot: 688, footH: 104 } : { top: 76, head: 64, foot: 700, footH: 92 });
const next_ = (list, v) => list[(list.indexOf(v) + 1) % list.length];

function header(model, R) {
  const { ui } = model, M = metrics(ui);
  const tab = (key, x, w, label, result, on) => R.push({ key, x, y: 4, w, h: M.head, label, active: on, style: 'tab', on: () => result() });
  tab('nav.source', 8, 150, 'SOURCE', () => res([press('br.source')], button(ui, 'br.source')), ui.screen === 'source');
  tab('nav.browse', 164, 150, 'BROWSE', () => res([press('br.browse')], button(ui, 'br.browse')), ui.screen === 'browse');
  tab('nav.shortcut', 320, 170, 'SHORTCUT', () => res([press('br.shortcut')], button(ui, 'br.shortcut')), ui.screen === 'shortcut');
  tab('nav.info', 1140, 132, 'INFO', () => res([], { ...ui, screen: ui.screen === 'info' ? 'waveform' : 'info', jump: false }), ui.screen === 'info');
  if (ui.screen !== 'waveform') tab('nav.close', 1000, 132, 'WAVE', () => res([], { ...ui, screen: 'waveform', jump: false }));
  if (!model.state.ext && (ui.screen === 'waveform' || trackList_(ui))) { // no timer while external software owns the screen
    R.push({ key: 'hdr.timer', x: 496, y: 4, w: 110, h: M.head, style: 'timer', on: () => res([], { ...ui, timer: timerCycle(ui.timer, model.t) }), onHold: () => res([], { ...ui, timer: timerPause(ui.timer, model.t) }) });
  }
}

function waveform(model, R) {
  const { ui, state } = model, c = ui.compact, M = metrics(ui);
  R.push({ key: 'nav.fx', x: 730, y: 4, w: 140, h: M.head, style: 'tab', label: ui.tab === 'fx' ? 'STATUS' : 'BEAT FX', active: ui.tab === 'fx', on: () => res([], { ...ui, tab: ui.tab === 'fx' ? 'status' : 'fx' }) });
  R.push({ key: 'nav.zoom', x: 878, y: 4, w: 254, h: M.head, style: 'tab', label: ui.gridMode ? 'GRID ADJUST' : 'ZOOM', active: ui.gridMode,
    on: () => res([], { ...ui, zoom: ui.zoom <= 2 ? 32 : ui.zoom / 2 }), onHold: () => res([], holdButton(ui, 'br.rotary_press')) });
  [1, 2].forEach((n) => {
    const D = `d${n}`, y = c ? [112, 396][n - 1] : [76, 372][n - 1];
    const rowH = c ? 104 : 64, waveY = y + rowH + 4, waveH = c ? 64 : 158, overY = y + (c ? 176 : 230), overH = c ? 104 : 58;
    R.push({ key: `${D}.deck`, x: 8, y, w: 150, h: rowH, style: 'deck', deck: n, on: () => res([], { ...ui, active: n }) });
    R.push({ key: `${D}.time`, x: 800, y, w: 272, h: rowH, style: 'time', deck: n, ids: [`${D}.time_mode`, `${D}.auto_cue`],
      on: () => res([press(`${D}.time_mode`)]), onHold: () => res([press(`${D}.auto_cue`)]) });
    R.push({ key: `${D}.zoomwave`, x: 8, y: waveY, w: 1264, h: waveH, style: 'zoomwave', deck: n, display: c, on: () => res([], { ...ui, active: n }) });
    const seek = (x) => res([set(`${D}.needle`, clamp((x - 8) / 1264, 0, 1))], { ...ui, active: n });
    R.push({ key: `${D}.overview`, x: 8, y: overY, w: 1264, h: overH, style: 'overview', deck: n, ids: [`${D}.needle`], on: seek, onDrag: seek });
  });
  const y = c ? 688 : 668, h = c ? 104 : 124;
  if (ui.gridMode) {
    const D = `d${ui.active}`, half = 30 / (state.decks[ui.active - 1].bpm || 120) / 0.005;
    [['grid.snap', 'SNAP GRID', `${D}.grid_snap`, press(`${D}.grid_snap`)], ['grid.shift', 'SHIFT GRID', `${D}.grid_apply`, press(`${D}.grid_apply`)],
      ['grid.left', '< 1/2 BEAT', `${D}.grid_shift`, turn(`${D}.grid_shift`, -half)], ['grid.right', '1/2 BEAT >', `${D}.grid_shift`, turn(`${D}.grid_shift`, half)],
      ['grid.reset', 'RESET', `${D}.grid_reset`, press(`${D}.grid_reset`)]].forEach(([key, label, id, ev], i) =>
      R.push({ key, x: 8 + i * 212, y, w: 204, h, label, ids: [id], style: 'btn', on: () => res([ev]) }));
    R.push({ key: 'grid.done', x: 1068, y, w: 204, h, label: 'DONE', style: 'btn', active: true, on: () => res([], { ...ui, gridMode: false }) });
  } else if (ui.tab === 'fx') {
    R.push({ key: 'fx.quantize', x: 8, y, w: 244, h, label: 'QUANTIZE', sub: state.bfx.quant ? 'ON' : 'OFF', active: state.bfx.quant, ids: ['bfx.quantize'], style: 'btn', on: () => res([press('bfx.quantize')]) });
    ['DELAY', 'ECHO', 'ROLL'].forEach((name, i) => R.push({ key: `fx.bank${i}`, x: 262 + i * 170, y, w: 162, h, label: name, sub: `BANK ${i + 1}`, style: 'btn', active: state.bfx.name === name,
      on: () => res([set('bfx.select', [0, 1, 11][i])]) }));
    const x0 = 780, w = 492;
    const pad = (px, py) => [set('bfx.time', clamp((px - x0) / w, 0, 1)), set('bfx.level', clamp(1 - (py - y) / h, 0, 1))];
    R.push({ key: 'xpad', x: x0, y, w, h, style: 'xpad', label: 'X-PAD',
      on: (px, py) => res([...pad(px, py), set('bfx.onoff', 1)]), onDrag: (px, py) => res(pad(px, py)), onUp: () => res([set('bfx.onoff', 0)]) });
  } else {
    [1, 2].forEach((n) => R.push({ key: `d${n}.status`, x: n === 1 ? 8 : 644, y, w: 628, h, style: 'status', deck: n, on: () => res([], { ...ui, active: n }) }));
  }
}

function trackList(model, R, { y0, rows = ROWS, x0 = 196, step = 100 }) {
  const { ui, state } = model;
  const list = visible(model), cursor = state.lib.cursor, top = scrollFor(cursor, list.length, rows);
  list.slice(top, top + rows).forEach((ti, i) => {
    const pos = top + i, y = y0 + i * step, h = step - (ui.compact ? 4 : 4);
    // a tap selects; a tap on the selected row opens its track menu ([LOAD])
    R.push({ key: `row.${pos}`, x: x0, y, w: 908 - x0, h, style: 'row', track: ti, active: pos === cursor, on: () => res(pos === cursor ? [press('br.menu')] : [turn('br.rotary', pos - cursor)], ui) });
    R.push({ key: `preview.${pos}`, x: 916, y, w: 356, h, style: 'preview', track: ti, ids: ['br.preview'],
      on: () => res([{ id: 'br.preview', k: 'press', v: ti }, set('hp.cue', 1)]), onUp: () => res([set('hp.cue', 0)]) });
  });
}

function footer(model, R, items) {
  const M = metrics(model.ui), w = Math.floor((1264 - (items.length - 1) * 8) / items.length);
  items.forEach((it, i) => R.push({ x: 8 + i * (w + 8), y: M.foot, w, h: M.footH, style: 'btn', ...it }));
}

const SORT_NAMES = { track: 'TRACK', name: 'TITLE', bpm: 'BPM', key: 'KEY', history: 'HISTORY' };
function browse(model, R, extra) {
  const { ui, state } = model, c = ui.compact, M = metrics(ui), sort = state.lib.sort || 'track';
  if (state.lib.menu) {
    const item = (i, key, label, result) => R.push({ key, x: 340, y: (c ? 112 : 84) + i * (c ? 116 : 124), w: 600, h: c ? 104 : 112, label, style: 'btn', on: result });
    item(0, 'menu.load1', 'LOAD TO DECK 1', () => res([press('br.load1'), press('br.menu')], button(ui, 'br.load1')));
    item(1, 'menu.load2', 'LOAD TO DECK 2', () => res([press('br.load2'), press('br.menu')], button(ui, 'br.load2')));
    item(2, 'menu.cues', 'CUE/LOOP LIST', () => res([press('br.menu')], { ...ui, screen: 'cues', info: ui.active }));
    item(3, 'menu.sort', `SORT: ${SORT_NAMES[sort]}`, () => res([set('br.sort', next_(SORTS, sort))]));
    item(4, 'menu.cancel', 'CANCEL', () => res([press('br.menu')]));
    return;
  }
  SORTS.forEach((id, i) => R.push({ key: `cat.${id}`, x: 8, y: M.top + i * (c ? 108 : 100), w: 180, h: c ? 104 : 96, label: SORT_NAMES[id], style: 'btn', active: sort === id, on: () => res([set('br.sort', id)]) }));
  trackList(model, R, { y0: M.top, step: c ? 108 : 100 });
  if (!c) [1, 2].forEach((n) => R.push({ key: `deckstat.${n}`, x: 8 + (n - 1) * 636, y: 580, w: 628, h: 108, style: 'deckstat', deck: n, on: () => res([], { ...ui, screen: 'waveform', active: n }) }));
  if (ui.jump) {
    const step = (dir) => () => res(rotary(ui, dir, ui.active, model).engine, ui);
    footer(model, R, [
      { key: 'jump.prev', label: sort === 'name' ? '< LETTER' : '< PAGE', on: step(-1) },
      { key: 'jump.label', label: '', style: 'jumplabel', display: true },
      { key: 'jump.next', label: sort === 'name' ? 'LETTER >' : 'PAGE >', on: step(1) },
      { key: 'jump.done', label: 'DONE', active: true, on: () => res([], { ...ui, jump: false }) },
    ]);
    return;
  }
  footer(model, R, [
    { key: 'load.1', label: 'LOAD DECK 1', on: () => res([press('br.load1')], button(ui, 'br.load1')) },
    { key: 'load.2', label: 'LOAD DECK 2', on: () => res([press('br.load2')], button(ui, 'br.load2')) },
    { key: 'tag', label: extra, on: () => res([press('br.tag_track')]) },
    { key: 'filter', label: 'TRACK FILTER', active: state.lib.filter, on: () => res([press('br.track_filter')]), onHold: () => res([], holdButton(ui, 'br.track_filter')) },
    { key: 'menu', label: 'MENU', on: () => res([press('br.menu')]), onHold: () => res([], holdButton(ui, 'br.menu')) },
  ]);
}

function search(model, R) {
  const { ui, state } = model, c = ui.compact, q = state.lib.query || '';
  trackList(model, R, { y0: c ? 150 : 140, rows: 2, x0: 8, step: c ? 108 : 100 });
  const y0 = c ? 368 : 412, step = c ? 106 : 88, h = c ? 102 : 80;
  const key = (k, x, y, w, label, next) => R.push({ key: k, x, y, w, h, label, style: 'key', on: () => res([set('br.search', next)], ui) });
  ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach((row, r) => [...row].forEach((ch, i) =>
    key('key.' + ch, 8 + r * 30 + i * 102, y0 + r * step, 96, ch, q + ch.toLowerCase())));
  key('key.del', 1060, y0, 212, 'DELETE', q.slice(0, -1));
  key('key.space', 1060, y0 + 2 * step, 212, 'SPACE', q + ' ');
  key('key.clear', 1060, y0 + 3 * step, 212, 'CLEAR', '');
}

function source(model, R) {
  const { ui } = model, c = ui.compact;
  // tapUp: act when the finger lifts, the only moment a touch screen lets a page open a file picker
  // four rows of tiles: the last holds MY MUSIC FOLDER and MIC / LINE IN
  const H = c ? 164 : 170, y0 = c ? 112 : 84;
  const tile = (key, col, row, label, sub, app, arg, tapUp, wide) => R.push({ key, x: 8 + col * 424, y: y0 + row * (H + 8), w: wide ? 840 : 416, h: H, label, sub, tapUp, style: 'tile', fill: BACKGROUNDS[ui.bg], on: () => res([], ui, app, arg) });
  model.genres.forEach((g, i) => tile(`genre.${g.id}`, i % 3, Math.floor(i / 3), g.label.toUpperCase(), model.loading === g.id ? 'BUILDING...' : `${g.bpm} BPM  ENGINE`, 'genre', g.id));
  tile('crew', 2, 1, 'CREW TRACKS', `USB 1  -  ${model.crew.length} FILES`, 'crew');
  tile('file', 0, 2, 'LOAD YOUR OWN FILE', 'USB 2  -  STAYS ON THIS DEVICE', 'file', undefined, true);
  tile('midi', 1, 2, 'SOFTWARE CONTROL', 'WEBMIDI CONTROLLER', 'midi');
  tile('rekordbox', 2, 2, 'REKORDBOX LIBRARY', model.rb ? 'OPEN PLAYLISTS' : 'IMPORT XML  -  STAYS HERE', model.rb ? 'rbShow' : 'rbImport', undefined, true);
  const mine = model.mine || 0;
  tile('library', 0, 3, 'MY MUSIC FOLDER', mine ? `${mine} TRACKS  -  BPM + KEY READ` : 'PICK A FOLDER  -  STAYS ON THIS DEVICE', 'libFolder');
  tile('mic', 1, 3, 'MIC / LINE IN', 'INPUT, EQ, ECHO, TALK OVER', 'micPanel');
}

function playlist(model, R) {
  const { ui } = model, c = ui.compact;
  if (model.rb) return rekordbox(model, R);
  model.genres.forEach((g, i) => R.push({ key: `genre.${g.id}`, x: 8, y: (c ? 112 : 84) + i * (c ? 112 : 120), w: 1264, h: c ? 104 : 112, label: g.label.toUpperCase(), sub: model.loading === g.id ? 'BUILDING...' : `${g.bpm} BPM  -  TAP TO BUILD THE NEXT TRACK`, style: 'tile', on: () => res([], ui, 'genre', g.id) }));
  footer(model, R, [{ key: 'rb.xml', label: 'IMPORT REKORDBOX XML', tapUp: true, on: () => res([], ui, 'rbImport') }]);
}

/** Imported rekordbox tree: one list, folders and playlists open on a tap, tracks are selected then loaded. */
function rekordbox(model, R) {
  const { ui, rb } = model, c = ui.compact, top = scrollFor(rb.cursor, rb.rows.length);
  const act = (app, arg) => () => res([], ui, app, arg);
  rb.rows.slice(top, top + ROWS).forEach((row, i) => R.push({ key: `rb.row${top + i}`, x: 8, y: (c ? 152 : 124) + i * 106, w: 1264, h: 100, style: 'rbrow', row, folder: rb.folder, active: top + i === rb.cursor, on: act('rbTap', top + i) }));
  footer(model, R, [
    { key: 'rb.up', label: 'UP', on: act('rbUp') },
    { key: 'rb.prev', label: '< PAGE', on: act('rbPage', -ROWS) },
    { key: 'rb.next', label: 'PAGE >', on: act('rbPage', ROWS) },
    { key: 'rb.load1', label: 'LOAD 1', on: act('rbLoad', 1) },
    { key: 'rb.load2', label: 'LOAD 2', on: act('rbLoad', 2) },
    { key: 'rb.folder', label: rb.folder ? 'FOLDER' : 'PICK FOLDER', active: !rb.folder, tapUp: true, on: act('rbFolder') },
    { key: 'rb.xml', label: 'NEW XML', tapUp: true, on: act('rbImport') },
  ]);
}

const deckTabs = (model, R, key, current, pick) => [1, 2].forEach((n) => R.push({ key: `${key}${n}`, x: 8 + (n - 1) * 636, y: model.ui.compact ? 112 : 84, w: 628, h: model.ui.compact ? 104 : 80, label: `DECK ${n}`, style: 'btn', active: current === n, on: () => res([], pick(n)) }));

function info(model, R) {
  const { ui, state } = model, c = ui.compact;
  deckTabs(model, R, 'info.d', ui.info, (n) => ({ ...ui, info: n }));
  const d = state.decks[ui.info - 1];
  if (d.trackNo) [1, 2, 3, 4, 5].forEach((n) => R.push({ key: `star.${n}`, x: 660 + (n - 1) * 122, y: c ? 520 : 500, w: 112, h: c ? 104 : 100, style: 'star', star: n, ids: ['br.rating'], on: () => res(rate(model, n)) }));
  const jump = (key, x, label, engine) => R.push({ key, x, y: c ? 688 : 640, w: 628, h: c ? 104 : 100, label, style: 'btn', on: () => res(d.name ? engine() : [], { ...ui, screen: 'browse' }) });
  // INFORMATION JUMP: run the track filter from this track and show the matching list
  jump('info.same_bpm', 8, 'JUMP: SAME BPM', () => (state.lib.filter ? [] : [press('br.track_filter')]));
  jump('info.same_key', 644, 'JUMP: SAME KEY', () => [...(state.lib.filterKey ? [] : [press('br.filter_key')]), ...(state.lib.filter ? [] : [press('br.track_filter')])]);
}

function cues(model, R) {
  const { ui, state } = model, c = ui.compact;
  deckTabs(model, R, 'list.d', ui.info, (n) => ({ ...ui, info: n }));
  const d = state.decks[ui.info - 1], D = `d${ui.info}`;
  const list = [...d.memory.map((m) => ({ pos: m.pos, loop: m.loop, tag: m.loop ? 'MEMORY LOOP' : 'MEMORY CUE' })),
    ...d.hotcues.map((h, i) => h && { pos: h.pos, loop: h.loop, tag: `HOT CUE ${'ABCDEFGH'[i]}` }).filter(Boolean)].slice(0, c ? 10 : 12);
  list.forEach((q, i) => R.push({ key: `cue.${i}`, x: 8 + (i % 2) * 636, y: (c ? 224 : 176) + Math.floor(i / 2) * (c ? 112 : 100), w: 628, h: c ? 104 : 92, label: q.tag, sub: clockOf(q.pos / d.len * d.seconds), style: 'btn',
    on: () => res([set(`${D}.needle`, q.pos / d.len)], { ...ui, screen: 'waveform', active: ui.info }) }));
}
const clockOf = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// ---- settings
const onOff = (v) => (v ? 'ON' : 'OFF');
/** A setting is either an engine event or a change of UI state (`ui`), or a page action (`app`). */
function settingsGrid(model, R, items) {
  const { ui } = model, c = ui.compact;
  items.forEach((it, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    R.push({ key: it.key, x: 8 + col * 424, y: (c ? 224 : 176) + row * (c ? 112 : 156), w: 416, h: c ? 104 : 144, label: it.label, sub: it.sub, active: it.active, ids: it.id ? [it.id] : undefined, style: 'btn',
      on: () => res(it.engine ? [it.engine] : [], it.ui || ui, it.app) });
  });
}

function deckItems(model, n) {
  const d = model.state.decks[n - 1], D = `d${n}`;
  const q = next_(QUANT_VALUES, d.quantBeat), pm = next_(PLAY_MODES, d.playMode), cl = next_(CUE_LEVELS, d.cueLevel), vm = next_(VSA_MODES, d.vsaMode);
  const item = (key, id, label, sub, engine, active) => ({ key: `set.${D}.${key}`, id: `${D}.${id}`, label: `DECK ${n} ${label}`, sub, engine, active });
  return {
    time: item('time', 'time_mode', 'TIME', d.timeRemain ? 'REMAIN' : 'ELAPSED', press(`${D}.time_mode`)),
    autocue: item('autocue', 'auto_cue', 'AUTO CUE', onOff(d.autoCue), press(`${D}.auto_cue`), d.autoCue),
    lock: item('lock', 'load_lock', 'LOAD LOCK', d.loadLock ? 'LOCK' : 'UNLOCK', press(`${D}.load_lock`), d.loadLock),
    quant: item('quant', 'quantize_beat', 'QUANTIZE BEAT', d.quantBeat === 1 ? '1' : `1/${1 / d.quantBeat}`, set(`${D}.quantize_beat`, q)),
    mode: item('mode', 'play_mode', 'PLAY MODE', d.playMode.replace('_', ' ').toUpperCase(), set(`${D}.play_mode`, pm)),
    vsa: item('vsa', 'vinyl_speed_adj', 'VINYL SPEED ADJ', onOff(d.vinylAdj), press(`${D}.vinyl_speed_adj`), d.vinylAdj),
    hotauto: item('hotauto', 'hotcue_autoload', 'HOT CUE AUTO LOAD', onOff(d.hotcueAutoload), press(`${D}.hotcue_autoload`), d.hotcueAutoload),
    needle: item('needle', 'needle_lock', 'NEEDLE LOCK', d.needleLock ? 'LOCK' : 'UNLOCK', press(`${D}.needle_lock`), d.needleLock),
    cuelevel: item('cuelevel', 'cue_level', 'AUTO CUE LEVEL', d.cueLevel ? `${d.cueLevel} dB` : 'MEMORY', set(`${D}.cue_level`, cl)),
    vsamode: item('vsamode', 'vsa_mode', 'VSA APPLIES TO', d.vsaMode.replace('_', ' & ').toUpperCase(), set(`${D}.vsa_mode`, vm)),
  };
}

function mixerItems(model) {
  const m = model.state.mixer, b = model.state.bfx;
  const db = [0, -6, -12], nx = (v) => (db.indexOf(v) + 1) % 3;
  return {
    eq: { key: 'set.eq', id: 'mix.eq_mode', label: 'EQUALIZER CURVE', sub: m.eqMode ? 'ISOLATOR' : 'EQUALIZER', engine: set('mix.eq_mode', m.eqMode ? 0 : 1) },
    curve: { key: 'set.curve', id: 'mix.ch_fader_curve', label: 'CH FADER CURVE', sub: `CURVE ${m.faderCurve}`, engine: set('mix.ch_fader_curve', (m.faderCurve % 3) + 1) },
    matt: { key: 'set.matt', id: 'mix.master_attenuator', label: 'MASTER ATTENUATOR', sub: `${m.masterAtt} dB`, engine: set('mix.master_attenuator', nx(m.masterAtt)) },
    batt: { key: 'set.batt', id: 'mix.booth_attenuator', label: 'BOOTH ATTENUATOR', sub: `${m.boothAtt} dB`, engine: set('mix.booth_attenuator', nx(m.boothAtt)) },
    mono: { key: 'set.mono', id: 'mix.hp_mono', label: 'HEADPHONES', sub: m.hpMono ? 'MONO SPLIT' : 'STEREO', active: m.hpMono, engine: press('mix.hp_mono') },
    fxq: { key: 'set.fxq', id: 'bfx.quantize', label: 'QUANTIZE (EFFECT)', sub: onOff(b.quant), active: b.quant, engine: press('bfx.quantize') },
    kills: [1, 2].flatMap((n) => ['hi', 'mid', 'low'].map((band, i) => {
      const on = m.ch[n - 1].kill[2 - i], id = `mix.ch${n}.kill_${band}`;
      return { key: `set.kill${n}.${band}`, id, label: `CH ${n} ${band.toUpperCase()} KILL`, sub: on ? 'CUT' : 'OFF', active: on, engine: press(id) };
    })),
  };
}

/** Display settings: UI state only. */
function displayItems(model) {
  const { ui } = model, t = model.ui.timer;
  const item = (key, label, sub, change, active) => ({ key: `set.${key}`, label, sub, active, ui: { ...ui, ...change } });
  return {
    wavecolor: item('wavecolor', 'WAVEFORM COLOR', ui.waveColor.toUpperCase(), { waveColor: next_(WAVE_COLORS, ui.waveColor) }),
    hotcolor: item('hotcolor', 'HOT CUE COLOR', onOff(ui.hotCueColor), { hotCueColor: !ui.hotCueColor }, ui.hotCueColor),
    slipflash: item('slipflash', 'SLIP FLASHING', onOff(ui.slipFlash), { slipFlash: !ui.slipFlash }, ui.slipFlash),
    onair: item('onair', 'ON AIR DISPLAY', onOff(ui.onAir), { onAir: !ui.onAir }, ui.onAir),
    wavepos: item('wavepos', 'WAVEFORM POSITION', ui.wavePos.toUpperCase(), { wavePos: ui.wavePos === 'left' ? 'center' : 'left' }),
    wavediv: item('wavediv', 'WAVEFORM DIVISIONS', ui.waveDiv === 'time' ? 'TIME SCALE' : 'PHRASE', { waveDiv: ui.waveDiv === 'time' ? 'phrase' : 'time' }),
    saver: item('saver', 'SCREEN SAVER', onOff(ui.saver), { saver: !ui.saver }, ui.saver),
    bg: item('bg', 'BACKGROUND COLOR', ['DARK', 'RED', 'BLUE', 'GREEN'][ui.bg], { bg: (ui.bg + 1) % BACKGROUNDS.length }),
    bright: item('bright', 'LCD BRIGHTNESS', `${ui.bright} / 5`, { bright: (ui.bright % 5) + 1 }),
    jogbright: item('jogbright', 'JOG LCD BRIGHTNESS', `${ui.jogBright} / 5`, { jogBright: (ui.jogBright % 5) + 1 }),
    timer: item('timer', 'COUNTDOWN TIMER', t ? `${t.min} MIN` : 'OFF', { timer: timerCycle(t, model.t) }, !!t),
  };
}

const settingTabs = (ui, R, labels) => {
  const w = Math.floor((1264 - (labels.length - 1) * 8) / labels.length);
  labels.forEach((label, i) => R.push({ key: `util.tab${i}`, x: 8 + i * (w + 8), y: ui.compact ? 112 : 84, w, h: ui.compact ? 104 : 80, label, style: 'tab', active: ui.utilTab === i, on: () => res([], { ...ui, utilTab: i }) }));
};

function shortcut(model, R) {
  const { ui } = model;
  settingTabs(ui, R, ['DECK 1', 'DECK 2', 'MIXER', 'DEVICE']);
  if (ui.utilTab < 2) { const d = deckItems(model, ui.utilTab + 1); settingsGrid(model, R, [d.time, d.autocue, d.lock, d.quant, d.hotauto, d.vsa]); return; }
  if (ui.utilTab === 2) { const m = mixerItems(model); settingsGrid(model, R, [m.eq, m.curve, m.mono, m.fxq, ...m.kills]); return; }
  const v = displayItems(model);
  settingsGrid(model, R, [v.wavecolor, v.bright, v.jogbright, { key: 'set.mysave', label: 'MY SETTINGS', sub: 'SAVE', app: 'mySave' }, { key: 'set.myload', label: 'MY SETTINGS', sub: 'LOAD', app: 'myLoad' }, v.bg]);
}

function utility(model, R) {
  const { ui } = model, v = displayItems(model);
  settingTabs(ui, R, ['DECK', 'MIXER', 'GENERAL']);
  if (ui.utilTab === 0) {
    const d = deckItems(model, ui.active);
    settingsGrid(model, R, [{ key: 'util.deck', label: 'DECK SETTINGS FOR', sub: `DECK ${ui.active}`, ui: { ...ui, active: 3 - ui.active } },
      d.lock, d.needle, d.quant, d.hotauto, d.cuelevel, d.mode, d.vsamode, v.hotcolor, v.slipflash, v.wavepos, v.wavediv]);
  } else if (ui.utilTab === 1) { const m = mixerItems(model); settingsGrid(model, R, [m.eq, m.curve, m.matt, m.batt, m.mono, m.fxq]); }
  else settingsGrid(model, R, [v.bright, v.jogbright, v.onair, v.saver, v.bg, v.timer, { key: 'set.version', label: 'VERSION No.', sub: 'SURGE DJ 1.0' }]);
}

function filter(model, R) {
  const { ui, state } = model, lib = state.lib, y = ui.compact ? 176 : 180;
  const btn = (key, i, label, sub, active, engine, ids, to) => R.push({ key, x: 8 + (i % 2) * 636, y: y + Math.floor(i / 2) * 216, w: 628, h: 200, label, sub, active, ids, style: 'btn', on: () => res(engine, to || ui) });
  btn('filter.on', 0, 'TRACK FILTER', onOff(lib.filter), lib.filter, [press('br.track_filter')]);
  btn('filter.bpm', 1, 'BPM  (WITHIN 6 OF MASTER)', onOff(lib.filterBpm !== false), lib.filterBpm !== false, [press('br.filter_bpm')], ['br.filter_bpm']);
  btn('filter.key', 2, 'KEY  (HARMONIC WITH MASTER)', onOff(lib.filterKey), lib.filterKey, [press('br.filter_key')], ['br.filter_key']);
  btn('filter.rating', 3, 'RATING AT LEAST', lib.minRating ? `${lib.minRating} STARS` : 'ANY', !!lib.minRating, [set('br.filter_rating', ((lib.minRating || 0) + 1) % 6)], ['br.filter_rating']);
  footer(model, R, [{ key: 'filter.done', label: 'BROWSE RESULT', on: () => res([], { ...ui, screen: 'browse' }) }]);
}

export function layout(model) {
  const R = [];
  header(model, R);
  const s = model.ui.screen;
  if (model.state.ext && s !== 'source') return R; // external software owns the decks: only the header, SOURCE holds the way back
  if (s === 'waveform') waveform(model, R);
  else if (s === 'browse') browse(model, R, 'TAG TRACK');
  else if (s === 'tag_list') browse(model, R, 'REMOVE');
  else if (s === 'search') search(model, R);
  else if (s === 'source') source(model, R);
  else if (s === 'playlist') playlist(model, R);
  else if (s === 'info') info(model, R);
  else if (s === 'shortcut') shortcut(model, R);
  else if (s === 'utility') utility(model, R);
  else if (s === 'filter') filter(model, R);
  else if (s === 'cues') cues(model, R);
  return R;
}

export const tempoLabel = (range) => (range >= 1 ? 'WIDE' : `±${Math.round(range * 100)}`);
export { TEMPO_RANGES };

/** Peak of three bands per 10 ms, for the coloured waveforms. */
export function bandPeaks(L, sr, rate = 100) {
  const step = sr / rate, n = Math.floor(L.length / step);
  const low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n);
  const aL = 1 - Math.exp(-2 * Math.PI * 200 / sr), aM = 1 - Math.exp(-2 * Math.PI * Math.min(2500, sr * 0.3) / sr);
  let l1 = 0, l2 = 0, m1 = 0, m2 = 0;
  for (let b = 0; b < n; b++) {
    let pl = 0, pm = 0, ph = 0;
    for (let i = Math.floor(b * step), e = Math.floor((b + 1) * step); i < e; i++) {
      const x = L[i];
      l1 += (x - l1) * aL; l2 += (l1 - l2) * aL; m1 += (x - m1) * aM; m2 += (m1 - m2) * aM;
      const lo = Math.abs(l2), mi = Math.abs(m2 - l2), hi = Math.abs(x - m1);
      if (lo > pl) pl = lo; if (mi > pm) pm = mi; if (hi > ph) ph = hi;
    }
    low[b] = pl; mid[b] = pm; high[b] = ph;
  }
  return { rate, low, mid, high };
}
