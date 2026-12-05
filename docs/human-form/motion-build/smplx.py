# A recorded move as SMPL-X joint rotations (an AMASS-style .npz: poses, trans, mocap_frame_rate; MOYO's) placed frame by frame, its
# joints written under the names bvh.mjs reads (Hips, Spine..., LeftUpLeg...), y up, metres.
#   python3 -I smplx.py moves.npz SMPLX_NEUTRAL.npz out.json [from=s] [to=s] [fps=30] [up=z]     then: node bvh.mjs out.json ref.json
# Loads with allow_pickle=False (the model's object fields are not read). Recorded data is for local measuring only.
import json, sys
import numpy as np
a = sys.argv[1:]; opt = dict(s.split('=') for s in a[3:])
D = np.load(a[0], allow_pickle=False); M = np.load(a[1], allow_pickle=False)
nb = int(min(len(D['betas']), 300)); v = M['v_template'] + np.einsum('vck,k->vc', M['shapedirs'][:, :, :nb], D['betas'][:nb])
J = M['J_regressor'] @ v; par = M['kintree_table'][0]
P, T, rate = D['poses'], D['trans'], float(D['mocap_frame_rate'])
def rod(r):
    t = np.linalg.norm(r)
    if t < 1e-9: return np.eye(3)
    k = r / t; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
NAMES = {0: 'Hips', 1: 'LeftUpLeg', 2: 'RightUpLeg', 3: 'Spine', 6: 'Spine1', 9: 'Spine2', 4: 'LeftLeg', 5: 'RightLeg', 7: 'LeftFoot', 8: 'RightFoot', 10: 'LeftToeBase', 11: 'RightToeBase',
         12: 'Neck1', 15: 'Head', 16: 'LeftArm', 17: 'RightArm', 18: 'LeftForeArm', 19: 'RightForeArm', 20: 'LeftHand', 21: 'RightHand'}
fps = float(opt.get('fps', 30)); step = max(1, round(rate / fps)); f0 = round(float(opt.get('from', 0)) * rate); f1 = min(len(P) - 1, round(float(opt.get('to', 1e9)) * rate))
frames = []
for f in range(f0, f1 + 1, step):
    R = [None] * 22; p = [None] * 22
    for i in range(22):
        r = rod(P[f, 3 * i:3 * i + 3])
        if i == 0: R[0] = r; p[0] = J[0] + T[f]
        else: R[i] = R[par[i]] @ r; p[i] = p[par[i]] + R[par[i]] @ (J[i] - J[par[i]])
    o = {NAMES[i]: p[i] for i in NAMES}
    o['Head_end'] = p[15] + R[15] @ np.array([0, 0.2, 0])
    frames.append(o)
# AMASS-style recordings are z up (up=y for one that is not); turned so up is y
zup = opt.get('up', 'z') == 'z'
conv = (lambda x: [float(x[0]), float(x[2]), float(-x[1])]) if zup else (lambda x: [float(c) for c in x])
json.dump({'fps': rate / step, 'frames': [{k: conv(x) for k, x in fr.items()} for fr in frames]}, open(a[2], 'w'))
print(f'{a[0].split("/")[-1]}: {len(P) / rate:.1f} s; {len(frames)} frames at {rate / step:.1f} fps ({"z" if zup else "y"} up) -> {a[2]}')
