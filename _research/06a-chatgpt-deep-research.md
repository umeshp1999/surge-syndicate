# Research Report: Head-Tracked Techno Warehouse Landing Page for a Mumbai Apparel Brand

The strongest version of this concept is not “a 3D website with a face-tracking gimmick.” It is a **digital architectural installation that happens to contain a commerce interface**. The browser should initially behave like a dark pane of glass into a real warehouse; once camera tracking is enabled, the monitor becomes a physical aperture into that space. The lighting, product scarcity, club mythology, and checkout mechanics should then reinforce one coherent fiction.

The evidence also points toward restraint. Head-coupled perspective is convincing when latency is low, the virtual room has strong depth cues, and the screen plane is treated geometrically correctly. Photorealism depends more on baked indirect light, material variation, believable light transport, scale cues, haze, and controlled reflections than on polygon count. And the streetwear brands that create outsized cultural attention tend to combine scarcity with **social proof, ritual, and real-world participation**, rather than merely displaying a countdown timer.

iturn635556image2turn635556image4turn635556image10turn635556image0

## Head-tracked digital windows: what actually works

### The relevant precedents

The closest research precedent I found is the 2023 HKUST work on a **“Digital Window” fish-tank-VR display** used to evaluate the N-euro Predictor. The setup used a 27-inch Acer screen, stereo Basler cameras, landmark-based head tracking and triangulation at about 40 Hz, a 120 Hz display, and a Three.js application receiving tracked head coordinates over WebSockets. In a 34-participant study, the proposed predictor improved measured prediction performance by 36% and smoothing performance by 42% relative to tuned existing filters, with statistically significant subjective improvements. That makes it unusually relevant: it is not just generic face tracking, but an explicitly head-coupled digital-window system rendered through the web stack. citeturn322244search0turn322244search4

A more recent browser-native example is Daniel Habib’s 2025 **True3D “Window Mode”**, reported as using an ordinary front-facing camera to estimate head position and continually reproject a 3D scene so the display behaves like a window. The implementation reportedly uses temporal smoothing and outlier rejection and processes tracking locally, discarding imagery frame by frame. Public reporting describes close to 100 informal testers, but no controlled latency or accuracy study has been published, so it is best treated as a convincing contemporary demonstration rather than benchmark evidence. citeturn525959search0

Current open-source projects provide useful engineering reference points. `desktop-vr` combines MediaPipe-based webcam head position with an asymmetric projection, and supports pointer, scroll, orientation and webcam inputs with transition blending and tracking-loss behavior; another head-tracked display project uses a worker, MediaPipe Face Landmarker, One Euro filtering, GPU/CPU fallbacks, camera-frame downsampling and an explicit calibration workflow. These are implementation exemplars rather than audited production deployments, but they validate the basic browser architecture you are considering. citeturn525959search6turn571891search25

There are also adjacent installation practices. The 2024 *Spectral Facades* installation used MediaPipe-based face/hand tracking inside a projection-mapped generative system, showing that camera-driven spatial interaction has crossed from research demos into exhibition work, although it does not implement the same off-axis “window” geometry. citeturn525959search5

### The projection should be geometric, not a camera-orbit trick

The important conceptual distinction is between **moving a conventional camera around** and constructing the asymmetric viewing frustum implied by the viewer’s eye relative to the physical display. Kooima’s generalized perspective formulation was designed specifically for this problem: given an eye point and the corners of an arbitrarily oriented projection surface, construct a perspective matrix whose near plane corresponds to that surface. That removes the ordinary perspective camera’s assumption that the viewer is centered and looking perpendicularly through the screen. citeturn198515search0turn198515search1

Three.js already exposes two useful primitives. `PerspectiveCamera.setViewOffset()` can shift the viewing frustum, while `CameraUtils.frameCorners()` sets both projection matrix and camera orientation so that three specified corners exactly frame an arbitrary rectangle. Three’s documentation specifically warns not to call `updateProjectionMatrix()` afterward because it would overwrite the matrix created by `frameCorners()`. citeturn571891search0turn234068view0

For this site, I would use the screen itself as the virtual “window plane”:

\[
P_a=(-W/2,-H/2,0),\quad P_b=(W/2,-H/2,0),\quad P_c=(-W/2,H/2,0)
\]

with the tracked eye at \(P_e=(x_e,y_e,z_e)\). From these points, derive the off-axis frustum each tracking update. The 3D warehouse begins immediately behind \(z=0\), so a lateral head movement exposes believable new information at the edges instead of merely rotating the room. That distinction is what produces the “impossible glass window” sensation described by fish-tank VR research. citeturn198515search0turn322244search0

