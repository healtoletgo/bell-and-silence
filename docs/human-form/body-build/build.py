"""Convert the MakeHuman CC0 data (read as data only) into docs/human-form/body.bin, with a face.

body.bin = 4-byte little-endian header length, a JSON header, then binary blocks (offsets in the header).
The faceless body is built exactly as before (build_old.py); the face adds: the face bones, the eye, teeth and
tongue helpers, one exact face basis (used only when Face is on), per-vertex feature tones, feature strokes as
skin addresses, and the pose units the face rows use.
"""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)   # mh (the readers; MAKEHUMAN names the data folder), morphs, frames, bvh
import json, struct, collections
import numpy as np
from scipy import sparse
from mh import read_obj, read_skel, read_weights, read_target
from morphs import build as build_vecs
from frames import unit as bvh_unit

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'body.bin')
BODY_BASIS = 24   # the body shapes' basis: how many of its vectors are kept
from mh import DL as MHDL
FDL = NDL = os.path.join(MHDL, 'targets')  # the face rounds' targets, in the same data folder

V, F, G = read_obj(); NV = len(V)
quads = np.array([f for f, g in zip(F, G) if g == 'body'])
NB = int(quads.max()) + 1                     # body vertices are 0..NB-1
tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
skel = read_skel(); SB = skel['bones']; SJ = skel['joints']
W = read_weights()

# ---------------------------------------------------------------- proportions of the default body (see BONES.md, "Rig from bones")
# The limbs take the proportions of the skeleton's source (Z-Anatomy), so its bones fit at their own lengths. At the default body, joint
# centre to joint centre over stature, MakeHuman's upper arm is 0.137 (the source's 0.170; SMPL-X's 0.150 to 0.168) and its forearm
# 0.146 (0.148); its knee divides the leg at 0.489 of the way from hip to ankle (the source's 0.533), and the shank's skin is long too
# (by its girth, the knee's narrowing and the calf's widest sit 0.02 to 0.03 of stature higher than SMPL-X's). Stature is held: the
# thigh and shank share the leg's length as the source's do. The hand and foot are unchanged: the palm's skin is the source's length
# (wrist to the finger webs, within 3%); it is its knuckle joints that sit too far out, which is the joints' business, not the skin's.
# One rule: each limb segment stretches along its own axis (MakeHuman's joint to joint) by PROPORTION, its skin by its fraction along
# it, blended by MakeHuman's own weights; what lies beyond a segment moves with its end. The shank takes up the thigh's change, so
# the ankle, the foot and stature stay where they were in every body. It is a map of space per point, applied to the
# base mesh and to the end of every body target, each by its own segments (so every body's limbs take the same proportions, and the
# Limbs and Height sliders keep their ratios), before anything else is read from them.
PROPORTION = {'upperarm': 1.234, 'lowerarm': 1.013, 'upperleg': 1.090, 'lowerleg': None}  # each segment's length over MakeHuman's; None: it ends where it did (the ankle)
_VB = V.copy()                                   # MakeHuman's base mesh (decimetres)
def _prop_map(X):
    Jm = lambda n, e: X[SJ[SB[n][e]]].mean(0)       # the segments of this body (the base, or a target's end), from its own joints
    if not hasattr(_prop_map, 'w'):
        wsum = np.zeros(len(_VB)); WB = collections.defaultdict(lambda: np.zeros(len(_VB)))
        for bn, lst in W.items():
            for vi, w in lst: WB[bn][vi] += w; wsum[vi] += w
        _prop_map.w = {k: v / np.maximum(wsum, 1e-9) for k, v in WB.items()}
    w = _prop_map.w; D = np.zeros_like(X)
    for sd in ('.L', '.R'):
        for chain, beyond in (((('upperarm', 'upperarm01', 'lowerarm01'), ('lowerarm', 'lowerarm01', 'wrist')),
                               ['wrist'] + [f'metacarpal{k}' for k in range(1, 5)] + [f'finger{f}-{k}' for f in range(1, 6) for k in range(1, 4)]),
                              ((('upperleg', 'upperleg01', 'lowerleg01'), ('lowerleg', 'lowerleg01', 'foot')),
                               ['foot'] + [f'toe{f}-{k}' for f in range(1, 6) for k in range(1, 4)])):
            c = np.zeros(3)
            for seg, a_, b_ in chain:
                a, b = Jm(a_ + sd, 'head'), Jm(b_ + sd, 'head'); ab = b - a
                c1 = c + (PROPORTION[seg] - 1) * ab if PROPORTION[seg] else 0 * c
                t = np.clip((X - a) @ ab / (ab @ ab), 0, 1)[:, None]; f = c + t * (c1 - c)
                for bn in (a_, a_[:-1] + '2'): D += w.get(bn + sd, 0 * D[:, 0])[:, None] * f
                c = c1
            for bn in beyond: D += w.get(bn + sd, 0 * D[:, 0])[:, None] * c
    return X + D
V = _prop_map(_VB)
print('proportions: the base mesh moved by up to %.1f mm' % (np.abs(V - _VB).max() * 100))

# ---------------------------------------------------------------- helpers kept: eyes, teeth, tongue (appended after the body, in this order)
HELP = [('helper-l-eye', 1), ('helper-r-eye', 1), ('helper-upper-teeth', 2), ('helper-lower-teeth', 2), ('helper-tongue', 3)]
hold = []; hkind = []; hq = []
for g, kd in HELP:
    fs = [f for f, gg in zip(F, G) if gg == g]; vs = sorted(set(v for f in fs for v in f))
    hold += vs; hkind += [kd] * len(vs); hq += fs
NEW = {v: v for v in range(NB)}
for k, v in enumerate(hold): NEW[v] = NB + k
NA = NB + len(hold)                            # all kept vertices
OLDI = np.array(list(range(NB)) + hold)
hq = np.array([[NEW[v] for v in f] for f in hq])
htris = np.concatenate([hq[:, [0, 1, 2]], hq[:, [0, 2, 3]]])
htris = htris[(htris[:, 0] != htris[:, 1]) & (htris[:, 1] != htris[:, 2]) & (htris[:, 0] != htris[:, 2])]
print('helpers', len(hold), 'tris', len(htris))

# ---------------------------------------------------------------- bones kept, and where dropped bones' weights go
FACE = ('eye', 'levator', 'oculi', 'orbicularis', 'oris', 'risorius', 'temporalis', 'tongue', 'special0', 'jaw')
KEEPF = {'jaw', 'oris01', 'eye.L', 'eye.R', 'orbicularis03.L', 'orbicularis03.R', 'orbicularis04.L', 'orbicularis04.R', 'oculi01.L', 'oculi01.R',
         'tongue00', 'tongue01', 'tongue02', 'tongue03', 'tongue04', 'tongue05.L', 'tongue05.R', 'tongue06.L', 'tongue06.R', 'tongue07.L', 'tongue07.R'}
MOUTHB = ['oris03', 'oris04', 'oris06', 'oris07', 'levator02', 'levator03', 'levator04', 'levator05', 'levator06', 'risorius02', 'risorius03']
KEEPF |= {b + s_ for b in MOUTHB for s_ in ('.L', '.R')} | {'oris05', 'oris06'}   # the lips' and corners' bones, moved by the mouth units
MERGE = {'pelvis': 'root', 'upperleg02': 'upperleg01', 'lowerleg02': 'lowerleg01', 'upperarm02': 'upperarm01',
         'shoulder01': 'clavicle', 'breast': 'spine02'}
def base(n): return n.split('.')[0]
def side(n): return ('.' + n.split('.')[1]) if '.' in n else ''
def old_target_of(n):                            # the faceless build: every face bone into the head
    if base(n).startswith(FACE): return 'head'
    if base(n) in MERGE: return MERGE[base(n)] + ('' if MERGE[base(n)] in ('root', 'spine02') else side(n))
    return n
HELPB = ('shoulder01',)                          # helper bones kept as leaves: they follow part of the arm (derived in the explorer)
def kept(n): return (n in KEEPF) if base(n).startswith(FACE) else (base(n) in HELPB or base(n) not in MERGE)
def target_of(n):
    if base(n).startswith(FACE):
        while not kept(n): n = SB[n]['parent']
        return n
    if base(n) in HELPB: return n
    return old_target_of(n)
order = []
def walk(n):
    if kept(n): order.append(n)
    for k in sorted(c for c, b in SB.items() if b['parent'] == n): walk(k)
walk('root')
# The shoulder blade (scapula, a bone MakeHuman's rig lacks): a derived bone between the collarbone and the arm. Its head is the
# acromioclavicular joint (the collarbone's tail), its tail the shoulder's centre; the arm and the shoulder helper hang from it, and
# the explorer turns it by the scapulohumeral rhythm (never posed). It has no MakeHuman weights; the skin over the blade is given it below.
BLADE = ('scapula',)
BLADE_SHARE = 1.0
BLADE_FRONT = -0.01   # how far in front of the shoulder's centre the blade's share reaches (fading)
for sd in ('.L', '.R'): order.insert(order.index('clavicle' + sd) + 1, 'scapula' + sd)
BI = {n: i for i, n in enumerate(order)}
def kept_parent(n):
    p = SB[n]['parent']
    while p is not None and not kept(p): p = SB[p]['parent']
    return p
def kept_parent2(n):  # a helper is a leaf: its children hang from the helper's own parent
    p = kept_parent(n)
    return kept_parent(p) if p and base(p) in HELPB else p
def rig_parent(n):
    if base(n) in BLADE: return 'clavicle' + side(n)
    if base(n) in ('upperarm01', 'shoulder01'): return 'scapula' + side(n)
    return kept_parent2(n)
parents = [BI[rig_parent(n)] if rig_parent(n) else -1 for n in order]
HEADJ = {n: (SB['shoulder01' + side(n)]['tail'] if base(n) in BLADE else SB[n]['head']) for n in order}  # (the collarbone's outer end, as the rig's clavicle has it)
for n in order:  # the helper turns about the joint it follows (the shoulder's head of the arm)
    if base(n) in HELPB: HEADJ[n] = SB['upperarm01' + side(n)]['head']
TAILJ = {}                                       # as before (the head's tail is unchanged, so the skull centre is too)
for n in order:
    if base(n) in BLADE: TAILJ[n] = SB['upperarm01' + side(n)]['head']; continue
    t = n
    for c, b in SB.items():
        if b['parent'] == n and old_target_of(c) == n: t = c
    TAILJ[n] = SB[t]['tail']
for n in order:
    if base(n) in HELPB: TAILJ[n] = SB['upperarm01' + side(n)]['tail']
print('bones', len(order))

# ---------------------------------------------------------------- weights: merge, top 4, renormalise
acc = [collections.defaultdict(float) for _ in range(NA)]
whead = np.zeros(NB)                             # weight the faceless build put on the head (all face bones merged)
wbone = collections.defaultdict(lambda: np.zeros(NA))
for bn, lst in W.items():
    tgt = BI[target_of(bn)]
    for vi, w in lst:
        if vi in NEW:
            acc[NEW[vi]][tgt] += w; wbone[bn][NEW[vi]] += w
            if vi < NB and old_target_of(bn) == 'head': whead[vi] += w
# ---------------------------------------------------------------- the shoulder's weights, redrawn (see ASSETS.md)
# MakeHuman's weights blend the girdle and the arm over a wide band, so a raised arm pulls the slope from the neck into one web.
# The deltoid is attached to the arm: skin lateral of a plane 4.5 cm inside the shoulder's centre follows the arm; skin medial of it
# follows the girdle; a 4 cm band between goes to the shoulder helper (which turns with half the arm). Other bones keep their share.
# The shoulder's one centre: MakeHuman puts the shoulder joint about 8 cm inside the outer shoulder; the humeral head's centre sits
# about 6 cm under the deltoid's surface. HUMERAL_DEPTH is that depth, and the one place it is set: the joints written below are moved
# out to it (for every body shape, as joint deltas), the bones are fitted to those joints, and the weights below are drawn about it. The rule: out to HUMERAL_DEPTH inside the outermost skin within 3 cm of the joint's height
# and 4 cm of its depth, never inward.
HUMERAL_DEPTH = 0.06
def shoulder_centre(P, j, sx):
    near = (np.abs(P[:, 1] - j[1]) < 0.03) & (np.abs(P[:, 2] - j[2]) < 0.04)
    lat = max(0.0, float((P[near, 0] * sx).max())) if near.any() else 0.0
    c = j.copy(); x1 = lat - HUMERAL_DEPTH
    if x1 > c[0] * sx: c[0] = x1 * sx
    return c
