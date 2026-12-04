"""Map Acu361 places (a point on one side; Z-Anatomy body, mm) onto our MakeHuman body (m) as triangle + barycentric addresses.

Method: each point belongs to a body segment (by its nearest bone). In that segment it has
coordinates (t along the segment axis, offset across it in an anatomical frame); the offset is
rescaled by the ratio of the two bodies' cross-sections there, rebuilt on our segment, and
projected to the nearest skin of that region of our mesh whose normal agrees.
Trunk and head use height anchors and per-height widths and depths instead of a bone axis.
"""
import json, re, sys
import numpy as np
sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else '.')
from common import ACU, WORK, read_glb, read_body
from geom import nrm, rot_between, perp, ray_first, closest_on_tris

ZJ = {k: np.array(v) / 1000 for k, v in json.load(open(WORK + '/zjoints.json')).items()}
skin = read_glb(ACU + '/data/body/skin.glb')['Skin']
ZV = skin[0] / 1000; ZF = skin[1]
ZA, ZB, ZC = ZV[ZF[:, 0]], ZV[ZF[:, 1]], ZV[ZF[:, 2]]
ZE1, ZE2 = ZB - ZA, ZC - ZA
ZN = nrm(np.cross(ZE1, ZE2))

BD = read_body()
MV = BD['P']; MF = BD['tri'][:BD['NBT']]  # every body triangle: with the face on, the face's skin includes those after ngood
MA, MB, MC = MV[MF[:, 0]], MV[MF[:, 1]], MV[MF[:, 2]]
MN = nrm(np.cross(MB - MA, MC - MA))
PARTS = BD['H']['parts']; VPART = np.array([PARTS[i - 1] for i in BD['part']])  # 1-based
BI, REST, TAIL = BD['BI'], BD['REST'], BD['TAIL']
X, Y, Z = np.eye(3)


from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
_E = np.vstack([MF[:, [0, 1]], MF[:, [1, 2]], MF[:, [2, 0]]])
_, _lab = connected_components(coo_matrix((np.ones(len(_E)), (_E[:, 0], _E[:, 1])), shape=(len(MV),) * 2), directed=False)
MAIN = _lab[MF[:, 0]] == np.bincount(_lab[MF[:, 0]]).argmax()  # triangles of the one connected skin (drops small islands)


def _outer_head():
    """head triangles that face the outside: a short ray from each along its own normal escapes the body. With the face on, the
    mouth's inside, the nostrils and the lid pockets are body triangles too; places must not snap into them."""
    fr = np.zeros(len(MV), bool); fr[BD['FV']] = True  # the face region: the only place with pockets
    head = fr[MF].any(1)
    idx = np.nonzero(head)[0]
    near = idx  # test against the head's own triangles
    A, E1, E2 = MA[near], (MB - MA)[near], (MC - MA)[near]
    out = np.ones(len(MF), bool)
    for t in idx:
        o = (MA[t] + MB[t] + MC[t]) / 3 + MN[t] * 1e-4
        if ray_first(o, MN[t], A, E1, E2) < 0.03: out[t] = False
    out &= ~(BD['KIND'][MF] == 4).any(1)  # and nothing of the mouth's inside
    # and only the one connected outer skin (drops what is left inside the nose and the lid pockets)
    G = MF[out & MAIN]; E = np.vstack([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]])
    _, lab = connected_components(coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(len(MV),) * 2), directed=False)
    big = np.bincount(lab[G[:, 0]]).argmax()
    return out & MAIN & (lab[MF] == big).all(1)


OUTER = _outer_head()


def tri_part_mask(names):
    ok = np.isin(VPART, list(names))
    return (ok[MF].sum(1) >= 2) & MAIN & OUTER


def mh(bone, end='h'):
    return (REST if end == 'h' else TAIL)[BI[bone]].copy()


def zray(o, d):
    return ray_first(o, d, ZA, ZE1, ZE2)


MASKS = {}


def mray(o, d, parts):
    m = MASKS.setdefault(parts, tri_part_mask(parts))
    return ray_first(o, d, MA[m], (MB - MA)[m], (MC - MA)[m])


def palm(J, wr, m2, m3, m5, side):
    h = nrm(m3 - wr); r = m2 - m5
    return perp(np.cross(h, r) * (1 if side == 'L' else -1), h)


