// SURGE 3D garment viewer.
// A real glTF tee (open-source placeholder mesh) with the actual SURGE x BAVA prints
// projected onto it as decals, a shader-trimmed sleeveless cut, drag-to-turn and
// screen-projected anchor points for UI callouts.
import * as THREE from './three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
import { DecalGeometry } from './DecalGeometry.js';
import { RoomEnvironment } from './RoomEnvironment.js';

const BASE = new URL('./', import.meta.url).href;
export const ASSET = (f) => new URL('../' + f, BASE).href;
let gltfPromise = null;
const loadShirt = () => (gltfPromise ||= new GLTFLoader().loadAsync(BASE + 'shirt_baked.glb'));
const texCache = new Map();
const loadTex = (src) => {
  if (src instanceof HTMLCanvasElement) { const t = new THREE.CanvasTexture(src); return Promise.resolve(t); }
  if (!texCache.has(src)) texCache.set(src, new THREE.TextureLoader().loadAsync(src));
  return texCache.get(src);
};

export async function mountTee(canvas, opts = {}) {
  const o = Object.assign({
    color: '#151517', sleeveless: true, prints: [], autoRotate: true, spin: 'full',
    zoom: 1, yaw: 0.3, rim: '#a50f17', key: 3.3, anchors: [], onFrame: null, interactive: true,
  }, opts);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  const camZ = 1.9 / o.zoom;
  camera.position.set(0, 0.02, camZ);

  // Club lighting: warm-white key, blood-red rims from behind, low steel fill.
  const key = new THREE.DirectionalLight('#f1ede6', o.key); key.position.set(0.8, 1.2, 1.4); scene.add(key);
  const rimL = new THREE.DirectionalLight(o.rim, 6); rimL.position.set(-1.4, 0.4, -1.2); scene.add(rimL);
  const rimR = new THREE.DirectionalLight(o.rim, 3.5); rimR.position.set(1.5, -0.2, -1); scene.add(rimR);
  scene.add(new THREE.HemisphereLight('#9aa0a6', '#000000', 0.5));

  const gltf = await loadShirt();
  const pivot = new THREE.Group(); scene.add(pivot);
  const mesh = gltf.scene.getObjectByProperty('type', 'Mesh').clone();
  const base = mesh.material.clone();
  base.color = new THREE.Color(o.color);
  base.roughness = 0.92; base.metalness = 0;
  base.side = THREE.DoubleSide;
  const cut = { value: o.sleeveless ? 1 : 0 };
  base.onBeforeCompile = (sh) => {
    sh.uniforms.uCut = cut;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nuniform float uCut;')
      .replace('void main() {', `void main() {
        if (uCut > 0.5) {
          // Raw-cut armhole: trim the sleeves just outside the body seam.
          float lim = mix(0.160, 0.172, smoothstep(0.15, 0.24, vObj.y));
          if (abs(vObj.x) > lim && vObj.y > -0.06) discard;
        }`);
  };
  base.customProgramCacheKey = () => 'surge-tee';
  mesh.material = base;
  pivot.add(mesh);

  const c = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
  mesh.position.sub(c);
  mesh.updateMatrixWorld(true);

  // Prints: projected decals, front or back.
  for (const p of o.prints) {
    const tex = await loadTex(p.src);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const img = tex.image;
    const w = p.w ?? 0.37, h = w / (img.width / img.height);
    const back = p.side === 'back';
    const dm = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, alphaTest: 0.06, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4,
      metalness: p.metal ?? 0.85, roughness: p.rough ?? 0.32,
      color: p.tint ?? '#d9dde2', envMapIntensity: 1.6,
    });
    const g = new DecalGeometry(mesh,
      new THREE.Vector3(p.x ?? 0, p.y ?? 0.06, back ? -0.2 : 0.2),
      new THREE.Euler(0, back ? Math.PI : 0, 0),
      new THREE.Vector3(w, h, 0.5));
    pivot.add(new THREE.Mesh(g, dm));
  }

  // Interaction: drag to turn, idle motion.
  let yaw = o.yaw, vel = 0, drag = false, lastX = 0, idle = 9, t = 0;
  if (o.interactive) {
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', (e) => { drag = true; lastX = e.clientX; canvas.setPointerCapture(e.pointerId); canvas.classList.add('is-drag'); });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - lastX; lastX = e.clientX; vel = dx * 0.009; yaw += vel; idle = 0; });
    const end = () => { drag = false; canvas.classList.remove('is-drag'); };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { yaw -= 0.35; idle = 0; e.preventDefault(); }
      if (e.key === 'ArrowRight') { yaw += 0.35; idle = 0; e.preventDefault(); }
    });
  }

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    // Keep the whole garment in frame on narrow canvases.
    camera.position.z = camZ * Math.max(1, 0.78 / camera.aspect);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas); resize();

  let visible = true;
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { rootMargin: '100px' }).observe(canvas);

  const anchors = o.anchors.map((a) => ({ id: a.id, p: new THREE.Vector3(...a.p), n: new THREE.Vector3(...(a.n || [0, 0, 1])) }));
  const tmp = new THREE.Vector3(), tn = new THREE.Vector3(), camDir = new THREE.Vector3();
  const project = () => {
    const r = canvas.getBoundingClientRect();
    return anchors.map((a) => {
      tmp.copy(a.p).applyMatrix4(pivot.matrixWorld);
      tn.copy(a.n).transformDirection(pivot.matrixWorld);
      camDir.copy(camera.position).sub(tmp).normalize();
      const facing = tn.dot(camDir);
      tmp.project(camera);
      return { id: a.id, x: (tmp.x * 0.5 + 0.5) * r.width, y: (-tmp.y * 0.5 + 0.5) * r.height, facing };
    });
  };

  const clock = new THREE.Clock();
  const api = {
    pivot, renderer,
    setYaw: (v) => { yaw = v; idle = 0; },
    getYaw: () => yaw,
    setSleeveless: (v) => { cut.value = v ? 1 : 0; },
  };
  const loop = () => {
    requestAnimationFrame(loop);
    if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05); t += dt; idle += dt;
    if (!drag) {
      vel *= 0.93; yaw += vel;
      if (o.autoRotate && !reduce && idle > 2.5) {
        if (o.spin === 'full') yaw += dt * 0.32;
        else yaw += (o.yaw + Math.sin(t * 0.35) * 0.55 - yaw) * Math.min(1, dt * 0.8); // sway
      }
    }
    pivot.rotation.set(reduce ? 0 : Math.sin(t * 0.6) * 0.02, yaw, 0);
    pivot.position.y = reduce ? 0 : Math.sin(t * 0.8) * 0.005;
    pivot.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (o.onFrame) o.onFrame(project());
  };
  loop();
  return api;
}
