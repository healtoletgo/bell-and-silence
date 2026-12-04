# A real skeleton inside the explorer body

`bones.json` holds an adult human skeleton: 182 bones, 29,214 vertices and 57,950 triangles, about 0.7 MB.

- It is fitted inside the explorer's MakeHuman body (`body.bin`), in the rest pose at the default shape.
- Each bone is rigid and rides exactly one rig bone of `body.bin`. To pose it, move the bone with that rig bone's transform from rest.

## Licence: CC BY-SA 4.0

The bone meshes come from **Z-Anatomy** (CC BY-SA 4.0), which is based on **BodyParts3D**.

- BodyParts3D is © The Database Center for Life Science, under CC BY-SA 2.1 JP.
- We took them as packaged in **Acu361** v1.0.1 (`data/body/bone.glb`, CC BY-SA 4.0).

`bones.json` is an adaptation of those meshes, so it is released under **CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>). ShareAlike applies to this data file and anything adapted from it; it does not reach the explorer's code. A page that shows the bones should carry this credit:

> Skeleton: Z-Anatomy (CC BY-SA 4.0), based on BodyParts3D © The Database Center for Life Science (CC BY-SA 2.1 JP), via Acu361 v1.0.1 (doi:10.5281/zenodo.24448101). Fitted to the MakeHuman body and simplified for this project; CC BY-SA 4.0.

## Source (not in the repository)

The source mesh is the one the acupoints build already uses (see ACUPOINTS.md for the fetch steps):

| Path | Bytes | SHA-256 |
|---|---:|---|
| `data/body/bone.glb` | 14,184,180 | `7b94242cace784d532741ad69eb13d585df41ad1ae936a65bf33d6d6af82077e` |

It comes from <https://github.com/Elwyn921/Acu361>, commit `f5cd195b03e65f3fb99c383fae91040ee964830c`.

## Rebuild

1. Build the acupoints first, because the fit reuses their mapping (`mapped.json` in the work folder).
2. Then run:

```
ACU361=<folder with data/> sh docs/human-form/acupoints-build/make.sh
ACU361=<folder with data/> sh docs/human-form/bones-build/make.sh [check.png]
```

- Use the same `ACU_WORK` and `BODY_BIN` (if set) for both.
- The build needs Python 3 with numpy, scipy, `fast_simplification`, and matplotlib (for the check image).
- It takes about 20 s, and the output is byte-identical from run to run.

## Format: "bell-bones 1"

```
{ "format": "bell-bones 1", "about", "licence",
  "body":  { "file": "body.bin", "vertices", "triangles", "tri_sha256_16" },
  "quant": { "lo": [x,y,z], "hi": [x,y,z] },          metres, body space (+x the body's left, +y up, +z front)
  "bones": [ { "id": "femur.L", "rides": "upperleg01.L", "v": [first, count], "t": [first, count] }, ... ],
  "positions": base64 of uint16 x,y,z per vertex, little-endian;   position = lo + q/65535 * (hi - lo)
  "indices":   base64 of uint16 a,b,c per triangle, little-endian, counted from the bone's first vertex }
```

### The `body` block

`body` names the body the skeleton was fitted to, using the same rule as `acupoints.json`:

- `triangles` is `nbodytri`.
- `tri_sha256_16` is the first 16 hex digits of the SHA-256 of the body's first `triangles` triangles, as little-endian uint16.

A reader refuses a file whose `format`, `triangles` or hash differs from its body.

### Bone ids

Bone ids are plain anatomical English, with `.L` and `.R` for the body's left and right:

| Group | Ids |
|---|---|
| Skull and neck | `skull` (the cranium and facial bones as one piece), `mandible`, `hyoid` |
| Spine | `C1`–`C7`, `T1`–`T12`, `L1`–`L5`, `sacrum`, `coccyx` |
| Chest | `rib1.L`–`rib12.R`, `sternum` (manubrium, body and xiphoid as one piece) |
| Shoulder and pelvis | `clavicle`, `scapula`, `hipbone` |
| Arm | `humerus`, `radius`, `ulna` |
| Leg | `femur`, `patella`, `tibia`, `fibula` |
| Wrist | `scaphoid`, `lunate`, `triquetrum`, `pisiform`, `trapezium`, `trapezoid`, `capitate`, `hamate` |
| Hand | `metacarpal1`–`5` (1 is the thumb); `thumb-`, `index-`, `middle-`, `ring-`, `little-` with `-proximal`, `-middle` or `-distal` (the thumb has no middle) |
| Ankle and foot | `talus`, `calcaneus`, `navicular`, `cuboid`, `cuneiform-medial`, `-intermediate`, `-lateral`, `metatarsal1`–`5`, `sesamoids` (the big toe's pair) |
| Toes | `toe1`–`toe5` with `-proximal`, `-middle` or `-distal` (the big toe has no middle) |

### What each bone rides

`rides` is the rig bone in `body.bin` that carries the bone:

| Bones | Rig bone |
|---|---|
| skull | `head` |
| mandible | `jaw` |
| vertebrae and hyoid | the spine or neck bone at their height (`spine05`…`spine01`, `neck01`…`neck03`) |
| ribs and sternum | `spine01` (the chest, as one rigid cage) |
| hip bones, sacrum and coccyx | `root` |
| clavicle and scapula | `clavicle` |
| humerus | `upperarm01` |
| ulna and radius | `lowerarm01` and `lowerarm02` |
| carpals | `wrist` |
| metacarpals 2–5 | `metacarpal1`–`4` (the rig counts from the index finger) |
| thumb metacarpal and phalanges | `finger1-1`…`finger1-3` |
| finger phalanges | `fingerN-1`…`fingerN-3` |
| femur and patella | `upperleg01` |
| tibia and fibula | `lowerleg01` |
| tarsals, metatarsals and sesamoids | `foot` |
| toe phalanges | `toeN-1`… |

## Method

1. **Choose the bones.** We keep every bone of the adult skeleton. We drop the teeth, the ear ossicles, the sinuses and the nasal conchae: they are small, inside other bones, or not bone. Pieces that are one bone or one rigid unit are merged under one id: the cranial and facial bones form `skull`, and the three parts of the sternum form `sternum`.
2. **Decimate.** Each bone is simplified in its own space with quadric decimation (`fast_simplification`). Its triangle budget is proportional to its surface area to the power 0.75, with a 1.6× bonus for the skull, mandible and hip bones. Every bone keeps at least 80 triangles. Total: 505,428 triangles down to 57,950.
3. **Fit the limbs by segment**, in the same way as the acupoints:
   - Each vertex keeps its fraction along the segment, from joint centre to joint centre in Z-Anatomy to our rig's joints.
   - Its offset across the segment is carried into the segment's anatomical frame, with the forearm's twist blended from elbow to wrist.
   - The offset is scaled once per segment, by the ratio of our skin's to Z-Anatomy's cross-section radii.
4. **Fit the trunk, head and girdles by one smooth warp.** A thin-plate spline is fitted to two sets of correspondences:
   - Acu361's trunk and head acupoints, in their positions and in ours (386 skin correspondences, with the face registered to the face);
   - Z-Anatomy's hip and shoulder joint centres and our rig's hip and shoulder pivots.

   The pelvis therefore meets the femur and the shoulder blade meets the humerus.
5. **Assign rig bones**, as in the table above. Vertebrae go by the height of their centre.
6. **Clearance.** We measure the distance from each vertex to our outer skin, with the sign taken from the body's winding number.
   - Vertices outside the skin, or less than 1.5 mm under it, are moved to 1.5 mm under the nearest skin point.
   - This touched 1,846 of the 29,214 vertices, in 99 of the 182 bones.
   - Afterwards, every vertex is at least 0.9 mm inside.
7. **Quantise.** Positions are stored as uint16 over the skeleton's bounding box, with an error of 0.013 mm at most.

### Clearance before step 6 (worst five)

| Bone | Furthest outside | Where |
|---|---:|---|
| fibula.L / .R | 14.4 / 14.2 mm | the lateral malleolus (outer ankle bump) |
| humerus.L / .R | 9.9 mm | the epicondyles at the elbow |
| calcaneus.L | 8.7 mm | the back of the heel |

These are places where real bone lies just under thin skin and our body is slimmer than Z-Anatomy's. The pull-in flattens those few vertices against the skin.

## Checks

`check.py` draws the skeleton inside a translucent body:

- front, side and back views;
- the skull in the head, from the front and the side;
- the back of the left hand;
- the outside of the left foot;
- the pelvis and spine from the side.

It reads `bones.json` itself, so it also tests the format.

The build asserts the following:

- every `rides` names a rig bone of `body.bin`;
- every `.L` bone lies on +x and every `.R` bone on −x;
- ids are unique;
- indices stay inside their bone.

## Limits

- **Rest pose, default shape only.** The fit is to the default body. The skeleton does not follow the body-shape sliders, so a heavier or taller body will show the default skeleton inside it.
- **Rigid bones.** In a pose, bones move with their rig bone, and joints are not modelled. A bent knee or elbow can show small gaps or overlaps at the joint, and the flexible spine moves in steps between vertebrae. The rib cage moves as one piece with the chest.
- **A different person's skeleton**, fitted by landmarks, so proportions are approximate. Expect bone ends near joints to be within about 1 cm of where our body's joints bend, and expect more error at the shoulder and pelvis, where the warp interpolates.
- **Simplified.** About 1 triangle in 9 is kept. Small processes, foramina and sutures are softened. The teeth are left out (the jaws are toothless), and so are the ossicles.
