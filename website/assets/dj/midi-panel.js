// SURGE DJ — the on-page MIDI panel: mode switch, port pickers and a send-one-control list for MIDI Learn.
// Used as an overlay on the console and embedded in dj-setup.html.
const CSS = `
.sm{font:11px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.1em;color:#ebe8e1;background:#0b0b0f;border:1px solid #ebe8e133;padding:14px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px}
.sm.over{position:fixed;z-index:60;right:8px;top:8px;width:min(360px,calc(100vw - 16px));max-height:calc(100% - 16px);overflow:auto}
.sm *{box-sizing:border-box;font:inherit;letter-spacing:inherit}
.sm[hidden],.sm [hidden]{display:none}
.sm h2{margin:0;padding:0;border:0;font-weight:700}
.sm .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.sm button,.sm select,.sm input{min-height:40px;background:#07070a;color:inherit;border:1px solid #ebe8e133;padding:0 10px}
.sm button{cursor:pointer}
.sm button[aria-pressed=true]{background:#e3141f;border-color:#e3141f;color:#07070a}
.sm :focus-visible{outline:2px solid #ebe8e1;outline-offset:2px}
.sm label{display:flex;flex-direction:column;gap:4px;flex:1 1 140px;min-width:0}
.sm select,.sm input{width:100%}
.sm .warn{color:#ff5a62;margin:0}
.sm .mon{color:#8d93a1;margin:0;min-height:3em;white-space:pre-wrap;overflow-wrap:anywhere}
.sm ul{list-style:none;margin:0;padding:0;max-height:260px;overflow:auto;border-top:1px solid #ebe8e11f}
.sm li{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #ebe8e11f}
.sm li span{min-width:0;overflow-wrap:anywhere}
.sm li button{min-height:32px;flex:none}
`;

const h = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const hex = (b) => b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');

/** mount: a container to embed in; without one the panel floats over the page and starts hidden. */
export function createMidiPanel(link, { mount = null } = {}) {
  if (!document.getElementById('sm-css')) document.head.append(h('style', { id: 'sm-css', textContent: CSS }));
  const status = h('p', { className: 'warn' }); status.setAttribute('role', 'status');
  const mon = h('p', { className: 'mon', textContent: 'Nothing sent or received yet.' });
  const outSel = h('select'), inSel = h('select');
  const modeBtn = (mode, text) => h('button', { type: 'button', textContent: text, onclick: async () => { if (mode === 'external') await connect(); link.setMode(mode); } });
  const internal = modeBtn('internal', 'INTERNAL ENGINE'), external = modeBtn('external', 'CONTROL EXTERNAL SOFTWARE');
  const list = h('ul');
  const filter = h('input', { type: 'search', placeholder: 'filter: deck 1, pad, eq ...' });
  filter.setAttribute('aria-label', 'Filter controls');
  const names = (e) => `${e.id.startsWith('d1.') ? 'DECK 1 ' : e.id.startsWith('d2.') ? 'DECK 2 ' : e.id.startsWith('mix.ch1') ? 'CH 1 ' : e.id.startsWith('mix.ch2') ? 'CH 2 ' : ''}${e.label}`;
  const rows = link.chart.map((e) => {
    const send = h('button', { type: 'button', textContent: 'SEND', onclick: async () => { await connect(); if (!link.out) { status.textContent = 'Pick an output port first.'; return; } link.sendTest(e.id); } });
    send.setAttribute('aria-label', `Send ${names(e)}`);
    return [h('li', {}, h('span', { textContent: names(e) }), send), `${names(e)} ${e.id}`.toLowerCase()];
  });
  list.append(...rows.map((r) => r[0]));
  filter.oninput = () => { const q = filter.value.toLowerCase(); for (const [li, text] of rows) li.hidden = !text.includes(q); };

  const root = h('aside', { className: `sm${mount ? '' : ' over'}` });
  root.setAttribute('aria-label', 'MIDI output');
  const close = h('button', { type: 'button', textContent: 'CLOSE', onclick: () => { root.hidden = true; } });
  root.append(
    ...(mount ? [] : [h('div', { className: 'row' }, h('h2', { textContent: 'MIDI' }), close)]),
    ...(mount ? [] : [h('div', { className: 'row' }, internal, external)]), // embedded (setup page) = sending only
    h('div', { className: 'row' }, h('label', {}, 'OUT (to the DJ software)', outSel), h('label', {}, 'IN (lights back)', inSel)),
    h('button', { type: 'button', textContent: 'FIND MIDI PORTS', onclick: () => connect() }),
    status,
    ...(mount ? [] : [h('h2', { textContent: 'MIDI LEARN HELPER' })]), filter, list,
    mon,
    ...(mount ? [] : [h('a', { href: 'dj-setup.html', textContent: 'SETUP GUIDE', target: '_blank', rel: 'noopener', style: 'color:inherit' })]),
  );
  (mount || document.body).append(root);
  if (!mount) root.hidden = true;

  let problem = '';
  async function connect() {
    const r = await link.connect();
    problem = r.ok ? (link.outputs().length ? '' : 'No MIDI ports found. Create them first (loopMIDI on Windows, IAC Driver on a Mac).') : r.reason;
    paint();
  }
  function options(sel, ports, current) {
    sel.replaceChildren(h('option', { value: '', textContent: ports.length ? 'none' : 'no ports yet' }), ...ports.map((p) => h('option', { value: p.id, textContent: p.name })));
    sel.value = current?.id || '';
  }
  function paint() {
    options(outSel, link.outputs(), link.out); options(inSel, link.inputs(), link.inp);
    internal.setAttribute('aria-pressed', String(!link.external)); external.setAttribute('aria-pressed', String(link.external));
    status.textContent = link.warning || problem || (link.external && !link.out ? 'No output port selected: nothing is being sent.' : '');
  }
  outSel.onchange = () => link.selectOut(outSel.value || null);
  inSel.onchange = () => link.selectIn(inSel.value || null);
  const last = { out: '-', in: '-' };
  link.on((type, d) => {
    if (type === 'out') last.out = `${hex(d.bytes)}  ${d.id}`;
    if (type === 'in') last.in = hex(d.bytes);
    if (type === 'out' || type === 'in') mon.textContent = `SENT      ${last.out}\nRECEIVED  ${last.in}`;
    else paint();
  });
  paint();
  return { root, toggle() { root.hidden = !root.hidden; if (!root.hidden) connect(); }, connect };
}
