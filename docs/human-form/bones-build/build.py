"""Write bones.json (format "bell-bones 1") from the fit. usage: build.py <bones_fit.npz> <out.json>"""
import base64, hashlib, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'acupoints-build'))
sys.path.insert(0, HERE)
from common import read_body
from rig import explorer_rest

SRC, OUT = sys.argv[1], sys.argv[2]
B = read_body(); NBT = B['NBT']; REST = explorer_rest(B)

# ---------------------------------------------------------------- names in head-to-foot order, each with its plain words (side-free)
ORD = ['first', 'second', 'third', 'fourth', 'fifth']
FING = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger']
TOE = ['big toe', 'second toe', 'third toe', 'fourth toe', 'little toe']
PH = {'proximal': 'first bone', 'middle': 'middle bone', 'distal': 'tip bone'}
NAMES = [('skull', 'skull, without the lower jaw'), ('mandible', 'mandible, the lower jaw'), ('hyoid', 'hyoid, the bone above the voice box')]
NAMES += [('C1', 'C1, the atlas, the top neck vertebra'), ('C2', 'C2, the axis, a neck vertebra')]
NAMES += [(f'C{k}', f'C{k}, a neck vertebra') for k in range(3, 8)]
NAMES += [('clavicle', 'clavicle, the collarbone'), ('scapula', 'scapula, the shoulder blade'), ('sternum', 'sternum, the breastbone')]
NAMES += [(f'rib{k}', f'rib {k}' + (', a floating rib' if k > 10 else '')) for k in range(1, 13)]
NAMES += [(f'T{k}', f'T{k}, a chest vertebra') for k in range(1, 13)]
NAMES += [('humerus', 'humerus, the upper arm bone'), ('ulna', 'ulna, the forearm bone on the little-finger side'),
          ('radius', 'radius, the forearm bone on the thumb side')]
NAMES += [(c, f'{c}, a wrist bone') for c in ('scaphoid', 'lunate', 'triquetrum', 'pisiform', 'trapezium', 'trapezoid', 'capitate', 'hamate')]
NAMES += [(f'metacarpal{f}', f'{ORD[f - 1]} metacarpal, the hand bone of the {FING[f - 1]}') for f in range(1, 6)]
for f in range(1, 6):
    NAMES += [(f'finger{f}-{k}', f'{FING[f - 1]}, {PH[k]}') for k in ('proximal', 'middle', 'distal') if not (f == 1 and k == 'middle')]
NAMES += [(f'L{k}', f'L{k}, a lower-back vertebra') for k in range(1, 6)]
NAMES += [('hipbone', 'hip bone, one half of the pelvis'), ('sacrum', 'sacrum, the base of the spine'), ('coccyx', 'coccyx, the tailbone')]
NAMES += [('femur', 'femur, the thigh bone'), ('patella', 'patella, the kneecap'), ('tibia', 'tibia, the shin bone'),
          ('fibula', 'fibula, the thin bone of the lower leg')]
NAMES += [('talus', 'talus, the ankle bone'), ('calcaneus', 'calcaneus, the heel bone'), ('navicular', 'navicular, a bone of the instep'),
          ('cuboid', 'cuboid, a bone of the outer foot')]
NAMES += [(f'cuneiform-{k}', f'{k} cuneiform, a bone of the instep') for k in ('medial', 'intermediate', 'lateral')]
NAMES += [(f'metatarsal{t}', f'{ORD[t - 1]} metatarsal, the foot bone of the {TOE[t - 1]}') for t in range(1, 6)]
for t in range(1, 6):
    NAMES += [(f'toe{t}-{k}', f'{TOE[t - 1]}, {PH[k]}') for k in ('proximal', 'middle', 'distal') if not (t == 1 and k == 'middle')]

z = np.load(SRC)
ids, rig = [str(x) for x in z['ids']], [str(x) for x in z['rig']]
FIT = {i: (r, z[f'v_{k}'], z[f'f_{k}']) for k, (i, r) in enumerate(zip(ids, rig))}
seen = set()
for i, (r, v, f) in FIT.items():
    name, side = (i[:-2], i[-1]) if i.endswith(('.L', '.R')) else (i, 'M')
    seen.add(name)
    assert r in B['BI'], r
    if side != 'M': assert (np.mean(v[:, 0]) > 0) == (side == 'L'), i        # +x is the body's left
