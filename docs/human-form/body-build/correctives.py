"""The shoulder's pose-space correctives, solved at build time (see ../ASSETS.md, "Correctives").

Skinning alone turns the skin about the bones; at the shoulder, where the arm swings far on a ball joint under a moving girdle, the
skin stretches into one web, sinks into the blade and the arm bone's head, and gains or loses volume. For each of STATES (the arm's
direction in the chest's frame; the girdle follows by the rhythm), a corrected shape of the left shoulder is solved against the
girdle's bones (the header's capsules, placed on the body by each bone's size rule): the skinned shoulder's edges held near their
rest lengths, the skin held off the capsules (and out past any that came through it, by the skin's own winding number), the
body's rest volume given back. Each shape is kept as its difference in rest space (a move and a change of normal per point), so it
adds to the breath's. Solved on SAMPLES bodies, each state's shape is fitted as a blend over the body basis coefficients c (as the
body's own shape is): shape = [1, c] . coef. The fitted shapes are compressed together by an SVD onto a few basis shapes.
The page blends the states by Gaussian radial basis functions over the shoulder's state (Lewis et al. 2000) and mirrors the left
to the right. Everything here is deterministic: body.bin is the same bytes on every build."""
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
import rig
from rig import qrot, qconj, qmul, nrm, sstep

# the states each set is solved at (corrective-states.json, per joint): the shoulder's aims (the arm's direction in the chest's frame:
# out to the side, in the blade's plane, forward, across, behind) and the seat's poses (the left thigh's and the pelvis's turns, as
# the page passes through them near the floor; harvested from the page, with the hash of its POSES table: girdle.mjs checks it)
import os, json
_ST = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'corrective-states.json')))
STATES = _ST['upperarm01.L']['aim']; SEAT_POSES = np.array(_ST['upperleg01.L']['poses'])
WIDTH, RIDGE = 0.35, 0.02            # the page's blend: phi = exp(-(d / WIDTH)^2), and its solve's ridge
SOLVE = dict(rounds=9, hold=400, gap=0.002, deltoid=0.0105, stretch=(0.75, 1.5))
# the bodies solved: the default, each body slider's two ends, and seeded random bodies inside the sliders' box
SLIDERS = dict(height=(0, 1), muscle=(0, 1), fat=(0, 1), fatdist=(-1, 1), sex=(0, 1), age=(25, 80), limbs=(-1, 1), shoulders=(-1, 1))
RANDOM_BODIES = 16
FIT_RIDGE = 0.1                      # the body fit's ridge (per body, in units of each direction's spread)
BODY_SHAPES = 8                      # basis shapes for how the shapes follow the body
NORMAL_UNIT = 0.01                   # metres a unit change of normal counts as, in the compression

def samples():
    out = [dict(rig.DEFAULT)]
    for k, (a, b) in SLIDERS.items(): out += [dict(rig.DEFAULT, **{k: a}), dict(rig.DEFAULT, **{k: b})]
    rng = np.random.default_rng(7)
    for _ in range(RANDOM_BODIES): out.append({k: float(a + (b - a) * rng.random()) for k, (a, b) in SLIDERS.items()})
    return out