### MediaPipe is sufficient, but eye-distance calibration matters

Google’s current MediaPipe Face Landmarker for web returns **478 three-dimensional face landmarks**, 52 blendshape scores, and optionally 4×4 facial transformation matrices. In video mode it can apply temporal tracking; Google notes that smoothing is applied when `numFaces` is one, which is exactly the intended case here. It ships through `@mediapipe/tasks-vision`. citeturn657259search0turn657259search2turn657259search4

A robust implementation should not try to infer absolute eye-to-screen distance from raw landmark `z` values alone. A better approach is to estimate distance from the **observed inter-pupillary/inter-eye pixel separation**, assuming a nominal real-world separation, then allow a one-time calibration to absorb differences in anatomy, webcam FOV and screen geometry. Because absolute scale remains uncertain with a monocular camera, the calibration should be treated as perceptual rather than biometric: the user moves to a comfortable normal viewing position and the app defines that as, for example, 60–70 cm.

The calibration does not have to feel like setup. It can be a branded ritual: “CENTER THE SIGIL,” with a chrome reticle snapping around the eyes while a short LED sweep travels toward the back-wall logo. This converts necessary engineering into world-building.

### Filtering matters almost as much as detection

Raw face landmarks jitter; aggressive low-pass filtering fixes jitter but introduces the latency that destroys the illusion. The **One Euro filter** was designed around precisely that tradeoff: at low movement speed it lowers the cutoff to suppress noise, while at higher speed it increases the cutoff so fast movement is not delayed excessively. citeturn454699search5

The N-euro work is noteworthy because it specifically studies the additional problem of prediction for head-coupled displays, where system latency means the rendered perspective can lag behind the viewer. Its reported improvements suggest that prediction can materially improve the effect, although reproducing the paper’s exact method is unnecessary for a first production release. citeturn322244search0turn322244search4

A practical sequence is therefore: MediaPipe measurement → reject impossible jumps/outliers → One Euro filter → optional short-horizon velocity prediction → clamp to a credible viewing volume → interpolate the rendering camera toward the newest estimate every animation frame.

### Camera permission should occur after the value proposition is visible

`getUserMedia()` requires a secure context and explicit user permission; browsers also expose indicators when camera access is active or permission exists. That means an unsolicited permission dialog at page load is both technically unnecessary and poor UX. citeturn818863search3

The recommended flow is:

1. Render the warehouse immediately in a static or mouse-parallax mode.
2. Show a contextual control such as **“ENABLE HEAD-TRACKED WINDOW — camera processed on this device”**.
3. Request access only after that click.
4. Keep a visible camera-active indicator/control inside the experience.
5. Stop media tracks as soon as head mode is disabled or the experience is left.

If your implementation genuinely sends no frames off-device, say that explicitly and accurately. Do not use vague language such as “100% private” unless the entire analytics, logging and error-reporting path has been audited.

### Fallback hierarchy

A good experience cannot depend on webcam consent. Pointer input is the best universal fallback: map cursor or touch location to a virtual head position at a fixed simulated viewing distance, with a constrained ±X/±Y range. That preserves some “window” parallax without pretending it is physically correct.

Device orientation is a useful **optional** mobile layer, but it should not be mandatory. Device-orientation APIs are restricted to secure contexts, and platforms may require a user-activation-driven permission request. citeturn454699search0turn454699search8

A sensible hierarchy is **tracked head → pointer/touch → opt-in orientation → fixed cinematic camera**. Transitions between these sources should be blended rather than snapped; the current `desktop-vr` reference implementation uses source blending and retains the last plausible view if tracking disappears. citeturn525959search6

### Performance budgets: proposed targets, not standards

The web standards provide user-facing performance thresholds rather than a canonical “Three.js warehouse budget.” Google’s current Core Web Vitals guidance considers LCP at or below 2.5 seconds, INP at or below 200 ms and CLS at or below 0.1 to be good at the 75th percentile. citeturn954576search0turn954576search1

For this particular experience, I would set the following **project budgets as engineering targets, not universal rules**:

| Area | Proposed desktop target | Proposed mobile target |
|---|---:|---:|
| First usable HTML/UI | <1 s on a good connection | <1 s |
| LCP | ≤2.5 s | ≤2.5 s |
| Initial compressed 3D payload | ~5–8 MB | ~2–4 MB |
| Active texture memory | <300 MB | <150 MB |
| Render cadence | stable 60 fps | 30 fps minimum, 60 where sustainable |
| GPU frame budget at 60 fps | <16.7 ms | dynamically managed |
| Face inference | ~20–30 Hz | ~15–24 Hz |
| Camera render interpolation | display refresh rate | display refresh rate |
| DPR | max ~1.5–2 | adaptive ~1–1.5 |
| Post effects | full selected stack | selective/disabled by tier |

