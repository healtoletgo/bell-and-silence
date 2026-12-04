"""Write bones.json (format "bell-bones 1") from the fit. usage: build.py <bones_fit.npz> <out.json>"""
import base64, hashlib, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
from common import read_body

SRC, OUT = sys.argv[1], sys.argv[2]
B = read_body(); NBT = B['NBT']
z = np.load(SRC)
ids, rig = [str(x) for x in z['ids']], [str(x) for x in z['rig']]
V = [z[f'v_{k}'] for k in range(len(ids))]; F = [z[f'f_{k}'] for k in range(len(ids))]
assert len(set(ids)) == len(ids)
for r in rig: assert r in B['BI'], r
for i in ids:
    if i.endswith('.L'): assert np.mean(V[ids.index(i)][:, 0]) > 0, i      # +x is the body's left
    if i.endswith('.R'): assert np.mean(V[ids.index(i)][:, 0]) < 0, i
allV = np.vstack(V)
lo = np.floor(allV.min(0) * 1000) / 1000; hi = np.ceil(allV.max(0) * 1000) / 1000
q = lambda P: np.round((P - lo) / (hi - lo) * 65535).astype('<u2')
bones, pos, idx, nv, nt = [], [], [], 0, 0
for i, r, v, f in zip(ids, rig, V, F):
    assert len(v) < 65536 and f.min() >= 0 and f.max() < len(v)
    bones.append({'id': i, 'rides': r, 'v': [nv, len(v)], 't': [nt, len(f)]})
    pos.append(q(v)); idx.append(f.astype('<u2')); nv += len(v); nt += len(f)
tri_hash = hashlib.sha256(B['tri'][:NBT].astype('<u2').tobytes()).hexdigest()[:16]
doc = {
    'format': 'bell-bones 1',
    'about': 'An adult human skeleton fitted inside body.bin in its rest pose at the default shape. Each bone is rigid and rides one rig bone.',
    'licence': 'CC BY-SA 4.0. Bone meshes from Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D (c) The Database Center for Life Science (CC BY-SA 2.1 JP), as packaged in Acu361 v1.0.1 (CC BY-SA 4.0). Fitted and decimated for this project; see BONES.md.',
    'body': {'file': 'body.bin', 'vertices': int(len(B['P'])), 'triangles': NBT, 'tri_sha256_16': tri_hash},
    'quant': {'lo': [round(float(x), 3) for x in lo], 'hi': [round(float(x), 3) for x in hi]},
    'bones': bones,
    'positions': base64.b64encode(np.vstack(pos).tobytes()).decode(),
    'indices': base64.b64encode(np.vstack(idx).tobytes()).decode(),
}
s = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
open(OUT, 'w').write(s + '\n')
err = np.abs(np.vstack(pos) / 65535 * (hi - lo) + lo - allV).max()
print(f'{len(bones)} bones, {nv} vertices, {nt} triangles, {len(s) + 1} bytes; quantisation error {err * 1000:.3f} mm')