# ---------------------------------------------------------------- the skin's inside and outside (the page's skinSide)
def _closest(p, a, b, c):  # distance from points p to triangles (a, b, c), row by row (Ericson 5.1.5)
    ab, ac, ap = b - a, c - a, p - a; d1 = (ab * ap).sum(1); d2 = (ac * ap).sum(1)
    bp = p - b; d3 = (ab * bp).sum(1); d4 = (ac * bp).sum(1); cp = p - c; d5 = (ab * cp).sum(1); d6 = (ac * cp).sum(1)
    va = d3 * d6 - d5 * d4; vb = d5 * d2 - d1 * d6; vc = d1 * d4 - d3 * d2
    dn = va + vb + vc; dn = np.where(dn == 0, 1e-30, dn); v = vb / dn; w = vc / dn; q = a + ab * v[:, None] + ac * w[:, None]
    sel = [(d1 <= 0) & (d2 <= 0), (d3 >= 0) & (d4 <= d3), (vc <= 0) & (d1 >= 0) & (d3 <= 0), (d6 >= 0) & (d5 <= d6),
           (vb <= 0) & (d2 >= 0) & (d6 <= 0), (va <= 0) & (d4 - d3 >= 0) & (d5 - d6 >= 0)]
    with np.errstate(divide='ignore', invalid='ignore'):
        cand = [a, b, a + ab * (d1 / (d1 - d3))[:, None], c, a + ac * (d2 / (d2 - d6))[:, None], b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))[:, None]]
    done = np.zeros(len(p), bool)
    for s, cq in zip(sel, cand):
        m = s & ~done; q[m] = cq[m]; done |= m
    return np.linalg.norm(p - q, axis=1)
def _pairs(lo_u, hi_u, lo_w, hi_w, pu, pw, h=0.01):
    """the (point, triangle) pairs whose triangle's box, seen along the axis, holds the point: by a grid of h"""
    u0, u1, w0, w1 = (np.floor(x / h).astype(np.int64) for x in (lo_u, hi_u, lo_w, hi_w)); nu = u1 - u0 + 1; nw = w1 - w0 + 1; cnt = nu * nw
    t = np.repeat(np.arange(len(lo_u)), cnt); j = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt)
    cu = np.repeat(u0, cnt) + j // np.repeat(nw, cnt); cw = np.repeat(w0, cnt) + j % np.repeat(nw, cnt)
    key = cu * 1000003 + cw; o = np.argsort(key, kind='stable'); key, t = key[o], t[o]
    pk = np.floor(pu / h).astype(np.int64) * 1000003 + np.floor(pw / h).astype(np.int64)
    a = np.searchsorted(key, pk, 'left'); b = np.searchsorted(key, pk, 'right'); c = b - a
    i = np.repeat(np.arange(len(pu)), c); k = t[np.repeat(a, c) + np.arange(c.sum()) - np.repeat(np.cumsum(c) - c, c)]
    m = (lo_u[k] <= pu[i]) & (hi_u[k] >= pu[i]) & (lo_w[k] <= pw[i]) & (hi_w[k] >= pw[i])
    return i[m], k[m]
def skin_side(X, T, P):
    """for each point of P, its distance to the skin X (triangles T), positive outside and negative under it: inside by the skin's
    winding number (three rays, the middle count of the three), the distance to the nearest triangle"""
    A, B, C = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; counts = []
    for ax, sg in ((0, 1), (2, 1), (2, -1)):
        u, w = (ax + 1) % 3, (ax + 2) % 3; n = np.zeros(len(P), int)
        lo_u = np.minimum(np.minimum(A[:, u], B[:, u]), C[:, u]); hi_u = np.maximum(np.maximum(A[:, u], B[:, u]), C[:, u])
        lo_w = np.minimum(np.minimum(A[:, w], B[:, w]), C[:, w]); hi_w = np.maximum(np.maximum(A[:, w], B[:, w]), C[:, w])
        i, k = _pairs(lo_u, hi_u, lo_w, hi_w, P[:, u], P[:, w]); pu, pw, pa = P[i, u], P[i, w], P[i, ax]
        au, aw, bu, bw, cu, cw = A[k, u] - pu, A[k, w] - pw, B[k, u] - pu, B[k, w] - pw, C[k, u] - pu, C[k, w] - pw
        e0, e1, e2 = bu * cw - bw * cu, cu * aw - cw * au, au * bw - aw * bu; s = e0 + e1 + e2
        ok = (s != 0) & np.where(s > 0, (e0 >= 0) & (e1 >= 0) & (e2 >= 0), (e0 <= 0) & (e1 <= 0) & (e2 <= 0))
        hit = (e0 * A[k, ax] + e1 * B[k, ax] + e2 * C[k, ax]) / np.where(s == 0, 1, s)
        ok &= (hit - pa) * sg > 0
        n = np.bincount(i[ok], np.where((s > 0) == (sg > 0), 1, -1)[ok], len(P)).astype(int)
        counts.append(n)
    inside = np.sort(np.stack(counts), 0)[1] >= 1
    tree = cKDTree((A + B + C) / 3); _, nb = tree.query(P, k=min(24, len(T)))
    pp = np.repeat(P, nb.shape[1], 0); f = nb.reshape(-1)
    d = _closest(pp, A[f], B[f], C[f]).reshape(len(P), -1).min(1)
    return np.where(inside, -d, d)

