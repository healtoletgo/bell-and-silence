"""The breath's targets for body.bin (build.py calls make()): three parts, breath.chest, breath.ribs and breath.belly, each with two
shapes by weight, an in-between at 1 (a slow full breath) and the target at 2 (the exaggerated end), so a breath past 1 blends toward a shape
made for it rather than scaling one past where it was made.

One cause: the chest and the ribs are the skeleton's own moves. The fitted skeleton (../bones.json, read as data) is placed at the
page's default body, where it was fitted, and each moving bone is given a rigid turn per part and shape (bone_moves):
  chest, the pump handle: ribs 1-10 turn about a level side-to-side axis through each rib's head, lifting their fronts; the sternum
    takes the rigid move that best fits the front ends of ribs 1-7; each clavicle turns about its outer end so its inner end follows
    the top of the sternum; at the target only, T1-T12 tilt back about their bodies (their spines move in, away from the back's skin);
  ribs, the bucket handle: ribs 4-12 turn about the line from the rib's head to the sternum, the lower ribs most, middles out and up.
A rib point within CARTILAGE of the sternum blends from its rib's move to the sternum's (the costal cartilage bends: bone_disp, the
page's skelBreath). Each trunk skin point near a moving bone takes the move of the bone points nearest it (fading out from 4 to
9 cm off the bone and round the back), then is smoothed as before: skin over a rib moves as the rib moves.
The belly has no bone (the skeleton has no diaphragm): as before, from the body's landmarks, with a target of its own."""
import base64, json, os
import numpy as np
from scipy.spatial import cKDTree
import rig

PARTS = ['chest', 'ribs', 'belly']
SHAPES = [1, 2]                                    # the weights of each part's shapes: an in-between at 1, the target at 2
CARTILAGE = 0.04                                    # metres: a rib point this near the sternum or nearer starts to take its move
REACH = (0.04, 0.09)                                # skin within the first of a moving bone takes its move; none past the second
# the turns, in degrees, per rib 1..12 (index 0 unused), at weights 1 and 2
PUMP = {1: 6.0, 2: 15.0}                   # the pump handle at share 1: the lower sternum about 8 mm forward at 1, 12 at 2 (and as far up)
PUMP_SHARE = {1: [0, .1, .2, .4, .75, .8, .7, .55, .4, .3, .2, 0, 0],   # a quiet full breath barely lifts the upper chest;
              2: [0, .65, .8, .95, 1, .9, .75, .6, .45, .35, .25, 0, 0]}     # the exaggerated end lifts it too (the full yogic breath's last part)
BUCKET = {1: 2.0, 2: 10.0}                 # the bucket handle at share 1: the lower ribs about 4 mm out at 1, 10 at 2
BUCKET_SHARE = [0, 0, 0, 0, .1, .2, .35, .55, .75, .9, 1, .7, .5]
EXTEND = {1: 0.0, 2: 5.0}                 # the chest vertebrae's tilt back, in all (T1-T12, most in the middle)
ARM_BONES = ('upperarm', 'shoulder', 'lowerarm')                     # (by name: the arm's bones from the shoulder down)
SKIN_BONES = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'clavicle.L', 'clavicle.R', 'neck01']  # skin these carry may breathe (not the arms or the head)
LIFT = (0.025, 0.06)                                # metres: bone this near the skin lifts it, fully within the first, fading out by the second
THIN, DEEP = 0.01, 0.03                             # the check: a bone point within THIN of the skin may come at most 0.5 mm nearer; to DEEP, at most a fifth of its depth (deeper bone cannot reach the skin with moves under 2 cm)


def _rot(ax, a):
    ax = np.asarray(ax, float); ax = ax / np.linalg.norm(ax); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def _about(R, o):  # the 3x4 map turning by R about the point o
    M = np.zeros((3, 4)); M[:, :3] = R; M[:, 3] = o - R @ o; return M


def _ap(M, P): return P @ M[:, :3].T + M[:, 3]


I34 = np.hstack([np.eye(3), np.zeros((3, 1))])


