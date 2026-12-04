"""Places for chakras on the explorer body, built from what is already fitted: the acupoint places (acupoints.json), the skin
(body.bin, read as the acupoints build reads it) and the spine (bones.json's vertebrae). Nothing here is fitted afresh from
another body: a chakra place is an acupoint's address, a point snapped to the outer skin, a blend of two such addresses, or one
of those lifted off the skin.

As stored (see CHAKRAS.md):
  address := {tri, b} | "PC8.L"                  on the skin: the explorer's address, or an acupoint place id
  place   := address | {between: [address, address], t} | {from: place, offset}
"""
import base64, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
os.environ.setdefault('ACU361', '')  # common.py names the Acu361 folder at import; this build never reads it
from common import read_body, DEFAULT  # noqa: E402
from geom import nrm, closest_on_tris, ray_first  # noqa: E402

ROOT = os.path.join(HERE, '..')


class Body:
    """the body at one shape (default: the explorer's default, Face on)"""

    def __init__(self, params=DEFAULT, acu=None):
        B = read_body(params); self.acu = acu
        self.B, self.P, self.T, self.NBT = B, B['P'], B['tri'], B['NBT']
        F = self.T[:self.NBT]
        A, Bv, C = self.P[F[:, 0]], self.P[F[:, 1]], self.P[F[:, 2]]
        self.A, self.Bv, self.C = A, Bv, C
        self.N = nrm(np.cross(Bv - A, C - A))
        self.parts = B['H']['parts']
        self.tpart = np.array([self.parts[i - 1] for i in B['part']])[F[:, 0]]  # a triangle's part, by its first vertex
        self.mouth = (B['KIND'][F] == 4).any(1)

    def at(self, a):
        """where an address is: position and the skin's outward direction"""
        v = self.T[a['tri']]; b = np.asarray(a['b'])
        n = sum(w * self.vnormal(i) for w, i in zip(b, v))
        return b @ self.P[v], nrm(n)

    def vnormal(self, i):
        if not hasattr(self, '_vn'):
            vn = np.zeros_like(self.P); F = self.T[:self.NBT]
            for k in range(3): np.add.at(vn, F[:, k], np.cross(self.Bv - self.A, self.C - self.A))
            self._vn = nrm(vn)
        return self._vn[i]

    def address(self, a):
        """an address, stored as {tri, b} or as an acupoint place id"""
        return self.at(self.acu[a] if isinstance(a, str) else a)

    def place(self, pl):
        """where a stored place is now (the explorer's reading of it), and the outward direction there"""
        if isinstance(pl, str) or 'tri' in pl: return self.address(pl)
        if 'from' in pl:
            p, n = self.place(pl['from']); return p + pl['offset'] * n, n
        (pa, na), (pb, nb) = self.address(pl['between'][0]), self.address(pl['between'][1])
        return pa + pl['t'] * (pb - pa), nrm(na + nb)

    def snap(self, p, hint, parts=None, midline=False, cos_min=0.5):
        """the nearest outer skin to p whose outward direction agrees with `hint`; never the mouth's inside"""
        ok = (self.N @ nrm(hint) > cos_min) & ~self.mouth
        if parts: ok &= np.isin(self.tpart, parts)
        idx = np.nonzero(ok)[0]
        q, bary = closest_on_tris(np.asarray(p, float), self.A[idx], self.Bv[idx], self.C[idx])
        d = np.linalg.norm(q - p, axis=1) + (10 * np.abs(q[:, 0]) if midline else 0)
        k = int(np.argmin(d))
        return {'tri': int(idx[k]), 'b': [float(x) for x in bary[k]]}

    def ray(self, o, d, parts=None):
        """the first skin a ray meets (never the mouth's inside): its address"""
        o = np.asarray(o, float); d = nrm(np.asarray(d, float))
        E1, E2 = self.Bv - self.A, self.C - self.A
        pv = np.cross(d, E2); det = (E1 * pv).sum(1); ok = (np.abs(det) > 1e-14) & ~self.mouth
        if parts: ok &= np.isin(self.tpart, parts)
        inv = np.where(ok, 1 / np.where(ok, det, 1), 0); s = o - self.A
        u = (s * pv).sum(1) * inv; q = np.cross(s, E1); v = (q @ d) * inv; t = (E2 * q).sum(1) * inv
        hit = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-6)
        k = int(np.argmin(np.where(hit, t, np.inf))); assert hit[k], 'the ray meets no skin'
        return {'tri': k, 'b': [float(1 - u[k] - v[k]), float(u[k]), float(v[k])]}

    def winding(self, p):
        """the skin's winding number around p: about 1 inside, 0 outside. Unlike ray parity it holds where the body triangles
        leave small openings (the eyes are helpers, so their sockets are open) and in the face's pockets"""
        a, b, c = self.A - p, self.Bv - p, self.C - p
        la, lb, lc = (np.linalg.norm(x, axis=1) for x in (a, b, c))
        num = (a * np.cross(b, c)).sum(1)
        den = la * lb * lc + (a * b).sum(1) * lc + (b * c).sum(1) * la + (c * a).sum(1) * lb
        return float(2 * np.arctan2(num, den).sum() / (4 * np.pi))

    def inside(self, p):
        return abs(self.winding(np.asarray(p, float))) > 0.5


def acupoint_places():
    """acupoints.json's places: id -> address"""
    D = json.load(open(os.path.join(ROOT, 'acupoints.json')))
    out = {}
    for m in D['meridians']:
        for p in m['points']:
            for s, a in p['at'].items():
                out[p['code'] if s == 'M' else p['code'] + '.' + s] = a
    return out, D


def spine_line(body):
    """the spine's centre line at the default shape: each vertebra's centre (bones.json), C1 to the coccyx, as (y, z) pairs"""
    d = json.load(open(os.path.join(ROOT, 'bones.json')))
    q = np.frombuffer(base64.b64decode(d['positions']), '<u2').reshape(-1, 3)
    lo, hi = np.array(d['quant']['lo']), np.array(d['quant']['hi'])
    off = lo + q / 65535 * (hi - lo)
    pts = []
    for b in d['bones']:
        if b['name'] in ([f'C{i}' for i in range(1, 8)] + [f'T{i}' for i in range(1, 13)] + [f'L{i}' for i in range(1, 6)] + ['sacrum', 'coccyx']):
            a = b['at']['M']; f, c = a['v']
            V = body.B['REST'][body.B['BI'][a['joint']]] + off[f:f + c]
            pts.append((b['name'], V.mean(0)))
    return pts


def spine_z(line, y):
    """the spine's centre (front-to-back) at height y, between vertebra centres"""
    ys = np.array([p[1][1] for p in line]); zs = np.array([p[1][2] for p in line]); o = np.argsort(ys)
    return float(np.interp(y, ys[o], zs[o]))


def addr(a):
    """a stored address: weights to 4 places, the first so the three sum to 1 (as acupoints.json)"""
    b = [round(x, 4) for x in a['b']]; b[0] = round(1 - b[1] - b[2], 4)
    return {'tri': int(a['tri']), 'b': b}