# ---------------------------------------------------------------- the region (at the default body; the same points on every body)
def region(B):
    BI = B.BI; up = BI['upperarm01.L']; gh = B.REST[up]; P = B.POS
    mine = {BI['scapula.L'], BI['clavicle.L'], BI['shoulder01.L'], up}
    d = np.linalg.norm(P[:B.NB] - gh, axis=1); si = B.A['skin_i'][:B.NB].astype(int); sw = B.A['skin_w'][:B.NB]
    near = ((sw > 0) & np.isin(si, list(mine))).any(1)
    idx = np.where((d <= 0.27) & (P[:B.NB, 0] >= 0.01))[0]; f = 1 - sstep(np.where(near[idx], 0.17, 0.12), 0.27, d[idx])
    n = len(idx); li = {int(v): i for i, v in enumerate(idx)}; allv = [int(v) for v in idx]; tris = []; E = set()
    T = B.tri[:B.NBT]
    for a, b, c in T:
        if not ((a in li and li[a] < n) or (b in li and li[b] < n) or (c in li and li[c] < n)): continue
        q = []
        for v in (a, b, c):
            if v not in li: li[v] = len(allv); allv.append(int(v))
            q.append(li[v])
        tris.append(q)
        for p_, q_ in ((q[0], q[1]), (q[1], q[2]), (q[2], q[0])): E.add((min(p_, q_), max(p_, q_)))
    EI = np.array(sorted(E, key=lambda e: e[0] * 65536 + e[1]))
    return dict(up=up, idx=idx, f=f, all=np.array(allv), n=n, T=np.array(tris), EI=EI)

def qrot_many(Q, V):
    v = Q[:, :3]; t = 2 * np.cross(v, V); return V + Q[:, 3:] * t + np.cross(v, t)
def volume(X, T):
    a, b, c = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; return (a * np.cross(b, c)).sum() / 6

