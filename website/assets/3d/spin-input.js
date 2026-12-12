// Swipe / drag-to-spin input with inertia for the hero tank (no DOM, unit-tested in _swarm/task-12).
// One pointer drags: a full element-width drag = one full turn. Release with speed and it coasts,
// slowing to a stop. A second pointer (pinch) cancels the spin and adds no rotation. pointercancel
// (the browser took the gesture for vertical page scroll) stops without a fling. — w2 (Claude Sonnet)
export class SpinInput {
  constructor(width, { friction = 3.5, maxSpeed = 12, window = 100, stale = 80 } = {}) {
    this.width = width;            // () => element width in px
    this.friction = friction;      // 1/s exponential decay of the coast speed
    this.maxSpeed = maxSpeed;      // rad/s cap on a fling
    this.win = window;             // ms of recent samples used for the release speed
    this.stale = stale;            // ms: a finger held still this long before release = no fling
    this.yaw = 0; this.vel = 0;
    this.ptrs = new Set(); this.id = null; this.multi = false; this.samples = [];
  }
  get dragging() { return this.id !== null; }
  get coasting() { return this.vel !== 0; }
  down(id, x, t) {
    this.ptrs.add(id); this.vel = 0;
    if (this.ptrs.size > 1) { this.id = null; this.multi = true; this.samples = []; return; }
    this.multi = false; this.id = id; this.x0 = x; this.y0 = this.yaw; this.samples = [[t, x]];
  }
  move(id, x, t) {
    if (id !== this.id) return;
    this.yaw = this.y0 + (x - this.x0) / Math.max(1, this.width()) * Math.PI * 2;
    this.samples.push([t, x]);
    while (this.samples.length > 2 && t - this.samples[0][0] > this.win) this.samples.shift();
  }
  up(id, t) {
    this.ptrs.delete(id);
    if (id !== this.id) return;
    this.id = null;
    const s = this.samples, last = s[s.length - 1];
    let first = s[0];
    for (const p of s) if (last[0] - p[0] <= this.win) { first = p; break; }
    const dt = (last[0] - first[0]) / 1000;
    if (this.multi || dt <= 0 || t - last[0] > this.stale) { this.vel = 0; return; }
    const v = (last[1] - first[1]) / Math.max(1, this.width()) * Math.PI * 2 / dt;
    this.vel = Math.max(-this.maxSpeed, Math.min(this.maxSpeed, v));
  }
  cancel(id) { this.ptrs.delete(id); if (id === this.id) this.id = null; this.vel = 0; }
  step(dt) {
    if (!this.vel || this.dragging) return;
    // integrate v·e^(−k t) exactly over dt so the coast is frame-rate independent
    const k = this.friction, d = Math.exp(-k * dt);
    this.yaw += this.vel * (1 - d) / k; this.vel *= d;
    if (Math.abs(this.vel) < 0.02) this.vel = 0;
  }
  nudge(r) { this.vel = 0; this.yaw += r; }
  snap() { this.vel = 0; this.yaw = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2; }
}
