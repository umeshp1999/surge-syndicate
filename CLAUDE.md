# SURGE Syndicate — apparel website mockup

## Brief
Website mockup for SURGE Syndicate apparel. It must closely follow the main reference video `reference/WhatsApp Video 2026-12-10 at 11.22.33 PM.mp4`, which is a screen recording of the **Artefakt** template (getlayers.ai/layer/artefakt, by textura.agency, a paid template). Match its structure, UI and realism. Never copy its code, logo or jacket model.
The owner rejected v1 as "fake, not as per the reference". Realism is the bar.

## Brand (owner, 11 Dec 2026)
- **SURGE Syndicate is the brand name on the site.** Use its original blackletter "surge" wordmark from `SURGE_Syndicate_Dossier.pdf`, set in the reference's style: white or chrome, top-left, with a small tracked "SYNDICATE" under it, like Artefakt's logo.
- SURGE nights are invite-only. No passes, no tickets.
- UNLISTED (UNLISTED 333) is their community night and code (`UNLISTED_4K_Presentation*.pdf`). Keep the "UNLISTED Code" section as community content.
- Palette: black, blood #e3141f, steel, bone #ebe8e1; a blue key light only as lighting. Motifs: thorns, chains, cages.

## Decisions
- Hero = the real SURGE × BAVA tank as live 3D (three.js): `website/assets/3d/tank3d.js` plus `tank.glb`. It turns toward the cursor, drags to spin, and travels into the "Details matter" frame.
- Garment = Blender cloth-sim, sewn from flat pattern panels: `website/_render/sew_tank.py`, then `atlas.py`, then `build_tank.py`. The UV layout is the pattern, so prints are placed like screen prints.
- Real tank: thorn print and blackletter surge/BAVA lockup on the front, eye sigil down the viewer's right of the back (v4 hanger clip `surge_x_bava/source/v4_9s.mp4`).
- Adopt from Artefakt: cursor-lit tile lattice, smoky blurred spikes behind the garment, wide tech font (Tektur; pixel only for tiny HUD), near-black with blue key and red kick light.
- Fit builder page `website/fit.html` uses a chrome faceless mannequin, with layers `assets/fit/<cat>-<id>.png`, 2:3, same pose. The layers are not generated yet: ChatGPT via Claude in Chrome is blocked because the extension isn't connected.
- Never use Higgsfield or other paid credit tools for this job without the owner's OK.

## Files
- `website/index.html` (main), `website/fit.html` (builder), `website/assets/` (r/ = Cycles render sequences, 3d/ = live 3D).
- Local server: `python -m http.server 8765 --bind 127.0.0.1` from `website/`.
- Browser proof: Python Playwright plus installed Chromium. Desktop 1440×900 and mobile 390×844, no horizontal overflow, no console errors.

## Standards
- Look at the real result: desktop and mobile screenshots, compared side by side with the reference frames in `.playwright-mcp/ref_*.jpg`.
- Prices and stock are placeholders. Say so on the page.
- Nothing is published, posted or sent.

## Owner direction, 11 Dec 2026 (MCQ round 2)
- Collections: add many **concept products in a cyber-surrealism style**: caps, socks, jewellery (rings, chains), belts, clothing variations, alongside the real BAVA tank. Concepts are marked as concepts.
- Fit builder (`fit.html`): must have a **chrome mannequin** and be more immersive. Research chrome material and mannequins as needed.
- Tech section: **explode the real tank** (the live 3D model separates into cotton blank, underbase, silver ink and neck tag on scroll).
- Community: **invite gate + event list**, plus a members unlock that reveals locked drops.
- Polish: intro loader (wordmark decodes from static, then the tank glitches in), sound design (138 BPM toggle plus UI ticks, off by default), mobile gestures (swipe to spin, sticky add-to-cart), a real-product photo strip from the v4 hanger clip, and more immersive moments (research immersive or Chrome Experiments-style web).

