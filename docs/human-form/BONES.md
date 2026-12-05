# A real skeleton inside the explorer body

`bones.json` holds an adult human skeleton fitted inside the explorer's MakeHuman body (`body.bin`): 180 bones under 105 names, 29,159 vertices and 57,856 triangles, 0.71 MB.

- Each bone is rigid and moves with one **joint** of the rig.
- Each vertex is stored as its offset from that joint's rest head, so the bone follows the joint wherever the body shape and the pose put it.

**The count, as a sentence you can check:** the 206 bones of the adult skeleton, less the six ear bones, with the 21 of the skull (all but the lower jaw) as one piece, make 180. The hyoid is counted among the 206; the sternum is one bone; the big toe's two sesamoids are not part of the 206 and are left out.

## Licence: CC BY-SA 4.0

The bone meshes come from **Z-Anatomy** (CC BY-SA 4.0). Z-Anatomy is based on **BodyParts3D**, © The Database Center for Life Science, under CC BY-SA 2.1 JP. We used them as packaged in **Acu361** v1.0.1 (`data/body/bone.glb`, CC BY-SA 4.0).

`bones.json` is an adaptation of those meshes, so it is released under **CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>).

- ShareAlike applies to this data file and to anything adapted from it. It does not reach the explorer's code.
- The file carries its provenance in `sources[]`.
- A page that shows the bones should carry this credit:

> Skeleton: Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D © The Database Center for Life Science (CC BY-SA 2.1 JP), via Acu361 v1.0.1 (doi:10.5281/zenodo.24448101). Fitted to the MakeHuman body and simplified for this project; CC BY-SA 4.0.

## Source (not in the repository)

The source is the same Acu361 checkout the acupoints build uses (see ACUPOINTS.md for the fetch steps).

| Path | Bytes | SHA-256 |
|---|---:|---|
| `data/body/bone.glb` | 14,184,180 | `7b94242cace784d532741ad69eb13d585df41ad1ae936a65bf33d6d6af82077e` |

It comes from <https://github.com/Elwyn921/Acu361>, commit `f5cd195b03e65f3fb99c383fae91040ee964830c`.

## Rebuild

```
ACU361=<folder with data/> sh docs/human-form/acupoints-build/make.sh
ACU361=<folder with data/> sh docs/human-form/bones-build/make.sh [check.png]
```

- The bones build reuses the acupoints' mapping (`mapped.json` in the work folder), so run the acupoints build first. Give both the same `ACU_WORK` and, if set, the same `BODY_BIN`.
- It needs Python 3 with numpy, scipy, `fast_simplification` and matplotlib (matplotlib only for the image).
- It takes about 20 s, and the output is byte-identical from run to run.

The pose check is separate and slower, about 5 minutes (a minute to dump the cases, four to measure them). It needs Node 22 or later, Chrome and trimesh, but not the Acu361 folder:

```
node docs/human-form/bones-build/poses.mjs <cases dir>      # the page's drawn skin, placed bones and joints, per case
python3 -I docs/human-form/bones-build/poses.py docs/human-form/bones.json <cases dir>
node docs/human-form/bones-build/girdle.mjs                 # the shoulder's gates, under 30 s
```

## Format: "bell-bones 1"

```
{ "format": "bell-bones 1", "about", "licence",
  "body":    { "file": "body.bin", "vertices", "triangles", "tri_sha256_16" },      as in acupoints.json
  "sources": [ { "id", "title", "url", "licence", "used", ... } ],                   as in acupoints.json
  "quant":   { "lo": [x,y,z], "hi": [x,y,z] },                                        metres
  "bones":   [ { "name": "femur", "words": "femur, the thigh bone",
                 "at": { "L": { "joint": "upperleg01.L", "v": [first, count], "t": [first, count] }, "R": {...} } }   sided
               { "name": "skull", "words": "skull, without the lower jaw",
                 "at": { "M": { "joint": "head", "v": [...], "t": [...] } } }, ... ],                                    midline
  "positions": base64 of uint16 x,y,z per vertex, little-endian:   offset = lo + q/65535 * (hi - lo)
  "indices":   base64 of uint16 a,b,c per triangle, little-endian, counted from that bone's first vertex }
```

### Placing a vertex