The key architectural tactic is to **decouple tracking frequency from rendering frequency**. A Face Landmarker does not need to execute at 60 Hz if filtered/predicted eye coordinates are interpolated during 60 Hz rendering.

Likely failure modes are camera permission appearing before the visitor understands why; eye estimates jumping between faces; perspective moving when the user only changes facial expression; over-filtering that causes “rubber-band” lag; under-filtering that causes micro-jitter; a frustum that treats the screen as infinitely large; a camera whose near plane clips against foreground geometry; mobile thermal throttling after 30 seconds; and losing tracking causing the entire world to snap back to center. All should be explicitly tested.

## Making the warehouse read as a photograph rather than a game level

### Bake the architecture; spend runtime light on the things that matter

Blender’s baking workflow can precompute diffuse lighting, global illumination, ambient occlusion and other shading information into textures for use in real-time scenes. The Blender manual specifically positions baking as a way of saving expensive rendering work for real-time/game use. citeturn818863search2

For a largely static warehouse, this is ideal. Concrete walls, ceiling, columns, beams, cable trays and distant machinery should receive carefully authored second UVs and baked indirect illumination. The runtime renderer then only needs to carry the hero effects that must move: LED intensity changes, modest local light spill, haze, silhouettes and perhaps one or two reflective surfaces.

Do **not** bake a single dirty AO pass and multiply it aggressively over everything. Real warehouses have large-scale bounced light, local staining, subtle contact shadow and material-dependent roughness; uniform dark creases immediately produce the familiar “game AO” look.

The best visual hierarchy is:

**large-scale baked GI → physically plausible PBR materials → local shadow/contact detail → emissive light response → atmosphere → post-processing.**

### Compression should be considered part of art production

Three.js `GLTFLoader` supports Draco-compressed geometry, Meshopt-compressed geometry and KTX2/Basis textures through its associated decoders/loaders. citeturn818863search0

KTX2/Basis is particularly useful for the warehouse because GPU-compressed textures reduce upload/storage pressure compared with delivering ordinary decoded JPEG/PNG textures to the GPU. Khronos explicitly documents KTX/Basis as a route to lower GPU memory and faster texture upload. citeturn818863search1turn121397search0

Meshoptimizer provides very fast decoding intended for real-time delivery, while Draco is highly effective at reducing transmitted mesh size but introduces an explicit decoding stage. glTF tooling guidance also notes an important misconception: Draco reduces network/storage size; decompression occurs before GPU upload, so it does not itself make the rendered mesh cheaper and can increase parsing cost. citeturn121397search14turn121397search19turn121397search37

For this scene I would favor **Meshopt for most geometry + KTX2 for textures**, reserving Draco only where its compression gain is materially better. Keep the editable Blender source untouched and compress as a final build step.

A useful texture strategy is also deliberately uneven. The visitor will inspect the LED wall, wet foreground floor, nearest columns and perhaps one cage/chain installation most closely; those deserve texture density. Distant roof steel and darkness-hidden geometry do not.

### Emissive tubes need to illuminate something

Three.js provides `UnrealBloomPass`, which builds a mip-based bloom result and expects tone mapping in the rendering chain. citeturn655548search0

The common mistake is to turn a white cylinder emissive, add huge bloom, and stop. A real luminous tube generates visible consequences:

- highlights on neighboring steel;
- broad, rough reflections on a damp concrete floor;
- colored spill through haze;
- exposure changes as the viewer moves;
- slight tube-to-tube output variation;
- plausible brightness falloff.

Model each hero tube as actual geometry with emissive material, but use a **small number of cheaper proxy area/point lights** to create the physical spill. The tubes themselves need not each cast a dynamic shadow. Selective bloom should affect the tubes and perhaps a few hotspots, not every bright pixel.

For the blackletter logo, build letter strokes as real tube paths rather than placing a luminous logo texture on a wall. Minor bends, mounting hardware, cables and imperfect spacing are exactly the physical cues that keep the mark from looking like a Photoshop layer.

### Haze is the depth engine

Three.js’s current WebGPU stack includes volumetric-lighting and god-ray nodes/examples, showing that physically richer volume effects are becoming first-class capabilities in the engine. citeturn655548search26turn655548search46turn655548search47

