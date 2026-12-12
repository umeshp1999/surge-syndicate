import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO, SAFE, PAD, GLASS_PHOTO_M, softLimit, safeHead, windowGeometry, cardPlacement, coverFor, edgeExposure, layerFade, stepLimit, lightGains, BOB_PX, decodeInvGrid, buildMesh, zAt, pxShift, stretchPx, stretchFade } from './stage-core.js';
import { readFileSync } from 'node:fs';

const layers = JSON.parse(readFileSync(new URL('../stage/layers.json', import.meta.url))).layers;

test('window geometry reproduces the matched photo camera (fov and aspect)', () => {
  const g = windowGeometry(0.6);
  assert.ok(Math.abs(g.W / g.H - 16 / 9) < 1e-9);
  const hfov = 2 * Math.atan(g.W / 2 / g.eyeZ) * 180 / Math.PI;
  assert.ok(Math.abs(hfov - 65.53) < 0.05, 'hfov ' + hfov);     // 2*atan(800/1243.13) = the glTF stage_cam yfov 0.6946 rad at 16:9
});

test('a card at any depth projects to exactly the frame at the neutral eye (no pad)', () => {
  for (const d of [2.6, 7.5, 12, 30]) {
    const g = windowGeometry(0.6), c = cardPlacement(d, { pad: 1 });
    const frameW = g.W * (g.eyeZ - c.z) / g.eyeZ;                // frame width at the card plane
    assert.ok(Math.abs(c.width - frameW) < 1e-9, `depth ${d}`);
  }
});

test('safe mapper: any head, however far, stays inside the subtle envelope', () => {
  const far = safeHead({ x: 5, y: -5, z: 9 });
  assert.ok(Math.abs(far.x) <= SAFE.x && Math.abs(far.y) <= SAFE.y && Math.abs(far.z) <= SAFE.z);
  assert.ok(Math.abs(softLimit(0.001, 0.035) - 0.001) < 1e-6);   // identity near rest
  assert.equal(softLimit(0, 1), 0);
});

test('no card edge shows at the extreme head position for every layer, at 16:9, ultrawide and phone aspect', () => {
  for (const aspect of [16 / 9, 21 / 9, 1.25, 390 / 844]) {
    for (const l of layers) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const e = edgeExposure({ depthM: l.depth_m, ex: sx * SAFE.x, ey: sy * SAFE.y, aspect });
      assert.ok(e <= 0, `${l.layer} aspect ${aspect.toFixed(2)} exposes ${e.toFixed(3)}`);
    }
  }
});

test('without the pad the far layers WOULD tear (guards the PAD constant)', () => {
  const e = edgeExposure({ depthM: 30, ex: SAFE.x, ey: 0, pad: 1 });
  assert.ok(e > 0);   // SAFE is now 1.5 %-of-width subtle, so the far card pokes out only a hair without the pad
  assert.ok(PAD >= 1.1);
});

test('fly-in lean fades a thing once the eye reaches it; at rest nothing is faded (static camera)', () => {
  const g = windowGeometry(0.6);
  for (const d of [2.6, 4.2, 7.5, 12, 30]) assert.equal(layerFade(d, 0), 1, 'depth ' + d);
  const near = 2.6, reach = near * g.s - 0.08;                    // dolly at which the eye is at the thing (minus margin)
  assert.ok(layerFade(near, reach) < 1e-9);
  assert.ok(layerFade(near, reach - 0.1) > 0 && layerFade(near, reach - 0.1) < 1);
});

/* ---------------- whole-photo depth mesh ---------------- */
const meta = JSON.parse(readFileSync(new URL('../stage/depth/grid.json', import.meta.url)));
const u16 = new Uint16Array(readFileSync(new URL('../stage/depth/grid.bin', import.meta.url)).buffer.slice(0));
const inv = decodeInvGrid(u16, meta);

test('depth grid: size matches the meta, depths finite and in 2.3-40 m', () => {
  assert.equal(u16.length, meta.nx * meta.ny);
  let lo = 1e9, hi = 0; for (const v of inv) { assert.ok(Number.isFinite(v) && v > 0); lo = Math.min(lo, 1 / v); hi = Math.max(hi, 1 / v); }
  assert.ok(lo >= 2.29 && hi <= 40.01, `${lo} ${hi}`);
});

