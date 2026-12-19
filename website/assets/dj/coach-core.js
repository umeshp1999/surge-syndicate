// SURGE DJ live coach: turns mix-rules.js findings into ONE tip at a time. No DOM, no audio (node --test).
// Optional: on by default in LEARN with the simple console, off otherwise, never in PROFESSIONAL mode.
import { RULES, audibility } from './mix-rules.js';
export { RULES, audibility };

export const COACH_KEY = 'surge-dj-coach';
export const TIMING = { resolveAfter: 1.5, maxShow: 20, gap: 4, cooldownResolved: 30, cooldownExpired: 60, cooldownDismissed: 120 };
const PRIORITY = ['clip', 'ending', 'bass-clash', 'drift', 'xf-stuck'];

export function createCoach({ store, mode = 'learn', simple = true } = {}) {
  let enabled = (() => { const v = store?.getItem(COACH_KEY); return v === '1' ? true : v === '0' ? false : null; })();
  const mems = {}, since = {}, cooldown = {};
  let cur = null, gapUntil = -Infinity;
  const rules = PRIORITY.map((id) => RULES.find((r) => r.id === id));
  const self = {
    get available() { return mode !== 'pro'; },
    get enabled() { return enabled ?? (mode === 'learn' && simple); },
    get active() { return this.available && this.enabled; },
    get tip() { return cur && { id: cur.id, text: cur.text, ctl: cur.ctl }; },
    setEnabled(on) { enabled = !!on; store?.setItem(COACH_KEY, on ? '1' : '0'); if (!self.active) cur = null; },
    setMode(m) { mode = m; if (!self.active) cur = null; },
    setSimple(v) { simple = !!v; if (!self.active) cur = null; },
    /** The player closed the tip: the same rule stays quiet for a while. */
    dismiss(t) { if (!cur) return; cooldown[cur.id] = (cur.lastT ?? t ?? 0) + TIMING.cooldownDismissed; gapUntil = (cur.lastT ?? t ?? 0) + TIMING.gap; cur = null; },
    /** state -> the tip to show now ({id, text, ctl}) or null */
    feed(s) {
      if (!self.active) { cur = null; return null; }
      const t = s.t;
      for (const r of rules) {
        const on = r.test(s, (mems[r.id] ||= {}));
        if (on) since[r.id] ??= t; else since[r.id] = null;
      }
      if (cur) {
        cur.lastT = t;
        const r = RULES.find((x) => x.id === cur.id);
        if (since[cur.id] !== null) cur.lastTrue = t;
        if (since[cur.id] === null && t - cur.lastTrue >= TIMING.resolveAfter) { cooldown[cur.id] = t + TIMING.cooldownResolved; gapUntil = t + TIMING.gap; cur = null; }
        else if (t - cur.shownAt >= TIMING.maxShow) { cooldown[cur.id] = t + TIMING.cooldownExpired; gapUntil = t + TIMING.gap; cur = null; }
        else if (r && since[cur.id] !== null) cur.ctl = r.ctl(s);
      }
      if (!cur && t >= gapUntil) {
        const r = rules.find((x) => since[x.id] !== null && t - since[x.id] >= x.hold && t >= (cooldown[x.id] ?? -Infinity));
        if (r) cur = { id: r.id, text: r.tip(s), ctl: r.ctl(s), shownAt: t, lastTrue: t, lastT: t };
      }
      return cur && { id: cur.id, text: cur.text, ctl: cur.ctl };
    },
  };
  return self;
}
