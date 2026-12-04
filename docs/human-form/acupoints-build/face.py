"""Register the face's places to our face's own features (Face on).

Acu361's skin has no usable eye or mouth openings, so its face landmarks are its own feature-defined points: BL1 is
the inner eye corner, GV25 the nose tip, and so on. Each such anchor is placed on our face by its standard rule, from
our face's features (lids, brows and nostrils from body.bin's strokes, pupils from the eye bones, nose tip, philtrum,
lip and chin from the midline profile). Hairline, ear and jaw places are held where the body mapping put them.
Every other head place moves by a smooth warp of the anchors' displacements, then is snapped back onto the skin."""
import numpy as np
from geom import closest_on_tris, nrm

FIXED = ['ST8', 'GB4', 'GB5', 'GB6', 'GB7', 'TE20', 'TE21', 'TE22', 'SI19', 'GB2', 'GB3', 'ST7', 'ST6', 'ST5', 'CV23', 'GV24', 'BL3', 'BL4', 'GB15', 'GB13', 'SI17', 'TE17']
SIGMA = 0.015  # m, reach of the warp
# places around the jaw and ear lobe, set from a neighbour that is already right, by Acu361's offset scaled to our face
RELATIVE = {'ST6': 'ST7', 'ST5': 'ST7', 'SI17': 'SI19', 'TE17': 'SI19'}