test('mesh: neutral eye reprojects every vertex to exactly its photo pixel (so the centre view IS the photo)', () => {
  const m = buildMesh(inv, meta, 1);
  for (const i of [0, 777, 12345, 60000, m.nxs * m.nys - 1, Math.floor(m.nxs * m.nys / 2)]) {
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = -m.pos[i * 3 + 2];
    const px = x / z * PHOTO.fpx + PHOTO.w / 2, py = PHOTO.h / 2 - y / z * PHOTO.fpx;
    assert.ok(Math.abs(px / PHOTO.w - m.uv[i * 2]) < 1e-5 && Math.abs(1 - py / PHOTO.h - m.uv[i * 2 + 1]) < 1e-5, 'vertex ' + i);
  }
});

test('mesh: one continuous grid, no cell dropped, covers the whole photo plus a pad; stride 2 keeps the extent', () => {
  for (const stride of [1, 2]) {
    const m = buildMesh(inv, meta, stride);
    assert.equal(m.idx.length, (m.nxs - 1) * (m.nys - 1) * 6);
    for (const t of m.idx) assert.ok(t < m.nxs * m.nys);
    let umin = 9, umax = -9, vmin = 9, vmax = -9; for (let i = 0; i < m.nxs * m.nys; i++) { umin = Math.min(umin, m.uv[i * 2]); umax = Math.max(umax, m.uv[i * 2]); vmin = Math.min(vmin, m.uv[i * 2 + 1]); vmax = Math.max(vmax, m.uv[i * 2 + 1]); }
    assert.ok(umin <= -0.05 && umax >= 1.05 && vmin <= -0.05 && vmax >= 1.05, `stride ${stride} extent ${umin} ${umax} ${vmin} ${vmax}`);
  }
});

test('parallax at the extreme eye is subtle (<= 1.5 % of the width) yet near and far move opposite ways (relief)', () => {
  const E = SAFE.x * 0.95;
  const far = pxShift(36, E), near = pxShift(2.3, E), dj = pxShift(8, E);
  assert.ok(Math.abs(far) <= 0.015 * PHOTO.w && Math.abs(near) <= 0.015 * PHOTO.w, `${far} ${near}`);
  assert.ok(far > 0 && near < 0, 'opposite directions');
  assert.ok(Math.abs(far - near) >= 25, 'visible relief ' + (far - near));
  assert.ok(Math.abs(dj) < Math.abs(far), 'the DJ plane barely moves');
  assert.equal(pxShift(GLASS_PHOTO_M, E), 0);
});

test('stretch fade: solid at rest, gone for a head-over-wall jump at the extreme eye', () => {
  assert.equal(stretchFade(stretchPx(0.357, 0)), 1);
  assert.ok(stretchFade(stretchPx(0.357, SAFE.x)) < 0.01);
  assert.ok(stretchFade(stretchPx(0.004, SAFE.x)) > 0.99);       // smooth surface: never fades
});

test('zAt interpolates the lattice and returns metres', () => {
  const z = zAt(inv, meta, 800, 450);
  assert.ok(z > 2.3 && z < 40);
  assert.ok(Math.abs(zAt(inv, meta, -50, -50) - zAt(inv, meta, 0, 0)) < 3, 'pad replicates the edge depth');
});

test('cover factor: 16:9 is 1, portrait phones scale up', () => {
  assert.equal(coverFor(16 / 9), 1);
  assert.equal(coverFor(21 / 9), 1);
  assert.ok(coverFor(390 / 844) > 3.5);
});

test('light gains are small and bounded; still/calm = exactly 1 (no flash, no full-frame red)', () => {
  const still = lightGains(1, true);
  assert.deepEqual(still, { bars: 1, beams: 1, wash: 1, sign: 1 });
  const hot = lightGains(1, false);
  assert.ok(hot.wash <= 1.1 + 1e-9, 'whole-frame wash changes at most 10 %');
  assert.ok(hot.bars <= 2 && hot.beams <= 1.5 && hot.sign <= 1.4);
});

test('step limiter caps per-frame light movement', () => {
  assert.equal(stepLimit(1, 2, 0.1), 1.1);
  assert.equal(stepLimit(1, 0, 0.1), 0.9);
  assert.equal(stepLimit(1, 1.05, 0.1), 1.05);
});

test('crowd bob stays within 1-3 px equivalents', () => {
  for (const [k, v] of Object.entries(BOB_PX)) assert.ok(v > 0 && v <= 3, k);
  assert.equal(PHOTO.w, 1600);
});
