"""Head close-up check: every head place and path on our body with the face on, front, three-quarter and side."""
import json, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from common import read_body
from render import draw, COL
import matplotlib.pyplot as plt

DATA, OUT = sys.argv[2], sys.argv[3]
B = read_body(); V, T = B['P'], B['tri']; F = T[:B['NBT']]
D = json.load(open(DATA))
pos = lambda a: (np.array(a['b'])[:, None] * V[T[a['tri']]]).sum(0)
ids = lambda p: [(s, p['code'] + ('' if s == 'M' else '.' + s)) for s in p['at']]
pts = [(pos(p['at'][s]), COL[m['code']], i) for m in D['meridians'] for p in m['points'] for s, i in ids(p)]
lines = [(np.array([pos(a) for a in seg['at']]), COL[m['code']]) for m in D['meridians'] for seg in m['paths']]
c = np.array([0, V[:, 1].max() - 0.1, 0.06])
a = np.radians(40); q = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]])
views = [np.eye(3), q, np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]])]
fig, axs = plt.subplots(1, 3, figsize=(27, 9.5))
for ax, R in zip(axs, views):
    draw(ax, V, F, R, pts, lines, center=c, half=0.105, res=500, labels=True, ms=13)
plt.tight_layout(); plt.savefig(OUT, dpi=75)