def skeleton(path, D):
    """the moving bones' points at the default body D: {id: (n, 3)}; and every bone's, for the clearance check"""
    d = json.load(open(path))
    Q = np.frombuffer(base64.b64decode(d['positions']), np.uint16).reshape(-1, 3).astype(float)
    lo, hi = np.array(d['quant']['lo']), np.array(d['quant']['hi']); off = lo + Q / 65535 * (hi - lo)
    B = {}
    for b in d['bones']:
        for s, at in b['at'].items():
            B[b['name'] if s == 'M' else b['name'] + '.' + s] = D.REST[D.BI[at['joint']]] + off[at['v'][0]:at['v'][0] + at['v'][1]]
    return B


def _ends(P, k):  # a rib's head (by its vertebra) and its front end (by the sternum; for 11 and 12, its far end)
    zm = np.median(P[:, 2]); post, ant = P[P[:, 2] < zm], P[P[:, 2] >= zm]
    h = post[np.abs(post[:, 0]) < np.abs(post[:, 0]).min() + 0.008].mean(0)
    e = P[np.argsort(-np.linalg.norm(P - h, axis=1))[:8]].mean(0) if k >= 11 else ant[np.abs(ant[:, 0]) < np.abs(ant[:, 0]).min() + 0.008].mean(0)
    return h, e


def bone_moves(B):
    """{bone id: {part: {shape: 3x4}}} (a bone missing from a part does not move in it)"""
    St = B['sternum']; xi = St[np.argmin(St[:, 1])]; top = St[np.argmax(St[:, 1])]
    M = {}
    for sh in SHAPES:
        ends = []
        for k in range(1, 13):
            for s, sg in (('L', 1), ('R', -1)):
                i = 'rib%d.%s' % (k, s); P = B[i]; h, e = _ends(P, k)
                if PUMP_SHARE[sh][k]:
                    Mp = _about(_rot([-1, 0, 0], np.radians(PUMP[sh] * PUMP_SHARE[sh][k])), h); M.setdefault(i, {}).setdefault('chest', {})[sh] = Mp
                    if k <= 7: ends.append((e, _ap(Mp, e[None])[0]))
                if BUCKET_SHARE[k]:
                    to = np.array([0, e[1], St[np.argmin(np.abs(St[:, 1] - e[1])), 2]]) if k <= 7 else (xi if k <= 10 else e)
                    mid = P[np.argmax(sg * P[:, 0])]; a = np.radians(BUCKET[sh] * BUCKET_SHARE[k]); R = _rot(to - h, a)
                    if sg * (R @ (mid - h))[0] < sg * (mid - h)[0]: R = _rot(to - h, -a)
                    M.setdefault(i, {}).setdefault('ribs', {})[sh] = _about(R, h)
        a = np.array([x for x, _ in ends]); b = np.array([y for _, y in ends]); ca, cb = a.mean(0), b.mean(0)
        U, _, Vt = np.linalg.svd((a - ca).T @ (b - cb)); R = Vt.T @ np.diag([1, 1, np.sign(np.linalg.det(Vt.T @ U.T))]) @ U.T
        Ms = np.zeros((3, 4)); Ms[:, :3] = R; Ms[:, 3] = cb - R @ ca; M.setdefault('sternum', {}).setdefault('chest', {})[sh] = Ms
        for s, sg in (('L', 1), ('R', -1)):
            P = B['clavicle.' + s]; la = P[np.argsort(-sg * P[:, 0])[:6]].mean(0); me = P[np.argsort(sg * P[:, 0])[:6]].mean(0)
            v0, v1 = me - la, _ap(Ms, me[None])[0] - la; ax = np.cross(v0, v1); ang = np.arctan2(np.linalg.norm(ax), v0 @ v1)
            if ang > 1e-9: M.setdefault('clavicle.' + s, {}).setdefault('chest', {})[sh] = _about(_rot(ax, ang), la)
        if EXTEND[sh]:
            tilt = np.sin(np.pi * (np.arange(1, 13) - 0.5) / 12); tilt *= EXTEND[sh] / tilt.sum()
            for k in range(1, 13):
                P = B['T%d' % k]; c = P[P[:, 2] > np.median(P[:, 2])].mean(0)
                M.setdefault('T%d' % k, {}).setdefault('chest', {})[sh] = _about(_rot([-1, 0, 0], np.radians(-tilt[k - 1])), c)
    return M