SHOULDER_WEIGHTS = True   # the shoulder's own skin weights (below); off, MakeHuman's
if SHOULDER_WEIGHTS:
    PV = V[:NB] * 0.1
    nbr = [set() for _ in range(NB)]
    for t in tris:
        if max(t) >= NB: continue
        for i in range(3): nbr[t[i]].add(t[(i + 1) % 3]); nbr[t[(i + 1) % 3]].add(t[i])
    for sd in ('.L', '.R'):
        cl, sh, ua = BI['clavicle' + sd], BI['shoulder01' + sd], BI['upperarm01' + sd]
        G = (V * 0.1)[SJ[SB['upperarm01' + sd]['head']]].mean(0); E = (V * 0.1)[SJ[SB['upperarm01' + sd]['tail']]].mean(0)
        G = shoulder_centre(PV, G, 1 if sd == '.L' else -1)  # about the one centre the arm turns about
        ax = (E - G) / np.linalg.norm(E - G)
        sv = (PV - G) @ ax                                  # along the arm from the shoulder joint's centre
        d = np.linalg.norm(PV - G, axis=1)
        reg = [v for v in range(NB) if d[v] < 0.17 and (acc[v].get(cl, 0) + acc[v].get(sh, 0) + acc[v].get(ua, 0)) > 1e-6]
        t = np.clip((sv + 0.045) / 0.045, 0, 1); wa = t * t * (3 - 2 * t)     # arm from 4.5 cm inside the joint's centre to its centre
        rad = np.linalg.norm((PV - G) - np.outer(np.maximum(sv, 0), ax), axis=1)  # distance from the arm's axis
        t2 = np.clip((rad - 0.06) / 0.035, 0, 1); wa = wa * (1 - t2 * t2 * (3 - 2 * t2))  # the chest wall under the armpit stays with the body
        fall = np.clip((0.17 - d) / 0.05, 0, 1)                                 # blended into MakeHuman's own weights at the edge
        new = {}
        for v in reg:
            tot = acc[v].get(cl, 0) + acc[v].get(sh, 0) + acc[v].get(ua, 0)
            h = 0.7 * 4 * wa[v] * (1 - wa[v])
            mine = np.array([(1 - wa[v]) * (1 - h), h, wa[v] * (1 - h)])
            old = np.array([acc[v].get(cl, 0), acc[v].get(sh, 0), acc[v].get(ua, 0)]) / tot
            new[v] = [tot, fall[v] * mine + (1 - fall[v]) * old]
        for it in range(6):                                 # smoothed over the skin
            nx = {}
            for v in reg:
                ns = [new[u][1] for u in nbr[v] if u in new]
                nx[v] = [new[v][0], 0.5 * new[v][1] + 0.5 * (np.mean(ns, 0) if ns else new[v][1])]
            new = nx
        for v, (tot, w3) in new.items():
            w3 = w3 / w3.sum()
            for b_, w_ in zip((cl, sh, ua), w3): acc[v][b_] = tot * w_
        print('shoulder weights redrawn', sd, len(reg))
        # The blade: the back's skin over the shoulder blade follows the blade (scapula), taking that share from the trunk's bones
        # (the arm's and the helper's shares are kept). The region is the blade's place in the rest pose, about the shoulder's centre:
        # behind the joint, from 4 cm off the spine (which stays with the spine; a 6 cm fade) to the joint, from 7 cm above it (a 5 cm
        # fade) down to 20 cm below it (the inferior angle is about 15), fading over the lower 15 cm, so the skin over the blade's lower
        # half slides over it rather than being carried. At most BLADE_SHARE of the trunk's share goes to the blade: skin slides over a
        # blade, it is not fixed to it. Smoothed over the skin.
        sc = BI['scapula' + sd]; sx = 1 if sd == '.L' else -1
        ss = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
        wb = BLADE_SHARE * ss((G[2] + BLADE_FRONT - PV[:, 2]) / (0.04 + BLADE_FRONT + 0.01)) * ss((PV[:, 0] * sx - 0.04) / 0.06) * ss((PV[:, 1] - (G[1] - 0.20)) / 0.10) * ss((G[1] + 0.07 - PV[:, 1]) / 0.05)
        for it in range(6):                                 # smoothed over the skin
            wb = np.array([0.5 * wb[v] + 0.5 * np.mean([wb[u] for u in nbr[v]]) if nbr[v] else wb[v] for v in range(NB)])
        nb_ = 0
        for v in np.nonzero(wb > 1e-3)[0]:
            for b_ in list(acc[v]):
                if b_ in (ua, sh, sc): continue
                m = acc[v][b_] * wb[v]; acc[v][b_] -= m; acc[v][sc] = acc[v].get(sc, 0) + m
            nb_ += 1
        print('blade weights', sd, nb_)

# ---------------------------------------------------------------- morph vectors (metres) and joints as linear functions of vertices
vecs = build_vecs(); VN = list(vecs)
Mfull = np.stack([(_prop_map(_VB + vecs[n]) - V) for n in VN]) * 0.1   # (50, NV, 3): each target's end, through the proportions' map
V0 = V * 0.1
def joint(P, name): return P[..., SJ[name], :].mean(-2)
J0 = np.stack([[joint(V0, HEADJ[n]), joint(V0, TAILJ[n])] for n in order])        # (nb, 2, 3)
JD = np.stack([[[joint(Mfull[k], HEADJ[n]), joint(Mfull[k], TAILJ[n])] for n in order] for k in range(len(VN))])
# The shoulder's centre is decided here and only here: every joint at MakeHuman's upperarm01 head (the arm's head, the helper's head,
# the blade's tail) moves out by shoulder_centre, at the base and at each morph vector's full weight, so the explorer's joints are the
# refitted ones for every body shape (as linear deltas, like every other joint).
for sd in ('.L', '.R'):
    sx = 1 if sd == '.L' else -1; ua = BI['upperarm01' + sd]; PB = V0[:NB]
    c0 = shoulder_centre(PB, J0[ua, 0], sx)
    dk = np.stack([shoulder_centre(PB + Mfull[k, :NB], J0[ua, 0] + JD[k, ua, 0], sx) - c0 for k in range(len(VN))])
    for b_, e_ in ((ua, 0), (BI['shoulder01' + sd], 0), (BI['scapula' + sd], 1)): J0[b_, e_] = c0; JD[:, b_, e_] = dk

# ---------------------------------------------------------------- the joints' anatomical centres (see BONES.md, "Rig from bones")
# Each joint below turns about its anatomical centre, not MakeHuman's joint: bones-build/centres.py measures it once on the source
# skeleton placed in the default body, and prints this table (the offset of the centre from MakeHuman's joint, default body, rest
# pose, metres; the left side, mirrored for the right). How each is found: the hip, the femoral head's centre (at MakeHuman's height); the knee, the femoral
# condyles' axis; the elbow, the capitulum's and trochlea's centres; the forearm's twist (lowerarm02, head and tail), the line through
# the radius's head and the ulna's head; the knuckles, the metacarpal heads' centres; the low back, the discs L5/S1 (spine05), L4/L5
# (spine04) and L3/L4 (spine03). The shoulder's centre (above) is the same idea, found from the skin.
CENTRES = {
    'upperleg01.L': (-0.0117, +0.0000, +0.0345),
    'lowerleg01.L': (-0.0057, +0.0130, -0.0062),
    'lowerarm01.L': (-0.0036, +0.0070, -0.0018),
    'lowerarm02.L': (+0.0092, +0.0093, +0.0011),
    'lowerarm02.L:tail': (+0.0037, -0.0019, -0.0040),
    'finger1-2.L': (+0.0005, -0.0001, +0.0021),
    'finger2-1.L': (-0.0067, +0.0059, -0.0170),
    'finger3-1.L': (-0.0115, +0.0121, -0.0162),
    'finger4-1.L': (-0.0144, +0.0135, -0.0156),
    'finger5-1.L': (-0.0137, +0.0162, -0.0123),
    'spine05': (+0.0000, +0.0759, +0.0129),
    'spine04': (+0.0000, +0.0521, +0.0558),
    'spine03': (+0.0000, +0.0104, +0.0351),
}
# Each centre is written as a fixed blend of MakeHuman's joints (weights summing to one: the ten joints nearest it, the nearer weighted
# more), so every body shape moves it as it moves them; every rig end at that MakeHuman joint moves to it (a twist bone's tail, which
# only sets its axis, moves alone; the root's tail, which only names its direction, stays). A chain's skin follows its moved joints: at each point, the shares of the chain's bones are
# MakeHuman's at the point as far between the same two joints before the move (the other bones' shares are kept).
_JKEY = {}
for _n, _vs in SJ.items(): _JKEY.setdefault(tuple(sorted(_vs)), _n)
_JN = list(_JKEY.values()); _JP0 = np.stack([joint(V0, n) for n in _JN]); _JPD = np.stack([[joint(Mfull[k], n) for n in _JN] for k in range(len(VN))])
def _blend(target):
    d = np.linalg.norm(_JP0 - target, axis=1); near = np.argsort(d)[:10]
    A = np.vstack([np.ones(len(near)), _JP0[near].T]); Dinv = 1 / (d[near] ** 2 + 1e-4)   # least sum of (weight x distance)^2
    w = Dinv * (A.T @ np.linalg.solve((A * Dinv) @ A.T, np.r_[1.0, target]))
    return near, w
J0_MH = J0.copy()
for key, d in sorted(CENTRES.items()):
    for sd, sx in ((('.L', 1), ('.R', -1)) if '.L' in key else (('', 1),)):
        n = key.replace('.L', sd); tail = n.endswith(':tail'); bn = n.split(':')[0]
        jn = SB[bn]['tail' if tail else 'head']; tgt = joint(V0, jn) + np.array(d) * [sx, 1, 1]
        near, w = _blend(tgt); c0 = w @ _JP0[near]; dk = np.einsum('i,kij->kj', w, _JPD[:, near])
        ends = [(BI[bn], 1)] if tail else [(BI[m], e) for m in order for e, J_ in ((0, HEADJ[m]), (1, TAILJ[m])) if m != 'root' and sorted(SJ[J_]) == sorted(SJ[jn])]
        for b_, e_ in ends: J0[b_, e_] = c0; JD[:, b_, e_] = dk
        print('centre %-18s moved %.1f mm (%d ends)' % (n, np.linalg.norm(c0 - joint(V0, jn)) * 1000, len(ends)))
CHAINS = [  # (the chain's joints, first and last fixed, as (bone, end); the bones whose shares it redraws). The low back's is by height.
    ([('upperleg01', 0), ('lowerleg01', 0), ('foot', 0)], ['upperleg01', 'lowerleg01']),
    ([('upperarm01', 0), ('lowerarm01', 0), ('lowerarm02', 0), ('wrist', 0)], ['upperarm01', 'lowerarm01', 'lowerarm02']),
    ([('upperleg01', 0), ('spine05', 0), ('spine04', 0), ('spine03', 0), ('spine02', 0)], ['root', 'spine05', 'spine04', 'spine03', 'spine02'])]
for _f, _mc in ((2, 'metacarpal1'), (3, 'metacarpal2'), (4, 'metacarpal3'), (5, 'metacarpal4')):
    CHAINS.append(([('wrist', 0), (f'finger{_f}-1', 0), (f'finger{_f}-2', 0)], [_mc, f'finger{_f}-1']))
