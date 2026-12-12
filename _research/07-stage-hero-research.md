# Stage hero research (ChatGPT Deep Research, 35 citations: full text 07a-chatgpt-stage.md; Gemini 07b pending)

## Core decision
Bounded hybrid: the licensed photo stays the perceptual truth; 2.5D occlusion layers + clean plates only where motion reveals holes + rebuild in 3D ONLY what must respond to viewpoint (truss, 3 white beams, booth front/top, chrome DJ head). Don't try to reconstruct the crowd in 3D.

## Rules to apply
- **Bounded travel:** small head-travel envelope; one safe-motion mapper clamps webcam, mouse and gyro identically, so no input reveals more plate than another. Test the max left/right views: if it tears at the bounds, it fails.
- **Centre view = the photo:** first reproduce the still frame from the solved camera until the centre screenshot is indistinguishable, THEN add Kooima tracking.
- **Foreground audience heads:** a separate layer is the strongest, cheapest parallax cue and hides lower-frame seams. Give 4–6 crowd clusters independent micro-parallax (avoid "cardboard").
- **Beams:** rebuild the 3 white beams volumetrically, matched to the photographed brightness and width first; depth-occlude them against photo people; keep a faint photographic beam/bloom matte under the CG beams. Add red haze only after the beams work in clear air.
- **Chrome DJ:** a 3D head with plate-matched reflections, the one obvious view-dependent object; small chrome glints on percussion (tiny area = flash-safe).
- **Compositing:** linear-light composite, final sRGB; match source bloom radius, black level, red saturation, vignette and grain; restrained light wrap (red/white) on people near beams. Normal-based relighting only if it clearly helps.
- **Life:** extremely slow haze drift; 1–2 cinemagraph micro-motions; audio drives haze density and beam width ±small, NOT flash intensity; LED bars "breathe".
- **Accessibility/privacy:** reduced motion disables parallax, cinemagraphs and beam motion at the scene-controller level, plus a visible "Flat view" toggle; never call getUserMedia on load; stop tracks when off.
- **Performance:** KTX2 (UASTC for photo layers, ETC1S for masks/noise); profile GPU, memory and ML separately; test every fallback with the camera denied.

## Pipeline order
plates/masks → depth (compare two models, hand-fix edges) → clean plates for max holes only → fSpy/solved camera + proxy truss/booth → beam solve (3 beams first) → GLB hero assets → KTX2 → three.js calibrated still → Kooima → depth compositor → volumetrics → light wrap → post match → inputs (mouse → MediaPipe → gyro via one mapper) → audio → a11y → perf.