For the hero desktop tier, volumetric scattering is valuable because the angled ceiling tubes need visible cones and overlapping shafts to establish the long vanishing-point composition. But the effect should be **thin industrial haze**, not opaque nightclub smoke. If every light has a perfect laser cone, it reads like a demo shader.

On lower-end hardware, replace true volumetrics with a combination of depth fog, soft camera-facing haze volumes, subtle animated noise and selected translucent shaft geometry. Those approximations are much cheaper, and because the room is intentionally dark, they can survive close scrutiny.

### Wet floor: planar beats SSR when the floor is flat

Three.js exposes both screen-space reflection support (`SSRPass`) and dedicated reflectors, including SSR-oriented reflectors and planar `Reflector` helpers. citeturn655548search2turn655548search3turn655548search8

For this composition, a wet concrete floor is mostly planar, so a **low-resolution planar reflection** is more predictable than making SSR the foundation of the effect. SSR can only reconstruct what exists in screen-space information, which makes reflections disappear or break near screen edges and behind occluders; it is better used as a high-tier embellishment than as the sole visual explanation for the floor.

The target should not be a mirror. Mix the reflection with high roughness, puddle masks, micro-normal variation, tyre/shoe staining and discontinuous moisture. A perfectly uniform glossy black floor is one of the fastest ways to turn an industrial warehouse into a sci-fi showroom.

### Crowd silhouettes should prove scale without becoming characters

Do not populate the room with twenty detailed rigged humans. They increase payload and invite uncanny inspection. Use a small set of low-detail silhouettes or impostors concentrated in deep shadow, varied through instancing, scale, stance and tiny idle motions. A shoulder crossing the foreground or a cigarette ember/phone glow deep in the crowd can provide more convincing human presence than visible faces.

A few silhouettes also perform an important scale function: they tell the eye whether a column is three meters or thirty meters high. Their job is architectural, not narrative.

### What usually makes this type of browser scene look fake

The dominant failure is **uniformity**: one roughness value across concrete, repeated texture tiling, perfectly straight decals, identical LED brightness, identical puddles and identical crowd bodies. The next is physical incoherence: intensely glowing tubes with no reflected or volumetric light, a soaking-wet floor but dry walls and shoes, god rays crossing solid objects, or a room that is nearly black while objects still display crisp normal-map detail.

Camera behavior is equally important. A 90–110° field of view, game-like WASD motion or exaggerated parallax undermines the window metaphor. The virtual camera should feel attached to a human head viewing a physical opening, not to a drone.

The final anti-pattern is trying to prove technical sophistication everywhere at once. SSR, bloom, grain, chromatic aberration, RGB splitting, glitch shaders, scanlines and lens dirt layered simultaneously signal “WebGL demo.” The best club imagery typically has one strong spatial lighting idea and lets the architecture stay legible.

## Lighting references: borrow the spatial logic, not the surface styling

Printworks is the most useful precedent for this brief because its identity came from treating an enormous industrial shell as the central visual object. United Visual Artists’ site-specific Printworks intervention described the aim as creating a coherent lighting framework tied to the building’s history and architecture rather than disguising it. citeturn635556search2

That is directly applicable here: the LED tunnel should not float independently of the roof. Attach it visibly to trusses, cable ladders and rigging points. Let the perspective lines of the building and the tube installation converge toward the same blackletter logo, so the entire warehouse becomes a graphic device.

Berghain offers a related lesson. Lighting designer Natalie Heckl describes her practice as sitting between club lighting, architecture and light art, while the venue continues to install architectural lighting instruments across Berghain and Panorama Bar. citeturn635556search0turn635556search1 The key takeaway is not “make it dark like Berghain”; it is that lighting belongs to the architecture and changes the perception of the room.

Tresor’s anniversary exhibition similarly foregrounded industrial-space lighting, with Marcel Weber credited for light design, reinforcing the lineage between Berlin techno staging and an “as-found” architectural shell. citeturn635556search4turn635556search6

Boiler Room production is useful for a more achievable tube language. A Barbican production used 24 Astera pixel tubes suspended on low-visibility wire and deliberately relied on straight-edge geometry that fit the brutalist architecture. More recent Boiler Room staging has had to scale to very large audiences while attempting to preserve its characteristic feeling of intimacy. citeturn635556search8turn635556search7turn635556search9

The practical design lesson is to make the ceiling tubes an **architectural perspective machine** rather than a decorative array. A compelling layout would begin with wide diagonal ribs above the viewer, then progressively tighten toward the back wall. A few tubes should fail, dim or run at slightly different color temperature. The back-wall blackletter mark becomes the hard brightest object in the composition.

