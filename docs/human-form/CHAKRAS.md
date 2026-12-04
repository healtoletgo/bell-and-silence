# Chakras on the explorer body

`chakras.json` holds 35 chakras at 45 places on the explorer's MakeHuman body (`body.bin`), where traditions place them. There are the **seven major chakras** of the modern system and 28 **minor** ones: classical tantric lotuses, the Theosophical minor centres, modern joint chakras, Earth Star and Soul Star, and the Tibetan channel-wheels. A *place* is a chakra on one side, as with acupoints: 10 chakras are two-sided, 3 are on one side only, and 22 are on the midline. The Daoist dantian were researched with them but are not chakras, so they are not in this file (see *Later: the dantian*).

**These are traditions, not anatomy.** No chakra has been found in the body. The overlay shows where each tradition says one is, and the traditions disagree, so it shows them side by side and names each one's source.

## Licence: CC BY-SA 4.0

The table, the choices and every sentence are this project's own. The places, though, are built from `acupoints.json`'s places and `bones.json`'s spine, and both of those are CC BY-SA 4.0. So `chakras.json` is released under **CC BY-SA 4.0** (<https://creativecommons.org/licenses/by-sa/4.0/>) too, and it keeps the same family as its siblings. On its own the table could have been CC BY. ShareAlike covers this data file and anything adapted from it. It does not reach the explorer's code, which only reads the file.

The page that shows the chakras should carry this credit:

> Chakras: where traditions place them, compiled for this project from the Ṣaṭ-cakra-nirūpaṇa (tr. Avalon, 1919), Satyananda (1984), Leadbeater (1927), Bailey (1953), Brennan (1987), Tibetan practice and modern energy healing; placed on this body from the acupoint and bone files; CC BY-SA 4.0.

## The traditions, and how established each is

