// SURGE DJ page controller: one owner of engine, touchscreen state, holds, recording and library loading.
// The 3D console and the phone layout both talk to this.
import { SurgeDJ } from './engine.js';
import * as S from './screen-core.js';
import { createPainter } from './screen-draw.js';
import { defaultValue, stateValue, KEYMAP, clamp } from './bind-core.js';
import { encodeWav } from './wav-core.js';
import { MidiLink } from './midi-link.js';
import { createMidiPanel } from './midi-panel.js';
import { createRekordbox } from './rekordbox-ui.js';
import { createLibraryUi } from './library-ui.js';
import { createMicPanel } from './mic-panel.js';

const HOLD_MS = 500;
const SETTINGS_KEY = 'surge-dj-settings';
// buttons whose long press does something else on the screen: the engine press waits for the release
const HOLDABLE = new Set(['br.menu', 'br.track_filter', 'br.back', 'br.rotary_press']);
const GENRES = [['groove', 'Groove', '128-132'], ['hard', 'Hard', '145-155'], ['psy', 'Psy', '138-142'], ['industrial', 'Industrial', '135-140'], ['dark', 'Dark', '128-134']]
  .map(([id, label, bpm]) => ({ id, label: `${label} techno`, bpm }));

export function createController({ fileInput, xmlInput, folderInput }) {
  const dj = new SurgeDJ();
  const screen = document.createElement('canvas');
  const paint = createPainter(screen);
  screen.style.width = '1280px'; screen.style.height = '800px';   // CSS size stays 1280x800 when the 3D console raises the canvas resolution
  const values = {};           // what each continuous control shows (engine state once it arrives)
  const holding = new Map();   // id -> time the pointer/key went down
  const busy = new Set();      // ids being dragged: don't overwrite from engine state
  const seeds = {};
  let lastInput = performance.now();
  const idleSeconds = () => (dj.state?.decks.some((d) => d.playing) ? 0 : (performance.now() - lastInput) / 1000);
  /** Note an input; true when it only woke the screen saver. */
  const wake = () => { const slept = model().saver; lastInput = performance.now(); if (slept) dirty = true; return slept; };
  let ui = S.initUi(), dirty = true, stateAt = 0, recStart = 0, status = '', loading = null, painted = 0, started = null;
  const listeners = [];
  // drive external DJ software (midi-link.js): every control leaves as MIDI, LEDs follow what comes back
  const midi = new MidiLink({ dj });
  let midiPanel = null;
  fetch(new URL('../3d/controls.json', import.meta.url)).then((r) => r.json()).then((j) => midi.setRig(j.controls)).catch((e) => console.warn('MIDI LED map', e));
  midi.on(() => { dirty = true; });

  const model = () => ({
    state: midi.state(dj.state || EMPTY), ui, loading, status: status || (midi.external ? 'EXTERNAL MODE: CONTROLS GO TO YOUR SOFTWARE' : ''), t: performance.now() / 1000,
    library: dj.library, genres: GENRES, crew: dj.crew || [],
    tracks: [0, 1].map((i) => { const d = dj.state?.decks[i]; return dj.library.find((t) => (d?.id !== undefined ? t.id === d.id : t.id === undefined && t.name === d?.name)); }),
    saver: ui.saver && idleSeconds() > (dj.state?.decks.some((d) => d.name) ? 6000 : 300), // 100 min paused, 5 min with no track
    rec: recStart ? (performance.now() - recStart) / 1000 : 0,
    rb: rekordbox.view(),
    mine: library.records.length,
  });

  const changed = () => { dirty = true; };
  const sync = () => { dj.requestState(); changed(); };

  dj.on('state', (s) => {
    stateAt = performance.now();
    for (const id of Object.keys(values)) if (!busy.has(id) && !midi.external) { const v = stateValue(id, s); if (v !== undefined) values[id] = v; }
    changed();
  });
  dj.on('library', changed);
  dj.on('rec', (e) => { recStart = e.on ? performance.now() : 0; if (!e.on) saveMix(e); changed(); });

  async function saveMix(e) {
    if (!e.blob) return;
    say('SAVING MIX...');
    const buf = await dj.ctx.decodeAudioData(await e.blob.arrayBuffer());
    const wav = encodeWav(buf.getChannelData(0), buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0), buf.sampleRate);
    api.lastWav = { bytes: wav.byteLength, seconds: buf.duration, sampleRate: buf.sampleRate, buffer: wav };
    say(`MIX READY  ${buf.duration.toFixed(1)} s  -  SAVE WAV ABOVE`);
    for (const fn of listeners) fn('wav', api.lastWav);
  }

  function say(msg, ms = 4000) {
    status = msg; changed();
    if (ms) setTimeout(() => { if (status === msg) { status = ''; changed(); } }, ms);
  }

  async function addGenre(id, deck) {
    if (loading) { say('STILL BUILDING - ONE AT A TIME'); return; }
    loading = id; say(`BUILDING ${id.toUpperCase()} ENGINE...`, 0);
    try {
      const { getTrack } = await import('./genres.js');
      const seed = (seeds[id] = (seeds[id] || 0) + 1);
      const t = await getTrack(id, seed);
      const i = await dj.addTrack({ genre: id, name: t.name, key: t.key, bpm: t.bpm, firstBeat: t.beatgrid?.offset || 0, sr: t.sampleRate, L: t.left, R: t.right });
      decorate(i, t.key);
      dj.library[i].genre = id;
      const target = deck || [1, 2].find((n) => !dj.state?.decks[n - 1].name);
      if (target) { dj.loadToDeck(target, i); say(`${t.name.toUpperCase()}  ON DECK ${target}`); }
      else say(`${t.name.toUpperCase()}  ADDED TO BROWSE`);
      sync();
      return i;
    } finally { loading = null; changed(); }
  }

  function decorate(i, key) {
    const e = dj.library[i];
    e.wave = S.bandPeaks(e._audio.L, e._audio.sr);
    if (key) e.key = typeof key === 'string' ? key : key.name || key.camelot || '';
  }

  async function loadFiles(files) {
    for (const f of files) {
      if (/\.xml$/i.test(f.name)) { await rekordbox.importXml(f); continue; } // a dropped rekordbox export
      say(`READING ${f.name.toUpperCase()}...`, 0);
      try {
        const deck = [1, 2].find((n) => !dj.state?.decks[n - 1].name);
        const i = await dj.loadFile(f); decorate(i);
        if (deck) dj.loadToDeck(deck, i);
        say(`${dj.library[i].name.toUpperCase()}  LOADED (stays on this device)`); sync();
      } catch (e) { console.warn(e); say(`CANNOT READ ${f.name.toUpperCase()}`); }
    }
  }
  fileInput?.addEventListener('change', () => { loadFiles([...fileInput.files]); fileInput.value = ''; });

  const rekordbox = createRekordbox({ dj, xmlInput, folderInput, say, decorate, sync,
    show: (screen) => { ui = { ...ui, screen, gridMode: false }; changed(); } });
  // MY MUSIC (folder scan + crew crate) and MIC / LINE IN are page panels; one overlay at a time
  const library = createLibraryUi({ dj, say, decorate, sync });
  const mic = createMicPanel({ dj, say });
  library.loadCrew(); // fills the CREW tile count (the manifest ships empty)
  const only = (panel) => { for (const p of [library, mic, midiPanel]) if (p && p !== panel) (p.close ? p.close() : (p.root.hidden = true)); };
  // the imported tree takes over the rotary, LOAD and BACK while PLAYLIST is up
  const inTree = () => ui.screen === 'playlist' && !!rekordbox.view();
  const treePress = (id) => (id === 'br.load1' ? rekordbox.action('rbLoad', 1) : id === 'br.load2' ? rekordbox.action('rbLoad', 2)
    : id === 'br.back' ? rekordbox.action('rbUp') : id === 'br.rotary_press' ? rekordbox.action('rbOpen') : null);
  const TREE_IDS = new Set(['br.load1', 'br.load2', 'br.back', 'br.rotary_press']);

  async function app(name, arg) {
    if (name.startsWith('rb')) return rekordbox.action(name, arg);
    if (name === 'mySave') {
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(S.settingsSnapshot(model()))); say('MY SETTINGS SAVED ON THIS DEVICE'); } catch (e) { console.warn(e); say('CANNOT SAVE MY SETTINGS'); }
      return;
    }
    if (name === 'myLoad') {
      let data = null;
      try { data = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch (e) { console.warn(e); }
      if (!data) return say('NO SAVED SETTINGS YET');
      const r = S.settingsApply(data, model());
      ui = r.ui; apply(r.engine); say('MY SETTINGS LOADED'); sync(); return;
    }
    if (name === 'genre') return addGenre(arg);
    if (name === 'file') return fileInput?.click();
    if (name === 'crew' || name === 'libFolder') { only(library); library.open(); if (name === 'crew') library.root.querySelector('h3')?.scrollIntoView?.({ block: 'start' }); return; }
    if (name === 'micPanel') { only(mic); mic.openPanel(); return; }
    if (name === 'midi') {
      only(midiPanel);
      (midiPanel ||= createMidiPanel(midi)).toggle();
      const r = await dj.initMidi();
      say(r.ok ? `MIDI: ${r.inputs.join(', ') || 'NO DEVICE FOUND'}` : `MIDI: ${r.reason}`);
    }
  }

  // ---- hardware controls
  function press(id) {
    const slept = wake();
    if (slept && id.startsWith('br.')) return;
    holding.set(id, performance.now());
    if (midi.external) return void dj.press(id);
    if (ui.jump && id === 'br.rotary_press') { holding.delete(id); ui = { ...ui, jump: false }; return changed(); }
    if (id === 'usb.rec') { if (dj.rec) dj.stopRecording(); else dj.startRecording(); return sync(); }
    if (HOLDABLE.has(id)) {
      setTimeout(() => {
        const at = holding.get(id);
        if (at !== undefined && performance.now() - at >= HOLD_MS - 20) { holding.delete(id); ui = S.holdButton(ui, id); changed(); }
      }, HOLD_MS);
      return;
    }
    if (inTree() && TREE_IDS.has(id)) { holding.delete(id); return void treePress(id); }
    dj.press(id);
    const m = /^d([12])\./.exec(id); if (m) ui = { ...ui, active: +m[1] };
    if (id.startsWith('br.')) ui = S.button(ui, id);
    sync();
  }
  function release(id) {
    const at = holding.get(id);
    holding.delete(id);
    if (midi.external) return void dj.release(id);
    if (id === 'usb.rec') return;
    if (HOLDABLE.has(id)) {
      if (at === undefined) return;       // the hold already acted
      if (inTree() && TREE_IDS.has(id)) return void treePress(id);
      dj.press(id); dj.release(id); ui = S.button(ui, id);
      return sync();
    }
    dj.release(id); sync();
  }
  /** Forget a press that turned into a drag (rotary selector). */
  const cancel = (id) => { holding.delete(id); };

  function set(id, v) {
    wake();
    values[id] = v; dj.set(id, v); sync();
  }
  function turn(id, d) {
    wake();
    if (midi.external) return void dj.turn(id, d);
    if (id === 'br.rotary' && inTree()) return void rekordbox.action('rbPage', Math.sign(d));
    if (id === 'br.rotary') {
      const r = S.rotary(ui, Math.sign(d), ui.active, model());
      ui = r.ui || ui; apply(r.engine);
    } else dj.turn(id, d);
    const m = /^d([12])\./.exec(id); if (m) ui = { ...ui, active: +m[1] };
    sync();
  }
  function value(id) {
    if (!(id in values)) values[id] = (dj.state && stateValue(id, dj.state)) ?? defaultValue(id);
    return values[id];
  }
  function apply(engine) {
    for (const e of engine) {
      if (e.k === 'set') { if (e.id in values) values[e.id] = e.v; dj.set(e.id, e.v); }
      else if (e.k === 'turn') dj.turn(e.id, e.v);
      else if (e.id === 'br.preview') dj.send(e.id, 'press', e.v);
      else { dj.press(e.id); dj.release(e.id); }
    }
  }

  // ---- touchscreen (coordinates in its 1280x800)
  const touches = new Map();
  function act(r) {
    if (r.ui) ui = r.ui;
    apply(r.engine);
    if (r.app) app(r.app, r.arg);
    sync();
  }
  function screenDown(pid, x, y) {
    if (wake()) return null;
    const region = S.hit(S.layout(model()), x, y);
    if (!region) return null;
    const t = { region, x, y, held: false };
    touches.set(pid, t);
    if (region.tapUp) return region; // acts in screenUp (file pickers need the release)
    if (region.onHold) t.timer = setTimeout(() => { t.held = true; act(S.hold(region, model())); }, HOLD_MS);
    else act(S.touch(region, x, y, model()));
    return region;
  }
  function screenMove(pid, x, y) {
    const t = touches.get(pid);
    if (t?.region.onDrag) act(S.drag(t.region, x, y, model()));
  }
  function screenUp(pid) {
    const t = touches.get(pid);
    if (!t) return;
    touches.delete(pid);
    clearTimeout(t.timer);
    if (t.region.tapUp || (t.region.onHold && !t.held)) act(S.touch(t.region, t.x, t.y, model()));
    if (t.region.onUp) act(S.lift(t.region, model()));
  }

  // ---- keyboard
  addEventListener('keydown', (e) => {
    const k = KEYMAP[e.code];
    if (!k || !started || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input,textarea')) return;
    if (e.target.closest?.('button') && (e.code === 'Space' || e.code === 'Enter')) return;
    e.preventDefault();
    if (k.step) set(k.id, clamp(value(k.id) + k.step, 0, 1));
    else if (k.turn) turn(k.id, k.turn);
    else if (!e.repeat) press(k.id);
  });
  addEventListener('keyup', (e) => {
    const k = KEYMAP[e.code];
    if (k && started && !k.step && !k.turn) release(k.id);
  });

  const EMPTY = emptyState();

  const api = {
    dj, midi, screen, values, model, press, release, cancel, set, turn, value, say, addGenre, loadFiles, app,
    screenDown, screenMove, screenUp, busy,
    get ui() { return ui; }, set ui(v) { ui = v; changed(); },
    get started() { return !!started; },
    rekordbox, library, mic, only,
    on: (fn) => listeners.push(fn),
    start() {
      return (started ||= (async () => {
        await dj.start();
        sync();
        await addGenre('groove', 1);
        await addGenre('dark', 2);
      })());
    },
    /** Repaint the touchscreen when something changed or a deck is moving. Returns true if it did. */
    frame(now) {
      const playing = dj.state?.decks.some((d) => d.playing);
      if (playing && now - stateAt > 60) { stateAt = now; dj.requestState(); }
      if (!dirty && !playing && !recStart && now - painted < (ui.timer ? 500 : 5000)) return false; // the countdown and screen saver tick
      if (now - painted < 45) return false;
      painted = now; dirty = false;
      const m = model();
      paint(m, S.layout(m));
      return true;
    },
    regions: () => S.layout(model()),
    /** Canvas px per LCD unit (1 = 1280x800). The 3D console raises it when zoomed in on the screen (task 121). */
    get screenScale() { return paint.scale(); },
    setScreenScale(k) { if (paint.setScale(k)) { dirty = true; painted = -1e9; return true; } return false; },
  };
  return api;
}

