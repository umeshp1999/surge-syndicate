// SURGE DJ console stage for dj.html: baked dark surface, studio light, live LED spill, top/tilt camera.
// Needs an import map entry "three" -> assets/3d/three.module.min.js.
//
//   const stage = await createDJStage(canvas);
//   stage.console                 // dj_console.glb scene: drive controls by name (controls.json)
//   stage.setTilt(true); stage.setView('deck1'); stage.setGlow({d1Pads:[...], d2Pads:[...], screen:1});
//   stage.render()                // call from your rAF loop; returns true while the camera is moving
import * as THREE from 'three';
import {GLTFLoader} from '../3d/GLTFLoader.js';
import {fitCamera, glowLevels, FOV} from './stage-view-core.js';
import {createZoom, maxZoomFor, projectionShift} from './zoom-core.js';
import {applyPrint} from './print-material.js';

const BG = 0x07070a, RED = 0xe3141f, BLUE = 0x2458ff;
const ASSET = f => new URL('../3d/' + f, import.meta.url).href;

function studioEnvironment(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x050507);
  const panel = (w, h, color, power, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({side: THREE.DoubleSide}));
    m.material.color.set(color).multiplyScalar(power);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(3.2, 1.4, 0xfff4ea, 2.2, -0.6, 4, -1.4);   // soft key, high and slightly behind
  panel(5, 1.3, 0xdbe6ff, 1.2, 0.6, 2.8, 1.3);     // front fill (lights the tilted screen pod)
  panel(0.5, 3, BLUE, 3.0, -4, 1.1, -1.2);
  panel(0.5, 3, RED, 2.4, 4, 1.1, -1.2);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

function glowMaterial(map) {
  map.colorSpace = THREE.NoColorSpace;             // the spill map is added straight in display space
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: {map: {value: map}, levels: {value: new THREE.Vector3()},
      red: {value: new THREE.Vector3(0.62, 0.035, 0.06)}, blue: {value: new THREE.Vector3(0.08, 0.2, 0.62)}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform sampler2D map;uniform vec3 levels,red,blue;varying vec2 vUv;void main(){' +
      'vec3 k=texture2D(map,vUv).rgb*levels;gl_FragColor=vec4(red*(k.r+k.b)+blue*k.g,1.);}',
  });
}