# ---------------------------------------------------------------- one state's solve
def solve(B, R, Pz, V0, caps):
    """the left's corrected shape in the pose Pz (B posed in it). Returns the move and the change of normal in rest space (n, 3) each,
    and the worst depth a capsule is left under the skin"""
    n, allv, T, EI = R['n'], R['all'], R['T'], R['EI']; na = len(allv); P = SOLVE
    X0, N0 = B.skin(allv, None, B.NRM); X = X0.copy(); Q = B.skin_rot(allv)
    SK = B.skin(np.arange(B.NB)); vSkin = volume(SK, B.tri[:B.NBT])
    L0 = np.linalg.norm(B.POS[allv[EI[:, 0]]] - B.POS[allv[EI[:, 1]]], axis=1)
    e = X0[EI[:, 0]] - X0[EI[:, 1]]; l = np.linalg.norm(e, axis=1); TE = e * (np.clip(l, P['stretch'][0] * L0, P['stretch'][1] * L0) / np.maximum(l, 1e-9))[:, None]
    WE = np.ones(len(EI)); K = np.zeros(n); Cc = np.zeros((n, 3)); thr = np.zeros(n, bool)
    p_in, q_in = EI[:, 0] < n, EI[:, 1] < n; both = p_in & q_in
    def system():
        deg = np.bincount(EI[p_in, 0], WE[p_in], n) + np.bincount(EI[q_in, 1], WE[q_in], n)
        M = sparse.coo_matrix((np.r_[-WE[both], -WE[both], deg + K], (np.r_[EI[both, 0], EI[both, 1], np.arange(n)], np.r_[EI[both, 1], EI[both, 0], np.arange(n)])), (n, n)).tocsc()
        return splu(M)
    def rhs():
        b = np.zeros((n, 3)); pe, qe = EI[:, 0], EI[:, 1]
        bp = WE[:, None] * (TE + np.where(q_in[:, None], 0, X0[np.minimum(qe, na - 1)])); bq = WE[:, None] * (-TE + np.where(p_in[:, None], 0, X0[np.minimum(pe, na - 1)]))
        for c in range(3): b[:, c] += np.bincount(pe[p_in], bp[p_in, c], n) + np.bincount(qe[q_in], bq[q_in, c], n)
        return b + K[:, None] * Cc
    def held():
        p = X[:n].copy(); moved = np.zeros(n, bool)
        for a, b2, r, g in caps:
            ab = b2 - a; t = np.clip(((p - a) @ ab) / (ab @ ab or 1e-12), 0, 1); d = p - (a + t[:, None] * ab); l = np.linalg.norm(d, axis=1); l = np.where(l == 0, 1e-9, l)
            s = l - r - g; m = s < 0
            if not m.any(): continue
            o = N0[:n]; dr = np.where(((d * o).sum(1) > -0.2 * l)[:, None], d / l[:, None], o)
            p[m] -= s[m, None] * dr[m]; moved |= m
        m = moved & ~thr; K[m] = P['hold']; Cc[m] = p[m]
    caps_r = np.array([r + g for _, _, r, g in caps]); SP = np.array([q for a, b2, _, _ in caps for q in (a, a + 0.5 * (b2 - a), b2)])
    nearT = B.tri[:B.NBT][np.linalg.norm(B.POS[B.tri[:B.NBT, 0]] - B.REST[R['up']], axis=1) < 0.35]
    def through():
        SK[allv] = X; side = skin_side(SK, nearT, SP); rg = np.repeat(caps_r, 3); worst = (side + rg).max()
        for s in np.where(side > 0)[0]:
            p = SP[s]; w = rg[s] + 0.02; d = np.linalg.norm(X[:n] - p, axis=1) - side[s]; m = d <= w
            if not m.any(): continue
            o = N0[:n][m]; t = (np.maximum(0, ((p - X[:n][m]) * o).sum(1)) + rg[s]) * np.minimum(1, 1 - d[m] / w)
            ii = np.where(m)[0]; fresh = ii[~thr[ii]]; Cc[fresh] = X[fresh]; K[ii] = P['hold']; thr[ii] = True; Cc[ii] += t[:, None] * o
        return worst
    vReg0 = volume(X, T)
    X[:n] = system().solve(rhs())
    worst = 0
    for rnd in range(P['rounds']):
        K[~thr] = 0; held()
        if rnd % 2 == 1: worst = through()
        over = np.linalg.norm(X[EI[:, 0]] - X[EI[:, 1]], axis=1) > P['stretch'][1] * L0; WE[over] = np.minimum(WE[over] * 2, 64)
        X[:n] = system().solve(rhs())
    # the body's volume back to the rest body's: a pressure on the free skin along its normals, solved as the edges are
    F = np.zeros((na, 3)); a_, b_, c_ = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; m3 = np.cross(b_ - a_, c_ - a_) / 6
    for k in range(3): np.add.at(F, T[:, k], m3)
    F = F[:n] * (K == 0)[:, None]; D = system().solve(F); g = (F * D).sum()
    dv = vSkin + 2 * (volume(X, T) - vReg0) - V0; X[:n] += (-dv / 2 / (g or 1)) * D
    worst = through()
    C = qrot_many(Q[:n] * [-1, -1, -1, 1], X[:n] - X0[:n])
    Ng = np.zeros((na, 3)); a_, b_, c_ = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; m3 = np.cross(b_ - a_, c_ - a_)
    for k in range(3): np.add.at(Ng, T[:, k], m3)
    Ng = Ng[:n] / np.maximum(np.linalg.norm(Ng[:n], axis=1), 1e-30)[:, None]
    DN = qrot_many(Q[:n] * [-1, -1, -1, 1], Ng) - B.NRM[R['idx']]
    return C, R['f'][:, None] * DN, worst

