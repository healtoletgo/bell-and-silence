"""Checks chakras.json against the body, at the default shape and at every body slider's two ends, and draws the check image.

  python3 -I check.py <chakras.json> [check.png]

Asserts, at every shape: a place within the body is inside the closed skin (by winding number); a place beyond the body is
outside it; a sided place is on its own side and a midline place on the midline. (A place on the skin is an address on the
body triangles, which build.py asserts.) Prints the major seven's heights, the gaps between them and how far each lies from the
spine's centre line (bones.json), and how far each chakra is from the acupoints it names."""
import json, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import Body, DEFAULT, spine_line, spine_z, acupoint_places  # noqa: E402
ACU, _ = acupoint_places()

D = json.load(open(sys.argv[1]))
SHAPES = [('default', {})]
for k, lo, hi in [('height', 0, 1), ('muscle', 0, 1), ('fat', 0, 1), ('fatdist', -1, 1), ('sex', 0, 1), ('age', 25, 80), ('limbs', -1, 1), ('shoulders', -1, 1)]:
    SHAPES += [(f'{k}={lo}', {k: lo}), (f'{k}={hi}', {k: hi})]
SHAPES.append(('all-small', dict(height=0, muscle=0, fat=0, sex=0, limbs=-1, shoulders=-1)))
SHAPES.append(('all-large', dict(height=1, muscle=1, fat=1, sex=1, age=80, limbs=1, shoulders=1, fatdist=-1)))


def depth_of(pl):
    """read from the form: the sign of the offset if there is one; else between is within and an address is on the skin"""
    if isinstance(pl, str) or 'tri' in pl: return 'skin'
    if 'from' in pl: return 'beyond' if pl['offset'] > 0 else 'within'
    return 'within'


bad = []
for name, over in SHAPES:
    body = Body({**DEFAULT, **over}, acu=ACU)
    for c in D['chakras']:
        for side, pl in c['at'].items():
            p, n = body.place(pl)
            k = depth_of(pl); pid = c['id'] + ('' if side == 'M' else '.' + side)
            ins = body.inside(p)
            if k == 'within' and not ins: bad.append((name, pid, 'not inside the body'))
            if k == 'beyond' and ins: bad.append((name, pid, 'not outside the body'))
            if side == 'L' and p[0] <= 0.002 or side == 'R' and p[0] >= -0.002 or side == 'M' and abs(p[0]) > 0.006:
                bad.append((name, pid, f'on the wrong side (x = {p[0]:.3f})'))
    if name == 'default':
        line = spine_line(body)
        print('major chakras, default shape: height (m), gap to the one below, distance from the spine centre line (m)')
        last = None
        for c in D['chakras']:
            if c['group'] != 'major': continue
            p, _ = body.place(c['at']['M'])
            gap = '' if last is None else f'{p[1] - last:+.3f}'
            sz = spine_z(line, p[1]) if p[1] < 1.53 else float('nan')
            print(f"  {c['id']:13s} y={p[1]:.3f} {gap:>7s}  z={p[2]:+.3f}  spine z={sz:+.3f}  off={abs(p[2] - sz) if sz == sz else float('nan'):.3f}  {depth_of(c['at']['M'])}")
            last = p[1]
        print('distance (cm) from each chakra place to the acupoints it names (a sided chakra: its own side; a midline chakra: every place of the point)')
        for c in D['chakras']:
            row = []
            for side, pl in c['at'].items():
                p, _ = body.place(pl)
                for code in c['points']:
                    ids = [code] if code in ACU else [code + '.' + side] if side != 'M' else [code + '.L', code + '.R']
                    row += [f"{i} {np.linalg.norm(body.address(i)[0] - p) * 100:.1f}" for i in ids]
            if row: print(f"  {c['id']:14s}", ', '.join(row))
print(len(SHAPES), 'shapes,', sum(len(c['at']) for c in D['chakras']), 'places each:', 'all pass' if not bad else f'{len(bad)} failures')
for b in bad[:40]: print('  FAIL', *b)

if len(sys.argv) > 2:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'acupoints-build'))
    from render import draw
    HUE = {'red': '#d23a3a', 'orange': '#ee8a2a', 'yellow': '#e8c82a', 'green': '#3aa65a', 'blue': '#3a8ad8', 'indigo': '#4b3ab8', 'violet': '#9a4ad0',
           'white': '#f4f4f4', 'pink': '#f08ab8', 'turquoise': '#2ac0b8', 'brown': '#8a5a30', 'gold': '#d8a82a'}  # for this image only
    front = np.eye(3); back = np.array([[-1, 0, 0], [0, 1, 0], [0, 0, -1.]]); left = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]])
    shapes = [('default', {}), ('all-small', SHAPES[-2][1]), ('all-large', SHAPES[-1][1])]
    fig, axs = plt.subplots(len(shapes), 3, figsize=(18, 9 * len(shapes)))
    for row, (name, over) in zip(axs, shapes):
        body = Body({**DEFAULT, **over}, acu=ACU); V, F = body.P, body.T[:body.NBT]
        for a, R in zip(row, (front, left, back)):
            draw(a, V, F, R, res=300)
            for c in D['chakras']:
                for side, pl in c['at'].items():
                    p, _ = body.place(pl); s = p @ R.T; k = depth_of(pl)
                    col = HUE.get(c['colour'] or '', '#888888')
                    big = 13 if c['group'] == 'major' else 7
                    a.plot(s[0], s[1], 'o' if k != 'beyond' else '*', ms=big, color=col, alpha=0.75 if k == 'within' else 1,
                           mec='k' if k == 'skin' else 'none', mew=0.6)
            a.set_title(name, fontsize=9)
            ylo, yhi = V[:, 1].min() - 0.35, V[:, 1].max() + 0.25; a.set_ylim(ylo, yhi)
            xs = (V @ R.T)[:, 0]; a.set_xlim(xs.min() - 0.1, xs.max() + 0.1)
    plt.tight_layout(); plt.savefig(sys.argv[2], dpi=60)
    print('wrote', sys.argv[2])
sys.exit(1 if bad else 0)
