// Drop 02 waitlist (mockup). createWaitlist(el) renders into el and returns { refresh, destroy }.
// Invite holders only (member state from index.html: localStorage 'surge-member').
// Nothing is sent anywhere: localStorage 'surge-waitlist-drop02' only.
import { KEY, MEMBER_KEY, SEED_HANDLES, isMember, readState, stats, join, leave, validateHandle } from './waitlist-core.js';

export const waitlistCSS = `
.wl{max-width:560px;margin:0 auto;padding:22px;border:1px solid #2a2a2e;background:#0a0a0c;color:#ebe8e1;font-family:'IBM Plex Mono',ui-monospace,monospace;box-sizing:border-box}
.wl *{box-sizing:border-box}
.wl-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.wl-head b{font-family:'Tektur',Michroma,sans-serif;font-weight:500;letter-spacing:.14em;font-size:15px}
.wl-tag{font-size:10px;letter-spacing:.2em;color:#e3141f}
.wl-spots{display:flex;align-items:baseline;gap:12px;padding:14px 0;border-top:1px solid #1d1d21;border-bottom:1px solid #1d1d21}
.wl-num{font-family:'Tektur',Michroma,sans-serif;font-size:44px;line-height:1;font-weight:500;color:#ebe8e1}
.wl-spots span.wl-lbl{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#bdbab3}
.wl-bar{height:4px;background:#1d1d21;margin:10px 0 0}.wl-bar i{display:block;height:100%;background:#e3141f}
.wl-form{margin-top:16px}
.wl-form label{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#bdbab3}
.wl-row{display:flex;gap:8px;margin-top:6px}
.wl-in{position:relative;flex:1;min-width:0}
.wl-in b{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:#7d7b76;font-weight:400}
.wl-form input{width:100%;background:#000;border:1px solid #3a3a40;color:#ebe8e1;padding:12px 12px 12px 28px;font:inherit;font-size:14px;letter-spacing:.06em}
.wl-form input[aria-invalid="true"]{border-color:#e3141f}
.wl button{background:#e3141f;color:#fff;border:0;padding:0 16px;min-height:44px;font:inherit;font-size:11px;letter-spacing:.16em;text-transform:uppercase;cursor:pointer}
.wl button.wl-ghost{background:transparent;border:1px solid #3a3a40;color:#ebe8e1}
.wl input:focus-visible,.wl button:focus-visible{outline:2px solid #ebe8e1;outline-offset:2px}
.wl-msg{min-height:18px;margin:8px 0 0;font-size:11px;line-height:1.5;color:#bdbab3}.wl-msg.err{color:#ff6b72}
.wl-you{margin-top:16px;padding:14px;border:1px solid #e3141f;display:grid;gap:6px}
.wl-you .wl-pos{font-family:'Tektur',Michroma,sans-serif;font-size:30px;font-weight:500}
.wl-you p{margin:0;font-size:12px;line-height:1.5;overflow-wrap:anywhere}
.wl-you button{justify-self:start;margin-top:6px}
.wl-lock{margin-top:16px;padding:18px;border:1px dashed #3a3a40;display:grid;gap:8px}
.wl-lock h3{margin:0;font-family:'Tektur',Michroma,sans-serif;font-weight:500;letter-spacing:.14em;font-size:18px}
.wl-lock p{margin:0;font-size:12px;line-height:1.6;color:#bdbab3}
.wl-note{margin:14px 0 0;font-size:10px;line-height:1.6;color:#7d7b76}
@media (max-width:420px){.wl{padding:16px}.wl-row{flex-direction:column}.wl button{width:100%}.wl-you button{width:auto}}
`;

function injectCSS() {
  if (document.getElementById('wl-css')) return;
  const s = document.createElement('style'); s.id = 'wl-css'; s.textContent = waitlistCSS; document.head.append(s);
}