def bone_disp(B, M, i, part, sh):
    """a moving bone's points' move (n, 3) in a part and shape: its rigid turn, the cartilage blended toward the sternum's"""
    P = B[i]; m = M.get(i, {}).get(part, {}).get(sh); d = _ap(m, P) - P if m is not None else np.zeros_like(P)
    if i.startswith('rib') and 'sternum' in M and part in M['sternum']:
        dist = cKDTree(B['sternum']).query(P)[0]; t = np.clip(1 - dist / CARTILAGE, 0, 1); t = t * t * (3 - 2 * t)
        d = d + t[:, None] * ((_ap(M['sternum'][part][sh], P) - P) - d)
    return d


def make(data, bones_path, P0, NB, trunkw, armw, An, mir, normals, landmarks, log=print):
    """the breath block: (BRI, BRQ, header entry). trunkw: each skin point's weight on SKIN_BONES; armw: on the arm's bones (ARM_BONES)"""
    H, A = rig.parse(data); D = rig.Body(H, A, rig.DEFAULT); Pd = D.POS[:NB]
    B = skeleton(bones_path, D); M = bone_moves(B)
    ids = sorted(M); BP = np.concatenate([B[i] for i in ids]); tree = cKDTree(BP)
    X, Y, Z = Pd[:, 0], Pd[:, 1], Pd[:, 2]
    zc = landmarks['zc']; ang = np.degrees(np.arctan2(np.abs(X), Z - zc))           # 0 straight ahead, 90 at the side, 180 behind
    dist, nn = tree.query(Pd, k=8)
    w = 1 / (dist ** 4 + 1e-10); w /= w.sum(1, keepdims=True)
    reach = np.clip((REACH[1] - dist[:, 0]) / (REACH[1] - REACH[0]), 0, 1); reach = reach * reach * (3 - 2 * reach)
    front = np.clip((155 - ang) / 40, 0, 1); front = front * front * (3 - 2 * front)
    region = np.clip(trunkw / 0.6, 0, 1) * (1 - np.clip(armw, 0, 1)) ** 2 * front    # the trunk's skin, not the arm's (an arm can lie along the trunk), nor the back's
    keep = reach * region
    sk = cKDTree(Pd); N0 = normals(Pd); bs = sk.query(BP)[1]
    T = {}
    for part in ('chest', 'ribs'):
        for sh in SHAPES:
            dB = np.concatenate([bone_disp(B, M, i, part, sh) for i in ids])
            Dk = (w[:, :, None] * dB[nn]).sum(1) * keep[:, None]
            for it in range(20):                                                    # smoothed over the skin, without shrinking (as before)
                Dk += (0.6 if it % 2 == 0 else -0.62) * (An @ Dk - Dk)
            Dk *= ((1 - np.clip(armw, 0, 1)) ** 2 * front)[:, None]                  # (the smoothing spreads a move; the arm and the back stay still)
            Dk[:] = (Dk + Dk[mir] * [-1, 1, 1]) / 2
            # where bone lies under thin skin (within LIFT[0]), the skin over it is lifted by what it falls short of the bone's move out,
            # blended over LIFT[1] round it, so the smoothing and the fades never let a bone come nearer the skin there
            sd0 = ((BP - Pd[bs]) * N0[bs]).sum(1); short = ((dB - Dk[bs]) * N0[bs]).sum(1); t = (sd0 > -LIFT[0]) & (short > 0)
            if t.any():
                near = cKDTree(BP[t]).query_ball_point(Pd, LIFT[1]); lift = np.zeros(NB)
                for v, js in enumerate(near):
                    if js: dd = np.linalg.norm(BP[t][js] - Pd[v], axis=1); f = np.clip((LIFT[1] - dd) / (LIFT[1] - LIFT[0]), 0, 1); lift[v] = (short[t][js] * f * f * (3 - 2 * f)).max()
                Dk += (lift * region)[:, None] * N0; Dk[:] = (Dk + Dk[mir] * [-1, 1, 1]) / 2
            T[part, sh] = Dk
    for sh in SHAPES: T['belly', sh] = belly(sh, Pd, landmarks, An, mir, trunkw)
    # the check: no bone point comes nearer the skin than it is still (by more than 0.5 mm), at either shape
    worst = {}
    for sh in SHAPES:
        dB = np.concatenate([sum(bone_disp(B, M, i, part, sh) for part in ('chest', 'ribs')) for i in ids])
        DS = sum(T[part, sh] for part in PARTS)
        _, s = sk.query(BP); sd0 = ((BP - Pd[s]) * N0[s]).sum(1); sd1 = ((BP + dB - Pd[s] - DS[s]) * N0[s]).sum(1)
        g = sd1 - sd0; thin = sd0 > -THIN; mid = ~thin & (sd0 > -DEEP)
        own = np.concatenate([[i] * len(B[i]) for i in ids]); k = np.argmax(np.where(thin, g, -1)); log('breath: at %s the thin worst is %s at %s, %.1f mm deep, bone %s skin %s mm' % (sh, own[k], np.round(BP[k], 3), -sd0[k] * 1e3, np.round(dB[k] * 1e3, 1), np.round(DS[s[k]] * 1e3, 1)))
        k = np.argmax(np.where(mid, g + 0.2 * sd0, -1)); log('breath: at %s the deep worst is %s at %s, %.1f mm deep, bone %s skin %s mm' % (sh, own[k], np.round(BP[k], 3), -sd0[k] * 1e3, np.round(dB[k] * 1e3, 1), np.round(DS[s[k]] * 1e3, 1)))
        worst[sh] = (float(g[thin].max() * 1e3), float((g + 0.2 * sd0)[mid].max() * 1e3), int(((sd1 > 0) & (sd0 <= 0)).sum()))
    BRI = np.where(sum(np.linalg.norm(T[k], axis=1) for k in T) > 2e-5)[0]
    n0 = normals(P0); moves = [T[p, s] for p in PARTS for s in SHAPES]; dn = [normals(P0 + m) - n0 for m in moves]
    BRV = np.concatenate([m[BRI] for m in moves] + [n[BRI] for n in dn], 1)
    scale = [float(np.abs(BRV[:, 3 * k:3 * k + 3]).max() / 32767) for k in range(12)]
    BRQ = np.round(BRV / np.repeat(scale, 3)).astype(np.int16)
    def across(Dk):  # the point that moves most, and the back of the trunk level with it, at the default body
        f = int(np.argmax(np.linalg.norm(Dk, axis=1) * (np.abs(P0[:, 0]) < 2e-4)))
        back = np.where((np.abs(P0[:, 0]) < 2e-4) & (np.abs(Y - Y[f]) < 0.012) & (Z < zc[f]))[0]; b = int(back[np.argmin(Z[back])])
        return [f, b, float(Z[f] - Z[b])]
    entry = {'parts': ['breath.' + p for p in PARTS], 'weights': SHAPES, 'scale': scale,
             'across': [across(T['chest', 1]), across(T['chest', 1]), across(T['belly', 1])],   # the ribs' sideways move is scaled by the chest's depth
             'bones': {i: {p: {str(s): [round(float(x), 7) for x in M[i][p][s].ravel()] for s in M[i][p]} for p in M[i]} for i in ids},
             'cartilage': CARTILAGE,
             'rule': 'per point of breath_i, breath_v times scale (by threes) is the move of each part at each shape (chest at weights 1 and 2, ribs at 1 and 2, belly at 1 and 2), then the six changes of normal in the same order, in metres at weight 1 on the rest form. A part at amount a (0 to the last weight) is piecewise linear in its shapes by weight, from no move at 0. A body scales each part by its trunk\'s depth across (the z of the front point less the back\'s) over the default body\'s. bones: per bone of bones.json, per part and shape, a 3x4 map (row-major) of its points at the default body; a bone point\'s move in a part is its map\'s, and a rib point within cartilage metres of the sternum blends to the sternum\'s move by smoothstep of 1 - its distance over cartilage'}
    w1 = lambda p, v: T[p, 1][v] * 1e3; w2 = lambda p, v: T[p, 2][v] * 1e3
    xi = entry['across'][0][0]; bl = entry['across'][2][0]
    side = lambda y: (lambda s_: s_[np.argmax(X[s_])])(np.where((np.abs(Y - y) < 0.01) & (X > 0) & (trunkw > 0.5))[0])
    rs = side(landmarks['xiph'] - 0.06)
    log('breath: %d points; at 1 / 2: lower sternum %.1f / %.1f mm forward, %.1f / %.1f up; lower ribs %.1f / %.1f out; upper belly %.1f / %.1f forward' % (
        len(BRI), w1('chest', xi)[2], w2('chest', xi)[2], w1('chest', xi)[1], w2('chest', xi)[1], w1('ribs', rs)[0], w2('ribs', rs)[0], w1('belly', bl)[2], w2('belly', bl)[2]))
    log('breath: bones nearer the skin than still, at most (mm; within %d mm of it / to %d mm, past a fifth of the depth; points out through it): ' % (THIN * 1e3, DEEP * 1e3) + ', '.join('at %s %.2f / %.2f (%d)' % (s, *worst[s]) for s in SHAPES))
    St = B['sternum']; top = St[np.argmax(St[:, 1])]; cl = B['clavicle.L']; me = cl[np.argmin(cl[:, 0])]
    bm = lambda i, p, sh: np.abs(sum(bone_disp(B, M, i, q, sh) for q in ('chest', 'ribs'))).max(0) * 1e3
    for sh in SHAPES: log('breath: bones at %s: top of the sternum %s mm up, forward; clavicle inner end %.1f up; rib 6 most %s; rib 10 most %s (x, y, z)' % (sh,
        np.round((_ap(M['sternum']['chest'][sh], top[None])[0] - top)[1:] * 1e3, 1), (_ap(M['clavicle.L']['chest'][sh], me[None])[0] - me)[1] * 1e3, np.round(bm('rib6.L', 0, sh), 1), np.round(bm('rib10.L', 0, sh), 1)))
    bad = [s for s in SHAPES if worst[s][0] > 0.5 or worst[s][1] > 0 or worst[s][2]]
    if bad: raise SystemExit('breath: at %s a bone comes too near the skin, or through it (see above)' % bad)
    entry['check'] = {str(s): {'thin': round(worst[s][0], 2), 'deep': round(worst[s][1], 2), 'through': worst[s][2]} for s in SHAPES}
    return BRI, BRQ, entry


