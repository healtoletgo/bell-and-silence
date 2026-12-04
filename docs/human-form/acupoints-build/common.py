"""Shared readers: Acu361 GLB layers (as data) and our body.bin (MakeHuman, CC0), decoded as explorer.html does."""
import json, os, struct
import numpy as np

ACU = os.environ['ACU361']  # a local copy of Acu361 (see ACUPOINTS.md); read as data only
WORK = os.environ.get('ACU_WORK', os.path.join(os.environ.get('TMPDIR', '/tmp'), 'acupoints-work'))  # intermediate files
BODYBIN = os.environ.get('BODY_BIN', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'body.bin'))  # the body the addresses refer to


def read_glb(path):
    """{node name: (V float32 [n,3] in mm, F uint32 [m,3])}; reads only accessors, never runs anything."""
    b = open(path, 'rb').read()
    magic, ver, total = struct.unpack_from('<III', b, 0)
    assert magic == 0x46546C67
    jl, jt = struct.unpack_from('<II', b, 12)
    J = json.loads(b[20:20 + jl])
    o = 20 + jl
    bl, bt = struct.unpack_from('<II', b, o)
    BIN = b[o + 8:o + 8 + bl]
    def acc(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]
        comp = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        n = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(BIN, comp, a['count'] * n, off).reshape(-1, n) if n > 1 else np.frombuffer(BIN, comp, a['count'], off)
    out = {}
    for nd in J['nodes']:
        pr = J['meshes'][nd['mesh']]['primitives'][0]
        out[nd['name']] = (acc(pr['attributes']['POSITION']).astype(np.float64), acc(pr['indices']).reshape(-1, 3).astype(np.int64))
    return out


# A meridian's line ends on the other side of the body at these points: the Large Intestine line crosses at the philtrum,
# so the left arm's line ends at LI20.R (the right side's place) and the right arm's at LI20.L.
CROSSED = {'LI20'}


def line_side(code, side):
    """the side of the place a line drawn on `side` passes through for `code`"""
    return {'L': 'R', 'R': 'L'}[side] if code in CROSSED and side in ('L', 'R') else side


def f16(u):
    return np.frombuffer(np.asarray(u, np.uint16).tobytes(), np.float16).astype(np.float32)


DEFAULT = dict(height=0.5, muscle=0.5, fat=0.5, fatdist=0, sex=0.65, age=30, limbs=0, shoulders=0)


