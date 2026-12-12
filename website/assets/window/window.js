// SURGE window viewer: the canvas is a window, the scene sits behind the glass.
// createWindow(renderer, scene, opts) -> { camera, setHead, enableCamera, disableCamera, enableGyro, dolly, ... }
// Head sources, highest first: webcam face (opt-in click) > phone gyro (opt-in tap) > pointer (default).
// Maths in window-core.js; see README.md in this folder for units and the camera path.
import * as THREE from '../3d/three.module.min.js';
import { DEFAULTS, softLimit, springStep, offAxisFrustum, clampHead, Vec3Filter, headFromFace, headFromPointer, headFromGyro } from './window-core.js';

// Official MediaPipe Tasks Vision distribution (the URLs in Google's web guide). Fetched only inside enableCamera().
const MP_VERSION = '0.10.14';
const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export function createWindow(renderer, scene, opts = {}) {
  const o = {
    screenWidth: DEFAULTS.screenWidth, eyeZ: DEFAULTS.eyeZ, hfovDeg: DEFAULTS.hfovDeg, ipd: DEFAULTS.ipd,
    near: 0.01, far: 100, dollyDepth: 1.5, rangeX: null, rangeY: null, camOffsetY: null,
    headLimit: null, trackFps: 30, videoW: 320, videoH: 240, lostAfterMs: 600, pointer: true, scrollDolly: false,
    reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    ...opts,
  };
  const canvas = renderer.domElement;
  const camera = new THREE.PerspectiveCamera(50, 1, o.near, o.far);
  camera.name = 'window-camera';
  const amp = o.reducedMotion ? 0.15 : 1;          // reduced motion: 15 % parallax, slower easing
  const listeners = new Set();
  let W = o.screenWidth, H = W * 0.625, aspect = 1.6;
  const neutral = () => ({ x: 0, y: 0, z: o.eyeZ });
  let target = neutral(), eye = neutral(), dollyT = 0, lastT = 0;
  const vel = { x: 0, y: 0, z: 0 };
  let mode = 'pointer';                              // 'pointer' | 'gyro' | 'camera' | 'manual'
  const st = { camera: 'off', gyro: 'off', face: false, trackFps: 0, message: '' };

  const emit = () => { const s = state(); listeners.forEach(f => { try { f(s); } catch (e) { console.warn(e); } }); };
  const ranges = () => ({ rangeX: o.rangeX ?? W * 0.45, rangeY: o.rangeY ?? H * 0.45, z: o.eyeZ });

  function resize() {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    const a = w / Math.max(1, h);
    if (Math.abs(a - aspect) > 1e-4) { aspect = a; H = W / aspect; emit(); }
  }

  // ---------- pointer (default) ----------
  function onPointer(e) {
    if (mode !== 'pointer') return;
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    target = headFromPointer(nx, ny, ranges());
  }
  function onPointerEnd(e) { if (mode === 'pointer' && e.pointerType !== 'mouse') target = neutral(); }
  if (o.pointer) {
    addEventListener('pointermove', onPointer, { passive: true });
    addEventListener('pointerdown', onPointer, { passive: true });
    addEventListener('pointerup', onPointerEnd, { passive: true });
    addEventListener('pointercancel', onPointerEnd, { passive: true });
  }

  // ---------- gyro (phones; iOS needs the permission call inside a tap) ----------
  let gyroBase = null;
  function onOrient(e) {
    if (e.beta == null && e.gamma == null) return;
    if (!gyroBase) gyroBase = { beta: e.beta ?? 0, gamma: e.gamma ?? 0 };
    if (mode === 'gyro') target = headFromGyro(e, gyroBase, { ...ranges(), tiltDeg: 30 });
  }
  async function enableGyro() {
    const DOE = globalThis.DeviceOrientationEvent;
    if (!DOE) { st.gyro = 'unsupported'; emit(); return st.gyro; }
    try {
      if (typeof DOE.requestPermission === 'function') {
        st.gyro = 'requesting'; emit();
        const r = await DOE.requestPermission();           // must run inside the click/tap handler
        if (r !== 'granted') { st.gyro = 'denied'; emit(); return st.gyro; }
      }
      gyroBase = null;
      addEventListener('deviceorientation', onOrient);
      st.gyro = 'on'; if (mode !== 'camera') mode = 'gyro'; emit();
    } catch (err) { st.gyro = 'error'; st.message = String(err && err.message || err); emit(); }
    return st.gyro;
  }
  function disableGyro() {
    removeEventListener('deviceorientation', onOrient); st.gyro = 'off'; gyroBase = null;
    if (mode === 'gyro') { mode = 'pointer'; target = neutral(); }
    emit();
  }

  // ---------- webcam face tracking (opt-in, on-device) ----------
  let stream = null, video = null, landmarker = null, timer = 0, lastSeen = 0, frames = 0, fpsT0 = 0, gen = 0;
  const filter = new Vec3Filter({ minCutoff: 1.2, beta: 1.5 });
  const camOffsetY = () => o.camOffsetY ?? (H / 2 + 0.01);  // webcam sits ~1 cm above the top edge

  function ingestFace(landmarks, tMs) {
    const h = headFromFace(landmarks, { videoW: o.videoW, videoH: o.videoH, hfovDeg: o.hfovDeg, ipd: o.ipd, camOffsetY: camOffsetY() });
    if (h) {
      const f = filter.filter(clampHead(h), tMs / 1000);
      lastSeen = tMs; if (!st.face) { st.face = true; emit(); }
      if (mode === 'camera') target = f;
    } else if (tMs - lastSeen > o.lostAfterMs) {
      if (st.face) { st.face = false; filter.reset(); emit(); }
      if (mode === 'camera') target = neutral();       // no face: ease back to the neutral view
    }
  }

  function trackLoop(myGen) {
    if (myGen !== gen || !landmarker || !video) return;
    if (!document.hidden && video.readyState >= 2) {
      const t = performance.now();
      const res = landmarker.detectForVideo(video, t);
      ingestFace(res && res.faceLandmarks && res.faceLandmarks[0], t);
      frames++;
      if (t - fpsT0 > 1000) { st.trackFps = Math.round(frames * 1000 / (t - fpsT0)); frames = 0; fpsT0 = t; emit(); }
    }
    timer = setTimeout(() => trackLoop(myGen), 1000 / o.trackFps); // own clock, never inside the render loop
  }

  async function enableCamera() {
    if (st.camera === 'on' || st.camera === 'requesting' || st.camera === 'loading') return st.camera;
    const myGen = ++gen;
    if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      st.camera = 'unavailable'; st.message = 'Camera needs https or localhost'; emit(); return st.camera;
    }
    try {
      st.camera = 'requesting'; st.message = ''; emit();
      // 1) permission first, so nothing is downloaded if the viewer says no
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: o.videoW, height: o.videoH, facingMode: 'user', frameRate: { ideal: 30 } } });
      if (myGen !== gen) { s.getTracks().forEach(t => t.stop()); return st.camera; }
      stream = s;
      video = document.createElement('video');
      Object.assign(video, { muted: true, playsInline: true, autoplay: true, srcObject: stream });
      video.setAttribute('playsinline', ''); video.width = o.videoW; video.height = o.videoH;
      await video.play().catch(() => {});
      const ts = stream.getVideoTracks()[0]?.getSettings?.() || {};
      if (ts.width && ts.height) { o.videoW = ts.width; o.videoH = ts.height; }
      st.camera = 'loading'; emit();
      // 2) the face model from the official MediaPipe CDN, only now
      const vision = await import(/* @vite-ignore */ MP_BUNDLE);
      const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
      const make = delegate => vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1,
        outputFaceBlendshapes: false, outputFacialTransformationMatrixes: false,
      });
      let lm;
      try { lm = await make('GPU'); } catch (gpuErr) { console.info('[window] GPU delegate unavailable, using CPU', gpuErr && gpuErr.message); lm = await make('CPU'); }      if (myGen !== gen) { lm.close(); return st.camera; }
      landmarker = lm; filter.reset(); lastSeen = performance.now(); fpsT0 = lastSeen; frames = 0;
      mode = 'camera'; st.camera = 'on'; emit();
      trackLoop(myGen);
    } catch (err) {
      const n = err && err.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') stopCamera('denied', 'Camera permission denied: using mouse / tilt');
      else if (['NotFoundError', 'NotReadableError', 'OverconstrainedError', 'NotSupportedError'].includes(n)) stopCamera('unavailable', 'No usable camera: using mouse / tilt');
      else stopCamera('error', String(err && err.message || err));
    }
    return st.camera;
  }

  function stopCamera(status = 'off', message = '') {
    gen++; clearTimeout(timer);
    if (stream) stream.getTracks().forEach(t => t.stop());   // camera light goes off
    if (video) { video.pause(); video.srcObject = null; }
    if (landmarker) { try { landmarker.close(); } catch (_) {} }
    stream = video = landmarker = null;
    st.camera = status; st.message = message; st.face = false; st.trackFps = 0;
    if (mode === 'camera') { mode = st.gyro === 'on' ? 'gyro' : 'pointer'; target = neutral(); }
    emit();
  }
  const disableCamera = () => stopCamera('off');
  const onPageHide = () => { if (stream) stopCamera('off'); };
  addEventListener('pagehide', onPageHide);

  // ---------- scroll dolly ----------
  function dolly(t) {
    if (t !== undefined) dollyT = Math.min(1, Math.max(0, +t || 0));
    return dollyT;
  }
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    dolly(max > 0 ? scrollY / max : 0);
  }
  if (o.scrollDolly) { addEventListener('scroll', onScroll, { passive: true }); onScroll(); }

  // ---------- per-frame ----------
  function setHead(h, { immediate = false, lock = true } = {}) {
    if (lock) mode = 'manual';
    target = clampHead({ ...neutral(), ...h });
    if (immediate) { eye = { ...target }; vel.x = vel.y = vel.z = 0; }
  }
  function setMode(m) {
    mode = m;
    if (m === 'pointer' || m === 'manual') target = neutral();
    emit();
  }

  const _e = new THREE.Vector3();
  function update(nowMs = performance.now()) {
    resize();
    const dt = lastT ? Math.min(0.1, (nowMs - lastT) / 1000) : 0; lastT = nowMs;
    if (mode === 'manual' && !dt) eye = { ...target };
    if (o.spring) {                                   // task 71: critically damped spring (heavy cinema head), opt-in so the other pages keep their easing
      const w = (mode === 'camera' ? o.spring * 1.25 : o.spring) * (o.reducedMotion ? 0.6 : 1);
      for (const a of ['x', 'y', 'z']) { const r = springStep(eye[a], vel[a], target[a], w, dt); eye[a] = r[0]; vel[a] = r[1]; }
    } else {
      const rate = (mode === 'camera' ? 16 : 9) * (o.reducedMotion ? 0.45 : 1);
      const k = dt ? 1 - Math.exp(-dt * rate) : 0;
      eye = { x: eye.x + (target.x - eye.x) * k, y: eye.y + (target.y - eye.y) * k, z: eye.z + (target.z - eye.z) * k };
    }
    const n = neutral();
    let e = clampHead({ x: n.x + (eye.x - n.x) * amp, y: n.y + (eye.y - n.y) * amp, z: n.z + (eye.z - n.z) * amp });
    if (o.headLimit) {                                // one safe-motion mapper for pointer, gyro and webcam (stage hero)
      const L = o.headLimit;
      e = { x: n.x + softLimit(e.x - n.x, L.x), y: n.y + softLimit(e.y - n.y, L.y), z: n.z + softLimit(e.z - n.z, L.z) };
    }
    const f = offAxisFrustum(e, W, H, o.near, o.far);
    camera.position.copy(_e.set(e.x, e.y, e.z - dollyT * o.dollyDepth));
    camera.quaternion.identity();                    // never rotate: the glass stays parallel to the back wall
    camera.updateMatrixWorld(true);
    camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, f.near, f.far);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.userData.eye = e; camera.userData.window = { W, H, z: -dollyT * o.dollyDepth };
    return camera;
  }
  function render(nowMs) { update(nowMs); renderer.render(scene, camera); }

  function state() {
    return { mode, eye: { ...(camera.userData.eye || eye) }, target: { ...target }, dolly: dollyT, window: { W, H },
      reducedMotion: o.reducedMotion, amp, ...st };
  }
  const on = f => { listeners.add(f); f(state()); return () => listeners.delete(f); };

  function dispose() {
    stopCamera('off'); disableGyro();
    removeEventListener('pointermove', onPointer); removeEventListener('pointerdown', onPointer);
    removeEventListener('pointerup', onPointerEnd); removeEventListener('pointercancel', onPointerEnd);
    removeEventListener('scroll', onScroll); removeEventListener('pagehide', onPageHide);
    listeners.clear();
  }

  const api = { camera, setHead, setMode, enableCamera, disableCamera, enableGyro, disableGyro, dolly, update, render, on, state, dispose,
    attachControls: el => attachControls(api, el),
    debug: { ingestFace, mpUrls: [MP_BUNDLE, MP_WASM, MP_MODEL] } };
  return api;
}