def landmarks(M):
    """our face's features (left side; mirror x for the right)"""
    B = M.BD; P = M.MV; T = B['tri']
    pos = lambda p: (np.array(p[1:])[:, None] * P[T[p[0]]]).sum(0)
    st = {(s['k'], s['side']): np.array([pos(p) for p in s['pts']]) for s in B['H']['strokes']}
    up, lo, brow, nos = st[('lid upper', 'L')], st[('lid lower', 'L')], st[('brow', 'L')], st[('nostril', 'L')]
    mouth = st[('mouth', '')]
    L = {}
    eye = np.vstack([up, lo]); L['canthus_in'] = eye[np.argmin(eye[:, 0])]; L['canthus_out'] = eye[np.argmax(eye[:, 0])]
    L['pupil'] = M.mh('eye.L'); L['lid_low_y'] = lo[:, 1].min()
    b = brow[np.argsort(brow[:, 0])]; L['brow_in'], L['brow_out'], L['brow_mid'] = b[0], b[-1], b[len(b) // 2]
    L['ala'] = nos[np.argmax(nos[:, 0])]; L['ala_low_y'] = nos[:, 1].min()
    L['mouth_corner'] = mouth[np.argmax(mouth[:, 0])]; L['mouth_y'] = mouth[:, 1].mean()
    # the midline profile: z of the skin straight ahead, every half millimetre
    ys = np.arange(L['mouth_y'] - 0.05, L['canthus_in'][1], 0.0005)
    zs = np.array([1.0 - M.mray(np.array([1e-4, y, 1.0]), -M.Z, M.MHEAD) for y in ys])
    ok = np.isfinite(zs); ys, zs = ys[ok], zs[ok]
    k_tip = np.argmax(np.where(ys > L['ala_low_y'], zs, -1)); L['nose_tip'] = np.array([0, ys[k_tip], zs[k_tip]])
    # upper lip: the most forward point within 1.2 cm above the mouth; subnasale: the deepest point between it and the tip
    m = (ys > L['mouth_y'] + 0.002) & (ys < L['mouth_y'] + 0.012); k_lip = np.nonzero(m)[0][np.argmax(zs[m])]
    m = (ys > ys[k_lip]) & (ys < ys[k_tip]); k_sub = np.nonzero(m)[0][np.argmin(zs[m])]
    L['subnasale'] = np.array([0, ys[k_sub], zs[k_sub]]); L['lip_top'] = np.array([0, ys[k_lip], zs[k_lip]])
    # mentolabial groove: going down from the lower lip's most forward point, the first place the profile turns forward again
    m = (ys < L['mouth_y'] - 0.001) & (ys > L['mouth_y'] - 0.012); k = np.nonzero(m)[0][np.argmax(zs[m])]
    while k > 0 and zs[k - 1] <= zs[k] + 1e-5 and ys[k] > L['mouth_y'] - 0.035: k -= 1
    L['mentolabial'] = np.array([0, ys[k], zs[k]])
    return L


def anchors(L, cun, zy):
    """standard rule -> (x, y) seen from the front, on the left side; x = 0 for the midline.
    zy: Acu361's heights (m) by code, for places defined between two others"""
    px = L['pupil'][0]
    y1, y3 = L['lid_low_y'] - 0.45 * cun, L['ala_low_y']                                # our ST1 and ST3 heights
    between = lambda c: y1 + (zy[c] - zy['ST1']) / (zy['ST3'] - zy['ST1']) * (y3 - y1)  # Acu361's height, as a fraction from ST1 to ST3
    return {
        'ST2': (px, between('ST2')),                                                     # below the pupil, at the infraorbital hollow
        'SI18': (L['canthus_out'][0], between('SI18')),                                   # straight below the outer eye corner, under the cheekbone
        'BL1': (L['canthus_in'][0] - 0.1 * cun, L['canthus_in'][1] + 0.1 * cun),        # just above-inside the inner eye corner
        'BL2': (L['brow_in'][0], L['brow_in'][1]),                                       # inner end of the brow
        'TE23': (L['brow_out'][0], L['brow_out'][1]),                                    # outer end of the brow
        'GB14': (px, L['brow_mid'][1] + 1.0 * cun),                                      # 1 cun above the brow, above the pupil
        'GB1': (L['canthus_out'][0] + 0.5 * cun, L['canthus_out'][1]),                  # 0.5 cun outside the outer eye corner
        'ST1': (px, y1),                                        # below the pupil, between eyeball and rim
        'ST3': (px, y3),                                                     # below the pupil, level with the nostril wing's lower edge
        'LI20': (L['ala'][0] + 0.15 * cun, L['ala'][1]),                                 # beside the middle of the nostril wing
        'ST4': (L['mouth_corner'][0] + 0.4 * cun, L['mouth_corner'][1]),                 # 0.4 cun outside the mouth corner
        'GV25': (0, L['nose_tip'][1]),
        'GV26': (0, L['subnasale'][1] - (L['subnasale'][1] - L['lip_top'][1]) / 3),      # upper third of the philtrum
        'GV27': (0, L['lip_top'][1]),
        'CV24': (0, L['mentolabial'][1]),
    }


def front_hit(M, x, y):
    t = M.mray(np.array([x, y, 1.0]), -M.Z, M.MHEAD)
    assert np.isfinite(t), (x, y)
    return np.array([x, y, 1.0 - t])


def refine(M, out, cun):
    """out: {acu id: dict(code, side, seg, tri, b, q, ...)} as the mapper writes it; changes head places in place"""
    zy = {o['code']: o['z'][1] for o in out.values()}
    L = landmarks(M); A = anchors(L, cun, zy)
    zcun = np.linalg.norm(np.array(out['ST8_L']['z']) - np.array(out['ST8_R']['z'])) / 9
    for k, o in out.items():  # relative places first: they then anchor the warp like the others
        if o['code'] in RELATIVE:
            ref = out[RELATIVE[o['code']] + '_' + o['side']]
            t = np.array(ref['q']) + (np.array(o['z']) - np.array(ref['z'])) * (cun / zcun)
            zm, mm = out['ST4_' + o['side']]['z'][1], L['mouth_corner'][1]  # height: the same fraction from the neighbour to mouth level
            t[1] = ref['q'][1] + (o['z'][1] - ref['z'][1]) / (zm - ref['z'][1]) * (mm - ref['q'][1])
            n = nrm(np.array([t[0], 0, t[2] - M.mh('head')[2]]))  # facing out from the head's axis
            tri, b, qq, _ = M.project(t, n, M.MHEAD, cos_min=0.0)
            o.update(tri=tri, b=[float(v) for v in b], q=[float(v) for v in qq]); o['fixed'] = True
    src, dst = [], []
    for k, o in out.items():
        if o['seg'] != 'head': continue
        sx = 1 if o['q'][0] >= 0 else -1
        if o['code'] in A:
            x, y = A[o['code']]; src.append(np.array(o['q'])); dst.append(front_hit(M, sx * x, y))
        elif o['code'] in FIXED or o.get('fixed'):
            src.append(np.array(o['q'])); dst.append(np.array(o['q']))
    S, D = np.array(src), np.array(dst) - np.array(src)
    K = np.exp(-((S[:, None] - S[None]) ** 2).sum(-1) / (2 * SIGMA ** 2))
    W = np.linalg.solve(K + 1e-9 * np.eye(len(S)), D)
    parts = M.MHEAD
    moved = {}
    for k, o in out.items():
        if o['seg'] != 'head': continue
        q = np.array(o['q'])
        if o.get('fixed'):
            o.pop('fixed'); continue
        if o['code'] in A:
            x, y = A[o['code']]; t = front_hit(M, (1 if q[0] >= 0 else -1) * x, y)
        else:
            t = q + np.exp(-((S - q) ** 2).sum(-1) / (2 * SIGMA ** 2)) @ W
        if o['side'] == 'M': t[0] = 0
        n = M.MN[o['tri']]
        tri, b, qq, _ = M.project(t, n, parts, cos_min=0.0, midline=o['side'] == 'M')
        moved[k] = float(np.linalg.norm(qq - q))
        o.update(tri=tri, b=[float(v) for v in b], q=[float(v) for v in qq])
    return L, A, moved
