"""Orthographic check renders: shaded mesh (painter's order), points and polylines hidden by a depth buffer."""
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection, LineCollection

COL = {'LU': '#c0c0c0', 'LI': '#e0b000', 'ST': '#e08000', 'SP': '#b08040', 'HT': '#e03030', 'SI': '#ff7070', 'BL': '#3060e0',
       'KI': '#203080', 'PC': '#c03080', 'TE': '#ff60c0', 'GB': '#30a030', 'LR': '#106010', 'GV': '#8040c0', 'CV': '#40c0c0'}


def view_basis(view):
    """rows: screen right, screen up, toward the viewer"""
    return {'front': np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1.]]), 'back': np.array([[-1, 0, 0], [0, 1, 0], [0, 0, -1.]]),
            'left': np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]]), 'right': np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0.]]),
            'top': np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]]), 'palm': None}[view]


def zbuffer(S, F, res, lo, hi):
    W, H = res
    zb = np.full((H, W), -np.inf)
    sx = (S[:, 0] - lo[0]) / (hi[0] - lo[0]) * (W - 1); sy = (S[:, 1] - lo[1]) / (hi[1] - lo[1]) * (H - 1)
    for a, b, c in F:
        xs = sx[[a, b, c]]; ys = sy[[a, b, c]]
        x0, x1 = int(max(0, np.floor(xs.min()))), int(min(W - 1, np.ceil(xs.max())))
        y0, y1 = int(max(0, np.floor(ys.min()))), int(min(H - 1, np.ceil(ys.max())))
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(d) < 1e-9: continue
        l0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
        l1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
        l2 = 1 - l0 - l1
        m = (l0 >= -0.01) & (l1 >= -0.01) & (l2 >= -0.01)
        z = l0 * S[a, 2] + l1 * S[b, 2] + l2 * S[c, 2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        np.maximum(sub, np.where(m, z, -np.inf), out=sub)
    return zb, (sx, sy)


def draw(ax, V, F, R, pts=(), lines=(), center=None, half=None, res=300, labels=False, ms=9):
    """V,F mesh; R view basis (3x3 rows); pts: list of (pos, color, label); lines: list of (polyline [n,3], color)"""
    S = V @ R.T
    if center is None:
        lo, hi = S.min(0), S.max(0); c = (lo + hi) / 2; h = max(hi[0] - lo[0], hi[1] - lo[1]) / 2 * 1.04
    else:
        c = np.asarray(center) @ R.T; h = half
    lo2, hi2 = c[:2] - h, c[:2] + h
    keep = np.all((S[F][:, :, 0] > lo2[0] - 0.05) & (S[F][:, :, 0] < hi2[0] + 0.05) & (S[F][:, :, 1] > lo2[1] - 0.05) & (S[F][:, :, 1] < hi2[1] + 0.05), 1)
    F2 = F[keep]
    T = S[F2]
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    shade = np.clip(np.abs(n[:, 2]) * 0.55 + 0.4, 0, 1)
    order = np.argsort(T[:, :, 2].mean(1))
    pc = PolyCollection(T[order][:, :, :2], facecolors=np.stack([shade[order] * 0.93, shade[order] * 0.9, shade[order] * 0.86], 1), edgecolors='none', antialiased=False)
    ax.add_collection(pc)
    zb, _ = zbuffer(S, F2, (res, res), lo2, hi2)
    def vis(p):
        s = p @ R.T; ix = int(round((s[0] - lo2[0]) / (2 * h) * (res - 1))); iy = int(round((s[1] - lo2[1]) / (2 * h) * (res - 1)))
        if not (0 <= ix < res and 0 <= iy < res): return False, s
        return s[2] >= zb[iy, ix] - 0.006 * (h / 0.9) - 0.002, s
    for L, col in lines:
        Ls = []; cur = []
        for p in L:
            v, s = vis(p)
            if v: cur.append(s[:2])
            elif cur: Ls.append(cur); cur = []
        if cur: Ls.append(cur)
        ax.add_collection(LineCollection([np.array(x) for x in Ls if len(x) > 1], colors=col, linewidths=1.1, alpha=0.9))
    for p, col, lab in pts:
        v, s = vis(np.asarray(p))
        if v:
            ax.plot(s[0], s[1], 'o', ms=ms * 0.35, color=col, mec='k', mew=0.3)
            if labels and lab: ax.text(s[0], s[1], ' ' + lab, fontsize=5.5, color='k')
    ax.set_xlim(lo2[0], hi2[0]); ax.set_ylim(lo2[1], hi2[1]); ax.set_aspect('equal'); ax.axis('off')
