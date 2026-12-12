# SURGE Syndicate: website mockup

Invite-only techno apparel. A concept site with a live 3D stage hero, a liquid-metal logo, a real-time 3D garment, a chrome-mannequin fit builder and a playable DJ console in the XDJ-RX3 layout.

**Status:** mockup. Prices, stock, drops and community features are placeholders. Products marked CONCEPT are not real yet.

## Run it locally

```
cd website
python -m http.server 8765 --bind 127.0.0.1
```

Then open http://127.0.0.1:8765. Use Chrome or Edge: Web MIDI and WebGL2 are needed for the DJ console.

| Page | What it is |
|---|---|
| `index.html` | Landing page: stage hero with a head-tracked depth window, liquid-metal logo, shop |
| `dj.html` | Playable DJ console (genre engines, local files, MIDI out to DJ software) |
| `dj-setup.html` | Setup guide for driving rekordbox, Serato, Traktor, VirtualDJ or Mixxx over virtual MIDI |
| `fit.html` | Fit builder |
| `shop.html`, `lookbook.html`, `provenance.html` | Shop, lookbook, numbered-piece provenance |

## Layout

- `website/assets/`: pages' JS, 3D models (`3d/*.glb`), stage plates, render sequences (`r/`), DJ engine (`dj/`)
- `website/_render/`: Blender and Python build scripts (garment sewing, product renders, stage depth bake). Render outputs and `.blend` files are not in the repo; the scripts regenerate them. Blender 5.x is needed.
- `_research/`: design and technical research notes
- `CLAUDE.md`: brief, owner decisions and standards

## Rules

- Flash safety: at most 3 flashes per second, no full-screen red, calm mode, and `prefers-reduced-motion` respected. Audio stays off until the user enables it.
- Webcam head tracking runs on the device only; nothing is recorded or uploaded.
- No third-party brand marks (Pioneer, AlphaTheta, rekordbox) on the console design.

Private client project. Do not share outside the team.
