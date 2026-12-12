// Stamp passport (mockup). Stamps live in localStorage 'surge-passport' as
// [{code, night, date, seed}] so fit.html can redraw them via window.SurgePassport.drawStamp.
const KEY = 'surge-passport';
const NIGHTS = { 'SURGE-001': ['SURGE 001', '2026-03-14'], 'SURGE-002': ['SURGE 002', '2026-05-23'], 'SURGE-003': ['SURGE 003', '2026-08-08'], 'SURGE-004': ['SURGE 004', '2026-10-17'], 'SURGE-005': ['SURGE 005', '2026-11-28'], 'SURGE-006': ['SURGE 006', '2026-12-05'] };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const save = (a) => localStorage.setItem(KEY, JSON.stringify(a));
const rng = (seed) => { let s = seed % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };

export function drawStamp(cv, st) {
  const S = cv.width, c = cv.getContext('2d'), r = rng(st.seed), blood = st.seed % 2 === 0;
  const ink = blood ? '227,20,31' : '235,232,225';
  c.clearRect(0, 0, S, S); c.save(); c.translate(S / 2, S / 2); c.rotate((r() - 0.5) * 0.5);
  const shape = st.seed % 3; c.strokeStyle = `rgba(${ink},.9)`; c.fillStyle = `rgba(${ink},.9)`; c.lineWidth = S * 0.035;
  const R = S * 0.38;
  c.beginPath();
  if (shape === 0) c.arc(0, 0, R, 0, 7); else if (shape === 1) c.rect(-R, -R * .72, R * 2, R * 1.44);
  else for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .5; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); }
  c.closePath(); c.stroke(); c.lineWidth = S * 0.012; c.beginPath(); c.arc(0, 0, R * .82, 0, 7); if (shape !== 1) c.stroke();
  c.textAlign = 'center'; c.font = `600 ${S * .13}px Tektur, Michroma, sans-serif`; c.fillText(st.night.split(' ')[0], 0, -R * .28);
  c.font = `700 ${S * .22}px Tektur, Michroma, sans-serif`; c.fillText(st.night.split(' ')[1] || '', 0, R * .14);
  c.font = `500 ${S * .07}px 'IBM Plex Mono', monospace`; c.fillText(st.date, 0, R * .5);
  c.restore();
  // smudge: erase speckle + ink drag
  const im = c.getImageData(0, 0, S, S), d = im.data, r2 = rng(st.seed + 99);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4; if (!d[i + 3]) continue;
    const n = Math.sin(x * .31 + st.seed) * Math.sin(y * .27 - st.seed) + r2() * 1.3;
    d[i + 3] *= n > 0.95 ? 0.15 : 0.55 + 0.45 * Math.min(1, n + 0.5);
  }
  c.putImageData(im, 0, 0);
  c.globalCompositeOperation = 'source-atop'; c.filter = 'blur(0px)';
}

export function createPassport(container, opts = {}) {
  container.classList.add('passport');
  container.innerHTML = `<div class="pp-head"><b>STAMP PASSPORT</b><span class="pp-count"></span></div>
  <div class="pp-grid" role="list"></div>
  <form class="pp-form"><label for="pp-code">Enter stamp code</label><div><input id="pp-code" autocomplete="off" placeholder="e.g. SURGE-003" spellcheck="false"><button type="submit">Add night</button></div><p class="pp-msg" role="status"></p></form>
  <p class="pp-note">Mockup. Codes are handed over at the door on a wrist stamp. Demo codes: SURGE-001 to SURGE-006. Saved on this device only (localStorage "surge-passport").</p>`;
  const grid = container.querySelector('.pp-grid'), msg = container.querySelector('.pp-msg'), cnt = container.querySelector('.pp-count');
  function render() {
    const a = load(); grid.innerHTML = ''; cnt.textContent = `${a.length} / ${Object.keys(NIGHTS).length} NIGHTS`;
    a.forEach((st) => { const li = document.createElement('div'); li.className = 'pp-cell'; li.setAttribute('role', 'listitem'); const cv = document.createElement('canvas'); cv.width = cv.height = 220; cv.setAttribute('aria-label', `Stamp ${st.night}`); drawStamp(cv, st); li.append(cv); grid.append(li); });
    for (let i = a.length; i < Math.max(6, a.length); i++) { const li = document.createElement('div'); li.className = 'pp-cell empty'; li.setAttribute('aria-hidden', 'true'); li.textContent = String(i + 1).padStart(2, '0'); grid.append(li); }
  }
  container.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault(); const inp = container.querySelector('input'), code = inp.value.trim().toUpperCase(), a = load();
    if (!NIGHTS[code]) { msg.textContent = 'Code not recognised. Mockup codes: SURGE-001 to SURGE-006.'; return; }
    if (a.some((s) => s.code === code)) { msg.textContent = 'Already stamped.'; return; }
    const [night, date] = NIGHTS[code]; a.push({ code, night, date, seed: 17 + a.length * 31 + parseInt(code.slice(-3), 10) }); save(a);
    inp.value = ''; msg.textContent = `${night} stamped.`; render(); opts.onChange && opts.onChange(a);
  });
  render();
  const api = { render, stamps: load, clear() { save([]); render(); } };
  window.SurgePassport = Object.assign(window.SurgePassport || {}, { drawStamp, load, key: KEY }); return api;
}
export const passportCSS = `
.passport{max-width:560px;margin:0 auto;padding:20px;border:1px solid #2a2a2e;background:#0a0a0c;color:#ebe8e1;font-family:'IBM Plex Mono',monospace}
.pp-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}.pp-head b{font-family:'Tektur',sans-serif;font-weight:500;letter-spacing:.14em;font-size:15px}.pp-count{font-size:10px;letter-spacing:.2em;color:#e3141f}
.pp-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.pp-cell{aspect-ratio:1;background:#111114;border:1px solid #1d1d21;display:grid;place-items:center;font-size:11px;color:#3a3a40}.pp-cell canvas{width:100%;height:100%}
.pp-form{margin-top:16px}.pp-form label{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#bdbab3}.pp-form div{display:flex;gap:8px;margin-top:6px}
.pp-form input{flex:1;min-width:0;background:#000;border:1px solid #3a3a40;color:#ebe8e1;padding:12px;font:inherit;font-size:14px;letter-spacing:.1em;text-transform:uppercase}.pp-form input:focus{outline:2px solid #e3141f}
.pp-form button{background:#e3141f;color:#fff;border:0;padding:0 16px;font:inherit;font-size:11px;letter-spacing:.16em;text-transform:uppercase;cursor:pointer}
.pp-msg{min-height:16px;margin:8px 0 0;font-size:11px;color:#bdbab3}.pp-note{margin:10px 0 0;font-size:10px;line-height:1.5;color:#7d7b76}`;