def segments(S):
    """per side: name -> dict(z=(p0,p1), m=(q0,q1), za=(a0,a1), ma=(a0,a1), parts, lat=None|ratio, ant=None|ratio)"""
    s = S
    zj = lambda k: ZJ[k + '.' + s]
    seg = {}
    # arm frames
    zpalm = palm(ZJ, zj('wrist'), zj('mcp2'), zj('mcp3'), zj('mcp5'), s)
    mpalm = palm(None, mh('wrist.' + s), mh('finger2-1.' + s), mh('finger3-1.' + s), mh('finger5-1.' + s), s)
    zu = nrm(zj('elbow') - zj('shoulder')); mu = nrm(mh('lowerarm01.' + s) - mh('upperarm01.' + s))
    zf = nrm(zj('wrist') - zj('elbow')); mf = nrm(mh('wrist.' + s) - mh('lowerarm01.' + s))
    za_u = perp(Z, zu); ma_u = perp(mf, mu)
    arm = ('upperarm.' + s, 'torso', 'forearm.' + s)
    seg['upperarm'] = dict(z=(zj('shoulder'), zj('elbow')), m=(mh('upperarm01.' + s), mh('lowerarm01.' + s)), za=(za_u, za_u), ma=(ma_u, ma_u), parts=arm)
    seg['forearm'] = dict(z=(zj('elbow'), zj('wrist')), m=(mh('lowerarm01.' + s), mh('wrist.' + s)),
                          za=(perp(rot_between(zu, zf) @ za_u, zf), perp(zpalm, zf)), ma=(perp(rot_between(mu, mf) @ ma_u, mf), perp(mpalm, mf)),
                          parts=('forearm.' + s, 'upperarm.' + s, 'palm.' + s))
    zh = nrm(zj('mcp3') - zj('wrist')); mhx = nrm(mh('finger3-1.' + s) - mh('wrist.' + s))
    handparts = ('palm.' + s, 'forearm.' + s, 'finger1.' + s)
    lat = np.linalg.norm(mh('finger2-1.' + s) - mh('finger5-1.' + s)) / np.linalg.norm(zj('mcp2') - zj('mcp5'))
    seg['hand'] = dict(z=(zj('wrist'), zj('mcp3')), m=(mh('wrist.' + s), mh('finger3-1.' + s)), za=(zpalm, zpalm), ma=(mpalm, mpalm), parts=handparts, lat=lat)
    for f in range(1, 6):
        zpts = ([zj('mc1base'), zj('mcp1'), zj('f1_1'), zj('f1_2')] if f == 1 else [zj(f'mcp{f}'), zj(f'f{f}_1'), zj(f'f{f}_2'), zj(f'f{f}_3')])
        bones = [f'finger{f}-{k}.{s}' for k in (1, 2, 3)]
        for k in range(3):
            z0, z1 = zpts[k], zpts[k + 1]; m0, m1 = mh(bones[k]), mh(bones[k], 't')
            zax, max_ = nrm(z1 - z0), nrm(m1 - m0)
            seg[f'f{f}_{k}'] = dict(z=(z0, z1), m=(m0, m1), za=(perp(rot_between(zh, zax) @ zpalm, zax),) * 2,
                                    ma=(perp(rot_between(mhx, max_) @ mpalm, max_),) * 2, parts=('finger%d.%s' % (f, s), 'palm.' + s))
    # leg
    legp = ('thigh.' + s, 'torso', 'shin.' + s)
    for nm, (za0, za1, mb) in {'thigh': ('hip', 'knee', 'upperleg01'), 'shank': ('knee', 'ankle', 'lowerleg01')}.items():
        z0, z1 = zj(za0), zj(za1); m0, m1 = mh(mb + '.' + s), mh(mb + '.' + s, 't')
        seg[nm] = dict(z=(z0, z1), m=(m0, m1), za=(perp(Z, nrm(z1 - z0)),) * 2, ma=(perp(Z, nrm(m1 - m0)),) * 2,
                       parts=legp if nm == 'thigh' else ('shin.' + s, 'thigh.' + s, 'foot.' + s))
    z0, z1 = zj('ankle'), zj('mtp2'); m0, m1 = mh('foot.' + s), mh('toe2-1.' + s)
    flat = np.linalg.norm(mh('toe1-1.' + s) - mh('toe5-1.' + s)) / np.linalg.norm(zj('mtp1') - zj('mtp5'))
    seg['foot'] = dict(z=(z0, z1), m=(m0, m1), za=(perp(Y, nrm(z1 - z0)),) * 2, ma=(perp(Y, nrm(m1 - m0)),) * 2, parts=('foot.' + s, 'shin.' + s), lat=flat)
    for t in range(1, 6):
        zpts = [zj(f'mtp{t}')] + [ZJ[f't{t}_{k}.{s}'] for k in (1, 2, 3) if f't{t}_{k}.{s}' in ZJ]
        bones = [b for b in (f'toe{t}-{k}.{s}' for k in (1, 2, 3)) if b in BI]
        n = min(len(zpts) - 1, len(bones))
        for k in range(n):
            z0, z1 = zpts[k], zpts[k + 1]
            if k == n - 1: z1 = zpts[-1]
            m0, m1 = mh(bones[k]), mh(bones[k], 't')
            if k == n - 1: m1 = mh(bones[-1], 't')
            seg[f't{t}_{k}'] = dict(z=(z0, z1), m=(m0, m1), za=(perp(Y, nrm(z1 - z0)),) * 2, ma=(perp(Y, nrm(m1 - m0)),) * 2, parts=('foot.' + s,))
    return seg