The palette can remain overwhelmingly near-black and cool neutral white, with **blood red reserved for state changes**: drop unlocked, stock low, RSVP accepted, a one-second lighting cue, or a deep emergency-light wash. Chrome should come from reflected light rather than silver gradients in the UI.

## Streetwear and techno commerce: which mechanics have evidence behind them

### Corteiz is the strongest evidence for ritualized scarcity

Corteiz built a recognizable system around a private Instagram presence, password-protected commerce and real-world activations. GQ documented drops in which locations were revealed at short notice—such as a Brooklyn exchange announced via a Google Maps screenshot—and events where physical participation was part of obtaining product. Complex documented similarly coded/password-led launches around the Corteiz × Nike partnership. citeturn795341search4turn795341search5

This matters because the mechanism creates **information asymmetry**. People follow the brand not only because they like the clothing, but because following is required to know what is happening.

An independent Corteiz tracking project currently reports 598 tracked size sellouts across seven FW26 drops, including nine sizes selling out in under one minute, 93 within ten minutes and 258 within the first hour; its fastest recorded sellout is 21 seconds. Those figures are useful as directional evidence of scarcity but are **community-tracked rather than audited brand or platform data**, so they should not be presented as official Corteiz sales metrics. citeturn795341search6turn795341search7

For the Mumbai brand, a password page therefore makes sense only when the password itself is part of culture: a warehouse flyer, stamped code on a prior garment, club-night projection, WhatsApp voice note, GPS clue, or Instagram Story. A generic “ENTER PASSWORD” screen with the code openly published in the caption simply adds checkout friction.

### Represent demonstrates the commercial side of hype operations

Shopify’s case study on Represent reports a **50% increase in international sales**, more than **100% growth in organic traffic from localized sites**, and during Black Friday, roughly **25× traffic and 8× conversions**; it also describes customers queuing overnight for launches and products selling out within minutes. These are platform-published merchant results and therefore stronger than social screenshots, although still a vendor case study rather than independent academic evidence. citeturn795341search8

Represent’s 2024 UK filing reported turnover of approximately £93.9 million, up 16.1%, showing that the brand is operating at substantial scale beyond pure social hype. citeturn795341search12

The lesson is that scarcity works best when the underlying commerce operation is boringly reliable: localization, fast checkout, inventory integrity and fulfillment matter once a viral spike arrives.

### Bluorng and Jaywalking make the Indian evidence more relevant

Bluorng’s founders describe an Instagram-led launch model, intentional non-restocking—once a collection is gone, it is gone—appointment-only retail and member-oriented drops; by 2024 it had expanded to a fifth store. This is founder-reported evidence through Indian Retailer rather than audited sales data, but the mechanics are directly relevant to Indian streetwear. citeturn795341search0turn795341youtube10

Jaywalking is a Mumbai-founded label launched in 2019. GQ India documented founder Jay Jajal deliberately shutting the website and making Instagram private at one stage, accepting the possibility of lost sales in exchange for controlling access and attention. A later Mumbai sample sale reportedly drew thousands by late morning after promotion through an Instagram Reel. These examples support the idea that **social restriction and physical events can function as media**, but do not prove that deliberately closing an e-commerce site maximizes lifetime revenue. citeturn795341search1turn795341search2turn795341search3

For a Mumbai underground-techno brand, that cultural fit is valuable. The website should feel like one node in a real scene—not the entire scene.

### KNTXT, Boiler Room, Rick Owens and Vetements are better references for identity than conversion tactics

KNTXT operates a dedicated apparel shop and has used one-off limited-edition collaborations such as its Tomorrowland collection; its visual identity has also been developed explicitly around an avant-garde apparel/club language. Publicly available evidence is much weaker on conversion metrics, referral systems or sellout rates, so it should be used primarily as a **techno-to-fashion brand-world reference**, not proof of a particular growth mechanic. citeturn663657search18turn663657search19turn663657search42

Boiler Room repeatedly turns its media audience into limited apparel capsules; its 2024 clothing program was split into discrete drops, while individual performance content can reach millions of views. That demonstrates a powerful content-to-commerce funnel, but performance views cannot legitimately be treated as merchandise conversions. citeturn663657search11turn663657search15turn663657youtube49

Rick Owens and Vetements are more useful here as references for uncompromised editorial presentation and product-world consistency than for documented viral mechanics. Their current official properties provide evidence of ongoing product/editorial programs, but I found no sufficiently strong public primary evidence for referral ladders, live-stock theatrics or password tactics comparable with Corteiz. citeturn663657search0turn663657search12