A vertex is an **offset from its joint's rest head, in that joint's rest frame**. The rig's rest frames are world-aligned (+x the body's left, +y up, +z front), so the offset is simply `p − REST[joint]` at the default shape.

The reader places the vertex with the explorer's own form:

```
world = worldOf(joint, offset) = WP[joint] + qrot(WQ[joint], offset)
```

In the rest pose this is `REST[joint] + offset`. On the graphics card it is the skin's own skinning, with one joint at weight 1 and rest position `REST[joint] + offset`.

`REST` is the explorer's, which differs from `body.bin`'s in one place: `refitShoulders` moves each `upperarm01` head (and the shoulder helper's, which turns about it) out to `humeral_depth` inside the shoulder's skin. That depth (6 cm, where a humeral head's centre lies under the deltoid) is set in one place, `body-build/build.py`, and carried in `body.bin`'s header; the page, the bones build (`bones-build/rig.py`) and the skin's shoulder weights all read it, so the arm, the helper, the weights and the bones turn about one centre. `poses.py` checks that its `worldOf` matches the page's `tipOf` to 1e-6 m.

### Other blocks

- **`body`** names the body the skeleton was fitted to, by the same rule as `acupoints.json`:
  - `triangles` is `nbodytri`;
  - `tri_sha256_16` is the first 16 hex digits of the SHA-256 of the first `triangles` triangles, as little-endian uint16.

  A reader refuses a file whose `format`, `triangles` or hash differs.
- **`bones`** are in anatomical order, head to foot: head, neck, shoulder girdle and chest, arm and hand, lower back and pelvis, leg and foot. File order is any list's order.
- **`words`** is side-free plain English. A caption puts the side in front: "Left femur, the thigh bone."

### Names

A bone's id is `name`, plus `.L` or `.R` for a sided bone, as with acupoint places. Two rules make up a name:

- A number is glued on (`rib7`, `metatarsal2`, `T7`).
- A position word comes after a hyphen (`cuneiform-medial`, `finger2-distal`).

Hands and feet use one form: `finger1`–`finger5` (1 is the thumb) and `toe1`–`toe5` (1 is the big toe), each with `-proximal`, `-middle` and `-distal`. The thumb and the big toe have no `-middle`.

| Group | Names |
|---|---|
| Head and neck | `skull`, `mandible`, `hyoid`, `C1`–`C7` |
| Shoulder girdle and chest | `clavicle`, `scapula`, `sternum`, `rib1`–`rib12`, `T1`–`T12` |
| Arm and hand | `humerus`, `ulna`, `radius`; `scaphoid`, `lunate`, `triquetrum`, `pisiform`, `trapezium`, `trapezoid`, `capitate`, `hamate`; `metacarpal1`–`5`; `finger1-proximal` … `finger5-distal` |
| Lower back and pelvis | `L1`–`L5`, `hipbone`, `sacrum`, `coccyx` |
| Leg and foot | `femur`, `patella`, `tibia`, `fibula`; `talus`, `calcaneus`, `navicular`, `cuboid`, `cuneiform-medial`, `cuneiform-intermediate`, `cuneiform-lateral`; `metatarsal1`–`5`; `toe1-proximal` … `toe5-distal` |

The ids share the explorer's one id space (`selected=`, `zoom=`) with Zoom words, named places, acupoint places and meridian codes:

- Bone ids never meet an acupoint id (two capital letters and a number) or a meridian code.
- `sternum` and `sacrum` were also named places on the skin. The explorer renames those places `chest` and `low-back`.

### Which joint a bone moves with

| Bones | Joint |
|---|---|
| skull | `head` |
| mandible | `jaw` |
| hyoid | `neck02` |
| C1, C2 | `neck03` |
| C3–C5 | `neck02` |
| C6, C7 | `neck01` |
| T1–T8, ribs 1–8, sternum | `spine01` |
| T9–T12, ribs 9–12, L1 | `spine02` |
| L2, L3 | `spine03` |
| L4, L5 | `spine04` |
| hip bones, sacrum, coccyx | `root` |
| clavicle, scapula | `clavicle` |
| humerus | `upperarm01` |
| ulna | `lowerarm01` |
| radius | `lowerarm02` |
| carpals | `wrist` |
| metacarpals 2–5 | `metacarpal1`–`4` |
| thumb: metacarpal, proximal, distal | `finger1-1`, `finger1-2`, `finger1-3` |
| fingers 2–5: proximal, middle, distal | `fingerN-1`, `-2`, `-3` |
| femur, patella | `upperleg01` |
| tibia, fibula | `lowerleg01` |
| tarsals, metatarsals | `foot` |
| toe phalanges | `toeN-1`… |

How the table was decided:

- A vertebra moves with the spine or neck joint at the height of its centre.
- A rib moves with its own vertebra's joint.
- Anatomy and the rig count metacarpals differently. Anatomy's `metacarpal2` (the index finger's) moves with the rig's joint `metacarpal1`. These are two vocabularies, which is why the field is called `joint`.
- `clavicle.L` is both a bone id and a joint name. That is a coincidence of anatomy, not a link: joint names never appear in `selected=`.

## Method

1. **Choose the bones.** From `bone.glb` (246 meshes, 582,676 triangles) we drop the teeth, the ear ossicles, the sinuses, the nasal conchae and the foot's sesamoids. Pieces of one bone or one rigid unit are merged under one name:
   - the cranial and facial bones form `skull`;
   - the three parts of the sternum form `sternum`.
2. **Decimate.** Each bone is simplified in its own space by quadric decimation (`fast_simplification`).
   - Its triangle budget is proportional to its surface area to the power 0.75, with a 1.6× bonus for the skull, mandible and hip bones.
   - Every bone keeps at least 80 triangles.
   - In total, 504,848 triangles become 57,856.
3. **Fit the limbs by segment**, as the acupoints are fitted:
   - The fraction along the segment runs from Z-Anatomy's joint centres to the joints of `body.bin` (the upper arm's from the explorer's shoulder pivot).
   - The humerus's head is then sheared onto that pivot exactly (a sphere fitted to its top 3.5 cm; the shear fades to nothing at the elbow), so the arm turns about its own head.
   - The offset across the segment is carried in the segment's anatomical frame. The forearm's twist is blended from elbow to wrist.
   - The offset is scaled once per segment, by the ratio of our skin's cross-section radii to Z-Anatomy's.
4. **Fit the trunk, head and girdles by one thin-plate spline**, from 390 correspondences:
   - 386 are Acu361's trunk and head acupoints, in their positions and in ours, with the face registered to the face;
   - 4 are Z-Anatomy's hip and shoulder joint centres, matched to the explorer's pivots (`rig.py`), not `body.bin`'s joints.

   This is what makes the pelvis meet the femur and the shoulder blade meet the humerus.
5. **Assign joints**, as in the table above.
6. **Clearance at rest.**
   - The distance to the outer skin is measured, and it counts as outside only where the body's winding number agrees.
   - Vertices outside the skin, or less than 1.5 mm under it, are moved to 1.5 mm under the nearest skin point. This moved 1,815 of 29,159 vertices, in 98 bones.
   - Afterwards, every vertex is at least 0.9 mm inside.
7. **Store.** Each vertex is stored as its offset from its joint's rest head (the explorer's `REST`), quantised to uint16 over the offsets' box. The error is 0.005 mm at most.