SEG = {'L': segments('L'), 'R': segments('R')}
ORDW = {'first': 1, 'second': 2, 'third': 3, 'fourth': 4, 'fifth': 5}
TRUNK_BONES = re.compile(r'rib|sternum|Xiphoid|Vertebra [TL]|Vertebra C7|Sacrum|Coccyx|Scapula|Clavicle|Hip bone')


OVERRIDE = {'HT1': 'upperarm', 'ST10': 'head'}


def segment_of(p):
    b = re.sub(r'\.(l|r)$', '', p['nearest_bone'])
    if p['code'] in OVERRIDE: return OVERRIDE[p['code']]
    if b == 'Hip bone' and abs(p['pos'][0]) > 20 and p['pos'][1] / 1000 < ZJ['hip.L'][1] - 0.05: return 'thigh'  # inner thigh and gluteal fold
    m = re.match(r'(Proximal|Middle|Distal) phalanx of (\w+) finger of (hand|foot)', b)
    if m:
        k = {'Proximal': 0, 'Middle': 1, 'Distal': 2}[m.group(1)]; f = ORDW[m.group(2)]
        if m.group(3) == 'hand':  # thumb segments: f1_0 metacarpal, f1_1 proximal, f1_2 distal phalanx
            return f'f1_{1 if k == 0 else 2}' if f == 1 else f'f{f}_{k}'
        return f't1_{0 if k == 0 else 1}' if f == 1 else f't{f}_{k}'
    if b == 'First metacarpal bone': return 'f1_0'
    if 'metacarpal' in b or re.search(r'Lunate|Pisiform|Trapezium|Scaphoid|Capitate|Hamate|Triquetrum|Trapezoid', b): return 'hand'
    if b == 'Humerus': return 'upperarm'
    if b in ('Radius', 'Ulna'): return 'forearm'
    if b in ('Femur', 'Patella'): return 'thigh'
    if b in ('Tibia', 'Fibula'): return 'shank'
    if re.search(r'Talus|Calcaneus|Navicular|Cuboid|cuneiform|metatarsal', b): return 'foot'
    if TRUNK_BONES.search(b): return 'trunk'
    return 'head'


# ---------------------------------------------------------------- trunk and head: height anchors, widths and depths per height
def band_z(V, y, xw, yw):
    m = (np.abs(V[:, 0]) < xw) & (np.abs(V[:, 1] - y) < yw)
    if m.sum() < 2: return None
    z = V[m, 2]; return z.max(), z.min()


ZH = {'hip': (ZJ['hip.L'][1] + ZJ['hip.R'][1]) / 2, 'sh': (ZJ['shoulder.L'][1] + ZJ['shoulder.R'][1]) / 2, 'c7': ZJ['C7'][1],
      'c1': None, 'top': ZV[:, 1].max()}
MHH = {'hip': mh('upperleg01.L')[1], 'sh': mh('upperarm01.L')[1], 'c7': mh('neck01')[1], 'c1': mh('head')[1], 'top': MV[:, 1].max()}
G = read_glb(ACU + '/data/body/bone.glb'); ZH['c1'] = G['Atlas (C1)'][0][:, 1].mean() / 1000; del G
TRUNK_ANCH = ['hip', 'c7']; HEAD_ANCH = ['c7', 'c1', 'top']