| Source (`sources[].id`) | What it gives | How established |
|---|---|---|
| **Ṣaṭ-cakra-nirūpaṇa**, Pūrṇānanda, 1577, tr. Arthur Avalon (John Woodroffe), *The Serpent Power*, 1919 (`scn`) | The six centres inside the central channel of the spine, plus the thousand-petalled lotus above it. Gives their places, petal counts and colours. | Classical text, and the basis of almost every modern list. The texts are meant for visualisation, not as anatomy, and the seven became the dominant list only late; the older tantras have systems of 5, 6, 9, 12 or 21 (C. Wallis, "The Real Story on the Chakras", 2016). |
| Avalon's introduction to the same book (`scn`) | Lalanā (the palate, a red lotus of 12 petals), Manas (6 petals, above Ajna), Soma (16 petals, above Manas), and the eight-petalled heart lotus below Anāhata (from SCN v. 22). | Classical, from other tantras via Avalon. These are minor and little used in practice. |
| Swami Satyananda Saraswati, *Kundalini Tantra*, 1984 (`satyananda`) | Each chakra sits in the spine, with a trigger point (*kṣetram*) on the front of the body. Puts Bindu at the top back of the head and Lalanā at the soft palate. | A 20th-century Indian teaching that joins the texts to practice. It is the most usable scheme for front and back. |
| The rainbow colours (`rainbow`): colour healers of the 1920s–50s, Ken Dychtwald (*Bodymind*, 1977), Anodea Judith (*Wheels of Life*, 1987). History: Kurt Leland, *Rainbow Body*, 2016 | Red, orange, yellow, green, blue, indigo, violet, from the root up. | **Modern.** It is not in any classical text. Christopher Hills (*Nuclear Evolution*) is often credited, but Leland's history credits the colour healers and Dychtwald. |
| C. W. Leadbeater, *The Chakras*, 1927 (`leadbeater`) | The chakras as wheels at the surface of the body, each with a stalk to the spine. He puts the spleen chakra in place of the sacral. | Theosophy. His colours are not the rainbow ones; Wikipedia wrongly credits him with them. |
| Alice A. Bailey, *Esoteric Healing*, 1953 (`bailey`) | The **21 minor centres**: in front of the ears, above the breasts, where the collarbones meet, the palms, the soles, behind the eyes, at the gonads, near the liver, the stomach, the spleen (two, one over the other), behind the knees, near the thymus, and near the solar plexus. Also the **alta major** centre at the base of the skull. | Theosophy. |
| Barbara Brennan, *Hands of Light*, 1987 (`brennan`) | The same 21 minor chakras. | Modern energy healing. Her list matches Bailey's, almost certainly through Bailey or David Tansley (1972); whom she credits was not checked. |
| Modern energy healing (`newage`), e.g. Rosalyn Bruyère, *Wheels of Light*, 1989; Patricia Mercier, *The Chakra Bible*, 2007 | Joint chakras ("wherever bone meets bone"). Earth Star, 15–45 cm below the feet. Soul Star, 15–60 cm above the head. The higher heart (thymus) chakra. Their colours. | **Modern, with no single authority.** Distances and colours vary from book to book. The colours here (Earth Star brown, Soul Star white, higher heart turquoise) are the common ones, and they come from popular books and sites. |
| Tibetan practice (`tibetan`): the Six Yogas of Nāropa (Tsongkhapa, tr. Mullin, 2006); Lama Yeshe, *The Bliss of Inner Fire*, 1998 | Five channel-wheels (*khorlo*) on the central channel, just in front of the spine: crown (32 spokes), throat (16), heart (8), navel (64, four finger-widths below the navel) and secret place (32). Some lists add a sixth, between the brows. | Classical (Indian and Tibetan tantra), with real differences between lineages. The colours here follow the five Buddha families (white, red, blue, yellow, green). The inner-heat texts instead give white and red drops. |
| Daoist inner alchemy (not in the file): Lu K'uan Yu, *Taoist Yoga*, 1970; Yang Jwing-Ming, 1989 | The three *dantian*: lower (within the belly, behind CV6, above the perineum), middle (the chest, level with CV17) and upper (behind the brow). | Classical Daoist. **A dantian is not a chakra.** It belongs to a separate system, with no petals and no colours, and treating dantian as chakras is modern blending. |
| John R. Cross, *Acupuncture and the Chakra Energy System*, 2008 (`cross`) | A front acupoint (on the Conception vessel) and a back one (on the Governor vessel) for each major chakra. | Modern (1980s on). Hiroshi Motoyama, *Theories of the Chakras* (1981), related chakras to the meridians, but his point table was not found. |

### The chakras by tradition

- **Major: the seven** (`scn`, `satyananda`, `rainbow`, `cross`). Each one has its classical petal count. Placement and colour are given below, with the classical colour in brackets.
  - Root, Mūlādhāra: within, at the perineum. Red (crimson petals around a yellow square).
  - Sacral, Svādhiṣṭhāna: in the spine level with CV6. Orange (vermilion).
  - Solar plexus, Maṇipūra: in the spine level with CV12. Yellow (rain-cloud blue).
  - Heart, Anāhata: in the spine level with CV17. Green (red).
  - Throat, Viśuddha: in the neck spine level with GV14. Blue (smoky purple).
  - Third eye, Ājñā: within the head behind the brow. Indigo (white).
  - Crown, Sahasrāra: at GV20. Violet (white).
- **Classical tantric minor lotuses:**
  - Lalanā (the palate lotus), Manas (the mind lotus), Soma (the moon lotus) and Hṛt padma (the heart lotus) (`scn`);
  - Bindu at the top back of the head (`satyananda`).
  - Kāmeśvara, Nirvāṇa-kalā and the Guru lotus lie inside the crown in the texts, so they are not drawn as places of their own. A separate "Kameshvara chakra" appears only in popular lists.
- **Theosophical minor centres** (`bailey`, `brennan`):
  - palm, sole, back of the knee, ear, eye, breast, collarbones, liver, spleen, stomach, gonad, higher heart (the thymus centre, also `newage`);
  - alta major (`bailey`).
  - Bailey's centre "close to the solar plexus" is not placed: she gives no place apart from the Solar plexus chakra's.
  - Her two spleen centres, "one over the other", are one place.
