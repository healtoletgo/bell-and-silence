"""Write acupoints.json (format bell-acupoints 2) from the mapped places and paths (work dir) and the Acu361 names (data, read as JSON).

A point is one WHO code; a place is a point on one side (id "LI4.L", "LI4.R", or "GV20" on the midline)."""
import hashlib, json, sys
sys.path.insert(0, sys.argv[1])
from common import ACU, read_body
from notes import MERIDIANS, WHERE

WORK, OUT = sys.argv[2], sys.argv[3]
B = read_body(); NBT = B['NBT']
src = json.load(open(ACU + '/data/points.json'))['points']
mapped = json.load(open(WORK + '/mapped.json'))   # keyed by Acu361 id, "LU1_L"
paths = json.load(open(WORK + '/paths.json'))
mer = json.load(open(ACU + '/data/meridians.json'))['meridians']


def addr(a):
    b = [round(x, 4) for x in a['b']]; b[0] = round(1 - b[1] - b[2], 4)
    assert 0 <= a['tri'] < NBT, 'address off the body triangles'
    return {'tri': a['tri'], 'b': b}


def place_id(code, side):
    return code if side == 'M' else code + '.' + side


places = {}   # place id -> address
meridians = []
for code, m in mer.items():
    info = MERIDIANS[code]
    pts = []
    for p in src:
        if p['meridian'] != code: continue
        a = addr(mapped[p['id']]); places[place_id(p['code'], p['side'])] = a
        if p['side'] == 'R':
            pts[-1]['at']['R'] = a; assert pts[-1]['code'] == p['code']
            continue
        pts.append({'code': p['code'], 'pinyin': p['name_pinyin'], 'zh': p['name_zh'], 'where': WHERE[p['code']], 'at': {p['side']: a}})
    meridians.append({'code': code, 'name': info['name'], 'pinyin': info['pinyin'], 'zh': info['zh'], 'channel': info['channel'],
                      'polarity': info['polarity'], 'element': info['element'], 'points': pts, 'paths': []})
for m in meridians:
    for s in paths[m['code']]:
        side = s['side']
        through = [place_id(c, side if place_id(c, side) in places else 'M') for c in s['codes'] if not c.startswith('mid:')]
        at = [addr(a) for a in s['path']]
        for pid in through:  # every place a path names lies on it
            assert pid in places, pid
            assert places[pid] in at, f'{pid} not among the samples of its path'
        m['paths'].append({'through': through, 'at': at})
assert len(places) == 670 and sum(len(m['points']) for m in meridians) == 361
tri_hash = hashlib.sha256(B['tri'][:NBT].astype('<u2').tobytes()).hexdigest()[:16]
doc = {
    'format': 'bell-acupoints 2',
    'about': 'The 361 WHO standard acupuncture points, 670 places (a two-sided point has one place per side), and the 14 meridians, on the explorer body. '
             'A traditional map, not anatomy. Each address is a triangle of the body mesh and three weights within it, so places and paths move with pose and body shape.',
    'licence': 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). An adaptation of Acu361 (CC BY-SA 4.0), which is defined on the Z-Anatomy body (CC BY-SA 4.0) based on BodyParts3D (CC BY-SA 2.1 JP). Changes: places and meridian lines re-placed on the MakeHuman body; location sentences written new. See sources and ACUPOINTS.md.',
    'body': {'file': 'body.bin', 'vertices': int(len(B['P'])), 'triangles': NBT, 'tri_sha256_16': tri_hash},
    'sources': [
        {'id': 'acu361', 'title': 'Acu361: precise, expert-consensus locations of the 361 WHO standard acupoints', 'version': '1.0.1',
         'commit': 'f5cd195b03e65f3fb99c383fae91040ee964830c', 'url': 'https://github.com/Elwyn921/Acu361', 'doi': '10.5281/zenodo.24448101',
         'authors': 'Yuyue Zhang, Timothy G Reese, Yang He, Michael Zhu (Purdue University)', 'licence': 'CC BY-SA 4.0 (data); MIT (code, not used)',
         'used': 'codes, meridian membership and order, pinyin and Chinese names, place positions (re-placed), meridian stretches and their order',
         'attribution': 'Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0; BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan'},
        {'id': 'who2008', 'title': 'WHO Standard Acupuncture Point Locations in the Western Pacific Region (WHO WPRO, 2008), ISBN 978-92-9061-248-7',
         'used': 'the standard the codes and point set follow (via Acu361); no text reproduced'},
        {'id': 'makehuman', 'title': 'MakeHuman base mesh (CC0), see ASSETS.md', 'used': 'the body the addresses refer to'},
    ],
    'meridians': meridians,
}
s = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
open(OUT, 'w').write(s)
print(OUT, len(s.encode()), 'bytes;', len(places), 'places;', sum(len(p['at']) for m in meridians for p in m['paths']), 'path samples;',
      sum(len(p['through']) for m in meridians for p in m['paths']), 'path places found on their paths')
print({m['code']: len(m['points']) for m in meridians})
