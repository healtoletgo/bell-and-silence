"""Fit the Z-Anatomy skeleton (Acu361's bone layer, CC BY-SA) inside our body, in its rest pose, at the default shape.

- Each bone gets one id in plain English and one rig bone of body.bin that it rides.
- Bones are decimated first, in their own space.
- Limb bones are placed by their segment, as the acupoints are: fraction along the segment, offset across it in the
  segment's anatomical frame, with the cross-section scaled once per segment.
- Trunk, head and girdle bones are placed by one thin-plate warp: Acu361's trunk and head acupoints -> our mapped places
  (skin correspondences), and Acu361's hip and shoulder joint centres -> our rig's pivots, so the pelvis and the
  shoulder blades meet the femur and humerus.
- Finally, vertices that come out of the skin or within 1.5 mm of it are pulled 1.5 mm under it.
Writes <work>/bones_fit.npz and prints the clearance table."""
import json, os, re, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
ACUB = os.path.join(HERE, '..', 'acupoints-build')
sys.argv = [sys.argv[0], ACUB] + sys.argv[1:]
sys.path.insert(0, ACUB)
import mapper as M                       # our body, its skeleton and segments, Acu361's joints (same as the acupoints)
from common import ACU, WORK, read_glb
from geom import nrm, perp, ray_first, closest_on_tris
import fast_simplification
from scipy.spatial import cKDTree