def ymap(y, anch):
    zs = np.array([ZH[a] for a in anch]); ms = np.array([MHH[a] for a in anch])
    if y <= zs[0]: return ms[0] + (y - zs[0]) * (ms[1] - ms[0]) / (zs[1] - zs[0])
    if y >= zs[-1]: return ms[-1] + (y - zs[-1]) * (ms[-1] - ms[-2]) / (zs[-1] - zs[-2])
    return float(np.interp(y, zs, ms))


MTRUNK = ('torso', 'neck', 'upperarm.L', 'upperarm.R', 'thigh.L', 'thigh.R')
MHEAD = ('head', 'neck', 'torso')


def depth(body, y, head):
    """front and back of the midline at height y, by rays from outside the body (x = 0); steps up if the midline misses (between the legs)"""
    for k in range(80):
        yy = y + 0.005 * ((k + 1) // 2) * (1 if k % 2 else -1) * (1 if y < 1.0 else -1)
        if body == 'z':
            f, b = zray(np.array([1e-4, yy, 1.0]), -Z), zray(np.array([1e-4, yy, -1.0]), Z)
        else:
            parts = MHEAD if head else MTRUNK
            f, b = mray(np.array([1e-4, yy, 1.0]), -Z, parts), mray(np.array([1e-4, yy, -1.0]), Z, parts)
        if np.isfinite(f) and np.isfinite(b): return 1.0 - f, b - 1.0
    raise ValueError('no section near %.3f' % y)


def section(body, y, head):
    """centre z, front and back half-depths, half-width at height y"""
    zmax, zmin = depth(body, y, head)
    zc = (zmax + zmin) / 2
    o = np.array([0, y, zc])
    w = zray(o, X) if body == 'z' else mray(o, X, MHEAD if head else MTRUNK)
    return zc, zmax - zc, zc - zmin, w


def trunk_lat_scale(f):
    """lateral scale of the trunk at anchor fraction f (0 = hip level, 1 = shoulder level), from widths at sampled heights"""
    fs = [-0.15, 0.0, 0.25, 0.5, 0.75]; r = []
    for g in fs:
        yz = ZH['hip'] + g * (ZH['sh'] - ZH['hip']); ym = MHH['hip'] + g * (MHH['sh'] - MHH['hip'])
        r.append(section('m', ym, False)[3] / section('z', yz, False)[3])
    rs = abs(mh('upperarm01.L')[0]) / abs(ZJ['shoulder.L'][0])
    fs.append(1.0); r.append(rs)
    return float(np.interp(f, fs, r))


LAT_CACHE = {}


def map_axial(p, n, head):
    anch = HEAD_ANCH if head else TRUNK_ANCH
    y = p[1]; y2 = ymap(y, anch)
    zc, df, db, w = section('z', y, head); mzc, mdf, mdb, mw = section('m', y2, head)
    if head:
        sx = mw / w
    else:
        f = round((y - ZH['hip']) / (ZH['sh'] - ZH['hip']), 2)
        sx = LAT_CACHE.setdefault(f, trunk_lat_scale(f))
    dz = p[2] - zc; sz = (mdf / df) if dz > 0 else (mdb / db)
    sz = float(np.clip(sz, 0.6, 1.6)); sx = float(np.clip(sx, 0.6, 1.6))
    sy = (ymap(y + 0.01, anch) - y2) / 0.01
    T = np.array([p[0] * sx, y2, mzc + dz * sz])
    N = nrm(np.array([n[0] / sx, n[1] / sy, n[2] / sz]))
    return T, N, (MHEAD if head else MTRUNK)


def map_segment(p, n, sg):
    z0, z1 = sg['z']; m0, m1 = sg['m']
    zu = z1 - z0; L = np.linalg.norm(zu); zu = zu / L
    mu = m1 - m0; Lm = np.linalg.norm(mu); mu = mu / Lm
    t = float((p - z0) @ zu / L)
    tc = min(1, max(0, t))
    za = perp((1 - tc) * sg['za'][0] + tc * sg['za'][1], zu); zl = np.cross(zu, za)
    ma = perp((1 - tc) * sg['ma'][0] + tc * sg['ma'][1], mu); ml = np.cross(mu, ma)
    c = z0 + t * L * zu; cm = m0 + t * Lm * mu
    w = p - c; wa, wl = w @ za, w @ zl
    # cross-section radii on both bodies, in the directions the point lies
    da = za * np.sign(wa or 1); dl = zl * np.sign(wl or 1)
    ra_z, rl_z = zray(c, da), zray(c, dl)
    mda = ma * np.sign(wa or 1); mdl = ml * np.sign(wl or 1)
    ra_m, rl_m = mray(cm, mda, sg['parts']), mray(cm, mdl, sg['parts'])
    sa = ra_m / ra_z if np.isfinite(ra_m) and np.isfinite(ra_z) else Lm / L
    sl = sg['lat'] if sg.get('lat') else (rl_m / rl_z if np.isfinite(rl_m) and np.isfinite(rl_z) else Lm / L)
    sa = float(np.clip(sa, 0.6, 1.6)); sl = float(np.clip(sl, 0.6, 1.6))
    T = cm + wa * sa * ma + wl * sl * ml
    nu, na, nl = n @ zu, n @ za, n @ zl
    N = nrm(nu / (Lm / L) * mu + na / sa * ma + nl / sl * ml)
    return T, N, sg['parts']


def project(T, N, parts, cos_min=0.3, midline=False):
    m = MASKS.setdefault(parts, tri_part_mask(parts))
    idx = np.nonzero(m)[0]
    pts, bary = closest_on_tris(T, MA[idx], MB[idx], MC[idx])
    d = np.linalg.norm(pts - T, axis=1)
    if midline: d = d + 10 * np.abs(pts[:, 0])  # stay on the mid-sagittal plane
    agree = MN[idx] @ N > cos_min
    if not agree.any(): agree[:] = True
    d2 = np.where(agree, d, np.inf); k = int(np.argmin(d2))
    return int(idx[k]), bary[k], pts[k], float(d[k])


def znormal(p):
    pts, _ = closest_on_tris(p, ZA, ZB, ZC); k = int(np.argmin(np.linalg.norm(pts - p, axis=1)))
    return ZN[k], float(np.linalg.norm(pts[k] - p))


def map_point(pz, seg_name, side, force_seg=None, midline=False):
    n, dz = znormal(pz)
    sg = force_seg or seg_name
    if sg in ('trunk', 'head'):
        T, N, parts = map_axial(pz, n, sg == 'head')
    else:
        T, N, parts = map_segment(pz, n, SEG[side][sg])
    if midline: T[0] = 0; N[0] = 0; N = nrm(N)
    tri, b, q, d = project(T, N, parts, midline=midline)
    d = float(np.linalg.norm(q - T))
    return dict(tri=tri, b=b, q=q, d=d, seg=sg, T=T)


if __name__ == '__main__':
    import face
    P = json.load(open(ACU + '/data/points.json'))['points']
    out = {}
    for p in P:
        # a place's side is the side of the body it is on (Acu361 stores LI20 crossed over: its LI20_L lies on the right)
        s = 'M' if p['side'] == 'M' else ('L' if p['pos'][0] > 0 else 'R')
        side = 'R' if s == 'R' else 'L'
        pz = np.array(p['pos']) / 1000
        sg = segment_of(p)
        r = map_point(pz, sg, side, midline=s == 'M')
        out[p['code'] + '_' + s] = dict(code=p['code'], side=s, seg=r['seg'], tri=r['tri'], b=[float(x) for x in r['b']], q=[float(x) for x in r['q']], d=r['d'], z=[float(x) for x in pz])
    cun = np.linalg.norm(np.array(out['ST8_L']['q']) - np.array(out['ST8_R']['q'])) / 9  # the head's cun: ST8 to ST8 is 9 cun
    Lm, A, moved = face.refine(sys.modules[__name__], out, cun)
    json.dump(out, open(WORK + '/mapped.json', 'w'))
    json.dump({'cun': cun, 'landmarks': {k: (v.tolist() if hasattr(v, 'tolist') else v) for k, v in Lm.items()}, 'anchors': A}, open(WORK + '/face.json', 'w'))
    ds = np.array([o['d'] for o in out.values()])
    print(len(out), 'places; projection distance median %.1f mm, 95%% %.1f mm, max %.1f mm' % (np.median(ds) * 1000, np.percentile(ds, 95) * 1000, ds.max() * 1000))
    print('head cun %.1f mm; face registration moved %d head places, median %.1f mm, max %.1f mm (%s)' % (cun * 1000, len(moved), np.median(list(moved.values())) * 1000,
          max(moved.values()) * 1000, max(moved, key=moved.get)))