## Owner direction, 11 Dec 2026 (MCQ round 3, after research in _research/)
- Products, all in photoreal 3D: molten-chrome jewellery (thorn ring, cage-link chain, ear cuff, numbered pendant), caps and socks, belts and hardware (harness belt, chain belt), clothing variations (numbered blood-red eye tee, raw-cut hoodie, cage cargo, tank colourways), **plus more techno-ready avatar gear** (balaclava, shield visor, gloves, chest rig, harness, boots, earplug pendant and similar).
- Realism: Tank v2 garment detail (heavier sim, rib collar, stitching, true black), Cycles hero spins for every product, custom chrome studio HDRI, chrome mannequin on an MPFB body.
- Immersive: live 3D fit builder, sound-reactive stage (the kick drives lights, lattice and chrome), member unlock "cage mode", photocopy-style lookbook.
- Wants ChatGPT deep research via Claude in Chrome for more immersive ideas. Blocked until the extension connects; a web-research subagent runs meanwhile.
- No answer yet on culture moves (phone-free kit, UNLISTED sober capsule, numbered drops, Goa capsule). Don't build them until asked.
- Blender for workers: `python website/_render/blender.py -b -P <script> -- <args>` (runs from website/_render; Blender 5.2 is not on PATH). The code lane allows blender, ffmpeg and ffprobe (owner OK, 11 Dec).

## Owner direction, 11 Dec 2026 (MCQ round 4, immersive; research in _research/04)
All 16 picked:
- Entry: Door Policy shutter, hidden gesture drop, Stamp Passport, Drop Countdown Altar.
- Avatar: Fit Card plus loadout link, chain physics, Coat Check rail, wear-in ageing.
- Club feel: Kick-Fog Room, Mix-Your-Set, Dancefloor Cam, UNLISTED calm mode.
- Showcase: drop room per product, Cage Zoom hotspots, Thorn Growth shader, AR jewellery try-on.
- **Flash safety is mandatory:** no more than 3 flashes per second, never full-screen red, a lights opt-in warning, calm mode, prefers-reduced-motion respected, audio off until the user enables it.

