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

The pose check is separate and slower, about 4 minutes. It needs Node 22 or later, Chrome and trimesh:

```
node docs/human-form/bones-build/poses.mjs <cases dir>      # the page's own posed skin and joints, per case
ACU361=... python3 -I docs/human-form/bones-build/poses.py docs/human-form/bones.json <cases dir>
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

`REST` is the explorer's, which differs from `body.bin`'s in one place: `refitShoulders` moves each `upperarm01` head out to 4.5 cm inside the shoulder's skin. The build applies the same rule (`bones-build/rig.py`). `poses.py` checks that its `worldOf` matches the page's `tipOf` to 1e-6 m.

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
   - The fraction along the segment runs from Z-Anatomy's joint centres to the joints of `body.bin`.
   - The offset across the segment is carried in the segment's anatomical frame. The forearm's twist is blended from elbow to wrist.
   - The offset is scaled once per segment, by the ratio of our skin's cross-section radii to Z-Anatomy's.
4. **Fit the trunk, head and girdles by one thin-plate spline**, from 390 correspondences:
   - 386 are Acu361's trunk and head acupoints, in their positions and in ours, with the face registered to the face;
   - 4 are Z-Anatomy's hip and shoulder joint centres, matched to the rig's.

   This is what makes the pelvis meet the femur and the shoulder blade meet the humerus.
5. **Assign joints**, as in the table above.
6. **Clearance at rest.**
   - The distance to the outer skin is measured, and it counts as outside only where the body's winding number agrees.
   - Vertices outside the skin, or less than 1.5 mm under it, are moved to 1.5 mm under the nearest skin point. This moved 1,848 of 29,159 vertices, in 99 bones.
   - Afterwards, every vertex is at least 0.9 mm inside.
7. **Store.** Each vertex is stored as its offset from its joint's rest head (the explorer's `REST`), quantised to uint16 over the offsets' box. The error is 0.005 mm at most.

### Clearance before step 6 (worst five, rest pose, default shape)

| Bone | Furthest outside | Where |
|---|---:|---|
| fibula.L / .R | 14.4 / 14.2 mm | the lateral malleolus (outer ankle bump) |
| humerus.R / .L | 9.9 mm | the epicondyles at the elbow |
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

`poses.mjs` and `poses.py` measure how far any bone vertex lies outside the page's own skinned skin:

- in every preset;
- at the ends of the body sliders (in Standing);
- with the mouth open.

Outside is measured as in step 6. The results, as the furthest outside in mm (vertices outside, of 29,159):

| Case | Worst | Next |
|---|---|---|
| Rest pose | none (0) | |
| Standing, Mouth closed or Open, Shoulders at either end | metacarpal2 0.6–0.7 (8) | |
| Body fat more | metacarpal2 0.4 (7) | |
| Fist | metacarpal2 4.8 (22) | knuckles |
| Kneel | tibia.L 2.2 (34) | fibula.L 2.1 |
| Fold | clavicle 3.9 (61) | scapula 1.7 |
| Seated | trapezium.R 5.2 (111) | fibula 3.3 |
| Supine | scapula 13.9 (196) | |
| Downward-dog-like | scapula 14.6 (254) | clavicle 13.4 |
| Reaching up | scapula.L 22.8 (303) | clavicle.L 17.5 |
| Triangle-like | scapula.L 29.4 (307) | clavicle.L 18.0, femur.R 8.8 |
| Warrior-like | scapula 12.5 (320) | clavicle 8.3, femur.R 7.8 |
| Full lotus (Very flexible) | hipbone.L 18.4 (160) | hipbone.R 15.3 |
| Height shortest | fibula 31.5 (2,120) | patella 22.4 |
| Height tallest | mandible 22.5 (55) | skull 20.4 |
| Limbs shorter / longer | patella 6.1 (116) / tibia 2.9 (47) | |
| Body fat less | femur 5.4 (137) | humerus 3.2, sternum 3.0 |
| Musculature less / more | humerus 1.9 (36) / rib7 9.3 (416) | patella 7.2 |
| Female end / male end | sternum 49.8 (4,108) / mandible 16.9 (191) | ribs 1–2 36 / femur 8.5 |
| Age 80 | mandible 14.0 (763) | humerus 11.9 |

What the table shows:

- **Arms raised** (Reaching up, Triangle-like, Downward-dog-like, Supine): the shoulder blade and collarbone come through the skin by 1.5–3 cm. The girdle moves by the rig's fixed rhythm on the `clavicle` joint, while the skin of the back and the top of the shoulder is weighted elsewhere.
- **Full lotus**: the hip bones come out at the sitting bones, where the seat sinks the skin by a centimetre or two (flesh is not simulated; see the page's "Where it breaks").
- **The body sliders**: the bones keep the default skeleton's size. The female end's chest is shallower than the default skeleton's rib cage, the shortest body's shins are shorter than its tibia, and so on. A reader could scale each bone by its joint's length now ÷ at the default shape. `poses.py` measures two forms of that rule (`SCALE=1`, the whole bone; `SCALE=axis`, along the joint only), worst mm outside:

  | Case | As stored | Whole bone | Along the joint |
  |---|---:|---:|---:|
  | Height shortest | 31.5 | 0.6 | 7.8 |
  | Height tallest | 22.5 | 11.3 | 24.3 |
  | Limbs shorter | 6.1 | 0.6 | 1.1 |
  | Limbs longer | 2.9 | 8.6 | 1.7 |
  | Female end | 49.8 | 13.3 | 39.3 |
  | Male end | 16.9 | 11.4 | 8.5 |
  | Age 80 | 14.0 | 8.3 | 8.7 |
  | Body fat less, Musculature more | 5.4, 9.3 | 5.4, 10.2 | 5.4, 9.3 |

  Neither form wins everywhere. Along the joint suits the limbs; the whole bone suits the trunk and head, whose joints' lengths stand for the body's size. Fat and muscle change the skin, not the joints, so no joint rule helps them. This is the reader's choice; the file is the same either way.
- **Mouth open**: the mandible stays inside, and the drawn lower teeth keep their place against it: median 5.1 mm and at most 11.6 mm from the nearest mandible vertex, the same open as closed, since both move with `jaw`. The jaws themselves are toothless.

## Limits

- **Size.** The bones follow the joints under every slider and pose, but keep the default skeleton's size (see the table).
- **Rigid bones.** Joints are not modelled. A bent knee or elbow can show small gaps or overlaps, and the spine moves in steps between its joints. The rib cage moves in two pieces: ribs 1–8 with the sternum, ribs 9–12 with T9–T12.
- **A different person's skeleton**, fitted by landmarks, so the proportions are approximate. Expect bone ends to be within about 1 cm of where our joints bend, with more error at the shoulder and pelvis, where the warp interpolates.
- **Simplified.** About 1 triangle in 9 is kept. Small processes, foramina and sutures are softened. The teeth and the ossicles are left out.
