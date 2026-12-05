"""The page's body and rig, read from body.bin as explorer.html reads it, for the shoulder's correctives (correctives.py): the morph
(applyMorph, with Face 1), the joints, the anatomical position (computeAnatomy's LN), fk with the scapulohumeral rhythm and the
shoulder helper, dual-quaternion skinning, the trunk's field (skelField) and the girdle's capsules placed on a body (capsulesNow).
Each function names the page function it follows; the numbers are the page's. A copy of the page's rig, for one purpose: the
check (bones-build/girdle.mjs) compares the states it gives with the page's own."""
import json, struct
import numpy as np

DEG = np.pi / 180
# ---------------------------------------------------------------- quaternions [x, y, z, w], as the page's
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])
def qconj(q): return np.array([-q[0], -q[1], -q[2], q[3]])
def qrot(q, v):  # q may be (4,) and v (3,) or (n, 3)
    x, y, z, w = q; v = np.asarray(v, float)
    t = 2 * np.cross(np.array([x, y, z]), v)
    return v + w * t + np.cross(np.array([x, y, z]), t)
def nrm(a): a = np.asarray(a, float); l = np.linalg.norm(a); return a / (l or 1)
def qaxis(ax, ang): n = nrm(ax); s = np.sin(ang / 2); return np.array([n[0] * s, n[1] * s, n[2] * s, np.cos(ang / 2)])
def qnorm(q): l = np.linalg.norm(q); return q / (l or 1)
def Q0(): return np.array([0., 0, 0, 1])
def qfromto(a, b):
    c = np.cross(a, b); d = float(np.dot(a, b))
    if d < -0.9999: return qaxis(nrm(np.cross(a, [1, 0, 0])) if abs(a[0]) < 0.9 else nrm(np.cross(a, [0, 1, 0])), np.pi)
    return qnorm(np.array([c[0], c[1], c[2], 1 + d]))
def qpow(q, s):
    w = min(1, max(-1, q[3])); v = q[:3].copy()
    if w < 0: w = -w; v = -v
    a = 2 * np.arccos(w); l = np.linalg.norm(v)
    return Q0() if l < 1e-9 else qaxis(v, a * s)
def qFromBasis(X, Y, Z):
    m00, m10, m20 = X; m01, m11, m21 = Y; m02, m12, m22 = Z; tr = m00 + m11 + m22
    if tr > 0: s = np.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s
    elif m00 > m11 and m00 > m22: s = np.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s
    elif m11 > m22: s = np.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s
    else: s = np.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4
    return qnorm(np.array([x, y, z, w]))
def perp(v, n): return v - n * np.dot(v, n)
def basisMap(a0, b0, a1, b1):
    A0 = nrm(a0); B0 = nrm(perp(np.asarray(b0, float), A0)); A1 = nrm(a1); B1 = nrm(perp(np.asarray(b1, float), A1))
    return qmul(qFromBasis(A1, B1, np.cross(A1, B1)), qconj(qFromBasis(A0, B0, np.cross(A0, B0))))
def qmirror(q): return np.array([q[0], -q[1], -q[2], q[3]])
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- body.bin, as the page parses it
def parse(data):
    hl = struct.unpack('<I', data[:4])[0]; H = json.loads(data[4:4 + hl]); base = 4 + hl; A = {}
    for k, v in H.items():
        if isinstance(v, dict) and 'off' in v and 'type' in v:
            n = int(np.prod(v['shape'])); A[k] = np.frombuffer(data, v['type'], n, base + v['off']).reshape(v['shape'])
    return H, A