### Waitlists and messaging have stronger evidence than referral gimmicks

Klaviyo’s Jones Road case study reports that after stronger pre-launch priming, the first 30 minutes of its 2023 Black Friday event generated as much revenue as its entire 2022 Black Friday/Cyber Monday period. Because this is a vendor case study rather than independently audited research, it should be viewed as evidence that **pre-launch audience activation can be commercially meaningful**, not as a universal lift estimate. citeturn280489search6

India makes WhatsApp particularly important. Meta’s Stylesplash case study reports a **3.5× increase in customer conversations** when the Mumbai retailer tested website-to-WhatsApp flows, and the retailer says WhatsApp assists cart-abandonment recovery. Reliance/Meta reported that JioMart’s WhatsApp shopping experience saw **7× year-over-year growth in monthly orders** and a **6× month-over-month increase in new-customer conversion** in the period highlighted in its case study. Those are very different businesses from underground fashion, but they establish WhatsApp as a serious Indian commerce channel rather than merely customer support. citeturn280489search0turn280489search1turn280489search8

Meta cites 2025 Kantar research saying 91% of online adults in India chat with a business at least weekly, reinforcing the channel’s local relevance. citeturn280489search4

By contrast, I found **little verifiable evidence that referral ladders are a core driver for the named streetwear labels**. They are common in DTC acquisition, but importing “invite three friends to move up the queue” without a cultural reason risks making an underground brand look like a SaaS launch. If used, it should be framed as actual social access—e.g. one successful invite unlocks a plus-one RSVP or a hidden product—not arbitrary points.

### Mechanics ranked by evidence and fit

| Mechanic | Evidence strength | Fit for this brand | Recommendation |
|---|---|---|---|
| Coded/password drops | High for Corteiz | Excellent | Use selectively for major drops |
| Last-minute physical location reveals | High for Corteiz | Excellent, especially Mumbai nights | Use for safe, capacity-managed activations |
| Instagram-first clues | High across relevant examples | Excellent | Core channel |
| WhatsApp opt-in/drop alert | Strong India commerce evidence | Excellent | Core channel |
| Email/SMS waitlist | Strong broader DTC evidence | Good | Secondary to WhatsApp in India |
| Numbered limited inventory | Strong brand-fit inference | Excellent | Make scarcity verifiable |
| Live inventory count | Conversion-useful but can feel manipulative | Good if truthful | Show real numbers only |
| UGC/event wall | Strong social-proof logic; fewer hard metrics | Very good | Curate rather than auto-feed |
| Referral ladder | Weak evidence among named brands | Medium | Test sparingly |
| Permanent password wall | Cultural evidence but high friction | Poor for everyday browsing | Avoid |
| Fake countdown/reset timer | No legitimate upside | Bad | Never use |

Scarcity should be **auditable**: “047 / 150 remaining” is stronger than “SELLING FAST” if the figure is real. A limited brand loses credibility quickly if a “sold-out” garment is silently restocked.

## Accessibility, privacy, mobile and Indian-commerce constraints

WCAG 2.2 Success Criterion 2.3.1 requires that pages either contain **no content flashing more than three times in any one-second period**, or that the flashing remains below the defined general-flash and red-flash thresholds. This is a Level A requirement. citeturn922938search0turn922938search1

The red-flash rules deserve particular attention because this brand uses blood red. W3C’s supporting material defines saturated red using a red-component ratio and chromaticity criteria rather than simply “looks red”; the safest design decision is therefore not to rely on threshold mathematics at all. Keep full-field or substantial-area lighting cues at **three flashes per second or fewer**, and preferably make rapid red strobing absent entirely. citeturn922938search1turn922938search3

A music-driven shader must be constrained **after** audio analysis. If the kick reaches 150 BPM, do not allow every detected transient to become a full-screen high-contrast flash. Map the beat to tube intensity, haze density, small spatial sweeps or slow exposure changes instead.

The experience should also react to `prefers-reduced-motion`. W3C publishes both CSS and JavaScript techniques for honoring that preference, and MDN documents that the media query reflects the user’s OS-level reduced-motion setting. citeturn639644search0turn639644search1turn639644search3 In reduced-motion mode, disable head-coupled parallax by default, eliminate camera sways and strobes, freeze ambient crowd motion and retain a high-quality static warehouse view with all commerce functions intact.

Camera tracking is another accessibility choice, not a prerequisite. Users who cannot or do not wish to move their heads must be able to reach every product and CTA through conventional input.

