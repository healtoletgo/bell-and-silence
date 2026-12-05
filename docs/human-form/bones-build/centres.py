"""The anatomical joint centres, measured once on the source skeleton placed in the default body (see BONES.md, "Rig from bones").
Prints body-build's CENTRES table: per rig joint, its centre's offset from MakeHuman's joint in the default body's rest pose (m).
usage: python3 -I centres.py   (after fit.py, with the same ACU_WORK and BODY_BIN; reads Acu361's bone layer as data)

How each is found:
- hip: the femoral head's centre (a sphere fitted to the head), carried by the trunk's warp from the skin alone (fit.py's warp
  without the hip and shoulder pairs), so the pelvis keeps its own width and depth; its height stays MakeHuman's, since the trunk's
  map of heights is anchored at the hip joints (a height found through it would only find the anchor again);
- lumbar: each disc's centre (midway between the facing endplates of the vertebral bodies; S1's is the sacrum's top), by the same warp;
- knee: the midpoint of the femoral condyles' axis (spheres fitted to the posterior condyles), on the fitted femur;
- elbow: the midpoint of the capitulum's and the trochlea's centres (spheres fitted to each), on the fitted humerus;
- forearm twist: the line through the radius's head and the ulna's head (each end's centre), on the fitted radius and ulna;
- knuckles: each metacarpal head's centre (a sphere), the hand placed rigidly from the wrist at the forearm's scale, in the hand's
  frame (wrist to the third knuckle, the palm's normal), since the fitted hand is stretched to MakeHuman's knuckles."""
import json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
ACUB = os.path.join(HERE, '..', 'acupoints-build')
sys.argv = [sys.argv[0], ACUB]
sys.path.insert(0, ACUB)
import mapper as M
from common import ACU, WORK, read_glb
from geom import nrm, perp, femoral_head, knee_axis, elbow_axis, end_head

G = read_glb(ACU + '/data/body/bone.glb')
ZB = {k: v[0] / 1000 for k, v in G.items()}                 # the source's bones (m)
FIT = np.load(WORK + '/bones_fit.npz', allow_pickle=False)
FB = {str(i): FIT[f'v_{k}'] for k, i in enumerate(FIT['ids'])}
REST, BI = M.REST, M.BI


def end_centre(P, u, far, depth=0.010):
    """the centre of a long bone's end: the centroid of its last `depth` along u (far: the end u points to)"""
    t = P @ u * (1 if far else -1); return P[t > t.max() - depth].mean(0)


# ---------------------------------------------------------------- the trunk's warp from the skin alone (fit.py's, without the joint pairs)
mapped = json.load(open(WORK + '/mapped.json'))
SRC = np.array([o['z'] for o in mapped.values() if o['seg'] in ('trunk', 'head')]); DST = np.array([o['q'] for o in mapped.values() if o['seg'] in ('trunk', 'head')])
n = len(SRC); K = np.linalg.norm(SRC[:, None] - SRC[None], axis=2); Pm = np.hstack([np.ones((n, 1)), SRC])
L_ = np.zeros((n + 4, n + 4)); L_[:n, :n] = K + 1e-4 * np.eye(n); L_[:n, n:] = Pm; L_[n:, :n] = Pm.T
TPS = np.linalg.solve(L_, np.vstack([DST, np.zeros((4, 3))]))
def warp(P): P = np.atleast_2d(P); return np.linalg.norm(P[:, None] - SRC[None], axis=2) @ TPS[:n] + np.hstack([np.ones((len(P), 1)), P]) @ TPS[n:]


def body_of(P):  # a vertebral body: the front part near the midline
    return P[(P[:, 2] > np.percentile(P[:, 2], 60)) & (np.abs(P[:, 0]) < 0.025)]


def disc(upper, lower):
    a, b = body_of(ZB[upper]), body_of(ZB[lower])
    ax = nrm(a.mean(0) - b.mean(0))
    lo = a[a @ ax < (a @ ax).min() + 0.004].mean(0); hi = b[b @ ax > (b @ ax).max() - 0.004].mean(0)
    return (lo + hi) / 2