### Clearance before step 6 (worst five, rest pose, default shape)

| Bone | Furthest outside | Where |
|---|---:|---|
| fibula.L / .R | 14.4 / 14.2 mm | the lateral malleolus (outer ankle bump) |
| humerus.R / .L | 11.4 / 11.3 mm | the epicondyles at the elbow |
| calcaneus.L | 8.7 mm | the back of the heel |

At these places real bone lies just under thin skin, and our body is slimmer than Z-Anatomy's.

## Checks

### The build

The build asserts that:

- every `joint` is a joint of `body.bin`;
- every `.L` bone lies on +x and every `.R` bone on −x;
- the names are exactly the 105 in the table, each once;
- indices stay inside their bone.

### The check image

`check.py` reads `bones.json` itself, so it also tests the format. It draws the skeleton inside a translucent body in eight views:

- front, side and back;
- the skull in the head, from the front and from the side;
- the back of the hand;
- the outside of the foot;
- the pelvis and spine from the side.

### In poses and body shapes

`poses.mjs` and `poses.py` measure how far any bone vertex lies outside the skin as the page draws it:

- the bones placed by the page itself, with its size rule (below);
- the skin with the shoulder's correctives on;
- in every labelled preset, at the ends of the body sliders (in Standing), and with the mouth open.