- **Modern joint chakras** (`newage`): elbow, shoulder, hip. The knee is the back of the knee, shared with Bailey's list.
- **Beyond the body** (`newage`): Earth Star, 30 cm below the soles; Soul Star, 15 cm above the crown. The Stellar Gateway, further up, is not included.
- **Tibetan wheels** (`tibetan`): crown, throat, heart, navel and secret.

### Where chakras meet acupoints

`points` lists the acupoints a chakra is linked with. A chakra that sits on a point lists that point, and that link is exact. A major chakra within the body lists the acupoints in front of it and behind it, as Cross pairs them. These lie a few centimetres to 15 cm from the chakra, which is in the spine. They are near its front and back aspects (the two skin addresses its place is built between), but they are not the same places: the front aspect of the Heart is CV17 itself, and its back aspect is the skin level with CV17, 3 cm below GV10.

| Major chakra | Front | Back |
|---|---|---|
| Root | CV1 Huiyin | GV1 Changqiang |
| Sacral | CV6 Qihai | GV3 Yaoyangguan |
| Solar plexus | CV12 Zhongwan, CV14 Juque | GV6 Jizhong |
| Heart | CV17 Tanzhong | GV10 Lingtai |
| Throat | CV22 Tiantu | GV14 Dazhui |
| Third eye | Yintang (an extra point, not in the 361, so not in the file) | GV16 Fengfu |
| Crown | GV20 Baihui | |

Other points:

- **Minor chakras on a point:**
  - palm PC8 Laogong
  - sole KI1 Yongquan
  - back of the knee BL40
  - ear SI19
  - breast ST15
  - collarbones CV22
  - higher heart CV20
  - liver LR14 (right)
  - spleen LR13 (left)
  - stomach ST21 (left)
  - gonad ST29
  - alta major GV16 and GB20
  - Bindu GV19
  - elbow PC3
  - shoulder LI15
  - hip GB29
- **Chakras beyond or within the body:** Earth Star lists KI1, and Soul Star and the crown wheel list GV20.
- **The Tibetan wheels** list the Conception-vessel point in front of them.
- **The palm–PC8 and sole–KI1 links** are common in popular writing. No primary source for them was found.

## Rebuild

```sh
sh docs/human-form/chakras-build/make.sh [check.png]
```

- **Inputs.** The build reads the three files beside the page, `acupoints.json`, `bones.json` and `body.bin`. It changes none of them and downloads nothing.
- **Requirements.** It needs python3 with numpy and scipy, plus matplotlib for the image. It reuses the acupoints build's body reader and geometry (`acupoints-build/common.py`, `geom.py`, `render.py`).
- **Speed and output.** It takes about 3 seconds, or 12 with the image. Rebuilt from the same inputs, the file is byte-identical.
- **Rebuilding after a body change.** If `acupoints.json` or the body is rebuilt, rebuild this file too. The build asserts that its body hash equals `acupoints.json`'s.
- **Where things live.** `table.py` is the table: names, sources, colours, words, and the rule that places each chakra. `place.py` reads places, and `build.py` writes the file. `check.py` runs the checks below and draws the image.

## Format: "bell-chakras 1"

```text
format     "bell-chakras 1"
about, licence, sources[]{id, title, url?, licence?, used}       provenance, as in acupoints.json
body       {file, vertices, triangles, tri_sha256_16}            as in acupoints.json; the reader refuses another body
chakras[]  {id, name, romanized, script, group, sources[], colour, petals, points[], where, note,
            at: {M: place} | {L: place, R: place} | {L: place} | {R: place}}
address    {tri, b}                       a triangle of body.bin and three weights (the explorer's address)
         | "PC8.L"                        an acupoint place id: that place's address in acupoints.json
place      address                        on the skin
         | {between: [address, address], t}
                                          within the body: a fraction t of the way from the first address
                                          (the front aspect) to the second (the back aspect)
         | {from: place, offset}          `offset` metres from that place along its outward direction:
                                          beyond the body if positive, within it if negative
```

