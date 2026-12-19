// SURGE DJ phone layout: the same controller, touch-first flat zones (deck 1, mixer, deck 2, FX, screen).
// Every control is >= 44 px and carries data-ctl = its name in controls.json.
import * as B from './bind-core.js';

const PAD_CSS = { red: '#e3141f', green: '#22e070', orange: '#ff7a10', blue: '#2458ff', white: '#ebe8e1', pink: '#ff4fa0', yellow: '#ffd400', cyan: '#22d3ee' };
export const ZONES = [['deck1', 'DECK 1'], ['mixer', 'MIXER'], ['deck2', 'DECK 2'], ['fx', 'FX / MIC'], ['screen', 'SCREEN']];

const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; };

export async function createPanel2D({ root, ctl }) {
  const rig = (await (await fetch(new URL('../3d/controls.json', import.meta.url))).json()).controls;
  const cfg = Object.fromEntries(rig.map((c) => [c.name, c]));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const nodes = [];                       // {name, el, kind, id}
  root.textContent = '';
  const tabs = el('div', 'p-tabs', root);
  const pages = el('div', 'p-pages', root);
  const page = {};
  let zone = 'deck1';
  const show = (z) => {
    zone = z;
    for (const [k] of ZONES) { page[k].hidden = k !== z; tabs.querySelector(`[data-zone=${k}]`).setAttribute('aria-pressed', String(k === z)); }
  };
  for (const [key, label] of ZONES) {
    const b = el('button', 'p-tab', tabs, label); b.type = 'button'; b.dataset.zone = key; b.addEventListener('click', () => show(key));
    page[key] = el('section', `p-page p-${key}`, pages);
  }

  // ---- one control
  function control(name, parent, label, cls = '') {
    const c = cfg[name], bind = B.meshBinding(c), id = bind.ids[0];
    const wrap = el('div', `p-ctl p-${bind.kind} ${cls}`, parent);
    const node = { name, id, kind: bind.kind, el: wrap, cfg: c, wrap };
    if (bind.kind === 'button') {
      const b = el('button', 'p-btn', wrap, label ?? c.label); b.type = 'button'; b.dataset.ctl = name; node.el = b;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); ctl.press(id); });
      const up = () => { if (b.classList.contains('down')) { b.classList.remove('down'); ctl.release(id); } };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    } else if (bind.kind === 'knob') {
      const k = el('div', 'p-dial', wrap); k.dataset.ctl = name; node.el = k; node.pin = el('i', '', k);
      el('span', 'p-lbl', wrap, label ?? c.label);
      drag(k, () => ({ v: ctl.value(id) }), (s, dx, dy) => ctl.set(id, B.dragValue(s.v, dx, dy)), id);
      let last = 0;
      k.addEventListener('pointerup', () => { const t = performance.now(); if (t - last < 320) ctl.set(id, B.defaultValue(id)); last = t; });
    } else if (bind.kind === 'fader') {
      const vertical = !/crossfader/.test(name);
      wrap.classList.add(vertical ? 'v' : 'h');
      const slot = el('div', 'p-slot', wrap); slot.dataset.ctl = name; node.el = slot; node.cap = el('i', '', slot);
      el('span', 'p-lbl', wrap, label ?? c.label);
      const [lo, hi] = id.endsWith('.tempo') ? [-1, 1] : [0, 1];
      const at = (e) => {
        const r = slot.getBoundingClientRect(), pad = 16;
        const a = vertical ? { x: 0, y: r.bottom - pad } : { x: r.left + pad, y: 0 };
        const b = vertical ? { x: 0, y: r.top + pad } : { x: r.right - pad, y: 0 };
        return B.slotValue(a, b, { x: e.clientX, y: e.clientY }, lo, hi);
      };
      slot.addEventListener('pointerdown', (e) => { e.preventDefault(); slot.setPointerCapture(e.pointerId); ctl.busy.add(id); ctl.set(id, at(e)); });
      slot.addEventListener('pointermove', (e) => { if (slot.hasPointerCapture(e.pointerId)) ctl.set(id, at(e)); });
      for (const t of ['pointerup', 'pointercancel']) slot.addEventListener(t, () => ctl.busy.delete(id));
    } else if (bind.kind === 'switch' || bind.kind === 'selector') {
      const b = el('button', 'p-btn p-step', wrap); b.type = 'button'; b.dataset.ctl = name; node.el = b;
      node.title = label ?? (c.label || name.replace(/_/g, ' ').toUpperCase());
      b.addEventListener('click', () => ctl.set(id, B.nextStep(c, ctl.value(id), 1)));
    } else if (bind.kind === 'encoder') {
      const k = el('div', 'p-dial p-enc', wrap); k.dataset.ctl = name; node.el = k; el('i', '', k);
      el('span', 'p-lbl', wrap, 'BROWSE');
      let s = null;
      k.addEventListener('pointerdown', (e) => { e.preventDefault(); k.setPointerCapture(e.pointerId); s = { a: e.clientX - e.clientY, x: e.clientX, y: e.clientY, n: 0, moved: false }; ctl.press('br.rotary_press'); });
      k.addEventListener('pointermove', (e) => {
        if (!s) return;
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) { s.moved = true; ctl.cancel('br.rotary_press'); }
        const n = Math.trunc((e.clientX - e.clientY - s.a) / 16);
        while (s.n !== n) { const d = Math.sign(n - s.n); s.n += d; ctl.turn('br.rotary', d); }
      });
      for (const t of ['pointerup', 'pointercancel']) k.addEventListener(t, () => { if (s && !s.moved) ctl.release('br.rotary_press'); s = null; });
    } else if (bind.kind === 'jog') {
      const j = el('div', 'p-platter', wrap); j.dataset.ctl = name; node.el = j;
      node.mark = el('i', '', j); node.read = el('b', '', j);
      const d = c.deck;
      let s = null;
      j.addEventListener('pointerdown', (e) => {
        e.preventDefault(); j.setPointerCapture(e.pointerId);
        const r = j.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        s = { cx, cy, a: Math.atan2(e.clientY - cy, e.clientX - cx), zone: B.jogZone(Math.hypot(e.clientX - cx, e.clientY - cy) / (r.width / 2)) || 'ring' };
        if (s.zone === 'top') ctl.press(`d${d}.jog_touch`);
      });
      j.addEventListener('pointermove', (e) => {
        if (!s) return;
        const a = Math.atan2(e.clientY - s.cy, e.clientX - s.cx), turn = B.revs(s.a, a);
        s.a = a;
        if (turn) ctl.turn(`d${d}.${s.zone === 'top' ? 'jog_turn' : 'jog_ring'}`, turn);
      });
      for (const t of ['pointerup', 'pointercancel']) j.addEventListener(t, () => { if (s?.zone === 'top') ctl.release(`d${d}.jog_touch`); s = null; });
    }
    // names for screen readers ("Deck 2 PLAY"), and arrow keys on every knob and fader
    const who = c.deck ? `Deck ${c.deck} ` : c.channel ? `Channel ${c.channel} ` : '';
    node.el.setAttribute('aria-label', who + (label ?? c.label ?? name.replace(/_/g, ' ')));
    if (bind.kind === 'knob' || bind.kind === 'fader') {
      const [lo, hi] = id.endsWith('.tempo') ? [-1, 1] : [0, 1], e = node.el;
      e.tabIndex = 0; e.setAttribute('role', 'slider'); e.setAttribute('aria-valuemin', String(lo)); e.setAttribute('aria-valuemax', String(hi));
      e.addEventListener('keydown', (ev) => {
        const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[ev.key], jump = { Home: lo, End: hi, PageUp: null, PageDown: null }[ev.key];
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (d !== undefined) ctl.set(id, B.clamp(ctl.value(id) + d * (hi - lo) * (ev.shiftKey ? 0.01 : 0.05), lo, hi));
        else if (jump !== undefined && jump !== null) ctl.set(id, jump);
        else if (ev.key === 'Delete' || ev.key === 'Backspace') ctl.set(id, B.defaultValue(id));
        else return;
        ev.preventDefault(); ev.stopPropagation();
      });
    }
    nodes.push(node);
    return wrap;
  }
  function drag(target, start, apply, id) {
    let s = null;
    target.addEventListener('pointerdown', (e) => { e.preventDefault(); target.setPointerCapture(e.pointerId); ctl.busy.add(id); s = { ...start(), x: e.clientX, y: e.clientY }; });
    target.addEventListener('pointermove', (e) => { if (s) apply(s, e.clientX - s.x, e.clientY - s.y); });
    for (const t of ['pointerup', 'pointercancel']) target.addEventListener(t, () => { s = null; ctl.busy.delete(id); });
  }
  const row = (parent, cls) => el('div', `p-row ${cls || ''}`, parent);

  // ---- deck zones
  for (const d of [1, 2]) {
    const P = page[`deck${d}`], D = `d${d}_`;
    const r1 = row(P, 'six');
    [['loop_in', 'LOOP IN'], ['loop_out', 'LOOP OUT'], ['reloop', 'RELOOP'], ['call_prev', 'CALL <'], ['call_next', 'CALL >'], ['memory', 'MEMORY']].forEach(([n, l]) => control(D + n, r1, l));
    const r2 = row(P, 'six');
    [['delete', 'DELETE'], ['slip', 'SLIP'], ['quantize', 'QUANT'], ['direction', 'REV'], ['track_prev', '|<<'], ['track_next', '>>|']].forEach(([n, l]) => control(D + n, r2, l));
    const mid = el('div', 'p-mid', P);
    const side = el('div', 'p-col', mid);
    [['sync', 'SYNC'], ['master', 'MASTER'], ['tempo_range', 'RANGE'], ['master_tempo', 'M.TEMPO']].forEach(([n, l]) => control(D + n, side, l));
    control(D + 'jog_wheel', mid);
    control(D + 'tempo', mid, 'TEMPO', 'tall');
    const r3 = row(P, 'five');
    control(D + 'search_rev', r3, '<< SRCH'); control(D + 'search_fwd', r3, 'SRCH >>'); control(D + 'vinyl_speed_adj', r3, 'V.SPEED'); control(D + 'jog_mode', r3, 'VINYL'); control(D + 'jog_adjust', r3, 'JOG ADJ');
    const r4 = row(P, 'four');
    [['mode_hotcue', 'HOT CUE'], ['mode_beatloop', 'BEAT LOOP'], ['mode_sliploop', 'SLIP LOOP'], ['mode_beatjump', 'BEAT JUMP']].forEach(([n, l]) => control(D + n, r4, l));
    const pads = row(P, 'four pads');
    for (let i = 1; i <= 8; i++) control(`${D}pad_${i}`, pads, 'ABCDEFGH'[i - 1], 'pad');
    const r5 = row(P, 'transport');
    control(D + 'shift', r5, 'SHIFT'); control(D + 'cue', r5, 'CUE'); control(D + 'play', r5, 'PLAY');
  }

  // ---- mixer zone
  const M = page.mixer;
  const strips = el('div', 'p-strips', M);
  const strip = (n) => {
    const col = el('div', 'p-col', strips);
    control(`ch${n}_input`, col, `CH ${n}`);
    control(`ch${n}_trim`, col, 'TRIM'); control(`ch${n}_eq_hi`, col, 'HI'); control(`ch${n}_eq_mid`, col, 'MID'); control(`ch${n}_eq_low`, col, 'LOW'); control(`ch${n}_color`, col, 'COLOR');
    control(`ch${n}_cue`, col, `CUE ${n}`);
    control(`ch${n}_fader`, col, `CH ${n}`, 'long');
  };
  strip(1);
  const centre = el('div', 'p-col', strips);
  control('master_level', centre, 'MASTER'); control('booth_monitor', centre, 'BOOTH'); control('phones_mixing', centre, 'HP MIX'); control('phones_level', centre, 'HP LEVEL');
  control('master_cue', centre, 'CUE MSTR'); control('phones_cue', centre, 'CUE LINK'); control('xf_curve', centre, 'CURVE');
  strip(2);
  control('crossfader', M, 'CROSSFADER');

  // ---- FX / mic / aux / USB zone
  const F = page.fx;
  el('h3', '', F, 'SOUND COLOR FX');
  const sc = row(F, 'three');
  ['space', 'dub_echo', 'sweep', 'noise', 'crush', 'filter'].forEach((n) => control(`scfx_${n}`, sc, n.replace('_', ' ').toUpperCase()));
  const sc2 = row(F, 'four'); control('scfx_param', sc2, 'PARAM');
  el('h3', '', F, 'BEAT FX');
  const bf = row(F, 'two'); control('beatfx_select', bf, 'EFFECT'); control('beatfx_channel', bf, 'CHANNEL');
  const bf2 = row(F, 'four'); control('beatfx_left', bf2, 'BEAT <'); control('beatfx_right', bf2, 'BEAT >'); control('beatfx_tap', bf2, 'TAP'); control('beatfx_onoff', bf2, 'FX ON');
  const bf3 = row(F, 'four'); control('beatfx_time', bf3, 'TIME'); control('beatfx_depth', bf3, 'DEPTH');
  el('h3', '', F, 'MIC / AUX');
  const mc = row(F, 'two'); control('mic_select', mc, 'MIC'); control('aux_select', mc, 'AUX');
  const mc2 = row(F, 'five'); control('mic_eq_hi', mc2, 'MIC HI'); control('mic_eq_low', mc2, 'MIC LOW'); control('mic_level_1', mc2, 'MIC 1'); control('mic_level_2', mc2, 'MIC 2'); control('aux_trim', mc2, 'AUX');
  el('h3', '', F, 'USB / REC');
  const us = row(F, 'four'); control('usb_stop_1', us, 'USB1 STOP'); control('usb_stop_2', us, 'USB2 STOP'); control('master_rec', us, 'REC'); control('track_mark', us, 'MARK');

  // ---- screen zone: browse buttons + the live touchscreen. Portrait: drawn turned 90 degrees so rows are
  // finger sized. Landscape (phone already turned): drawn upright, whole screen within the page height.
  const land = matchMedia('(orientation: landscape)');
  const S = page.screen;
  const br = row(S, 'six');
  [['br_source', 'SOURCE'], ['br_browse', 'BROWSE'], ['br_tag_list', 'TAGS'], ['br_playlist', 'LISTS'], ['br_search', 'SEARCH'], ['br_menu_utility', 'MENU']].forEach(([n, l]) => control(n, br, l));
  const br2 = row(S, 'six');
  [['br_back', 'BACK'], ['br_tag_track', 'TAG'], ['br_track_filter', 'FILTER'], ['br_shortcut', 'SHORT'], ['load_1', 'LOAD 1'], ['load_2', 'LOAD 2']].forEach(([n, l]) => control(n, br2, l));
  const enc = el('div', 'p-encrow', S); control('br_rotary', enc);
  el('p', 'p-note', enc, 'Turn the phone sideways to read the screen below.');
  const holder = el('div', 'p-lcd', S);
  holder.appendChild(ctl.screen);
  const point = (e) => {
    const r = ctl.screen.getBoundingClientRect();
    if (land.matches) return { x: (e.clientX - r.left) / r.width * 1280, y: (e.clientY - r.top) / r.height * 800 };
    // portrait: canvas is rotated 90 degrees clockwise inside its holder
    return { x: (e.clientY - r.top) / r.height * 1280, y: (1 - (e.clientX - r.left) / r.width) * 800 };
  };
  holder.addEventListener('pointerdown', (e) => { e.preventDefault(); holder.setPointerCapture(e.pointerId); const p = point(e); ctl.screenDown(e.pointerId, p.x, p.y); });
  holder.addEventListener('pointermove', (e) => { const p = point(e); ctl.screenMove(e.pointerId, p.x, p.y); });
  for (const t of ['pointerup', 'pointercancel']) holder.addEventListener(t, (e) => ctl.screenUp(e.pointerId));
  const fit = () => {
    const w = S.clientWidth - 12;
    if (S.hidden || w <= 0) return;
    const flatWise = land.matches;                         // landscape: side gutters stay free for scrolling
    // both keep the smallest row (96 LCD px) at 44 px or more: landscape is drawn no smaller than 0.46, and whole if the page is tall enough
    const s = flatWise ? Math.min((w - 120) / 1280, Math.max(0.46, (pages.clientHeight - 6) / 800)) : w / 800;
    holder.style.width = `${(flatWise ? 1280 : 800) * s}px`;
    holder.style.height = `${(flatWise ? 800 : 1280) * s}px`;
    ctl.screen.style.transform = flatWise ? `scale(${s})` : `translate(${800 * s}px,0) rotate(90deg) scale(${s})`;
  };
  new ResizeObserver(fit).observe(S); new ResizeObserver(fit).observe(pages);
  land.addEventListener('change', fit);

  // swipe between zones (from the gaps and labels, never from a control)
  let swipe = null;
  pages.addEventListener('pointerdown', (e) => { if (!e.target.closest('[data-ctl],.p-lcd')) swipe = { x: e.clientX, y: e.clientY }; });
  pages.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y; swipe = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    const i = ZONES.findIndex(([k]) => k === zone);
    show(ZONES[Math.max(0, Math.min(ZONES.length - 1, i + (dx < 0 ? 1 : -1)))][0]);
  });
  show('deck1');

  const names = { beatfx_select: ['DELAY', 'ECHO', 'PING PONG', 'SPIRAL', 'REVERB', 'TRANS', 'FILTER', 'FLANGER', 'PHASER', 'PITCH', 'SLIP ROLL', 'ROLL', 'V.BRAKE', 'HELIX'] };
  function render(now) {
    if (!ctl.ui.compact) ctl.ui = { ...ctl.ui, compact: true }; // the phone screen uses finger-sized rows
    const s = ctl.model().state, lv = B.leds(s, now / 1000, still.matches, ctl.ui);
    for (const n of nodes) {
      const l = lv[n.name];
      if (n.kind === 'button') {
        if (l) { n.el.style.setProperty('--led', l.color ? PAD_CSS[l.color] : '#e3141f'); n.el.style.setProperty('--on', String(Math.min(1, l.level))); n.el.classList.toggle('lit', l.level > 0.5); }
      } else if (n.kind === 'knob') { const v = ctl.value(n.id); n.pin.style.transform = `rotate(${B.motion(n.cfg, v).rotateDeg}deg)`; n.el.setAttribute('aria-valuenow', v.toFixed(2)); }
      else if (n.kind === 'fader') {
        const v = ctl.value(n.id), t = n.id.endsWith('.tempo') ? (v + 1) / 2 : v;
        n.el.setAttribute('aria-valuenow', v.toFixed(2));
        n.cap.style.setProperty('--t', String(t));
      } else if (n.kind === 'switch' || n.kind === 'selector') {
        const v = ctl.value(n.id), c = n.cfg;
        const label = n.name === 'beatfx_channel' ? B.FX_CH_LABELS[B.FX_CH_ORDER.indexOf(v)] : (names[n.name] || c.motion.positions || c.positions || [])[v] ?? v;
        const text = `${n.title}: ${label}`;
        if (n.el.textContent !== text) n.el.textContent = text;
      } else if (n.kind === 'jog') {
        const d = s.decks[n.cfg.deck - 1];
        n.mark.style.transform = `rotate(${(d.time / 1.8) * 360}deg)`;
        const text = s.ext ? 'CONTROLLED\nBY YOUR\nSOFTWARE' : d.name ? `${d.bpmNow.toFixed(1)}\n${Math.floor(d.time / 60)}:${String(Math.floor(d.time % 60)).padStart(2, '0')}` : `DECK ${n.cfg.deck}`;
        if (n.read.textContent !== text) n.read.textContent = text;
      }
    }
    ctl.frame(now);
  }
  return { render, show, get zone() { return zone; } };
}