from scipy.spatial import cKDTree
PV0 = V0[:NB]
def _where(K, P):  # each point's segment of the polyline K, its fraction along it, and its offset from it
    best = np.full(len(P), np.inf); seg = np.zeros(len(P), int); tt = np.zeros(len(P)); off = np.zeros_like(P)
    for i in range(len(K) - 1):
        a, ab = K[i], K[i + 1] - K[i]; t = np.clip((P - a) @ ab / (ab @ ab), 0, 1); q = a + t[:, None] * ab; dd = np.linalg.norm(P - q, axis=1)
        m = dd < best - 1e-12; best[m] = dd[m]; seg[m] = i; tt[m] = t[m]; off[m] = (P - q)[m]
    return seg, tt, off
for joints_, bones_ in CHAINS:
    spine = bones_[0] == 'root'
    for sd in (('',) if spine else ('.L', '.R')):
        nm = lambda b: b if spine and b != 'upperleg01' else b + (sd or '.L')
        K_old = np.stack([J0_MH[BI[nm(b)], e] for b, e in joints_]); K_new = np.stack([J0[BI[nm(b)], e] for b, e in joints_])
        if spine:   # by height: the knots on the midline's vertical, the first (the hips' height) fixed
            K_old = K_old * [0, 1, 0]; K_new = K_new * [0, 1, 0]; K_new[0] = K_old[0]
        cb = [BI[nm(b)] for b in bones_]
        share = np.array([sum(acc[v].get(b, 0) for b in cb) for v in range(NB)]); vs = np.nonzero(share > 1e-6)[0]
        split = np.array([[acc[v].get(b, 0) for b in cb] for v in vs]) / share[vs, None]
        P = PV0[vs] * ([0, 1, 0] if spine else 1)
        seg, tt, off = _where(K_new, P)
        Pold = K_old[seg] + tt[:, None] * (K_old[seg + 1] - K_old[seg]) + off
        if spine: Pold = PV0[vs] * [1, 0, 1] + Pold * [0, 1, 0]
        moved = np.linalg.norm(Pold - PV0[vs], axis=1) > 1e-5
        dq, iq = cKDTree(PV0[vs]).query(Pold[moved], k=8)
        kw = np.exp(-(dq / np.maximum(dq[:, 1:2], 1e-3)) ** 2); kw /= kw.sum(1, keepdims=True)   # MakeHuman's split there, interpolated
        new = split.copy(); new[moved] = np.einsum('ik,ikb->ib', kw, split[iq])
        for row, v in enumerate(vs):
            for b, x in zip(cb, new[row]): acc[v][b] = share[v] * x
        print('chain %s%s: %d skin points, %d redrawn' % (bones_[-1], sd, len(vs), moved.sum()))
# ---------------------------------------------------------------- the girdle's own skin, drawn from the girdle's bones
# The girdle's capsules (capsules.py, from ../bones.json when it is there) are written into the header for the shoulder's correctives,
# and the skin's weights over the girdle are drawn from them, about the joints as placed above. Where the blade (its acromion and spine)
# or the collarbone lies just under the skin and nearer than the arm bone (gp: from 2 cm off the bone, fading out by 3.5 cm, and as
# the arm bone comes within 1.5 cm as near), the skin follows that bone, not the arm or the trunk: GIRDLE_PULL of the trunk's share
# and ARM_PULL of the arm's and the helper's go to it, so the skin does not swing over the acromion as the arm rises, nor does a
# rising collarbone come through the trapezius. Which girdle bone: the blade only behind the joint and away from the collarbone
# (the blade turns about the collarbone's end, so the skin over and in front of that end is the collarbone's); the girdle's share
# there is split so, by gp.
_BJ = os.path.join(HERE, '..', 'bones.json')
CAPS = __import__('capsules').fit(_BJ) if os.path.isfile(_BJ) else []
GIRDLE_PULL = 0.85; ARM_PULL = 0.85; GIRDLE_SMOOTH = 16   # the trunk's and the arm's shares taken; rounds of smoothing of the trunk's
# The capsules are offsets from their joints in the default body (where bones.json is fitted), so they are measured there: the skin
# and the joints at the default body's morph (common.py's, as the page's), each capsule placed about its joint.
os.environ.setdefault('ACU361', '')                       # common.py's Acu361 folder: not read here
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
from common import morph_weights, DEFAULT
_UD = morph_weights(DEFAULT, {n: i for i, n in enumerate(VN)}, len(VN))
PVD = PV0 + np.tensordot(_UD, Mfull[:, :NB], 1); J0D = J0 + np.tensordot(_UD, JD, 1)
def _caps_dist(P, sd, bone):  # each point's distance to the surface of the nearest of this bone's capsules (default body, rest pose)
    d = np.full(len(P), np.inf)
    for c in CAPS:
        if c['bone'] != bone or not c['joint'].endswith(sd): continue
        h = J0D[BI[c['joint']], 0]; a = h + np.array(c['a']); b = h + np.array(c['b']); ab = b - a
        t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
        d = np.minimum(d, np.linalg.norm(P - (a + t[:, None] * ab), axis=1) - c['r'])
    return d
if CAPS and SHOULDER_WEIGHTS and GIRDLE_PULL + ARM_PULL > 0:
    _ss = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
    drawn = []
    for sd in ('.L',):   # the left is drawn; the right is its mirror (below), so the two sides are one
        cl, sh, ua, sc = (BI[b_ + sd] for b_ in ('clavicle', 'shoulder01', 'upperarm01', 'scapula'))
        dS, dC, dH = (_caps_dist(PVD, sd, b_) for b_ in ('scapula', 'clavicle', 'humerus')); dG = np.minimum(dS, dC)
        ga = gp = _ss((0.035 - dG) / 0.015) * _ss((dH - dG) / 0.015)   # ga: the arm's share taken (as drawn); gp: the trunk's (smoothed over the skin, so it falls over a band)
        for it in range(GIRDLE_SMOOTH):
            gp = np.array([0.5 * gp[v] + 0.5 * np.mean([gp[u] for u in nbr[v]]) if nbr[v] else gp[v] for v in range(NB)])
        fs = _ss((dC - dS) / 0.02 + 0.5) * _ss((J0D[ua, 0, 2] - PVD[:, 2]) / 0.02) * (1 - _ss((0.03 - dC) / 0.015))
        ng = 0
        for v in np.nonzero(np.maximum(gp, ga) > 1e-3)[0]:
            g_ = gp[v]
            for b_ in list(acc[v]):
                if b_ in (cl, sc): continue
                m = acc[v][b_] * (ARM_PULL * ga[v] if b_ in (ua, sh) else GIRDLE_PULL * gp[v]); acc[v][b_] -= m; acc[v][cl] = acc[v].get(cl, 0) + m
            tg = acc[v].get(cl, 0) + acc[v].get(sc, 0); f0 = acc[v].get(sc, 0) / tg if tg > 0 else 0; f1 = f0 + g_ * (fs[v] - f0)
            acc[v][cl] = tg * (1 - f1)
            if tg * f1 > 0 or sc in acc[v]: acc[v][sc] = tg * f1
            ng += 1; drawn.append(v)
        print('girdle skin', sd, ng)
    _mw = cKDTree(PV0).query(PV0 * [-1, 1, 1])[1]; _side = {i: BI.get(n[:-2] + {'.L': '.R', '.R': '.L'}[n[-2:]], i) if n[-2:] in ('.L', '.R') else i for n, i in BI.items()}
    for v in drawn:
        if PV0[v, 0] > 0 and _mw[v] != v: acc[_mw[v]] = collections.defaultdict(float, {_side[b_]: w for b_, w in acc[v].items()})
SKI = np.zeros((NA, 4), np.uint8); SKW = np.zeros((NA, 4), np.uint8)
for v in range(NA):
    it = sorted(acc[v].items(), key=lambda x: -x[1])[:4]
    s = sum(w for _, w in it) or 1
    ws = [w / s for _, w in it]; q = [int(round(w * 255)) for w in ws]
    q[0] += 255 - sum(q)
    for k, (b, _) in enumerate(it): SKI[v, k] = b; SKW[v, k] = q[k]
print('unweighted verts', sum(1 for a in acc if not a))

# ---------------------------------------------------------------- faceless head (unchanged from the faceless build)
E = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
A = sparse.coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(NB, NB)).tocsr()
A.data[:] = 1; deg = np.asarray(A.sum(1)).ravel(); An = sparse.diags(1 / deg) @ A
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
hh0, ht0 = J0[BI['head'], 0], J0[BI['head'], 1]
c0 = hh0 + (ht0 - hh0) * 0.45 + np.array([0, 0, -0.01])
R0 = V0[:NB] - c0; u0 = R0 / np.linalg.norm(R0, axis=1, keepdims=True)
fwd = np.array([0, -0.25, 1.0]); fwd /= np.linalg.norm(fwd)
s_face = sstep(np.cos(68 * np.pi / 180), np.cos(52 * np.pi / 180), u0 @ fwd) * sstep(0.35, 0.75, whead)
for _ in range(3): s_face = np.maximum(s_face, 0.5 * (An @ s_face)) * (whead > 0.2)
Xs = np.concatenate([V0[None, :NB], Mfull[:, :NB]])      # (51, NB, 3)
X = Xs.transpose(1, 0, 2).reshape(NB, -1).copy()
S = s_face[:, None]
D = X[:, 3:]
from scipy.sparse.linalg import splu
Fi = np.where(s_face > 0.02)[0]; Bd = np.where(s_face <= 0.02)[0]
Lap = sparse.identity(NB, format='csr') - An
Dh = D.copy(); Dh[Fi] = splu(Lap[Fi][:, Fi].tocsc()).solve(-(Lap[Fi][:, Bd] @ D[Bd]))
D = D + S * (Dh - D)
X[:, 3:] = D
P = X[:, :3].copy()
c = c0
reg = np.where(((u0 @ fwd) > np.cos(88 * np.pi / 180)) & (whead > 0.3))[0]
R = P[reg] - c; r = np.linalg.norm(R, axis=1); u = R / r[:, None]
cosang = np.clip(u @ u.T, -1, 1); ang = np.arccos(cosang)
FACE_KERNEL = 0.16   # the kernel's width over the face's directions, in radians
Kw = np.exp(-(ang / FACE_KERNEL) ** 2)
use = np.ones(len(reg), bool)
for it in range(4):
    rs = (Kw * use[None]) @ r / ((Kw * use[None]).sum(1) + 1e-12)
    use = np.abs(r - rs) < 0.0035
FACE_RELIEF = 0.25   # how much of its relief the face keeps
up = np.clip((u[:, 1] + 0.3) / 0.15, 0, 1)
rf = rs + FACE_RELIEF * up * np.clip(r - rs, 0, None)
Pr = P.copy(); Pr[reg] = c + u * rf[:, None]
X[:, :3] = P + S * (Pr - P)
Pb = X[:, :3]; S2 = np.maximum(S, 0.6 * (An @ S))
IRON_ROUNDS = 30   # rounds of ironing the face (Taubin's smoothing)
for it in range(IRON_ROUNDS):
    lam = 0.55 if it % 2 == 0 else -0.58
    Pb = Pb + lam * S2 * (An @ Pb - Pb)
X[:, :3] = Pb
# ---------------------------------------------------------------- quiet form (unchanged); applied to the original too, so Face changes only the face
wbr = np.zeros(NB)
for bn, lst in W.items():
    if base(bn) == 'breast':
        for vi, w in lst:
            if vi < NB: wbr[vi] += w
Pq = X[:, :3]
s_quiet = np.zeros(NB)
for sx in (1, -1):
    brs = (Pq[:, 0] * sx > 0.01) & (wbr > 0.3)
    apex = Pq[brs][np.argmax(Pq[brs, 2])]
    d = np.linalg.norm(Pq - apex, axis=1)
    s_quiet = np.maximum(s_quiet, sstep(0.045, 0.02, d) * (wbr > 0.05))