DEFAULT = dict(height=0.5, muscle=0.5, fat=0.5, fatdist=0, sex=0.65, age=30, limbs=0, shoulders=0)  # the page's PARAMS defaults
def morph_weights(b, VI, n):  # morphWeights
    u = np.zeros(n); g = {'female': 1 - b['sex'], 'male': b['sex']}; av = 0.5 + ((b['age'] - 25) / 65) * 0.5
    a = {'young': 1 - (av - 0.5) * 2, 'old': (av - 0.5) * 2}
    tri = lambda x: {'min': 1 - 2 * x, 'average': 2 * x, 'max': 0} if x < 0.5 else {'min': 0, 'average': 2 - 2 * x, 'max': 2 * x - 1}
    lift = lambda x, lo: lo + (0.5 - lo) * 2 * x if x < 0.5 else x
    m = tri(lift(b['muscle'], 0.15)); w = tri(lift(b['fat'], 0.2))
    h = {'min': (1 - 2 * b['height']) * 0.6, 'max': 0} if b['height'] < 0.5 else {'min': 0, 'max': (2 * b['height'] - 1) * 0.5}
    for G in ('female', 'male'):
        for A_ in ('young', 'old'):
            ga = g[G] * a[A_]
            if not ga: continue
            for M in ('min', 'average', 'max'):
                for W in ('min', 'average', 'max'): u[VI[f'n:{G}:{A_}:{M}:{W}']] += ga * m[M] * w[W]
            for Hh in ('min', 'max'): u[VI[f'h:{G}:{A_}:{Hh}']] += ga * h[Hh]
    fa = min(1, max(0, (b['fat'] - 0.2) / 0.35))
    u[VI['belly']] = max(0, -b['fatdist']) * 0.55 * fa; u[VI['hips']] = max(0, b['fatdist']) * 0.7 * fa
    u[VI['shoulders+']] = max(0, b['shoulders']); u[VI['shoulders-']] = max(0, -b['shoulders'])
    u[VI['limbs+']] = max(0, b['limbs']) * 0.6; u[VI['limbs-']] = max(0, -b['limbs']) * 0.4
    return u

RHYTHM_START, RHYTHM_RATIO, RHYTHM_MAX, RHYTHM_PLANE = 20, 2, 50, 30
RHYTHM = [('clavicle', 'elevation', 'S', 0.35, None), ('clavicle', 'retraction', 'S', 0.3, None), ('clavicle', 'retraction', 'H', -0.25, 15),
          ('scapula', 'upward rotation', 'S', 0.75, None), ('scapula', 'posterior tilt', 'S', 0.3, None)]
_a = RHYTHM_PLANE * DEG
RHYTHM_AXIS = {'elevation': lambda sx: [0, 0, sx], 'retraction': lambda sx: [0, sx, 0],
               'upward rotation': lambda sx: [-np.sin(_a), 0, sx * np.cos(_a)], 'posterior tilt': lambda sx: [-np.cos(_a), 0, -sx * np.sin(_a)]}
SH_SHARE = 0.5
def rhythmS(g): return min(RHYTHM_MAX, max(0, g - RHYTHM_START) / RHYTHM_RATIO)
FIELD_JOINTS = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head', 'clavicle.L', 'clavicle.R', 'scapula.L', 'scapula.R']
FIELD_CENTRES = ['upperleg01.L', 'upperleg01.R', 'upperarm01.L', 'upperarm01.R']
def field_terms(P):  # fieldTerms, for points (n, 3)
    x, y, z = P[:, 0], P[:, 1] - 1, P[:, 2]; t = [np.ones_like(x), x, y, z]; yk = y
    for k in range(2, 7): t += [yk * x, yk * z]; yk = yk * y; t.append(yk)
    return np.stack(t, 1)

