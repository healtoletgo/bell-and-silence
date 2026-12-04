# Acupuncture points and meridians on the explorer body

`acupoints.json` holds the 361 WHO standard acupuncture points, at 670 places (a *place* is a point on one side: 309 two-sided points have two places each, 52 midline points have one) and the 14 meridians (the 12 regular meridians plus the Governor and Conception vessels), placed on the explorer's MakeHuman body (`body.bin`). It is a traditional map, not anatomy, and is drawn as such.

## Licence: CC BY-SA 4.0

`acupoints.json` is an adaptation of **Acu361**, whose data is CC BY-SA 4.0, so the file is released under **CC BY-SA 4.0** too (<https://creativecommons.org/licenses/by-sa/4.0/>). ShareAlike applies to this data file and anything adapted from it; it does not reach the explorer's code, which only reads it. The page that shows the points should carry the credit below.

> Acupuncture points: Acu361 (Zhang, Reese, He, Zhu; Purdue University, 2026, v1.0.1, doi:10.5281/zenodo.24448101), CC BY-SA 4.0, defined on Z-Anatomy (CC BY-SA 4.0) and BodyParts3D (DBCLS, CC BY-SA 2.1 JP). Re-placed on the MakeHuman body, with new location sentences, for this project; CC BY-SA 4.0.

What was concluded, and why:

- **Codes, meridian membership and order, pinyin and Chinese names** are facts and in any case come from a CC BY-SA source: included.
- **Positions**: Acu361's coordinates (a panel's consensus on another body) are its creative contribution; we adapt them under its licence, hence BY-SA for the file.
- **English point names**: left out. The WHO 2008 English names are not openly licensed, and no openly licensed list was found (Wikidata has no acupoint items). Meridian English names come from Acu361.
- **Location sentences**: the WHO location wording is not reproduced. Each point's `where` was written new for this project, in plain words. They are short orientation aids, not the standard's definitions.
- **Yintang and other extra points**: not in the WHO 361 set or in Acu361, so not included.

## Source (not in the repository)

The source data is not copied into the repository; only the derived file is. To rebuild:

- Repository: <https://github.com/Elwyn921/Acu361>, commit `f5cd195b03e65f3fb99c383fae91040ee964830c` (v1.0.1)
- Fetch as raw files from `https://raw.githubusercontent.com/Elwyn921/Acu361/f5cd195b03e65f3fb99c383fae91040ee964830c/<path>` into one folder, keeping the paths:

| Path | Bytes | SHA-256 (from its manifest) | Used for |
|---|---:|---|---|
| `data/points.json` | 149,742 | `245ea3b2…64985` | codes, names, positions, nearest bone |
| `data/meridians.json` | 295,985 | `fcf108aa…6bb25` | segment order and waypoints of each meridian line |
| `data/body/skin.glb` | 1,290,124 | `80957317…e8517` | their skin: surface normals and cross-sections |
| `data/body/bone.glb` | 14,184,180 | `7b94242c…82077e` | their skeleton: joint centres for registration |
| `LICENSE`, `ATTRIBUTIONS.md`, `README.md`, `data/manifest.json` | | | licence and credits |

`data/rulers.json`, `data/points.csv` and the schemas were read for reference. Then:

```sh
ACU361=/path/to/that/folder sh docs/human-form/acupoints-build/make.sh [check.png]
```

`BODY_BIN=<file>` builds against another copy of `body.bin` (the default is the one beside this page). Build against the committed body (`git show HEAD:docs/human-form/body.b64.txt | base64 -d > <file>`): the addresses are bound to its body triangles, and the places are fitted to its face. The build reads `bell-human-body 2` and places everything on the body as the explorer shows it with the face on (Face, default shape, face sliders at 0).

It needs python3 with numpy and scipy (matplotlib for the optional check image), reads the downloads only as data, and takes about 35 seconds. It writes `acupoints.json` and prints the spot-check table. The build asserts that every address lies on the body triangles, that every `.L` place is on the body's left and every `.R` place on its right (midline places on the midline), that every place a path names is one of its samples, and that there are 361 points and 670 places. Rebuilt from the same inputs, the file is byte-identical.

