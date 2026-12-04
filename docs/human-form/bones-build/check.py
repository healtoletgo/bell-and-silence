"""Check image: the skeleton inside a translucent body. Reads a bones file (bell-bones 1) or the fit's npz.
usage: check.py <bones.json | bones_fit.npz> <out.png>"""
import base64, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
sys.path.insert(0, HERE)
from common import read_body
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection

SRC, OUT = sys.argv[1], sys.argv[2]
from rig import explorer_rest
B = read_body(); BV, BF = B['P'], B['tri'][:B['NBT']]; REST = explorer_rest(B)


def load(path):
    """-> [(id, rest-pose vertices, triangles)]; a vertex is REST[joint] + offset (the rest pose: worldOf with no turn)"""
    if path.endswith('.npz'):
        z = np.load(path); return [(i, z[f'v_{k}'], z[f'f_{k}']) for k, i in enumerate(z['ids'])]
    d = json.load(open(path)); q = d['quant']; lo, hi = np.array(q['lo']), np.array(q['hi'])
    off = np.frombuffer(base64.b64decode(d['positions']), '<u2').reshape(-1, 3) / 65535 * (hi - lo) + lo
    idx = np.frombuffer(base64.b64decode(d['indices']), '<u2')
    out = []
    for b in d['bones']:
        for side, a in b['at'].items():
            v0, nv = a['v']; t0, nt = a['t']
            out.append((b['name'] + ('' if side == 'M' else '.' + side), off[v0:v0 + nv] + REST[B['BI'][a['joint']]],
                        idx[t0 * 3:(t0 + nt) * 3].reshape(-1, 3).astype(int)))
    return out


bones = load(SRC)
V = np.vstack([v for _, v, _ in bones]); off = np.cumsum([0] + [len(v) for _, v, _ in bones[:-1]])
F = np.vstack([f + o for (_, _, f), o in zip(bones, off)])


def panel(ax, R, center=None, half=None, skin_alpha=0.10, keep=None):
    def tris(VV, FF):
        S = VV @ R.T; T = S[FF]
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        return T, n
    T, n = tris(V, F if keep is None else F[keep(V[F].mean(1))])
    o = np.argsort(T[:, :, 2].mean(1)); sh = np.clip(np.abs(n[o, 2]) * 0.6 + 0.35, 0, 1)
    ax.add_collection(PolyCollection(T[o][:, :, :2], facecolors=np.stack([sh * 0.96, sh * 0.92, sh * 0.82], 1), edgecolors='none'))
    T2, n2 = tris(BV, BF if keep is None else BF[keep(BV[BF].mean(1))])
    o2 = np.argsort(T2[:, :, 2].mean(1))
    ax.add_collection(PolyCollection(T2[o2][:, :, :2], facecolors=(0.35, 0.45, 0.6, skin_alpha * 0.25), edgecolors='none'))
    S = BV @ R.T
    if center is None:
        lo, hi = S.min(0), S.max(0); c = (lo + hi) / 2; h = max(hi[0] - lo[0], hi[1] - lo[1]) / 2 * 1.03
    else:
        c = np.asarray(center) @ R.T; h = half
    ax.set_xlim(c[0] - h, c[0] + h); ax.set_ylim(c[1] - h, c[1] + h); ax.set_aspect('equal'); ax.axis('off')


mh = lambda n: B['REST'][B['BI'][n]]
front = np.eye(3); back = np.array([[-1, 0, 0], [0, 1, 0], [0, 0, -1.]]); left = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]])
w0, w1 = mh('wrist.L'), mh('finger3-1.L'); ax_ = (w1 - w0) / np.linalg.norm(w1 - w0); r = mh('finger2-1.L') - mh('finger5-1.L')
pal = np.cross(ax_, r); pal -= (pal @ ax_) * ax_; pal /= np.linalg.norm(pal); lat = np.cross(ax_, pal)
hback = np.array([lat, -ax_, -pal])
f0, f1 = mh('foot.L'), mh('toe2-1.L'); fa = (f1 - f0) * [1, 0, 1]; fa /= np.linalg.norm(fa)
fout = np.array([fa, [0, 1, 0], np.cross(fa, [0, 1, 0])])
top = BV[:, 1].max()
left_only = lambda C: C[:, 0] > 0.02
fig, axs = plt.subplots(2, 4, figsize=(28, 15))
panel(axs[0, 0], front); panel(axs[0, 1], left); panel(axs[0, 2], back)
panel(axs[0, 3], front, [0, top - 0.11, 0.05], 0.12, 0.4)
panel(axs[1, 0], left, [0, top - 0.11, 0.05], 0.12, 0.4)
panel(axs[1, 1], hback, (w0 + w1) / 2 + ax_ * 0.03, 0.11, 0.4, keep=left_only)
panel(axs[1, 2], fout, (f0 + f1) / 2 + [0, 0.03, 0], 0.13, 0.4, keep=left_only)
panel(axs[1, 3], left, [0, 1.05, 0.0], 0.3, 0.3, keep=lambda C: np.abs(C[:, 0]) < 0.2)
plt.tight_layout(); plt.savefig(OUT, dpi=65)
