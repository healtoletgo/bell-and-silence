"""The check image: our body with every place and meridian path, read back from the output file's addresses."""
import json, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from common import read_body
from render import draw, COL
from geom import nrm
import matplotlib.pyplot as plt

DATA, OUT = sys.argv[2], sys.argv[3]
B = read_body(); V, F = B['P'], B['tri'][:B['NBT']]  # every body triangle: with the face on, the face's skin includes those after ngood
T = B['tri']
D = json.load(open(DATA))
pos = lambda a: (np.array(a['b'])[:, None] * V[T[a['tri']]]).sum(0)
pts = [(pos(a), COL[m['code']], p['code']) for m in D['meridians'] for p in m['points'] for a in p['at'].values()]  # every place
lines = [(np.array([pos(a) for a in seg['at']]), COL[m['code']]) for m in D['meridians'] for seg in m['paths']]
mh = lambda n, e=0: (B['REST'] if e == 0 else B['TAIL'])[B['BI'][n]]
front = np.eye(3); back = np.array([[-1, 0, 0], [0, 1, 0], [0, 0, -1.]]); left = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]])
# hand frame
w0, w1 = mh('wrist.L'), mh('finger3-1.L'); ax = nrm(w1 - w0); r = mh('finger2-1.L') - mh('finger5-1.L')
pal = nrm(np.cross(ax, r)); pal = nrm(pal - (pal @ ax) * ax); lat = np.cross(ax, pal)
hpalm = np.array([-lat, -ax, pal]); hback = np.array([lat, -ax, -pal]); hc = (w0 + w1) / 2 + ax * 0.03
f0, f1 = mh('foot.L'), mh('toe2-1.L'); fa = nrm((f1 - f0) * [1, 0, 1])
fout = np.array([fa, [0, 1, 0], np.cross(fa, [0, 1, 0])]); fin = np.array([-fa, [0, 1, 0], np.cross(-fa, [0, 1, 0])]); fc = (f0 + f1) / 2 + [0, 0.03, 0]
top = V[:, 1].max(); hd = np.array([0, top - 0.12, 0.05])
panels = [(front, None, None, False), (left, None, None, False), (back, None, None, False), (front, hd, 0.15, True),
          (hback, hc, 0.11, True), (hpalm, hc, 0.11, True), (fout, fc, 0.13, True), (fin, fc, 0.13, True)]
fig, axs = plt.subplots(2, 4, figsize=(24, 13))
FL = F[(V[F][:, :, 0] > 0.03).all(1)]  # the left leg alone, so the right foot does not hide the inner side
for i, (a, (R, c, h, lab)) in enumerate(zip(axs.ravel(), panels)):
    lp = [x for x in pts if x[0][0] > 0.03] if i >= 6 else pts
    ll = [(L[L[:, 0] > 0.03], c) for L, c in lines] if i >= 6 else lines
    draw(a, V, FL if i >= 6 else F, R, lp, ll, center=c, half=h, res=500 if c is None else 400, labels=lab, ms=12 if lab else 7)
plt.tight_layout(); plt.savefig(OUT, dpi=70)
