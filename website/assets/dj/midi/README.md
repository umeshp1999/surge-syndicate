# SURGE DJ: MIDI files

- `surge-midi-chart.csv` / `.md`: MIDI implementation chart (every console control + the feedback messages).
- `SURGE-DJ.midi.xml` + `SURGE-DJ-scripts.js`: Mixxx mapping (copy both into Mixxx's user mapping folder).
- Traktor, rekordbox, VirtualDJ, Serato: learn steps are in `website/dj-setup.html`.
- `make.mjs`: regenerate the four files after changing `../midi-chart.js` (`node website/assets/dj/midi/make.mjs`).

Not tested in real DJ software with real ports; see `website/assets/dj/test/midi-*.test.mjs` for what is.
