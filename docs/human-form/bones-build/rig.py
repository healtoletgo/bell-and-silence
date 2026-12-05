"""The rig's rest joints as explorer.html has them: body.bin's joints with the shoulder pivots moved out (refitShoulders)."""
import numpy as np


def explorer_rest(B):
    """B from common.read_body -> REST (n x 3), a copy, with explorer.html's refitShoulders applied: each upperarm01 head (and the
    shoulder helper's, which turns about it) moves out to body.bin's humeral_depth inside the outermost skin within 3 cm of its
    height and 4 cm of its depth. The depth is set in one place, body-build/build.py, and carried in body.bin's header."""
    R = B['REST'].copy(); P = B['P']; D = float(B['H']['humeral_depth'])
    for S, sx in (('L', 1), ('R', -1)):
        j = R[B['BI']['upperarm01.' + S]]
        near = (np.abs(P[:, 1] - j[1]) < 0.03) & (np.abs(P[:, 2] - j[2]) < 0.04)
        lat = max(0.0, float((P[near, 0] * sx).max())) if near.any() else 0.0
        x1 = lat - D
        if x1 > j[0] * sx: j[0] = x1 * sx
        h = B['BI'].get('shoulder01.' + S)
        if h is not None: R[h] = j
    return R