BUDGET = int(os.environ.get('BONE_TRIS', 56000))
G = read_glb(ACU + '/data/body/bone.glb')
ORD = {'first': 1, 'second': 2, 'third': 3, 'fourth': 4, 'fifth': 5}
FINGER = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'little'}
NUM = {w: i + 1 for i, w in enumerate('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split())}
SKULL = re.compile(r'^(Frontal bone|Occipital bone|Sphenoid bone|Ethmoid bone|Vomer|(Parietal|Temporal|Nasal|Lacrimal|Maxilla|Zygomatic|Palatine) bone|Maxilla|Lacrimal bone|Nasal bone|Zygomatic bone|Palatine bone)(\.[lr])?$')
DROP = re.compile(r'tooth|incisor|canine|premolar|molar|Incus|Malleus|Stapes|Sinus|cells of ethmoid|concha', re.I)


def bone_id(name):
    """Z-Anatomy name -> (our id, side or None); None to drop"""
    if DROP.search(name): return None
    m = re.match(r'^(.*?)(\.([lr]))?$', name); base, side = m.group(1), (m.group(3) or '').upper()
    sfx = '.' + side if side else ''
    if SKULL.match(name) or base in ('Maxilla', 'Lacrimal bone', 'Nasal bone', 'Zygomatic bone', 'Palatine bone', 'Parietal bone', 'Temporal bone'): return 'skull'
    if base == 'Mandible': return 'mandible'
    if base == 'Hyoid bone': return 'hyoid'
    if base == 'Atlas (C1)': return 'C1'
    if base == 'Axis (C2)': return 'C2'
    v = re.match(r'Vertebra ([CTL]\d+)', base)
    if v: return v.group(1)
    if base in ('Sacrum', 'Coccyx'): return base.lower()
    r = re.match(r'(\w+) rib$', base)
    if r: return f'rib{NUM[r.group(1).lower()]}{sfx}'
    if base in ('Manubrium of sternum', 'Body of sternum', 'Xiphoid process'): return 'sternum'
    if base in ('Clavicle', 'Scapula', 'Humerus', 'Radius', 'Ulna', 'Femur', 'Patella', 'Tibia', 'Fibula', 'Talus', 'Calcaneus'): return base.lower() + sfx
    if base == 'Hip bone': return 'hipbone' + sfx
    c = re.match(r'(Scaphoid|Lunate|Triquetrum|Pisiform|Trapezium|Trapezoid|Capitate|Hamate|Navicular|Cuboid) bone$', base)
    if c: return c.group(1).lower() + sfx
    c = re.match(r'(Medial|Intermediate|Lateral) cuneiform bone$', base)
    if c: return 'cuneiform-' + c.group(1).lower() + sfx
    c = re.match(r'(\w+) (metacarpal|metatarsal) bone$', base)
    if c: return f'{c.group(2)}{ORD[c.group(1).lower()]}{sfx}'
    c = re.match(r'(Proximal|Middle|Distal) phalanx of (\w+) finger of (hand|foot)$', base)
    if c:
        k, f = c.group(1).lower(), ORD[c.group(2)]
        return (f'{FINGER[f]}-{k}' if c.group(3) == 'hand' else f'toe{f}-{k}') + sfx
    if base == 'Sesamoid bones of foot': return 'sesamoids' + sfx
    raise KeyError(name)


# ---------------------------------------------------------------- which segment places a bone, and which rig bone it rides
def placement(i):
    """id -> (segment name or 'warp', rig bone name)"""
    s = i[-1] if i.endswith(('.L', '.R')) else None; b = i[:-2] if s else i; S = '.' + s if s else ''
    if b == 'humerus': return 'upperarm', 'upperarm01' + S
    if b == 'ulna': return 'forearm', 'lowerarm01' + S
    if b == 'radius': return 'forearm', 'lowerarm02' + S
    if b in ('scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate'): return 'hand', 'wrist' + S
    m = re.match(r'metacarpal(\d)', b)
    if m:
        f = int(m.group(1)); return ('f1_0', 'finger1-1' + S) if f == 1 else ('hand', f'metacarpal{f - 1}' + S)
    for f, w in FINGER.items():
        m = re.match(w + r'-(proximal|middle|distal)$', b)
        if m:
            k = {'proximal': 0, 'middle': 1, 'distal': 2}[m.group(1)]
            if f == 1: k = {0: 1, 2: 2}[k]
            return f'f{f}_{k}', f'finger{f}-{k + 1}' + S if f != 1 else f'finger1-{k + 1}' + S
    if b in ('femur', 'patella'): return 'thigh', 'upperleg01' + S
    if b in ('tibia', 'fibula'): return 'shank', 'lowerleg01' + S
    if b in ('talus', 'calcaneus', 'navicular', 'cuboid', 'sesamoids') or b.startswith(('cuneiform', 'metatarsal')): return 'foot', 'foot' + S
    m = re.match(r'toe(\d)-(proximal|middle|distal)$', b)
    if m:
        t, k = int(m.group(1)), {'proximal': 0, 'middle': 1, 'distal': 2}[m.group(2)]
        if t == 1: k = min(k, 1)
        return f't{t}_{k}', f'toe{t}-{k + 1}' + S
    if b in ('clavicle', 'scapula'): return 'warp', 'clavicle' + S
    if b in ('hipbone', 'sacrum', 'coccyx'): return 'warp', 'root'
    if b == 'skull': return 'warp', 'head'
    if b == 'mandible': return 'warp', 'jaw'
    if b == 'sternum': return 'warp', 'spine01'
    return 'warp', None  # vertebrae, ribs, hyoid: by height, below


# ---------------------------------------------------------------- gather, merge, decimate (in Z-Anatomy's space, metres)
parts = {}
for name, (V, F) in G.items():
    i = bone_id(name)
    if i is None: continue
    parts.setdefault(i, []).append((V / 1000, F))
bones = {}
for i, lst in parts.items():
    V = np.vstack([v for v, _ in lst]); off = np.cumsum([0] + [len(v) for v, _ in lst[:-1]])
    F = np.vstack([f + o for (_, f), o in zip(lst, off)])
    bones[i] = (V, F)


def area(V, F):
    return 0.5 * np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1).sum()


A = {i: area(*vf) for i, vf in bones.items()}
w = {i: a ** 0.75 for i, a in A.items()}
for i in w:
    if i in ('skull', 'mandible') or i.startswith('hipbone'): w[i] *= 1.6  # keep the skull and pelvis readable
W = sum(w.values())
dec = {}
for i in sorted(bones):
    V, F = bones[i]
    target = int(max(80, min(len(F), BUDGET * w[i] / W)))
    if target < len(F):
        V2, F2 = fast_simplification.simplify(V.astype(np.float32), F.astype(np.int32), target_reduction=1 - target / len(F), agg=5)
        V2, F2 = V2.astype(np.float64), F2.astype(np.int64)
    else:
        V2, F2 = V, F
    used = np.unique(F2); remap = -np.ones(len(V2), np.int64); remap[used] = np.arange(len(used))
    dec[i] = (V2[used], remap[F2])
print(len(dec), 'bones;', sum(len(f) for _, f in dec.values()), 'triangles after decimation (from', sum(len(f) for _, f in bones.values()), ')')


# ---------------------------------------------------------------- limb segments: one map per segment
def seg_scales(sg):
    z0, z1 = sg['z']; m0, m1 = sg['m']
    zu, mu = nrm(z1 - z0), nrm(m1 - m0)
    za, ma = perp(sg['za'][0] * 0.5 + sg['za'][1] * 0.5, zu), perp(sg['ma'][0] * 0.5 + sg['ma'][1] * 0.5, mu)
    zl, ml = np.cross(zu, za), np.cross(mu, ma)
    c, cm = (z0 + z1) / 2, (m0 + m1) / 2
    r = lambda f, o, d: f(o, d) if f is M.zray else f(o, d, sg['parts'])
    sa = np.mean([M.mray(cm, s * ma, sg['parts']) / M.zray(c, s * za) for s in (1, -1)])
    sl = sg.get('lat') or np.mean([M.mray(cm, s * ml, sg['parts']) / M.zray(c, s * zl) for s in (1, -1)])
    L = np.linalg.norm(m1 - m0) / np.linalg.norm(z1 - z0)
    ok = lambda x: float(np.clip(x, 0.6, 1.6)) if np.isfinite(x) else L
    return ok(sa), ok(sl)


SCALES = {}


def seg_map(P, side, name):
    sg = M.SEG[side][name]
    if (side, name) not in SCALES: SCALES[(side, name)] = seg_scales(sg)
    sa, sl = SCALES[(side, name)]
    z0, z1 = sg['z']; m0, m1 = sg['m']
    zu = z1 - z0; L = np.linalg.norm(zu); zu = zu / L
    mu = m1 - m0; Lm = np.linalg.norm(mu); mu = mu / Lm
    t = (P - z0) @ zu / L; tc = np.clip(t, 0, 1)[:, None]
    za = nrm((1 - tc) * sg['za'][0] + tc * sg['za'][1]); za = nrm(za - (za @ zu)[:, None] * zu); zl = np.cross(zu, za)
    ma = nrm((1 - tc) * sg['ma'][0] + tc * sg['ma'][1]); ma = nrm(ma - (ma @ mu)[:, None] * mu); ml = np.cross(mu, ma)
    w_ = P - (z0 + t[:, None] * L * zu)
    wa, wl = (w_ * za).sum(1), (w_ * zl).sum(1)
    return m0 + (t * Lm)[:, None] * mu + (wa * sa)[:, None] * ma + (wl * sl)[:, None] * ml


# ---------------------------------------------------------------- trunk and head: a thin-plate warp from skin correspondences and the hip and shoulder joints
mapped = json.load(open(WORK + '/mapped.json'))
src, dst = [], []
for k, o in mapped.items():
    if o['seg'] in ('trunk', 'head'): src.append(o['z']); dst.append(o['q'])
for j, b in [('hip.L', 'upperleg01.L'), ('hip.R', 'upperleg01.R'), ('shoulder.L', 'upperarm01.L'), ('shoulder.R', 'upperarm01.R')]:
    src.append(M.ZJ[j]); dst.append(M.mh(b))
SRC, DST = np.array(src), np.array(dst)
n = len(SRC)
K = np.linalg.norm(SRC[:, None] - SRC[None], axis=2)
Pm = np.hstack([np.ones((n, 1)), SRC])
L_ = np.zeros((n + 4, n + 4)); L_[:n, :n] = K + 1e-4 * np.eye(n); L_[:n, n:] = Pm; L_[n:, :n] = Pm.T
Y = np.vstack([DST, np.zeros((4, 3))])
TPS = np.linalg.solve(L_, Y)


def warp(P):
    out = np.zeros((len(P), 3))
    for s in range(0, len(P), 4000):
        Q = P[s:s + 4000]
        out[s:s + 4000] = np.linalg.norm(Q[:, None] - SRC[None], axis=2) @ TPS[:n] + np.hstack([np.ones((len(Q), 1)), Q]) @ TPS[n:]
    return out


# rig bone for vertebrae, ribs and hyoid: the spine or neck bone at that height
CHAIN = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
CH_Y = [M.mh(b)[1] for b in CHAIN]


def by_height(y):
    k = int(np.searchsorted(CH_Y, y, side='right')) - 1
    return CHAIN[max(0, min(k, len(CHAIN) - 1))]


fit = {}
for i, (V, F) in dec.items():
    seg, rig = placement(i)
    side = i[-1] if i.endswith(('.L', '.R')) else None
    P = warp(V) if seg == 'warp' else seg_map(V, side, seg)
    fit[i] = [P, F, rig]
for i in fit:
    if fit[i][2] is None:
        if not i.startswith('rib'): fit[i][2] = by_height(fit[i][0][:, 1].mean())
for i in fit:
    if i.startswith('rib'):
        fit[i][2] = 'spine01'  # the rib cage is one rigid piece on the chest bone, with the sternum

# ---------------------------------------------------------------- clearance: signed distance to our outer skin (negative inside)
SK = np.nonzero(M.OUTER)[0]
SA, SB, SC = M.MA[SK], M.MB[SK], M.MC[SK]
tree = cKDTree((SA + SB + SC) / 3)


DEPTH = 0.0015


def signed(P):
    d = np.empty(len(P)); q = np.empty((len(P), 3)); nn = np.empty((len(P), 3))
    _, idx = tree.query(P, k=12)
    for j, p in enumerate(P):
        c = idx[j]; pts, _ = closest_on_tris(p, SA[c], SB[c], SC[c]); e = np.linalg.norm(pts - p, axis=1); k = int(np.argmin(e))
        nrm_ = M.MN[SK[c[k]]]; s = np.sign((p - pts[k]) @ nrm_) or -1
        d[j] = s * e[k]; q[j] = pts[k]; nn[j] = nrm_
    near = np.nonzero(d > -2 * DEPTH)[0]          # near the skin, the normal's sign can lie (ears, nostrils): ask the winding number
    if len(near): d[near] = np.where(winding(P[near]) > 0.5, -1, 1) * np.abs(d[near])
    return d, q, nn


WA, WB, WC = M.MA, M.MB, M.MC                     # every body triangle, face included


def winding(P):
    """generalised winding number of the whole body surface around each point (about 1 inside, 0 outside)"""
    w = np.empty(len(P))
    for j, p in enumerate(P):
        a, b, c = WA - p, WB - p, WC - p
        la, lb, lc = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1), np.linalg.norm(c, axis=1)
        num = np.einsum('ij,ij->i', a, np.cross(b, c))
        den = la * lb * lc + np.einsum('ij,ij->i', a, b) * lc + np.einsum('ij,ij->i', b, c) * la + np.einsum('ij,ij->i', c, a) * lb
        w[j] = abs(2 * np.arctan2(num, den).sum() / (4 * np.pi))
    return w