For India, checkout should be optimized around the payment behavior customers already use. NPCI reported **24.715 billion UPI transactions worth ₹31.13 trillion in November 2026**, illustrating the scale of UPI in the market. citeturn954576search3 Whatever commerce provider is chosen, UPI should therefore be treated as a first-class checkout path rather than an obscure alternative.

Mobile should not attempt to reproduce desktop pixel-for-pixel. The strategic split should be:

**Desktop/laptop:** webcam head tracking, asymmetric frustum, richer bloom/haze, higher-resolution reflection.

**High-end mobile:** touch + optional orientation parallax, compressed textures, simplified haze and reflection.

**Low-power/reduced-data/reduced-motion:** static or gently animated hero image/video derived from the same Blender scene, with immediate product navigation.

That is not a downgrade; it protects the idea. A smooth 2D render of the same warehouse is more premium than a 12-fps “full” Three.js experience.

## Prioritized build plan and recommended stack

The following priorities combine the verified evidence above with **design recommendations specific to this brief**. Complexity is relative to a competent web/3D team: S is roughly isolated front-end/art work, M crosses disciplines or requires custom state/optimization, and L involves substantial real-time 3D, computer vision or content pipeline work.

| Priority | Buildable idea | Why it earns its place | Complexity |
|---:|---|---|:---:|
| 1 | **Instant no-camera warehouse first paint**: show the rendered aperture and primary drop CTA before loading tracking. | Protects LCP and ensures the concept works before permission; aligns with Core Web Vitals and privacy best practice. | M |
| 2 | **Head-tracked asymmetric “window” mode** using MediaPipe eye/head pose and generalized off-axis projection. | This is the differentiated interaction; correct geometry makes it materially more convincing than mouse parallax. | L |
| 3 | **Build the blackletter logo from actual LED-tube geometry** mounted on the back wall. | Turns identity into architecture and creates a real lighting source rather than a graphic overlay. | M |
| 4 | **Ceiling-tube perspective tunnel** whose physical rigging lines converge on the logo. | Gives the warehouse immediate depth and applies the strongest lesson from Printworks/UVA-style architectural lighting. | M |
| 5 | **Baked Blender GI/lightmaps for the whole static shell.** | Largest photorealism-per-millisecond gain; lets runtime GPU budget go to the hero effects. | L |
| 6 | **Truthful numbered-drop ledger**: “GARMENT 071/200,” with real inventory state behind it. | Makes scarcity tangible and collectible without fake urgency. | M |
| 7 | **One-tap WhatsApp “drop transmission” opt-in** alongside email. | Especially strong local channel given documented Indian WhatsApp commerce adoption. | M |
| 8 | **Permission ritual instead of browser ambush**: “ACTIVATE WINDOW,” plain-language on-device camera disclosure, visible off switch. | Raises trust while making calibration part of the brand experience. | M |
| 9 | **Adaptive One Euro-filtered tracking with graceful loss handling.** | Reduces the two biggest perceptual killers—jitter and latency—and prevents snaps when a face disappears. | M |
| 10 | **Material-level grime system**: unique decals, cable marks, puddle masks, roughness variation, bolt wear and patched concrete. | Solves the uniform-material problem that makes CG warehouses look procedural. | M |
| 11 | **Tiered wet-floor reflection**: low-res planar reflection on capable devices; environment/baked response on mobile; optional SSR on high tier. | Gives convincing depth without making a costly and artifact-prone screen-space effect mandatory. | M |
| 12 | **Selective tube bloom plus proxy light spill.** | Makes emissive fixtures physically belong to the space instead of looking pasted on. | M |
| 13 | **Thin volumetric haze with quality tiers.** | Reveals the converging tube geometry and provides depth; cheaper substitutes keep mobile viable. | M |
| 14 | **Pointer/touch “virtual head” fallback.** | Keeps the core window metaphor available to people who deny camera access or lack a webcam. | S |
| 15 | **Optional gyroscope/orientation mode on mobile, requested only after a tap.** | Gives handheld devices spatial responsiveness without assuming sensor permission. | M |
| 16 | **Hidden drop code embedded physically in the warehouse**—on a flight case, projected sign, cage tag or tube sequence—and revealed via Instagram/club flyers. | Converts Corteiz-style information asymmetry into a native part of the 3D world. | M |
| 17 | **Invite-only warehouse-night RSVP object inside the scene**, e.g. a caged chrome door that opens only for eligible accounts. | Connects clothing and real events so the site feels like infrastructure for a scene, not just a store. | M |
| 18 | **Curated “AFTERHOURS ARCHIVE” wall** with approved club photographs/UGC displayed as contact sheets or CRT/security-camera panels. | Supplies social proof and community identity without turning the hero into a generic Instagram feed. | M |
| 19 | **Safe audio-reactive light system** where bass modulates tubes/haze but hard-clamps flash frequency and honors reduced motion. | Delivers club energy without violating WCAG flash limits or relying on dangerous red strobes. | M |
| 20 | **Experimental referral access rather than points**: a qualified referral unlocks one plus-one RSVP, early 15-minute access or a hidden SKU. | Preserves the underground invitation logic; worth A/B testing, but evidence is weaker than for passwords, social clues and messaging. | M |

