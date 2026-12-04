# Readers for MakeHuman data (treated as data only).
import numpy as np, json, re, os, sys
DL = os.environ.get('MAKEHUMAN') or sys.exit('set MAKEHUMAN to a folder holding makehuman/data from the pinned commit (see ../ASSETS.md)')
def read_obj(path=None):
    path = path or os.path.join(DL, '3dobjs', 'base.obj')
    V = []; F = []; G = []; g = None
    for line in open(path):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('g '): g = line.split()[1]
        elif line.startswith('f '):
            F.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]]); G.append(g)
    return np.array(V), F, G
def read_target(path):
    idx = []; d = []
    for line in open(path):
        if not line.strip() or line[0] == '#': continue
        p = line.split(); idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
    return np.array(idx, dtype=np.int64), np.array(d)
def target_dense(rel, nv):
    i, d = read_target(os.path.join(DL, 'targets', rel)); D = np.zeros((nv, 3))
    if len(i): D[i] = d
    return D
def read_skel():
    return json.load(open(os.path.join(DL, 'rigs', 'default.mhskel')))
def read_weights():
    return json.load(open(os.path.join(DL, 'rigs', 'default_weights.mhw')))['weights']