Outside is measured as in step 6, against the outer skin (`poses.py` finds it from `body.bin` alone, as the acupoints' mapper does, so the check needs no Acu361 folder).

**The size rule.** The page sizes each bone by its joint: a limb bone stretches along its joint, and a trunk, girdle or head bone scales as a whole, by the joint's length now over its length at the default body, where the bones were fitted. The length is the body sliders' part of the joint (the face, the face sliders and Head depth move the head's bones through the skin instead). Until this round the page divided by `body.bin`'s unmorphed base joints, so even the default body scaled its bones by noise in MakeHuman's joint lengths: the rib cage by 1.20, the skull by 0.79, the pelvis by 0.87, the shin by 1.09. The rib cage then came 3 cm through the chest in every pose (the "Before" column).

The results, as the furthest outside in mm (vertices outside, of 29,159):

| Case | Worst | Next | Round 34 (the pivot 3.4 cm off the head) | Before the size rule |
|---|---|---|---|---|
| Rest pose | scapula 4.1 (52) |  | scapula 5.3 (54) | rib7 32.0 (1,593) |
| Standing | humerus 5.9 (75) | metacarpal2 0.6 | humerus 2.4 (23) | rib7 32.1 (1,620) |
| Mouth open | humerus 5.9 (75) | metacarpal2 0.6 | humerus 2.4 (23) | rib7 32.1 (1,622) |
| Fist | humerus 5.9 (89) | metacarpal2 4.8 | metacarpal2 4.8 (38) | rib7 32.1 (1,621) |
| Seated | humerus 6.2 (127) | fibula 3.2 | humerus 4.5 (84) | rib7 29.7 (1,649) |
| Warrior-like | femur 7.8 (129) | fibula 3.4 | femur 7.8 (130) | rib7 31.1 (1,645) |
| Triangle-like | femur 8.8 (141) | rib7 4.7, fibula 4.2 | femur 8.8 (190) | rib7 39.7 (1,725) |
| Downward-dog-like | clavicle 7.1 (81) | scapula 2.8 | clavicle 12.2 (196) | rib7 30.7 (1,568) |
| Reaching up | clavicle 7.1 (60) | scapula 2.7 | clavicle 12.5 (120) | rib7 30.9 (1,489) |
| Supine | scapula 14.5 (313) | humerus 5.1 | scapula 22.0 (323) | rib7 32.1 (2,013) |
| Full lotus (Very flexible) | hipbone 12.7 (257) | humerus 7.6 | hipbone 12.7 (192) | rib7 30.9 (1,831) |
| Height shortest | humerus 5.3 (611) | femur 4.8 | femur 4.8 (510) | rib7 31.4 (2,061) |
| Height tallest | humerus 9.9 (436) | skull 7.5, toe3-distal 1.1 | humerus 10.2 (342) | rib7 36.6 (1,652) |
| Limbs shorter | humerus 4.5 (80) | tibia 0.9 | tibia 0.8 (33) | rib7 32.0 (1,579) |
| Limbs longer | humerus 9.3 (192) | fibula 1.3 | humerus 8.8 (164) | rib7 31.9 (1,738) |
| Body fat less | humerus 6.8 (236) | femur 5.4 | femur 5.3 (144) | rib7 34.9 (1,909) |
| Body fat more | humerus 4.2 (37) | metacarpal2 0.4 | metacarpal2 0.4 (7) | rib7 27.6 (1,342) |
| Musculature less | humerus 5.9 (112) | scapula 1.6 | humerus 3.2 (46) | rib7 29.9 (1,503) |
| Musculature more | rib7 10.5 (496) | patella 7.3 | rib7 10.6 (440) | rib7 46.7 (1,865) |
| Shoulders narrow | humerus 5.4 (66) | metacarpal2 0.6 | humerus 1.7 (20) | rib7 32.4 (1,629) |
| Shoulders broad | humerus 6.8 (155) | scapula 3.9 | humerus 3.8 (46) | rib7 31.9 (1,556) |
| Female end | sternum 13.1 (1,618) | radius 10.7, metatarsal1 10.1 | sternum 13.1 (1,561) | sternum 36.6 (2,814) |
| Male end | T3 11.5 (390) | femur 8.5, T4 8.3 | T3 11.4 (282) | rib7 45.1 (1,831) |
| Age 80 | mandible 14.7 (666) | fibula 7.3, humerus 7.2 | mandible 14.7 (558) | rib7 33.2 (1,928) |

What the table shows:

- **Standing, at the default body**: 75 points out, at most 5.9 mm: the humerus's greater tubercle, 2 cm lateral of the pivot, where the hanging arm's deltoid thins (the correctives, next, are to hold it). Before the one centre the humeral head sat 3.4 cm medial of the pivot, so the tubercle was buried (2.4 mm, at the elbow). In the bind pose the shoulder blade's edge comes 4 mm out, which the arm's hanging pose hides.
- **Arms raised** (Reaching up, Downward-dog-like, Supine): the collarbone and the shoulder blade come through by 0.3 to 1.5 cm, down from 1.2 to 2.2 cm once the head and the pivot are one point. The girdle still moves on the `clavicle` joint by a fixed rhythm, and the skin over the blade is weighted elsewhere (see the shoulder's gates, `girdle.mjs`).
- **Full lotus**: the hip bones come out at the sitting bones, where the seat sinks the skin by a centimetre or two (flesh is not simulated; see the page's "Where it breaks").
- **The body sliders**: the joints carry height, limbs, sex and age, so those ends now stay within about 1 cm, though the female end's thinner arms and feet still leave 1,561 points just out (radius and first metatarsal 1 cm). The female end's sternum (13 mm) and the male end's upper thoracic spine (11 mm) are the worst: the sex blend reshapes the chest more than its joints. Fat and muscle change the skin, not the joints, so no joint rule follows them (Musculature more: rib 7 at 10.6 mm).
- **Mouth open**: the mandible stays inside, and the drawn lower teeth keep their place against it: median 4.9 mm and at most 11.6 mm from the nearest mandible vertex, the same open as closed, since both move with `jaw`. The jaws themselves are toothless.
- Fold and Kneel are unlabelled presets, which a link does not select, so those two cases measure Standing; they are left out. This is a bug: `pose=fold` and `pose=kneel` fall back to Standing without saying so; a link should select every preset, or refuse in a sentence.

### The shoulder's gates

`girdle.mjs` sweeps both arms through four planes (out to the side, forward, in the shoulder blade's plane, and across the chest at shoulder height), aimed in the chest's frame through whatever the girdle does, on the drawn skin and the placed bones. Each frame reports the arm's elevation, the shoulder blade's upward rotation, the inferior angle's travel, the humeral head's distance from the glenoid, how far the girdle's bones come through the skin, one shoulder's volume change, the 99th-percentile stretch of the shoulder's skin edges, folded triangles, and the deltoid's depth over the humeral head. The gates, all failing at this round (the girdle rig and the correctives are the next work):

| Gate | Want | Now |
|---|---|---|
| humeral head to the rig's pivot | ≤ 5 mm | 34 mm |
| humeral head to the glenoid, range over all frames | ≤ 6 mm | 50 mm |
| glenohumeral : blade rhythm, arm 60° and up | 1.7 to 2.3 : 1 | up to 9 : 1 |
| blade upward rotation, arm at 170° to the side | ≥ 45° | 29° |
| inferior angle travel, out / up, arm at 170° | ≥ 70 / ≤ 25 mm | 39 / 46 mm |
| girdle bones through the skin | ≤ 1.5 mm | 53 mm |
| one shoulder's volume change | ≤ 0.15 L | 1.8 L |
| skin stretch, 99th percentile | ≤ 1.8× | 4.8× |
| folded triangles | 0 | 73 (across the chest) |
| deltoid depth over the head, of hanging | ≥ 0.7 | 0.2 (across the chest) |

## Limits

- **Size.** The bones follow the joints under every slider and pose and take their size from them (see the size rule above); fat and muscle, which move only the skin, do not change them.
- **Rigid bones.** Joints are not modelled. A bent knee or elbow can show small gaps or overlaps, and the spine moves in steps between its joints. The rib cage moves in two pieces: ribs 1–8 with the sternum, ribs 9–12 with T9–T12.
- **A different person's skeleton**, fitted by landmarks, so the proportions are approximate. Expect bone ends to be within about 1 cm of where our joints bend, with more error at the shoulder and pelvis, where the warp interpolates.
- **Simplified.** About 1 triangle in 9 is kept. Small processes, foramina and sutures are softened. The teeth and the ossicles are left out.
