# 05 - Viral techno / underground streetwear sites + head-tracked parallax

Date: 2026-12-11. Method: web search + page fetch. Many brand sites block automated fetch (403, cert errors, redirects), and search results for Trapstar, Represent, Brain Dead, Heliot Emil, Ottolinger, ERL, Vetements and the Indian brands were thin. Evidence tags:
- **[V]** verified from a cited page I read this session
- **[B]** background knowledge, not re-verified now. Treat as a lead.
- **[?]** unverified or not found

## Part A - Brand analysis

### 1. Corteiz (UK) - https://www.crtz.xyz [B for URL]
- **Spread:** The password-gated site gives a password only minutes before a drop, via email, Twitter or Instagram. The Instagram was private early on. [V] Sources: [Yahoo/Euronews](https://uk.news.yahoo.com/rise-corteiz-inside-genius-marketing-130050999.html), [Complex](https://www.complex.com/style/corteiz-streetwear-everything-to-know).
- **IRL coded drops:** Locations are given by coordinates, decoded by fans. [V] [culted](https://culted.com/guerrilla-drops-have-the-corteiz-kids-on-another-level/)
  - **Bolo Exchange:** Followers swapped North Face, Moncler and Supreme jackets for the new Bolo puffer. About 16k GBP of jackets went to charity. [V]
  - **99p cargo drop:** 125 GBP cargos sold for 99p at Shepherd's Bush. More than 2,000 people came and few got a pair. [V]
  - **Crossbar challenge:** The pitch location was released on the day, and the Air Max 95 was the prize. [V]
- **Anti-resale:** The brand discourages resellers. Drops are sporadic and sell out in minutes. [V]
- **Style:** Alcatraz logo, military and utility look, minimal site. "Rules The World" is the mantra. [V]
- **Site automation:** Only the password page is confirmed. No raffle or referral confirmed. [?]

### 2. Trapstar (UK) - https://www.trapstarlondon.com [B]
- **Spread:** Hard-sell drops and a "Trapstar Irongate" style early-access list. Notify and email gating is reported. [?]
- **Visual:** Black/red/chrome, bold uppercase, tactical-luxury look. [B]
- The fetch was 403 and no analysis was found. Not verified.

### 3. Rick Owens / DRKSHDW - https://www.rickowens.eu [V for nav]
- Collections are named per season (FW26 TOWER, SS27 STONE). The store has a wishlist and prompts login to save it. No drop, notify or waitlist mechanic is visible on the page. [V]
- Raffles run through retailers and apps, for example [Sole Retriever](https://www.soleretriever.com/retailers/rick-owens) and Dover Street Market in-store raffles. [V]
- **Style:** Stark monochrome, still imagery, severe grid. Low motion. [B]
- **Lesson:** Restraint, plus rarity through collab drops.

### 4. KNTXT (Belgium, techno-linked label) - https://kntxt.be [redirect seen, content not read]
- Berghain-adjacent rave/techno merch. Reported spread is via DJ and club worlds and limited runs. [B]
- **Visual:** Industrial black and white, utilitarian type. [?]

### 5. Boiler Room (shop) - [B]
- Apparel such as the Club 20/20 collection (see [The Drop Date](https://www.thedropdate.com/news/boiler-room-club2020-collection)) and Grailed pop-ups [V headline only]. Spread comes from the content platform itself: set clips drive merch.
- **Lesson:** Merch as an extension of the sets. SURGE can attach a drop to a night recap.

### 6. Vetements - [V partial]
- Mystery boxes with HEAT (2023) ([Hypebeast](https://hypebeast.com/2023/5/heat-vetements-archive-mystery-box-collaboration-guram-gvasalia-joe-wilkinson-mario-maher)). Spread is by irony, oversized silhouettes and hoodie hype. [V partial]
- Site is raw, unstyled-looking, catalogue-like. [B]

### 7. Heliot Emil, Ottolinger, ERL - [?]
- Search returned nothing specific. From background knowledge, the sites are:
  - **Heliot Emil:** Dark, cold, minimal, industrial-futurist.
  - **Ottolinger:** Playful and graphic.
  - **ERL:** Warm, film-like and photographic.
- None is a known WebGL showcase. Do not cite as verified.

### 8. Brain Dead, Awake NY, Places+Faces, Represent - [?]
- All fetch attempts failed (cert, 403, redirect). Typical mechanics, from background only: Shopify password pages, email/SMS lists, in-store drops, collab-led hype. Places+Faces is photo-led and community-led. Treat as hypotheses.

### 9. Indian streetwear (Bluorng, Almost Gods, Jaywalking, Capsul) - [?]
- Business of Fashion names Bluorng, Jaywalking and Almost Gods as influential in Indian streetwear ([BoF](https://businessoffashion.com/articles/global-markets/when-will-indias-streetwear-scene-become-big-business/)). Search returned no drop-mechanic detail for them.
- Context: Indian D2C drop-led growth, for example [Bonkers Corner](https://inc42.com/startups/how-bonkers-corner-grew-to-%E2%82%B9125-77-cr-by-building-drop-led-demand/), and [JUKO on India drop culture](https://juko.vercel.app//blog/drop-culture-india). The JUKO piece is a brand's own marketing. [V]

### 10. 3D / WebGL fashion references (not techno-specific)
- Awwwards / Landing.love / Codrops show immersive 3D fashion: Miu Miu immersive bags, Moncler 2026 redesign ([Fast Company](https://www.fastcompany.com/91590589/the-new-moncler-com-innovation-by-design-2026)), and a WebGL character on the WW watch site ([Awwwards](https://www.awwwards.com/sites/unlock-you-ww)). [V as listed]
- SURGE's live 3D tank already puts it ahead of most underground brands on the web.

### Honest gap
Only Corteiz is solidly documented. I could not verify the other brands' sites, so I found no viral techno-specific site with a verified WebGL stack. Run a second pass with the browser (Claude in Chrome or Playwright) to capture real sites before copying details.

## Part B - Drop and automation patterns (cross-brand, sourced)

- **Password / teaser page:** A code goes out minutes before the drop. Corteiz is the canonical case [V].
- **Waitlist with referral ladder:** Each referral moves you up the queue. Apps: [EZDrop](https://apps.shopify.com/ezdrop), [Vaultd](https://apps.shopify.com/vaultd). [V]
- **Waitlist-gated checkout:** Only waitlisted people can buy ([Fanfare](https://apps.shopify.com/fanfare)). [V]
- **Virtual queue / bot protection:** [Drop Control Room](https://apps.shopify.com/drop-control-room), [QueueFront](https://apps.shopify.com/queuefront-waiting-room). [V]
- **VIP early access 24h before:** [Shopify limited drops](https://www.shopify.com/blog/limited-drops). Missed-checkout people get early-access links to the next drop. [V]
- **SMS and email:** A Klaviyo "Drop Waitlist" segment fires on launch ([Shopify community](https://community.shopify.com/t/best-practices-for-limited-time-drops/615059)). SMS is billed separately in some apps. Push can outperform SMS in one benchmark ([MobiLoud](https://www.mobiloud.com/blog/app-exclusive-product-drops)). [V, vendor claims]
- **Forecast math:** 4,000 waitlisted x ~12% conversion = ~480 units ([Shopify](https://www.shopify.com/blog/limited-drops)). [V]
- **Display scarcity:** Show how many were made and that no more will be. [V]
- **Caution:** Vendor blogs push their own products. Treat percentages as directional.

## Part C - Webcam head-tracked off-axis 3D parallax ("fish-tank VR")

### Technique
1. **Track the head.** Get eye or face position from the webcam each frame.
2. **Estimate the position in screen space.** x and y come from the landmark position. Depth (z) is estimated from apparent eye or iris distance plus the webcam FOV. It is approximate.
3. **Build an asymmetric frustum.** The screen is a physical rectangle at z=0 and the eye is at E. Compute the frustum from the eye to the screen edges. This is Kooima's "Generalized Perspective Projection" ([Wikibooks article](https://en.wikibooks.org/wiki/Cg_Programming/Unity/Projection_for_Virtual_Reality), cited by WindowMode [V]). Do not just rotate the camera. Rotation gives the wrong parallax.
4. **In three.js:** Use `CameraUtils.frameCorners(camera, bottomLeft, bottomRight, topLeft, estimateViewFrustum)`. It sets the projection matrix and quaternion to frame an arbitrary rectangle. [V from the [dev.to write-up](https://dev.to/devdevcharlie/making-an-interactive-digital-frame-with-head-tracking-using-three-js-and-tensorflow-js-5dfo)]
   - Define the screen rectangle's three corners in world space.
   - Move the camera to the eye position each frame.
   - Call `frameCorners` with `estimateViewFrustum = false`.
   - Pitfall noted there: pure `frameCorners` made the back plane rotate and distort. The author used OrbitControls to keep the back parallel. Prefer a fixed screen-aligned camera orientation. [V]
5. **Smooth.** Apply a One-Euro or exponential filter to the eye position. Raw landmarks jitter.
6. **Calibrate.** Ask for screen width in cm and distance, or use a short wizard (the three.js forum demo has an auto-calibrate plus gain and offset sliders [V]). Default to approximate laptop values, about 34 cm wide, 50-60 cm viewing distance.

### Libraries
- **MediaPipe Tasks Vision FaceLandmarker** (WASM/WebGL, runs on-device). Best current choice. It includes iris landmarks. Used by WindowMode, Portal and the MindDock demo. [V]
- **TensorFlow.js** (MoveNet, face-landmarks-detection). Older. Used in the dev.to frame demo. [V]
- **tracking.js / clmtrackr / jeelizFaceFilter:** older alternatives. [B]
- For a lighter build, track one point (eye midpoint) at 15-30 fps and interpolate to 60 fps rendering.

### Fallbacks
- **Desktop with no camera or permission denied:** Mouse position drives the virtual eye, with the same off-axis maths. Easy and robust.
- **Phone:** Gyroscope (`DeviceOrientationEvent`). iOS needs a user-gesture permission call (`DeviceOrientationEvent.requestPermission()`). Treat the tilt as a virtual head offset. [B]
- **Reduced motion:** Honour `prefers-reduced-motion` and fall back to a static or very low-amplitude view. [B, matches the SURGE flash/a11y rules]
- Provide a clear toggle: "Camera parallax / Mouse / Off".

### Performance
- **Run the tracker off the render loop.** Web Worker or throttled `requestAnimationFrame`. The Portal author found the all-in-one page slower and split the tracker from the renderer via WebSocket. [V from the [three.js forum](https://discourse.threejs.org/t/hello-world-and-portal-rendering/87465)]
- Use a small video (320x240 or 480x360), GPU delegate, and ~30 fps tracking.
- Pause when the tab is hidden. Skip frames when no face is found, and ease back to the neutral view.
- Mobile: don't default to camera tracking. Use gyro.

### Privacy and permission
- Camera frames stay on-device. MediaPipe runs locally in WASM, so no frames upload. [V, by design of the library]
- Ask only on an explicit click ("Enable head-tracking"). Explain it first: video is never recorded or sent, and only a head position is used.
- Show a visible camera-on indicator, add an off switch, and stop the stream tracks on exit.
- Needs HTTPS or localhost for `getUserMedia`.
- Say what was not verified: the demos' privacy claims are the repos' descriptions, and I did not audit the network traffic.

### Known demos and repos
- **WindowMode** (MIT), MediaPipe FaceLandmarker, eye-size distance, off-axis matrix: https://github.com/True3DLabs/WindowMode [V]
- **Portal** (Vite/TS/three.js/MediaPipe, lil-gui, calibration; license not stated): https://github.com/IvRogoz/Portal [V]
- **Hello World and Portal Rendering** (three.js forum, Kooima, auto-calibrate): https://discourse.threejs.org/t/hello-world-and-portal-rendering/87465 [V]
- **interactive-frame-tfjs** by Charlie Gerard (TF.js MoveNet + frameCorners): https://dev.to/devdevcharlie/making-an-interactive-digital-frame-with-head-tracking-using-three-js-and-tensorflow-js-5dfo [V]
- **World Labs off-axis demo** (Spark 2.0 splats, three.js, MediaPipe): https://www.worldlabs.ai/off-axis [V, listed by search]
- **MindDock off-axis demo** (FaceMesh iris landmarks 468/473): https://cnb.cool/MindDockAI/off-axis-demo [V, listed by search, indices not checked]
- **PlayCanvas 3DGS head-tracked forum post:** https://forum.playcanvas.com/t/proof-of-concept-3dgs-scene-head-tracked-perspective-pseudo-holographic-display/42098 [V, listed]
- **Classic:** Johnny Lee's Wii Remote head tracking. [B]
- **Fit for SURGE:** Treat the tank "Details matter" frame as a window (a box room with chains/cage, tank in the middle). WindowMode is MIT, so it can be studied. Write our own code and don't copy others' demos.

## Part D - 12 ideas SURGE can adopt

1. **Password teaser door (Corteiz-style):** Invite code unlocks the shop and drop page, with the code dropped on Instagram Stories / WhatsApp minutes before. - **S**
2. **Coded location reveal:** Next night's venue as coordinates or a cipher the community decodes, shown after the invite gate. - **S**
3. **Referral waitlist ladder (mock):** Each friend invited moves you up a position, with a live "you are #n" counter. Real backend later (EZDrop/Vaultd pattern). - **M**
4. **Numbered edition counter:** "031/100 claimed" live bar per piece, with "no more will be made" copy. - **S**
5. **Head-tracked window on the tank frame:** MediaPipe FaceLandmarker + three.js `frameCorners`, opt-in camera button, mouse and gyro fallbacks. - **L**
6. **Mouse/gyro off-axis fallback as the default parallax:** Same off-axis maths without any camera. Ship first, add the camera on top. - **M**
7. **Timed unlock ladder:** Waitlist members see the drop 24h early, then members, then public. Countdown with a calm-mode variant. - **M**
8. **Drop alerts by WhatsApp/SMS opt-in (mock UI):** Ask for a number with a clear "mock, not sent" label. Real send only with the owner's go-ahead. - **S**
9. **Night-to-merch tie-in (Boiler Room pattern):** Each night recap page has its own numbered capsule, only visible to attendees' codes. - **M**
10. **Anti-resale rules and Provenance page:** One piece per code, a provenance page per numbered item, and "no resale" copy, in the Corteiz spirit. - **M**
11. **Fit Card / loadout share link as UGC wall:** Shared builds appear on a "seen at the door" wall, moderated. - **M**
12. **Mystery capsule box (Vetements x HEAT style):** A sealed "unlisted box" tile revealing on unlock, with sound and no flashing. - **S**

## Caveats
- Flash safety: any countdown, reveal or head-tracked effect must follow the SURGE limits (3 flashes/s max, no full-screen red, reduced-motion, calm mode).
- Real data capture (emails, phone numbers, camera) is not wired. Everything above is mock until the owner approves.
- Nothing was posted or sent. No personal data went into any search.
