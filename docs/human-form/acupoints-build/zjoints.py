"""Joint centres of the Z-Anatomy body (mm), from its bone layer, read as data. Writes zjoints.json beside this script's outputs."""
import json, sys
import numpy as np
sys.path.insert(0, sys.argv[1])
from common import ACU, read_glb
from geom import femoral_head, knee_axis, elbow_axis, end_head

OUT = sys.argv[2]
G = read_glb(ACU + '/data/body/bone.glb')
V = {k: v[0] for k, v in G.items()}


def ends(name, frac=0.06):
    """the two ends of a long bone along its principal axis: centroids of the end slices; returns (upper/proximal guess, other)"""
    P = V[name]; c = P.mean(0); _, _, vt = np.linalg.svd(P - c, full_matrices=False); a = vt[0]
    s = (P - c) @ a; L = s.max() - s.min()
    e1 = P[s > s.max() - frac * L].mean(0); e0 = P[s < s.min() + frac * L].mean(0)
    return e0, e1


def prox_dist(name, ref, frac=0.06):
    """ends ordered so the first is the one nearer ref (the proximal joint)"""
    a, b = ends(name, frac)
    return (a, b) if np.linalg.norm(a - ref) < np.linalg.norm(b - ref) else (b, a)


J = {}
ORD = {1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth'}
for s in ['l', 'r']:
    S = s.upper()
    hum = V['Humerus.' + s]
    top = hum[hum[:, 1] > hum[:, 1].max() - 45]  # humeral head region; head centre ~ its medial-upper part
    J['shoulder.' + S] = top.mean(0)
    # elbow: the capitulum's and trochlea's centres' midpoint (the elbow's axis), along the humerus's own direction
    J['elbow.' + S] = elbow_axis(hum, 1 if s == 'l' else -1, (lambda d: d / np.linalg.norm(d))(hum[hum[:, 1] < hum[:, 1].min() + 18].mean(0) - top.mean(0)), 1000)
    car = np.vstack([V[n + '.' + s] for n in ['Lunate bone', 'Scaphoid bone', 'Triquetrum bone']])
    J['wrist.' + S] = car.mean(0)
    for f in range(1, 6):
        if f == 1:
            mc = 'First metacarpal bone.' + s
        else:
            mc = ORD[f].capitalize() + ' metacarpal bone.' + s
        b0, b1 = prox_dist(mc, J['wrist.' + S], 0.08)
        J[f'mc{f}base.{S}'] = b0; J[f'mcp{f}.{S}'] = end_head(V[mc], (b1 - b0) / np.linalg.norm(b1 - b0), 1000)   # the knuckle: the head's centre
        prev = b1
        segs = ['Proximal', 'Distal'] if f == 1 else ['Proximal', 'Middle', 'Distal']
        for k, sg in enumerate(segs):
            p0, p1 = prox_dist(f'{sg} phalanx of {ORD[f]} finger of hand.{s}', prev, 0.08)
            # the far end of the distal phalanx is the tuft, use its extreme point
            if sg == 'Distal':
                P = V[f'{sg} phalanx of {ORD[f]} finger of hand.{s}']; d = p1 - p0; d /= np.linalg.norm(d)
                p1 = P[np.argmax((P - p0) @ d)]
            J[f'f{f}_{k + 1}.{S}'] = p1; prev = p1
    fem = V['Femur.' + s]
    J['hip.' + S] = femoral_head(fem, 1 if s == 'l' else -1, 1000)   # the femoral head's centre
    J['knee.' + S] = knee_axis(fem, 1 if s == 'l' else -1, 1000)     # the condyles' axis
    tal = V['Talus.' + s]; J['ankle.' + S] = tal[tal[:, 1] > tal[:, 1].max() - 15].mean(0)
    J['heel.' + S] = V['Calcaneus.' + s][np.argmin(V['Calcaneus.' + s][:, 2])]
    for t in range(1, 6):
        b0, b1 = prox_dist(f'{ORD[t].capitalize()} metatarsal bone.{s}', J['ankle.' + S], 0.08)
        J[f'mtp{t}.{S}'] = b1
        prev = b1
        segs = ['Proximal', 'Distal'] if t == 1 else ['Proximal', 'Middle', 'Distal']
        for k, sg in enumerate(segs):
            nm = f'{sg} phalanx of {ORD[t]} finger of foot.{s}'
            if nm not in V: continue
            p0, p1 = prox_dist(nm, prev, 0.1)
            if sg == 'Distal':
                P = V[nm]; d = p1 - p0; d /= np.linalg.norm(d); p1 = P[np.argmax((P - p0) @ d)]
            J[f't{t}_{k + 1}.{S}'] = p1; prev = p1
for v in ['C7', 'T1', 'T12', 'L5']:
    P = V['Vertebra ' + v]; J[v] = P.mean(0)
J['C7spine'] = V['Vertebra C7'][np.argmin(V['Vertebra C7'][:, 2])]
J['sternal_notch'] = V['Manubrium of sternum'][np.argmax(V['Manubrium of sternum'][:, 1])]
J['xiphoid'] = V['Xiphoid process'][np.argmin(V['Xiphoid process'][:, 1])]
pub = np.vstack([V['Hip bone.l'], V['Hip bone.r']]); pub = pub[np.abs(pub[:, 0]) < 15]
J['symphysis'] = pub[np.argmax(pub[:, 2])]
sk = np.vstack([V[n] for n in ['Frontal bone', 'Occipital bone', 'Parietal bone.l', 'Parietal bone.r']])
J['vertex'] = sk[np.argmax(sk[:, 1])]
J['skull'] = sk.mean(0)
json.dump({k: [round(float(x), 2) for x in v] for k, v in J.items()}, open(OUT, 'w'), indent=0)
for k in ['shoulder.L', 'elbow.L', 'wrist.L', 'mcp3.L', 'f3_3.L', 'f1_2.L', 'hip.L', 'knee.L', 'ankle.L', 'mtp2.L', 't1_2.L', 'C7', 'sternal_notch', 'symphysis', 'vertex']:
    print(k, np.round(J[k], 1))