report = []
for i in sorted(fit):
    P = fit[i][0]
    d, q, nn = signed(P)
    worst = int(np.argmax(d))
    report.append((float(d[worst]), i, int((d > -DEPTH).sum()), len(P)))
    bad = d > -DEPTH
    if bad.any():
        P[bad] = q[bad] - nn[bad] * DEPTH
    fit[i][0] = P
report.sort(reverse=True)
print('clearance before the pull-in (signed mm, + is outside the skin): worst five')
for d, i, nb, nv in report[:5]: print(f'  {i}: {d * 1000:+.1f} mm; {nb} of {nv} vertices within 1.5 mm or out')
print('bones with any vertex pulled in:', sum(1 for r in report if r[2]), 'of', len(report), '; vertices pulled:', sum(r[2] for r in report), 'of', sum(r[3] for r in report))
after = max(float(signed(fit[i][0])[0].max()) for i in fit)
print(f'after: worst {after * 1000:+.2f} mm')
np.savez(WORK + '/bones_fit.npz', ids=np.array(sorted(fit)), rig=np.array([fit[i][2] for i in sorted(fit)]),
         **{f'v_{k}': fit[i][0] for k, i in enumerate(sorted(fit))}, **{f'f_{k}': fit[i][1] for k, i in enumerate(sorted(fit))},
         report=np.array([[r[0], r[2], r[3]] for r in report]), report_ids=np.array([r[1] for r in report]))
json.dump({'scales': {f'{s}:{n}': v for (s, n), v in SCALES.items()}, 'landmarks': n}, open(WORK + '/bones_fit.json', 'w'))
