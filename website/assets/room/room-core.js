// DOM-free logic for the product drop rooms (task 26). Tested by room-core.test.mjs.
// A room = dark alcove + the product GLB under the shared studio HDRI + its own accent light.

// id -> GLB. Ids match assets/r/card/<id>_NNN.webp (the fallback frames) and shop.html products.
const GLB = {
  thorn: 'tank.glb',   // eye tank: no baked print texture yet, so it keeps the Cycles frames (see test)
  ring: 'jewel_ring.glb', chain: 'jewel_chain.glb', cuff: 'jewel_cuff.glb', pendant: 'jewel_pendant.glb',
  cap: 'cap_thorn.glb', sock: 'sock_cage.glb', belt_harness: 'belt_harness.glb', belt_chain: 'belt_chain.glb',
  tee_eye: 'shirt_baked.glb', hoodie_raw: 'hoodie_raw.glb', cargo_cage: 'cargo_cage.glb',
  gear_balaclava: 'gear_balaclava.glb', gear_visor: 'gear_visor.glb', gear_gloves: 'gear_gloves.glb',
  gear_chest_rig: 'gear_chest_rig.glb', gear_harness: 'gear_harness.glb', gear_boots: 'gear_boots.glb',
  gear_earplug: 'gear_earplug.glb',
};
const FIXED_ACCENT = { thorn: '#3a6bff' };   // the brand's blue key light for the real tank
const SKIN = { thorn: 'tank' };               // GLBs that need their print textures applied in room.js

// Brand palette only (CLAUDE.md): blood red, steel, bone white and the blue key. Rooms differ by mixing these.
const ACCENTS = ['#e3141f', '#9db4cc', '#ebe8e1', '#3a6bff', '#b8101a', '#c8d2dc', '#5f86ff', '#ff4a52'];

export const ROOM_IDS = Object.keys(GLB);
export const ROOMS = {};
ROOM_IDS.forEach((id, i) => {
  ROOMS[id] = { id, index: i, skin: SKIN[id] || null, glb: 'assets/3d/' + GLB[id], accent: FIXED_ACCENT[id] || ACCENTS[i % ACCENTS.length],
    hdr: 'assets/3d/surge_studio.hdr' };
});

// The stock line under a product title. Concepts are not in production, so they never carry a count.
export function stockLine(p) {
  if (p.concept) return 'Concept, not in production';
  if (p.locked) return `Members only · ${p.left} of ${p.of} left`;
  return `${p.left} of ${p.of} left · numbered`;
}

const rings = { S: 3, M: 5, L: 4 }, one = { 'One size': 12 };
// Concept products (cyber-surrealism). Prices and stock are placeholders; the page says so.
export const CONCEPTS = [
  { id: 'ring', n: 'C1', name: 'Thorn Ring', cap: 'CONCEPT', price: 4200, pills: ['Molten chrome', 'Concept'], sizes: rings,
    desc: 'A band that grows its own thorns. Molten chrome, cast as one piece. A concept: not in production.',
    spec: [['Material', 'Chrome-plated brass (concept)'], ['Status', 'Concept · placeholder price'], ['Idea', 'Numbered edition, if made']] },
  { id: 'chain', n: 'C2', name: 'Cage-Link Chain', cap: 'CONCEPT', price: 6800, pills: ['Molten chrome', 'Concept'], sizes: one,
    desc: 'Forty-four caged links on one strand. Worn over a black tank, it catches the booth lights.',
    spec: [['Material', 'Chrome-plated steel (concept)'], ['Length', '50 cm'], ['Status', 'Concept · placeholder price']] },
  { id: 'cuff', n: 'C3', name: 'Ear Cuff', cap: 'CONCEPT', price: 2600, pills: ['Chrome', 'Concept'], sizes: one,
    desc: 'A thorn that wraps the ear instead of piercing it. No piercing needed.',
    spec: [['Material', 'Chrome-plated brass (concept)'], ['Fit', 'Clip, adjustable'], ['Status', 'Concept · placeholder price']] },
  { id: 'pendant', n: 'C4', name: 'Numbered Pendant', cap: 'CONCEPT', price: 5400, pills: ['Chrome', 'Engraved', 'Concept'], sizes: one,
    desc: 'Your number, engraved. 001 to 033, never repeated. Comes with a provenance page.',
    spec: [['Material', 'Chrome-plated brass (concept)'], ['Engraving', 'Piece number'], ['Status', 'Concept · placeholder price']] },
  { id: 'cap', n: 'C5', name: 'Thorn Cap', cap: 'CONCEPT', price: 2200, pills: ['Black twill', 'Concept'], sizes: { 'One size': 30 },
    desc: 'Black on black, thorn embroidery wrapped round the crown.',
    spec: [['Fabric', 'Black cotton twill (concept)'], ['Embroidery', 'Silver thread'], ['Status', 'Concept · placeholder price']] },
  { id: 'sock', n: 'C6', name: 'Cage Sock', cap: 'CONCEPT', price: 900, pills: ['Knit cage', 'Concept'], sizes: { 'One size': 40 },
    desc: 'A caged knit up the calf, for boots that stay on all night.',
    spec: [['Fabric', 'Cotton-nylon knit (concept)'], ['Fit', 'Crew height'], ['Status', 'Concept · placeholder price']] },
  { id: 'belt_harness', n: 'C7', name: 'Harness Belt', cap: 'CONCEPT', price: 7400, pills: ['Leather', 'Concept'], sizes: { S: 2, M: 3, L: 2 },
    desc: 'A leather harness belt with a barrel-cage slider. Built to carry weight.',
    spec: [['Material', 'Black leather, steel hardware (concept)'], ['Width', '30 mm'], ['Status', 'Concept · placeholder price']] },
  { id: 'gear_visor', n: 'C8', name: 'Shield Visor', cap: 'CONCEPT', price: 3600, pills: ['Techno gear', 'Concept'], sizes: one,
    desc: 'A wraparound shield visor for the floor. Avatar gear first, a real piece if you want it.',
    spec: [['Material', 'Tinted polycarbonate (concept)'], ['Status', 'Concept · placeholder price']] },
];
// card zoom: how much the Cycles frame is enlarged inside its square card (pieces are small in their frames)
const CARD_ZOOM = { ring: 1.12, chain: 1.0, cuff: 1.12, pendant: 1.15, cap: 1.2, sock: 1.15, belt_harness: 1.1, gear_visor: 1.1 };
for (const c of CONCEPTS) { c.frames = 24; c.start = 0; c.concept = true; c.zoom = CARD_ZOOM[c.id] || 1; }

