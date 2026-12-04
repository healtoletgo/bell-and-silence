"""Write chakras.json (format bell-chakras 1) from the table in table.py, placing each chakra by its rule on the explorer body.

  python3 -I build.py <out chakras.json>

Reads acupoints.json (the acupoint places), bones.json (the spine) and body.bin (the skin), all beside the page; changes none."""
import hashlib, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import Body, acupoint_places, spine_line, spine_z, addr, nrm  # noqa: E402
from table import CHAKRAS, SOURCES, COLOURS  # noqa: E402

OUT = sys.argv[1]
ACU, ACUD = acupoint_places(); body = Body(acu=ACU); LINE = spine_line(body)
HINT = {'front': [0, 0, 1], 'back': [0, 0, -1]}


def sub(rule, S):
    if isinstance(rule, str): return rule.replace('{S}', S)
    if isinstance(rule, tuple): return tuple(sub(r, S) for r in rule)
    return rule


def point(r):
    """a point rule: where it is, at the default shape"""
    if isinstance(r, str): return body.at(ACU[r])[0]
    if r[0] == 'mid': return (point(r[1]) + point(r[2])) / 2
    if r[0] == 'eye': return body.B['REST'][body.B['BI']['eye.' + SIDE]]
    return body.at(address(r))[0]


def address(r):
    """an address rule: an address on the skin"""
    if isinstance(r, str): return ACU[r]
    if r[0] == 'skin':
        p = point(r[1]); mid = abs(p[0]) < 0.004
        return body.snap(p * ([0, 1, 1] if mid else 1), HINT[r[2]], midline=mid)
    if r[0] == 'level':  # the skin at that point's height, front or back, straight ahead of it or behind it
        p = point(r[1]).copy(); p[2] = 1.0 if r[2] == 'front' else -1.0
        if abs(p[0]) < 0.004: p[0] = 0
        return body.ray(p, [0, 0, -1 if r[2] == 'front' else 1], parts=['head', 'neck', 'torso'])
    raise ValueError(r)


def store(r):
    """an address as stored: an acupoint place id when the rule names one (so the chakra sits on it by construction), else {tri, b}"""
    return r if isinstance(r, str) else addr(address(r))


def place(r):
    if isinstance(r, str) or r[0] in ('skin', 'level'): return store(r)
    if r[0] == 'mid': return {'between': [store(r[1]), store(r[2])], 't': 0.5}
    if r[0] == 'within' and isinstance(r[3], (int, float)): return {'between': [store(r[1]), store(r[2])], 't': r[3]}
    if r[0] in ('spine', 'within'):
        # the fraction of the way back at which the line crosses the spine's centre line, or the depth of a given point
        A, Bk = store(r[1]), store(r[2]); pa, pb = body.address(A)[0], body.address(Bk)[0]
        ts = np.linspace(0, 1, 2001); P = pa + ts[:, None] * (pb - pa)
        zt = (lambda p: spine_z(LINE, p[1])) if r[0] == 'spine' else (lambda p, z=point(r[3])[2]: z)
        k = int(np.argmin(np.abs([p[2] - zt(p) for p in P])))
        return {'between': [A, Bk], 't': round(float(ts[k]), 3)}
    if r[0] == 'offset':
        base = place(r[1])
        if isinstance(base, dict) and 'between' in base:  # an offset from a blend needs the two ends to face the same way
            na, nb = body.address(base['between'][0])[1], body.address(base['between'][1])[1]
            assert float(na @ nb) > 0.5, 'offset from two places that face apart'
        return {'from': base, 'offset': r[2]}
    raise ValueError(r)


SIDE = 'L'
out = []
ids = set()
for c in CHAKRAS:
    rule = c['rule']; at = {}
    if isinstance(rule, tuple) and rule[0] in ('L', 'R'):  # one side only
        at[rule[0]] = place(rule[1])
    elif '{S}' in repr(rule) or "('eye',)" in repr(rule):  # two-sided
        for S in ('L', 'R'):
            SIDE = S; at[S] = place(sub(rule, S))
    else:
        at['M'] = place(rule)
    assert c['id'] not in ids; ids.add(c['id'])
    assert c['colour'] is None or c['colour'] in COLOURS, c['colour']
    assert all(s in {x['id'] for x in SOURCES} for s in c['sources'])
    for code in c['points']:  # each named point exists, on the chakra's sides (a midline chakra may meet a two-sided point)
        assert any(k == code or k.startswith(code + '.') for k in ACU), code
    rec = {k: c[k] for k in ('id', 'name', 'romanized', 'script', 'group', 'sources', 'colour', 'petals', 'points', 'where', 'note')}
    rec['at'] = at
    out.append(rec)

NBT = body.NBT
tri_hash = hashlib.sha256(body.T[:NBT].astype('<u2').tobytes()).hexdigest()[:16]
assert tri_hash == ACUD['body']['tri_sha256_16'] and NBT == ACUD['body']['triangles'], 'body.bin is not the body acupoints.json was fitted to'
doc = {
    'format': 'bell-chakras 1',
    'about': 'Chakras where traditions place them, on the explorer body: the seven major chakras of the modern system, and minor ones from '
             'classical tantra, Theosophy (Bailey, Brennan), modern energy healing and Tibetan practice. Traditions, not anatomy. '
             'A place is an address (on the skin: an acupoint place id from acupoints.json, or a triangle of the body mesh and three weights), '
             'a fraction of the way between two addresses (within the body), and either may be offset along the skin\'s outward direction '
             '(beyond the body, or into it), so places move with pose and body shape.',
    'licence': 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). The table and words are this project\'s own; the places are '
               'built from acupoints.json\'s places and bones.json\'s spine, both CC BY-SA 4.0, so the file is too. See CHAKRAS.md.',
    'body': {'file': 'body.bin', 'vertices': int(len(body.P)), 'triangles': NBT, 'tri_sha256_16': tri_hash},
    'sources': SOURCES + [
        {'id': 'acupoints', 'title': 'acupoints.json (bell-acupoints 2), beside this file', 'licence': 'CC BY-SA 4.0', 'used': 'acupoint places: an address given as a place id resolves through this file, which a reader must load'},
        {'id': 'bones', 'title': 'bones.json (bell-bones 1), beside this file', 'licence': 'CC BY-SA 4.0', 'used': 'the spine\'s centre line, which the major chakras in the trunk sit on'},
    ],
    'chakras': out,
}
s = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
open(OUT, 'w').write(s)
print(OUT, len(s.encode()), 'bytes;', len(out), 'chakras,', sum(len(c['at']) for c in out), 'places;',
      sum(c['group'] == 'major' for c in out), 'major')