- **Version.** The number in `format` changes with any change a reader must know about. A reader refuses any other value.
- **Address.** Where a chakra sits on an acupoint, or a place is built from one, the address is that acupoint's place id, not a copy of its numbers. The chakra sits on the point by construction, and the reader resolves the id through `acupoints.json`. It must load that file, and it refuses this one if an id is missing there. Other addresses are `{tri, b}`, bound to the body in `body`.
- **id.** Lowercase ASCII, hyphenated: the tradition's own name where one is common (`muladhara` … `sahasrara`, `lalana`, `bindu`, `khorlo-heart`, where *khorlo* is the Tibetan for wheel and the English says which), or else the English name (`behind-knee`, `earth-star`). A place id adds the side as acupoints do, so `hand.L` is the body's left and `anahata` has no suffix. The ids share the explorer's one id space with Zoom words, landmarks, acupoint places, meridian codes and bones; none collide. Bailey's knee centre is `behind-knee` because `knee.L` is a landmark.
- **name.** The established name. Where the domain uses English it is English (`Heart`, `Palm`, `Earth Star`). Where it uses the tradition's word, so do we: `Manas`, `Soma`, `Lalanā`, `Hṛt padma`, and the English gloss is in `note`. **romanized** is the tradition's name in Latin letters: IAST for Sanskrit (`Anāhata`) and the common phonetic spelling for Tibetan (`chökyi khorlo`, not Wylie). **script** is the same name in its own script (`अनाहत`, `ཆོས་ཀྱི་འཁོར་ལོ`). Both are null for chakras with only an English name.
- **group.** Either `major` (the seven) or `minor` (all others), the domain's pair (Bailey's and Brennan's "major" and "minor"). It says how the overlay ranks a chakra, not how its own tradition ranks it: the Tibetan heart wheel is central in its tradition and `minor` here.
- **sources.** Ids from `sources[]`. One place named by several traditions is one record with several sources.
- **colour.** A colour word, or null where the tradition gives none. The words are red, orange, yellow, green, blue, indigo, violet, white, turquoise and brown. `table.py` checks them, and the file does not list them. The major seven carry the modern rainbow colours, and each `note` gives the classical colour. Hues are not in the data: the explorer turns each word into a hue.
- **petals.** The classical count of petals (Tibetan: spokes, which translations also call petals), or null.
- **points.** WHO acupoint codes from `acupoints.json`. A sided chakra names the place on its own side (`hand.L` names `PC8.L`). A midline chakra names every place of the point: the midline one, or both sides of a sided point (alta major names `GB20.L` and `GB20.R`).
- **where.** One plain sentence saying where it is. **note.** One or two plain sentences: what it is said to be, and anything to know about its source.
- **Depth** is read from the form, not stored:
  - an address is on the skin, on whichever face its `where` names;
  - `between` is within the body;
  - `from` is beyond the body if `offset` is positive and within it if negative.
  - `from` with `between` blends the two ends' outward directions, so `build.py` asserts the ends face the same way (Earth Star's two soles). Front and back ends would blend to nothing.
- **Aspects.** A place built `between` has a front and a back aspect on the skin, its two addresses (Brennan's word for a chakra's front and back). The acupoints a chakra names are a separate list (`points`).

Reading a place, as `chakras-build/place.py` does and the explorer should:

```text
p(address), n(address)             = the skinned point and the skin's outward direction there, as addrWorld
p({between: [A, B], t})            = p(A) + t (p(B) − p(A));   n = nrm(n(A) + n(B))
p({from: P, offset})               = p(P) + offset · n(P);     n = n(P)
```

All of these move with pose and with the body sliders.

## How the places were made

Every place is built from what is already fitted to this body. Nothing is fitted afresh.

