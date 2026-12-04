"""Write acupoints.json from the mapped points and paths (work dir) and the Acu361 names (data, read as JSON)."""
import hashlib, json, sys
from collections import Counter
sys.path.insert(0, sys.argv[1])
from common import ACU, read_body
from notes import MERIDIANS, NOTES

WORK, OUT = sys.argv[2], sys.argv[3]
B = read_body(); T = B['tri']; parts = B['H']['parts']; vpart = B['part']
pts = json.load(open(ACU + '/data/points.json'))['points']
mp = json.load(open(WORK + '/mapped.json'))
paths = json.load(open(WORK + '/paths.json'))
mer = json.load(open(ACU + '/data/meridians.json'))['meridians']


def addr(a):
    b = [round(x, 4) for x in a['b']]; b[0] = round(1 - b[1] - b[2], 4)
    return {'tri': a['tri'], 'b': b}


def region(tri):
    c = Counter(parts[vpart[v] - 1] for v in T[tri]); return c.most_common(1)[0][0]


points = []
for p in pts:
    m = mp[p['id']]
    points.append({'code': p['code'], 'meridian': p['meridian'], 'side': p['side'], 'pinyin': p['name_pinyin'], 'zh': p['name_zh'],
                   'region': region(m['tri']), 'at': addr(m), 'note': NOTES[p['code']], 'source': 'acu361'})
meridians = []
for code, m in mer.items():
    info = MERIDIANS[code]
    order = [p['code'] for p in pts if p['meridian'] == code and p['side'] in ('L', 'M')]
    meridians.append({'code': code, 'name': info['name'], 'name_full': m['name_en'], 'zh': info['zh'], 'channel': info['channel'],
                      'polarity': info['polarity'], 'element': info['element'], 'colour': info['colour'], 'points': order,
                      'paths': [{'side': s['side'], 'codes': s['codes'], 'path': [addr(a) for a in s['path']]} for s in paths[code]]})
tri_hash = hashlib.sha256(bytes(B['tri'].astype('<u2').tobytes())).hexdigest()[:16]
doc = {
    'format': 'bell-acupoints 1',
    'about': 'The 361 WHO standard acupuncture points (670 places, bilateral points once per side) and the 14 meridians, on the explorer body. '
             'A traditional map, not anatomy. Addresses are a triangle of the body mesh and three weights within it, so they move with pose and body shape.',
    'licence': 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). An adaptation of Acu361 (CC BY-SA 4.0), which is defined on the Z-Anatomy body (CC BY-SA 4.0) based on BodyParts3D (CC BY-SA 2.1 JP). Changes: points and meridian lines re-placed on the MakeHuman body; location notes written new. See sources and ACUPOINTS.md.',
    'body': {'file': 'body.bin', 'vertices': int(len(B['P'])), 'triangles': int(len(T)), 'tri_sha256_16': tri_hash},
    'fields': {
        'at': 'surface address {tri, b}: a triangle of body.bin and its three barycentric weights (the explorer\'s address form)',
        'side': 'L (body\'s left), R (body\'s right) or M (midline)',
        'region': 'the body.bin part the address lies on',
        'note': 'where it is, in plain words written for this project (not the WHO wording)',
        'paths': 'per meridian, surface lines through its points in order (codes), one per side; samples about 2.5 cm apart; internal courses not drawn',
        'colour': 'a suggestion for the ink, by element',
    },
    'sources': [
        {'id': 'acu361', 'title': 'Acu361: precise, expert-consensus locations of the 361 WHO standard acupoints', 'version': '1.0.1',
         'commit': 'f5cd195b03e65f3fb99c383fae91040ee964830c', 'url': 'https://github.com/Elwyn921/Acu361', 'doi': '10.5281/zenodo.24448101',
         'authors': 'Yuyue Zhang, Timothy G Reese, Yang He, Michael Zhu (Purdue University)', 'licence': 'CC BY-SA 4.0 (data); MIT (code, not used)',
         'used': 'codes, meridian membership and order, pinyin and Chinese names, point positions (re-placed), meridian segment order and waypoints',
         'attribution': 'Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0; BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan'},
        {'id': 'who2008', 'title': 'WHO Standard Acupuncture Point Locations in the Western Pacific Region (WHO WPRO, 2008), ISBN 978-92-9061-248-7',
         'used': 'the standard the codes and point set follow (via Acu361); no text reproduced'},
        {'id': 'makehuman', 'title': 'MakeHuman base mesh (CC0), see ASSETS.md', 'used': 'the body the addresses refer to'},
    ],
    'meridians': meridians,
    'points': points,
}
s = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
open(OUT, 'w').write(s)
print(OUT, len(s.encode()), 'bytes;', len(points), 'points;', sum(len(p['path']) for m in meridians for p in m['paths']), 'path samples')
print(Counter(p['meridian'] for p in points if p['side'] != 'R'))
