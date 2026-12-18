"""Legend layout for the console top plate (task 75, attempt 5).

A label is a dict: s (text), alts (shorter texts to try), cx, cy (mm, y up), size (design size in mm), anchor 'mm' | 'lm' | 'rm',
tier (1 = primary name, 2 = secondary range / SHIFT legend), inside (a button cap rect the text must stay in, or None),
optional min_size and max_nudge. `measure(label, size, text)` returns the INK box (mm) the text would cover, stroke included.

fit() gives every label the biggest size, at (or near) its home, at which its ink box touches no obstacle (control, rule line,
logo) and no label placed before it. Primary labels are placed first. A secondary label that finds no room is dropped
(placed = False: it stays available as a hover label); a primary one that finds none is reported by failed().
Rects are (x0, y0, x1, y1).
"""
import math


def hits(a, b, pad, pady=None):
    pady = pad if pady is None else pady
    return a[0] < b[2] + pad and b[0] < a[2] + pad and a[1] < b[3] + pady and b[1] < a[3] + pady


class _Grid:
    def __init__(self, items=(), cell=8.0):
        self.cell, self.cells = cell, {}
        for r in items:
            self.add(r)

    def _span(self, r, pad):
        c = self.cell
        return range(int(math.floor((r[0] - pad) / c)), int(math.floor((r[2] + pad) / c)) + 1), \
            range(int(math.floor((r[1] - pad) / c)), int(math.floor((r[3] + pad) / c)) + 1)

    def add(self, r):
        xs, ys = self._span(r, 0)
        for i in xs:
            for j in ys:
                self.cells.setdefault((i, j), []).append(r)

    def clash(self, r, pad):
        xs, ys = self._span(r, pad)
        for i in xs:
            for j in ys:
                for o in self.cells.get((i, j), ()):
                    if hits(r, o, pad):
                        return True
        return False


def _inside(r, cap):
    return r[0] >= cap[0] and r[1] >= cap[1] and r[2] <= cap[2] and r[3] <= cap[3]


def _offsets(max_nudge, step=0.5):
    out = [(0.0, 0.0)]
    n = int(max_nudge / step)
    cand = [(i * step, j * step) for i in range(-n, n + 1) for j in range(-n, n + 1) if (i or j)]
    out += sorted((c for c in cand if math.hypot(*c) <= max_nudge + 1e-9), key=lambda c: (math.hypot(*c), abs(c[0])))
    return out


def fit(labels, obstacles, measure, max_size=3.0, pad=0.2, gap=0.25, step=0.1, grow_cap=3.2):
    solid = _Grid(obstacles)
    placed = _Grid()
    order = sorted(range(len(labels)), key=lambda i: (labels[i].get('inside') is None, labels[i].get('tier', 1), i))
    for i in order:
        a = labels[i]
        tier = a.get('tier', 1)
        design = a['size']
        lo = a.get('min_size', 1.6 if tier == 1 else 1.2)
        hi = max(lo, min(max_size, design * grow_cap))
        cap = a.get('inside')
        nudge = 0.0 if cap else a.get('max_nudge', 2.0 if tier == 1 else 1.2)
        home = (a['cx'], a['cy'], a['s'])
        best = None                                     # (score, size, dx, dy, text)
        for ti, s in enumerate([a['s']] + list(a.get('alts', []))):
            for dx, dy in _offsets(nudge):
                dist = math.hypot(dx, dy)
                if best and hi - 0.45 * dist - 0.5 * ti <= best[0]:
                    continue
                trial = dict(a, cx=home[0] + dx, cy=home[1] + dy)
                size = hi
                while size >= lo - 1e-9:
                    r = measure(trial, size, s)
                    ok = _inside(r, cap) if cap else not solid.clash(r, pad)
                    if ok and not placed.clash(r, gap):
                        score = size - 0.45 * dist - 0.5 * ti
                        if not best or score > best[0]:
                            best = (score, size, dx, dy, s)
                        break
                    size -= step
        if best:
            _, size, dx, dy, s = best
            a.update(size=round(size, 3), cx=home[0] + dx, cy=home[1] + dy, s=s, placed=True)
            placed.add(measure(a, size, s))
        else:
            a['placed'] = False
    return labels


def failed(labels):
    """primary legends that found no room at all (must be empty)."""
    return [a for a in labels if a.get('tier', 1) == 1 and not a.get('placed')]
