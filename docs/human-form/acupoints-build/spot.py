"""Spot-check well-known points on our body against their standard rules (cun fractions along bones, which face they are on)."""
import json, sys
import numpy as np
sys.argv = [sys.argv[0], sys.argv[1], sys.argv[2]]
sys.path.insert(0, sys.argv[1])
import mapper as M
from geom import nrm, perp

D = json.load(open(sys.argv[2]))
T = M.BD['tri']; V = M.MV
PARTS = M.BD['H']['parts']; VP = M.BD['part']
P = {(p['code'], side): a for m in D['meridians'] for p in m['points'] for side, a in p['at'].items()}  # places by (code, side)


def part(tri):  # the mesh part most of the triangle lies on (for these checks only)
    k = [PARTS[VP[v] - 1] for v in T[tri]]; return max(set(k), key=k.count)


def at(code, side='L'):
    a = P[(code, side)]; tri = a['tri']; pos = (np.array(a['b'])[:, None] * V[T[tri]]).sum(0)
    n = nrm(np.cross(V[T[tri][1]] - V[T[tri][0]], V[T[tri][2]] - V[T[tri][0]]))
    return pos, n, part(tri)


def segc(code, seg):
    p, n, r = at(code); s = M.SEG['L'][seg]; m0, m1 = s['m']; u = nrm(m1 - m0); L = np.linalg.norm(m1 - m0)
    t = (p - m0) @ u / L; tc = min(1, max(0, t)); a = perp((1 - tc) * s['ma'][0] + tc * s['ma'][1], u); l = np.cross(u, a)
    w = p - (m0 + t * L * u); ang = np.degrees(np.arctan2(w @ l, w @ a))
    return t, ang, r


def face(ang):  # in the segment frame: 0 = anterior/palmar/dorsum-of-foot, +90 = cross(axis, anterior)
    return f'{ang:+.0f}°'


nav = at('CV8', 'M')[0]; sym = at('CV2', 'M')[0]; c7 = at('GV14', 'M')[0]
rows = []
def row(code, got, want, ok): rows.append((code, got, want, 'ok' if ok else 'CHECK'))

