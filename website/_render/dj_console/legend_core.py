"""Legend growth: enlarge printed labels on the console top plate wherever the space allows (task 75).

A label: cx, cy (mm, y up), uw / uh (text width / cap height at size 1, in mm), size (mm), anchor 'mm' | 'lm' | 'rm',
inside (rect the text must stay in: a button cap) or None (free legend: must clear every obstacle).
Rects are (x0, y0, x1, y1). Labels are only ever grown, round-robin so neighbours share the room, never shrunk.
"""


def box(a, size=None):
    s = a['size'] if size is None else size
    w, h = a['uw'] * s, a['uh'] * s
    x0 = a['cx'] - (w / 2 if a['anchor'] == 'mm' else w if a['anchor'] == 'rm' else 0)
    return (x0, a['cy'] - h / 2, x0 + w, a['cy'] + h / 2)


def hits(a, b, pad, pady=None):
    pady = pad if pady is None else pady
    return a[0] < b[2] + pad and b[0] < a[2] + pad and a[1] < b[3] + pady and b[1] < a[3] + pady


def grow(labels, obstacles, target=4.4, step=0.08, pad=0.35, max_factor=2.8):
    start = [a['size'] for a in labels]
    live = set(range(len(labels)))
    while live:
        for i in sorted(live):
            a = labels[i]
            size = a['size'] + step
            if size > min(target, start[i] * max_factor) + 1e-9:
                live.discard(i)
                continue
            r = box(a, size)
            ins = a['inside']
            if ins:
                ok = r[0] >= ins[0] and r[1] >= ins[1] and r[2] <= ins[2] and r[3] <= ins[3]
            else:
                old = box(a)
                # something already touching at the base size is not a reason to stop forever; growing into it is
                ok = not any(hits(r, o, pad) and not hits(old, o, pad) for o in obstacles)
            if ok:
                old = box(a)
                gap = max(pad, 0.3 * size)               # side by side words need a space between them
                ok = not any(j != i and hits(r, box(b), gap, pad) and not hits(old, box(b), pad) for j, b in enumerate(labels))
            if ok:
                a['size'] = size
            else:
                live.discard(i)
    return labels
