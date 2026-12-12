// SURGE DJ — the imported rekordbox library in the page: pick the XML and the music folder, browse, load.
// Audio is read and decoded only when a track is loaded to a deck. Nothing is uploaded; nothing is stored.
import { parseRekordbox, matchFiles, rowsAt, titleAt, openRow, deckTrack } from './rekordbox-core.js';

const AUDIO = /\.(wav|mp3|m4a|mp4|aac|flac|ogg|opus|aif|aiff)$/i;

/** Every audio file under a picked directory handle; only files the collection names are opened (for their size). */
async function walk(dir, path, wanted, out, depth = 0) {
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'directory') { if (depth < 12) await walk(handle, `${path}/${name}`, wanted, out, depth + 1); }
    else if (AUDIO.test(name)) {
      const size = wanted.has(name.normalize('NFC').toLowerCase()) ? (await handle.getFile()).size : 0;
      out.push({ path: `${path}/${name}`, size, get: () => handle.getFile() });
    }
  }
  return out;
}

export function createRekordbox({ dj, xmlInput, folderInput, say, decorate, sync, show }) {
  let lib = null;      // {doc, path, cursor, back: [cursors], files: Map(trackId -> ref) | null, loaded: Map(trackId -> engine index)}
  let rows = null;     // rows of the current folder, rebuilt only when it or the music folder changes
  let busy = false;

  const current = () => (rows ||= rowsAt(lib.doc, lib.path).map((r) => (r.track ? { ...r, found: !!lib.files?.has(r.track.id) } : r)));
  const view = () => lib && { title: titleAt(lib.doc, lib.path), rows: current(), cursor: lib.cursor, canUp: lib.path.length > 0, folder: !!lib.files };

  async function importXml(file) {
    say(`READING ${file.name.toUpperCase()}...`, 0);
    try {
      const doc = parseRekordbox(await file.text());
      lib = { doc, path: [], cursor: 0, back: [], files: null, loaded: new Map() }; rows = null;
      show('playlist');
      say(`${doc.tracks.length} TRACKS  ${doc.playlistCount} PLAYLISTS  -  NOW PICK YOUR MUSIC FOLDER`, 8000);
    } catch (e) { console.warn(e); say(e.message.toUpperCase().slice(0, 70)); }
  }

  function useFiles(files) {
    if (!lib || !files.length) return;
    lib.files = matchFiles(lib.doc.tracks, files); rows = null;
    say(`FOUND ${lib.files.size} OF ${lib.doc.tracks.length} TRACKS IN THAT FOLDER`, 8000);
  }

  async function pickFolder() {
    if (!lib) return;
    if (window.showDirectoryPicker) {
      try {
        const dir = await window.showDirectoryPicker({ mode: 'read', id: 'surge-music' });
        say('LOOKING THROUGH THE FOLDER...', 0);
        const wanted = new Set(lib.doc.tracks.map((t) => t.path.split('/').pop().normalize('NFC').toLowerCase()));
        return useFiles(await walk(dir, dir.name, wanted, []));
      } catch (e) {
        if (e.name !== 'AbortError') { console.warn(e); say('CANNOT OPEN THAT FOLDER'); }
        return;
      }
    }
    // no File System Access API: a folder input, or (touch devices) a plain multi-file pick
    folderInput.toggleAttribute('webkitdirectory', !matchMedia('(pointer: coarse)').matches);
    folderInput.click();
  }

  async function load(deck) {
    const track = current()[lib.cursor]?.track;
    if (!track) return say('SELECT A TRACK FIRST');
    if (busy) return say('STILL READING - ONE AT A TIME');
    let index = lib.loaded.get(track.id);
    if (index === undefined) {
      const ref = lib.files?.get(track.id);
      if (!ref) return say(lib.files ? 'THAT FILE IS NOT IN THE PICKED FOLDER' : 'PICK YOUR MUSIC FOLDER FIRST');
      const loaded = lib.loaded; busy = true; // the map of this import, even if another XML arrives meanwhile
      say(`READING ${track.name.toUpperCase().slice(0, 40)}...`, 0);
      try {
        const audio = await dj.decode(await (await ref.get()).arrayBuffer());
        index = await dj.addTrack(deckTrack(track, audio));
        decorate(index, track.key); loaded.set(track.id, index);
      } catch (e) {
        console.warn(e);
        return say(/\.aiff?$/i.test(track.path) ? 'THIS BROWSER CANNOT PLAY AIFF FILES' : 'CANNOT READ THAT FILE');
      } finally { busy = false; }
    }
    dj.loadToDeck(deck, index);
    show('waveform');
    say(`${track.name.toUpperCase().slice(0, 40)}  ON DECK ${deck}`);
    sync();
  }

  function open(i) {
    const path = openRow(lib.doc, lib.path, i);
    if (!path) return;
    lib.back.push(i); lib.path = path; lib.cursor = 0; rows = null;
  }

  function action(name, arg) {
    if (name === 'rbImport') return xmlInput.click();
    if (!lib) return;
    if (name === 'rbShow') show('playlist');
    else if (name === 'rbFolder') return pickFolder();
    else if (name === 'rbLoad') return load(arg);
    else if (name === 'rbTap') { if (current()[arg]?.kind === 'track') lib.cursor = arg; else open(arg); }
    else if (name === 'rbOpen') open(lib.cursor);
    else if (name === 'rbUp') { if (!lib.path.length) return show('waveform'); lib.path = lib.path[0] === 'all' ? [] : lib.path.slice(0, -1); lib.cursor = lib.back.pop() || 0; rows = null; }
    else if (name === 'rbPage') lib.cursor = Math.max(0, Math.min(current().length - 1, lib.cursor + arg));
    sync();
  }

  xmlInput?.addEventListener('change', () => { const f = xmlInput.files[0]; xmlInput.value = ''; if (f) importXml(f); });
  folderInput?.addEventListener('change', () => {
    const files = [...folderInput.files].filter((f) => AUDIO.test(f.name)).map((f) => ({ path: f.webkitRelativePath || f.name, size: f.size, get: () => f }));
    folderInput.value = ''; useFiles(files);
  });

  return { view, action, importXml, useFiles, get doc() { return lib?.doc; } };
}