1. **On a point.** A chakra that sits on an acupoint names that place's id, so it lies exactly on the point. Examples: Crown on GV20, the hands on PC8.
2. **Major chakras in the spine** (sacral, solar plexus, heart, throat). The front aspect is an acupoint place (CV6, CV12, CV17), or, for the throat, the skin straight in front of GV14. The back aspect is the skin straight behind it (or GV6, GV14). The chakra sits where the line between them crosses the spine's centre line, which is the centre of each vertebra in `bones.json`, interpolated. This puts each one in the spinal column, as the classical text has it, level with its front point.
3. **Root.** Halfway between CV1 (perineum) and GV1 (tip of the tailbone).
4. **Head.** The third eye lies 45% of the way back from the point between the brows, which is the midpoint of BL2.L and BL2.R snapped to the skin. Lalanā is 58% back at the height of the nose tip (GV25), just above the mouth's inside. Manas and Soma sit above the third eye in the same way. The eye centres sit 20% back from the skin over each eye (from the rig's eye bones).
5. **Tibetan wheels.** These sit within, at a set fraction of the way back, on the central channel just in front of the spine.
6. **Offsets.** Soul Star is 0.15 m from GV20. Earth Star is 0.30 m from the midpoint of the two KI1 places, along their blended outward direction (down from the soles). The crown wheel is −0.03 m from GV20, 3 cm into the head.

## Checks (`check.py`)

The body is checked at the default shape, at both ends of each of the eight body sliders, and at all of them small and all of them large: 19 shapes, 45 places each. All pass.

