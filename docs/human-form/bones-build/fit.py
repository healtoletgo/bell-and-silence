"""Fit the Z-Anatomy skeleton (Acu361's bone layer, CC BY-SA) inside our body, in its rest pose, at the default shape.

- Each bone gets one id in plain English and one rig bone of body.bin that it rides.
- Bones are decimated first, in their own space.
- Limb bones are placed by their segment, as the acupoints are: fraction along the segment, offset across it in the
  segment's anatomical frame, with the cross-section scaled once per segment.
- Trunk, head and girdle bones are placed by one thin-plate warp: Acu361's trunk and head acupoints -> our mapped places
  (skin correspondences), and Acu361's hip and shoulder joint centres -> the explorer's pivots (rig.py), so the pelvis and the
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
sys.path.insert(0, HERE)
from rig import explorer_rest
RIG = explorer_rest(M.BD)                # the joints the explorer turns about: the shoulder at its one centre (body.bin's joints)
for _s in ('L', 'R'):                    # the humerus runs from that centre, as the arm turns about it (the acupoints keep body.bin's joints)
    M.SEG[_s]['upperarm']['m'] = (RIG[M.BI['upperarm01.' + _s]].copy(), M.SEG[_s]['upperarm']['m'][1])
from common import ACU, WORK, read_glb
from geom import nrm, perp, ray_first, closest_on_tris
import fast_simplification
from scipy.spatial import cKDTree

BUDGET = int(os.environ.get('BONE_TRIS', 56000))
G = read_glb(ACU + '/data/body/bone.glb')
ORD = {'first': 1, 'second': 2, 'third': 3, 'fourth': 4, 'fifth': 5}
NUM = {w: i + 1 for i, w in enumerate('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split())}
SKULL = re.compile(r'^(Frontal bone|Occipital bone|Sphenoid bone|Ethmoid bone|Vomer|(Parietal|Temporal|Nasal|Lacrimal|Maxilla|Zygomatic|Palatine) bone|Maxilla|Lacrimal bone|Nasal bone|Zygomatic bone|Palatine bone)(\.[lr])?$')
DROP = re.compile(r'Incus|Malleus|Stapes|Sinus|cells of ethmoid|concha', re.I)
TOOTH = re.compile(r'^(Upper|Lower) .*(incisor|canine|premolar|molar)', re.I)
TEETH_TRIS = int(os.environ.get('TEETH_TRIS', 3000))  # the teeth's own budget, apart from the bones' (so the bones decimate as before)


def bone_id(name):
    """Z-Anatomy name -> (our id, side or None); None to drop"""
    if DROP.search(name): return None
    t = TOOTH.match(name)
    if t: return 'teeth-' + t.group(1).lower()   # the upper teeth join the skull, the lower the mandible (after the fit)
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
        return f"{'finger' if c.group(3) == 'hand' else 'toe'}{f}-{k}" + sfx
    if base == 'Sesamoid bones of foot': return None  # two 5 mm bones outside the standard 206
    raise KeyError(name)


# ---------------------------------------------------------------- which segment places a bone, and which rig bone it rides
def placement(i):
    """id -> (segment name or 'warp', rig bone name)"""
    s = i[-1] if i.endswith(('.L', '.R')) else None; b = i[:-2] if s else i; S = '.' + s if s else ''
    if b == 'humerus': return 'upperarm', 'upperarm01' + S
    if b == 'ulna': return 'forearm', 'lowerarm01' + S
    if b == 'radius': return 'forearm', 'lowerarm01' + S   # with the ulna; the page turns it about its own axis by the forearm's twist
    if b in ('scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate'): return 'hand', 'wrist' + S
    m = re.match(r'metacarpal(\d)', b)
    if m:
        f = int(m.group(1)); return ('f1_0', 'finger1-1' + S) if f == 1 else ('hand', f'metacarpal{f - 1}' + S)
    m = re.match(r'finger(\d)-(proximal|middle|distal)$', b)
    if m:
        f, k = int(m.group(1)), {'proximal': 0, 'middle': 1, 'distal': 2}[m.group(2)]
        if f == 1: k = {0: 1, 2: 2}[k]   # the thumb's metacarpal rides finger1-1, its two phalanges finger1-2 and finger1-3
        return f'f{f}_{k}', f'finger{f}-{k + 1}' + S
    if b in ('femur', 'patella'): return 'thigh', 'upperleg01' + S
    if b in ('tibia', 'fibula'): return 'shank', 'lowerleg01' + S
    if b in ('talus', 'calcaneus', 'navicular', 'cuboid') or b.startswith(('cuneiform', 'metatarsal')): return 'foot', 'foot' + S
    m = re.match(r'toe(\d)-(proximal|middle|distal)$', b)
    if m:
        t, k = int(m.group(1)), {'proximal': 0, 'middle': 1, 'distal': 2}[m.group(2)]
        if t == 1: k = min(k, 1)
        return f't{t}_{k}', f'toe{t}-{k + 1}' + S
    if b == 'clavicle': return 'warp', 'clavicle' + S
    if b == 'scapula': return 'warp', 'scapula' + S   # the blade rides its own (derived) joint
    if b in ('hipbone', 'sacrum', 'coccyx'): return 'warp', 'root'
    if b in ('skull', 'teeth-upper'): return 'warp', 'head'
    if b == 'teeth-lower': return 'warp', 'jaw'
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
TEETH = ('teeth-upper', 'teeth-lower')
W = sum(v for i, v in w.items() if i not in TEETH); WT = sum(w[i] for i in TEETH)
dec = {}
for i in sorted(bones):
    V, F = bones[i]
    target = int(max(80, min(len(F), (TEETH_TRIS * w[i] / WT) if i in TEETH else (BUDGET * w[i] / W))))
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


def head_on_centre(P, side):
    """the humeral head's centre (a sphere fitted to the top 3.5 cm, medial of 2 cm past the joint) onto the arm's pivot exactly, by a
    shear that fades to nothing at the elbow, so the arm turns about its own head"""
    j, e = RIG[M.BI['upperarm01.' + side]], RIG[M.BI['lowerarm01.' + side]]; sx = 1 if side == 'L' else -1
    Q = P[(P[:, 1] > P[:, 1].max() - 0.035) & (P[:, 0] * sx < j[0] * sx + 0.02)]
    x = np.linalg.lstsq(np.hstack([2 * Q, np.ones((len(Q), 1))]), (Q * Q).sum(1), rcond=None)[0]
    u = (e - j) / np.linalg.norm(e - j); t = np.clip((P - j) @ u / np.linalg.norm(e - j), 0, 1)
    return P + (1 - t)[:, None] * (j - x[:3])[None]


# ---------------------------------------------------------------- trunk and head: a thin-plate warp from skin correspondences and the hip and shoulder joints
mapped = json.load(open(WORK + '/mapped.json'))
src, dst = [], []
for k, o in mapped.items():
    if o['seg'] in ('trunk', 'head'): src.append(o['z']); dst.append(o['q'])
for j, b in [('hip.L', 'upperleg01.L'), ('hip.R', 'upperleg01.R'), ('shoulder.L', 'upperarm01.L'), ('shoulder.R', 'upperarm01.R')]:
    src.append(M.ZJ[j]); dst.append(RIG[M.BI[b]].copy())  # the shoulder blade's glenoid and the pelvis's socket meet the explorer's pivots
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
    if seg == 'upperarm': P = head_on_centre(P, side)
    fit[i] = [P, F, rig]
for i in fit:
    if fit[i][2] is None and not i.startswith('rib'): fit[i][2] = by_height(fit[i][0][:, 1].mean())
for i in fit:
    if i.startswith('rib'): fit[i][2] = fit['T' + re.match(r'rib(\d+)', i).group(1)][2]  # a rib moves with its own vertebra's joint

# ---------------------------------------------------------------- the skull and mandible to the head's soft-tissue depths
# The thin-plate warp places the skull by skin correspondences, which leaves the vault's tissue thin (3-4 mm) and the face's thick
# (the cheekbone 16 mm, the jaw's angle 21 mm, the nasion 23 mm). Forensic facial tissue-depth tables (adult means, e.g. Rhine and
# Campbell's and Stephan's pooled tables; values rounded) give the depth from the skin, along its inward normal, to the bone at
# standard landmarks. Each landmark below is a point on our skin (the default shape, face on); the bone is moved so that it lies
# at that depth, by one smooth thin-plate field shared by the skull and the mandible (so the jaw joint stays together), anchored
# where the skull meets the spine. Where the skin's inward ray finds no bone within 4 cm (the cheek's hollow) nothing is asked.
TISSUE = [  # name, skin point (x >= 0, m, rest pose, face on), depth (m)
    ('vertex', (0.0, 1.676, 0.063), 0.0060), ('frontal eminence', (0.030, 1.655, 0.110), 0.0050), ('supraglabella', (0.0, 1.620, 0.140), 0.0045),
    ('glabella', (0.0, 1.583, 0.146), 0.0055), ('nasion', (0.0, 1.566, 0.141), 0.0065), ('rhinion', (0.0, 1.548, 0.153), 0.0030),
    ('mid-philtrum', (0.0, 1.512, 0.155), 0.0110), ('chin', (0.0, 1.472, 0.144), 0.0110), ('menton', (0.0, 1.452, 0.125), 0.0070),
    ('supraorbital', (0.034, 1.586, 0.141), 0.0060), ('infraorbital', (0.032, 1.552, 0.134), 0.0080), ('cheekbone', (0.052, 1.548, 0.118), 0.0070),
    ('zygomatic arch', (0.066, 1.557, 0.084), 0.0070), ('jaw angle', (0.052, 1.482, 0.060), 0.0120), ('mid-ramus', (0.060, 1.505, 0.074), 0.0170),
    ('mental foramen', (0.022, 1.472, 0.134), 0.0100), ('side of the head', (0.072, 1.630, 0.057), 0.0060), ('parietal', (0.050, 1.665, 0.020), 0.0060),
    ('back of the head', (0.0, 1.634, -0.038), 0.0060), ('inion', (0.0, 1.598, -0.048), 0.0070), ('temple', (0.064, 1.600, 0.100), 0.0080)]
def _refit_head():
    import trimesh
    sk_tris = np.nonzero(M.OUTER & (M.MA[:, 1] > 1.40))[0]
    skin = trimesh.Trimesh(np.vstack([M.MA[sk_tris], M.MB[sk_tris], M.MC[sk_tris]]), np.arange(3 * len(sk_tris)).reshape(3, -1).T, process=False)
    S_, F_ = fit['skull'][0], fit['skull'][1]; Mn, Fm = fit['mandible'][0], fit['mandible'][1]
    bone = trimesh.Trimesh(np.vstack([S_, Mn]), np.vstack([F_, Fm + len(S_)]), process=False)
    def measure(bone):
      out = []
      for name, q, depth in TISSUE:
        for sx in ((1,) if q[0] == 0 else (1, -1)):
            p0 = np.array(q) * [sx, 1, 1]
            cp, _, ti = trimesh.proximity.closest_point(skin, [p0]); p = cp[0]; n = M.MN[sk_tris[ti[0]]]
            hit, _, _ = bone.ray.intersects_location([p - n * 1e-4], [-n])
            t = np.linalg.norm(hit - p, axis=1).min() if len(hit) else None
            out.append((name, sx, depth, p, n, t))
      return out
    src, dsp, rep = [], [], measure(bone)
    for name, sx, depth, p, n, t in rep:
        # asked only where the bone is found within 4 cm and within 12 mm of its depth: a larger gap is the ray missing the bone it
        # means (the nose's cartilage beyond the nasal bones, the gap between the teeth), not a misplaced skull
        if t is None or t > 0.04 or abs(t - depth) > 0.012: continue
        src.append(p - n * t); dsp.append(n * (t - depth))
    # anchors: where the skull meets the spine (the occipital condyles), and the mandible's condyles in their sockets move as the skull does
    base = S_[np.argsort(S_[:, 1])[:40]]
    for a in base[::8]: src.append(a); dsp.append(np.zeros(3))
    src, dsp = np.array(src), np.array(dsp); n_ = len(src)
    K = np.linalg.norm(src[:, None] - src[None], axis=2)
    Pm = np.hstack([np.ones((n_, 1)), src]); L = np.zeros((n_ + 4, n_ + 4)); L[:n_, :n_] = K + 2e-3 * np.eye(n_); L[:n_, n_:] = Pm; L[n_:, :n_] = Pm.T
    W_ = np.linalg.solve(L, np.vstack([dsp, np.zeros((4, 3))]))
    def field(P): return np.linalg.norm(P[:, None] - src[None], axis=2) @ W_[:n_] + np.hstack([np.ones((len(P), 1)), P]) @ W_[n_:]
    show = lambda r: '; '.join(f"{nm} {t * 1000:.1f}/{d * 1000:.1f}" if t is not None and t < 0.04 else f"{nm} -" for nm, sx, d, p, n, t in r if sx > 0)
    print('soft-tissue depth along the skin normal, before the head refit (mm, measured/target): ' + show(rep))
    fit['skull'][0] = S_ + field(S_); fit['mandible'][0] = Mn + field(Mn)
    for t_ in TEETH: fit[t_][0] = fit[t_][0] + field(fit[t_][0])   # the teeth move with their jaws
    after = trimesh.Trimesh(np.vstack([fit['skull'][0], fit['mandible'][0]]), np.vstack([F_, Fm + len(S_)]), process=False)
    print('soft-tissue depth after (- : no bone within 4 cm; asked only within 12 mm of the target): ' + show(measure(after)))
    for b_ in ('hyoid',):
        if b_ in fit: pass  # the hyoid sits in the neck, below the field's reach: left as fitted
    return src, dsp
_refit_head()


def _occlude():
    """The jaws closed, teeth meeting: the fitted face is shorter than Z-Anatomy's (MakeHuman's head), so its teeth overlap by
    several millimetres. Each set moves along its jaw's vertical, half the overlap each (the upper up, the lower down, their roots
    deeper in the bone), until in every 1 mm column seen from below the lower crowns are 0.3 mm under the upper ones."""
    U, L = fit['teeth-upper'][0], fit['teeth-lower'][0]
    key = lambda P: np.floor(P[:, [0, 2]] / 0.001).astype(np.int64)
    lo_top = {}; up_bot = {}
    for k, y in zip(map(tuple, key(L)), L[:, 1]): lo_top[k] = max(lo_top.get(k, -9), y)
    for k, y in zip(map(tuple, key(U)), U[:, 1]): up_bot[k] = min(up_bot.get(k, 9), y)
    need = max([lo_top[k] - up_bot[k] for k in lo_top if k in up_bot] + [-1]) + 0.0003
    if need > 0: fit['teeth-upper'][0] = U + [0, need / 2, 0]; fit['teeth-lower'][0] = L - [0, need / 2, 0]
    print(f'teeth: the sets overlapped by {need * 1000:.1f} mm; each moved {need * 500:.1f} mm into its jaw')
_occlude()


def _cartilage():
    """Costal cartilage (Z-Anatomy's bone layer has none, so the sternum floated): a tube from each of ribs 1 to 7's front end to the
    sternum's edge at its notch, and from ribs 8 to 10 up to the cartilage above (the costal arch). Each is a smooth curve leaving
    the rib along its own line and meeting the sternum square to its edge, as thick as the rib's end; it is part of its rib's mesh
    (rigid with it), not a bone of its own."""
    st = fit['sternum'][0]; top, bot = st[:, 1].max(), st[:, 1].min(); L = top - bot
    NOTCH = {1: 0.06, 2: 0.22, 3: 0.40, 4: 0.55, 5: 0.67, 6: 0.77, 7: 0.84}    # each notch's height down the sternum, of its length (manubrium, body, xiphoid)
    SEG, SIDES = 12, 8
    made = {}
    for side, sx in (('L', 1), ('R', -1)):
        for n in range(1, 11):
            rid = f'rib{n}.{side}'; P, F = fit[rid][0], fit[rid][1]
            vc = fit[f'T{n}'][0].mean(0); far = P[np.argmax(np.linalg.norm(P - vc, axis=1))]
            d = np.linalg.norm(P - far, axis=1); tip = P[d < 0.008].mean(0); back = P[(d > 0.015) & (d < 0.025)].mean(0)
            t0 = (tip - back) / np.linalg.norm(tip - back)
            u = P[d < 0.008] - tip; r = float(np.clip(np.sqrt((np.linalg.norm(u - np.outer(u @ t0, t0), axis=1) ** 2).mean()), 0.003, 0.006))
            if n <= 7:
                y = top - NOTCH[n] * L; band = st[np.abs(st[:, 1] - y) < 0.004]; end = band[np.argmax(sx * band[:, 0])] - [sx * r * 0.5, 0, 0]; t1 = np.array([-sx, 0.0, 0.0])
            else:
                C = made[(side, n - 1)]; k = int(np.argmin(np.linalg.norm(C - tip, axis=1) + 0.5 * np.abs(C[:, 1] - tip[1]))); end = C[k]; t1 = nrm(C[k] - tip + [0, 0.01, 0])
            D = np.linalg.norm(end - tip); s_ = np.linspace(0, 1, SEG + 1)[:, None]
            h = (2 * s_**3 - 3 * s_**2 + 1) * tip + (s_**3 - 2 * s_**2 + s_) * D * t0 + (-2 * s_**3 + 3 * s_**2) * end + (s_**3 - s_**2) * D * t1
            made[(side, n)] = h
            T = np.gradient(h, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
            ring = []
            for i in range(SEG + 1):
                a_ = perp(np.array([0.0, 1.0, 0.0]) if abs(T[i, 1]) < 0.9 else np.array([1.0, 0, 0]), T[i]); b_ = np.cross(T[i], a_)
                rr = r * (1 - 0.3 * s_[i, 0]) if n > 7 else r
                ring.append([h[i] + rr * (np.cos(2 * np.pi * k_ / SIDES) * a_ + np.sin(2 * np.pi * k_ / SIDES) * b_) for k_ in range(SIDES)])
            V = np.array(ring).reshape(-1, 3); Fc = []
            for i in range(SEG):
                for k_ in range(SIDES):
                    a0, a1, b0, b1 = i * SIDES + k_, i * SIDES + (k_ + 1) % SIDES, (i + 1) * SIDES + k_, (i + 1) * SIDES + (k_ + 1) % SIDES
                    Fc += [[a0, a1, b1], [a0, b1, b0]] if sx > 0 else [[a0, b1, a1], [a0, b0, b1]]
            fit[rid][1] = np.vstack([F, np.array(Fc) + len(P)]); fit[rid][0] = np.vstack([P, V])
    print('costal cartilage: ribs 1-7 to the sternum, 8-10 to the cartilage above;', 2 * 10 * SEG * SIDES * 2, 'triangles')
_cartilage()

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
for t_, b_ in (('teeth-upper', 'skull'), ('teeth-lower', 'mandible')):   # each jaw carries its teeth, as one rigid piece
    P_, F_ = fit.pop(t_)[:2]; report = [r for r in report if r[1] != t_]
    fit[b_][1] = np.vstack([fit[b_][1], F_ + len(fit[b_][0])]); fit[b_][0] = np.vstack([fit[b_][0], P_])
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