export function createWaitlist(el, opts = {}) {
  const store = opts.store || window.localStorage;
  injectCSS();
  el.classList.add('wl');
  const uid = 'wl' + Math.random().toString(36).slice(2, 7);
  const NOTE = 'Mockup. Nothing is sent anywhere: your place is saved on this device only. In a real run the crew DMs you on Instagram if a spot opens. Counts and the five demo handles are placeholders.';

  function head(s) {
    return `<div class="wl-head"><b>DROP 02 LIST</b><span class="wl-tag">INVITE ONLY</span></div>
    <div class="wl-spots" role="status" aria-live="polite"><span class="wl-num" data-spots>${s.spotsLeft}</span><span class="wl-lbl">spots left of ${s.capacity}</span></div>
    <div class="wl-bar" aria-hidden="true"><i style="width:${Math.round(100 * (s.capacity - s.spotsLeft) / s.capacity)}%"></i></div>`;
  }

  function render(msg, isErr, keepValue) {
    const member = isMember(store), s = stats(readState(store));
    if (!member) {
      el.innerHTML = `${head(s)}
      <div class="wl-lock" data-state="guest"><h3>Invite only</h3>
      <p>Drop 02 is open to invite holders. Enter your invite code in the Community section to unlock member mode, then come back to join the list.</p></div>
      <p class="wl-note">${NOTE}</p>`;
      return;
    }
    if (s.joined) {
      el.innerHTML = `${head(s)}
      <div class="wl-you" data-state="joined"><span class="wl-lbl" style="font-size:10px;letter-spacing:.2em;color:#bdbab3">YOUR PLACE</span>
      <span class="wl-pos" data-pos>#${s.position}</span>
      <p>@<span data-handle>${s.handle}</span> is on the Drop 02 list. ${s.ahead} ahead of you. The crew DMs you on Instagram if a spot opens.</p>
      <button type="button" class="wl-ghost" data-leave>Leave the list</button></div>
      <p class="wl-msg${isErr ? ' err' : ''}" role="status" data-msg>${msg || ''}</p>
      <p class="wl-note">${NOTE}</p>`;
      el.querySelector('[data-leave]').addEventListener('click', onLeave);
      return;
    }
    const full = s.spotsLeft === 0;
    el.innerHTML = `${head(s)}
    <form class="wl-form" data-state="member" novalidate>
      <label for="${uid}">Instagram handle</label>
      <div class="wl-row"><div class="wl-in"><b aria-hidden="true">@</b><input id="${uid}" name="handle" autocomplete="off" autocapitalize="none" spellcheck="false" inputmode="text" maxlength="40" placeholder="yourhandle" aria-describedby="${uid}m" ${full ? 'disabled' : ''}></div>
      <button type="submit" ${full ? 'disabled' : ''}>Join list</button></div>
      <p class="wl-msg${isErr ? ' err' : ''}" id="${uid}m" role="status" data-msg>${full ? 'The list is full.' : (msg || '')}</p>
    </form>
    <p class="wl-note">${NOTE}<br>Demo handles already taken: ${SEED_HANDLES.map((h) => '@' + h).join(', ')}.</p>`;
    const input = el.querySelector('input');
    if (keepValue) input.value = keepValue;
    if (isErr) input.setAttribute('aria-invalid', 'true');
    el.querySelector('form').addEventListener('submit', onSubmit);
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); });
  }

  function onSubmit(e) {
    e.preventDefault();
    const raw = el.querySelector('input').value;
    const v = validateHandle(raw);
    if (!v.ok) { render(v.error, true, raw); el.querySelector('input').focus(); return; }
    const r = join(store, raw);
    if (!r.ok) { render(r.error, true, raw); const i = el.querySelector('input'); if (i) i.focus(); return; }
    render(`Saved. You are #${r.mine.position}.`, false);
    el.dispatchEvent(new CustomEvent('waitlist:change', { bubbles: true, detail: { joined: true, handle: r.mine.handle, position: r.mine.position } }));
  }
  function onLeave() {
    const r = leave(store);
    render(r.ok ? '' : r.error, !r.ok);
    el.dispatchEvent(new CustomEvent('waitlist:change', { bubbles: true, detail: { joined: false } }));
    const i = el.querySelector('input'); if (i) i.focus();
  }
  const onStorage = (e) => { if (e.key === KEY || e.key === MEMBER_KEY || e.key === null) render(); };
  window.addEventListener('storage', onStorage);
  render();
  return { refresh: () => render(), destroy() { window.removeEventListener('storage', onStorage); el.innerHTML = ''; el.classList.remove('wl'); } };
}
