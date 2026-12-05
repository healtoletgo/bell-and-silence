"""The girdle's capsules, for the shoulder's correctives (explorer.html, capsulesNow): the blade, the collarbone and the arm bone's upper
15 cm, each as a few dozen small capsules (two ends and a radius), each enclosing its patch of the bone (k-means patches of the bone's
points; each capsule's axis along its patch and shrunk while that lessens the radius that encloses it). The ends are in the bone's own
offsets from its joint, as bones.json keeps them, so the page places them by the bone's size rule on any body, without bones.json.
build.py writes them into body.bin's header (`capsules`) from ../bones.json, when it is there."""
import base64, json
import numpy as np
PARTS = {'scapula': 90, 'clavicle': 20, 'humerus': 48}  # capsules per bone, each side
HUMERUS_TOP = 0.15
def kmeans(P, k, it=60):
    rng = np.random.default_rng(1); C = P[rng.choice(len(P), k, replace=False)]
    for _ in range(it):
        L = ((P[:, None] - C[None]) ** 2).sum(2).argmin(1)
        C = np.array([P[L == i].mean(0) if (L == i).any() else C[i] for i in range(k)])
    return L
def fit(path):
    d = json.load(open(path))
    Q = np.frombuffer(base64.b64decode(d['positions']), dtype='<u2').astype(np.float64).reshape(-1, 3)
    lo, hi = np.array(d['quant']['lo']), np.array(d['quant']['hi'])
    off = lo + Q / 65535 * (hi - lo)
    out = []
    for b in d['bones']:
        if b['name'] not in PARTS: continue
        for side in sorted(b['at']):
            at = b['at'][side]; P = off[at['v'][0]:at['v'][0] + at['v'][1]]
            if b['name'] == 'humerus': P = P[P[:, 1] > P[:, 1].max() - HUMERUS_TOP]
            L = kmeans(P, PARTS[b['name']])
            for i in range(PARTS[b['name']]):
                S = P[L == i]
                if not len(S): continue
                c = S.mean(0); u = np.linalg.svd(S - c)[2][0]; t = (S - c) @ u; best = None
                for f in np.linspace(0, 1, 11):
                    a, e = c + u * t.min() * f, c + u * t.max() * f
                    w = np.clip(((S - a) @ (e - a)) / max((e - a) @ (e - a), 1e-12), 0, 1)
                    r = np.linalg.norm(S - (a + w[:, None] * (e - a)), axis=1).max()
                    if best is None or r < best[2] - 1e-9: best = (a, e, r)
                a, e, r = best
                out.append({'bone': b['name'], 'joint': at['joint'], 'a': [round(float(x), 4) for x in a], 'b': [round(float(x), 4) for x in e], 'r': round(float(r) + 0.0005, 4)})
    return out