hipL, hipR = J0[BI['upperleg01.L'], 0], J0[BI['upperleg01.R'], 0]
hipc = (hipL + hipR) / 2
gx = sstep(0.085, 0.05, np.abs(Pq[:, 0])); gy = sstep(hipc[1] - 0.17, hipc[1] - 0.10, Pq[:, 1]) * sstep(hipc[1] + 0.06, hipc[1] - 0.0, Pq[:, 1])
gz = sstep(hipc[2] - 0.06, hipc[2] - 0.0, Pq[:, 2])
s_quiet = np.maximum(s_quiet, gx * gy * gz)
for _ in range(2): s_quiet = np.maximum(s_quiet, 0.6 * (An @ s_quiet))
Sq = s_quiet[:, None]
QUIET_ROUNDS = 60   # rounds of quieting the breasts' apex and the groin (Taubin's smoothing)
for it in range(QUIET_ROUNDS):
    lam = 0.6 if it % 2 == 0 else -0.62
    X = X + lam * Sq * (An @ X - X)
print('quiet verts', int((s_quiet > 0.05).sum()))
# ---------------------------------------------------------------- no nipples (male and female, at every slider): around each breast's apex the skin's height (along the
# breast's normal there) is replaced by the smooth surface (a quadric) fitted to the ring of skin 2.5-5 cm from it, fully within 1.8 cm, fading out by 3.2 cm; the same linear
# step on the rest shape and on every morph vector, so it holds in every body
nfill = 0
for sx in (1, -1):
    brs = (Pq[:, 0] * sx > 0.01) & (wbr > 0.3)
    apex = Pq[brs][np.argmax(Pq[brs, 2])]
    d = np.linalg.norm(Pq - apex, axis=1); side_ = Pq[:, 0] * sx > 0
    ring = np.where((d >= 0.025) & (d < 0.05) & side_)[0]; inner = np.where((d < 0.032) & side_)[0]
    Q = Pq[ring] - Pq[ring].mean(0); n = np.linalg.svd(Q, full_matrices=False)[2][2]; n = n if n[2] > 0 else -n   # the breast's normal there
    e1 = np.cross([0, 1, 0], n); e1 /= np.linalg.norm(e1); e2 = np.cross(n, e1)
    uv = lambda idx: np.stack([(Pq[idx] - apex) @ e1, (Pq[idx] - apex) @ e2], 1)
    phi = lambda q: np.stack([np.ones(len(q)), q[:, 0], q[:, 1], q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2], 1)
    Cf = phi(uv(inner)) @ np.linalg.pinv(phi(uv(ring)))          # heights inside from heights on the ring
    w = sstep(0.032, 0.018, d[inner])[:, None]
    for k in range(X.shape[1] // 3):
        blk = X[:, 3 * k:3 * k + 3]; h = blk @ n
        X[inner, 3 * k:3 * k + 3] = blk[inner] + w * ((Cf @ h[ring]) - h[inner])[:, None] * n
    ws = (sstep(0.045, 0.03, d) * side_)[:, None]                  # then the heights smoothed over 4.5 cm, so the fit's edge leaves no ring
    for k in range(X.shape[1] // 3):
        h0 = X[:, 3 * k:3 * k + 3] @ n; h = h0
        for it in range(20): h = h + 0.5 * ws[:, 0] * (An @ h - h)
        X[:, 3 * k:3 * k + 3] += (h - h0)[:, None] * n
    nfill += len(inner)
print('no nipples: smoothed', nfill)
Pn = X[:, :3]; tn = np.cross(Pn[tris[:, 1]] - Pn[tris[:, 0]], Pn[tris[:, 2]] - Pn[tris[:, 0]])
tc = Pn[tris].mean(1); radial = tc - c; inface = s_face[tris].min(1) > 0.03
facing = (tn * radial).sum(1) / (np.linalg.norm(tn, axis=1) * np.linalg.norm(radial, axis=1) + 1e-12)
deep = np.zeros(NB, bool); deep[reg] = r < rs - 0.006; deep &= s_face > 0.6
drop = inface & ((facing < -0.05) | deep[tris].all(1))
Rd = X[deep, :3] - c; X[deep, :3] = c + Rd * (1 - 0.003 / np.linalg.norm(Rd, axis=1, keepdims=True))
NGOOD = int((~drop).sum())
radn = np.clip(s_face, 0, 1)
tris = np.concatenate([tris[~drop], tris[drop]])   # folded ones after the good ones: their normals count only with the face
NBT = len(tris)
print('dropped tris', int(drop.sum()))
Xs = X.reshape(NB, -1, 3).transpose(1, 0, 2)
P0 = Xs[0]; MB = Xs[1:]
FLOOR = -P0[:, 1].min()
P0 = P0 + [0, FLOOR, 0]; J0 = J0 + [0, FLOOR, 0]; c = c + [0, FLOOR, 0]

# ---------------------------------------------------------------- symmetric half, SVD basis (the faceless body, as before)
from scipy.spatial import cKDTree as _KD
_B = read_obj()[0][:13380]; mir = _KD(_B).query(_B * [-1, 1, 1])[1]  # each body point's mirror partner (the base mesh is symmetric)
# the default body must be mirror-symmetric: MakeHuman's base is, but its default targets and the smoothing above leave the two
# sides a few mm apart (most in the face), which reads as a lopsided face. Average each vertex with its mirror's reflection.
_asym = np.linalg.norm(P0 - P0[mir] * [-1, 1, 1], axis=1); _hd = P0[:, 1] > J0[BI['neck01'], 0, 1]
_asym0 = np.linalg.norm(Xs[0] - Xs[0][mir] * [-1, 1, 1], axis=1)
print('default body asymmetry before symmetrizing, head: p50 %.2f p95 %.2f max %.2f mm; whole body max %.2f mm' % (np.median(_asym[_hd]) * 1e3, np.percentile(_asym[_hd], 95) * 1e3, _asym[_hd].max() * 1e3, _asym.max() * 1e3))
P0 = (P0 + P0[mir] * [-1, 1, 1]) / 2
# Faceless has no eyes or lips: the lid and lip pockets, which the faceless form leaves folded against its surface (slits and a lip
# line), are closed in it. Each pocket's own points (those used only by its triangles) are placed on the smooth membrane its rim spans
# (a harmonic fill over the pocket's triangles, the rim fixed), so the pocket lies flat across the opening instead of folding into it.
# Stored apart, as the closing's displacement (faceless_i, faceless_v), which the page adds only as the face goes (by 1 - face amount):
# the form, the face and everything fitted to them are the bytes they were, so Face 1-6 are exactly unchanged.
def _close_pockets(P):
    OR = V0[OLDI] + [0, FLOOR, 0]; To_ = OR[tris]; rad_ = To_.mean(1) - c; cm_ = c * [0, 1, 1]
    tno_ = np.cross(To_[:, 1] - To_[:, 0], To_[:, 2] - To_[:, 0]); fo_ = (tno_ * rad_).sum(1) / (np.linalg.norm(tno_, axis=1) * np.linalg.norm(rad_, axis=1) + 1e-12)
    pk = (fo_ < 0) & (To_.mean(1)[:, 2] > cm_[2] + 0.03) & (np.linalg.norm(rad_, axis=1) < 0.16) & (To_.mean(1)[:, 1] < cm_[1] + 0.06)
    tp = tris[pk]; tp = tp[(tp < NB).all(1)]; inP = np.zeros(NB, bool); inP[tp.ravel()] = True
    outside = np.zeros(NB, bool); to_ = tris[~pk]; to_ = to_[(to_ < NB).all(1)]; outside[to_.ravel()] = True
    free = np.where(inP & ~outside)[0]; fixed = np.where(inP & outside)[0]
    E_ = np.concatenate([tp[:, [0, 1]], tp[:, [1, 2]], tp[:, [2, 0]]])
    Ap = sparse.coo_matrix((np.ones(len(E_) * 2), (np.r_[E_[:, 0], E_[:, 1]], np.r_[E_[:, 1], E_[:, 0]])), shape=(NB, NB)).tocsr(); Ap.data[:] = 1
    Lp = sparse.diags(np.asarray(Ap.sum(1)).ravel()) - Ap
    # the rims meet first: each aperture (the mouth, each eye) has an upper and a lower rim, either side of a curve fitted through
    # them (on the open face); a rim point goes to the middle of itself and the other rim at the same place across
    Q = P.copy(); R_ = OR[fixed]
    mouth, eyes = (R_[:, 1] > 1.475) & (R_[:, 1] < 1.515), (R_[:, 1] > 1.528) & (R_[:, 1] < 1.57) # the lips' and the lids' rims (the mouth's deeper pocket edges and the nostrils stay)
    for grp in (mouth, eyes & (R_[:, 0] > 0), eyes & (R_[:, 0] <= 0)):
        g = fixed[grp]
        if len(g) < 6: continue
        x, y = OR[g, 0], OR[g, 1]; cf = np.polyfit(x, y, 2); up = y > np.polyval(cf, x)
        for side, other in ((up, ~up), (~up, up)):
            o = g[other]; oo = o[np.argsort(OR[o, 0])]
            for v in g[side]: Q[v] = 0.5 * P[v] + 0.5 * np.array([np.interp(OR[v, 0], OR[oo, 0], P[oo, k]) for k in range(3)])
    Q[free] = splu(Lp[free][:, free].tocsc()).solve(-(Lp[free][:, fixed] @ Q[fixed]))
    return Q, len(free), len(fixed)
_Pc, _nf, _nr = _close_pockets(P0)
_Pc = (_Pc + _Pc[mir] * [-1, 1, 1]) / 2
FLESS_D = _Pc - P0; FLESS_I = np.where(np.abs(FLESS_D).max(1) > 1e-7)[0]
print('faceless: lid and lip pockets laid flat across their openings (%d points, rims of %d)' % (_nf, _nr))
half = np.where((P0[:, 0] >= -1e-6) | (mir == np.arange(NB)))[0]; assert len(set(half) | set(mir[half])) == NB
Mh = MB[:, half].reshape(len(VN), -1)
U, Sv, Vt = np.linalg.svd(Mh, full_matrices=False)
Bk = Vt[:BODY_BASIS]; C = U[:, :BODY_BASIS] * Sv[:BODY_BASIS]
err = np.abs(C @ Bk - Mh).reshape(len(VN), -1, 3)
print('K', BODY_BASIS, 'max err mm', round(err.max() * 1000, 2), 'p99 mm', round(np.percentile(np.linalg.norm(err, axis=2), 99) * 1000, 2))
bscale = np.abs(Bk).max(1) / 32767
Bq = np.round(Bk / bscale[:, None]).astype(np.int16)
# what the runtime reconstructs, per vector, on the whole body (quantised as stored)
Bdeq = Bq * bscale[:, None]
Rh = (C.astype(np.float32) @ Bdeq).reshape(len(VN), len(half), 3)
RECON = np.zeros((len(VN), NB, 3)); RECON[:, half] = Rh
m2 = mir[half]; RECON[:, m2] = Rh * [-1, 1, 1]

# ---------------------------------------------------------------- the face: one exact basis over the head, used only when Face is on
ORIG = V0[OLDI] + [0, FLOOR, 0]                            # original positions of every kept vertex
MO = Mfull[:, OLDI]                                        # original deltas
neck_y0 = J0[BI['neck01'], 0, 1]
fadeN = sstep(neck_y0 - 0.01, neck_y0 + 0.02, ORIG[:NB, 1])           # nothing below the face region's lower edge
def feather(D, rings=6):
    """MakeHuman's face targets often stop with the skin still moved at their edge (a step). Keep each target exact where it is
    defined and carry it smoothly to zero over the next rings of the mesh (a harmonic fill, zero at the last ring)."""
    Db = D[:NB]; sup = np.abs(Db).max(1) > 1e-9
    if not sup.any(): return D
    ring = np.zeros(NB, int); ring[~sup] = rings + 1; cur = sup.copy()
    for k in range(1, rings + 2):
        nxt = (A @ cur.astype(float) > 0) & ~cur & ~sup
        if k <= rings: ring[nxt] = k
        else: ring[nxt] = rings + 1
        cur = cur | nxt
    U_ = np.where((ring >= 1) & (ring <= rings))[0]; Fx = np.where(sup)[0]
    out = D.copy()
    if len(U_):
        X_ = splu(Lap[U_][:, U_].tocsc()).solve(-(Lap[U_][:, Fx] @ Db[Fx]))
        out[U_] = X_
    out[:NB] *= fadeN[:, None]
    return out
RAWSUP = np.zeros(NA, bool)   # where the first eight pairs' own targets reach (the earlier face region is built from these)
def tgt(rel, raw=False):
    i, d = read_target(os.path.join(NDL if rel.split('/')[0] in ('cheek', 'head') else FDL, rel)); Dn = np.zeros((NV, 3))
    if len(i): Dn[i] = d
    if raw: return Dn[OLDI] * 0.1
    return feather(Dn[OLDI] * 0.1)
def jaw_width(sign):
    """Jaw width: MakeHuman has no such target (its chin-bones pair lowers the jaw's angle), so it is drawn from the mesh: the
    mandible's angle moves sideways, most at the angle (a soft bump about it), tapering to nothing at the midline, the chin and the
    ear, and carried down the neck's sides, so the soft tissue below follows."""
    P_ = ORIG[:NB]; D = np.zeros((NA, 3))
    hj = J0[BI['jaw'], 0]
    gy, gz = hj[1] - 0.06, hj[2] - 0.02                                   # the jaw's angle, below and behind the jaw joint
    bump = np.exp(-((P_[:, 1] - gy) / 0.032) ** 2 - ((P_[:, 2] - gz) / 0.045) ** 2)
    D[:NB, 0] = np.sign(P_[:, 0]) * sstep(0.0, 0.05, np.abs(P_[:, 0])) * bump * (0.009 if sign > 0 else 0.006) * sign
    D[:NB] *= fadeN[:, None]
    return D
FPARAMS = [  # key, (incr targets), (decr targets)
    ('eyesize', ['eyes/l-eye-scale-incr.target', 'eyes/r-eye-scale-incr.target'], ['eyes/l-eye-scale-decr.target', 'eyes/r-eye-scale-decr.target']),
    ('eyespace', ['eyes/l-eye-trans-out.target', 'eyes/r-eye-trans-out.target'], ['eyes/l-eye-trans-in.target', 'eyes/r-eye-trans-in.target']),
    ('noselen', ['nose/nose-scale-vert-incr.target'], ['nose/nose-scale-vert-decr.target']),
    ('nosewid', ['nose/nose-scale-horiz-incr.target'], ['nose/nose-scale-horiz-decr.target']),
    ('mouthwid', ['mouth/mouth-scale-horiz-incr.target'], ['mouth/mouth-scale-horiz-decr.target']),
    ('lips', ['mouth/mouth-upperlip-volume-incr.target', 'mouth/mouth-lowerlip-volume-incr.target'], ['mouth/mouth-upperlip-volume-decr.target', 'mouth/mouth-lowerlip-volume-decr.target']),
    ('chin', ['chin/chin-prominent-incr.target'], ['chin/chin-prominent-decr.target']),
    ('brow', ['eyebrows/eyebrows-trans-up.target'], ['eyebrows/eyebrows-trans-down.target']),
    # round 10: features that differ most between faces
    ('nosebridge', ['nose/nose-greek-incr.target'], ['nose/nose-greek-decr.target']),
    ('lidfold', ['eyes/l-eye-epicanthus-in.target', 'eyes/r-eye-epicanthus-in.target'], ['eyes/l-eye-epicanthus-out.target', 'eyes/r-eye-epicanthus-out.target']),
    ('cheekbones', ['cheek/l-cheek-bones-incr.target', 'cheek/r-cheek-bones-incr.target'], ['cheek/l-cheek-bones-decr.target', 'cheek/r-cheek-bones-decr.target']),
    ('browridge', ['eyebrows/eyebrows-trans-forward.target'], ['eyebrows/eyebrows-trans-backward.target'], 0.4),  # MakeHuman's full forward brow is a caricature: the slider's end is 0.4 of it
    ('jawwid', [], []),  # drawn from the mesh (jaw_width): MakeHuman's chin-bones lowers the angle into a shelf
]
FT = []; FTN = []
for k, inc, dec, *gain in FPARAMS:
    gn = gain[0] if gain else 1.0
    if k == 'jawwid': FT.append(jaw_width(1)); FT.append(jaw_width(-1)); FTN += [k + '+', k + '-']; continue
    FT.append(gn * sum(tgt(x) for x in inc)); FTN.append(k + '+')
    FT.append(gn * sum(tgt(x) for x in dec)); FTN.append(k + '-')
# the three ancestries' differences from their average (the body's own macro shape), per sex and age, for the head only:
# faded out from 6 cm above the base of the neck down to it, so the body below keeps its sliders' shape
from mh import DL as MHDL
def mtgt(rel):
    i, d = read_target(os.path.join(MHDL, 'targets', rel)); Dn = np.zeros((NV, 3))
    if len(i): Dn[i] = d
    return Dn[OLDI] * 0.1
ANC = []
ny = None
for g_ in ('female', 'male'):
    for a_ in ('young', 'old'):
        T3 = [mtgt(f'macrodetails/{r_}-{g_}-{a_}.target') for r_ in ('african', 'asian', 'caucasian')]
        avg = sum(T3) / 3
        for r_, Tr in zip(('african', 'asian'), T3[:2]): ANC.append((f'{r_}:{g_}:{a_}', Tr - avg))  # the third is minus the sum of these two (the three differences from their average sum to zero)
FT = np.stack(FT)                                          # (2 x params, NA, 3)
NPAIR = len(FT)
corr = np.zeros((len(VN), NA, 3)); corr[:, :NB] = MO[:, :NB] - RECON; corr[:, NB:] = MO[:, NB:]
fvec = np.zeros((NA, 3)); fvec[:NB] = ORIG[:NB] - P0          # faceless -> face
neck_y = J0[BI['neck01'], 0, 1]
fadeA = np.ones(NA); fadeA[:NB] = sstep(neck_y, neck_y + 0.06, ORIG[:NB, 1])
hv_ = np.zeros(NA, bool); hv_[:NB] = ORIG[:NB, 1] > neck_y + 0.06; hv_[NB:] = True
ANC = [(n_, d_ - d_[hv_].mean(0)) for n_, d_ in ANC]   # the shape only: the head's translation (the body's height differs) is the body's, not the face's
FT = np.concatenate([FT, np.stack([d_ * fadeA[:, None] for _, d_ in ANC])]); FTN = FTN + ['anc:' + n_ for n_, _ in ANC]
headv = np.zeros(NA, bool); headv[:NB] = ORIG[:NB, 1] > neck_y - 0.01; headv[NB:] = True
touched = (np.abs(fvec).max(1) > 2e-5) | (np.abs(FT).max((0, 2)) > 1e-6)
dd = np.zeros(NA, bool); dd[:NB] = np.abs(MO[:, :NB] - MB).max((0, 2)) > 2e-5
REG = np.where(headv & (touched | dd | (np.arange(NA) >= NB)))[0]
from scipy.spatial import cKDTree
amir = cKDTree(ORIG).query(ORIG * [-1, 1, 1])[1]
REG = np.unique(np.r_[REG, amir[REG]])
touched0 = (np.abs(fvec).max(1) > 2e-5) | (np.abs(np.stack([tgt(x, True) for _, inc, dec, *g in FPARAMS[:8] for x in inc + dec])).max((0, 2)) > 1e-6)   # the region of round 7 (the first eight pairs): only it carries the face's own change
REG0 = np.where(headv & (touched0 | dd | (np.arange(NA) >= NB)))[0]; REG0 = np.unique(np.r_[REG0, amir[REG0]])
old = np.zeros(NA, bool); old[REG0] = True
corr[:, ~old] = 0; fvec[~old] = 0
print('region before ancestries', len(REG0))
print('face region verts', len(REG), 'of which helpers', int((REG >= NB).sum()), 'targets touch helpers', int((np.abs(FT[:, NB:]).max((0, 2)) > 0).sum()))
# a mirror of the region (nearest reflected original point), so the basis is stored for one half
from scipy.spatial import cKDTree
Pr_ = ORIG[REG]; tree = cKDTree(Pr_); dm, im = tree.query(Pr_ * [-1, 1, 1])
print('region mirror worst mm', round(dm.max() * 1000, 3))
fmir = im
fhalf = np.where((Pr_[:, 0] >= -1e-6) | (fmir == np.arange(len(REG))))[0]
assert len(set(fhalf) | set(fmir[fhalf])) == len(REG)
FVN = VN + ['face'] + FTN
FACE_BASIS = 12   # the face corrections' basis: how many of its vectors are kept
CH_ = corr[:, REG][:, fhalf].reshape(len(VN), -1)          # the body shapes' original face, beyond what the body basis gives
U2, S2v, Vt2 = np.linalg.svd(CH_, full_matrices=False)
FB = Vt2[:FACE_BASIS]; FC = U2[:, :FACE_BASIS] * S2v[:FACE_BASIS]
e2 = np.linalg.norm(((FC @ FB) - CH_).reshape(len(VN), -1, 3), axis=2)
print('face corrections KC', FACE_BASIS, 'max err mm', round(e2.max() * 1000, 3), 'p99', round(np.percentile(e2, 99) * 1000, 3))
fscale = np.abs(FB).max(1) / 32767
FBq = np.round(FB / fscale[:, None]).astype(np.int16)
FD = fvec[REG][fhalf]; fdscale = float(np.abs(FD).max() / 32767); FDq = np.round(FD / fdscale).astype(np.int16)
print('face delta step %.3f um' % (fdscale * 1e6))
FTi = []; FTv = []; FToff = [0]; FTs = []
for k in range(len(FT)):                                   # proportion targets: exact and sparse
    h = FT[k][REG][fhalf]; nzi = np.where(np.abs(h).max(1) > (5e-5 if k >= NPAIR else 1e-7))[0]; sc = float(np.abs(h[nzi]).max() / 32767) if len(nzi) else 1.0
    FTi.append(nzi); FTv.append(np.round(h[nzi] / sc)); FToff.append(FToff[-1] + len(nzi)); FTs.append(sc)
FTi = np.concatenate(FTi).astype(np.uint16); FTv = np.concatenate(FTv).astype(np.int16)
print('target entries', len(FTi))
# joints under the face targets (MakeHuman places each joint at the mean of some original vertices)
FTfull = np.zeros((len(FT), NV, 3)); FTfull[:, OLDI] = FT
FJD = np.stack([[[joint(FTfull[k], HEADJ[n]), joint(FTfull[k], TAILJ[n])] for n in order] for k in range(len(FT))])

# ---------------------------------------------------------------- per-vertex features: socket and brow tone, lip tone, and what the vertex is
def wsum(names): return sum(wbone[n] for n in names if n in wbone)
socket = np.clip(wsum(['orbicularis03.L', 'orbicularis03.R', 'orbicularis04.L', 'orbicularis04.R']) * 1.4, 0, 1)
brow = np.clip(wsum(['oculi01.L', 'oculi01.R', 'oculi02.L', 'oculi02.R']) * 1.2, 0, 1)
lipw = wsum(['oris01', 'oris05', 'oris03.L', 'oris03.R', 'oris07.L', 'oris07.R', 'oris02', 'oris06', 'oris04.L', 'oris04.R', 'oris06.L', 'oris06.R'])
kind = np.zeros(NA, np.uint8); kind[NB:] = hkind
# the insides of the eye and mouth pockets (they face the skull centre in the original): dark when seen
cm = c * [0, 1, 1]                                        # the skull centre on the midline (the faceless build's sits 2.6 cm right of it)
To = ORIG[tris]; tno = np.cross(To[:, 1] - To[:, 0], To[:, 2] - To[:, 0]); rad = To.mean(1) - c
fo = (tno * rad).sum(1) / (np.linalg.norm(tno, axis=1) * np.linalg.norm(rad, axis=1) + 1e-12)
pocketT = (fo < 0) & (To.mean(1)[:, 2] > cm[2] + 0.03) & (np.linalg.norm(rad, axis=1) < 0.16) & (To.mean(1)[:, 1] < cm[1] + 0.06)
inner = np.zeros(NA, bool); inner[np.unique(tris[pocketT])] = True
mouthy = ORIG[:, 1] < cm[1] - 0.03
kind[inner & mouthy & (np.arange(NA) < NB)] = 4
lip = np.clip((lipw - 0.35) / 0.4, 0, 1) * (kind == 0)
FEAT = np.stack([np.round(socket * 255), np.round(brow * 255), np.round(lip * 255), kind], 1).astype(np.uint8)

# ---------------------------------------------------------------- feature strokes: polylines of skin addresses {triangle, three weights}, on the face's form
PF = ORIG[:NB]                                             # the face's rest form
Tb = tris                                                  # body triangles, final order
def closest_on_tris(p, cand):
    best = None
    for t in cand:
        a, b, cc = PF[Tb[t, 0]], PF[Tb[t, 1]], PF[Tb[t, 2]]
        # closest point on triangle (Ericson)
        ab, ac, ap = b - a, cc - a, p - a
        d1, d2 = ab @ ap, ac @ ap
        if d1 <= 0 and d2 <= 0: w = (1, 0, 0)
        else:
            bp = p - b; d3, d4 = ab @ bp, ac @ bp
            if d3 >= 0 and d4 <= d3: w = (0, 1, 0)
            else:
                cp = p - cc; d5, d6 = ab @ cp, ac @ cp
                if d6 >= 0 and d5 <= d6: w = (0, 0, 1)
                else:
                    vc = d1 * d4 - d3 * d2; vb = d5 * d2 - d1 * d6; va = d3 * d6 - d5 * d4
                    if vc <= 0 and d1 >= 0 and d3 <= 0: v = d1 / (d1 - d3); w = (1 - v, v, 0)
                    elif vb <= 0 and d2 >= 0 and d6 <= 0: v = d2 / (d2 - d6); w = (1 - v, 0, v)
                    elif va <= 0 and d4 - d3 >= 0 and d5 - d6 >= 0: v = (d4 - d3) / ((d4 - d3) + (d5 - d6)); w = (0, 1 - v, v)
                    else: den = 1 / (va + vb + vc); v = vb * den; ww = vc * den; w = (1 - v - ww, v, ww)
        q = a * w[0] + b * w[1] + cc * w[2]; dd_ = np.linalg.norm(q - p)
        if best is None or dd_ < best[0]: best = (dd_, int(t), [round(float(x), 4) for x in w])
    return best
tcen = PF[Tb].mean(1)
def address(p, facing=None):
    cand = np.where(np.linalg.norm(tcen - p, axis=1) < 0.012)[0]
    if facing is not None:   # only skin facing the given way (not the pocket's inside)
        tn_ = np.cross(PF[Tb[cand, 1]] - PF[Tb[cand, 0]], PF[Tb[cand, 2]] - PF[Tb[cand, 0]])
        cand = cand[(tn_ @ facing) > 0]
    b = closest_on_tris(p, cand); return [b[1]] + b[2], b[0]
def ray_front(x, y):          # the first skin hit by a ray from in front, along -z
    o = np.array([x, y, cm[2] + 0.4]); dvec = np.array([0, 0, -1.0]); best = None
    cand = np.where((np.abs(tcen[:, 0] - x) < 0.02) & (np.abs(tcen[:, 1] - y) < 0.02) & (tcen[:, 2] > cm[2]))[0]
    for t in cand:
        a, b, cc = PF[Tb[t]]; e1, e2 = b - a, cc - a; pv = np.cross(dvec, e2); det = e1 @ pv
        if abs(det) < 1e-14: continue
        s = o - a; uu = (s @ pv) / det
        if uu < 0 or uu > 1: continue
        qv = np.cross(s, e1); vv = (dvec @ qv) / det
        if vv < 0 or uu + vv > 1: continue
        tt = (e2 @ qv) / det
        if tt > 0 and (best is None or tt < best[0]): best = (tt, int(t), [round(1 - uu - vv, 4), round(uu, 4), round(vv, 4)])
    return [best[1]] + best[2] if best else None
def resample(pts, n):
    pts = np.array(pts); dl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    s = np.linspace(0, dl[-1], n); return np.stack([np.interp(s, dl, pts[:, k]) for k in range(3)], 1)
# pocket-edge loops on the original face: the lid apertures and the mouth's
own = collections.defaultdict(list)
for ti, t in enumerate(tris):
    for k in range(3): own[tuple(sorted((t[k], t[(k + 1) % 3])))].append(ti)
edges = [e for e, ts in own.items() if len(ts) == 2 and pocketT[ts[0]] != pocketT[ts[1]]]
eadj = collections.defaultdict(list)
for a, b in edges: eadj[a].append(b); eadj[b].append(a)
def comps():
    seen = set(); out = []
    for s in list(eadj):
        if s in seen: continue
        comp = []; st = [s]
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x); comp.append(x); st += eadj[x]
        out.append(np.array(comp))
    return out
STROKES = []
eyeC = {S: J0[BI['eye.' + S], 0] for S in 'LR'}
for comp in comps():
    p = ORIG[comp]; m = p.mean(0)
    for S, sx in (('L', 1), ('R', -1)):
        if np.linalg.norm(m[[0, 1]] - eyeC[S][[0, 1]]) < 0.012 and m[2] > eyeC[S][2] and len(comp) >= 20:   # a lid aperture
            cy = m[1]
            for nm, sel, wid in (('lid upper', p[:, 1] >= cy - 0.0005, 1.0), ('lid lower', p[:, 1] < cy + 0.0005, 0.45)):
                q = p[sel]; q = q[np.argsort(q[:, 0] * sx)]
                pts = resample(q, 9)
                STROKES.append({'k': nm, 'side': S, 'w': wid, 'pts': [address(x, facing=None)[0] for x in pts]})
    if abs(m[0]) < 0.005 and m[1] < cm[1] - 0.03 and len(comp) < 80 and (p.max(0) - p.min(0))[0] > 0.03:        # the mouth: its front edge
        zmax = p[:, 2].max(); q = p[(p[:, 2] > zmax - 0.012)]
        xs = np.linspace(q[:, 0].min() + 0.001, q[:, 0].max() - 0.001, 11); pts = []
        for x in xs:
            nb = q[np.argsort(np.abs(q[:, 0] - x))[:4]]; pts.append(nb.mean(0))
        STROKES.append({'k': 'mouth', 'side': '', 'w': 1.0, 'pts': [address(x, facing=np.array([0, 0, 1.0]))[0] for x in pts]})
# brows: an arc above each eye, cast from in front
for S, sx in (('L', 1), ('R', -1)):
    E_ = eyeC[S]; pts = []
    for t in np.linspace(0, 1, 9):
        dx = -0.013 + 0.036 * t; arch = 0.004 * (1 - ((t - 0.4) / 0.6) ** 2)
        h = ray_front(E_[0] + sx * dx, E_[1] + 0.0125 + arch - 0.004 * t)
        if h: pts.append(h)
    STROKES.append({'k': 'brow', 'side': S, 'w': 1.0, 'pts': pts})
# nostrils: the wing's crease, a short arc each side of the nose base, cast from in front
mid = np.where((np.abs(ORIG[:NB, 0]) < 0.004) & (ORIG[:NB, 1] < eyeC['L'][1] - 0.02) & (ORIG[:NB, 1] > eyeC['L'][1] - 0.075))[0]
tip = ORIG[mid[np.argmax(ORIG[mid, 2])]]
for S, sx in (('L', 1), ('R', -1)):
    pts = []
    for th in np.radians(np.linspace(115, -105, 7)):   # a C around the nose's wing, open toward the midline
        pts.append(ray_front(sx * (0.0125 + 0.0052 * np.cos(th)), tip[1] - 0.002 + 0.0052 * np.sin(th)))
    STROKES.append({'k': 'nostril', 'side': S, 'w': 0.7, 'pts': [p for p in pts if p]})
print('strokes', [(s['k'], s['side'], len(s['pts'])) for s in STROKES])

# ---------------------------------------------------------------- pose units for the face rows (MakeHuman's face pose units, as world-aligned rotations)
UNITS = {}
MOUTHK = ['jaw', 'oris01', 'oris05', 'oris06'] + [b + s_ for b in MOUTHB for s_ in ('.L', '.R')]
for u_, bones in [('JawDrop', MOUTHK), ('JawDropStretched', MOUTHK), ('TongueDown', ['tongue01']), ('TongueOut', ['tongue00', 'tongue01', 'tongue02', 'tongue06.L', 'tongue06.R']),
                  ('LeftUpperLidClosed', ['orbicularis03.L']), ('RightUpperLidClosed', ['orbicularis03.R']),
                  ('LeftLowerLidUp', ['orbicularis04.L']), ('RightLowerLidUp', ['orbicularis04.R']),
                  ('LeftEyeDown', ['eye.L', 'orbicularis03.L', 'orbicularis04.L']), ('RightEyeDown', ['eye.R', 'orbicularis03.R', 'orbicularis04.R']),
                  ('LeftUpperLidOpen', ['orbicularis03.L']), ('RightUpperLidOpen', ['orbicularis03.R'])]:
    UNITS[u_] = {b: [round(x, 6) for x in q] for b, q in bvh_unit(u_, bones, world=u_.startswith(('JawDrop', 'Tongue'))).items()}

# ---------------------------------------------------------------- parts (for contours): as before; eyes, teeth and tongue are the head's
PART_OF_BONE = []
for n in order:
    b = base(n); s = side(n)
    if b in ('root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'clavicle', 'scapula', 'shoulder01'): p = 'torso'
    elif b.startswith('neck'): p = 'neck'
    elif b == 'head' or b.startswith(FACE): p = 'head'
    elif b == 'upperarm01': p = 'upperarm' + s
    elif b.startswith('lowerarm'): p = 'forearm' + s
    elif b in ('wrist',) or b.startswith('metacarpal'): p = 'palm' + s
    elif b.startswith('finger'): p = 'finger' + b[6] + s
    elif b == 'upperleg01': p = 'thigh' + s
    elif b == 'lowerleg01': p = 'shin' + s
    else: p = 'foot' + s
    PART_OF_BONE.append(p)
PARTS = sorted(set(PART_OF_BONE), key=lambda p: (p.endswith('.R'), p))
PART = np.array([PARTS.index(PART_OF_BONE[SKI[v, 0]]) + 1 for v in range(NA)], np.uint8)
print('head part', PARTS.index('head') + 1)

# ---------------------------------------------------------------- proxy (body only, as before)
def proxy(P, cell, tris):
    key = np.floor(P / cell).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    nc = inv.max() + 1; cen = np.zeros((nc, 3)); np.add.at(cen, inv, P); cen /= np.bincount(inv)[:, None]
    d = np.linalg.norm(P - cen[inv], axis=1); rep = np.full(nc, -1); best = np.full(nc, 1e9)
    for v in range(len(P)):
        cc_ = inv[v]
        if d[v] < best[cc_]: best[cc_] = d[v]; rep[cc_] = v
    T = inv[tris]; ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    T = np.unique(np.sort(T[ok], axis=1), axis=0, return_index=True)[1]
    return rep, inv[tris][ok][np.sort(T)]
prep, ptris = proxy(P0, 0.028, tris)
print('proxy verts', len(prep), 'tris', len(ptris))

# ---------------------------------------------------------------- write
PA = np.concatenate([P0, ORIG[NB:]])                       # helpers: their original place (drawn only with the face)
alltris = np.concatenate([tris, htris])
blocks = []; header = {}
def put(name, arr):
    arr = np.ascontiguousarray(arr); off = sum(len(b) for b in blocks)
    pad = (-off) % 4
    if pad: blocks.append(b'\0' * pad); off += pad
    blocks.append(arr.tobytes()); header[name] = {'off': off, 'type': str(arr.dtype), 'shape': list(arr.shape)}
lo = PA.min(0) - 0.01; hi = PA.max(0) + 0.01
pq = np.round((PA - lo) / (hi - lo) * 65535).astype(np.uint16)
radA = np.zeros(NA); radA[:NB] = radn
put('pos', pq); put('tri', alltris.astype(np.uint16)); put('skin_i', SKI); put('skin_w', SKW); put('part', PART); put('radial', np.round(radA * 255).astype(np.uint8))
put('mirror', mir.astype(np.uint16)); put('half', half.astype(np.uint16))
put('basis', Bq); put('basis_scale', bscale.astype(np.float32)); put('coef', C.astype(np.float32))
put('joints', J0.astype(np.float32)); put('joint_deltas', JD.astype(np.float16))
put('proxy_v', prep.astype(np.uint16)); put('proxy_t', ptris.astype(np.uint16))
put('face_v', REG.astype(np.uint16)); put('face_mirror', fmir.astype(np.uint16)); put('face_half', fhalf.astype(np.uint16))
put('face_basis', FBq); put('face_basis_scale', fscale.astype(np.float32)); put('face_coef', FC.astype(np.float32))
flscale = float(np.abs(FLESS_D[FLESS_I]).max() / 32767); put('faceless_i', FLESS_I.astype(np.uint16)); put('faceless_v', np.round(FLESS_D[FLESS_I] / flscale).astype(np.int16)); print('faceless closing: %d points, step %.2f um' % (len(FLESS_I), flscale * 1e6))
put('face_delta', FDq); put('ft_i', FTi); put('ft_v', FTv)
put('face_joint_deltas', FJD.astype(np.float16)); put('feat', FEAT[REG])
BT = [tgt('head/head-back-scale-depth-incr.target')[:NB], tgt('head/head-back-scale-depth-decr.target')[:NB]]
BTi = []; BTv = []; BToff = [0]; BTs = []
for d_ in BT:
    nzi = np.where(np.abs(d_).max(1) > 1e-7)[0]; sc_ = float(np.abs(d_[nzi]).max() / 32767)
    BTi.append(nzi); BTv.append(np.round(d_[nzi] / sc_)); BToff.append(BToff[-1] + len(nzi)); BTs.append(sc_)
BTfull = np.zeros((2, NV, 3)); BTfull[:, OLDI[:NB]] = BT
BJD = np.stack([[[joint(BTfull[k], HEADJ[n]), joint(BTfull[k], TAILJ[n])] for n in order] for k in range(2)])
put('bt_i', np.concatenate(BTi).astype(np.uint16)); put('bt_v', np.concatenate(BTv).astype(np.int16)); put('bt_joint_deltas', BJD.astype(np.float16))
print('head depth entries', BToff)
# ---------------------------------------------------------------- clothes: a fitted shirt and leggings, made from the body's own skin
# Each garment is the skin's quads between hem lines (edge loops of the mesh), lifted off the skin: a cloth point sits on its skin
# point, out along the skin's normal by its height. Around the trunk the fabric is pulled taut: in each level slice of the trunk, a point inside the slice's convex hull (the buttock cleft, the spine's groove, between the breasts, the navel, between the thighs at
# the top) is a bridge point: it lies on the hull's edge between two cloth points on the hull (a, b, t), as far as it is deep (s),
# keeping its own level. The leggings have none: the page wraps their pelvis in each pose. Stored per garment: its points (body vertex indices), its quads as triangle pairs (indices into its points),
# each point's height, and the bridges. Garments are listed inner first; a later one lies over an earlier one where they share skin.
# Appended after every block above, which are unchanged.
cl_eq = collections.defaultdict(list); cl_nbr = collections.defaultdict(set)
for qi, q4 in enumerate(quads):
    for k in range(4): cl_eq[tuple(sorted((q4[k], q4[(k + 1) % 4])))].append(qi)
for a_, b_ in cl_eq: cl_nbr[a_].add(b_); cl_nbr[b_].add(a_)
def cl_loop(a, b):  # the edge loop through a->b, if it closes through valence-4 points
    path = [a, b]
    while len(path) < 400:
        p_, c_ = path[-2], path[-1]
        if len(cl_nbr[c_]) != 4: return None
        qs = set(cl_eq[tuple(sorted((p_, c_)))])
        nx = [n_ for n_ in cl_nbr[c_] if n_ != p_ and not (set(cl_eq[tuple(sorted((c_, n_)))]) & qs)]
        if len(nx) != 1: return None
        if nx[0] == path[0]: return np.array(path)
        path.append(nx[0])
    return None
def cl_hem(centre, axis, rad=0.2):  # the closed loop that lies flattest across the plane through centre, normal to axis
    axis = axis / np.linalg.norm(axis); R_ = P0 - centre
    dist = np.abs(R_ @ axis) + 0.3 * np.maximum(np.linalg.norm(R_ - np.outer(R_ @ axis, axis), axis=1) - rad, 0)
    best = None
    for v in np.argsort(dist, kind='stable')[:20]:
        for n_ in sorted(cl_nbr[v]):
            e_ = P0[n_] - P0[v]
            if abs(e_ @ axis) > 0.5 * np.linalg.norm(e_): continue
            Lp = cl_loop(v, n_)
            if Lp is None: continue
            sc_ = np.abs((P0[Lp] - centre) @ axis).max()
            if best is None or sc_ < best[0]: best = (sc_, Lp)
    return best[1]
def cl_flood(seeds, walls):  # the skin reached from the seeds without crossing a hem (the hem itself included)
    wall = set(int(x) for w_ in walls for x in w_); inn = set(); st_ = list(seeds)
    while st_:
        v = st_.pop()
        if v in inn: continue
        inn.add(v)
        if v not in wall: st_ += [n_ for n_ in cl_nbr[v] if n_ not in inn]
    m_ = np.zeros(NB, bool); m_[sorted(inn)] = True; return m_
def CJ(n, k=0): return J0[BI[n], k]
def cl_near(p): return int(np.argmin(np.linalg.norm(P0 - p, axis=1)))
cl_ua = CJ('upperarm01.L'), CJ('upperarm01.L', 1); cl_hip = (CJ('upperleg01.L') + CJ('upperleg01.R')) / 2
HEM = {'ankle.L': cl_hem(np.array([CJ('foot.L')[0], 0.10, CJ('foot.L')[2]]), CJ('lowerleg01.L', 1) - CJ('lowerleg01.L')),  # a hand's width above the floor
       'sleeve.L': cl_hem(cl_ua[0] + 0.33 * (cl_ua[1] - cl_ua[0]), cl_ua[1] - cl_ua[0]),                             # a third down the upper arm
       'neck': cl_hem(CJ('neck01'), CJ('neck01', 1) - CJ('neck01')),                                                  # a crew neck, at the neck's base
       'hip': cl_hem(cl_hip + [0, 0.06, 0], np.array([0, 1.0, 0]), 0.25),                                             # the shirt's lower edge, at the hip bones
       'waist': cl_hem(cl_hip + [0, 0.13, 0], np.array([0, 1.0, 0]), 0.25)}                                           # the leggings' waist, at the navel
for k_ in ('ankle', 'sleeve'): HEM[k_ + '.R'] = mir[HEM[k_ + '.L']]
GARMENTS = [('leggings', cl_flood([cl_near(CJ('lowerleg01.L') + [0, 0, 0.06]), cl_near(CJ('lowerleg01.R') + [0, 0, 0.06])], [HEM['waist'], HEM['ankle.L'], HEM['ankle.R']]), ['waist', 'ankle.L', 'ankle.R']),
            ('shirt', cl_flood([cl_near(CJ('spine02') + [0, 0, 0.12])], [HEM['neck'], HEM['sleeve.L'], HEM['sleeve.R'], HEM['hip']]), ['neck', 'sleeve.L', 'sleeve.R', 'hip'])]
from scipy.spatial import ConvexHull
CL_SLICE, CL_DEEP = 0.007, (0.0008, 0.004)             # a slice's half thickness; a point bridges from 0.8 mm inside the hull, fully from 4 mm
cl_torso = PARTS.index('torso') + 1
cl_armpit = CJ('upperarm01.L')[1] - 0.05
def cl_bridges(gm, zone):  # per point of the zone: (point, a, b, t, s) where it lies inside its level slice's convex hull
    out = []; zv = np.where(gm & zone)[0]
    for v in zv:
        sl = zv[np.abs(P0[zv, 1] - P0[v, 1]) < CL_SLICE]; Q = P0[sl][:, [0, 2]]
        if len(sl) < 4: continue
        hv = sl[ConvexHull(Q).vertices]
        if v in set(hv.tolist()): continue
        p_ = P0[v, [0, 2]]; best = None
        for k in range(len(hv)):
            A_, B_ = P0[hv[k], [0, 2]], P0[hv[(k + 1) % len(hv)], [0, 2]]; e_ = B_ - A_
            t_ = float(np.clip((p_ - A_) @ e_ / (e_ @ e_), 0, 1)); d_ = np.linalg.norm(A_ + t_ * e_ - p_)
            if best is None or d_ < best[0]: best = (d_, hv[k], hv[(k + 1) % len(hv)], t_)
        d_, a_, b_, t_ = best
        if d_ < CL_DEEP[0]: continue
        u_ = np.clip((d_ - CL_DEEP[0]) / (CL_DEEP[1] - CL_DEEP[0]), 0, 1)
        out.append((v, a_, b_, t_, u_ * u_ * (3 - 2 * u_)))
    return out
CL_ZONE = {'leggings': np.zeros(NB, bool),                                  # none: the page wraps the leggings' pelvis in each pose
           'shirt': (P0[:, 1] < cl_armpit) & (PART[:NB] == cl_torso)}  # the trunk below the armpits
CL_H, CL_HEMH, CL_OVER = 0.0025, 0.0035, 0.0015        # the cloth's height over the skin, in a band at each hem, and a garment's over the one beneath
CLV = []; CLT = []; CLH = []; CLB = []; cl_off = [[0, 0]]
for gname, gm, hems in GARMENTS:
    gv = np.where(gm)[0]; loc = np.full(NB, -1); loc[gv] = np.arange(len(gv))
    gq = loc[quads[gm[quads].all(1)]]; gt = np.stack([gq[:, [0, 1, 2]], gq[:, [0, 2, 3]]], 1).reshape(-1, 3)  # each covered quad as two triangles (q0 q1 q2, q0 q2 q3): its edges are the cloth's neighbours
    ring = np.full(NB, 99); cur = set(int(x) for h_ in hems for x in HEM[h_])
    for r_ in range(2):
        for v in cur: ring[v] = min(ring[v], r_)
        cur = set(n_ for v in cur for n_ in cl_nbr[v] if gm[n_] and ring[n_] == 99)
    CLV.append(gv); CLT.append(gt); CLH.append(np.where(ring[gv] <= 1, CL_HEMH, CL_H))
    br = cl_bridges(gm, CL_ZONE[gname])                                                   # a hem across a hollow spans it too
    CLB += [(loc[v] + cl_off[-1][0], loc[a_] + cl_off[-1][0], loc[b_] + cl_off[-1][0], t_, s_) for v, a_, b_, t_, s_ in br]
    print('clothes: %s bridges %d (mirror-asymmetric %d)' % (gname, len(br), len({v for v, *_ in br} ^ {int(mir[v]) for v, *_ in br})))
    cl_off.append([cl_off[-1][0] + len(gv), cl_off[-1][1] + len(gt)])
    print('clothes: %s, %d points, %d triangles, asymmetric points %d' % (gname, len(gv), len(gt), int((gm != gm[mir]).sum())))
CLH = np.concatenate(CLH); clhs = float(CLH.max() / 255)
put('clothes_v', np.concatenate(CLV).astype(np.uint16)); put('clothes_t', np.concatenate(CLT).astype(np.uint16))
put('clothes_height', np.round(CLH / clhs).astype(np.uint8))
put('clothes_bridge', np.array([[v, a_, b_] for v, a_, b_, _, _ in CLB], np.uint16)); put('clothes_bridge_ts', np.round(np.array([[t_, s_] for *_, t_, s_ in CLB]) * 255).astype(np.uint8))
header.update({
    'format': 'bell-human-body 2', 'units': 'metres, y up, the body faces +z; rest is MakeHuman\'s A-pose',
    'pos_lo': lo.tolist(), 'pos_hi': hi.tolist(), 'vectors': VN, 'bones': order, 'parents': parents, 'parts': PARTS,
    'K': BODY_BASIS, 'KC': FACE_BASIS, 'face_delta_scale': fdscale, 'faceless_scale': flscale, 'ft_off': FToff, 'ft_scale': FTs, 'ngood': NGOOD, 'nbody': NB, 'nbodytri': NBT, 'face_vectors': FVN, 'face_params': [p[0] for p in FPARAMS], 'ancestry': [n_ for n_, _ in ANC], 'ancestry_off': NPAIR, 'body_params': ['headdepth'], 'bt_off': BToff, 'bt_scale': BTs,
    'clothes': {'garments': [{'name': g_[0], 'v': [cl_off[i_][0], cl_off[i_ + 1][0]], 't': [cl_off[i_][1], cl_off[i_ + 1][1]]} for i_, g_ in enumerate(GARMENTS)], 'height_scale': clhs, 'ts_scale': 1 / 255, 'over': CL_OVER, 'rule': 'heights are in metres (clothes_height times height_scale); over is the metres a later garment lies out from an earlier one where both cover a skin point. At rest a cloth point c is its skin point p plus the normal n times its height; a bridge point (i, a, b, t, s; t and s are clothes_bridge_ts times ts_scale) moves to c(i) + s (c(a) + t (c(b) - c(a)) - c(i)), its own level (y) kept; the leggings have no bridges: the page wraps their pelvis in each pose; the page then smooths the cloth (never below its height). Posed, a bridge point is s of the way from its own skinned place to the line between a and b each skinned by its own weights (t along it), plus its rest offset from that line turned by its own skinning; a point over an earlier garment spans as the point beneath it'},
    'strokes': STROKES, 'units_face': UNITS,
    'skull_centre': 'head joint + 0.45 (head tail - head joint) + (0, 0, -0.01)', 'source': {
        'project': 'MakeHuman (makehumancommunity/makehuman)', 'commit': 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482',
        'licence': 'CC0 1.0 Universal (LICENSE.ASSETS.md; each target file states CC0; the face pose units\' json states CC0)',
        'files': 'makehuman/data/3dobjs/base.obj, rigs/default.mhskel, default_weights.mhw, macrodetails, measure, stomach, buttocks and armslegs targets; targets/eyes, nose, mouth, chin, eyebrows; poseunits/face-poseunits.bvh and .json (see ASSETS.md)',
        'changes': 'body group plus the eye, teeth and tongue helpers; a faceless form as the base, and one exact face basis (the face, the body targets\' original face deltas, eight proportion pairs) used with the face; face bones kept for the jaw, eyes, lids, brows and tongue, the rest merged; morph targets combined per macro corner and compressed by SVD over the symmetric half; units to metres'}})
# ---------------------------------------------------------------- breath: two morph targets on the trunk, breath.ribs and breath.belly
# MakeHuman's targets have none, so they are made here on the rest form from its own landmarks: the top of the sternum (the
# collarbones' inner ends), the lower sternum 17 cm below it, the costal margin (a V from the lower sternum down to the lowest
# ribs at the flanks), the navel (the leggings' waist) and the pubis (the hips' joints). The trunk is where the spine's bones carry
# the skin (not the arms, the collarbones or the neck). At full depth (weight 1, a slow full breath):
#   breath.ribs: the lower sternum 8 mm forward, the upper chest 4 mm forward and 1 mm up, nothing at the collarbones (the pump
#     handle); the lower ribs 4 mm out to each side (the bucket handle);
#   breath.belly: the front of the abdomen 15 mm forward between the costal margin and the navel, fading to nothing at the pubis
#     and round the flanks (3 mm out at the waist).
# The back never moves. Each is smoothed over the skin (Taubin's pair of steps), made mirror-symmetric, and stored sparse with its
# change of normal (so the light follows the breath), with two points across the trunk for each, front and back: the page scales a
# target by the morphed trunk's depth there over the rest form's. Appended after every block above, which are unchanged.
BR_SP = [BI[n] for n in ('root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01')]
br_trunk = np.array([sum(acc[v].get(b, 0) for b in BR_SP) / (sum(acc[v].values()) or 1) for v in range(NB)])
br_hip = (J0[BI['upperleg01.L'], 0] + J0[BI['upperleg01.R'], 0]) / 2
br_notch = J0[BI['clavicle.L'], 0, 1] + 0.01                   # the top of the sternum
br_xiph = br_notch - 0.17                                     # the lower sternum
br_navel = br_hip[1] + 0.13                                   # as the leggings' waist
br_pubis = br_hip[1]
BX, BY, BZ = P0[:, 0], P0[:, 1], P0[:, 2]
br_mid = np.abs(BX) < 0.03
br_bins = np.arange(br_pubis - 0.05, br_notch + 0.06, 0.01)
br_zc = np.array([0.5 * (BZ[s_].max() + BZ[s_].min()) if s_.any() else np.nan for s_ in (br_mid & (np.abs(BY - y) < 0.01) & (br_trunk > 0.5) for y in br_bins)])
br_ok = ~np.isnan(br_zc); zc = np.interp(BY, br_bins[br_ok], br_zc[br_ok])                            # the trunk's middle, front to back, at each height
ang = np.degrees(np.arctan2(np.abs(BX), BZ - zc))             # 0 straight ahead, 90 at the side, 180 behind
cmy = br_xiph - 1.2 * np.abs(BX)                              # the costal margin: down from the lower sternum to the lowest ribs
def br_ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
pump = 0.008 * br_ss(br_notch + 0.005, br_xiph, BY) * br_ss(cmy - 0.04, cmy, BY) * br_ss(85, 20, ang)
Dr = np.zeros((NB, 3)); Dr[:, 2] = pump; Dr[:, 1] = pump * 0.35 * br_ss(br_xiph + 0.02, br_xiph + 0.12, BY)
bucket = 0.004 * br_ss(cmy - 0.03, cmy + 0.02, BY) * br_ss(br_xiph + 0.04, br_xiph - 0.04, BY) * br_ss(35, 80, ang) * br_ss(135, 100, ang)
Dr[:, 0] += np.sign(BX) * bucket
belly = 0.015 * br_ss(br_pubis + 0.01, br_navel + 0.05, BY) * br_ss(cmy + 0.02, cmy - 0.06, BY) * br_ss(125, 0, ang) ** 1.3
hn = np.stack([BX, np.zeros(NB), BZ - zc], 1); hn /= np.linalg.norm(hn, axis=1, keepdims=True) + 1e-12   # out from the trunk's middle, level
belly += 0.003 * np.exp(-((BY - br_navel - 0.01) / 0.03) ** 2) * br_ss(40, 80, ang) * br_ss(130, 95, ang)   # the waist, out at the sides
Db = belly[:, None] * hn
for D_ in (Dr, Db):
    D_ *= np.clip(br_trunk, 0, 1)[:, None] ** 2
    for it in range(20):                                       # smoothed over the skin, without shrinking
        D_ += (0.6 if it % 2 == 0 else -0.62) * (An @ D_ - D_)
    D_[:] = (D_ + D_[mir] * [-1, 1, 1]) / 2
def br_normals(P):
    T_ = tris[:NGOOD]; T_ = T_[(T_ < NB).all(1)]; fn = np.cross(P[T_[:, 1]] - P[T_[:, 0]], P[T_[:, 2]] - P[T_[:, 0]]); N_ = np.zeros((NB, 3))
    for k in range(3): np.add.at(N_, T_[:, k], fn)
    return N_ / (np.linalg.norm(N_, axis=1, keepdims=True) + 1e-12)
br_n0 = br_normals(P0); dNr = br_normals(P0 + Dr) - br_n0; dNb = br_normals(P0 + Db) - br_n0
BRI = np.where((np.linalg.norm(Dr, axis=1) > 2e-5) | (np.linalg.norm(Db, axis=1) > 2e-5))[0]
BRV = np.concatenate([Dr[BRI], Db[BRI], dNr[BRI], dNb[BRI]], 1)          # per point: the ribs' and the belly's move, then their change of normal
brs = [float(np.abs(BRV[:, 3 * k:3 * k + 3]).max() / 32767) for k in range(4)]
BRQ = np.round(BRV / np.repeat(brs, 3)).astype(np.int16)
def br_across(D_):  # the point that moves most, and the back of the trunk level with it
    f = int(np.argmax(np.linalg.norm(D_, axis=1) * (np.abs(BX) < 1e-6))); back = np.where((np.abs(BX) < 1e-6) & (np.abs(BY - BY[f]) < 0.012) & (BZ < zc))[0]
    b = int(back[np.argmin(BZ[back])]); return [f, b, float(BZ[f] - BZ[b])]
put('breath_i', BRI.astype(np.uint16)); put('breath_v', BRQ)
header['breath'] = {'targets': ['breath.ribs', 'breath.belly'], 'scale': brs, 'across': [br_across(Dr), br_across(Db)],
    'rule': 'per point of breath_i, breath_v times scale (by threes) is the ribs\' move, the belly\'s move, the ribs\' change of normal and the belly\'s, in metres on the rest form at weight 1; a body scales each target by its trunk\'s depth across (the z of the front point less the back\'s) over the rest form\'s'}
def br_side(y):  # the widest point of the trunk level with y
    s_ = np.where((np.abs(BY - y) < 0.01) & (BX > 0) & (br_trunk > 0.5))[0]; return s_[np.argmax(BX[s_])]
br_f = header['breath']['across']
print('breath: %d points; at full depth: lower sternum %.1f mm forward, %.1f up at the upper chest; lower ribs %.1f mm out; upper belly %.1f mm forward, waist %.1f mm out; collarbones %.2f mm' % (
    len(BRI), Dr[br_f[0][0], 2] * 1e3, Dr[np.argmin(np.abs(BY - (br_xiph + 0.10)) + 9 * (np.abs(BX) > 1e-6)), 1] * 1e3, Dr[br_side(br_xiph - 0.06), 0] * 1e3, Db[br_f[1][0], 2] * 1e3, Db[br_side(br_navel), 0] * 1e3,
    np.linalg.norm(Dr + Db, axis=1)[np.array([sum(acc[v].get(BI[c], 0) for c in ('clavicle.L', 'clavicle.R')) for v in range(NB)]) > 0.3].max() * 1e3))
print('breath: across', br_f, 'heights: sternum top %.3f, lower %.3f, navel %.3f, pubis %.3f; lower sternum point y %.3f, belly point y %.3f' % (br_notch, br_xiph, br_navel, br_pubis, BY[br_f[0][0]], BY[br_f[1][0]]))
if CAPS: header['capsules'] = CAPS
# ---------------------------------------------------------------- the shoulder's correctives (correctives.py): solved here on this file as the
# page reads it (its blocks and header so far), appended as blocks corrective_i, corrective_basis, corrective_basis_scale, corrective_coef
CORRECTIVE_WORKERS = 2   # solves in parallel (each body's 26 states are one job; the result does not depend on it)
if CAPS:
    import correctives
    _hj = json.dumps(header, separators=(',', ':')).encode(); _hj += b' ' * ((-len(_hj)) % 4)
    header['correctives'] = correctives.bake(struct.pack('<I', len(_hj)) + _hj + b''.join(blocks), put, workers=CORRECTIVE_WORKERS)
hj = json.dumps(header, separators=(',', ':')).encode()
hj += b' ' * ((-len(hj)) % 4)
with open(OUT, 'wb') as f:
    f.write(struct.pack('<I', len(hj))); f.write(hj)
    for b in blocks: f.write(b)
print('wrote', OUT, os.path.getsize(OUT), 'bytes; header', len(hj))
