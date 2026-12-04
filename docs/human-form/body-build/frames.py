# Bone rest frames from the rig's head, tail and rotation plane (y along the bone, z = plane normal x y), and BVH unit rotations in world-aligned form.
import numpy as np
from mh import read_obj, read_skel
from bvh import parse
V, _, _ = read_obj(); sk = read_skel(); SB = sk['bones']; SJ = sk['joints']; PL = sk['planes']
J = lambda n: V[SJ[n]].mean(0)
def nz(v): return v / np.linalg.norm(v)
def frame(b, sgn=None):
    if sgn is None:
        R, _, _ = frame(b, 1); sgn = 1 if R[0, 0] >= -0.5 else -1
    h, t = J(SB[b]['head']), J(SB[b]['tail']); y = nz(t - h)
    p = [J(x) for x in PL[SB[b]['rotation_plane']]]
    n = nz(np.cross(p[1] - p[0], p[2] - p[1])) * sgn
    z = nz(np.cross(n, y)); x = nz(np.cross(y, z))
    return np.stack([x, y, z], 1), h, t
def euler(ch, vals):  # BVH: intrinsic in the listed order
    R = np.eye(3)
    for c, v in zip(ch, vals):
        a = np.radians(v); c_, s = np.cos(a), np.sin(a)
        M = {'X': [[1, 0, 0], [0, c_, -s], [0, s, c_]], 'Y': [[c_, 0, s], [0, 1, 0], [-s, 0, c_]], 'Z': [[c_, -s, 0], [s, c_, 0], [0, 0, 1]]}[c[0]]
        R = R @ np.array(M)
    return R
def quat(R):
    w = np.sqrt(max(0, 1 + R[0,0] + R[1,1] + R[2,2])) / 2; x = np.sqrt(max(0, 1 + R[0,0] - R[1,1] - R[2,2])) / 2
    y = np.sqrt(max(0, 1 - R[0,0] + R[1,1] - R[2,2])) / 2; z = np.sqrt(max(0, 1 - R[0,0] - R[1,1] + R[2,2])) / 2
    x = np.copysign(x, R[2,1] - R[1,2]); y = np.copysign(y, R[0,2] - R[2,0]); z = np.copysign(z, R[1,0] - R[0,1])
    return [float(x), float(y), float(z), float(w)]
JN, CH, D, N = parse()
chmap = {}
for k, (j, c) in enumerate(CH): chmap.setdefault(j, []).append((k, c))
def unit(u, bones, sgn=1, world=False):
    f = N.index(u); out = {}
    for b in bones:
        ks = chmap[b]; vals = [D[f, k] - D[0, k] for k, _ in ks]; chs = [c for _, c in ks]
        Rb, h, t = frame(b, sgn); Rl = euler(chs, vals); Rw = Rl if world else Rb @ Rl @ Rb.T
        out[b] = quat(Rw)
    return out