### Recommended production stack

**Application shell:** Next.js or another server-rendered React framework for navigation, SEO, product content and commerce, with the WebGL experience isolated so the page does not depend on the canvas to become usable. The 3D renderer itself can be direct Three.js for maximum control; React Three Fiber is reasonable if the team already works fluently in React, but it is not necessary for this scene.

**Rendering:** Three.js with WebGL2 as the dependable baseline. Treat WebGPU as a progressive high-end path for newer volumetric techniques rather than making launch dependent on it; Three’s current examples already expose WebGPU volumetric-lighting and god-ray facilities. citeturn655548search26turn655548search46turn655548search47

**Tracking:** `@mediapipe/tasks-vision` Face Landmarker with one face, GPU acceleration where available, execution in or adjacent to a worker pipeline, reduced camera resolution, and filtered eye/head position. MediaPipe officially exposes the landmarks and transformation matrices needed for this architecture. citeturn657259search0turn657259search4

**Projection:** custom Kooima-style off-axis frustum math, or Three.js `CameraUtils.frameCorners()` where its API matches the final calibration model. Do not approximate the effect with only camera rotations. citeturn198515search0turn234068view0

**Filtering:** One Euro Filter for baseline production, with velocity prediction as a later measured optimization if camera-to-photon latency is visibly problematic. citeturn454699search5turn322244search0

**Asset creation:** Blender for geometry, UV2/lightmaps, baked GI/AO, PBR texture authoring and final validation. Export glTF/GLB, then process in CI with glTF Transform or `gltfpack`. Use Meshopt geometry compression where practical and KTX2/Basis for textures. citeturn818863search2turn818863search0turn121397search0turn121397search14

**Post-processing:** selective Unreal Bloom for LED sources, restrained tone mapping, depth/fog or volumetric haze by quality tier, and planar wet-floor reflection as the default high-quality solution. Avoid stacking chromatic aberration, RGB glitch and lens-dirt filters simply because they are available. citeturn655548search0turn655548search8

**Commerce:** a headless Shopify/Storefront-style backend or an equivalently mature inventory system, while keeping the actual checkout flow conventional and fast. The warehouse should be the discovery layer, not an obstacle course between a customer and payment. In India, ensure the selected payment integration exposes UPI prominently. NPCI’s current volume makes that requirement commercially material. citeturn954576search3

**Messaging:** WhatsApp Business opt-in plus email as the core owned-audience channels; Instagram remains the best public clue/discovery channel for this type of brand. India-specific case studies support the commercial importance of WhatsApp, while Corteiz and Indian streetwear examples support social-led drop discovery. citeturn280489search0turn280489search8turn795341search4turn795341search3

**Performance and telemetry:** lazy-load the camera model and high-quality GLB after the initial brand frame; dynamically lower DPR, reflection resolution and volume steps from measured frame time; record Web Vitals, GPU-tier/fallback state and opt-in/drop funnel events without recording camera frames. Keep the public target at the established LCP/INP/CLS thresholds rather than allowing the 3D spectacle to excuse slow commerce. citeturn954576search0turn954576search1

**Accessibility:** implement a persistent “Reduce motion / Effects off” control in addition to automatically honoring `prefers-reduced-motion`; provide all product, drop and RSVP actions outside the 3D canvas; guarantee keyboard/focus operation; and constrain any high-contrast flashing so the experience satisfies WCAG 2.3.1 rather than asking users to accept a warning screen. citeturn639644search0turn922938search0

The most defensible MVP is therefore **not** the full feature list. It is a beautifully baked warehouse, real LED-logo geometry, one strong converging ceiling-light composition, a correct head-coupled frustum on desktop, an excellent pointer fallback, selective bloom/haze, a truthful numbered drop and a frictionless WhatsApp/UPI-aware commerce path. Everything else should earn its GPU cost, interaction cost and cultural credibility against that core.