## Format

One JSON object, about 151 KB:

```text
format     "bell-acupoints 2"
about, licence, sources[]        provenance; they travel with the file (CC BY-SA)
body       {file, vertices, triangles, tri_sha256_16}
meridians[]{code, name, pinyin, zh, channel, polarity, element,
            points[]{code, pinyin, zh, where, at: {L, R} | {M}},
            paths[]{through: [place id], at: [address]}}
```

- **Version.** The number in `format` changes with any change a reader must know about. A reader refuses any other value.
- **Address.** `{tri, b}`, the explorer's own address form: a triangle of `body.bin` and its three barycentric weights, so a place moves with pose and with the body sliders.
- **Body.** `triangles` is `body.bin`'s count of body triangles (header `nbodytri`; the face helper triangles after them are not counted), and `tri_sha256_16` is the first 16 hex digits of the SHA-256 of those triangles' vertex indices as little-endian uint16. A reader refuses the file if either differs: the addresses belong to that mesh. If the body triangles change, rebuild.
- **Place id.** A point's `code` plus a side suffix, in the explorer's spelling: `LI4.L` (the body's left), `LI4.R`, or the bare code for a midline point, `GV20`. `at` maps the side (`L`, `R`, or `M` for midline) to the place's address; the id is derived from it, not stored.
- **Point.** `code` is the WHO code (e.g. `LI4`; the liver is `LR`, not `LV`). `pinyin` and `zh` are its names. `where` is one plain-words sentence saying where it is. Points are listed in their meridian, in WHO order: membership is the nesting.
- **Meridian.** `code`, `name` (English), `pinyin`, `zh`; `channel` the limb and six-channel name (e.g. `hand taiyin`), null for GV and CV; `polarity` yin or yang; `element`, null for GV and CV.
- **Path.** One stretch of a meridian's line, on one side: `through` lists the place ids it passes, in order (GB's trunk stretch passes `ST12.L`/`ST12.R`, a place of another meridian), and `at` is its list of addresses, about 2.5 cm apart, following the skin. Each place in `through` is exactly one of the samples in `at`. Internal courses are not drawn (none in the source). The Large Intestine line crosses at the philtrum, as traditionally drawn: the left arm's line ends at `LI20.R` and the right arm's at `LI20.L`, while `LI20.L` itself is always the place on the body's left.

Colour is not in the data: the ink's colour belongs with the explorer's themes (element can pick the hue, polarity the shade).

Points per meridian: LU 11, LI 20, ST 45, SP 21, HT 9, SI 19, BL 67, KI 27, PC 9, TE 23, GB 44, LR 14, GV 28, CV 24: 361 points, 670 places, 1,662 path samples.

## How the points were placed

Acu361's points sit on a different body (Z-Anatomy, standing in the anatomical position, palms forward) from ours (MakeHuman, A-pose, forearms reaching forward), so each place is carried across by body segment, then pinned to our skin:

1. **Joints on both bodies.** On Z-Anatomy, joint centres are taken from its bone layer (humeral head, distal humerus, carpus, every metacarpal and phalanx end, femoral head, knee, talus, metatarsal and toe phalanx ends, C7, atlas). On ours, the `body.bin` skeleton gives the same joints.
2. **Segment of each place**, from Acu361's `nearest_bone`: upper arm, forearm, hand, each finger and thumb bone, thigh, shank, foot, each toe bone, trunk or head. A few are set by rule (inner thigh and gluteal-fold points below the hip joint go to the thigh; HT1 to the upper arm; ST10 to the neck).
3. **Limb segments.** A place is written as a fraction along the segment's axis plus an offset across it, in an anatomical frame on each body (front of the limb, palm or sole), with the forearm's twist blended from the elbow to the palm. The offset is scaled by the ratio of the two bodies' cross-sections there (measured by rays from the axis to the skin, or by knuckle spans for the hand and foot), and rebuilt on our segment.
4. **Trunk and head.** Height is mapped piecewise between hip joints and C7 (trunk) and between C7, the atlas and the top of the head (head). Width and front/back depth are scaled by the two bodies' sections at that height.
5. **Onto the skin.** The rebuilt place is moved to the nearest outer skin of that region of our mesh (by `body.bin` part) whose surface faces the same way. With the face on, the mouth's inside, the nostrils and the lid pockets are body triangles too, so they are excluded: a face triangle counts as outer skin only if a short ray along its normal leaves the body, it is not the mouth's inside (`feat` kind 4), and it belongs to the one connected outer skin; midline places are held on the midline. The result is stored as triangle plus weights. Median move 2.5 mm; 95% under 14 mm; the largest (shoulder-top points GB21 and SI15, ~3–4 cm) because our A-pose shoulder sits lower than the anatomical one.
6. **The face, registered to its features.** Acu361's skin has no usable eye or mouth openings, so on its side the face's landmarks are its own feature-defined places. On ours they are the face's features: inner and outer eye corners, lower lid, brows and nostril wings from `body.bin`'s feature strokes, pupils from the eye bones, and nose tip, philtrum, upper lip and the groove below the lower lip from the midline profile. A face cun is ST8 to ST8 / 9 (12.3 mm).
   - **Placed by their rule from our features:** BL1, BL2, TE23, GB14, GB1, ST1, ST2, ST3, SI18, LI20, ST4, GV25, GV26, GV27, CV24.
   - **Placed from a neighbour that is already right:** ST5 and ST6 from ST7, and SI17 and TE17 from SI19. Their sideways and depth offsets come from Acu361, scaled by the two faces' cun; their height is the same fraction of the way to mouth level.
   - **Held where the body mapping put them:** the hairline, ear and temple places.
   - **Everything else on the head** follows by a smooth (Gaussian, 1.5 cm) warp of these anchors' moves, then is snapped back to the outer skin. Most of the head (scalp, back, neck) does not move.
7. **Meridian lines.** For each stretch of a meridian, the shortest path over our skin between consecutive places (and Acu361's waypoints, which are not named in the file), smoothed on the surface and resampled every 2.5 cm. They run over the outer skin only.

## Checks

`spot.py` checks 20 well-known points against their standard rules (fraction along the bone in cun, which face of the limb, height against landmarks): LI4, ST36, SP6, PC6, LR3, GB20, GV20, CV6, CV17, KI1, LU7, HT7, BL40, GB34, TE5, SI3, ST25, BL23, GV14, LI11. On the face, against our face's own features: BL1 (1.7 mm from the inner eye corner), ST1 and ST2 (straight below the pupil), LI20 (beside the middle of the nostril wing, on the body's own side), GV26 (a third of the way down the philtrum), CV24 (in the groove below the lip), GB1 (0.5 cun outside the outer eye corner), SI19, TE21 and GB2 (stacked in front of the ear), ST7 (in front of SI19) and ST6 (on the jaw muscle). All 30 pass. `check_head.py` draws the head close up with the face on.

## Known limits

- **One reference body, re-placed.** Positions are a panel's consensus on one male body, carried to ours by proportion. Expect errors of about 1 cm on the limbs and trunk, more where the bodies' poses differ most (shoulder top, armpit, thumb web, groin).
- **The face is fitted to the face on.** With Faceless chosen, face places stay on the same triangles, which lie where the features would be. If the face's shape changes (`body.bin` rebuilt), rebuild this file. The face sliders (eye size, nose and so on) move places with the skin but don't refit them to the features.
- **Acu361's own choices carry over**: the inner Bladder line on the back sits about 3.1 cm from the midline (the standard 1.5 cun is often drawn wider), and LI4 is on the radial edge of the web between thumb and index.
- **Meridian lines are drawn between points over the skin** and are illustrative; channels inside the body and branches are not drawn.
- Not medical advice; Acu361 says the same of itself.