assert seen == {n for n, _ in NAMES}, seen ^ {n for n, _ in NAMES}
assert len(NAMES) == len({n for n, _ in NAMES})

# ---------------------------------------------------------------- offsets from each bone's joint (rest frames are world-aligned), then quantised
OFF = {i: v - REST[B['BI'][r]] for i, (r, v, f) in FIT.items()}
allO = np.vstack(list(OFF.values()))
lo = np.floor(allO.min(0) * 1000) / 1000; hi = np.ceil(allO.max(0) * 1000) / 1000
q = lambda P: np.round((P - lo) / (hi - lo) * 65535).astype('<u2')
bones, pos, idx, nv, nt, err = [], [], [], 0, 0, 0.0
for name, words in NAMES:
    at = {}
    for side in (('M',) if name in FIT else ('L', 'R')):
        i = name if side == 'M' else name + '.' + side
        r, _, f = FIT[i]; o = OFF[i]
        assert len(o) < 65536 and f.min() >= 0 and f.max() < len(o)
        at[side] = {'joint': r, 'v': [nv, len(o)], 't': [nt, len(f)]}
        qo = q(o); pos.append(qo); idx.append(f.astype('<u2')); nv += len(o); nt += len(f)
        err = max(err, float(np.abs(qo / 65535 * (hi - lo) + lo - o).max()))
    bones.append({'name': name, 'words': words, 'at': at})
tri_hash = hashlib.sha256(B['tri'][:NBT].astype('<u2').tobytes()).hexdigest()[:16]
doc = {
    'format': 'bell-bones 1',
    'about': 'The adult human skeleton fitted inside body.bin: 180 bones, each rigid and moving with one joint of the rig. '
             'A vertex is stored as its offset from its joint\'s rest head, in that joint\'s rest frame (world-aligned), so it is placed at worldOf(joint, offset).',
    'licence': 'CC BY-SA 4.0. Bone meshes from Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D (c) The Database Center for Life Science (CC BY-SA 2.1 JP), '
               'as packaged in Acu361 v1.0.1 (CC BY-SA 4.0). Fitted and simplified for this project; see BONES.md.',
    'body': {'file': 'body.bin', 'vertices': int(len(B['P'])), 'triangles': NBT, 'tri_sha256_16': tri_hash},
    'sources': [
        {'id': 'z-anatomy', 'title': 'Z-Anatomy, the libre 3D atlas of anatomy', 'url': 'https://www.z-anatomy.com', 'licence': 'CC BY-SA 4.0',
         'used': 'the bone meshes'},
        {'id': 'bodyparts3d', 'title': 'BodyParts3D, (c) The Database Center for Life Science', 'url': 'https://lifesciencedb.jp/bp3d/',
         'licence': 'CC BY-SA 2.1 JP', 'used': 'the anatomy Z-Anatomy is based on'},
        {'id': 'acu361', 'title': 'Acu361: precise, expert-consensus locations of the 361 WHO standard acupoints', 'version': '1.0.1',
         'commit': 'f5cd195b03e65f3fb99c383fae91040ee964830c', 'url': 'https://github.com/Elwyn921/Acu361', 'doi': '10.5281/zenodo.24448101',
         'authors': 'Yuyue Zhang, Timothy G Reese, Yang He, Michael Zhu (Purdue University)', 'licence': 'CC BY-SA 4.0 (data)',
         'used': 'data/body/bone.glb (the Z-Anatomy skeleton, in one frame with its skin) and its acupoints, as correspondences for the fit'},
        {'id': 'makehuman', 'title': 'MakeHuman base mesh and skeleton (CC0), see ASSETS.md', 'used': 'the body and the joints the bones move with'},
    ],
    'quant': {'lo': [round(float(x), 3) for x in lo], 'hi': [round(float(x), 3) for x in hi]},
    'bones': bones,
    'positions': base64.b64encode(np.vstack(pos).tobytes()).decode(),
    'indices': base64.b64encode(np.vstack(idx).tobytes()).decode(),
}
s = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
open(OUT, 'w').write(s + '\n')
print(f'{len(bones)} names, {sum(len(b["at"]) for b in bones)} bones, {nv} vertices, {nt} triangles, {len(s) + 1} bytes; quantisation error {err * 1000:.3f} mm')
