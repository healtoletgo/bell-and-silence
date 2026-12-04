# Parse MakeHuman's face-poseunits.bvh as data: per unit, per joint, channel values.
import json, numpy as np
import os
from mh import DL as _DL
DL = os.path.join(_DL, 'poseunits') + os.sep
def parse():
    toks = open(DL + 'face-poseunits.bvh').read().split()
    i = 0; joints = []; stack = []; chans = []
    while toks[i] != 'MOTION':
        t = toks[i]
        if t in ('ROOT', 'JOINT'): joints.append({'name': toks[i + 1], 'parent': stack[-1] if stack else None}); i += 2; continue
        if t == 'End': joints.append({'name': None, 'end': True}); i += 2; continue
        if t == '{': stack.append(joints[-1]['name']); i += 1; continue
        if t == '}': stack.pop(); i += 1; continue
        if t == 'OFFSET': joints[-1]['off'] = [float(x) for x in toks[i + 1:i + 4]]; i += 4; continue
        if t == 'CHANNELS':
            n = int(toks[i + 1]); joints[-1]['ch'] = toks[i + 2:i + 2 + n]
            for c in joints[-1]['ch']: chans.append((joints[-1]['name'], c))
            i += 2 + n; continue
        i += 1
    nf = int(toks[i + 2]); i += 6
    data = np.array([float(x) for x in toks[i:i + nf * len(chans)]]).reshape(nf, len(chans))
    names = json.load(open(DL + 'face-poseunits.json'))['framemapping']
    return joints, chans, data, names