def read_body(params=DEFAULT, face=True):
    """positions at the default body shape; with face=True (bell-human-body 2), the face applied as explorer.html applies it (Face on, face sliders at 0)"""
    buf = open(BODYBIN, 'rb').read()
    hl = struct.unpack_from('<I', buf, 0)[0]
    H = json.loads(buf[4:4 + hl]); o = 4 + hl
    T = {'uint16': np.uint16, 'int16': np.int16, 'uint8': np.uint8, 'float32': np.float32}
    def get(k):
        b = H[k]; n = int(np.prod(b['shape']))
        if b['type'] == 'float16':
            return f16(np.frombuffer(buf, np.uint16, n, o + b['off'])).reshape(b['shape'])
        return np.frombuffer(buf, T[b['type']], n, o + b['off']).reshape(b['shape'])
    B = {k: get(k) for k in ['pos', 'tri', 'skin_i', 'skin_w', 'part', 'radial', 'mirror', 'half', 'basis', 'basis_scale', 'coef', 'joints', 'joint_deltas']}
    B['H'] = H
    lo, hi = np.array(H['pos_lo']), np.array(H['pos_hi'])
    base = lo + B['pos'].astype(np.float64) / 65535 * (hi - lo)
    VI = {n: i for i, n in enumerate(H['vectors'])}
    u = morph_weights(params, VI, len(H['vectors']))
    K = H['K']
    c = (u[:, None] * B['coef'].reshape(len(u), K)).sum(0)
    NH = B['half'].shape[0]
    basis = B['basis'].reshape(K, NH * 3).astype(np.float64)
    acc = ((c * B['basis_scale'])[:, None] * basis).sum(0).reshape(NH, 3)
    P = base.copy()
    half = B['half'].astype(np.int64); mir = B['mirror'].astype(np.int64)
    x = base[half] + acc
    P[half] = x
    w = mir[half]; m = w != half
    P[w[m]] = x[m] * np.array([-1, 1, 1])
    if face and 'face_v' in H:
        F = {k: get(k) for k in ['face_v', 'face_mirror', 'face_half', 'face_basis', 'face_basis_scale', 'face_coef', 'face_delta']}
        KC = H['KC']; NFH = F['face_half'].shape[0]
        cf = (u[:, None] * F['face_coef'].reshape(len(u), KC)).sum(0)
        fac = ((cf * F['face_basis_scale'])[:, None] * F['face_basis'].reshape(KC, NFH * 3).astype(np.float64)).sum(0)
        fac = (fac + H['face_delta_scale'] * F['face_delta'].reshape(-1).astype(np.float64)).reshape(NFH, 3)
        fv = F['face_v'].astype(np.int64); r = F['face_half'].astype(np.int64)
        v = fv[r]; mm = fv[F['face_mirror'].astype(np.int64)[r]]
        P[v] += fac
        k = mm != v; P[mm[k]] += fac[k] * np.array([-1, 1, 1])
    FV = get('face_v').astype(np.int64) if 'face_v' in H else np.zeros(0, np.int64)
    KIND = np.zeros(len(P), np.uint8)  # body.bin's feat kind per vertex: 0 skin, 4 the mouth's inside (eyeballs, teeth, tongue are helpers)
    if 'feat' in H: KIND[FV] = get('feat')[:, 3]
    NB = len(H['bones'])
    J = B['joints'].reshape(-1).astype(np.float64) + (u[:, None] * B['joint_deltas'].reshape(len(u), -1)).sum(0)
    J = J.reshape(NB, 6)
    bones = [b['name'] if isinstance(b, dict) else b for b in H['bones']]
    return dict(P=P, tri=B['tri'].reshape(-1, 3).astype(np.int64), NG=H['ngood'], REST=J[:, :3], TAIL=J[:, 3:], bones=bones,
                BI={n: i for i, n in enumerate(bones)}, NBODY=int(H.get('nbody', len(P))), FV=FV, KIND=KIND, NBT=int(H.get('nbodytri', H['tri']['shape'][0])), skin_i=B['skin_i'], skin_w=B['skin_w'], part=B['part'], H=H)


def morph_weights(b, VI, n):
    u = np.zeros(n)
    g = {'female': 1 - b['sex'], 'male': b['sex']}
    av = 0.5 + ((b['age'] - 25) / 65) * 0.5
    a = {'young': 1 - (av - 0.5) * 2, 'old': (av - 0.5) * 2}
    tri = lambda x: {'min': 1 - 2 * x, 'average': 2 * x, 'max': 0} if x < 0.5 else {'min': 0, 'average': 2 - 2 * x, 'max': 2 * x - 1}
    lift = lambda x, lo: lo + (0.5 - lo) * 2 * x if x < 0.5 else x
    m = tri(lift(b['muscle'], 0.15)); w = tri(lift(b['fat'], 0.2))
    h = {'min': (1 - 2 * b['height']) * 0.6, 'max': 0} if b['height'] < 0.5 else {'min': 0, 'max': (2 * b['height'] - 1) * 0.5}
    for G in ['female', 'male']:
        for A in ['young', 'old']:
            ga = g[G] * a[A]
            if not ga: continue
            for M in ['min', 'average', 'max']:
                for W in ['min', 'average', 'max']:
                    u[VI[f'n:{G}:{A}:{M}:{W}']] += ga * m[M] * w[W]
            for Hh in ['min', 'max']:
                u[VI[f'h:{G}:{A}:{Hh}']] += ga * h[Hh]
    fa = min(1, max(0, (b['fat'] - 0.2) / 0.35))
    u[VI['belly']] = max(0, -b['fatdist']) * 0.55 * fa; u[VI['hips']] = max(0, b['fatdist']) * 0.7 * fa
    u[VI['shoulders+']] = max(0, b['shoulders']); u[VI['shoulders-']] = max(0, -b['shoulders'])
    u[VI['limbs+']] = max(0, b['limbs']) * 0.6; u[VI['limbs-']] = max(0, -b['limbs']) * 0.4
    return u
