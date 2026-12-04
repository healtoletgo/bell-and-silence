# Assets: the human body in the explorer

`body.b64.txt` (base64 of a 1,492,334-byte binary, because artifacts serve only text and known types), loaded by `explorer.html` by relative path and published beside it, is built from **MakeHuman**'s open assets. Credit: the MakeHuman team and community.

## Licence

The MakeHuman assets are released under **CC0 1.0** (public domain dedication). The repository's `LICENSE.md` says the base mesh and proxies, targets and modifiers, textures, clothes, poses and expressions are CC0, and the code is AGPL. No MakeHuman code was used or run. Every file used, except `modeling_modifiers.json` (read for reference only, covered by the same "targets and modifiers" clause), carries its own CC0 header (`# license CC0`, or `"license": "CC0"` in the rig files).

## Source

- Repository: <https://github.com/makehumancommunity/makehuman>
- Commit: `a8bc2d54ff0ac92e78ff71431b1023eda42bf482` (2024-06-26)
- Fetched as raw files from `https://raw.githubusercontent.com/makehumancommunity/makehuman/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/<path>`
- 86 files, 19.8 MB in all. Nothing else was downloaded.

| Path under `makehuman/` | Files | Bytes | Used for |
|---|---|---|---|
| `LICENSE.md`, `LICENSE.ASSETS.md` (repository root) | 2 | | licence check |
| `data/3dobjs/base.obj` | 1 | 1,749,303 | the mesh (skin only) |
| `data/rigs/default.mhskel` | 1 | 117,790 | skeleton (joints as vertex means) |
| `data/rigs/default_weights.mhw` | 1 | 897,521 | skin weights |
| `data/modifiers/modeling_modifiers.json` | 1 | 17,484 | reference: how MakeHuman blends macros |
| `data/targets/macrodetails/{african,asian,caucasian}-{female,male}-{young,old}.target` | 12 | 4,973,999 | ancestry, sex and age (averaged over the three ancestries) |
| `data/targets/macrodetails/universal-{female,male}-{young,old}-{min,average,max}muscle-{min,average,max}weight.target` | 36 | 5,454,064 | musculature and weight |
| `data/targets/macrodetails/height/*-averagemuscle-averageweight-{min,max}height.target` | 8 | 3,461,524 | height |
| `data/targets/macrodetails/proportions/*` | 8 | 2,130,155 | downloaded, not used |
| `data/targets/measure/measure-{waist,hips}-circ-incr`, `-shoulder-dist-{incr,decr}`, `-{upperarm,lowerarm}-length-{incr,decr}`, `-{upperleg,lowerleg}-height-{incr,decr}` | 12 | 925,481 | fat distribution, shoulders, limbs |
| `data/targets/stomach/stomach-pregnant-incr.target` | 1 | 12,939 | belly (scaled down, as fat distribution) |
| `data/targets/armslegs/{l,r}-upperleg-fat-incr.target` | 2 | 43,442 | hips and thighs |
| `data/targets/buttocks/buttocks-volume-incr.target` | 1 | 22,351 | hips and thighs |

## What was changed

All by scripts kept outside the download folder, reading the files as data:

- **Mesh.** Only the body (vertices 0 to 13,379, quads split into 26,756 triangles); helper geometry, eyes, teeth, tongue and eyelashes dropped. Positions are quantised to 16 bits over the bounding box (sub-0.1 mm steps).
- **Faceless head.** Seen from a centre inside the skull, the face's distance is averaged over direction, keeping a quarter of what stands out (a soft nose and brow) and none of what is sunk (eyes, mouth, nostrils). Ears and skull are unchanged. Sunk places are pushed just behind the new skin; the triangles that fold there (2,175, all in the face) are drawn last and kept out of the normals.
  Relief is kept only above the mouth (nose and brow), none at the lips. Inside the face every body shape's delta is replaced by the harmonic fill from the face's edge (a Laplace solve), blended out at the edge, so no slider brings a feature back. The `radial` block is a 0–255 weight: how far each face vertex's normal leans toward the skull centre's.
- **Quiet form.** The nipples (2 to 4.5 cm falloff around each breast apex, found from the original breast-bone weights) and the genital region (by position around the hip centre, front and underside) are smoothed by 60 Taubin iterations, applied to the base and to all 50 targets alike, so they stay smooth at every slider value. 370 vertices.
- **Skeleton.** 163 bones reduced to 92. Face, jaw, tongue, eye and breast bones, and the upper-arm and upper-leg twist bones, are merged into their parents; their weights are merged with them. Four weights per vertex at most, 8-bit.
- **Shapes.** The 50 combined morph vectors (36 macro corners, 8 height, 2 fat-distribution, 2 shoulder, 2 limb) are compressed together: an SVD over the half of the body with x ≥ 0 (the other half mirrored exactly), 24 components, 16-bit. The worst error at the extreme corners is 16.7 mm, and 99% of points are within 4.9 mm. The joints' movement under each vector is stored exactly (half-floats), since MakeHuman places each joint at the mean of some mesh points.
- **Proxy.** A 2,124-point clustered copy (4,347 triangles) of the mesh (2.8 cm cells), for framing, visibility and the Canvas 2D fallback.

## Format of the decoded body data

A 4-byte little-endian length, then a JSON header (names, shapes, types and offsets of each block, the bones and parents, the vector names and this source), then the blocks, each aligned to 4 bytes: `pos`, `tri`, `skin_i`, `skin_w`, `part`, `radial`, `mirror`, `half`, `basis`, `basis_scale`, `coef`, `joints`, `joint_deltas`, `proxy_v`, `proxy_t`.