export const VIEWS = { front: 0, side: 90, back: 180 };

export function roomMode({ hasModel, width, coarse, webgl, saveData }) {
  return hasModel && webgl && !coarse && !saveData && width >= 1000 ? '3d' : 'frames';
}

const wrap180 = (d) => { d = ((d % 360) + 360) % 360; return d > 180 ? d - 360 : d; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createOrbit({ reduce = false } = {}) {
  const o = {
    yaw: 0, pitch: 8, zoom: 1, calm: false, reduce,
    ty: 0, tp: 8, tz: 1, idle: 0, pinned: false,
    // short way round from where the product is now (visible yaw, not the drag target)
    setView(name) { this.ty = this.yaw + wrap180(VIEWS[name] - this.yaw); this.pinned = true; this.idle = 0; if (reduce) { this.yaw = this.ty; } },
    drag(dx, dy, w) { this.ty += dx * 360 / w; this.tp = clamp(this.tp + dy * 90 / w, -20, 35); this.idle = 0; this.pinned = false; },
    zoomBy(f) { this.tz = clamp(this.tz * f, 0.8, 1.9); },
    step(dt) {
      this.idle += dt;
      if (!reduce && !this.calm && !this.pinned && this.idle > 2) this.ty += 14 * dt;   // slow turn after a pause
      if (reduce) { this.yaw = this.ty; this.pitch = this.tp; this.zoom = this.tz; return; }
      const k = 1 - Math.exp(-9 * dt);
      this.yaw += (this.ty - this.yaw) * k; this.pitch += (this.tp - this.pitch) * k; this.zoom += (this.tz - this.zoom) * k;
    },
  };
  return o;
}

// Camera distance so the product (bounding box `size`, any yaw) stays inside `fill` of the stage.
export function frameDistance(size, fovDeg, aspect, fill) {
  const t = Math.tan((fovDeg / 2) * Math.PI / 180), R = Math.hypot(size.x, size.z) / 2;
  return R + Math.max(R / (t * aspect * fill), (size.y / 2) / (t * fill));
}

// Fit from the real vertices (flat xyz array, centred on the pivot). The piece turns about Y, then is tilted by the camera pitch.
// Returns the camera distance at which the widest/tallest view over a full turn spans `fill` of the stage half-size.
const yawSteps = Array.from({ length: 24 }, (_, i) => i * 15 * Math.PI / 180);
function eachView(pts, pitchDeg, fn) {
  const p = pitchDeg * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p);
  for (const yaw of yawSteps) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i] * cy + pts[i + 2] * sy, z1 = -pts[i] * sy + pts[i + 2] * cy;
      fn(x, pts[i + 1] * cp - z1 * sp, pts[i + 1] * sp + z1 * cp);
    }
  }
}
export function fitDistance(pts, fovDeg, aspect, fill, pitchDeg = 0) {
  const t = Math.tan((fovDeg / 2) * Math.PI / 180); let d = 0;
  eachView(pts, pitchDeg, (x, y, z) => { d = Math.max(d, z + Math.abs(x) / (fill * t * aspect), z + Math.abs(y) / (fill * t)); });
  return d;
}
// Share of the stage half-width/height the piece covers at distance d (worst yaw). Used to prove the framing.
export function extentFill(pts, fovDeg, aspect, d, pitchDeg = 0) {
  const t = Math.tan((fovDeg / 2) * Math.PI / 180); let f = 0;
  eachView(pts, pitchDeg, (x, y, z) => { f = Math.max(f, Math.abs(x) / ((d - z) * t * aspect), Math.abs(y) / ((d - z) * t)); });
  return f;
}

// Short ambience per room (only played when the shop's sound is on). Pure data, rendered in room.js.
export function soundRecipe(id) {
  const i = ROOMS[id].index;
  return { dur: 1.6 + (i % 5) * 0.3, gain: 0.06 + (i % 3) * 0.015, tones: [60 + i * 17, 180 + i * 23] };
}