export async function createDJStage(canvas, {loadConsole = true, maxDpr = 2} = {}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.5;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 1.3;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);

  const loader = new GLTFLoader();
  const [stageGltf, consoleGltf] = await Promise.all([
    loader.loadAsync(ASSET('dj_stage.glb')),
    loadConsole ? loader.loadAsync(ASSET('dj_console.glb')) : null,
  ]);
  let printInfo = null;
  const meshNamed = name => {
    let mesh;
    stageGltf.scene.getObjectByName(name).traverse(o => { if (o.isMesh) mesh = o; });
    return mesh;
  };
  const surface = meshNamed('stage_surface'), glow = meshNamed('stage_glow');
  const baked = surface.material.emissiveMap;
  baked.anisotropy = renderer.capabilities.getMaxAnisotropy();
  surface.material = new THREE.MeshBasicMaterial({map: baked, toneMapped: false});
  glow.material = glowMaterial(glow.material.emissiveMap);
  scene.add(stageGltf.scene);
  if (consoleGltf) {
    scene.add(consoleGltf.scene);
    // the print is a distance-field atlas + grain shader (print-material.js), not a picture: sharp at every zoom
    try { printInfo = await applyPrint(consoleGltf.scene, renderer); }
    catch (e) { console.error('print atlas unavailable, using the GLB pictures', e); }       // a GLB that still carries its pictures keeps working
    // faint backlight on the printed legends so 2 mm text stays readable from straight above (the shader lights the print itself)
    consoleGltf.scene.traverse(o => {
      const m = o.material;
      if (!m || !['plate_anodised', 'cap_print', 'front_logo'].includes(m.name)) return;
      m.emissive.set(0xffffff);
      if (m.name === 'front_logo' || !printInfo) m.emissiveMap = m.map;
      m.emissiveIntensity = 0.55;
      if (m.map) m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    });
  }

  const light = (color, power, x, y, z) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(x, y, z);
    scene.add(l);
  };
  light(0xfff1e6, 1.5, -0.3, 1.4, -0.4);
  light(BLUE, 0.9, -1.4, 0.35, -0.6);
  light(RED, 0.7, 1.4, 0.35, -0.6);
  // LEDs lighting the faceplate around the pad banks and the screen
  const pool = (color, x, z) => {
    const l = new THREE.PointLight(color, 0, 0.3, 2);
    l.position.set(x, 0.045, z);
    scene.add(l);
    return l;
  };
  const pools = {d1: pool(RED, -0.255, 0.165), screen: pool(BLUE, 0, -0.055), d2: pool(RED, 0.255, 0.165)};

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pose = {pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3()};
  const goal = {pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3()};
  let view = 'all', tilt = false, size = '', last = 0, moving = false, yaw = 0, pitch = 0, pxPerMm = 2;
  const zoom = createZoom();

  function aim(snap) {
    const c = fitCamera(view, camera.aspect, {tilt});
    goal.pos.fromArray(c.position);
    goal.target.fromArray(c.target);
    goal.up.fromArray(c.up);
    if (snap || still.matches) for (const k in pose) pose[k].copy(goal[k]);
    moving = true;
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio, maxDpr);
    if (!w || !h || size === `${w}x${h}x${dpr}`) return false;
    size = `${w}x${h}x${dpr}`;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    aim(true);
    return true;
  }

  function setGlow(state) {
    const lv = glowLevels(state);
    glow.material.uniforms.levels.value.set(lv.d1, lv.screen, lv.d2);
    pools.d1.intensity = 0.012 * lv.d1;
    pools.screen.intensity = 0.004 * lv.screen;
    pools.d2.intensity = 0.012 * lv.d2;
    return lv;
  }

  function render(now = performance.now()) {
    resize();
    const dt = Math.min(0.1, (now - last) / 1000), k = 1 - Math.exp(-dt * 9);
    last = now;
    if (moving) {
      for (const key in pose) pose[key].lerp(goal[key], k);
      if (pose.pos.distanceTo(goal.pos) < 1e-4) {
        for (const key in pose) pose[key].copy(goal[key]);
        moving = false;
      }
    }
    camera.position.copy(pose.pos);
    camera.up.copy(pose.up).normalize();
    if (yaw || pitch) {                          // explicit orbit mode only
      const off = camera.position.clone().sub(pose.target);
      const right = new THREE.Vector3(1, 0, 0);
      for (const v of [off, camera.up]) v.applyAxisAngle(right, pitch).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      camera.position.copy(pose.target).add(off);
    }
    camera.lookAt(pose.target);
    // zoom + pan window on top of the fitted view (projection only: the camera never moves, so ORBIT cannot enter the surface)
    camera.updateProjectionMatrix();
    pxPerMm = renderer.domElement.width / (2 * camera.position.distanceTo(pose.target) * Math.tan(FOV * Math.PI / 360) * camera.aspect * 1000);
    zoom.setMax(maxZoomFor({fitPxPerMm: pxPerMm}));
    const zooming = zoom.update(dt, still.matches);
    const {sx, sy, tx, ty} = projectionShift(zoom.cur), e = camera.projectionMatrix.elements;
    for (let c = 0; c < 4; c++) { e[c * 4] = sx * e[c * 4] + tx * e[c * 4 + 3]; e[c * 4 + 1] = sy * e[c * 4 + 1] + ty * e[c * 4 + 3]; }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    renderer.render(scene, camera);
    return moving || zooming;
  }

  resize();
  setGlow();
  return {
    scene, camera, renderer, console: consoleGltf && consoleGltf.scene, surface, glow, render, resize, setGlow,
    get tilt() { return tilt; }, get view() { return view; }, get moving() { return moving; },
    setTilt(on) { tilt = !!on; aim(false); },
    setView(name) { view = name; zoom.reset(); aim(false); },
    zoom, get print() { return printInfo; },
    get pxPerMm() { return pxPerMm; },
    setOrbit(y, p) { yaw = y; pitch = p; },
  };
}
