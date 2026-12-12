# Deep research: turning one concert photograph into a head-tracked 3D “window” hero

The strongest approach for this specific hero is **not** to treat the photograph as something to reconstruct fully into 3D. A single image leaves occluded geometry fundamentally ambiguous, and even modern single-image novel-view systems use learned priors or generative completion to invent unseen content. MultiDiff describes single-image view extrapolation as highly ill-posed; SinMPI explicitly expands/inpaints content outside the observed view; iNVS similarly combines depth-based reprojection with diffusion inpainting. citeturn829959search7turn829959academia5turn436390search2

For a branded landing-page hero, the best risk/reward is therefore a **bounded hybrid**: preserve the licensed photograph as the perceptual truth, split it into carefully authored 2.5D occlusion layers, add generated clean plates only where camera motion exposes them, and rebuild only the elements whose physical motion materially strengthens depth — truss, fixtures, three main beams, haze volume, DJ booth and chrome-faced DJ. The viewer should feel that they can move their head around a real window, without ever being allowed far enough sideways to discover that the world behind the photograph is inferred.

iturn774162image0turn774162image3turn774162image2turn774162image1

The image above shows two useful contemporary reference points: *A Number From the Ghost*, a browser-native Three.js music environment that won the 2025 Webby for immersive Entertainment, Sports & Music, and 1024 Architecture’s *Space Beat*, whose 18 long LED bars and generative spatial audio turn a simple architectural volume into a rhythmic instrument. Their relevance here is less “copy this look” than “give a small number of coherent systems strong physical and musical behaviour”. citeturn693055search0turn933263search7turn628740search7

**Scope constraint:** the actual photograph is not attached. All camera values, depth boundaries, fixture positions, beam cones, inpaint widths and safe parallax limits below are therefore **engineering starting points, not calibrated facts**. The photograph itself must be used to validate every bound.

## Single-image parallax: what works, what breaks, and what to use here