def solve_body(H, A, b, R, ref=None):
    B = rig.Body(H, A, b, ref)
    Pz = B.rest_pose(); B.fk(Pz); B.dq(); V0 = volume(B.skin(np.arange(B.NB)), B.tri[:B.NBT])
    out, U, worst = [], [], 0
    for D in STATES:
        Pz = B.rest_pose(); B.aim(Pz, D); C, DN, w = solve(B, R, Pz, V0, B.capsules('L'))
        out.append(np.concatenate([C, DN], 1)); U.append(B.state(Pz)); worst = max(worst, w)
    Ys, Us = seat_body(B, seat_region(ref if ref is not None else B), SEAT_POSES)
    return B.c, np.stack(out), U, worst, Ys, Us

def bake(data, put, log=print, bodies=None, workers=1):
    """solve, fit and compress; put() the blocks; return the header's `correctives` entry"""
    bodies = bodies or samples(); res = solve_all(data, bodies, workers)
    return pack(data, bodies, res, put, log)

def solve_all(data, bodies, workers=1):
    H, A = rig.parse(data); D = rig.Body(H, A, rig.DEFAULT); R = region(D)
    def one(b): return solve_body(H, A, b, R, D)
    if workers > 1:
        from concurrent.futures import ProcessPoolExecutor
        import multiprocessing
        with ProcessPoolExecutor(workers, mp_context=multiprocessing.get_context('fork')) as ex: res = list(ex.map(_job, [(data, b) for b in bodies]))
    else: res = [one(b) for b in bodies]
    return res

