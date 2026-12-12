import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {VIEWS, SURFACE_Y, FOV, TILT_DEG, viewCorners, fitCamera, project, glowLevels} from './stage-view-core.js';

const controls = JSON.parse(fs.readFileSync(new URL('../3d/controls.json', import.meta.url))).controls;
const ASPECTS = {desktop: 1440 / 900, wide: 2560 / 1080, square: 1, phone: 390 / 844, phoneLand: 844 / 390};
const sub = (a, b) => a.map((v, i) => v - b[i]);
const len = a => Math.hypot(...a);

// independent check of where a point lands: a plain look-at projection, not the core's own maths
function ndc(p, cam, aspect) {
  const f = sub(cam.target, cam.position).map(v => v / len(sub(cam.target, cam.position)));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const r = cross(f, cam.up), rn = r.map(v => v / len(r)), u = cross(rn, f);
  const q = sub(p, cam.position), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const z = dot(q, f), t = Math.tan(cam.fov * Math.PI / 360);
  return [dot(q, rn) / (z * t * aspect), dot(q, u) / (z * t)];
}

test('top view looks straight down with the back of the console at the top of the screen', () => {
  const cam = fitCamera('all', ASPECTS.desktop);
  assert.ok(Math.abs(cam.position[0] - cam.target[0]) < 1e-9);
  assert.ok(Math.abs(cam.position[2] - cam.target[2]) < 1e-9);
  assert.ok(cam.position[1] > cam.target[1]);
  assert.deepEqual(cam.up.map(v => Math.round(v * 1e6) / 1e6 + 0), [0, 0, -1]);
  assert.ok(cam.fov <= 20, 'long lens = near orthographic');
  assert.equal(cam.fov, FOV);
});

test('every view fits tightly and centred at every aspect, top and tilted', () => {
  for (const view of Object.keys(VIEWS)) for (const [name, aspect] of Object.entries(ASPECTS)) for (const tilt of [false, true]) {
    const cam = fitCamera(view, aspect, {tilt, margin: 0.04});
    const pts = viewCorners(view).map(p => ndc(p, cam, aspect));
    for (const axis of [0, 1]) {
      const vals = pts.map(p => p[axis]);
      assert.ok(Math.max(...vals) <= 0.961 && Math.min(...vals) >= -0.961, `${view} ${name} tilt=${tilt} axis ${axis} leaves frame`);
      assert.ok(Math.abs(Math.max(...vals) + Math.min(...vals)) < 0.02, `${view} ${name} tilt=${tilt} axis ${axis} off centre`);
    }
    assert.ok(Math.max(...pts.flat().map(Math.abs)) > 0.955, `${view} ${name} tilt=${tilt} too far away`);
  }
});

test('project() agrees with an independent look-at projection', () => {
  const cam = fitCamera('deck1', 1.6, {tilt: true});
  const p = [-0.2, 0.01, 0.1];
  const a = project(p, cam, 1.6), b = ndc(p, cam, 1.6);
  assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9);
});

test('tilt leans toward the DJ side by TILT_DEG', () => {
  const cam = fitCamera('all', 1.6, {tilt: true});
  const d = sub(cam.position, cam.target);
  assert.ok(d[2] > 0, 'camera on the DJ side');
  assert.ok(Math.abs(Math.atan2(d[2], d[1]) * 180 / Math.PI - TILT_DEG) < 1e-6);
});

const topPanel = controls.filter(c => !c.name.startsWith('rear_') && c.pos_mm[2] > -20);
const world = c => [c.pos_mm[0] / 1000, c.pos_mm[2] / 1000, -c.pos_mm[1] / 1000];

test('every top-panel control is on screen in the full view', () => {
  assert.ok(topPanel.length > 140);
  for (const aspect of Object.values(ASPECTS)) {
    const cam = fitCamera('all', aspect);
    for (const c of topPanel) assert.ok(project(world(c), cam, aspect).every(v => Math.abs(v) < 1), c.name);
  }
});

test('the zone views together reach every top-panel control', () => {
  const zones = ['deck1', 'mixer', 'deck2', 'screen'];
  const missed = topPanel.filter(c => !zones.some(z => {
    const cam = fitCamera(z, ASPECTS.phone);
    return project(world(c), cam, ASPECTS.phone).every(v => Math.abs(v) < 1);
  }));
  assert.deepEqual(missed.map(c => c.name), []);
});

test('surface sits under the console feet', () => {
  assert.ok(Math.abs(SURFACE_Y - -0.077) < 1e-6);
});

test('LED spill levels are idle-low, rise with lit pads and stay within 0..1', () => {
  const idle = glowLevels();
  const lit = glowLevels({d1Pads: [1, 1, 1, 1, 1, 1, 1, 1], d2Pads: [0, 0, 0, 0, 0, 0, 0, 0], screen: 1});
  assert.ok(idle.d1 > 0 && idle.d1 < 0.5);
  assert.ok(lit.d1 > idle.d1);
  assert.equal(lit.d2, idle.d2);
  const wild = glowLevels({d1Pads: [9, 9], screen: -3});
  for (const v of Object.values(wild)) assert.ok(v >= 0 && v <= 1);
});

test('dj_stage.glb: a surface and a spill plane under the console, textured, well under 12 MB', () => {
  const b = fs.readFileSync(new URL('../3d/dj_stage.glb', import.meta.url));
  assert.ok(b.length < 12e6);
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  assert.deepEqual(j.nodes.map(n => n.name).sort(), ['stage_glow', 'stage_surface']);
  for (const m of j.materials) assert.ok(m.emissiveTexture, m.name);
  const y = j.meshes.map(m => j.accessors[m.primitives[0].attributes.POSITION].min[1]);
  assert.ok(y.every(v => Math.abs(v - SURFACE_Y) < 0.001), String(y));
});
