"""The proportions' gate (build.py, "proportions of the default body"): the default body's segments over stature, the body before the
proportions against after, and the Limbs and Height slider ends changing each segment by the same ratio as before, within 2%.
usage: python3 -I body-build/proportions.py <body.bin before> [body.bin after, default ../body.bin]     exits 1 if the gate fails"""
import os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault('ACU361', '')                       # common.py's Acu361 folder: not read here
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
import common
from common import read_body, DEFAULT
SEGS = [('upperarm', 'upperarm01.L', 'lowerarm01.L'), ('forearm', 'lowerarm01.L', 'wrist.L'), ('hand', 'wrist.L', 'finger3-1.L'), ('thigh', 'upperleg01.L', 'lowerleg01.L'), ('shank', 'lowerleg01.L', 'foot.L'),
        ('trunk', 'root', 'neck01'), ('shoulders', 'upperarm01.L', 'upperarm01.R')]
def meas(bb, params):
    common.BODYBIN = bb; B = read_body(params); R, BI, P = B['REST'], B['BI'], B['P'][:B['NBODY']]
    H = np.ptp(P[:, 1]); y0 = P[:, 1].min()
    out = {n: np.linalg.norm(R[BI[b]] - R[BI[a]]) for n, a, b in SEGS}; out['stature'] = H
    out['knee_h'] = (R[BI['lowerleg01.L'], 1] - y0) / H; out['hip_h'] = (R[BI['upperleg01.L'], 1] - y0) / H; out['wrist_h'] = (R[BI['wrist.L'], 1] - y0) / H
    return out
old, new = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, '..', 'body.bin'))
d0, d1 = meas(old, DEFAULT), meas(new, DEFAULT)
print('default body:  segment/stature  old -> new  (new/old)')
for k in d0: print('  %-10s %.4f -> %.4f  (%.3f)' % (k, d0[k] / (d0['stature'] if k not in ('knee_h', 'hip_h', 'wrist_h', 'stature') else 1), d1[k] / (d1['stature'] if k not in ('knee_h', 'hip_h', 'wrist_h', 'stature') else 1), d1[k] / d0[k]))
worst = 0
for p, v in (('limbs', -1), ('limbs', 1), ('height', 0), ('height', 1), ('sex', 0), ('sex', 1), ('age', 80)):
    q = dict(DEFAULT); q[p] = v; a, b = meas(old, q), meas(new, q); row = []
    for n, _, _ in SEGS:
        r0, r1 = a[n] / d0[n], b[n] / d1[n]; e = r1 / r0 - 1; row.append('%s %+.1f%%' % (n, 100 * e))
        if p in ('limbs', 'height'): worst = max(worst, abs(e))
    print('  %s=%s: ' % (p, v) + ', '.join(row))
print('Limbs and Height ends, the worst change of a segment ratio: %.2f%% (want <= 2%%): %s' % (100 * worst, 'ok' if worst <= 0.02 else 'FAIL'))
sys.exit(0 if worst <= 0.02 else 1)