def pack_set(name, idx, Ys, cs, U, log=print, worst=0):
    """one set's shapes over the bodies (bodies[0] the default): the basis, its scale, the coefficients"""
    S, n = Ys.shape[1], Ys.shape[2]; Kc = cs.shape[1]; w6 = np.array([1, 1, 1, NORMAL_UNIT, NORMAL_UNIT, NORMAL_UNIT])
    # the basis: each state's shape at the default body (bodies[0]), exact; then BODY_SHAPES shapes for how the shapes follow the body:
    # a ridge fit of each shape's change, linear in c's change from the default's, reduced to its main shapes (an SVD of the fit,
    # each body direction weighted by its spread over the bodies solved)
    Y0 = Ys[0]; dc = cs[1:] - cs[0]; Dy = ((Ys[1:] - Y0) * w6).reshape(len(dc), S * n * 6)
    sd = np.maximum(dc.std(0), 1e-9) if len(dc) else np.ones(Kc); Z = dc / sd
    G = np.linalg.solve(Z.T @ Z + FIT_RIDGE * max(1, len(Z)) * np.eye(Kc), Z.T @ Dy)           # (K, S*n*6), per unit of spread
    _, _, Vt = np.linalg.svd(G.reshape(Kc * S, n * 6), full_matrices=False); V = Vt[:BODY_SHAPES if len(dc) else 0].copy()
    V *= np.sign(V[np.arange(len(V)), np.abs(V).argmax(1)])[:, None]                     # each shape's largest entry positive
    Hc = (G.reshape(Kc, S, n * 6) @ V.T) / sd[:, None, None]                              # (K, S, MB): per unit of c
    MB = len(V); M = S + MB
    basis = np.concatenate([Y0.reshape(S, n, 6), (V.reshape(MB, n, 6) / w6)])
    coef = np.zeros((S, 1 + Kc, M)); coef[:, 0, :S] = np.eye(S); coef[:, 0, S:] = -np.einsum('k,ksm->sm', cs[0], Hc); coef[:, 1:, S:] = Hc.transpose(1, 0, 2)
    scale = np.maximum(np.stack([np.abs(basis[..., :3]).reshape(M, -1).max(1), np.abs(basis[..., 3:]).reshape(M, -1).max(1)], 1) / 32767, 1e-12)
    Vq = np.round(np.concatenate([basis[..., :3] / scale[:, None, :1], basis[..., 3:] / scale[:, None, 1:]], 2)).astype(np.int16)
    deq = np.concatenate([Vq[..., :3] * scale[:, None, :1], Vq[..., 3:] * scale[:, None, 1:]], 2).astype(np.float32)
    fit = np.concatenate([np.ones((len(cs), 1)), cs], 1)
    back = np.einsum('bk,skm,mpc->bspc', fit.astype(np.float32), coef.astype(np.float32), deq)
    e = np.linalg.norm(back[..., :3] - Ys[..., :3], axis=3)
    log('correctives (' + name + '): %d bodies x %d states, %d points; %d shapes (%d states, %d for the body); against each body\'s own solve: default worst %.2f mm; '
        'other bodies p50 %.1f, p99 %.1f, worst %.1f mm; worst capsule depth left %.1f mm' % (len(cs), S, n, M, S, MB, e[0].max() * 1e3, np.percentile(e[1:] if len(e) > 1 else e, 50) * 1e3,
        np.percentile(e[1:] if len(e) > 1 else e, 99) * 1e3, (e[1:] if len(e) > 1 else e).max() * 1e3, worst * 1e3))
    return Vq, scale.astype(np.float32), coef.astype(np.float32), M, S, n

def pack(data, bodies, res, put, log=print):
    H, A = rig.parse(data); D = rig.Body(H, A, rig.DEFAULT); R = region(D); Rs = seat_region(D); cs = np.stack([r[0].astype(np.float64) for r in res])
    sets = [('upperarm01.L', R['idx'], np.stack([r[1] for r in res]), res[0][2], max(r[3] for r in res), dict(state=['dir.x', 'dir.y', 'dir.z', 'S', 'H'], width=WIDTH, ridge=RIDGE)),
            ('upperleg01.L', Rs['idx'], np.stack([r[4] for r in res]), res[0][5], 0, dict(state=['dir.x', 'dir.y', 'dir.z', 'twist', 'up.x', 'up.y', 'up.z'], width=SEAT['width'], ridge=SEAT['ridge'],
             contact={'point': 'ischium', 'range': list(SEAT['range'])}))]
    seat_check(D, Rs, SEAT_POSES, res[0][4], res[0][5], log)
    I, V, SC, CO, out, a = [], [], [], [], [], [0, 0, 0]
    for joint, idx, Ys, U, worst, extra in sets:
        Vq, scale, coef, M, S, n = pack_set(joint, idx, Ys, cs, U, log, worst)
        I.append(idx.astype(np.uint16)); V.append(Vq.reshape(-1)); SC.append(scale); CO.append(coef.reshape(-1))
        out.append(dict({'joint': joint, 'i': [a[0], a[0] + n], 'basis': [a[1], a[1] + M], 'states': [a[2], a[2] + S], 'points': [[round(float(x), 6) for x in u] for u in U]}, **extra))
        a = [a[0] + n, a[1] + M, a[2] + S]
    put('corrective_i', np.concatenate(I)); put('corrective_basis', np.concatenate(V)); put('corrective_basis_scale', np.concatenate(SC)); put('corrective_coef', np.concatenate(CO))
    return out

def _job(args):
    data, b = args; H, A = rig.parse(data); D = rig.Body(H, A, rig.DEFAULT); R = region(D)
    return solve_body(H, A, b, R, D)

