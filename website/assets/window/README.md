# Window viewer (`window.js`)

The canvas acts as a window: the scene sits behind the glass, and the view shifts with the viewer's head the way it would through a real window.
Demo: `website/window-demo.html` (a test corridor, not the final warehouse).

```js
import { createWindow } from './assets/window/window.js';
const win = createWindow(renderer, scene, { scrollDolly: true, dollyDepth: 1.6 });
win.attachControls(document.body);          // optional UI: opt-in button, camera-on indicator, stop, tilt
function frame(t) { win.render(t); requestAnimationFrame(frame); }
```
API: `camera`, `setHead({x,y,z},{immediate,lock})`, `setMode('pointer'|'gyro'|'camera'|'manual')`, `enableCamera()`, `disableCamera()`, `enableGyro()`, `disableGyro()`, `dolly(t?)`, `update(t)`, `render(t)`, `on(fn)` (state listener), `state()`, `dispose()`.

## Units and frame
- Window space is in metres. The canvas is the rectangle on z = 0, `screenWidth` wide (default 0.34 m, about a 15" laptop). Its height follows the canvas aspect. Build the scene behind it, at z < 0.
- The eye is the head position, by default (0, 0, 0.6). The camera never rotates. `offAxisFrustum()` makes the frustum asymmetric so its edges pass through the glass edges (Kooima generalised perspective for a screen-aligned window, the same result as `CameraUtils.frameCorners` without the back-plane twist).
- `dolly(t)` moves the eye and the glass together 0 to `dollyDepth` m into the scene, so scrolling walks you in.
- Reduced motion (`prefers-reduced-motion`): head offsets are scaled to 15 % and eased more slowly.

## Camera path (cannot be tested with a real face headless)
1. The viewer clicks **Enable head tracking**. The note above it says video stays on the device and the face model is downloaded from Google.
2. `getUserMedia` (320×240, user camera) asks for permission **first**. If it is denied or no camera exists, nothing is downloaded and the module falls back to pointer or tilt with a message.
3. Only then does it load MediaPipe Tasks Vision `0.10.14` (`cdn.jsdelivr.net/npm/@mediapipe/tasks-vision`, the URL in Google's web guide) plus the `face_landmarker.task` float16 model from `storage.googleapis.com/mediapipe-models`. It tries the GPU delegate first and falls back to CPU.
4. A `setTimeout` loop at 30 fps runs `detectForVideo`. This is its own clock, kept out of the render loop, and it pauses while the tab is hidden. The iris centres (landmarks 468/473) give distance `z = f·IPD / d_px`, where `f = (w/2)/tan(hfov/2)`, hfov is 60° and IPD is 6.3 cm. x and y are back-projected at that z. The webcam is assumed to sit 1 cm above the top edge. A One-Euro filter (minCutoff 1.2, beta 1.5) smooths the result. If no face is seen for 0.6 s, the view eases back to neutral.
5. While the camera is live, a steady (non-flashing) red **CAMERA ON · ON-DEVICE** dot shows. **Stop camera**, `disableCamera()`, `dispose()` or `pagehide` stop every track, so the hardware light goes off.

Calibration knobs: `screenWidth`, `eyeZ`, `hfovDeg`, `ipd`, `camOffsetY`, `rangeX/rangeY` (pointer/gyro head box), `dollyDepth`.
Tests: `node --test website/assets/window/window-core.test.mjs`. Browser proof: `_swarm/task-49/test_window.py`.