function emptyState() {
  const deck = (n) => ({ n, name: null, bpm: 0, bpmNow: 0, pos: 0, len: 1, seconds: 0, time: 0, cue: 0, playing: false, hotcues: new Array(8).fill(null), memory: [], loop: { on: false, in: 0, out: 0 }, tempoPos: 0, range: 0.06, ratio: 1,
    keylock: true, sync: false, quantize: false, slip: false, ghost: null, reverse: false, vinyl: true, padMode: 'hotcue', autoCue: true, timeRemain: false, playMode: 'single', shift: false, jogWeight: 0.5, vinylAdj: true, loadLock: false,
    quantBeat: 1, scan: 0, bend: 0, gridShift: 0, padActive: -1, touching: false, hotcueAutoload: true, needleLock: false, cueLevel: 0, vsaMode: 'touch_release', jumpBeats: 0, trackNo: 0 });
  const ch = () => ({ input: 0, trim: 0.5, eq: [0.5, 0.5, 0.5], kill: [false, false, false], color: 0.5, cue: false, fader: 1, meter: 0 });
  return { t: 0, master: 1, decks: [deck(1), deck(2)],
    mixer: { ch: [ch(), ch()], xf: 0.5, xfCurve: 1, master: 0.8, scfx: -1, scParam: 0.5, hpMix: 0, hpLevel: 0.7, hpCue: false, booth: 0.7, clip: false, mic: { mode: 0, hi: 0.5, lo: 0.5, l1: 0.5, l2: 0.5 }, faderCurve: 2, eqMode: 0, masterAtt: 0, boothAtt: 0, hpMono: false, auxSel: 0, auxTrim: 0.5 },
    bfx: { select: 0, name: 'DELAY', channel: 2, on: false, pending: null, level: 0.5, timeSec: 0, bpm: 120, quant: false, frac: 5, timeMs: -1, tapped: false },
    lib: { cursor: 0, tags: [], query: '', view: 'browse', stack: [], filter: false, menu: false, size: 0, visible: [], history: [] },
    rec: { on: false, marks: 0, stopped: [false, false] }, preview: false };
}