# ---------------------------------------------------------------- the seat (the second set: upperleg01.L)
SEAT = dict(tissue=0.015, range=(0.015, 0.15), band=0.012, spread=0.4, reach=(0.13, 0.20), keep=0.12, upright=55, spacing=0.1, width=0.3, ridge=0.02)
def stamp(page):
    """what the seat's states were harvested from: the page's preset table (POSES), hashed"""
    import hashlib, re
    m = re.search(r"\nconst POSES = \{.*?\n\};", page, re.S); return hashlib.sha256(m.group(0).encode()).hexdigest()[:16]
def ischium(B, S='L'):  # the page's ischium(): 6 cm below, 4.5 cm behind and 3.5 cm inside the hip joint, carried by the pelvis
    sx = 1 if S == 'L' else -1; h = B.REST[B.BI['upperleg01.' + S]]; return np.array([h[0] - sx * 0.035, h[1] - 0.06, h[2] - 0.045])
def seat_height(B):  # the lower sitting bone's height above the floor, posed
    return min((B.WP[0] + qrot(B.WQ[0], ischium(B, S) - B.REST[0]))[1] for S in 'LR')
def contact(h):  # the seat's contact, 0 to 1: smoothstep from range[1] down to range[0]
    return 1 - sstep(SEAT['range'][0], SEAT['range'][1], h)
def seat_region(B):
    hy = B.REST[B.BI['upperleg01.L']][1]; isch = ischium(B); P = B.POS[:B.NB]; d = np.linalg.norm(P - isch, axis=1)
    idx = np.where((d <= SEAT['reach'][1]) & (P[:, 1] < hy + 0.05) & (P[:, 0] >= -1e-4))[0]
    f = 1 - sstep(SEAT['reach'][0], SEAT['reach'][1], d[idx]); f = np.where(np.abs(P[idx, 0]) < 1e-4, 0.5 * f, f)  # midline: half on each side
    n = len(idx); li = {int(v): i for i, v in enumerate(idx)}; allv = [int(v) for v in idx]; tris = []
    for a, b, c in B.tri[:B.NBT]:
        if not (a in li and li[a] < n or b in li and li[b] < n or c in li and li[c] < n): continue
        q = []
        for v in (a, b, c):
            if v not in li: li[v] = len(allv); allv.append(int(v))
            q.append(li[v])
        tris.append(q)
    return dict(idx=idx, f=f, n=n, all=np.array(allv), T=np.array(tris))
def twist(B, q, S='L'):  # the hip's turn about the thigh (swing-twist against the anatomical rest), over 90 degrees
    i = B.BI['upperleg01.' + S]; R = qmul(q, qconj(B.LN[i])); a = nrm(qrot(B.LN[i], B.TAIL[i] - B.REST[i]))
    t = 2 * np.arctan2(np.dot(R[:3], a), R[3]); t = (t + np.pi) % (2 * np.pi) - np.pi; return t / (90 * rig.DEG)
def seat_state(B, Pz):  # correctiveState for 'dir.x', 'dir.y', 'dir.z', 'twist', 'up.x', 'up.y', 'up.z' (the left's)
    i = B.BI['upperleg01.L']; q = Pz['q'][i]
    return np.r_[nrm(qrot(q, B.TAIL[i] - B.REST[i])), twist(B, q), qrot(qconj(B.WQ[0]), [0, 1., 0])]
def seat_pose(B, q, h=None):  # a state's pose (q: the left hip's, the pelvis's and the lower back's rotations, as the page has them, 4 each): the rest pose so turned, the lower sitting bone at h (SEAT_TISSUE)
    Pz = B.rest_pose(); q = np.asarray(q, float); Pz['q'][B.BI['upperleg01.L']] = q[:4]; Pz['q'][0] = q[4:8]; Pz['q'][B.BI['spine05']] = q[8:12]; B.fk(Pz)
    Pz['p'] = Pz['p'] - [0, seat_height(B) - (SEAT['tissue'] if h is None else h), 0]; B.fk(Pz); B.dq(); return Pz
