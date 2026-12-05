import numpy as np


def nrm(v):
    v = np.asarray(v, float); n = np.linalg.norm(v, axis=-1, keepdims=True); return v / np.maximum(n, 1e-12)


def rot_between(u, v):
    """minimal rotation matrix taking unit u to unit v"""
    u, v = nrm(u), nrm(v); c = float(u @ v); x = np.cross(u, v); s = np.linalg.norm(x)
    if s < 1e-9: return np.eye(3)
    k = x / s; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def perp(a, u):
    a = np.asarray(a, float); return nrm(a - (a @ u) * u)


def ray_first(o, d, A, E1, E2):
    """distance to the first hit of ray o + s d (s > 0) on triangles (A, E1 = B-A, E2 = C-A); inf if none"""
    p = np.cross(d, E2); det = (E1 * p).sum(1)
    ok = np.abs(det) > 1e-14; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    s = o - A; u = (s * p).sum(1) * inv
    q = np.cross(s, E1); v = (q @ d) * inv; t = (E2 * q).sum(1) * inv
    hit = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-6)
    return t[hit].min() if hit.any() else np.inf


def closest_on_tris(p, A, B, C):
    """closest points on many triangles to p; returns (points [m,3], barycentric [m,3])"""
    ab, ac, ap = B - A, C - A, p - A
    d1, d2 = (ab * ap).sum(1), (ac * ap).sum(1)
    bp = p - B; d3, d4 = (ab * bp).sum(1), (ac * bp).sum(1)
    cp = p - C; d5, d6 = (ab * cp).sum(1), (ac * cp).sum(1)
    va = d3 * d6 - d5 * d4; vb = d5 * d2 - d1 * d6; vc = d1 * d4 - d3 * d2
    m = len(A); bary = np.zeros((m, 3))
    den = va + vb + vc; den = np.where(np.abs(den) < 1e-20, 1e-20, den)
    v = vb / den; w = vc / den; bary[:] = np.stack([1 - v - w, v, w], 1)
    def setb(mask, b):
        bary[mask] = b[mask] if b.ndim == 2 else b
    # regions (Ericson)
    r = (d1 <= 0) & (d2 <= 0); setb(r, np.array([1, 0, 0.]))
    r2 = (d3 >= 0) & (d4 <= d3) & ~r; setb(r2, np.array([0, 1, 0.]))
    r3 = (d6 >= 0) & (d5 <= d6) & ~r & ~r2; setb(r3, np.array([0, 0, 1.]))
    done = r | r2 | r3
    r4 = (vc <= 0) & (d1 >= 0) & (d3 <= 0) & ~done
    t = d1 / np.where(np.abs(d1 - d3) < 1e-20, 1e-20, d1 - d3); setb(r4, np.stack([1 - t, t, 0 * t], 1)); done |= r4
    r5 = (vb <= 0) & (d2 >= 0) & (d6 <= 0) & ~done
    t = d2 / np.where(np.abs(d2 - d6) < 1e-20, 1e-20, d2 - d6); setb(r5, np.stack([1 - t, 0 * t, t], 1)); done |= r5
    r6 = (va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0) & ~done
    den6 = (d4 - d3) + (d5 - d6); t = (d4 - d3) / np.where(np.abs(den6) < 1e-20, 1e-20, den6)
    setb(r6, np.stack([0 * t, 1 - t, t], 1))
    pts = bary[:, :1] * A + bary[:, 1:2] * B + bary[:, 2:] * C
    return pts, bary


# ---------------------------------------------------------------- joint centres on a bone's mesh (u: the mesh's unit, 1 for metres, 1000 for mm)
def sphere(Q):
    """least-squares sphere through points: centre, radius"""
    x = np.linalg.lstsq(np.hstack([2 * Q, np.ones((len(Q), 1))]), (Q * Q).sum(1), rcond=None)[0]
    return x[:3], float(np.sqrt(x[3] + x[:3] @ x[:3]))


def femoral_head(P, sx, u=1):
    """the femoral head's centre: a sphere around its medial-superior point, refined to the points on it (sx: +1 left, -1 right)"""
    top = P[np.argmax(P[:, 1] - 0.5 * sx * P[:, 0])]
    c, r = sphere(P[np.linalg.norm(P - top, axis=1) < 0.03 * u])
    for _ in range(3): c, r = sphere(P[np.abs(np.linalg.norm(P - c, axis=1) - r) < 0.004 * u])
    return c


def knee_axis(P, sx, u=1):
    """the femoral condyles' axis midpoint: spheres fitted to the posterior condyles, medial and lateral"""
    d = P[P[:, 1] < P[:, 1].min() + 0.06 * u]; m = np.median(sx * d[:, 0]); out = []
    for sel in (sx * d[:, 0] > m, sx * d[:, 0] <= m):
        Q = d[sel]; out.append(sphere(Q[Q[:, 2] < np.median(Q[:, 2]) + 0.005 * u])[0])
    return (out[0] + out[1]) / 2


def elbow_axis(P, sx, a, u=1):
    """the humerus's distal joint centre: the midpoint of the capitulum's and the trochlea's centres (a sphere to each half of the
    last 2.5 cm along a, the arm's direction)"""
    t = P @ a; Q = P[t > t.max() - 0.025 * u]; m = np.median(sx * Q[:, 0])
    return (sphere(Q[sx * Q[:, 0] > m])[0] + sphere(Q[sx * Q[:, 0] <= m])[0]) / 2


def end_head(P, a, u=1):
    """a long bone's rounded end toward a (a metacarpal's head): a sphere fitted to its last 12 mm"""
    t = P @ a; return sphere(P[t > t.max() - 0.012 * u])[0]