## Owner direction, 11 Dec 2026 (MCQ round 5)
- Add: provenance page per numbered piece, 3D size guide, drop waitlist (mock) — board #40–42, integrated in #44.
- Polish: speed pass (#45), accessibility + flash audit (#46), share previews / SEO / favicons (#47), real QR phone handoff (#43).
- Delivery: a GitHub repo the owner AND a friend can both work on (private repo + friend as collaborator). Create and push only at the end, with the owner's go-ahead in chat and the friend's GitHub username. Preview link visibility (Pages is public) is still to confirm then.
- Culture question skipped again: still don't build the culture moves.

## Owner direction, 11 Dec 2026 (MCQ round 6: landing page)
- New MAIN landing page: an ultra-real techno warehouse seen through a head-tracked "window" (off-axis perspective, fish-tank VR). Webcam face tracking on-device, with permission and nothing uploaded; mouse/touch fallback; phone gyroscope; scroll walks you in toward the logo and then into the shop.
- Scene: Blender-baked warehouse (concrete, steel, haze), volumetric haze beams, wet concrete reflections, crowd silhouettes and a DJ booth.
- LED: the blackletter "surge" logo built from LED tubes on the back wall (flicker-on boot), a ceiling LED-tube tunnel like the owner's Pinterest ref (angled tubes converging, cool blue-white, chasing the beat), a second logo in the ceiling grid, red kick plus blue key. Flash rules apply.
- Automation (mock/local until the owner approves real services): drop alerts (WhatsApp/IG), live stock + countdown, referral invite codes, Instagram/UGC wall.
- Wants deep research via ChatGPT, Gemini and Claude deep-research modes in Chrome before applying. Results go in _research/06.
- The Instagram reel ref is age-restricted (not viewable); the Pinterest ref is an LED-tube tunnel video.

## Owner direction, 12 Dec 2026 (MCQ round 7: stage hero)
- The club stage photo `reference/stage_hero_ref.jpg` (owner says it's theirs/licensed) becomes THE landing hero and replaces the warehouse. The warehouse is kept only as an asset.
- Build: 2.5D layered photo (depth layers with clean plates behind them) + real 3D truss, moving heads, LED bars, beams and haze + real 3D DJ booth and gear + full-CG MPFB people only to fill the far background.
- The DJ gets a CHROME face/head like the faceless chrome mannequin.
- Motion: sweeping beams, drifting haze/smoke, crowd micro-motion, beat-reactive lights (flash rules). Head-tracked window as in round 6.
- AI assets via ChatGPT in Chrome: clean plates, 4K upscale, material sheets. No new faces: the photo is licensed.
- SURGE branding in the scene (LED blackletter sign in the truss/backdrop, SURGE tank on the DJ).
- Wants more immersive-web research via ChatGPT + Gemini in Chrome.

## Owner direction, 12 Dec 2026 (MCQ round 8: DJ console)
- Replace or extend "Mix your set" with a fully playable DJ console modelled on the Pioneer DJ XDJ-RX3: EVERY control and button in the same layout, fully working. Original SURGE industrial design, NO Pioneer/AlphaTheta/rekordbox logos or trade dress. Control list: _research/08-xdj-rx3-controls.md.
- Form: photoreal 3D console in three.js.
- Music: live genre engines (groove, hard, psy, industrial, dark techno), crew's own tracks (the owner supplies files and rights), a licensed stems pack (needs the owner's OK on the source and cost first), and load-your-own local file (nothing uploaded).
- Features: decks (jog scratch, pitch, sync, cue, hot cues), mixer (3-band EQ, filter, crossfader), FX, loops, pads, touchscreen (waveforms, browser).
- Immersion: the mix drives the stage hero (flash-safe), record + share a mix, WebMIDI for real controllers, tutorial + beatmatch challenge.
- Research: ChatGPT deep research running (_research/09, pending).
- Round 8b (12 Dec):
  - Booth: a dedicated 3D club booth room (raw concrete, Berghain-style) with gear details: headphones on a hook, booth monitors, mic, setlist, water, SURGE earplug case.
  - Software: virtual MIDI out so the web console drives rekordbox, Serato, Traktor, VirtualDJ and Mixxx via loopMIDI (Win) or IAC (Mac); MIDI feedback; rekordbox XML library import (local files, nothing uploaded); a setup guide page plus mapping files. NOT possible and not to be claimed: activating rekordbox like certified hardware, Pro DJ Link, streaming services.
  - Pro extras: Camelot harmonic mixing, stem control (genre engines), auto-mix + smart fader, set recorder + tracklist.
  - Community: booth slot submissions, mix challenges + leaderboard (mock/local now). B2B online and live listen-in need a server later, only with the owner's OK; design them now.

## Owner direction, 12 Dec 2026 (MCQ round 9: landing extras)
- Arrival: lights-up boot (dark stage; red LED bars and three beams switch on one by one with a low hum; the crowd fades in out of the haze; flash-safe).
- Interact: hunt the drop code (stencilled on a flight case or in the LED bars; head movement reveals it → members' drop), aim the beams (cursor/head steers one beam), step to the decks (fly over the DJ's shoulder into dj.html), tap the crowd → shop the fit (hover people wearing SURGE pieces).
- Alive: night clock (real time: early calm, peak full beams, 6am light leak), set-time playlist (a crew set; genre engines until crew tracks arrive), crowd energy meter, "weather of the room" (haze, colour temperature and lens drift vary per visit).
- Social: invite a friend into the room (link with your invite code), member handle scrolls across the LED bars on arrival.
- Round 9b (stage realism):
  - Movement: SUBTLE head travel.
  - People get relief depth from Depth Anything V2 Small (~100 MB, Apache-2.0, owner-approved download) plus slight depth of field.
  - Sharpness: local Real-ESRGAN upscale (already installed in C:\Users\User\tools\realesrgan).
  - Checks: a photo-vs-live toggle key, a head-move video, a pixel-match report at the centre view, side-by-side screenshots at 3 head positions.

## Owner direction, 12 Dec 2026 (round 10: realism fixes + official logo)
- OFFICIAL LOGO (client): `reference/brand/surge_logo_client_OFFICIAL.jpg`, a calligraphic blackletter "surge" plus blackletter "Syndicate", bone on black. Replaces the old wordmark everywhere.
- Stage hero complaints: 3D depth glitchy, people's body parts and the console go missing, scroll zoom unwanted, chrome DJ not right.
- Fix: one WHOLE-PHOTO depth mesh (no cut-out cards); STATIC camera with no scroll zoom; tiny head/mouse parallax; gyro on phones only. Motion must feel natural and physical, like an expensive ARRI cinema rig (research: _research/11).
- Liquid-metal SURGE logo (official letterforms): molten chrome slowly flowing, cursor ripples, beat-reactive surface (flash-safe). Placed: hanging in the truss (replaces the flat red sign), big hero title overlay, intro loader + header.

## GitHub (12 Dec 2026)
- Repo https://github.com/umeshp1999/surge-syndicate (main), made PUBLIC by the owner on 12 Dec 2026. Contents: website/ + build scripts, CLAUDE.md, _research, README. A whitelist .gitignore keeps out render outputs, .blend files, the client PDFs, WhatsApp/reference media, _swarm and _vggt.
- Friend collaborator: eyeush-gif invited with write access (12 Dec 2026); pending until they accept.
- Live preview (GitHub Pages, Actions workflow .github/workflows/pages.yml publishes website/ without _render on every push to main): https://umeshp1999.github.io/surge-syndicate/. Public; netlify.toml is unused.

## Owner direction, 19 Dec 2026 (MCQ round 11: music sources, learning, console extras)
- Wants easy access to any type of music: SoundCloud and more music stations as well as Spotify, so beginners can play.
- MIXABLE on the decks: own files/folder library, rekordbox XML, genre engines, Audius search (artist credit + link + licence notice), SURGE crew crate (owner supplies files and confirms rights; repo is public), mic/line input.
- LISTEN-ONLY, official players beside the console, never routed into decks, FX, analysis or recordings: Spotify embed, SoundCloud widget, internet radio (Radio Browser directory). Reason: Spotify's policy forbids mixing/overlapping; SoundCloud's API terms forbid modifying and saving without uploader consent. Never claim these can be mixed.
- Set recordings exclude Audius audio until the owner clears the rights (the licence does not clearly cover exported mixes).
- Learning (all picked): guided lessons, beginner mode, live coach, practice games with scores.
- Extras (all picked): smart mix help, record + share set, mix drives the stage, phone play mode.

## Owner direction, 19 Dec 2026 (MCQ round 12: zoom, iPad, wow features)
- Zoom on the 3D console: free zoom + pan (pinch, Ctrl+scroll, +/- buttons, two-finger drag, reset), double-tap to focus, magnifier on touch, auto-follow camera (off by default). Plain scroll keeps turning the knob under the cursor.
- iPad must be fully functional. It opens a TOUCH console (two jogs, mixer, pads, waveforms on one screen) with the 3D console one tap away. Installable as an app, genre engines offline.
- Linked iPads: several people join one session, each takes a deck on THEIR OWN iPad and they mix together; an iPad can also control the console on a laptop/big screen. One host device makes the sound, the others send controls. A server needs the owner's OK on hosting and cost first; build and test locally only.
- Safari on iPad has no Web MIDI: never claim controller support there.
- Wow features: Ghost DJ + mix replay, look inside the console, club mode, hand-gesture FX (on-device camera, opt-in). Flash rules apply to all.

## Owner direction, 19 Dec 2026 (MCQ round 13: professional mode, settings, AI teacher)
- Modes: first visit asks LEARN or PROFESSIONAL, remembered after that, one-tap switch in the top bar. Professional = full console, no lessons, tips, glowing hints or voice.
- Layout: one settings panel (gear: Audio, Decks, Mixer, Display, Controller, Learning + search), a customisable quick bar, saved setups (export/import as a file), hide-everything mode. The RX3-style touchscreen pages stay and share the same state.
- AI teacher = smart teacher in the browser, no server, no paid AI, no key in the site. Answers come from a prepared DJ guide, not free chat: never present it as a chatbot or claim it is a language model.
- Teacher skills: talks while you play (device voice, mutable), report after each mix, shows techniques by moving the real controls, personal 5-minute practice plan.

## Owner direction, 19 Dec 2026 (MCQ round 14: chrome mannequin fit builder)
- Order: right after the console's touch zoom (#118) and sharpness (#121), before the cut-off buttons (#105) and the iPad console (moved up 19 Dec after the owner asked why it wasn't updated).
- Dressing: drag a piece from the rail onto the body (body part glows, piece settles), pull a worn piece off to remove it, and layering (tank under an open hoodie with the harness on top). Tap and keyboard do the same.
- The mannequin turns a full 360 degrees so the whole outfit can be checked from every side, by mouse, touch and keyboard.
- Poses, body types, finishes and size matching were offered and NOT picked: don't build them until asked.
- Touch zoom on the DJ console must work on touch laptops and iPad alike.
- Console sharpness (owner, 19 Dec): the 3D console must look crisp and detailed at EVERY zoom level, judged on the owner's own screen: 2880x1800 at 200% (1440x900 CSS, device scale 2).
