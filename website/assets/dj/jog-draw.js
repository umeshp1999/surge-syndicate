// Jog display (round LCD, _research/08 3.4) on a 320x320 canvas. No DOM, so node --test can read what it says.
const C = 160;
const FONT = 'Tektur,Michroma,sans-serif';

/** `px` = canvas size: the 320-unit drawing is scaled to it (task 121), so the display stays sharp at any zoom. */
export function drawJog(g, s, n, logo, px = 320) {
  const d = s.decks[n - 1];
  g.setTransform?.(px / 320, 0, 0, px / 320, 0, 0);
  const text = (str, y, size, color, x = C) => { g.font = `700 ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, x, y); };
  const wordmark = (y) => { if (logo) { const w = 170, h = w * logo.naturalHeight / logo.naturalWidth; g.drawImage(logo, C - w / 2, y - h / 2, w, h); } };
  const arc = (a, half, color) => { g.strokeStyle = color; g.beginPath(); g.arc(C, C, 148, a - half, a + half); g.stroke(); };
  g.fillStyle = '#060608'; g.fillRect(0, 0, 320, 320);
  g.lineWidth = 14; g.strokeStyle = '#2a2a32'; g.beginPath(); g.arc(C, C, 148, 0, 7); g.stroke();
  if (s.ext) {                                              // external software: no internal track info
    wordmark(96);
    text('CONTROLLED BY', 188, 26, '#ebe8e1'); text('YOUR SOFTWARE', 224, 26, '#ebe8e1');
    return;
  }
  const ringAt = (pos) => ((pos / d.len) * d.seconds / 1.8) * 2 * Math.PI - Math.PI / 2;
  if (d.name) {                                             // rotating playback marker, then cue / loop / hot cue points
    arc((d.time / 1.8) * 2 * Math.PI - Math.PI / 2, 0.18, '#ebe8e1');
    arc(ringAt(d.cue), 0.04, '#ffb000');
    d.hotcues.forEach((h) => { if (h) arc(ringAt(h.pos), 0.03, h.loop ? '#ff8a00' : '#35d07f'); });
    if (d.loop.on) { arc(ringAt(d.loop.in), 0.04, '#ff9a1f'); arc(ringAt(d.loop.out), 0.04, '#ff9a1f'); }
  }
  wordmark(80);
  if (d.jumpBeats) text(`${d.jumpBeats < 0 ? '<<' : '>>'} ${Math.abs(d.jumpBeats)}`, 148, 48, '#4a78ff');
  else if (d.loop.on) { const beats = (d.loop.out - d.loop.in) / d.len * d.seconds / (60 / (d.bpm || 120)); text(`LOOP ${beats < 1 ? `1/${Math.round(1 / beats)}` : Math.round(beats * 100) / 100}`, 148, 42, '#ff9a1f'); }
  else text(d.name ? d.bpmNow.toFixed(1) : `DECK ${n}`, 148, 48, '#ebe8e1');
  if (d.jumpBeats || d.loop.on) text(d.bpmNow.toFixed(1), 188, 24, '#ebe8e1');
  const t = d.timeRemain ? d.seconds - d.time : d.time;
  text(d.name ? `${d.timeRemain ? '-' : ''}${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '--:--', 218, 34, '#8d939c');
  const chips = [[d.sync, 'SYNC', '#4a78ff'], [s.master === n, 'MASTER', '#ffb000'], [d.slip, 'SLIP', '#e3141f'], [d.vinyl, 'VINYL', '#ebe8e1']].filter((x) => x[0]);
  chips.forEach(([, label, color], i) => text(label, 254, 22, color, C + (i - (chips.length - 1) / 2) * 76));
}