Classical “3D photo” methods remain highly relevant because their representation matches the problem unusually well. SLIDE introduced soft layering plus depth-aware inpainting specifically to cope with disocclusions when a camera moves around a single photograph. SinMPI later pushed the same broad idea further by using an expanded multiplane representation, monocular depth and Stable Diffusion-generated out-of-view content. iNVS instead unprojects the source using monocular depth and uses diffusion inpainting to synthesise missing regions. These systems all reinforce the same practical lesson: **depth is only half the problem; hidden background content is the failure point**. [SLIDE, ICCV 2021](https://research.google/pubs/slide-single-image-3d-photography-with-soft-layering-and-depth-aware-inpainting/) [SinMPI, SIGGRAPH Asia 2023](https://arxiv.org/abs/2312.11037) [iNVS, SIGGRAPH Asia 2023](https://research.snap.com/publications/invs-repurposing-diffusion-inpainters-for-novel-view-synthesis.html) citeturn416047search5turn829959academia5turn436390search2

For depth estimation, **Depth Anything V2** is a strong first pass because it was designed for robust monocular relative depth and was released with multiple model sizes in 2024; **Marigold** is particularly useful as a second opinion because its family now provides depth, surface normals and intrinsic-image decomposition. The latter matters for your plate because you want more than geometry: Marigold’s 2025 models can estimate albedo, diffuse shading, non-diffuse residual, roughness and metallicity, which can serve as imperfect but useful guides for relighting masks. [Depth Anything V2, NeurIPS 2024](https://github.com/DepthAnything/Depth-Anything-V2) [Marigold](https://marigoldcomputervision.github.io/) citeturn416047search6turn416047search7turn964614search7

A single displaced depth mesh is attractive because it is cheap, but it tends to produce rubber-sheet stretching across discontinuities. Practical implementations therefore cut connectivity at likely occlusion boundaries; a recent open-source depth-mesh project describes exactly that pipeline — continuous relative depth, connectivity cuts, bounded-camera hole masks and hidden-region completion — and explicitly warns that inferred hidden regions are not real scene reconstruction. That principle fits this photograph particularly well around heads, raised arms, fixture silhouettes, the booth edge and truss members. citeturn416047search1

For this hero, I would favour **6–8 authored depth layers over one dense warped mesh**:

| Suggested layer | Likely content | Why it deserves separation |
|---|---|---|
| Near foreground | audience-head silhouettes | maximum parallax cue; easy black-edge cleanup |
| Front stage | nearest on-stage bodies/arms | prevents heads stretching into haze |
| Booth/DJ | flight case, CDJs, DJ | high visual importance; becomes hybrid 2.5D/3D |
| Mid crowd | most stage occupants | moderate parallax |
| Rear crowd / LED bars | rear people and lit panels | lower motion; stabilises composition |
| Fixtures/truss | photographic remnants or masks | mostly replaced by true 3D |
| Deep haze/background | stage void/red atmosphere | forgiving clean plate |
| Optional beam/haze matte | original bloom and atmospheric glow | lets you preserve photographic “air” separately |

This layer topology is a **proposed production design**, not an empirical optimum. The reason it is preferable here is that scene complexity is dominated by overlapping people and hard stage hardware, where depth discontinuities matter much more than smoothly varying geometry. The literature supports explicit layering and depth-aware disocclusion handling, but it does not supply a universal “six layers is best” result. citeturn829959academia5turn436390search43

Gaussian splatting deserves experimentation, but not as the primary shipping representation. Modern work has demonstrated single-image Gaussian reconstruction for objects and humans: Gamba predicts 3D Gaussians from one image; HumanSplat specialises in single-image humans; CompleteSplat uses diffusion to infer a complete Gaussian scene, including unseen parts. The key caveat is precisely the one relevant here: Gaussian splatting traditionally works best with dense observations, while single-image systems must hallucinate occluded regions. A crowded red-lit stage with many partially occluded people, transparent haze and beams is an unusually adversarial case. [Gamba, 2024](https://florinshen.github.io/gamba-project/) [HumanSplat, NeurIPS 2024](https://humansplat.github.io/) [Complete Gaussian Splats](https://nianticspatial.github.io/completesplat/) citeturn829959search2turn829959search1turn829959search0

My recommendation is therefore to use single-image GS only as an **R&D comparison render**: generate one splat, test ±small head motions, and keep it only if it preserves faces, truss lines and booth geometry better than the authored 2.5D version. It could also be useful selectively for the chrome-faced DJ, where invented backside geometry is less objectionable than invented identities in the crowd.

There is **no defensible universal camera-motion limit** such as “you can move 5 cm before a single photo breaks”. Breakdown depends on relative depth, occluder width, image resolution, lens field of view, foreground/background disparity and the amount/quality of inpainted coverage; SLIDE even parameterises disocclusion reasoning around an assumed maximum camera movement. citeturn436390search18

For this photograph I would begin with a deliberately conservative **proposed acceptance envelope**: map head tracking to roughly ±1.5–2.5% of viewport width horizontally and ±1–1.5% vertically in projected image displacement, with a slightly stronger apparent shift only for the front audience silhouettes. Increase until the first artefact becomes noticeable, then reduce that tested failure point by roughly 25–35% for production margin. This is a build target, not a published perceptual threshold.

Disocclusions should be hidden structurally rather than blurred after the fact. The best tools in this particular image are unusually favourable: red haze can conceal imperfect inferred geometry; the dark foreground can absorb hard masks; slight depth-of-field can suppress inpaint detail; bloom around LEDs and moving heads can hide seam regions; a restrained vignette reduces scrutiny at the frame edges; and narrow safe camera bounds keep unseen regions thin. This is exactly the kind of source image in which 2.5D can outperform a more ambitious “reconstruct everything” pipeline because its atmosphere gives you natural compositing cover.

## Making photographic and real-time 3D lighting feel like one shot

The most important compositing rule is to treat the plate and the real-time objects as one **linear-light image formation pipeline**, not as an sRGB JPEG with glowing polygons pasted on top. Three.js performs lighting in Linear-sRGB and expects display output in sRGB; colour textures should be tagged as sRGB, while normals, roughness and other data textures remain non-colour data. Three.js warns that incorrect colour-space handling changes brightness and shading in ways that cannot be repaired simply by turning lights up or down. [Three.js colour management](https://threejs.org/manual/pages/color-management.html) citeturn486252search0turn486252search1

A robust render order is:

**plate layers → photo-derived depth → true 3D opaque objects → volumetric beams/haze → light-wrap/bloom interaction → grain/lens/post → sRGB output.**

That lets the true 3D objects write depth and lets volumetric effects test against it. Three.js `DepthTexture` explicitly supports saving render depth into a texture, which is the appropriate basis for beam/volume occlusion and depth-aware compositing. [Three.js DepthTexture](https://threejs.org/docs/pages/DepthTexture.html) citeturn964614search3turn964614search5

For people that remain photographic cut-outs, create a **photo-depth occlusion buffer** as well. Each visible person layer can write its approximate depth into a low-resolution depth target. When rendering a beam, reconstruct its depth per pixel and compare it with whichever is nearer: 3D scene depth or photographic-layer depth. That prevents the classic fake look where a volumetric beam paints straight through a person who is visibly standing in front of it. This is a proposed implementation, built from standard depth-buffer principles.

Your original white beams should remain the visual reference. Rebuild each as a tapered frustum/cone with soft radial fall-off, then retain a subtle plate-derived beam/bloom matte beneath it. That dual representation is useful because the photograph contains real lens scatter, clipping and haze that a lightweight WebGL volumetric approximation will not perfectly reproduce.

Physically, visible beams are light scattered by participating media. PBRT’s treatment of volumetric rendering distinguishes **extinction/transmittance** from scattering and uses phase functions to describe directional scattering; this is why changing haze density should simultaneously affect beam brightness and background attenuation, rather than merely increasing additive white opacity. [PBRT Volume Scattering](https://pbr-book.org/4ed/Volume_Scattering) citeturn964614search0turn964614search1turn964614search2

You do not need full path-traced participating media in Three.js. A believable approximation is a ray-marched or analytic cone shader with Beer-like attenuation, a forward-scattering lobe, low-frequency 3D noise and depth termination. Keep density modulation slow and spatial rather than “smoky particle soup”. Tune density by eye until beam fall-off, red background attenuation and silhouette contrast match the source photo simultaneously.

**Light wrap** is one of the cheapest integration tricks. Foundry’s Nuke implementation describes light wrap as spilling background light onto foreground edges before compositing. For this hero, derive a blurred red/white illumination buffer and add a small amount only to silhouette edges facing bright LEDs/beams. [Foundry LightWrap](https://learn.foundry.com/nuke/content/reference_guide/draw_nodes/lightwrap.html) citeturn964614search8

Relighting the photographic people should be extremely constrained. Use Marigold surface normals and/or intrinsic shading only to build masks, not as physically accurate geometry. A plausible shader is:

`photoRGB × small diffuse modulation + narrow rim contribution + preserved specular/residual`

with modulation perhaps only a few percent in midtones. The objective is not to “re-render” skin and clothing; it is to allow a white beam passing near someone to brighten the correct shoulder/head edge without changing their identity or flattening the original photographic lighting. Marigold’s normals and intrinsic-decomposition outputs are designed precisely to estimate these latent image properties, but their outputs remain predictions rather than ground truth. citeturn416047search7turn964614search6

The chrome-faced DJ should be treated differently because metallic appearance is inherently view-dependent. Let the face be real geometry with a highly metallic material and comparatively low roughness, but illuminate it with a **plate-matched environment**: build a crude panoramic light rig from red emissive planes, three white beam sources and black negative fill. That will make head movement alter reflections while the surrounding photographic world stays stable. This single view-dependent object can sell the entire hero as “real 3D” without requiring the whole crowd to become synthetic.

Grain belongs after compositing. Estimate luma/chroma noise from a flat midtone region of the supplied photograph and reproduce it as screen-space grain after 3D, bloom and haze. Otherwise the clean CG beams/chrome will look perceptually sharper and more digitally perfect than the ISO noise and compression structure of the plate.

## Camera calibration, head tracking and beam matching

fSpy is an excellent first-stage camera solver because it estimates approximate focal length, orientation and camera position from vanishing points. Its documentation notes that two perpendicular vanishing-point directions are sufficient to estimate focal length and orientation, while a known reference distance can establish scene scale; it also warns that severe lens distortion or perspective-altered imagery can compromise the result. [fSpy basics](https://fspy.io/basics/) [fSpy tutorial](https://fspy.io/tutorial/) citeturn224717search0turn224717search1

For this concert photograph, the **box truss is the calibration gold mine**. Use its long horizontal members for one vanishing direction, side/depth members for the second, and vertical uprights for a third if visible. If the image was cropped, solve or manually adjust the principal point rather than assuming exact image centre. Then import the fSpy camera into Blender and build proxy cubes along the truss and booth until rendered edges sit on photographic edges.

If EXIF metadata exists in the licensed master, use it as a sanity check rather than blindly trusting fSpy. Conversely, if lens distortion is visible, undistort the image before solving or model the lens distortion in the final postprocess; a pinhole camera fit to a visibly barrel-distorted image will give you inconsistent alignments across the frame. fSpy itself documents its pinhole-camera limitation. citeturn224717search0

Matching moving-head beams becomes much easier once the camera is calibrated. For each visible fixture, place a 3D light at its inferred truss position, then construct a ray from the fixture through two points along the photographed beam centreline. That gives you the beam axis in camera/world coordinates. Tune cone angle by matching photographed beam width at two depths. Do not infer the beam direction simply from its screen-space angle; perspective means identical 2D angles can correspond to different 3D vectors.

Where a beam disappears behind a person, use that occlusion transition as an additional depth clue. Where it fades without a hard blocker, treat that as haze extinction rather than geometric occlusion.

For the window illusion, Kooima’s generalized perspective projection remains the correct conceptual foundation: the viewer’s eye position defines an asymmetric frustum through the physical/display “window”, rather than rotating a conventional camera around its own centre. Contemporary implementations still cite Kooima’s 2009 formulation for display-centric, tracked-view projection. [Kooima reference](https://csc.lsu.edu/~kooima/pdfs/gen-perspective.pdf) citeturn224717search5turn224717search6

For webcam tracking, MediaPipe Face Landmarker is a practical browser option: it accepts live video and can output 478 3D face landmarks and a facial transformation matrix; temporal smoothing is available when tracking one face. [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) citeturn815373search0turn815373search1

Do **not** map the raw face pose directly to the projection. Estimate the eye midpoint, low-pass it, apply a dead zone around neutral position, clamp velocity/acceleration, and then remap it into the pre-tested safe camera envelope. The purpose of tracking is not metric head-pose reconstruction; it is a stable perceptual control signal.

Mouse fallback should behave as a **virtual eye**, not as orbit controls: cursor displacement moves the eye laterally relative to a fixed image-plane window. Gyro fallback can work similarly, but browser orientation APIs are not uniformly permissionless; MDN notes that some user agents require an explicit permission request triggered by user interaction. citeturn486252search7turn486252search8

## Keeping it alive without making it look synthetic — and staying accessible

The crowd should not “animate” in the conventional character-animation sense. A good cinemagraph rule is that **95% of the image should feel frozen** while a few plausible processes continue: haze drift, one shoulder shift, a sleeve edge moving, subtle hair movement, one distant arm lowering slightly, LED persistence, reflections on the DJ mask. Any coordinated motion across twenty-five photographed people will immediately advertise the trick.

For crowd motion, use per-layer UV displacement or very short optical-flow-derived loops with amplitudes around a few pixels, masked away from faces and hard silhouette edges. A useful tactic is to animate **depth and lighting cues more than anatomy**: a tiny moving light wrap across people often reads as motion without deforming them.

Beat analysis can come directly from the Web Audio API. `AnalyserNode` exposes FFT frequency and time-domain data without altering the audio stream, making it suitable for extracting broad bass/mid/high envelopes. [MDN AnalyserNode](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode) citeturn815373search3turn815373search7

For this brand, avoid a one-to-one “kick = full-frame flash”. A better mapping is hierarchical: low frequencies modulate haze density and very small camera-window breathing; mids affect LED-bar intensity; high-frequency transients add brief micro-glints to chrome; major musical events can redirect or widen one beam. That feels musically coupled while preserving the source photograph.

WCAG 2.3.1’s exact Level-A requirement is more nuanced than “never flash above 3 Hz”. Content passes if there are **no more than three general flashes and/or three red flashes in any one-second period**, *or* the flashing area remains below the defined area threshold. A general flash is a pair of opposing relative-luminance changes of at least 10% of maximum luminance where the darker state is below 0.80. A red flash is a pair of opposing transitions involving saturated red. The defined area threshold is 0.006 steradians, equivalent to 25% of a 10-degree visual field; W3C gives 341 × 256 CSS pixels at 1024 × 768 as a practical reference approximation. citeturn564881search1turn564881search8

WCAG 2.2’s working definition for a saturated-red transition includes a state where `R/(R+G+B) ≥ 0.8`, with a chromaticity difference greater than 0.2 in CIE 1976 UCS. citeturn564881search2

For this explicitly red scene, I would use **stricter guardrails than the normative limit**:

| Design guardrail | Proposed rule |
|---|---|
| Full-frame/high-area flashes | none |
| Bright white impact events | target ≤2 opposing flash cycles/s, preferably less |
| Saturated-red flashes | avoid altogether |
| Red LED animation | slow intensity modulation, not hard on/off |
| Bass response | smooth envelopes, 150–300 ms attack/release rather than strobing |
| Beam sweeps | continuous angular movement, not instantaneous cuts |
| Chrome glints | small-area, brief and spatially local |
| Accessibility mode | static/near-static plate with no parallax or beat-driven movement |

These are **conservative design targets**, not WCAG’s normative formula. They make the safety margin much easier to reason about than deliberately operating at the maximum permitted threshold. Final builds should be screen-captured in worst-case playback and tested with an automated flash-analysis tool, as W3C explicitly recommends tool-based verification where threshold compliance is not obvious. citeturn564881search1

Also honour `prefers-reduced-motion`. MDN documents the media query as the browser mechanism for detecting a user preference to minimise non-essential motion, and WCAG 2.3.3 specifically identifies parallax as potentially problematic motion that should be disableable when non-essential. citeturn224717search4turn815373search5turn815373search6

A sensible reduced-motion version is not merely “50% slower”. It should remove head-tracked/gyro parallax entirely, freeze crowd displacement, disable camera breathing and replace beam travel with low-amplitude opacity changes. Chrome reflection can remain very subtle because it does not move large regions of the visual field.

Webcam privacy should be explicit. `getUserMedia()` requires a secure context and user permission; browsers must expose camera-use indicators. citeturn224717search3 The landing page should therefore load **without requesting camera permission**, offer an obvious “Enable head tracking” control, explain that tracking runs locally and video is not transmitted or stored if that is in fact your implementation, and stop the media tracks as soon as the user disables the feature or navigates away. Never gate the hero on permission: mouse must already provide the complete experience.

Pause expensive rendering and analysis while the tab is hidden. The Page Visibility API exists specifically so applications can stop unnecessary work in background tabs, and browsers generally suppress `requestAnimationFrame()` callbacks there anyway. citeturn815373search4

## Web performance, texture strategy and fallback tiers

Texture memory will dominate this scene. Three.js gives the useful approximation `width × height × 4 × 1.33` bytes for an ordinary RGBA texture including mipmaps; critically, a small JPEG file can still expand to tens of megabytes once uploaded to the GPU. citeturn486252search3

KTX2/Basis should therefore be the default delivery format for the large photographic layers. Three.js’s `KTX2Loader` transcodes KTX2/Basis textures into GPU-supported compressed formats, and Khronos notes that Basis/KTX2 can reduce both upload size and GPU memory compared with JPEG/PNG that become uncompressed GPU textures. [Three.js KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) [Khronos KTX](https://www.khronos.org/ktx/) citeturn486252search2turn486252search5turn486252search6

For this photo, use **UASTC** for the hero RGB plate and alpha-critical edges if visual quality matters more than maximum compression; Khronos specifically recommends UASTC for high-detail/high-contrast textures, while ETC1S offers higher compression at lower fidelity. citeturn486252search5

Do not export eight full-resolution RGBA images just because there are eight layers. Use a mixture of:
- opaque RGB where no alpha is required;
- cropped layer atlases tightly bounded around people;
- low-resolution masks/depth fields;
- one shared deep clean plate;
- separate tiny volumetric/noise textures;
- geometry for truss/booth where repeating photographic pixels would otherwise consume memory.

The list above is a production recommendation, not a benchmark result.

I would define three **proposed runtime tiers**:

| Tier | Hero representation | Proposed target |
|---|---|---|
| High desktop | 6–8 photo layers, real truss/fixtures/booth/DJ, 3 volumetric beams, haze, full head tracking | 60 fps target |
| Standard/mobile | 4–5 merged photo layers, simplified geometry, 1–2 beam volumes, lower-resolution haze buffer, mouse/gyro | 30–60 fps adaptive |
| Safe fallback | static/licensed photo + subtle CSS/Canvas glow, no camera access, no parallax | instant and robust |

These figures are **engineering targets**, not promises derived from Three.js documentation. Device capability should be measured rather than inferred from user-agent strings.

A pragmatic first-load budget would be **roughly 8–12 MB compressed for the hero on mobile and 12–20 MB for desktop**, with additional high-resolution assets streamed after first interaction. Those are proposed product targets rather than empirical web standards. The stronger invariant is GPU memory: observe actual resource use on representative devices, because compressed network size alone is misleading. Three.js emphasises this exact distinction. citeturn486252search3

Render volumetrics at half or quarter resolution and bilateral/depth-aware upscale them. Cap device pixel ratio on mobile. Update face tracking at perhaps 15–30 Hz and interpolate projection at render rate rather than running ML every animation frame. Dynamically reduce ray-march steps before reducing plate sharpness; users will notice blurry people sooner than slightly rougher haze.

Dispose textures, render targets, geometries and materials when the hero is removed; Three.js notes that these WebGL resources are not automatically reclaimed through ordinary JavaScript garbage collection and exposes `dispose()` methods for them. citeturn486252search4

Practical testing should include at minimum: current Safari/iPhone, Chrome/Android on a mid-range device, high-refresh desktop Chrome, Firefox, an integrated-GPU Windows laptop, reduced-motion enabled, denied-camera permission, lost camera mid-session, landscape/portrait rotation, 2×/3× device pixel ratio, low-power mode, background/foreground tab cycling and throttled network. Test both thermal steady state and the first 10 seconds; the latter is where decoder, shader compilation and texture uploads tend to coincide.

## Contemporary reference work: what is actually worth borrowing

**A Number From the Ghost** is the closest web precedent in spirit. Peter Adams describes it as a lightweight Three.js interactive music work consisting of interconnected surreal worlds; it won the 2025 Webby for immersive Entertainment, Sports & Music. Its useful lesson is that browser-native 3D does not need to mimic an AAA game: a coherent environment, sound-led exploration and responsive navigation can carry the experience. [Project](https://www.anumberfromtheghost.com/) [Webby](https://winners.webbyawards.com/winners/ai-immersive-games/immersive-general/entertainment-sports-music) citeturn933263search7turn693055search0

**Noomo Beat** received a CSS Design Awards Website of the Day in November 2024 and was described as an immersive WebGL audiovisual experience in which notes and beats shape the virtual surroundings. Its transferable lesson is to map music to a small set of meaningful environmental variables rather than add generic spectrum visualisers. citeturn628740search2

**Space Beat**, premiered in 2024 by 1024 Architecture, uses eighteen 14-metre LED bars plus spatialised generative audio to make architecture behave like a rhythmic instrument. The relevance to your truss/beam photograph is direct: structural light itself can be the hero, with very few object types. [Space Beat](https://www.1024architecture.net/projects/space-beat/) citeturn628740search7

**Puppet**, by 1024 Architecture with Vitalic, premiered at La Gaîté Lyrique in 2024 and was shown at Mapping Festival in 2025. It turns bodily manipulation of a puppet into real-time musical composition. The interesting lesson is interaction legibility: movement immediately produces a comprehensible audiovisual consequence. citeturn628740search6turn628740search9

**Anyma’s The End of Genesys at Sphere** is much larger-scale than a website, but it demonstrates why a small number of monumental, sharply art-directed digital forms can dominate a techno experience. Sphere describes the show as combining Anyma’s music with futuristic visual work and notes an immersive stack including intense lighting, visual effects, high-volume sound and haptics. The transferable idea is *scale contrast*: one or two impossible CG moments against a believable physical world are more memorable than everything moving simultaneously. [Sphere](https://thesphere.com/shows/afterlife-presents-anyma) citeturn693055search3

**U2:UV at Sphere** won the 2025 Webby for Best Performance in immersive experiences, further validating the broader pattern of music, architectural-scale imagery and tightly synchronised visual staging rather than constant UI interaction. citeturn693055search2

For web-specific benchmarking, the 2025–2026 Webby Music categories are also useful reality checks. The 2025 field included RTRFM, Lady Gaga, Apple Music’s 100 Best Albums microsite and SoundCloud x Billie; 2026 recognised Lady Gaga again and nominated Rauw Alejandro, UMG/Teyana Taylor and Spotify Wrapped. Not all are WebGL-heavy, which is itself an important lesson: the immersive hero should support the brand and commerce funnel rather than turn the entire site into an unskippable graphics demo. citeturn933263search1turn933263search0turn933263search5

## Prioritised build ideas and concrete production pipeline

The following twenty ideas are ordered by impact-to-risk for **this exact photograph**. Complexity is relative to an experienced Three.js/VFX team.

| Priority | Buildable idea | Why it earns its place | Complexity |
|---|---|---|---|
| 1 | Head-tracked Kooima “window” with very small bounded travel | Core perceptual hook; makes every existing depth cue work harder | M |
| 2 | Separate foreground audience silhouettes | Gives the strongest, cheapest parallax cue and hides lower-frame seams | S |
| 3 | Rebuild the red box truss as true geometry | Hard rectilinear structure makes camera matching immediately convincing | M |
| 4 | Rebuild the three visible white beams volumetrically | Directly responds to viewpoint; highest-value 3D cue after parallax | M |
| 5 | Depth-occlude beams against photographic people | Eliminates one of the fastest ways to reveal “CG pasted on photo” | M |
| 6 | Preserve a faint photographic beam/bloom matte below the CG beams | Retains authentic lens/haze character | S |
| 7 | Chrome-faced 3D DJ with plate-matched reflections | One obvious view-dependent object sells the hybrid world | M |
| 8 | Rebuild only the visible booth front/top as 3D | Makes the DJ feel seated inside the image rather than pasted over it | M |
| 9 | Three.js linear-light composite plus final plate-matched grain | Makes CG and photo share one photographic response | S |
| 10 | Red/white edge light wrap on people near beams | Integrates dynamic lighting without fully relighting faces | M |
| 11 | Extremely slow 3D haze drift | Hides disocclusions and provides continuous life | S |
| 12 | Independent micro-parallax for 4–6 crowd clusters | Avoids cardboard “all layers move together” effect | M |
| 13 | One or two cinemagraph micro-motions in the crowd | Gives subliminal life without synthetic choreography | M |
| 14 | Audio-driven haze density rather than flash intensity | Feels musical while staying visually controlled | S |
| 15 | Bass-controlled beam width ±small percentage | Physical-feeling modulation instead of hard strobes | S |
| 16 | High-frequency chrome glints on the DJ mask | Translates percussion into a small, safe visual area | S |
| 17 | LED-bar emissive “breathing” derived from source colours | Makes the stage alive without inventing new geometry | S |
| 18 | Mouse-as-eye fallback using the exact same projection code | Keeps interaction coherent and permission-free | S |
| 19 | Gyro “window tilt” on mobile with permission gate | Adds low-cost mobile embodiment where webcam tracking is less useful | M |
| 20 | Optional “flat mode” toggle plus automatic reduced-motion mode | Accessibility, debugging and low-end fallback all solved by one pathway | S |

A concrete production order follows.

**Plate preparation.** Start from the highest-resolution licensed original, ideally a 16-bit or camera-original export rather than a social-media JPEG. Work non-destructively in Photoshop/Nuke. Export a colour-managed master plate as 16-bit TIFF or EXR during VFX work; the shipping plate becomes KTX2. Create semantic masks for audience foreground, front-stage people, DJ/booth, middle crowd, rear crowd, LEDs, fixtures/truss and beam/haze regions.

**Geometry analysis.** Run Depth Anything V2 and Marigold Depth; compare them rather than trusting either automatically. Run Marigold normals/intrinsics for relighting guides. Hand-correct depth boundaries around heads, arms, truss and booth. Store working depth in 16-bit TIFF/EXR; ship only the reduced/quantised representation required by the shader. citeturn416047search6turn416047search7

**Clean plates.** For every foreground/midground layer, calculate the maximum hole revealed by the chosen camera envelope, dilate that region slightly and inpaint **only that area**. This avoids unnecessarily hallucinating the entire stage. Keep the deep red/haze layer particularly generous because it is cheap to synthesize and visually forgiving.

**Camera solve.** Undistort if necessary; solve the truss in fSpy; import the camera into Blender. Model a proxy truss, booth and approximate stage plane and confirm overlays. Establish one known dimension if available — standard truss section, flight-case width or fixture size — to convert the scene from arbitrary scale into consistent metres. citeturn224717search0turn224717search1

**Beam solve.** Place six fixture proxies, but initially render only the three photographed white beams. Match their origins, centreline directions and cone widths directly over the plate. Export the truss, fixture shells, booth and DJ as `.glb`/glTF.

**Hero asset authoring.** Truss and fixture geometry can be low-poly with bevelled normals; booth geometry should retain strong silhouette corners; the DJ head/mask needs enough geometry for smooth reflections but does not need photoreal facial topology. Use glTF 2.0 because Three.js explicitly recommends it as the most reliable modern interchange path. citeturn486252search0

**Texture conversion.** Produce source textures in PNG/TIFF/EXR as appropriate, then convert shipping colour layers to `.ktx2`. Use UASTC for the main photographic layers and alpha-critical high-detail layers; consider ETC1S for noise, masks or low-detail auxiliary images where artefacts are acceptable. citeturn486252search5

**Three.js integration.** Implement the calibrated camera first with no tracking. Reproduce the still frame until a centre-view screenshot is effectively indistinguishable from the source photograph. Only then add Kooima off-axis projection. A centre-head pose must reproduce the solved photographic camera exactly; if it does not, the projection and camera solve are not in the same coordinate system.

**Depth compositor.** Render photographic layers with their authored depth values. Render 3D opaque geometry into colour + depth. Build a combined occlusion query used by the beam/haze shader. The priority is stable ordering, not mathematically perfect metric depth.

**Volumetrics.** Add one beam at a time. Match photographed brightness and width before adding noise. Add red participating haze after the beams work in clear air; otherwise haze can conceal bad geometry during calibration.

**Relighting.** Add restrained light wrap first. Only if it clearly improves screenshots should you introduce normal-based diffuse relighting of photographic people. This prevents a technically interesting but fragile subsystem from becoming critical-path.

**Post pipeline.** Match source bloom radius, black level, red saturation, vignette and grain. Keep all compositing in linear light and perform the final output transform to sRGB. citeturn486252search0

**Interaction.** Add mouse virtual-eye control, then MediaPipe tracking, then optional gyro. Clamp all three through the *same* safe-motion mapper so no input pathway can expose more of the generated clean plate than another. citeturn815373search0turn486252search8

**Audio.** Extract smooth spectral envelopes with `AnalyserNode`, not binary onset events. Build animation curves with rate limits, attack/release smoothing and global intensity caps. citeturn815373search3

**Accessibility.** Implement reduced-motion at the scene-controller level, not as CSS afterthought: the mode should disable camera parallax, cinemagraph displacement and beam translation, and substantially reduce audio-reactive intensity. Add a visible manual “Reduce motion / Flat view” option regardless of OS setting. citeturn815373search5

**Privacy.** Never call `getUserMedia()` on page load. Camera activation must follow an explicit user action. Process frames locally, do not attach them to a recorder or transport, and stop `MediaStreamTrack`s when head tracking is off. The first two requirements are grounded in browser permission/security behaviour; “local-only” is a product architecture choice that should be stated to users only if your implementation actually satisfies it. citeturn224717search3

**Performance validation.** Profile memory, GPU time and ML inference separately. Test the centre view, maximum left/right viewpoints and fastest permitted head movement. A scene that looks excellent from the centre but tears open at its allowed bounds has not passed. Likewise, test every fallback with camera permission denied and with `prefers-reduced-motion: reduce`.

The decisive creative constraint is therefore **bounded plausibility**. Single-image methods from 2023–2025 can generate surprisingly convincing novel views, and single-image Gaussian models can now infer substantial 3D structure, but none turns a crowded nightclub photograph into measured ground-truth geometry. citeturn829959search7turn829959search0turn829959search1 The best landing-page version will exploit the photograph’s real haze, darkness, hard silhouettes and simple truss geometry to make a *small* amount of physically coherent parallax feel much larger than it actually is. The safe camera envelope, camera solve and every important depth boundary must ultimately be calibrated against the actual licensed photograph once it is available.