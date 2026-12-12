// SURGE DJ — rekordbox collection XML: parse, match files, browse, turn a track into a deck track.
// DOM-free (node --test) and dependency-free. Everything stays in the browser.
// Format: "File > Export Collection in xml format" (DJ_PLAYLISTS / COLLECTION / TEMPO / POSITION_MARK / PLAYLISTS).
import { analyze } from './dsp.js';

const BAD = 'This is not a rekordbox collection XML';
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1))
  : ENT[e] ?? m));

/** Elements and attributes only: that is all rekordbox writes. */
function parseXml(src) {
  const root = { tag: '', attrs: {}, children: [] }, stack = [root];
  const token = /<!--[\s\S]*?-->|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const attr = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m; (m = token.exec(src));) {
    if (m[1]) { if (stack.pop().tag !== m[1] || !stack.length) throw new Error(`${BAD}: broken at </${m[1]}>`); }
    else if (m[2]) {
      const node = { tag: m[2], attrs: {}, children: [] };
      for (const a of m[3].matchAll(attr)) node.attrs[a[1]] = unescape(a[2] ?? a[3]);
      stack[stack.length - 1].children.push(node);
      if (!m[4]) stack.push(node);
    }
  }
  if (stack.length !== 1) throw new Error(`${BAD}: unclosed <${stack[stack.length - 1].tag}>`);
  return root;
}

const child = (node, tag) => node?.children.find((c) => c.tag === tag);
const kids = (node, tag) => (node ? node.children.filter((c) => c.tag === tag) : []);
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

/** "file://localhost/D:/My%20Music/a.wav" -> "D:/My Music/a.wav"; macOS paths keep their leading slash. */
function filePath(location = '') {
  const p = location.replace(/^file:\/\/(localhost)?/i, '').split('/').map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).join('/');
  return p.replace(/^\/(?=[a-z]:)/i, '');
}

const downbeat = (g) => g.t - (g.beat - 1) * 60 / g.bpm;

function parseTrack(node) {
  const a = node.attrs;
  const grid = kids(node, 'TEMPO').map((t) => ({ t: num(t.attrs.Inizio), bpm: num(t.attrs.Bpm), beat: num(t.attrs.Battito) || 1 }))
    .filter((g) => g.bpm > 0).sort((x, y) => x.t - y.t);
  const cues = { hot: new Array(8).fill(null), mem: [] };
  for (const m of kids(node, 'POSITION_MARK')) {
    const cue = { t: num(m.attrs.Start) };
    if (m.attrs.Type === '4' && num(m.attrs.End) > cue.t) cue.end = num(m.attrs.End);
    const slot = m.attrs.Num === undefined ? -1 : +m.attrs.Num;
    if (slot === -1) cues.mem.push(cue); else if (slot >= 0 && slot < 8) cues.hot[slot] = cue;
  }
  cues.mem.sort((x, y) => x.t - y.t);
  const bar = grid.length ? 240 / grid[0].bpm : 0;
  return { id: a.TrackID, name: a.Name || filePath(a.Location).split('/').pop(), artist: a.Artist || '', bpm: grid[0]?.bpm || num(a.AverageBpm), key: a.Tonality || '',
    seconds: num(a.TotalTime), size: num(a.Size), location: a.Location || '', path: filePath(a.Location), grid, firstBeat: bar ? ((downbeat(grid[0]) % bar) + bar) % bar : 0, cues };
}

export function parseRekordbox(text) {
  const top = child(parseXml(String(text)), 'DJ_PLAYLISTS'), collection = child(top, 'COLLECTION');
  if (!collection) throw new Error(BAD);
  const tracks = kids(collection, 'TRACK').map(parseTrack);
  const byId = new Map(tracks.map((t) => [t.id, t])), byPath = new Map(tracks.map((t) => [filePath(t.location), t]));
  let playlistCount = 0;
  const node = (n) => {
    if (n.attrs.Type === '1') {
      playlistCount++;
      const find = n.attrs.KeyType === '1' ? (k) => byPath.get(filePath(k)) : (k) => byId.get(k);
      return { type: 'playlist', name: n.attrs.Name || '', trackIds: kids(n, 'TRACK').map((t) => find(t.attrs.Key)?.id).filter((id) => id !== undefined) };
    }
    return { type: 'folder', name: n.attrs.Name || '', children: kids(n, 'NODE').map(node) };
  };
  const rootNode = child(child(top, 'PLAYLISTS'), 'NODE');
  const root = rootNode ? node(rootNode) : { type: 'folder', name: 'ROOT', children: [] };
  return { tracks, byId, root, playlistCount };
}