def belly(sh, P, L, An, mir, trunkw):
    """the belly's move at a shape: the front of the abdomen forward between the costal margin and the pubis, the waist out a little.
    at 1 as round 1 (15 mm, its peak between the costal margin and the navel); at 2 (32 mm) lower and rounder, toward the navel,
    the waist 7 mm out: a deliberate belly breath, not a balloon (the margin and the pubis stay where they are)"""
    X, Y, Z = P[:, 0], P[:, 1], P[:, 2]; zc = L['zc']
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    ang = np.degrees(np.arctan2(np.abs(X), Z - zc)); cmy = L['xiph'] - 1.2 * np.abs(X)
    if sh == 1:
        b = 0.015 * ss(L['pubis'] + 0.01, L['navel'] + 0.05, Y) * ss(cmy + 0.02, cmy - 0.06, Y) * ss(125, 0, ang) ** 1.3
        b += 0.003 * np.exp(-((Y - L['navel'] - 0.01) / 0.03) ** 2) * ss(40, 80, ang) * ss(130, 95, ang)
    else:
        b = 0.045 * ss(L['pubis'] + 0.005, L['navel'] + 0.02, Y) * ss(cmy + 0.01, cmy - 0.07, Y) * ss(130, 0, ang) ** 1.1
        b += 0.010 * np.exp(-((Y - L['navel'] - 0.01) / 0.04) ** 2) * ss(40, 80, ang) * ss(135, 95, ang)
    hn = np.stack([X, np.zeros(len(X)), Z - zc], 1); hn /= np.linalg.norm(hn, axis=1, keepdims=True) + 1e-12
    D = b[:, None] * hn; D *= np.clip(trunkw, 0, 1)[:, None] ** 2
    for it in range(20): D += (0.6 if it % 2 == 0 else -0.62) * (An @ D - D)
    D[:] = (D + D[mir] * [-1, 1, 1]) / 2
    return D
