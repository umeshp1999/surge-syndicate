/* Hidden gesture -> "unlisted drop" card. Detection rules live in gesture-core.js (documented + unit-tested).
   Desktop: draw a fast diagonal thorn zig-zag with the mouse (no button held, so dragging the tank never counts).
   Touch: 3 quick taps on the hero tank. Keyboard (so it is not mouse-only): focus the tank and press Enter 3 times fast.
   The card is a modal dialog: focus moves in, Tab is trapped, Esc / Close return focus. No flashing, no sound. */
import { createThornDetector, createTripleTap } from './gesture-core.js';

const card = document.getElementById('udrop'), closeBtn = document.getElementById('udropX'), go = document.getElementById('udropGo');
const hero = document.getElementById('heroSpin');
const log = (window.SURGE_GESTURE = { log: [], opened: 0 }).log;
let back = null;

function blocked() {
  return card.classList.contains('on') || document.getElementById('door')?.classList.contains('on') || document.querySelector('.drawer.on');
}
function open(how) {
  if (blocked()) return;
  log.push(how); SURGE_GESTURE.opened++;
  back = document.activeElement; card.classList.add('on'); closeBtn.focus();
}
function close() { card.classList.remove('on'); if (back && back.focus) back.focus(); back = null; }
closeBtn.addEventListener('click', close);
go.addEventListener('click', close);
card.addEventListener('pointerdown', (e) => { if (e.target === card) close(); });
document.addEventListener('keydown', (e) => {
  if (!card.classList.contains('on')) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); }
  else if (e.key === 'Tab') { const f = [go, closeBtn], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); }
}, true);

// desktop thorn
const thorn = createThornDetector();
document.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || e.buttons !== 0 || blocked()) { thorn.reset(); return; }
  if (e.target.closest && e.target.closest('input, textarea, select')) { thorn.reset(); return; }
  if (thorn.feed(e.clientX, e.clientY, e.timeStamp)) open('thorn');
}, { passive: true });

// touch triple tap on the hero tank
const taps = createTripleTap();
hero.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') taps.down(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
hero.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && taps.up(e.clientX, e.clientY, e.timeStamp)) open('triple-tap'); }, { passive: true });
hero.addEventListener('pointercancel', () => taps.cancel(), { passive: true });

// keyboard alternative: Enter x3 on the focused tank
const keys = createTripleTap({ TAP_NEAR: 1e9 });
hero.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) { keys.down(0, 0, e.timeStamp); if (keys.up(0, 0, e.timeStamp + 1)) open('keyboard'); } });