// ---------------------------------------------------------------- music folder
const segments = (p) => p.normalize('NFC').toLowerCase().split(/[\\/]+/).filter(Boolean);

/** files: [{path (relative to the picked folder), size}]. Returns Map(trackId -> file). Never guesses between different files. */
export function matchFiles(tracks, files) {
  const byName = new Map();
  for (const f of files) {
    const seg = segments(f.path), name = seg[seg.length - 1];
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push({ f, seg });
  }
  const out = new Map(), claims = [], strongest = new Map();
  for (const t of tracks) {
    const want = segments(t.path);
    let best = 0, top = [];
    for (const c of byName.get(want[want.length - 1]) || []) {
      let n = 0;
      while (n < c.seg.length && n < want.length && c.seg[c.seg.length - 1 - n] === want[want.length - 1 - n]) n++;
      if (n > best) { best = n; top = [c]; } else if (n === best) top.push(c);
    }
    if (top.length > 1) top = top.filter((c) => c.f.size === t.size);
    if (!top.length) continue;
    const f = top[0].f, rank = best * 2 + (f.size === t.size ? 1 : 0); // longer path tail first, then the size
    claims.push([t.id, f, rank]);
    strongest.set(f, Math.max(rank, strongest.get(f) || 0));
  }
  // two tracks with one file name: the file belongs to the stronger claim, the other stays "no file"
  for (const [id, f, rank] of claims) if (rank === strongest.get(f)) out.set(id, f);
  return out;
}

// ---------------------------------------------------------------- browsing (path = child indices, or ['all'])
const nodeAt = (doc, path) => path.reduce((n, i) => n.children[i], doc.root);
const trackRow = (track) => ({ kind: 'track', name: track.name, track });

export function rowsAt(doc, path) {
  if (path[0] === 'all') return doc.tracks.map(trackRow);
  const n = nodeAt(doc, path);
  if (n.type === 'playlist') return n.trackIds.map((id) => trackRow(doc.byId.get(id)));
  const rows = n.children.map((c) => ({ kind: c.type, name: c.name, count: c.type === 'playlist' ? c.trackIds.length : c.children.length }));
  return path.length ? rows : [{ kind: 'all', name: 'ALL TRACKS', count: doc.tracks.length }, ...rows];
}

export function titleAt(doc, path) {
  if (!path.length) return 'REKORDBOX';
  if (path[0] === 'all') return 'ALL TRACKS';
  return path.map((_, i) => nodeAt(doc, path.slice(0, i + 1)).name).join(' / ');
}

/** The path that opening row `i` leads to, or null for a track row. */
export function openRow(doc, path, i) {
  const row = rowsAt(doc, path)[i];
  if (!row || row.kind === 'track') return null;
  if (row.kind === 'all') return ['all'];
  return [...path, path.length ? i : i - 1]; // at the root, row 0 is ALL TRACKS
}

// ---------------------------------------------------------------- deck
/** rekordbox track + decoded audio {sr,L,R} -> the object core.load() takes. Cues stay in seconds until the deck converts them. */
export function deckTrack(rb, audio) {
  const t = { id: rb.id, name: rb.name, key: rb.key, sr: audio.sr, L: audio.L, R: audio.R, cues: rb.cues };
  if (rb.grid.length) return Object.assign(t, { bpm: rb.bpm, firstBeat: rb.firstBeat, grid: rb.grid.map((g) => ({ t: g.t, bpm: g.bpm, down: downbeat(g) })) });
  return Object.assign(t, analyze(audio.L, audio.R, audio.sr, rb.bpm || undefined)); // never analysed in rekordbox
}
