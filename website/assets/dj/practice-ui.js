// SURGE DJ practice UI: the live coach tip and the three practice games. Logic lives in coach-core.js, games-core.js, mix-rules.js.
// Everything here carries [data-teach], so PROFESSIONAL mode hides it, and the coach is also switched off in the core.
import { createCoach } from './coach-core.js';
import { GAMES, createGame, loadBests, recordBest } from './games-core.js';
import { placeCard } from './lessons-core.js';

const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; parent?.appendChild(e); return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stars = (n) => '\u2605'.repeat(n) + '\u2606'.repeat(3 - n);
const ORDER = ['beatmatch', 'eqSwap', 'dropTiming'];

export function createPracticeUi({ ctl, host, lessons, store = localStorage, doc = document }) {
  const body = doc.body, still = matchMedia('(prefers-reduced-motion: reduce)');
  const coach = createCoach({ store, mode: lessons.mode || 'learn', simple: lessons.simple });
  let recorded = null, lastState = null, game = null, gameId = null, gview = 'none', prepping = false, shown = null, lastSig = '', sig2 = '', placedKey = '', dockedSet = false;

  const coachbtn = doc.getElementById('coachbtn'), gamesbtn = doc.getElementById('gamesbtn');
  const button = (parent, label, fn, cls = '', aria) => { const b = el('button', cls, parent, label); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; };

  // ---- coach tip card
  const card = el('section', '', body); card.id = 'livecoach'; card.dataset.teach = ''; card.hidden = true; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite'); card.setAttribute('aria-label', 'Live coach tip');
  const cTop = el('div', 'lc-top', card); el('span', '', cTop, 'COACH'); const cName = el('span', '', cTop);
  const cText = el('p', 'lc-text', card);
  const cBtns = el('div', 'lc-btns', card);
  button(cBtns, 'GOT IT', () => { coach.dismiss(lastState?.t); draw(); }, 'go', 'Close this tip. It will not come back for two minutes');
  button(cBtns, 'COACH OFF', () => { setCoach(false); }, '', 'Switch the live coach off');
  const guide = el('canvas', '', body); guide.id = 'coachguide'; guide.dataset.teach = ''; guide.hidden = true; guide.setAttribute('aria-hidden', 'true');

  // ---- games: list dialog + run/result card
  const dlg = el('div', '', body); dlg.id = 'games'; dlg.dataset.teach = ''; dlg.hidden = true; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-label', 'Practice games');
  el('h2', '', dlg, 'PRACTICE GAMES');
  const dInfo = el('p', 'g-info', dlg, 'Three short games. Each one shows exactly how it scores. Your bests stay on this device.');
  const dList = el('div', 'g-list', dlg);
  const dRow = el('div', 'row', dlg); button(dRow, 'CLOSE', () => openList(false));

  const gcard = el('section', '', body); gcard.id = 'gamecard'; gcard.dataset.teach = ''; gcard.hidden = true; gcard.setAttribute('role', 'region'); gcard.setAttribute('aria-label', 'Practice game');
  const gTop = el('div', 'g-top', gcard), gTitle = el('span', '', gTop), gTime = el('span', '', gTop);
  const gText = el('p', 'g-text', gcard), gLive = el('p', 'g-live', gcard), gBar = el('div', 'g-bar', gcard), gFill = el('i', '', gBar);
  gLive.setAttribute('aria-live', 'off');
  const gPlain = el('p', 'g-plain', gcard);
  const gForm = el('p', 'g-form', gcard); gForm.id = 'g-formula'; gForm.hidden = true;
  const gParts = el('ul', 'g-parts', gcard);
  const gBtns = el('div', 'g-btns', gcard);
  const bHow = button(gBtns, 'HOW IT SCORES', () => { gForm.hidden = !gForm.hidden; bHow.setAttribute('aria-expanded', String(!gForm.hidden)); place(true); }, '', 'Show how this game is scored');
  bHow.setAttribute('aria-expanded', 'false'); bHow.setAttribute('aria-controls', 'g-formula');
  const bAgain = button(gBtns, 'PLAY AGAIN', () => startGame(gameId), 'go');
  const bAll = button(gBtns, 'ALL GAMES', () => { closeGame(); openList(true); });
  const bStop = button(gBtns, 'STOP', () => closeGame(), '', 'Stop this game');
  const gsr = el('div', 'sr-only', body); gsr.setAttribute('role', 'status'); gsr.dataset.teach = '';

  // ---- coach switch
  function setCoach(on) { coach.setEnabled(on); sync(); }
  function sync() {
    coach.setMode(lessons.mode || 'learn'); coach.setSimple(lessons.simple);
    if (coachbtn && sig2 !== String(coach.active)) { sig2 = String(coach.active); coachbtn.setAttribute('aria-pressed', sig2); coachbtn.textContent = 'COACH'; coachbtn.setAttribute('aria-label', coach.active ? 'Live coach is on. Switch it off' : 'Live coach is off. Switch it on'); }
  }
  coachbtn?.addEventListener('click', () => setCoach(!coach.active));
  gamesbtn?.addEventListener('click', () => openList(dlg.hidden));

  // ---- games
  function openList(on) {
    dlg.hidden = !on; gamesbtn?.setAttribute('aria-expanded', String(on));
    if (!on) return;
    const bests = loadBests(store); dList.textContent = '';
    for (const id of ORDER) {
      const g = GAMES[id], row = el('article', 'g-item', dList); row.dataset.game = id;
      const h = el('div', 'g-h', row); el('b', '', h, g.title.toUpperCase());
      const b = bests[id]; const best = el('span', 'g-best', h, b ? `${stars(b.stars)}  best ${Math.round(b.score)}` : 'no score yet'); best.setAttribute('aria-label', b ? `Best ${Math.round(b.score)}, ${b.stars} of 3 stars` : 'No score yet');
      el('p', '', row, g.goal); el('p', 'g-plain', row, g.plain);
      const det = el('details', 'g-how', row); el('summary', '', det, 'How it scores'); el('p', 'g-form', det, g.formula);
      button(row, 'START', () => startGame(id), 'go', `Start ${g.title}`);
    }
    dList.querySelector('button')?.focus();
  }
  const ready = () => !!lastState && lastState.decks.every((d) => d.name);
  async function runOps(ops) {
    prepping = true;
    for (const o of ops) {
      if (o.wait) { await sleep(o.wait); continue; }
      if (o.press) ctl.press(o.press); if (o.release) ctl.release(o.release); if (o.set) ctl.set(o.set[0], o.set[1]);
      if (o.press) { await sleep(45); ctl.release(o.press); }
      await sleep(25);
    }
    await sleep(500); prepping = false; ctl.dj.requestState();
  }
  async function startGame(id) {
    openList(false); gameId = id; game = null; recorded = null; gview = 'prep'; draw();
    if (!ready()) { gText.textContent = 'Building the practice tracks. One moment.'; await sleep(600); if (!ready()) { gview = 'none'; draw(); return; } }
    const g = GAMES[id];
    await runOps(g.prep(lastState));
    if (g.prep2) { await sleep(250); ctl.dj.requestState(); await sleep(200); await runOps(g.prep2(lastState)); }
    game = createGame(id); gview = 'run'; gsr.textContent = `${g.title} started. ${g.goal}`; draw();
    ctl.dj.requestState();
  }
  function closeGame() { game = null; gview = 'none'; gameId = null; draw(); }
  function fmt(id, l) {
    if (id === 'beatmatch') return `BPM gap ${l.bpmGap.toFixed(1)}   beat offset ${l.offset.toFixed(2)}${l.synced ? '   SYNC IS ON: it scores 0' : ''}`;
    if (id === 'eqSwap') return `bass clash ${l.clashSecs.toFixed(1)} s   deck 1 ${Math.round(l.a1 * 100)}%   deck 2 ${Math.round(l.a2 * 100)}%`;
    return `next phrase line in ${l.beatsToPhrase.toFixed(1)} beats${l.deck1Playing ? '' : '   (deck 1 is stopped)'}`;
  }
  function draw() {
    const showCoach = !!shown && gview !== 'run' && lessons.view !== 'lesson' && coach.active;
    card.hidden = !showCoach;
    if (showCoach) { cName.textContent = ''; cText.textContent = shown.text; }
    gcard.hidden = gview === 'none';
    if (gview === 'none') { if (dockedSet) { body.style.setProperty('--coach', '0px'); dockedSet = false; } body.classList.remove('game-docked'); lessons.setExtra?.([]); return; }
    placedKey = ''; requestAnimationFrame(() => place(true));
    const g = GAMES[gameId];
    gTitle.textContent = g.title.toUpperCase();
    const run = gview === 'run', res = gview === 'result', pre = gview === 'prep';
    gText.textContent = pre ? 'Setting up the decks...' : run ? g.goal : '';
    gText.hidden = res; gLive.hidden = !run; gBar.hidden = !run; gPlain.hidden = pre; gParts.hidden = !res; bAgain.hidden = !res; bAll.hidden = !res; bStop.hidden = res; bHow.hidden = pre;
    gPlain.textContent = g.plain; gForm.textContent = g.formula; if (pre) gForm.hidden = true;
    bHow.setAttribute('aria-expanded', String(!gForm.hidden));
    if (!run) gTime.textContent = '';
    if (res) {
      const r = game.result, b = (recorded ||= recordBest(store, gameId, r));
      gTitle.textContent = `${g.title.toUpperCase()}: ${stars(r.stars)}`;
      gTime.textContent = `${Math.round(r.score)} / 100`;
      gParts.textContent = '';
      for (const p of r.parts) el('li', '', gParts, `${p.label}: ${Math.round(p.value)} of ${p.max}`);
      el('li', '', gParts, b.isBest ? `New best: ${Math.round(r.score)}` : `Your best: ${Math.round(b.best.score)} (${stars(b.best.stars)})`);
      gsr.textContent = `${g.title} finished. ${r.stars} of 3 stars, ${Math.round(r.score)} out of 100.`;
      if (dlg.hidden === false) openList(true);
    }
  }
  function progress(p, id) {
    if (p.state === 'done') { gview = 'result'; draw(); return; }
    gTime.textContent = `${Math.ceil(p.secsLeft)} s`;
    gLive.textContent = fmt(id, p.live);
    const q = id === 'beatmatch' ? p.live.quality / 100 : id === 'eqSwap' ? Math.max(0, 1 - p.live.clashSecs / 6) : Math.max(0, 1 - p.live.beatsToPhrase / 16);
    gFill.style.width = `${Math.round(Math.max(0, Math.min(1, q)) * 100)}%`;
  }

  // ---- engine feed
  ctl.dj.on('state', (st) => {
    lastState = st;
    if (prepping) return;
    if (game && gview === 'run') progress(game.feed(st), gameId);
    if (coach.active && gview !== 'run') {
      const tip = coach.feed(st);
      if ((tip && tip.id) !== (shown && shown.id)) { shown = tip; if (tip) { cText.textContent = tip.text; gsr.textContent = ''; } draw(); }
    } else if (shown) { shown = null; draw(); }
  });

  // ---- game card: docked under the panel on phones (the panel shrinks above it), otherwise placed clear of every control the game needs
  function place(force) {
    if (gview === 'none' || gcard.hidden) return;
    if (innerWidth <= 760) {
      gcard.style.left = gcard.style.top = gcard.style.bottom = gcard.style.transform = '';
      body.classList.add('game-docked');
      const h = `${Math.ceil(gcard.offsetHeight)}px`;
      if (body.style.getPropertyValue('--coach') !== h) body.style.setProperty('--coach', h);
      dockedSet = true; return;
    }
    body.classList.remove('game-docked');
    const rects = (gview === 'run' && gameId ? GAMES[gameId].needs : []).map((id) => host.rect(id)).filter((r) => r && r.w > 0);
    const card = { w: gcard.offsetWidth, h: gcard.offsetHeight }, v = host.view();
    const key = [card.w, card.h, v.w, v.h, v.top, ...rects.map((r) => Math.round(r.x) + ',' + Math.round(r.y) + ',' + Math.round(r.w))].join('|');
    if (!force && key === placedKey) return;
    placedKey = key;
    const p = rects.length ? placeCard(rects[0], card, v, 14, rects.slice(1)) : { x: (v.w - card.w) / 2, y: v.h - (v.bottom || 0) - card.h - 10 };
    Object.assign(gcard.style, { left: `${Math.round(p.x)}px`, top: `${Math.round(p.y)}px`, bottom: 'auto', transform: 'none' });
  }

  // ---- glow on the control the tip is about (3D: drawn here, flat: the shared t-glow class)
  function frame(now) {
    sync();
    const gids = gview === 'run' && gameId ? GAMES[gameId].needs : [];
    lessons.setExtra?.(gids);
    place(false);
    const ctlIds = gids.length ? gids : shown && !card.hidden ? shown.ctl : [];
    const layout = host.layout(), sig = [layout, ctlIds.join()].join('|');
    if (layout === 'flat') {
      guide.hidden = true;
      if (sig !== lastSig) {
        for (const e of doc.querySelectorAll('#panel .lc-glow')) e.classList.remove('lc-glow');
        ctlIds.forEach((id, i) => { if (!gids.length || i === 0) host.reveal(id); doc.querySelector(`#panel [data-ctl="${id}"]`)?.classList.add('lc-glow'); });
        // a game needs controls on several pages: glow every tab that holds one
        const zones = new Set(ctlIds.map((id) => doc.querySelector(`#panel [data-ctl="${id}"]`)?.closest('.p-page')).filter(Boolean).map((pg) => [...pg.classList].find((c) => /^p-(deck1|deck2|mixer|fx|screen)$/.test(c))?.slice(2)));
        doc.querySelectorAll('#panel .p-tab').forEach((t) => t.classList.toggle('lc-glow', !!gids.length && zones.has(t.dataset.zone)));
        lastSig = sig;
      }
      return;
    }
    lastSig = '';
    guide.hidden = !ctlIds.length;
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (guide.width !== w || guide.height !== h) { guide.width = w; guide.height = h; }
    const g = guide.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    const pulse = still.matches ? 1 : 0.65 + 0.35 * Math.sin(now / 1000 * 2.2);
    for (const id of ctlIds) {
      const b = host.rect(id); if (!b) continue;
      g.strokeStyle = `rgba(255,176,0,${pulse})`; g.lineWidth = 3; g.shadowColor = '#ffb000'; g.shadowBlur = 10;
      g.beginPath(); g.roundRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10, 8); g.stroke();
    }
  }
  doc.defaultView.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dlg.hidden) openList(false); });
  sync(); draw();
  return {
    coach, frame, get tip() { return shown; }, get gameView() { return gview; }, get game() { return game; }, startGame, openList, closeGame, setCoach, needs: (id) => GAMES[id].needs,
    /** test hook: feed a synthetic state through the same path as the engine */
    feed: (st) => { lastState = st; if (game && gview === 'run') progress(game.feed(st), gameId); const tip = coach.active ? coach.feed(st) : null; if ((tip && tip.id) !== (shown && shown.id)) { shown = tip; draw(); } return tip; },
  };
}
