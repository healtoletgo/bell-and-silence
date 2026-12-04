"""Meridian paths on our body: for each Acu361 segment (its ordered codes and waypoints), the shortest path over our skin
between consecutive places, smoothed on the surface and resampled; every sample stored as a surface address."""
import json, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
sys.path.insert(0, sys.argv[1])
from common import ACU, WORK, line_side
from geom import closest_on_tris, nrm

STEP = float(sys.argv[2]) if len(sys.argv) > 2 else 0.025
import mapper as MP  # the same body and the same outer-skin rule as the places
V = MP.MV; F = MP.MF
OK = MP.MAIN & MP.OUTER  # paths run over the outer skin only (not into the mouth, nostrils or lid pockets)
A_, B_, C_ = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
FO = F[OK]
E = np.vstack([FO[:, [0, 1]], FO[:, [1, 2]], FO[:, [2, 0]]]); E = np.unique(np.sort(E, 1), axis=0)
w = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1)
G = coo_matrix((np.r_[w, w], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(len(V),) * 2).tocsr()
VT = [[] for _ in V]
for t in np.nonzero(OK)[0]:
    for v in F[t]: VT[v].append(int(t))
M = json.load(open(WORK + '/mapped.json'))


def addr_pos(a):
    return (np.array(a['b'])[:, None] * V[F[a['tri']]]).sum(0)


def snap(p, cand):
    """nearest surface address to p among triangles cand"""
    cand = np.array(sorted(cand))
    q, b = closest_on_tris(p, A_[cand], B_[cand], C_[cand]); k = int(np.argmin(np.linalg.norm(q - p, axis=1)))
    return int(cand[k]), b[k], q[k]


def near_vertex(a):
    f = F[a['tri']]; return int(f[np.argmax(a['b'])])


def ring(vs, n=2):
    tris = set()
    for v in vs: tris.update(VT[v])
    for _ in range(n - 1):
        vv = set(F[list(tris)].ravel())
        for v in vv: tris.update(VT[v])
    return tris


def geodesic(a, b):
    s, t = near_vertex(a), near_vertex(b)
    _, pred = dijkstra(G, indices=s, return_predecessors=True)
    path = [t]
    while path[-1] != s:
        path.append(int(pred[path[-1]]))
        if path[-1] < 0: raise ValueError('disconnected')
    return path[::-1]


def resolve(code, side):
    if code.startswith('mid:'):
        _, a, b = code.split(':')
        pa, pb = addr_pos(M[a + '_' + side]), addr_pos(M[b + '_' + side])
        tri, bb, _ = snap((pa + pb) / 2, set(np.nonzero(OK)[0].tolist()))
        return dict(tri=tri, b=list(bb))
    for k in (code + '_' + line_side(code, side), code + '_M'):
        if k in M: return M[k]
    raise KeyError(code)


def segment_path(codes, side):
    ads = [resolve(c, side) for c in codes]
    out = [ads[0]]
    for a, b in zip(ads, ads[1:]):
        vs = geodesic(a, b)
        P = np.vstack([addr_pos(a), V[vs[1:-1]], addr_pos(b)]) if len(vs) > 2 else np.vstack([addr_pos(a), addr_pos(b)])
        cand = ring(vs, 2)
        for _ in range(8):  # smooth along the line, keeping the ends, then back onto the skin
            P[1:-1] = 0.25 * P[:-2] + 0.5 * P[1:-1] + 0.25 * P[2:]
            for i in range(1, len(P) - 1): P[i] = snap(P[i], cand)[2]
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        n = max(1, int(round(L[-1] / STEP)))
        for k in range(1, n):
            s = L[-1] * k / n; i = min(np.searchsorted(L, s) - 1, len(P) - 2); i = max(i, 0)
            u = (s - L[i]) / max(L[i + 1] - L[i], 1e-9); p = P[i] + u * (P[i + 1] - P[i])
            tri, bb, _ = snap(p, cand)
            out.append(dict(tri=tri, b=list(bb)))
        out.append(b)
    return out


if __name__ == '__main__':
    mer = json.load(open(ACU + '/data/meridians.json'))['meridians']
    res = {}
    for code, m in mer.items():
        segs = []
        for side, lines in m['lines'].items():
            for sg in lines:
                p = segment_path(sg['codes'], 'M' if side == 'M' else side)
                segs.append(dict(side=side, codes=sg['codes'], path=[dict(tri=a['tri'], b=[float(x) for x in a['b']]) for a in p]))
        res[code] = segs
        print(code, sum(len(s['path']) for s in segs))
    json.dump(res, open(WORK + '/paths.json', 'w'))