C = {}   # rig joint -> centre in our default body (m)
for S, s, sx in (('L', 'l', 1), ('R', 'r', -1)):
    C['upperleg01.' + S] = warp(femoral_head(ZB['Femur.' + s], sx))[0] * [1, 0, 1] + REST[BI['upperleg01.' + S]] * [0, 1, 0]   # its height kept (below)
    C['lowerleg01.' + S] = knee_axis(FB['femur.' + S], sx)
    u = nrm(REST[BI['lowerarm01.' + S]] - REST[BI['upperarm01.' + S]])
    C['lowerarm01.' + S] = elbow_axis(FB['humerus.' + S], sx, u)
    f = nrm(REST[BI['wrist.' + S]] - REST[BI['lowerarm01.' + S]])
    rh, uh = end_centre(FB['radius.' + S], f, False), end_centre(FB['ulna.' + S], f, True)   # the radius's head, the ulna's head
    tw = nrm(uh - rh); on = lambda p: rh + ((p - rh) @ tw) * tw
    C['lowerarm02.' + S] = on(REST[BI['lowerarm02.' + S]])                  # the twist bone's ends onto that line, nearest where they were
    C['lowerarm02.' + S + ':tail'] = on(M.TAIL[BI['lowerarm02.' + S]])
    # the hand, rigid at the forearm's scale (the source's elbow and wrist as the acupoints define them, to MakeHuman's)
    sc = np.linalg.norm(M.mh('wrist.' + S) - M.mh('lowerarm01.' + S)) / np.linalg.norm(M.ZJ['wrist.' + S] - M.ZJ['elbow.' + S])
    def frame(wr, m3, m2, m5):
        h = nrm(m3 - wr); p = perp(np.cross(h, m2 - m5) * sx, h); return np.stack([h, p, np.cross(h, p)])
    zw = M.ZJ['wrist.' + S]
    Fz = frame(zw, M.ZJ['mcp3.' + S], M.ZJ['mcp2.' + S], M.ZJ['mcp5.' + S])
    mw = M.mh('wrist.' + S)
    Fm = frame(mw, M.mh('finger3-1.' + S), M.mh('finger2-1.' + S), M.mh('finger5-1.' + S))
    ORD = {1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth', 5: 'Fifth'}
    for k in range(1, 6):
        hc = M.ZJ[f'mcp{k}.' + S]   # the metacarpal head's centre (zjoints.py)
        C[(f'finger{k}-1.' if k > 1 else 'finger1-2.') + S] = mw + sc * (Fm.T @ (Fz @ (hc - zw)))
for up, lo, j in (('Vertebra L5', 'Sacrum', 'spine05'), ('Vertebra L4', 'Vertebra L5', 'spine04'), ('Vertebra L3', 'Vertebra L4', 'spine03')):
    C[j] = warp(disc(up, lo))[0]


def mh_end(n):
    if n.endswith(':tail'): return M.TAIL[BI[n[:-5]]]
    return REST[BI[n]]


print('rig joint: anatomical centre - MakeHuman joint, default body (mm, x y z)')
for n in C:
    d = C[n] - mh_end(n); print(f'  {n:18s} {d[0] * 1000:+6.1f} {d[1] * 1000:+6.1f} {d[2] * 1000:+6.1f}   |{np.linalg.norm(d) * 1000:5.1f}|')
json.dump({n: [round(float(x), 4) for x in C[n] - mh_end(n)] for n in C}, open(WORK + '/centres.json', 'w'), indent=0)
print('CENTRES = {')
for n in C:
    if n.endswith('.R') or n.endswith('.R:tail'): continue
    d = C[n] - mh_end(n)
    if n.endswith(('.L', '.L:tail')):
        dr = C[n.replace('.L', '.R')] - mh_end(n.replace('.L', '.R')); d = (d + dr * [-1, 1, 1]) / 2   # one table for both sides (the body is mirror-symmetric)
    print(f"    '{n}': ({d[0]:+.4f}, {d[1]:+.4f}, {d[2]:+.4f}),")
print('}')