def seat_solve(B, R, Pz):
    """the flesh under the sitting bone pressed onto the floor and spread along it: each point's height through the flesh's
    profile (below the band b, y' = b exp((y - b) / b): smooth, never below the floor), moved out from under the sitting bone by
    SEAT['spread'] of its lift (across the midline, no move); the move and the change of normal taken back to rest space"""
    n, allv, T = R['n'], R['all'], R['T']; X0 = B.skin(allv); Q = B.skin_rot(allv); X = X0.copy(); b = SEAT['band']
    y = X0[:n, 1]; y2 = np.where(y < b, b * np.exp((np.minimum(y, b) - b) / b), y); lift = y2 - y
    c = B.WP[0] + qrot(B.WQ[0], ischium(B) - B.REST[0]); o = X0[:n] - c; o[:, 1] = 0; ol = np.maximum(np.linalg.norm(o, axis=1), 1e-9)
    out = o / ol[:, None] * (SEAT['spread'] * lift * sstep(0, 0.03, ol))[:, None]
    px = qrot(B.WQ[0], [1., 0, 0]); out -= (1 - sstep(0, 0.03, np.abs(B.POS[R['idx'], 0])))[:, None] * (out @ px)[:, None] * px
    X[:n, 1] = y2; X[:n] += out
    inv = Q[:n] * [-1, -1, -1, 1]; Cm = qrot_many(inv, X[:n] - X0[:n])
    def normals(X):
        Ng = np.zeros((len(allv), 3)); a_, b_, c_ = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; m3 = np.cross(b_ - a_, c_ - a_)
        for k in range(3): np.add.at(Ng, T[:, k], m3)
        return Ng[:n] / np.maximum(np.linalg.norm(Ng[:n], axis=1), 1e-30)[:, None]
    DN = qrot_many(inv, normals(X)) - qrot_many(inv, normals(X0)); f = R['f'][:, None]
    return f * Cm, f * DN
def seat_body(B, R, poses):
    out, U = [], []
    for q in poses:
        Pz = seat_pose(B, q); C, DN = seat_solve(B, R, Pz); out.append(np.concatenate([C, DN], 1)); U.append(seat_state(B, Pz))
    return np.stack(out), U
def seat_check(B, R, poses, Y, U, log):
    """the seat's lowest skin, drawn (the blend at each state's pose, times the contact), must rise with the seat's height: one
    resting place for the floor rule. Fails loudly otherwise"""
    U = np.array(U); w2 = SEAT['width'] ** 2; Am = np.exp(-((U[:, None] - U[None]) ** 2).sum(2) / w2) + SEAT['ridge'] * np.eye(len(U)); W = np.linalg.inv(Am)
    hs = np.linspace(SEAT['tissue'], 0.2, 24); worst, rest = 1e9, []
    for q in poses:
        lows = []
        for h in hs:
            Pz = seat_pose(B, q, h); u = seat_state(B, Pz); w = W @ np.exp(-((U - u) ** 2).sum(1) / w2) * contact(seat_height(B))
            P2 = B.POS.copy(); P2[R['idx']] += np.einsum('s,snc->nc', w, Y[:, :, :3]); lows.append(B.skin(R['idx'][R['f'] > 0.99], P2)[:, 1].min())
        lows = np.array(lows); worst = min(worst, np.diff(lows).min() / np.diff(hs).min()); rest.append(lows[0])
    log('correctives: the seat\'s lowest skin against its height: least slope %.2f; at SEAT_TISSUE %.1f to %.1f mm' % (worst, min(rest) * 1e3, max(rest) * 1e3))
    if worst <= 0: raise SystemExit('correctives: the seat\'s lowest skin does not rise with its height (slope %.2f): the floor rule would have no one place' % worst)