class Body:
    """one body of the page (sliders b; Face 1, no face sliders), at rest"""
    def __init__(self, H, A, b, ref=None):
        self.H, self.A = H, A; B = H; NV = A['pos'].shape[0]; self.NB = NB = H['nbody']
        VI = {n: i for i, n in enumerate(H['vectors'])}; u = morph_weights(b, VI, len(VI)); self.u = u
        lo, hi = np.array(H['pos_lo'], np.float32), np.array(H['pos_hi'], np.float32)
        base = (lo + (A['pos'].astype(np.float32) / np.float32(65535)) * (hi - lo)).astype(np.float32)
        c = (u.astype(np.float32) @ A['coef'].reshape(len(VI), -1)).astype(np.float32); self.c = c
        acc = ((c * A['basis_scale'])[:, None] * A['basis'].reshape(len(c), -1)).sum(0).reshape(-1, 3)
        POS = base.astype(np.float64).copy(); half = A['half'].astype(int); mir = A['mirror'].astype(int)
        POS[half] = base[half] + acc; w = mir[half]; o = w != half
        POS[w[o]] = base[w[o]] + acc[o] * [-1, 1, 1]
        NJ = len(H['bones']) * 6
        JNT = A['joints'].reshape(-1).astype(np.float64) + u @ A['joint_deltas'].reshape(len(VI), NJ).astype(np.float64)
        # the face (Face 1: the blend adds nothing; no face sliders)
        cf = u.astype(np.float32) @ A['face_coef'].reshape(len(VI), -1)
        fac = ((cf * A['face_basis_scale'])[:, None] * A['face_basis'].reshape(len(cf), -1)).sum(0) + H['face_delta_scale'] * A['face_delta'].reshape(-1)
        fac = fac.reshape(-1, 3); fv = A['face_v'].astype(int); fh = A['face_half'].astype(int); fm = A['face_mirror'].astype(int)
        for hh in range(len(fh)):
            r = fh[hh]; v = fv[r]; m = fv[fm[r]]; POS[v] += fac[hh]
            if m != v: POS[m] += fac[hh] * [-1, 1, 1]
        self.POS, self.JNT = POS, JNT
        J = JNT.reshape(-1, 6); self.REST, self.TAIL = J[:, :3].copy(), J[:, 3:].copy()
        self.bones = H['bones']; self.par = H['parents']; self.BI = {n: i for i, n in enumerate(self.bones)}
        self.tri = A['tri'].astype(int).reshape(-1, 3); self.NBT = H['nbodytri']
        self.normals(); self.anatomy()
        self.ref = ref if ref is not None else self  # the default body (the trunk's field and the bones' sizes are from it)
        self.field()
    def normals(self):  # computeNormals, Face 1
        P = self.POS; T = self.tri; N = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        for k in range(3): np.add.at(N, T[:, k], fn)
        hd = self.BI['head']; sc = self.REST[hd] + 0.45 * (self.TAIL[hd] - self.REST[hd]) + [0, 0, -0.01]
        l = np.linalg.norm(N, axis=1); w = self.A['radial'].astype(float) / 255 * (1 - 0.6)
        r = P - sc; rl = np.linalg.norm(r, axis=1); rl[rl == 0] = 1; k = (np.where(l > 0, l, 1) * 0.9 * w / rl)[:, None]
        m = w > 0; N[m] = N[m] * (1 - 0.9 * w[m, None]) + r[m] * k[m]; l = np.linalg.norm(N, axis=1)
        N = np.where(l[:, None] > 1e-12, N / np.maximum(l, 1e-300)[:, None], [0, 0, 1]); self.NRM = N
    def anatomy(self):  # computeAnatomy: N and LN
        BI, R = self.BI, self.REST; nb = len(self.bones); N = [Q0() for _ in range(nb)]; Z = np.array([0., 0, 1])
        L = lambda n: BI[n + '.L']; up, lo, lo2, wr = L('upperarm01'), L('lowerarm01'), L('lowerarm02'), L('wrist')
        u0 = nrm(R[lo] - R[up]); f0 = nrm(R[wr] - R[lo]); h0 = nrm(np.cross(u0, f0)); dU = nrm([0.07, -1, -0.015])
        N[up] = basisMap(u0, h0, dU, np.cross(dU, Z)); rad0 = R[L('finger2-1')] - R[L('finger5-1')]
        N[lo] = basisMap(f0, rad0, dU, Z); N[lo2] = N[lo]; N[wr] = basisMap(R[L('finger3-1')] - R[wr], rad0, dU, Z)
        def under(i, root):
            p = i
            while p >= 0:
                if p == root: return True
                p = self.par[p]
            return False
        for i in range(nb):
            if i != wr and under(i, wr): N[i] = N[wr]
        mirror = lambda n: n[:-2] + {'.L': '.R', '.R': '.L'}[n[-2:]] if n[-2:] in ('.L', '.R') else n
        for i, n in enumerate(self.bones):
            if n.endswith('.R'): N[i] = qmirror(N[BI[mirror(n)]])
        self.LN = [N[i] if self.par[i] < 0 else qmul(qconj(N[self.par[i]]), N[i]) for i in range(nb)]
        self.GIRDLE = {}; self.SHH = {}
        for S, sx in (('L', 1), ('R', -1)):
            self.SHH[BI['shoulder01.' + S]] = BI['upperarm01.' + S]
            for b in ('clavicle', 'scapula'): self.GIRDLE[BI[b + '.' + S]] = (BI['upperarm01.' + S], sx, [r for r in RHYTHM if r[0] == b])
    # ---- the rig
    def rest_pose(self): return {'p': self.REST[0].copy(), 'q': [q.copy() for q in self.LN]}
    def elevation(self, up, Pz):
        L0 = self.TAIL[up] - self.REST[up]; a = nrm(qrot(Pz['q'][up], L0)); b = nrm(qrot(self.LN[up], L0))
        return np.arccos(np.clip(np.dot(a, b), -1, 1))
    def drive(self, up, sx, Pz):  # girdleDrive
        d = nrm(qrot(Pz['q'][up], self.TAIL[up] - self.REST[up])); a = (RHYTHM_PLANE + 90) * DEG
        return {'S': rhythmS(self.elevation(up, Pz) / DEG), 'H': max(0, 90 * (d[0] * sx * np.cos(a) + d[2] * np.sin(a)))}
    def fk(self, Pz):
        nb = len(self.bones); WP = [None] * nb; WQ = [None] * nb
        for i in range(nb):
            p = self.par[i]
            if i in self.GIRDLE:
                up, sx, rows = self.GIRDLE[i]; D = self.drive(up, sx, Pz); g = Q0()
                for _, m, drv, k, lim in rows:
                    a = k * D[drv]
                    if lim is not None: a = min(lim, max(-lim, a))
                    if abs(a) > 1e-6: g = qmul(g, qaxis(RHYTHM_AXIS[m](sx), a * DEG))
                q = qmul(g, Pz['q'][i])
            elif i in self.SHH:
                up = self.SHH[i]; L0 = self.TAIL[up] - self.REST[up]; a = nrm(qrot(self.LN[up], L0)); b = nrm(qrot(Pz['q'][up], L0))
                q = qmul(qpow(qfromto(a, b), SH_SHARE), self.LN[i])
            else: q = Pz['q'][i]
            if p < 0: WQ[i] = q.copy(); WP[i] = Pz['p'].copy()
            else: WQ[i] = qmul(WQ[p], q); WP[i] = WP[p] + qrot(WQ[p], self.REST[i] - self.REST[p])
        self.WP, self.WQ = WP, WQ
    def tip(self, b): return self.WP[b] + qrot(self.WQ[b], self.TAIL[b] - self.REST[b])
    def aim(self, Pz, D):  # aimArms
        sp = self.BI['spine01']
        for it in range(6):
            self.fk(Pz)
            for S, sx in (('L', 1), ('R', -1)):
                u = self.BI['upperarm01.' + S]; Dw = qrot(self.WQ[sp], [D[0] * sx, D[1], D[2]])
                cur = nrm(self.tip(u) - self.WP[u]); par = self.WQ[self.par[u]]
                Pz['q'][u] = qnorm(qmul(qmul(qconj(par), qmul(qfromto(cur, nrm(Dw)), par)), Pz['q'][u]))
        self.fk(Pz); self.dq()
    def state(self, Pz, S='L'):  # shcState: the arm's direction in its parent (x as the left's), S and H over their ranges
        up = self.BI['upperarm01.' + S]; sx = 1 if S == 'L' else -1; d = nrm(qrot(Pz['q'][up], self.TAIL[up] - self.REST[up])); D = self.drive(up, sx, Pz)
        return [d[0] * sx, d[1], d[2], D['S'] / RHYTHM_MAX, D['H'] / 90]
    def dq(self):  # updateDQ
        nb = len(self.bones); DQ = np.zeros((nb, 8))
        for i in range(nb):
            r = self.WQ[i]; t = self.WP[i] - qrot(r, self.REST[i]); d = qmul(np.array([t[0], t[1], t[2], 0]), r)
            DQ[i, :4] = r; DQ[i, 4:] = d * 0.5
        self.DQ = DQ.astype(np.float32).astype(np.float64)  # (the page keeps them in a Float32Array)
    def blend(self, v):  # the blended dual quaternion of points v (skinVert's), unnormalised rotation and dual parts
        bi = self.A['skin_i'][v].astype(int); bw = self.A['skin_w'][v].astype(float) / 255; DQ = self.DQ
        q = DQ[bi]; s = np.where((q[:, :, :4] * q[:, :1, :4]).sum(2) < 0, -bw, bw)
        return (q * s[:, :, None]).sum(1)
    def skin(self, v, P=None, N=None):  # skinVert for points v: positions (and normals)
        P = self.POS if P is None else P; b = self.blend(v); l = np.linalg.norm(b[:, :4], axis=1); l[l == 0] = 1; b /= l[:, None]
        r, d = b[:, :4], b[:, 4:]; p = P[v]; rv = r[:, :3]; rw = r[:, 3:]
        c = np.cross(rv, p) + rw * p; out = p + 2 * np.cross(rv, c) + 2 * (rw * d[:, :3] - d[:, 3:] * rv + np.cross(rv, d[:, :3]))
        if N is None: return out
        n = N[v]; c = np.cross(rv, n) + rw * n; return out, n + 2 * np.cross(rv, c)
    def skin_rot(self, v):  # skinRot
        b = self.blend(v)[:, :4]; return b / np.where(np.linalg.norm(b, axis=1) == 0, 1, np.linalg.norm(b, axis=1))[:, None]
    # ---- the bones' sizes on this body (skelScaleOf, skelField)
    def field(self):
        R = self.ref; BI = self.BI; J = self.JNT.reshape(-1, 6); J0 = R.JNT.reshape(-1, 6)
        pts = lambda JJ: [(JJ[BI[n], t:t + 3], 1) for n in FIELD_JOINTS for t in (0, 3)] + [(JJ[BI[n], 0:3], 25) for n in FIELD_CENTRES]
        if R is self:
            hipY = J[BI['upperleg01.L'], 1]; P = self.POS[:self.NB]
            pick = np.where((np.abs(P[:, 0]) < 0.16) & (P[:, 1] > hipY - 0.04) & ~((P[:, 2] > 0.03) & (P[:, 1] > 1.12) & (P[:, 1] < 1.36)))[0]
            self.fv = pick[::4]
        fv = R.fv; j1 = pts(J); j0 = pts(J0); nj = len(j1) - len(FIELD_CENTRES); ws = 6 * nj / len(fv)
        P0 = np.concatenate([np.array([p for p, _ in j0]), R.POS[fv]]); Dd = np.concatenate([np.array([p - q for (p, _), (q, _) in zip(j1, j0)]), self.POS[fv] - R.POS[fv]])
        W = np.concatenate([[w for _, w in j1], np.full(len(fv), ws)])
        Tm = np.concatenate([field_terms(P0), field_terms(P0 * [-1, 1, 1])]); Ym = np.concatenate([Dd, Dd * [-1, 1, 1]]); Wm = np.concatenate([W, W])
        Am = (Tm * Wm[:, None]).T @ Tm + 1e-12 * np.eye(Tm.shape[1]); self.fc = np.linalg.solve(Am, (Tm * Wm[:, None]).T @ Ym)
        h = lambda JJ: JJ[BI['neck01'], 1] - JJ[BI['root'], 1]; self.fk_ = h(J) / h(J0)
    def offset(self, j, limb, o):  # skelOffset
        o = np.asarray(o, float); J0 = self.ref.JNT.reshape(-1, 6)
        if not limb:
            p = J0[j, :3] + o; return p + field_terms(p[None])[0] @ self.fc - self.REST[j]
        l0 = np.linalg.norm(J0[j, 3:] - J0[j, :3]); l1 = np.linalg.norm(self.TAIL[j] - self.REST[j]); s = l1 / l0 if l0 > 1e-6 else 1
        u = nrm(self.TAIL[j] - self.REST[j]); return o + u * (s - 1) * np.dot(o, u)
    def capsules(self, S, gap=0.002, deltoid=0.0105):  # capsulesNow: [a, b, r, gap] in the world, posed now
        out = []
        for c in self.H.get('capsules', []):
            if not c['joint'].endswith('.' + S) or c['joint'] not in self.BI: continue
            j = self.BI[c['joint']]; limb = c['bone'] == 'humerus'
            at = lambda o: self.WP[j] + qrot(self.WQ[j], self.offset(j, limb, o))
            dl = c['bone'] == 'humerus' and max(np.linalg.norm(c['a']), np.linalg.norm(c['b'])) < 0.06 and c['a'][0] + c['b'][0] > 0.01
            out.append((at(c['a']), at(c['b']), c['r'] * (1 if limb else self.fk_), deltoid if dl else gap))
        return out
