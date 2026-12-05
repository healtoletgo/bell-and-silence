# Assets: the human body in the explorer

`body.b64.txt` (2,909,897 bytes: base64 of the 2,182,422-byte `body.bin`, because artifacts serve only text and known types), loaded by `explorer.html` by relative path and published beside it, is built from **MakeHuman**'s open assets. Credit: the MakeHuman team and community.

## Licence

The MakeHuman assets are released under **CC0 1.0** (public domain dedication). The repository's `LICENSE.md` says the base mesh and proxies, targets and modifiers, textures, clothes, poses and expressions are CC0, and the code is AGPL. No MakeHuman code was used or run. Every file used, except `modeling_modifiers.json` (read for reference only, covered by the same "targets and modifiers" clause), carries its own CC0 header (`# license CC0`, or `"license": "CC0"` in the rig files).

## Source

- Repository: <https://github.com/makehumancommunity/makehuman>
- Commit: `a8bc2d54ff0ac92e78ff71431b1023eda42bf482` (2024-06-26)
- Fetched as raw files from `https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/<path>`
- First round: 86 files, 19.8 MB. Face round: 177 files, 1,182,455 bytes. Faces round (round 10): 6 files, 25,643 bytes (below). Nothing else was downloaded.

| Path under `makehuman/` | Files | Bytes | Used for |
|---|---|---|---|
| `LICENSE.md`, `LICENSE.ASSETS.md` (repository root) | 2 | | licence check |
| `data/3dobjs/base.obj` | 1 | 1,749,303 | the mesh (skin only) |
| `data/rigs/default.mhskel` | 1 | 117,790 | skeleton (joints as vertex means) |
| `data/rigs/default_weights.mhw` | 1 | 897,521 | skin weights |
| `data/modifiers/modeling_modifiers.json` | 1 | 17,484 | reference: how MakeHuman blends macros |
| `data/targets/macrodetails/{african,asian,caucasian}-{female,male}-{young,old}.target` | 12 | 4,973,999 | sex and age (averaged over the three); from round 10 also the six starting faces (each one's difference from that average, head only) |
| `data/targets/macrodetails/universal-{female,male}-{young,old}-{min,average,max}muscle-{min,average,max}weight.target` | 36 | 5,454,064 | musculature and weight |
| `data/targets/macrodetails/height/*-averagemuscle-averageweight-{min,max}height.target` | 8 | 3,461,524 | height |
| `data/targets/macrodetails/proportions/*` | 8 | 2,130,155 | downloaded, not used |
| `data/targets/measure/measure-{waist,hips}-circ-incr`, `-shoulder-dist-{incr,decr}`, `-{upperarm,lowerarm}-length-{incr,decr}`, `-{upperleg,lowerleg}-height-{incr,decr}` | 12 | 925,481 | fat distribution, shoulders, limbs |
| `data/targets/stomach/stomach-pregnant-incr.target` | 1 | 12,939 | belly (scaled down, as fat distribution) |
| `data/targets/armslegs/{l,r}-upperleg-fat-incr.target` | 2 | 43,442 | hips and thighs |
| `data/targets/buttocks/buttocks-volume-incr.target` | 1 | 22,351 | hips and thighs |

Face round (same commit and URL base; every target carries the header "This asset was explicitly released as CC0 in september 2020", and `face-poseunits.json` says `"license": "CC0"`; the `.bvh` has no header of its own and is the data that JSON describes, covered by `LICENSE.md`'s "poses and expressions" clause). Only `.target` files from the target folders, none of the `images/` thumbnails (AGPL). The cheek and forehead targets and the low-poly eye proxy were approved but not fetched (not needed). The files the build reads are listed, with checksums, in `body-build/files.txt`.

| Path under `makehuman/` | Files | Bytes | Used for |
|---|---|---|---|
| `data/poseunits/face-poseunits.{bvh,json}` | 2 | 312,416 | the jaw, lower lip, lids, eyes and tongue units behind the Eyes and Mouth rows |
| `data/targets/eyes/*.target` | 68 | 332,269 | Eye size, Eye spacing (`l-`/`r-eye-scale-incr/decr`, `-trans-in/out`) |
| `data/targets/nose/*.target` | 42 | 176,157 | Nose length, Nose width (`nose-scale-vert`, `-horiz`) |
| `data/targets/mouth/*.target` | 44 | 255,408 | Mouth width, Lip fullness (`mouth-scale-horiz`, `-upperlip-` and `-lowerlip-volume`) |
| `data/targets/chin/*.target` | 15 | 67,358 | Chin (`chin-prominent`) |
| `data/targets/eyebrows/*.target` | 6 | 38,847 | Brow height (`eyebrows-trans-up/down`) |

Faces round (round 10; same commit and URL base; each file carries the header "This asset was explicitly released as CC0 in september 2020"; `.target` files only, checked to hold nothing but the header and index/offset rows). The macro ancestry targets were already here from the first round, so nothing else was fetched.

| URL under `.../makehuman/data/targets/` | Bytes | Used for |
|---|---|---|
| `cheek/l-cheek-bones-incr.target` | 1,519 | Cheekbones |
| `cheek/l-cheek-bones-decr.target` | 2,290 | Cheekbones |
| `cheek/r-cheek-bones-incr.target` | 1,514 | Cheekbones |
| `cheek/r-cheek-bones-decr.target` | 2,123 | Cheekbones |
| `head/head-back-scale-depth-incr.target` | 9,220 | Head depth |
| `head/head-back-scale-depth-decr.target` | 8,977 | Head depth |

Already on hand from the face round and now used too: `nose/nose-greek-{incr,decr}` (Nose bridge), `eyes/{l,r}-eye-epicanthus-{in,out}` (Lid fold), `eyebrows/eyebrows-trans-{forward,backward}` (Brow ridge, at 0.4), `chin/chin-bones-{incr,decr}` (Jaw width).

## Rebuilding

The build is `body-build/` (Python 3 with numpy and scipy; about three seconds on an M2 Max):

```
MAKEHUMAN=/path/to/makehuman/data sh docs/human-form/body-build/make.sh [out.bin]
```

- **Input.** `MAKEHUMAN` names a folder laid out as `makehuman/data` at the pinned commit above, holding the 113 files listed in `body-build/files.txt` (18.2 MB): `3dobjs/base.obj`, the two rig files, the two face pose-unit files, and the targets in the tables above. Each comes from `https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/<path>`. They are not in this repository, and the build fetches nothing: `make.sh` checks every file against its SHA-256 in `files.txt` and stops, naming them, if any is missing or different.
- **Output.** `body.bin` and `body.b64.txt` (its base64 plus a newline) beside the page, or `out.bin` and `out.b64.txt`. Nothing else is written: no caches.
- **Files.** `build.py` (the whole build, in the order of "What was changed" below), `correctives.py` (the shoulder's and the seat's correctives, below; `corrective-states.json` holds their states), `breath.py` (the breath's targets, below) and `rig.py` (its copy of the page's rig), `mh.py` (readers for the `.obj`, `.target`, rig and weight files, as data), `morphs.py` (the 50 body morph vectors), `frames.py` and `bvh.py` (the face pose units as joint rotations), `files.txt` (the inputs), `make.sh`.
- **The skeleton.** The breath reads `../bones.json` (as data) for the rib cage's moves. bones.json is fitted to this file's rest form, which the breath does not change, so there is no cycle; rebuild body.bin after bones.json changes.
- **Check.** A clean run reproduces the published `body.bin` byte for byte. After a rebuild, the checks that read it are `bones-build/symmetry.mjs` and `bones-build/clearance.mjs`. If the triangles change, `acupoints.json`, `bones.json` and `chakras.json`, which are fitted to the mesh, refuse to load until they are rebuilt.

## What was changed

All by scripts kept outside the download folder, reading the files as data:

- **Mesh.** The body (vertices 0 to 13,379, quads split into 26,756 triangles) plus, from the face round, the eyeballs (`helper-l-eye`, `helper-r-eye`, 72 points each), the upper and lower teeth (68 each) and the tongue (226): 506 points, 920 triangles, appended after the body. Other helper geometry and the eyelashes are dropped. Positions are quantised to 16 bits over the bounding box (sub-0.1 mm steps).
- **Proportions.** First, before anything is read from the base mesh, the limbs take the proportions of the skeleton's source (Z-Anatomy; see BONES.md): the upper arm 1.234 times MakeHuman's (0.170 of stature at the default body, from 0.137), the forearm 1.013, the thigh 1.090, and the shank takes up the thigh's change, so the knee sits 0.533 of the way from hip to ankle and the ankle, the foot and stature stay. Each segment stretches along its own axis, its skin by its fraction along it, blended by MakeHuman's weights; the map is applied to the base and to every body target's end, each by its own joints, so every slider keeps its ratios (`body-build/proportions.py` checks the Limbs and Height ends within 2%). The hand and foot are unchanged.
- **Faceless head** (the Faceless choice, and the base the face is stored against). Seen from a centre inside the skull, the face's distance is averaged over direction, keeping a quarter of what stands out (a soft nose and brow) and none of what is sunk (eyes, mouth, nostrils). Ears and skull are unchanged. Sunk places are pushed just behind the new skin; the triangles that fold there (2,175, all in the face) are drawn last and kept out of the normals.
  Relief is kept only above the mouth (nose and brow), none at the lips. Inside the face every body shape's delta is replaced by the harmonic fill from the face's edge (a Laplace solve), blended out at the edge, so no slider brings a feature back. The `radial` block is a 0–255 weight: how far each face vertex's normal leans toward the skull centre's.
- **Quiet form.** The nipples (2 to 4.5 cm falloff around each breast apex, found from the original breast-bone weights) and the genital region (by position around the hip centre, front and underside) are smoothed by 60 Taubin iterations, applied to the base and to all 50 targets alike, so they stay smooth at every slider value. 370 vertices.
- **Skeleton.** 163 bones reduced to 139: the body's 92; the shoulder helpers (`shoulder01.L/R`, kept as leaves of the collarbone, turning about the shoulder joint: their head is placed at the upper arm's, and the upper arm hangs from the collarbone); the jaw, the lips and the mouth's corners (`oris01`, `03` to `07`), the levators (`levator02` to `06`) and `risorius02/03`; both eyes, the four lids (`orbicularis03/04`), both brows (`oculi01`) and the tongue (`tongue00` to `04`, `05` to `07` left and right). The other face bones merge into their nearest kept ancestor, the breast bones and the upper-arm and upper-leg twist bones into their parents; their weights are merged with them. The head's tail (and so the faceless form's skull centre) is still computed as if every face bone were merged into it, so Faceless is unchanged from the first round; that centre sits about 2.6 cm right of the midline because MakeHuman's head tail comes from a right-side face bone. Face features use the same centre moved to the midline. Four weights per vertex at most, 8-bit.
- **Shapes.** The 50 combined morph vectors (36 macro corners, 8 height, 2 fat-distribution, 2 shoulder, 2 limb) are compressed together: an SVD over the half of the body with x ≥ 0 (the other half mirrored exactly), 24 components, 16-bit. The worst error at the extreme corners is 16.7 mm, and 99% of points are within 4.9 mm. The joints' movement under each vector is stored exactly (half-floats), since MakeHuman places each joint at the mean of some mesh points.
- **Shoulder weights.** The shoulder's centre is the one point the arm turns about in the explorer: MakeHuman's `upperarm01` head moved out to `humeral_depth` (6 cm, in the header; set here and nowhere else) inside the outermost skin within 3 cm of its height and 4 cm of its depth. Within 17 cm of it, the weight that MakeHuman gives the collarbone, the shoulder bone and the upper arm together is shared again among them by place: the arm's share rises from 4.5 cm inside the shoulder's centre (along the arm) to the centre, and falls away 6 to 9.5 cm from the arm's axis (so the chest wall under the armpit stays with the body); a band between goes to the helper; six smoothing passes over the skin; blended back into MakeHuman's own weights over the outer 5 cm. Other bones' shares are unchanged.
- **Face.** Stored only for the face region (3,580 points including the 506 helpers, mirror-symmetric, half stored): `face_delta` is the real face minus the faceless form, exact to 16 bits; the body shapes' effect on the real face (the original target deltas minus what the 24 body shapes reconstruct, and the whole delta for the helpers) is an SVD of 12 components (worst 2.1 mm, 99% within 0.45 mm; lids 0.19 mm, lips 0.44 mm); the eight face sliders' targets (MakeHuman `incr`/`decr` pairs) are stored sparse and exact (4,600 entries) with their joint movements. `feat` gives each region point its eye-socket, brow and lip weight and its kind (skin, eyeball, teeth, tongue, mouth's inside), used for the face's tone. `strokes` lists the feature strokes as skin addresses (triangle and three weights): upper and lower lids (from the lid openings), the mouth (from the closed lips' seam), the brows and the nostrils (cast onto the skin from the front). `units_face` holds the pose units converted to rotations: JawDrop and JawDropStretched (jaw, lips, corners, levators, risorius), TongueOut and TongueDown, read as rotations in world-aligned frames (as BVH rest frames are); the lids closed, open and raised and EyeDown, read in each bone's own frame (checked against MakeHuman's results for those).
- **Faces (round 10).** For each sex and age corner, the first two macro face shapes' differences from the three's average (the third's is minus their sum), with the head's mean movement removed and faded to zero from 6 cm above the base of the neck down to it; stored in the face's sparse exact block (entries under 0.05 mm dropped), 8 vectors, about 2,460 entries each. The face region grows to 4,786 points to hold them; the face's own change and its 12-shape correction stay on the earlier 3,580 points, so Face 1 at every body setting, and Faceless, are unchanged to the micrometre (checked against the previous file). Five face slider pairs are added to the same block; Head depth is a new sparse block over the body (`bt_i`, `bt_v`, `bt_joint_deltas`), so it works with Faceless too. Size: +264,712 bytes (+15%).
- **Proxy.** A 2,124-point clustered copy (4,347 triangles) of the mesh (2.8 cm cells), for framing, visibility and the Canvas 2D fallback.

## Format of the decoded body data

A 4-byte little-endian length, then a JSON header (names, shapes, types and offsets of each block, the bones and parents, the vector names and this source), then the blocks, each aligned to 4 bytes: `pos`, `tri`, `skin_i`, `skin_w`, `part`, `radial`, `mirror`, `half`, `basis`, `basis_scale`, `coef`, `joints`, `joint_deltas`, `proxy_v`, `proxy_t`, and from the face round `face_v`, `face_mirror`, `face_half`, `face_basis`, `face_basis_scale`, `face_coef`, `face_delta`, `ft_i`, `ft_v`, `face_joint_deltas`, `feat`, and from round 10 `bt_i`, `bt_v`, `bt_joint_deltas`, and from the clothes round (optional; a body.bin without them has no Clothes layer) `clothes_v`, `clothes_t`, `clothes_height`, `clothes_bridge`, `clothes_bridge_ts`, with the header's `clothes` (the garments' ranges, `height_scale`, `ts_scale`, `over` and the placement `rule`), and from stage C3 (optional; without them the shoulder has no correctives) `corrective_i`, `corrective_basis`, `corrective_basis_scale`, `corrective_coef`, with the header's `correctives` (see "Correctives"). The header's format is `bell-human-body 2`; it adds `ancestry`, `ancestry_off`, `body_params`, `bt_off`, `bt_scale` (round 10), `nbody`, `nbodytri`, `KC`, `face_delta_scale`, `ft_off`, `ft_scale`, `face_vectors`, `face_params`, `strokes` and `units_face`.

## Breath

The breath's targets (`body-build/breath.py`): three parts, `breath.chest` (the pump handle), `breath.ribs` (the bucket handle) and `breath.belly`, each with an in-between at weight 1 (a slow full breath) and a target at weight 2 (the exaggerated end); the page blends a part's amount piecewise linearly over them. The chest and the ribs are the skeleton's own moves: bones.json's sternum, ribs, collarbones and chest vertebrae, placed at the default body, each given a rigid turn per part and shape (the upper ribs about level axes through their heads, the sternum fitted to their front ends, the collarbones about their outer ends, the lower ribs about the line from head to sternum, the chest vertebrae tilting back at the target only); a rib point within `cartilage` of the sternum blends toward the sternum's move. The skin near those bones takes their move (fading out from 4 to 9 cm and round the back), is smoothed, and is lifted wherever bone within 2.5 cm of it would come nearer; the build fails if any bone point within 1 cm of the skin comes more than 0.5 mm nearer it, a deeper one more than a fifth of its depth, or any passes through. The belly has no bone: it is made from the body's landmarks (the costal margin, the navel, the pubis).

- `breath_i` (uint16): the points that breathe.
- `breath_v` (int16, points x 36): per point the move (xyz) of each part at each shape (chest at 1, chest at 2, ribs at 1, ribs at 2, belly at 1, belly at 2), then the six changes of normal in the same order; times the header's `scale` (by threes).
- Header `breath`: `parts`, `weights` ([1, 2]), `scale`, `across` (per part a front point, the back point level with it and their depth apart at the default body: a body scales the part by its depth there over this), `bones` (per moving bone, per part and weight, a 3x4 map of its points at the default body), `cartilage` (metres), `check` (the build's measure, per weight), `rule`.

## Correctives

The shoulder's pose-space correctives are solved when body.bin is built (`body-build/correctives.py`, about two minutes on two cores; the page only blends them). For 26 states of the left shoulder (the arm's direction in the chest's frame; the girdle follows by the rhythm), a corrected shape is solved against the girdle's capsules (the header's `capsules`): the skinned shoulder's edges held near their rest lengths, the skin held off the capsules and out past any that came through it (by the skin's winding number), the body's rest volume given back; a direct sparse solve, so the build is deterministic. Each shape is kept as its difference in rest space, a move and a change of normal per point, so it adds to the breath's. The rig the solve poses is `rig.py`, a copy of the page's (morph, joints, anatomical position, fk with the rhythm and the shoulder helper, dual-quaternion skinning, the trunk's field and the capsules' placement); it matches the page to 0.3 µm, and `bones-build/girdle.mjs` checks the stored states against the page's own state function.

The shapes follow the body as the body's own shape does, by the body basis coefficients `c`: solved on 33 bodies (the default, each body slider's two ends, 16 seeded random bodies), each state's shape is the default body's exactly plus a ridge fit of its change, linear in `c`, reduced to 8 shapes. Against each body's own solve: exact at the default body; elsewhere half the points within 0.2 mm, 99% within 6.7 mm.

The seat's correctives (the second set, `joint: 'upperleg01.L'`) flatten the flesh under the sitting bone on the floor and spread it, as a seated body's is. Each state is a pose the page itself passes through with a sitting bone under 0.12 m and the pelvis within 55° of upright (every preset, route and change of flexibility among the seats, at sex 0, 0.65 and 1), stored as the left hip's, the pelvis's and the lower back's rotations and reduced to 20 by farthest-point sampling; `corrective-states.json` carries them with the stamp of the page's preset table they were harvested from (`bones-build/girdle.mjs` fails when the presets change without a new harvest). Per state the rest pose is so turned and lowered until the lower sitting bone is SEAT_TISSUE (15 mm) above the floor; each point's height goes through the flesh's profile (b = 12 mm: y' = y above b, b·exp((y − b)/b) below, never under the floor) and the point moves out from under the bone by 0.4 of its lift. Its state is `dir.x`, `dir.y`, `dir.z`, `twist`, `up.x`, `up.y`, `up.z` (the thigh's way and turn in the pelvis, the floor's up in the pelvis), and its `contact` (the sitting bone's height, 1 at 0.015 m to 0 at 0.15 m) scales the blend, so a seat off the floor rounds out again. The page's floor rule reads the drawn skin, so the seat rests on its modelled flesh; the thigh's skin may still rest up to 20 mm into the floor, less what the correctives have already flattened there.

- `corrective_i` (uint16): each set's points, concatenated (two sets: `upperarm01.L`, `upperleg01.L`; the right side is its points' mirrors by `mirror`, x turned over).
- `corrective_basis` (int16, shapes x points x 6): each basis shape's move (xyz) and change of normal (xyz) per point; times `corrective_basis_scale` (float32, shapes x 2: the move's step in metres and the normal's).
- `corrective_coef` (float32, states x (1 + K) x shapes): a state's shape on this body is `[1, c] . coef` on the basis.
- Header `correctives`: per set its `joint`, its ranges into the blocks (`i`, `basis`, `states`), `state` (the names of a state's numbers: the shoulder's `dir.x`, `dir.y`, `dir.z`, `S`, `H`; the seat's seven above), `contact` (the seat's only: `point` and `range`), `points` (the states solved, at the default body), and the blend's `width` and `ridge`: the page's weights W solve sum_k W[j][k] (phi(p_k, p_i) + ridge [i = k]) = [i = j] with phi(a, b) = exp(-(|a - b| / width)^2), and a frame's weights are W phi(state now, p).