t, a, r = segc('LI4', 'hand'); row('LI4', f'{r}, t={t:.2f} wrist→knuckle, angle {face(a)}', 'radial side of the 2nd metacarpal, middle to distal (t 0.4 to 0.75 of the wrist to the knuckle\'s centre, the metacarpal head); Acu361 puts it on the radial edge of the web (angle ~-85)', r in ('palm.L', 'finger1.L') and abs(a) > 60 and 0.4 < t < 0.75)
t, a, r = segc('ST36', 'shank'); row('ST36', f'{r}, t={t:.2f} knee→ankle, angle {face(a)}', '3 cun below knee of 16 (t~0.19), front-lateral', 0.12 < t < 0.3 and abs(a) < 90)
t, a, r = segc('SP6', 'shank'); row('SP6', f'{r}, t={t:.2f}, angle {face(a)}', '3 cun above ankle of 13-16 (t~0.8), medial-posterior to tibia', 0.7 < t < 0.9)
t, a, r = segc('PC6', 'forearm'); row('PC6', f'{r}, t={t:.2f} elbow→wrist, angle {face(a)}', '2 cun above wrist of 12 (t~0.83), palmar midline (angle ~0)', 0.75 < t < 0.92 and abs(a) < 40)
t, a, r = segc('LR3', 'foot'); row('LR3', f'{r}, t={t:.2f} ankle→MTP2, angle {face(a)}', 'dorsum (angle ~0), proximal to MTP1-2 (t~0.7-0.9)', r == 'foot.L' and abs(a) < 60)
p, n, r = at('GB20'); row('GB20', f'{r}, {p[1]-c7[1]:+.3f} m above GV14, x={p[0]:.3f}, faces back {n[2]<0}', 'below occiput, lateral, back of neck', n[2] < 0 and 0.02 < p[0] < 0.07)
p, n, r = at('GV20', 'M'); row('GV20', f'{r}, {V[:,1].max()-p[1]:.3f} m below the top, x={p[0]:.3f}', 'vertex, midline', V[:, 1].max() - p[1] < 0.02)
p, n, r = at('CV6', 'M'); f = (nav[1] - p[1]) / (nav[1] - sym[1]); row('CV6', f'{r}, {f:.2f} of navel→pubis', '1.5 of 5 cun (0.3)', 0.2 < f < 0.4)
p, n, r = at('CV17', 'M'); p17 = p; s4 = at('ST17')[0]; row('CV17', f'{r}, {p[1]-s4[1]:+.3f} m vs nipple height', 'level with the nipples (4th ICS)', abs(p[1] - s4[1]) < 0.03)
p, n, r = at('KI1'); row('KI1', f'{r}, normal y={n[1]:.2f}, y={p[1]:.3f}', 'sole (normal down)', n[1] < -0.5)
t, a, r = segc('LU7', 'forearm'); row('LU7', f'{r}, t={t:.2f}, angle {face(a)}', '1.5 cun above wrist (t~0.87), radial edge (angle ~±90, thumb side)', 0.8 < t < 0.95)
t, a, r = segc('HT7', 'forearm'); row('HT7', f'{r}, t={t:.2f}, angle {face(a)}', 'wrist crease (t~1), palmar ulnar', t > 0.92)
p, n, r = at('BL40'); kn = M.mh('lowerleg01.L'); row('BL40', f'{r}, {p[1]-kn[1]:+.3f} m vs knee joint, faces back {n[2]<0}', 'back of knee, at the crease', n[2] < -0.5 and abs(p[1] - kn[1]) < 0.04)
t, a, r = segc('GB34', 'shank'); row('GB34', f'{r}, t={t:.2f}, angle {face(a)}', 'below fibular head (t~0.1), lateral', t < 0.2)
t, a, r = segc('TE5', 'forearm'); row('TE5', f'{r}, t={t:.2f}, angle {face(a)}', '2 cun above dorsal wrist (t~0.83), dorsal (angle ~180)', 0.75 < t < 0.92 and abs(a) > 120)
t, a, r = segc('SI3', 'hand'); row('SI3', f'{r}, t={t:.2f}, angle {face(a)}', 'ulnar edge, near MCP5 (t~0.8-1)', r == 'palm.L')
p, n, r = at('ST25'); row('ST25', f'{r}, x={p[0]:.3f}, {p[1]-nav[1]:+.3f} m vs navel', '2 cun lateral to the navel, same height', abs(p[1] - nav[1]) < 0.015 and 0.03 < p[0] < 0.09)
p, n, r = at('BL23'); row('BL23', f'{r}, x={p[0]:.3f}, faces back {n[2]<0}, {p[1]-nav[1]:+.3f} m vs navel', '1.5 cun lateral of L2, back (Acu361 draws the inner line ~3.1 cm out)', n[2] < 0 and 0.025 < p[0] < 0.07)
p, n, r = at('GV14', 'M'); row('GV14', f'{r}, y={p[1]:.3f}, neck01 joint y={M.mh("neck01")[1]:.3f}', 'below C7 spinous process, back midline', abs(p[1] - M.mh('neck01')[1]) < 0.04 and n[2] < 0)
t, a, r = segc('LI11', 'upperarm'); row('LI11', f'{r}, t={t:.2f} shoulder→elbow', 'lateral end of the elbow crease (t~1)', t > 0.9)
# the face, against our face's own features (Face on)
import face
FL = face.landmarks(M); st8 = at('ST8')[0]; cun = 2 * st8[0] / 9
p, n, r = at('BL1'); d = np.linalg.norm(p[:2] - FL['canthus_in'][:2]); row('BL1', f'{d*1000:.1f} mm from the inner eye corner, {p[0]-FL["canthus_in"][0]:+.4f} x', 'at the inner eye corner, a little above-inside', d < 0.3 * cun and p[0] <= FL['canthus_in'][0])
p, n, r = at('ST1'); row('ST1', f'x {p[0]-FL["pupil"][0]:+.4f} from the pupil, {FL["lid_low_y"]-p[1]:.4f} m below the lower lid', 'straight below the pupil, above the rim', abs(p[0] - FL['pupil'][0]) < 0.002 and 0.002 < FL['lid_low_y'] - p[1] < 0.012)
p2 = at('ST2')[0]; row('ST2', f'x {p2[0]-FL["pupil"][0]:+.4f}, {p[1]-p2[1]:.4f} m below ST1, {p2[1]-at("ST3")[0][1]:.4f} m above ST3', 'below the pupil, between ST1 and ST3', abs(p2[0] - FL['pupil'][0]) < 0.002 and p2[1] < p[1] - 0.004 and p2[1] > at('ST3')[0][1] + 0.004)
p, n, r = at('LI20'); row('LI20', f'L place x={p[0]:+.4f}; {p[0]-FL["ala"][0]:+.4f} outside the nostril wing, {p[1]-FL["ala"][1]:+.4f} m vs its middle', 'beside the middle of the nostril wing, on the body\'s left', p[0] > 0 and 0 < p[0] - FL['ala'][0] < 0.4 * cun and abs(p[1] - FL['ala'][1]) < 0.003)
p, n, r = at('GV26', 'M'); f = (FL['subnasale'][1] - p[1]) / (FL['subnasale'][1] - FL['lip_top'][1]); row('GV26', f'midline x={p[0]:+.4f}, {f:.2f} of the way from the nose to the lip', 'philtrum, upper third', abs(p[0]) < 0.001 and 0.2 < f < 0.45)
p, n, r = at('CV24', 'M'); row('CV24', f'{(p[1]-FL["mentolabial"][1])*1000:+.1f} mm vs the groove below the lip', 'in the groove below the lower lip, midline', abs(p[1] - FL['mentolabial'][1]) < 0.002)
p, n, r = at('GB1'); row('GB1', f'{(p[0]-FL["canthus_out"][0])/cun:.2f} cun outside the outer eye corner, {p[1]-FL["canthus_out"][1]:+.4f} m', '0.5 cun outside the outer eye corner, same height', 0.3 < (p[0] - FL['canthus_out'][0]) / cun < 0.7 and abs(p[1] - FL['canthus_out'][1]) < 0.003)
t21, s19, g2, s7, s6 = at('TE21')[0], at('SI19')[0], at('GB2')[0], at('ST7')[0], at('ST6')[0]
row('SI19 TE21 GB2', f'heights {t21[1]:.3f} > {s19[1]:.3f} > {g2[1]:.3f}; depth spread {np.ptp([t21[2], s19[2], g2[2]])*1000:.0f} mm', 'stacked in front of the ear: TE21 above SI19 above GB2', t21[1] > s19[1] > g2[1] and np.ptp([t21[2], s19[2], g2[2]]) < 0.015)
row('ST7', f'{(s7[2]-s19[2])*1000:+.0f} mm in front of SI19, {(s7[1]-s19[1])*1000:+.0f} mm height', 'in front of the ear, under the cheekbone arch: forward of SI19, near its height', s7[2] > s19[2] + 0.005 and abs(s7[1] - s19[1]) < 0.015)
row('ST6', f'{(s6[1]-FL["mouth_y"])*1000:+.0f} mm vs mouth height, x={s6[0]:.3f}', 'on the jaw muscle toward the jaw angle, well outside the mouth corner; Acu361 has it a little above mouth level', s6[0] > FL['mouth_corner'][0] + 0.025 and -0.01 < s6[1] - FL['mouth_y'] < 0.02)
for c in rows: print(' | '.join(c))
