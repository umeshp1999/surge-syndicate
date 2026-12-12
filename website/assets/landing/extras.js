// SURGE stage hero extras (task 70): UI + state for night clock, room weather, drop-code hunt, beam aim, energy meter,
// crowd hotspots (shop the crowd), step-to-decks fly-in, set-time playlist, invite link, LED handle. Maths lives in extras-core.js (node-tested).
// Everything is local: nothing is sent, posted or stored off this device. Flash rules: no dips in the boot, hotspots do not blink
// (the pulse is a 2.4 s opacity breathe on a 10 px dot, off in calm / reduced motion), the aim and set only move light slowly.
import * as X from './extras-core.js';
import { SAFE, layerFade } from './stage-core.js';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const store = {
  get(k, s = localStorage) { try { return s.getItem(k); } catch (e) { return null; } },
  set(k, v, s = localStorage) { try { s.setItem(k, v); } catch (e) { /* private mode */ } },
};
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const pad2 = (n) => String(n).padStart(2, '0');

export function initExtras({ L, win, getStage, isStill, go, restartBoot, eyeZ, dollyM, query }) {
  const Q = query, E = { ready: false, log: [] };
  L.extras = E;

  /* ---------------- state ---------------- */
  const hourOverride = Q.get('hour');
  const nowDate = () => { if (hourOverride == null) return new Date(); const d = new Date(); d.setHours(+hourOverride, +(Q.get('min') || 0), 0, 0); return d; };
  let night = X.nightPhase(nowDate());
  const seedQ = Q.get('seed');
  let seed = seedQ != null ? +seedQ : +store.get('surge-visit-seed', sessionStorage);
  if (!seed) { seed = (Math.random() * 2 ** 31) | 0 || 1; store.set('surge-visit-seed', String(seed), sessionStorage); }
  const weather = X.roomWeather(seed);
  const nKey = X.nightKey(nowDate()), EKEY = 'surge-landing-energy';
  let energy = X.loadEnergy(store.get(EKEY), nKey);
  let unlocked = store.get('surge-landing-dropcode') === '1';
  const member = () => { try { const m = JSON.parse(store.get('surge-member')); return m && /^[A-Za-z0-9]{6,}$/.test(m.code) ? m : null; } catch (e) { return null; } };
  Object.assign(E, { night, weather, seed, nightKey: nKey });
  const bump = (kind, n = 1) => { energy = X.bumpEnergy(energy, kind, n); E.energy = energy.v; };
  E.bump = bump;

  /* ---------------- DOM ---------------- */
  const leak = el('div', 'x-leak'); leak.id = 'xLeak'; leak.setAttribute('aria-hidden', 'true');
  const hud = el('aside', 'x-hud'); hud.id = 'xHud'; hud.setAttribute('aria-label', 'Room tools');
  const word = (w) => `${w.haze > 1.1 ? 'thick' : w.haze < 0.85 ? 'thin' : 'medium'} haze, ${w.tempK < 5400 ? 'warm' : w.tempK > 6600 ? 'cool' : 'neutral'} light`;
  hud.innerHTML = `
    <div class="x-chip" id="xNight"><span class="x-dot" aria-hidden="true"></span><b id="xNightL"></b><em id="xClock"></em></div>
    <div class="x-weather" id="xWeather"></div>
    <div class="x-energy" id="xEnergy" role="img" aria-label="Crowd energy, local to this night"><span>Room energy</span><i><b id="xEnergyBar"></b></i><em id="xEnergyL"></em></div>
    <div class="x-btns">
      <button type="button" class="x-btn" id="xCodeBtn">Have a code?</button>
      <button type="button" class="x-btn" id="xInviteBtn">Invite a friend in</button>
      <button type="button" class="x-btn" id="xReplay" title="Replay the lights-up">Lights up ↺</button>
      <button type="button" class="x-btn" id="xSet" hidden>Play the set</button>
    </div>
    <p class="x-set" id="xSetInfo" hidden aria-live="off"></p>`;
  const hot = el('div', 'x-hot'); hot.id = 'xHot';
  const toast = el('div', 'x-toast'); toast.id = 'xToast'; toast.setAttribute('role', 'status'); toast.hidden = true;
  document.body.append(leak, hot, hud, toast);
  const showToast = (msg, ms = 4200) => { toast.textContent = msg; toast.hidden = false; clearTimeout(showToast.t); showToast.t = setTimeout(() => { toast.hidden = true; }, ms); };

  function refreshNight() {
    const d = nowDate(); night = X.nightPhase(d); E.night = night;
    $('#xNightL').textContent = night.label; $('#xClock').textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; hud.dataset.phase = night.phase;
    $('#xWeather').textContent = `Tonight's room: ${word(weather)}`;
  }
  refreshNight(); setInterval(refreshNight, 30000);

  /* ---------------- hotspots: shop the crowd + step to the decks ---------------- */
  const spots = X.HOTSPOTS.map((h) => {
    const a = el('a', 'hs', `<i aria-hidden="true"></i><span class="hs-l"><b></b><em></em></span>`);
    a.href = X.shopHref(h.product); a.dataset.id = h.id; a.dataset.product = h.product;
    $('b', a).textContent = h.label; $('em', a).textContent = `${h.note} · mock mapping`;
    a.setAttribute('aria-label', `${h.label}, worn by the person ${h.note.toLowerCase()}. Opens the shop (mock mapping).`);
    hot.append(a); return { h, a };
  });
  const booth = el('a', 'hs hs-booth', `<span class="hs-pill">Step to the decks <span aria-hidden="true">→</span></span>`);
  booth.href = X.BOOTH.href; booth.setAttribute('aria-label', 'Step to the decks: fly over the DJ\'s shoulder into the DJ console');
  hot.append(booth);
  let openSpot = null;
  const closeSpots = () => { spots.forEach((s) => s.a.classList.remove('open')); openSpot = null; };
  spots.forEach(({ h, a }) => {
    a.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') bump('hotspot'); });
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      if (matchMedia('(hover: none)').matches && openSpot !== a) { closeSpots(); a.classList.add('open'); openSpot = a; bump('hotspot'); return; }   // touch: first tap shows the name, second opens
      bump('hotspot', 2); E.lastHotspot = h.product; go(a.getAttribute('href'));
    });
  });
  addEventListener('pointerdown', (e) => { if (openSpot && !e.target.closest('.hs')) closeSpots(); });

  let flyT0 = null, flying = false;
  function startFly() {
    if (flying) return; flying = true; E.flying = true;
    const href = X.BOOTH.href;
    if (window.SURGE_SOUND && SURGE_SOUND.on) SURGE_SOUND.play('whoosh-open');
    if (isStill()) { go(href); return; }
    flyT0 = performance.now(); E.flyHref = href;
    setTimeout(() => { $('#doorfx') && $('#doorfx').classList.add('on'); }, 900);     // two dark panels close, no light flash
    setTimeout(() => { E.navigated = href; go(href, true); }, 1700);
  }
  // the dots follow the parallax, which can be ~40 px at the screen edges: hold the view still while the pointer is on one, so aiming is steady
  let frozenBy = null;
  [...spots.map((s) => s.a), booth].forEach((a) => {
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'touch' || win.state().mode !== 'pointer') return; const t = win.state().target; win.setHead({ x: t.x, y: t.y, z: t.z }); frozenBy = a; E.frozen = true; });
    a.addEventListener('pointerleave', () => { if (frozenBy === a && win.state().mode === 'manual') { frozenBy = null; E.frozen = false; win.setMode('pointer'); } });
  });
  booth.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); bump('hotspot', 3); startFly(); });
  addEventListener('pageshow', (e) => { if (e.persisted) { flying = false; E.flying = false; flyT0 = null; } });

  /* ---------------- drop-code form + members' drop card ---------------- */
  const dlg = el('div', 'x-dlg'); dlg.id = 'xDlg'; dlg.hidden = true; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'xDlgT');
  document.body.append(dlg);
  let lastFocus = null;
  function openDlg(html, focusSel) {
    lastFocus = document.activeElement; dlg.innerHTML = `<div class="x-box">${html}</div>`; dlg.hidden = false;
    const f = focusSel && $(focusSel, dlg); (f || $('button, input, a', dlg)).focus();
  }
  function closeDlg() { dlg.hidden = true; dlg.innerHTML = ''; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-x=close]')) closeDlg(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dlg.hidden) closeDlg(); });
  dlg.addEventListener('keydown', (e) => {          // keep Tab inside the dialog
    if (e.key !== 'Tab') return; const f = [...dlg.querySelectorAll('button, input, a[href]')].filter((n) => !n.disabled); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function dropCard() {
    openDlg(`<p class="x-k">Members' drop · mock</p><h2 id="xDlgT">You found it.</h2>
      <p>Door code accepted. Drop 01, the SURGE × BAVA tank, opens to code holders ten minutes before the list. Twelve pieces are held back, numbered 001 to 012.</p>
      <p class="x-small">Placeholder card: nothing is reserved, sent or sold. Your unlock lives on this device only.</p>
      <div class="x-row"><a class="btn btn-red" href="${X.shopHref('thorn')}" data-x="shop">Open the tank <span class="arr">→</span></a><button class="btn" type="button" data-x="close">Close</button></div>`, '[data-x=shop]');
    $('[data-x=shop]', dlg).addEventListener('click', (e) => { e.preventDefault(); go(X.shopHref('thorn')); });
  }
  function codeForm() {
    openDlg(`<p class="x-k">Drop code</p><h2 id="xDlgT">Found something?</h2>
      <p>Somewhere in the room a code is stencilled where only some angles can read it. Move your head, or your cursor, to the right of the booth and look low.</p>
      <form id="xCodeForm" novalidate><label class="sr-only" for="xCodeIn">Drop code</label><input id="xCodeIn" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="14" placeholder="XXX-0000"><button class="btn btn-red" type="submit">Unlock</button></form>
      <p class="x-err" id="xCodeErr" role="alert"></p><div class="x-row"><button class="btn" type="button" data-x="close">Not now</button></div>`, '#xCodeIn');
    $('#xCodeForm', dlg).addEventListener('submit', (e) => {
      e.preventDefault(); const v = $('#xCodeIn', dlg).value;
      if (X.checkCode(v)) { unlocked = true; store.set('surge-landing-dropcode', '1'); bump('code'); syncCodeBtn(); if (window.SURGE_SOUND) SURGE_SOUND.play('unlock'); E.codeEntered = true; dropCard(); }
      else { $('#xCodeErr', dlg).textContent = 'Not it. Look closer: low, right of the decks.'; E.codeWrong = (E.codeWrong || 0) + 1; }
    });
  }
  const syncCodeBtn = () => { $('#xCodeBtn').textContent = unlocked ? "Members' drop" : 'Have a code?'; };
  $('#xCodeBtn').addEventListener('click', () => (unlocked ? dropCard() : codeForm()));
  syncCodeBtn();

  /* ---------------- invite a friend ---------------- */
  const base = () => location.origin && location.origin !== 'null' ? location.origin + location.pathname : location.href.split(/[?#]/)[0];
  $('#xInviteBtn').addEventListener('click', () => {
    const m = member(), link = X.inviteLink(m && m.code, base());
    openDlg(`<p class="x-k">Invite · mock</p><h2 id="xDlgT">Bring someone into the room</h2>
      <p>${m ? 'This link opens the room with your invite code on it. Send it only to someone you would vouch for.' : 'You are not a member on this device yet, so this link carries no code. Enter your invite code under "Bring someone in" lower on this page and the link will carry it.'}</p>
      <div class="x-link"><input id="xLink" readonly value="${link}" aria-label="Invite link"><button class="btn" type="button" id="xCopy">Copy</button></div>
      <p class="x-small">Nothing is sent from here: copying is the only action, and it is yours to paste where you choose.</p>
      <div class="x-row"><button class="btn" type="button" data-x="close">Close</button></div>`, '#xCopy');
    $('#xCopy', dlg).addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(link); e.target.textContent = 'Copied'; } catch (er) { $('#xLink', dlg).select(); e.target.textContent = 'Select it'; } });
    bump('hotspot');
  });
  const invitedBy = X.parseInvite(location.search);
  if (invitedBy) { store.set('surge-landing-invitedby', invitedBy); E.invitedBy = invitedBy; setTimeout(() => showToast(`You were brought in with invite ${invitedBy}. Mock: nothing is checked or sent.`, 6000), 4200); }

  /* ---------------- LED bars: member handle, then the code, once per arrival ---------------- */
  let ledDone = false;
  function ledOnArrival(stage, now) {
    if (ledDone || isStill()) return; ledDone = true;
    const h = X.memberHandle(member()), t = now / 1000;
    if (h) stage.ledShow(0, h, t);
    stage.ledShow(1, X.CODE, t + 0.4);
    E.led = { handle: h, code: X.CODE, at: now };
  }

  /* ---------------- sound: lights-up hum (only with sound on), set player ---------------- */
  let humNodes = null;
  function hum() {
    if (!(window.SURGE_SOUND && SURGE_SOUND.on)) return; const ctx = SURGE_SOUND.ctx(), out = SURGE_SOUND.out(); if (!ctx || !out) return;
    const t = ctx.currentTime, g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 3.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 5.2);
    const o = [55, 110.4, 164.9].map((f, i) => { const s = ctx.createOscillator(); s.type = i ? 'sine' : 'sawtooth'; s.frequency.value = f; const sg = ctx.createGain(); sg.gain.value = i ? 0.5 : 0.35; s.connect(sg).connect(lp); s.start(t); s.stop(t + 5.3); return s; });
    lp.connect(g).connect(out); E.hum = (E.hum || 0) + 1; humNodes = o;
  }
  $('#xReplay').addEventListener('click', () => { if (isStill()) return; restartBoot(); ledDone = false; hum(); });
  E.hum = 0; E.humOnLoad = () => hum();

  let setState = null, setBtn = $('#xSet'), setInfo = $('#xSetInfo'), lastPos = 0, setLevel = 0;
  async function playSet() {
    const plan = X.setPlan(night.phase);
    setBtn.disabled = true; setInfo.hidden = false; setInfo.textContent = `Rendering the set: ${plan.genre}…`;
    let mod; try { mod = await import('../dj/genres.js'); } catch (e) { setInfo.textContent = 'The genre engines did not load.'; setBtn.disabled = false; return; }
    let t; try { t = await mod.getTrack(plan.genre, plan.seed, { onProgress: (p) => { setInfo.textContent = `Rendering the set: ${plan.genre} ${Math.round(p * 100)}%`; } }); } catch (e) { setInfo.textContent = 'Could not render the set.'; setBtn.disabled = false; return; }
    if (!(window.SURGE_SOUND && SURGE_SOUND.on)) { setInfo.hidden = true; setBtn.disabled = false; return; }     // sound was switched off while it rendered
    const ctx = SURGE_SOUND.ctx(), src = ctx.createBufferSource(); src.buffer = mod.toAudioBuffer ? t.buffer : t.buffer; src.loop = false;
    const g = ctx.createGain(); g.gain.value = 0.9; src.connect(g).connect(SURGE_SOUND.out() || ctx.destination);
    if (L.synthBeat) L.synthBeat(false);                                  // the set replaces the built-in 138 BPM loop
    SURGE_BEAT.setExternal(true);
    const t0 = ctx.currentTime + 0.08; src.start(t0); lastPos = 0;
    setState = { src, g, t0, t, ctx, kicks: 0, section: null };
    src.onended = () => { if (setState && setState.src === src) stopSet(); };
    setBtn.textContent = 'Stop the set'; setBtn.disabled = false; setBtn.setAttribute('aria-pressed', 'true'); E.set = { name: t.name, bpm: t.bpm, genre: plan.genre, playing: true };
    setInfo.textContent = `Now playing: ${t.name} · ${Math.round(t.bpm)} BPM · ${plan.genre}`;
    bump('code', 0.25);
  }
  function stopSet() {
    if (!setState) return; try { setState.src.onended = null; setState.src.stop(); } catch (e) { /* ended */ }
    setState = null; setLevel = 0; SURGE_BEAT.setExternal(false); setBtn.textContent = 'Play the set'; setBtn.removeAttribute('aria-pressed'); setInfo.hidden = true; if (E.set) E.set.playing = false;
  }
  setBtn.addEventListener('click', () => (setState ? stopSet() : playSet()));
  function setTick() {        // beats of the playing track -> the shared beat bus (3/s cap and calm rule stay in the bus); section energy -> setLevel
    if (!setState) return;
    if (!(window.SURGE_SOUND && SURGE_SOUND.on)) { stopSet(); return; }
    const pos = setState.ctx.currentTime - setState.t0; if (pos < 0) return;
    const grid = setState.t.beatgrid, n = X.beatsCrossed(grid, lastPos, pos); lastPos = pos;
    if (n > 0 && SURGE_BEAT.mixKick(1)) setState.kicks++;
    const sec = X.sectionAt(grid.sections, pos), target = X.sectionEnergy(sec.name);
    setLevel += (target - setLevel) * 0.02; E.set.section = sec.name; E.set.level = setLevel; E.set.kicks = setState.kicks;
  }
  const soundSync = () => { const on = !!(window.SURGE_SOUND && SURGE_SOUND.on); setBtn.hidden = !on; if (!on && setState) stopSet(); };
  setInterval(soundSync, 400);

  /* ---------------- per-frame ---------------- */
  let aim = 0, lastAimBump = 0, lastDwell = 0, saveT = 0, flyP = 0;
  const _v = { x: 0, y: 0 };
  const projector = (THREE) => { const v = new THREE.Vector3(); return (p, cam) => v.copy(p).project(cam); };
  let project = null;
  function frame(now, dt, { stage, THREE, scrollP, bootT, eye, dolly }) {
    if (!project) project = projector(THREE);
    const still = isStill(), cam = win.camera;
    // head -> normalised range
    const hx = X.headNorm(eye ? eye.x : 0, SAFE.x), hy = X.headNorm(eye ? eye.y : 0, SAFE.y);
    // aim the centre moving head: eased, clamped
    const tgt = still ? 0 : X.aimAngle(hx); aim += (tgt - aim) * Math.min(1, dt * 3.2);
    if (Math.abs(aim) > 0.05 && now - lastAimBump > 2000) { lastAimBump = now; bump('beam'); }
    if (now - lastDwell > 1000) { lastDwell = now; if (!document.hidden) bump('dwell'); }
    if (now - saveT > 5000) { saveT = now; store.set(EKEY, JSON.stringify(energy)); }
    setTick();
    // fly-in toward the DJ
    if (flyT0 != null) flyP = clamp((performance.now() - flyT0) / 1700); const fly = flyP * flyP * (3 - 2 * flyP);
    // LED handle / code once the rig is up
    const boot = X.bootSchedule(bootT, still);
    if (boot.done && stage && !ledDone) ledOnArrival(stage, now);
    // overlays
    const hudA = (1 - clamp((scrollP - 0.04) / 0.08)) * (1 - clamp(fly * 1.6));      // the tools step aside while you fly to the decks
    hud.style.opacity = hudA.toFixed(3); hud.style.pointerEvents = hudA > 0.5 ? '' : 'none';
    leak.style.opacity = (night.leak * 0.9 * boot.crowd).toFixed(3);
    $('#xEnergyBar').style.transform = `scaleX(${energy.v.toFixed(3)})`; $('#xEnergyL').textContent = X.energyLabel(energy.v);
    // hotspots follow the parallax
    const showHot = boot.crowd > 0.9 && scrollP < 0.1 && !flying;
    const w = innerWidth, h = innerHeight; let visibleN = 0;
    const place = (a, px, py, depth, name) => {
      const wp = stage.worldPoint(px, py, depth), p = project(wp, cam);
      const x = (p.x + 1) / 2 * w, y = (1 - p.y) / 2 * h, on = showHot && p.z < 1 && x > 18 && x < w - 18 && y > 70 && y < h - 18;
      a.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; a.style.opacity = on ? String(layerFade(depth, dolly, eyeZ)) : '0';
      a.classList.toggle('flip', x > w * 0.45); a.style.pointerEvents = on ? '' : 'none'; a.tabIndex = on ? 0 : -1; a.dataset.x = x.toFixed(0); a.dataset.y = y.toFixed(0); a.dataset.on = on ? '1' : '0'; if (on) visibleN++;
    };
    for (const { h: s, a } of spots) place(a, s.px, s.py, s.depth);
    place(booth, X.BOOTH.px, X.BOOTH.py, X.BOOTH.depth);
    E.visibleHotspots = visibleN; E.hx = hx; E.hy = hy; E.aim = aim; E.fly = fly; E.reveal = X.codeReveal(hx);
    return { night, weather, aim, fly, energy: energy.v, setLevel, hx };
  }
  E.ready = true; E.frame = frame; E.dropCard = dropCard; E.codeForm = codeForm; E.startFly = startFly; E.playSet = playSet; E.stopSet = stopSet; E.openSpots = spots; E.setNow = (d) => { night = X.nightPhase(d); E.night = night; };
  E.refreshNight = refreshNight; E.get = () => ({ energy, unlocked, night, weather });
  return E;
}
