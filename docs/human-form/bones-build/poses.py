"""Clearance of the bones in the explorer's poses and body shapes. Reads the cases poses.mjs dumped (the page's own posed skin and
joints) and bones.json; places each bone at worldOf(joint, offset) and reports how far any bone lies outside the posed skin.
usage: poses.py <bones.json> <cases dir>"""
import base64, glob, json, os, sys
os.environ.setdefault('ACU361', '')  # common.py names Acu361's folder; this check reads only body.bin
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
from common import read_body
import trimesh

BJ, DIR = sys.argv[1], sys.argv[2]
B = read_body(); NBT = B['NBT']; F = B['tri'][:NBT]
d = json.load(open(BJ)); lo, hi = np.array(d['quant']['lo']), np.array(d['quant']['hi'])
OFF = np.frombuffer(base64.b64decode(d['positions']), '<u2').reshape(-1, 3) / 65535 * (hi - lo) + lo
IDX = np.frombuffer(base64.b64decode(d['indices']), '<u2')
BONES = [(b['name'] + ('' if s == 'M' else '.' + s), a) for b in d['bones'] for s, a in b['at'].items()]


def qrot(q, v):  # explorer.html's qrot, [x, y, z, w], over rows of v
    x, y, z, w = q
    t = 2 * np.cross(np.array([x, y, z])[None], v)
    return v + w * t + np.cross(np.array([x, y, z])[None], t)


def winding(P, A, Bv, C):
    w = np.empty(len(P))
    for j, p in enumerate(P):
        a, b, c = A - p, Bv - p, C - p
        la, lb, lc = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1), np.linalg.norm(c, axis=1)
        num = np.einsum('ij,ij->i', a, np.cross(b, c))
        den = la * lb * lc + np.einsum('ij,ij->i', a, b) * lc + np.einsum('ij,ij->i', b, c) * la + np.einsum('ij,ij->i', c, a) * lb
        w[j] = abs(2 * np.arctan2(num, den).sum() / (4 * np.pi))
    return w


SCALE = os.environ.get('SCALE')   # try a reader-side rule, by each joint's length now / at the default shape: '1' scales the bone, 'axis' only along the joint
REF = json.load(open(os.path.join(DIR, 'rest.json'))) if SCALE else None


def place(c):
    """-> {bone id: world vertices} for one case"""
    BI = {n: i for i, n in enumerate(c['bones'])}
    out = {}
    for i, a in BONES:
        v0, nv = a['v']; j = BI[a['joint']]; o = OFF[v0:v0 + nv]
        if SCALE:
            ax = np.subtract(c['tails'][j], c['rest'][j]); k = np.linalg.norm(ax) / np.linalg.norm(np.subtract(REF['tails'][j], REF['rest'][j]))
            if SCALE == 'axis': u = ax / np.linalg.norm(ax); o = o + (k - 1) * (o @ u)[:, None] * u[None]
            else: o = o * k
        out[i] = np.array(c['wp'][j]) + qrot(c['wq'][j], o)
    return out


from geom import ray_first
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def outer_skin():
    """the outer skin's triangles, as acupoints-build/mapper.py finds them (the one connected skin, less the face's pockets), without Acu361"""
    MV = B['P']; MA, MB, MC = MV[F[:, 0]], MV[F[:, 1]], MV[F[:, 2]]; MN = np.cross(MB - MA, MC - MA); MN /= np.linalg.norm(MN, axis=1)[:, None]
    def comp(G):
        E = np.vstack([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]])
        return connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(len(MV),) * 2), directed=False)[1]
    lab = comp(F); main = lab[F[:, 0]] == np.bincount(lab[F[:, 0]]).argmax()
    fr = np.zeros(len(MV), bool); fr[B['FV']] = True; idx = np.nonzero(fr[F].any(1))[0]
    A, E1, E2 = MA[idx], (MB - MA)[idx], (MC - MA)[idx]; out = np.ones(len(F), bool)
    for t in idx:
        if ray_first((MA[t] + MB[t] + MC[t]) / 3 + MN[t] * 1e-4, MN[t], A, E1, E2) < 0.03: out[t] = False
    out &= ~(B['KIND'][F] == 4).any(1)
    G = F[out & main]; lab2 = comp(G); big = np.bincount(lab2[G[:, 0]]).argmax()
    return out & main & (lab2[F] == big).all(1)


OUTF = F[outer_skin()]
rows = []
for path in sorted(glob.glob(DIR + '/*.json')):
    name = os.path.basename(path)[:-5]; c = json.load(open(path))
    BI = {n: i for i, n in enumerate(c['bones'])}; j = BI['lowerarm01.L']
    tip = np.array(c['wp'][j]) + qrot(c['wq'][j], (np.array(c['tail']) - np.array(c['rest'][j]))[None])[0]
    assert np.abs(tip - c['tip']).max() < 1e-6, 'worldOf convention'        # our worldOf is the page's
    S = np.array(c['skn']).reshape(-1, 3)
    if 'bp' in c and not SCALE:  # the page's own placement (its size rule), as drawn
        BPg = np.array(c['bp']).reshape(-1, 3); W = {i: BPg[a['v'][0]:a['v'][0] + a['v'][1]] for i, a in BONES}
    else: W = place(c)
    ids = list(W); P = np.vstack([W[i] for i in ids]); owner = np.repeat(np.arange(len(ids)), [len(W[i]) for i in ids])
    # the fit's own measure: distance to the outer skin (no face pockets); outside only where the body's winding number agrees
    om = trimesh.Trimesh(S, OUTF, process=False)
    q, dist, tid = trimesh.proximity.closest_point(om, P)
    sgn = ((P - q) * om.face_normals[tid]).sum(1) > 0
    ask = np.nonzero(sgn | (dist < 0.003))[0]         # and wherever the normal says outside: in a deep bend the nearest skin can be another limb's
    if len(ask): sgn[ask] = winding(P[ask], S[F[:, 0]], S[F[:, 1]], S[F[:, 2]]) < 0.5
    cand = np.nonzero(sgn)[0]
    per = {}
    for k in cand: per[ids[owner[k]]] = max(per.get(ids[owner[k]], 0), dist[k])
    worst = sorted(per.items(), key=lambda x: -x[1])[:4]
    rows.append((name, len(cand), worst))
    line = ', '.join(f'{i} {m * 1000:.1f}' for i, m in worst) or 'none'
    print(f'{name:13s} {len(cand):5d} of {len(P)} vertices outside; worst (mm): {line}', flush=True)
    if name.startswith('mouth'):
        teeth = np.nonzero(B['KIND'] == 2)[0]                                   # the drawn teeth; the lower ones move with the jaw
        dom = B['skin_i'][teeth, np.argmax(B['skin_w'][teeth], 1)]
        low = teeth[dom == B['BI']['jaw']]
        if len(low):
            from scipy.spatial import cKDTree
            dm, _ = cKDTree(W['mandible']).query(S[low])
            print(f'   lower teeth to the mandible: median {np.median(dm) * 1000:.1f} mm, max {dm.max() * 1000:.1f} mm ({len(low)} teeth vertices)')