// Optional built-in controls: opt-in button with the privacy note, a steady (non-flashing)
// camera-on indicator, a stop button, and a tilt button on touch devices.
export function attachControls(api, parent) {
  if (!document.getElementById('sw-style')) {
    const s = document.createElement('style'); s.id = 'sw-style';
    s.textContent = `.sw{position:fixed;right:16px;bottom:16px;z-index:20;max-width:300px;font:12px/1.45 ui-monospace,Consolas,monospace;color:#ebe8e1;background:rgba(8,8,10,.78);border:1px solid rgba(235,232,225,.16);padding:12px;backdrop-filter:blur(6px)}
.sw button{font:inherit;letter-spacing:.08em;text-transform:uppercase;color:#ebe8e1;background:#111;border:1px solid rgba(235,232,225,.35);padding:7px 10px;margin:6px 6px 0 0;cursor:pointer}
.sw button:hover,.sw button:focus-visible{border-color:#ebe8e1;outline:none}
.sw button[hidden]{display:none}.sw p{margin:0;opacity:.72}
.sw-ind{display:none;align-items:center;gap:7px;margin-bottom:6px;color:#fff;letter-spacing:.1em}
.sw-ind i{width:9px;height:9px;border-radius:50%;background:#e3141f;box-shadow:0 0 8px #e3141f}
.sw[data-camera=on] .sw-ind,.sw[data-camera=loading] .sw-ind,.sw[data-camera=requesting] .sw-ind{display:flex}
.sw-status{margin-top:6px;opacity:.6;font-size:11px}
@media (max-width:600px){.sw{left:10px;right:10px;bottom:10px;max-width:none}}`;
    document.head.appendChild(s);
  }
  const box = document.createElement('div'); box.className = 'sw'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Window view controls');
  box.innerHTML = `<div class="sw-ind" data-w="indicator" role="status"><i aria-hidden="true"></i><span>CAMERA ON · ON-DEVICE</span></div>
<p data-w="note">Head tracking moves the view with your head. Your webcam is read on this device only: no video is recorded or sent, only a head position is used. Clicking downloads Google's MediaPipe face model.</p>
<button type="button" data-w="enable">Enable head tracking</button><button type="button" data-w="stop" hidden>Stop camera</button><button type="button" data-w="gyro" hidden>Use tilt</button>
<div class="sw-status" data-w="status" aria-live="polite"></div>`;
  (parent || document.body).appendChild(box);
  const $ = k => box.querySelector(`[data-w=${k}]`);
  $('enable').addEventListener('click', () => api.enableCamera());
  $('stop').addEventListener('click', () => api.disableCamera());
  $('gyro').addEventListener('click', () => api.enableGyro());
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  api.on(s => {
    box.dataset.camera = s.camera; box.dataset.mode = s.mode;
    const live = s.camera === 'on' || s.camera === 'loading' || s.camera === 'requesting';
    $('enable').hidden = live; $('stop').hidden = !live;
    $('gyro').hidden = !(touch && globalThis.DeviceOrientationEvent) || s.gyro === 'on';
    const words = { off: '', requesting: 'Waiting for camera permission…', loading: 'Loading face model…', on: s.face ? `Tracking · ${s.trackFps || '…'} fps` : 'No face found: neutral view',
      denied: s.message, error: 'Camera error: ' + s.message, unavailable: s.message };
    $('status').textContent = [`mode: ${s.mode}`, words[s.camera] || '', s.gyro === 'denied' ? 'Tilt permission denied' : ''].filter(Boolean).join(' · ');
  });
  return box;
}