- **Within.** Every place within the body is inside the closed skin. This is tested by winding number, which holds where the face's body triangles leave the eye sockets open, unlike ray parity.
- **Beyond.** Every place beyond the body is outside it.
- **Sides.** Every place on the left has x > 0, every place on the right x < 0, and every midline place has |x| < 6 mm.
- **On the skin.** These places are acupoint places or addresses of body triangles. `build.py` asserts that, along with the body hash (equal to `acupoints.json`'s), the colour words, the sources and that every named point exists.
- **Distances.** `check.py` also prints how far each chakra lies from each acupoint it names: 0 for those on a point, 3–15 cm for the major chakras in the spine.

**Spacing of the major seven** (default shape; height in metres, gap to the one below, distance from the spine's centre line):

| | height | gap | off the spine |
|---|---:|---:|---:|
| Root | 0.821 | | 1 mm |
| Sacral | 0.982 | 0.161 | 0 |
| Solar plexus | 1.133 | 0.151 | 0 |
| Heart | 1.273 | 0.140 | 0 |
| Throat | 1.427 | 0.154 | 0 |
| Third eye | 1.583 | 0.155 | (head) |
| Crown | 1.677 | 0.094 | (skin) |

The six gaps up the spine are even to within ±1 cm (0.140–0.161 m). The crown is closer, because it sits on the top of the head rather than at the next step. Traditions anchor each chakra to a body landmark, not to an even spacing. On this body the landmarks happen to fall evenly.

## Known limits

- **These are traditions, and they disagree.** The overlay places each one as its sources describe, and it does not average them. Where a description is loose ("near the liver"), the place is the nearest acupoint that fits the words.
- **The major seven follow the modern system.** The solar plexus is above the navel and the sacral chakra is below it, as in Cross's pairs. The classical text puts Maṇipūra at the navel and Svādhiṣṭhāna at the root of the genitals, and each record's `note` says so.
- **Bailey places her major centres** at the back, "two inches away" from the spine. Leadbeater places his at the front surface. This file uses the classical *within the spine*, and gives each one's front and back aspects.
- **Spine places use the default body's vertebrae.** At other shapes the place keeps its fraction between its front and back skin, so a very large belly carries it a little forward of the spine (still inside the body).
- **The gonad centres are placed as for the ovaries** (ST29). The male gonads are outside the trunk.
- **Not medical advice.**

## Later: the dantian

The three Daoist dantian were researched with the chakras and placed by the same build rules. They are not chakras, so they are kept out of this file and out of the Chakras overlay. If they are wanted, they belong to the Meridians' own tradition, as a later design under that overlay. Their places, for that design:

- **Lower dantian** (xià dāntián, 下丹田): within, on the line from CV6 to the skin straight behind it, at the depth of CV1 (the perineum).
- **Middle dantian** (zhōng dāntián, 中丹田): within, 35% of the way back from CV17.
- **Upper dantian** (shàng dāntián, 上丹田): within, 30% of the way back from the point between the eyebrows.

## In the explorer: the design

This section is for the explorer's builder. It was reviewed by `orin` and revised as below, and is built (round 11, published as version 20); where the build departs from the review, the text says so. The explorer's current words are used: Palette (`palette()`, `M.light`), Colour, Layers, Overlays.

### The control

- **Chakras** is an overlay, a new word in `OVERLAYS` (`ov=chakras`). It sits beside Path, Landmarks, Field and Meridians and is independent of them, so Chakras and Meridians can both be on.
- **Groups.** When Chakras is on, its group (like Meridians' list) shows two switches, **Major** and **Minor**, each on or off. This is one form: a set of groups.
  - The overlay is on exactly when at least one group is on. Turning on Chakras turns on Major. Turning off the last group turns Chakras off, so there is one way to say "no chakras".
  - Link: `ov=chakras` means Major. `ov=chakras&chakras=major,minor` or `chakras=minor` name the set. An empty `chakras=` is ignored.
- **The list.** Under the switches, a list for selection, as for Meridians. Each row has a colour swatch (or the material's light), the name, and the romanized name, with one row per chakra of each group that is on, in file order. A two-sided chakra's row selects the nearer side, as `nearerPlace` does for a point.
- **Loading.** On first switch-on, the page loads `chakras.json` with `loadFitted('chakras.json', 'bell-chakras 1')`, and `acupoints.json` with it, because chakra addresses name acupoint places. It refuses, in a sentence, a different format, a different body, or an acupoint id that is missing.

### Drawing: glowing ink in its own colour

- **The mark.** A chakra is a mark of coloured ink with glow 1, in the core's words (*Uncoloured and coloured things*: glow and tint). Its fill is the **colour at full value**, and its halo is the **tint** (the colour at full value, a quarter of the way to white), so it reads as soft light with no hard edge and no dark centre. It is the same mark form as an acupoint dot (colour, radius, glow), at a different radius and glow, drawn by one function, `markAt`.
  - *As built, changed from the review:* the review lifted the fill to the tint. On the light skin at night the tint lost its hue, so the fill stays at full value and only the halo is the tint.
  - *Round 12 (Shawn: "burn brighter"):* the fill is the colour at full value out to the mark's radius, then the halo runs in its own hue and then its tint, out to 2.6 radii for a major chakra and 2.2 for a minor one. An uncoloured chakra by day keeps an ink fill and shows its glow by the palette's light round it, as the core says of any uncoloured glowing thing (dark light round it would be a shadow); by night its fill is the light.
- **By night.** The night palettes add their lights to the picture (screen), and a hue added over a light skin washes to white. So at night the chakras, the lines to their acupoints, and those acupoints' dots are drawn over the body on the interface canvas, as ink is, under the handles. By day they are drawn with the other lights. *As built, changed from the review*, which drew them with the other lights in every theme.
- **Colour.** A chakra's colour word becomes a hue in one table, `CHAKRA_HUE`, with one hue per word for Day and Night alike, because a coloured thing keeps its colour. A chakra with no colour glows in the material's light (`M.light`), as GV and CV lines do. (Optional, recommended: make this the one `HUE[word]` table and have each element name a colour word, so "red" is one hue everywhere; `ELEMENT_HUE`'s day and night pair would go.)
- **Within the body**, a chakra glows through the skin and is never covered as an opaque dot would be. Its strength comes from its aspects:
  - for a `between` place, from the more visible of its two aspects: full where that skin faces the viewer and is not hidden, at the style's see-through (`through`) where an arm or the body's far side is in the way;
  - for a `from` place with a negative offset (the crown wheel), from its one address.
- **On the skin** it has the same visibility as an acupoint dot. **Beyond the body** it is in the air, hidden only by the body in front of it.
- **Size rule.**
  - **Radius.** The radius is a size in the world, about 4.5 cm for a major chakra and 2.8 cm for a minor one, times `view.s`, clamped to 9–24 px (major) and 6–14 px (minor), so close up a mark stays light rather than a blot over the face.
  - **Fading.** A minor chakra fades in as its unclamped radius goes from 2 to 4 px (a figure about 140 px tall), as acupoint dots fade in by their meridian's spacing; at the full-body view it is always fully drawn. Major chakras always show.
  - **What it never changes.** The size rule never changes a chakra's place or colour.
  - **Strength.** Minor chakras draw at 0.8 of a major one's strength, coloured or not (round 12: at 0.6, and uncoloured at half that, they were all but invisible).
- **With Skin off** (round 12) the body is invisible and the chakras stay. A chakra within the body or in the air shows at full strength; one on the skin is fainter and smaller as the skin under it turns away from the viewer, the rule every overlay follows with Skin off.
- **Where traditions stack.** At the heart, two lights share a height: Anāhata in the spine and the Tibetan heart wheel in front of it, with Hṛt padma just below. The crown (Sahasrāra, the crown wheel, Soul Star) is the same. A selected chakra makes the others faint, as a selected meridian does: the selected one at full strength, the others at about a quarter.
- **No words or petals on the body.** Names appear only in the caption, as for acupoints. Drawing petals close up could be a later step of the size rule; it is not proposed here.

### With Meridians: where chakras and acupoints meet

With both overlays on:

- **Shared points.** An acupoint place that a visible chakra names (in `points`) takes that chakra's tint as its halo: the stepped glow round its dot is drawn in the chakra's hue, and the dot's ink stays the meridian's. On the skin, the dot then sits in the chakra's light: PC8 in the palm, GV20 at the crown.
  - When several chakras name one point (GV20: Crown, the crown wheel and Soul Star; KI1: the sole and Earth Star; CV22: the throat and the collarbones; GV16: the third eye and alta major), the halo takes the selected chakra's tint if one is selected. Otherwise it takes the highest-ranked visible one's: major before minor, then file order.
- **The selected chakra.** When a chakra is selected, a thin line of its light runs from it to each of its acupoints, such as the heart to CV17 and GV10. Only the selected one is drawn.
- **The selected acupoint.** When a chakra names the selected acupoint, the chakra's light lifts, as a selected thing does, and the caption adds the chakra.

### Selection

- **One table of places.** Chakra places join `PT` and `PTI`, as acupoint places do, each carrying its chakra record. `checkIds` adds a chakra set.
- **One verb, select.** A chakra place is selected from the list, by `selected=`, or by a tap. Its light lifts and glows in its own hue (core: *interaction states*), Zoom aims at it, and the list marks it.
- **One hit rule** for the whole table of places. A tap selects the nearest drawn place within 12 px (or within a chakra's radius, if larger). When places coincide there (a chakra on its acupoint, PC8.L and `hand.L`; or the stacked heart and crown lights), a repeated tap on the same spot steps through them, as a map steps through stacked pins.
- **Caption.** One form for every place, extending `placeCaption`: name, then the tradition's names in brackets, then the side part exactly where `placeCaption` puts it, then `where`, `note`, the sources and the acupoints.
  > Heart (Anāhata, अनाहत), within the chest. In the spine level with the middle of the chest, between the nipples. Air and love. Anahata means "unstruck": a sound not made by striking. The classical text gives it red petals. Sources: Ṣaṭ-cakra-nirūpaṇa; Satyananda; the rainbow colours; Cross. Acupoints: CV17 Tanzhong, GV10 Lingtai.

  > Palm, left palm. The centre of the palm. One of the 21 minor centres in Alice Bailey's list (1953), which Barbara Brennan's follows. … Sources: Bailey; Brennan. Acupoints: PC8 Laogong.

  Sources are given by short title, from the first words of each source's `title`.
- **Links.** `selected=anahata` and `zoom=hand.L`. A chakra id in the link fetches the file and resolves after it, as acupoint ids do. Selecting a chakra does not turn Chakras on, as with bones.
- **Credit and note.** With Chakras on, the note carries the credit line above. `OV_NOTE.chakras`:
  > Chakras: where traditions place them, on this body; not anatomy, not medical advice. Major: the seven, in the spine and head (their colours are a 20th-century convention). Minor: chakras from other traditions. Select one in the list, or tap its light.

### Motion

The explorer has no breath mover, so chakras are still. If one is added later (the ink language has *breath*), a chakra's glow may swell gently with it. Under reduced motion it stays still.

### Cost

There are 45 places. Each is read once per change of pose or body, two addresses for a place within, and cached as acupoint places are. They are projected as the view turns. Expect well under 0.5 ms, and measure it the way the Meridians overlay was measured.

### Prototype

A scratch prototype (not committed) drew the places with `glowAt` in their colour words' hues over a copy of the explorer:

- **Major seven.** They read clearly up the body by day and night, and the spine places show in the side view.
- **Stacking.** Shown at the chest, the stacking at the heart is what made the selection-fade rule above necessary.
- **The root.** From the front, the root is only seen through the skin (both its aspects face down), so it is faint in most styles.

### Language check

- **Words.**
  - **Chakras** (the domain's word): a new Overlay.
  - **Major and Minor:** its groups, the domain's pair (Bailey and Brennan: "major" and "minor" chakras or centres). Shawn's words were "main" and "secondary". "The seven main chakras" stays in prose only.
  - **New words in the data:**
    - `romanized`, `script`
    - `group`
    - `petals` (the domain's: the lotus's petals; Tibetan spokes are counted under it)
    - `colour`, `sources`, `points`, `where`, `note`
    - `between`, `t`
    - `from`, `offset` (graphics' ordinary "offset along the normal")
  - **Existing words, one meaning each:**
    - **select / selected:** one verb.
    - **place:** one side of a thing at an address.
    - **point:** an acupoint only.
    - **address:** {tri, b}, or an acupoint place id that stands for one.
    - **tint and glow:** the core's words.
    - **aspect:** a between-place's front or back address (Brennan's word).
    - **Zoom.**
  - **No word** for the line to a chakra's acupoints, or for within, beyond and on the skin. The line is light, drawn only when selected; depth is read from the form.
  - **Ledger.** The explorer's check line "fields, landmarks and the path are light" uses *light* loosely for marks. The core's word for a glowing mark is glowing ink, used here; the explorer's line should follow.
- **Kinds.**
  - **The chakra.** One new record kind. Its places join the one table of places and get every verb a place has: select, caption, zoom, link and tap, with tap stepping through places that coincide.
  - **The place.** It gains two forms, `between` and `from`/`offset`, both built from the existing address.
  - **The address.** It gains one spelling, the acupoint place id, which names an existing address and so is not a new kind.
  - **The group.** It can be switched and linked, but not selected or captioned. That is by design: it is a filter, like a layer.
- **Kernel.**
  - **Data.** `place := address | {between: [address, address], t} | {from: place, offset}`, with `address := {tri, b} | acupoint place id`.
  - **Drawing.** One mark (colour, radius, glow).
  - **Selection.** One table of places, one verb, one caption form, one hit rule.
- **Second paths closed.**
  - **Addresses on acupoints.** They are ids, not copies.
  - **Colour words.** They are checked in `table.py`, not listed in the file, and given hues once in the explorer.
  - **Depth.** It is derived, not stored.
  - **Off.** There is one way to say it.
  - **The dantian.** They are no longer filed as chakras.
- **Holes.**
  - Petals are data, not drawn.
  - The Yintang link is text only, because the point is not among the 361.
  - Bailey's solar-plexus minor centre is not placed.
  - The dantian wait for their own design.
