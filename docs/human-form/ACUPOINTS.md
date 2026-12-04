# Acupuncture points and meridians on the explorer body

`acupoints.json` holds the 361 WHO standard acupuncture points (670 places: 309 bilateral codes once per side, 52 on the midline) and the 14 meridians (the 12 regular meridians plus the Governor and Conception vessels), placed on the explorer's MakeHuman body (`body.bin`). It is a traditional map, not anatomy, and is drawn as such.

## Licence: CC BY-SA 4.0

`acupoints.json` is an adaptation of **Acu361**, whose data is CC BY-SA 4.0, so the file is released under **CC BY-SA 4.0** too (<https://creativecommons.org/licenses/by-sa/4.0/>). ShareAlike applies to this data file and anything adapted from it; it does not reach the explorer's code, which only reads it. The page that shows the points should carry the credit below.

> Acupuncture points: Acu361 (Zhang, Reese, He, Zhu; Purdue University, 2026, v1.0.1, doi:10.5281/zenodo.24448101), CC BY-SA 4.0, defined on Z-Anatomy (CC BY-SA 4.0) and BodyParts3D (DBCLS, CC BY-SA 2.1 JP). Re-placed on the MakeHuman body, with new location notes, for this project; CC BY-SA 4.0.

What was concluded, and why:

- **Codes, meridian membership and order, pinyin and Chinese names** are facts and in any case come from a CC BY-SA source: included.
- **Positions**: Acu361's coordinates (a panel's consensus on another body) are its creative contribution; we adapt them under its licence, hence BY-SA for the file.
- **English point names**: left out. The WHO 2008 English names are not openly licensed, and no openly licensed list was found (Wikidata has no acupoint items). Meridian English names come from Acu361.
- **Location notes**: the WHO location wording is not reproduced. Each point's `note` was written new for this project, in plain words. They are short orientation aids, not the standard's definitions.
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

It needs python3 with numpy and scipy (matplotlib for the optional check image), reads the downloads only as data, and takes about 35 seconds. It writes `acupoints.json` and prints the spot-check table. Rebuilt from the same inputs, the file is byte-identical.

## Format

One JSON object (`format: "bell-acupoints 1"`), about 229 KB:

- `body`: the mesh the addresses refer to (`body.bin`: vertex and triangle counts and a hash of the triangle list). If the mesh topology changes, rebuild.
- `points[]`: `code` (WHO, e.g. `LI4`; the liver is `LR`, not `LV`), `meridian`, `side` (`L` the body's left, `R`, or `M` midline), `pinyin`, `zh`, `region` (the `body.bin` part it lies on), `at`, `note`, `source`.
- `at` is the explorer's own address form, `{tri, b}`: a triangle of `body.bin` and three barycentric weights, so a point moves with pose and with the body sliders.
- `meridians[]`: `code`, `name`, `name_full`, `zh`, `channel` (e.g. hand taiyin), `polarity` (yin or yang), `element` (none for GV and CV), `colour` (a suggestion for the ink, by element), `points` (codes in order), `paths[]`.
- `paths[]`: one per side and per stretch of the line: `side`, `codes` (the points it passes through, in order, as Acu361 draws them, including its waypoints), and `path`, a list of addresses about 2.5 cm apart that follow the skin. Internal courses are not drawn (none in the source).
- `sources[]` and `licence`.

Counts per meridian (codes; bilateral ones appear twice in `points`): LU 11, LI 20, ST 45, SP 21, HT 9, SI 19, BL 67, KI 27, PC 9, TE 23, GB 44, LR 14, GV 28, CV 24: 361 codes, 670 points, 1,653 path samples.

## How the points were placed

Acu361's points sit on a different body (Z-Anatomy, standing in the anatomical position, palms forward) from ours (MakeHuman, A-pose, forearms reaching forward), so each point is carried across by body segment, then pinned to our skin:

1. **Joints on both bodies.** On Z-Anatomy, joint centres are taken from its bone layer (humeral head, distal humerus, carpus, every metacarpal and phalanx end, femoral head, knee, talus, metatarsal and toe phalanx ends, C7, atlas). On ours, the `body.bin` skeleton gives the same joints.
2. **Segment of each point**, from Acu361's `nearest_bone`: upper arm, forearm, hand, each finger and thumb bone, thigh, shank, foot, each toe bone, trunk or head. A few are set by rule (inner thigh and gluteal-fold points below the hip joint go to the thigh; HT1 to the upper arm; ST10 to the neck).
3. **Limb segments.** A point is written as a fraction along the segment's axis plus an offset across it, in an anatomical frame on each body (front of the limb, palm or sole), with the forearm's twist blended from the elbow to the palm. The offset is scaled by the ratio of the two bodies' cross-sections there (measured by rays from the axis to the skin, or by knuckle spans for the hand and foot), and rebuilt on our segment.
4. **Trunk and head.** Height is mapped piecewise between hip joints and C7 (trunk) and between C7, the atlas and the top of the head (head). Width and front/back depth are scaled by the two bodies' sections at that height.
5. **Onto the skin.** The rebuilt point is moved to the nearest skin of that region of our mesh (by `body.bin` part) whose surface faces the same way; midline points are held on the midline. The result is stored as triangle plus weights. Median move 2.5 mm; 95% under 14 mm; the largest (shoulder-top points GB21 and SI15, ~3–4 cm) because our A-pose shoulder sits lower than the anatomical one.
6. **Meridian lines.** For each stretch of a meridian, the shortest path over our skin between consecutive points (and Acu361's waypoints), smoothed on the surface and resampled every 2.5 cm.

## Checks

`spot.py` checks 20 well-known points against their standard rules (fraction along the bone in cun, which face of the limb, height against landmarks): LI4, ST36, SP6, PC6, LR3, GB20, GV20, CV6, CV17, KI1, LU7, HT7, BL40, GB34, TE5, SI3, ST25, BL23, GV14, LI11. All 20 agree with the rule as Acu361 places it.

## Known limits

- **One reference body, re-placed.** Positions are a panel's consensus on one male body, carried to ours by proportion. Expect errors of about 1 cm on the limbs and trunk, more where the bodies' poses differ most (shoulder top, armpit, thumb web, groin).
- **The face is featureless** on our body (no eyes, lips or nostrils), so points such as BL1, ST1, GV26, CV24 or LI20 sit where those features would be, by proportion.
- **Acu361's own choices carry over**: the inner Bladder line on the back sits about 3.1 cm from the midline (the standard 1.5 cun is often drawn wider), and LI4 is on the radial edge of the web between thumb and index.
- **Meridian lines are drawn between points over the skin** and are illustrative; channels inside the body, branches and crossings (for example LI at the philtrum) are not drawn.
- Not medical advice; Acu361 says the same of itself.
