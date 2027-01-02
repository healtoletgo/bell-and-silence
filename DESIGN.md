# Bell & Silence: design

How to read this file: the sections are decisions in the order they were made, and a later one
overrides an earlier. These describe the app as it is now: **The UI's grammar**, **When something
goes wrong**, **Sky: the look**, **The style guide**, **Scales and colour jobs** and **Built-in, draft,
yours**. The rest is history, kept for its reasons.

A single-page browser instrument (a claude.ai artifact) implementing the UMAR spec's
Phases 1–2 and part of 3: modal renderer, eight presets, shaping controls, modal
editor, spectrum/decay/waveform views, A/B, seeded variations, WAV + JSON export.
Recording analysis (Phase 4) and AudioWorklet (Phase 5) are out of scope.

## Kinds

- **Bell**: one resonating instrument. Its JSON shape is the spec's `AcousticResponse` (§7);
  "bell" is the only word for it in the code and the UI. Immutable: every edit makes a new bell.
  `semantics` is impulse-response (procedural) or strike-response (a recorded strike).
- **Mode**: one resonance, with a stable `id`. A **group** is the set of modes that share
  `metadata.groupId` (a single mode is a group of one). A group's **primary** member is its
  strongest one. Groups are not stored on their own (spec §11).
- **Mallet**: how the bell is hit (spec `StrikeDescription`): strength in dB, contact duration,
  pulse exponent p in sin^p (p=1 half-sine, p=2 raised cosine: one form, not two shapes).
  Present only when the bell is impulse-response. A strike-response bell has `mallet: null`,
  so there is no field a mallet could be applied twice through.
- **Shaping**: a flat record of control values. Compile reads it as an ordered list of steps,
  each a function from modes to modes (the order is given below, in one place).
- **Patch**: `{bell, shaping, mallet}`. The only thing that is saved, loaded, exported,
  imported, compared and listed. The library's built-in section and A and B all hold patches;
  a JSON file is one patch.
- **Plan**: `compile(patch, sampleRate, audition) → plan`: flat Float64 arrays (pole, gain per
  channel), the excitation pulse, residual, length and warnings. The renderer sees only plans.
- **Audition**: what you hear without changing the patch: a set of muted mode ids, a set of
  soloed mode ids, and a set of ablations (splitting, upper, residual, room, excitation,
  stereo). Ids that leave the bell are pruned from it. It is never saved, and export ignores it.

## Verbs

| Verb | Takes, gives | Where |
|---|---|---|
| shape (any control), reset shaping, vary, edit/add/delete/duplicate/split mode | patch → patch | active slot |
| copy A→B, load from library, import | patch → slot | slot |
| mute, solo, ablate | audition → audition | active slot |
| strike, stop | patch → sound | effect |
| save, export (.zip of .wav + .json; the viewer won't save a bare .wav) | patch → file/library | effect |

## Compile order (fixed, spec §14.2)

irregularity (seeded, per group, cents) → pitch (retune | constant-Q | temporal) →
beat rate (scale offsets about group centre) → tilt dB/oct, richness (dB compression
toward strongest), beat depth (dB on non-primary group members) → sustain ×,
damping slope (T60 × (f/anchor)^-k) → mallet (pulse; strike-response bells play s₀ = 1) →
width (mid/side on channel coefficients) → drop modes ≥ 0.45·fs and report.

## Renderer

Recursive complex oscillator per mode, shared state across channels, excitation
injected into the real part, output Re(c·s). Strike-response: s₀ = 1, no injection.
Reference renderer kept for tests. Runs in a blob Worker; playback via
AudioBufferSourceNode → room (ConvolverNode, procedural IR, dry/wet) → master gain.

## Language check

- Words: bell, mode, group, primary, mallet, shaping, patch, plan, audition. "Strike" is only
  a verb (and the spec's term strike-response). "Preset" is not used: built-in patches are patches.
  No word registry exists yet; this file starts one.
- Kinds: every transform is patch → patch; effects never change a patch. Groups get no verbs
  of their own in v1 (split makes one; beat rate and depth act on all groups at once).
- Kernel: compile(patch) → plan; render(plan) → PCM. Every control is a pure function
  in compile; every view reads either the plan or the rendered PCM.
- Second paths: mute/solo/ablate live in audition, never in the patch.
  Mallet contact is the only spectral effect of a strike; no separate brightness filter.
- Holes: groups can't be edited as a unit in v1 (only via beat rate/depth); strike
  position, rebounds, trajectories not modelled.

---

# v2 — bell characteristics and the strike pad

## Characteristics

Shaping becomes a record of **characteristics**: words a bell maker or listener uses.
`null` always means "as the bell is built" (one spelling for every word). Characteristics with a
natural absolute value are stored as **targets** ("this bell rings 20 s"); the rest are relative.
Baselines are measured once from the bell's own modes, and each compile step is a pure function
of (modes, shaping, baselines). A target is exact while the relative amounts are `null`.
`highsRing` left `null` keeps the decay shape, so it follows `ring`. `shimmerDepth` stores d only;
shimmer and depth are disabled when no group beats (baseline 0 or absent) and scale every group. Baselines are **measured from the modes**
at compile time (never stored beside them, so editing modes can't drift from a copy).
The same words are the template fields the built-in bells are written in.

| Word | Stored | Baseline measured from modes | Compile | Shown as |
|---|---|---|---|---|
| pitch | target Hz | anchor | f × target/anchor; decay untouched | note name + Hz |
| ring | target s | mean T60 of the anchor group | all T60 × target/baseline | seconds |
| highs ring | target s | T60 two octaves above anchor, from a fit of log T60 against octaves over groups | T60 × (f/anchor)^-(α_t − α_0), α = log(ring/highs)/log 4 | seconds |
| brightness | target slope | fit of group level against octaves | gain dB = (target − baseline) × octaves | word (dark … brilliant) |
| fullness | relative, 0 = as built | — | weak modes pulled toward the strongest (old richness), now before brightness | % |
| shimmer | target Hz | beat Hz of the lowest group with more than one member | all group offsets × target/baseline | Hz (and beat period) |
| shimmer depth | target 0–1 | beat depth of that group, d = 2r/(1+r), r = weaker/stronger | non-primary members × r_t/r_0, capped so r ≤ 1 (primary stays primary) | % |
| imperfection | relative cents | — | seeded detune per group (old irregularity) | cents |
| width | relative | — | side × width | % |
| clack | relative dB | — | residual level | off / dB |
| room, room amount | as before | | | |

Removed: pitchPolicy (pitch never changes decay; a bigger bell is the **Larger** verb),
tiltDbPerOctave, richness, sustain, dampingSlope, beatRate, beatDepthDb, irregularityCents,
residualDb, and template fields t60, alpha, beta, ampsDb-as-tilt, splits-in-Hz-only,
memberDropDb, jitterCents, stereoSpread, level.

**Larger / Smaller** are verbs (patch → patch), not a stored value: one step sets
pitch ÷ 1.06 and ring × 1.06, scales highs ring only if it is set (otherwise it follows ring),
and scales mallet contact × 1.06 when the bell has a mallet. The person sees the sliders move.

Removed controls and their reach in v2: pitchPolicy temporal → Larger; constant-Q → pitch plus
ring; memberDropDb → shimmer depth; level → force; Hz-only splits → shimmer or the mode table;
richness → fullness, now applied before brightness (a deliberate small change in sound).
Fixed while building: compile's group lookup missed the working modes' group, so v1's beat rate
and beat depth did nothing.

## Mallet

The mallet record keeps its true quantities, so no expressive power is lost:
- **force**: strength in dB, shown as a dynamic (ppp −30 … fff +6).
- **hardness**: contact time, on a log slider, soft (25 ms) to hard (0.1 ms), shown as the
  nearest mallet name (padded, felt, leather, soft wood, hard wood, metal).
- **pulse shape** p: expert section only.

## Strike pad

The pad is a 2D surface over the two mallet values: horizontal = hardness (log contact time,
soft left, hard right), vertical = force (quiet bottom, loud top).
- **Tap** strikes with the mallet at that point for this one sound (a transient mallet, like
  audition: never stored). Strike stays an effect; it never changes the patch.
- **Drag the ring** (or arrow keys) edits the patch's mallet; the sliders follow. Tapping the ring
  strikes with the stored mallet, as Space does.
- Strike-response bells have no mallet: the pad only plays.

Rendering is linear in force, so the render cache ignores force and applies it as gain at
playback; hardness is quantised to 1/48 of the slider so repeated taps hit the cache.

## Language check

- Words: pitch, ring, highs ring, brightness, fullness, shimmer, shimmer depth, imperfection,
  width, clack, room, force, hardness, pulse shape, larger, smaller. Each replaces one or more
  old words (table above); none has two jobs. "Shaping" stays as the record's name.
- Kinds: unchanged (bell, mode, group, mallet, shaping, patch, plan, audition).
- Kernel: compile still folds fixed steps over modes; each step now reads a target and a
  measured baseline. Template and controls share one vocabulary.
- Second paths: pad and sliders both write the mallet (one value, two views). Larger/Smaller
  write other characteristics; they hold no state.
- Holes: fullness, imperfection, width and clack are relative (no natural absolute value).
  Shimmer and shimmer depth are disabled on bells with no multi-member group; highs ring on
  bells with one group.

---

# v3: the bell is the page (meditation, not a synth)

## At rest
One centred column: the bell's name, its one-line description, a large round **strike disc**,
a row of **mallets**, a row of **bells**, and a door to the **Workshop**. No plots, no numbers
beyond the note and the ring time. Dark first.

## The strike disc
- Tap: strike. Distance from the centre sets **force** for that one sound (centre soft, rim
  firm), with the bell's chosen mallet. Transient, never stored (as in v2).
- Space / Enter / tapping the exact centre ring: strike with the stored force.
- The disc glows with the **real output level**, read from the audio graph, relative to the
  strike's peak over 60 dB. Beating, overlaps and the room show truthfully; nothing is animated
  from a number. A thin arc around the rim fills over the bell's length: the ring is the clock.
  A quiet timer shows only while it rings.
- Reduced motion: no ripples; the glow still follows the level.

## The mallet row
Felt · leather · soft wood · hard wood · metal (and padded). Choosing one sets the stored
mallet's contact time: a patch → patch verb (the same edit the hardness slider makes). The exact
hardness and force sliders stay in the Workshop. A custom contact time marks no mallet.

## Words
- **Hush** replaces Stop: fades every voice over 2 s. Esc hushes.
- **Keep** replaces Save: keeps the bell, with its shaping, in this browser.
- **Workshop**: a place, not a kind: a full-screen sheet holding Shape (all characteristic
  sliders, Smaller/Larger, Vary, Reset, Keep), Compare (A/B, copy, match loudness, overlap),
  Library (kept bells, import), Look (facts, spectrum, decay, waveform), Modes (the table and
  ablations), Export. Every v2 element keeps its id, so nothing is lost.
- Plots respond to the wheel only while focused (click) or with Ctrl/Cmd held.

## Language check
- Words: hush (was stop), keep (was save), workshop (a place), mallet row (a view over the
  mallet's contact time). One word each; Stop and Save are gone everywhere.
- Kinds: unchanged.
- Second paths: the mallet row and the hardness slider both write contact time (one value, two
  views). The disc's tap force is transient, as the v2 pad's was.
- Holes: the disc carries force only; hardness is chosen beforehand, as with a real mallet.

---

# v4: scores (a meditation app built on the bells)

The full brief is the "Meditation Score Application" spec (pasted 2026-11-28). This section
records only how it maps onto Bell & Silence and how each of its open questions (§27) is decided.
Where the reference mockup disagrees with the spec (drag handles, "0 s" beside bells), the spec
wins.

## Kernel

One kind of value: an **object** `{id, proto, own}`. `proto` is another object's id; it is null
only for the six roots. `own` maps property names to local values. Everything else derives from
the operations below; nothing else changes the store.

- **resolve(o, key)**: `own[key]`, or else `resolve(proto, key)`. Live, with nothing pinned.
- **set(o, key, v)**: writes `own[key]`, always, even when v equals the inherited value.
- **restore(o, key)**: deletes `own[key]`. It is the only way to inherit again. "Modified"
  means `own` has keys.
- **rebase(o, p)**: `proto = p`, and `own` keeps only a name you gave it (2026-11-30, Shawn: "My
  Sit" switched to another template stays "My Sit"; a name it only inherited follows the new one).
  Nothing else carries over, contents included.
- **instantiate(p)**: a new `{proto: p, own: {}}`. The name is never copied.
- **range(o)** and **layout(o, duration, draw)**: the time model below.

The derived forms:
- **insert, remove, move**: `set(score, 'contents', newList)`.
- **Keep** marks an object as a catalog prototype and gives it a name.
- **Remove from catalog** rebases each derivative onto the removed object's proto and merges the
  removed object's `own` beneath each derivative's `own`. Effective values don't change.
  Built-ins have no Remove.

**Kinds are the six roots.** An object's kind is the root at the end of its chain: bell,
silence, text, image, sound, score. Nothing else decides a kind; "random quote", "repeat" and
"three chimes" are ordinary prototypes of these kinds. Each kind's property list is declared
once, in code, beside its root.

| kind | properties (beyond name, icon) | length on the timeline |
|---|---|---|
| bell | the acoustic bell (modes), every characteristic, mallet (force, hardness) | 0: a strike is an instant; its sound rings on over what follows |
| silence | length: a random range *a*–*b* (*a* = *b* is exact), or **fill** | as set |
| text | texts (a list; several means one chosen at random each time) | 0, like a strike: it shows until the next text takes its place |
| image | images (a list, chosen the same way) | 0: the scene (a picture, or one the player draws: Rolling hills, Darkness) until the next image |
| sound | sounds (a list of audio files, chosen the same way) | the chosen file's length |
| score | contents (an ordered list of objects), repeat (none, up to *n*, or as many as fit), length (used when it is played on its own) | from its contents |

- **Length** is the one word for time span on every kind.
- **Force is the volume.** A mallet's force is a pure gain in this engine, so there is no second
  volume property.
- **A list's size is the randomness.** One entry is fixed, several are random. There is no flag.
- **Random range and fill stay separate settings,** as the spec requires. A range is drawn by
  chance; a fill is sized by the time available.

## Composition: every child is its parent's own instance

- **Inserting** a catalog object always places `instantiate(it)`. Nothing in a list is ever a
  catalog prototype itself.
- **contents is one atomic value.** An instance shares its prototype's list until its first
  edit. That edit **localizes** the list: the instance gets a copy of the inherited children,
  their subtrees included. Each copy derives from the same catalog prototype as its original and
  carries the same own values. From then on the list is the instance's own, and live
  inheritance of the list stops for that instance (each copied child still inherits live from
  its catalog prototype).
- **Editing a child** reached through an inherited list localizes each score on the path first,
  from the working root down. No object a prototype holds is ever written, and nothing in a
  working tree is shared with one. Path steps are list indices, because one object can appear
  twice.
- **Modified:** a list that is only a copy of the inherited one counts as unmodified.
- **"Based on"** is the object's proto, which is always a catalog prototype (or a root, shown
  as nothing). The selector lists the catalog prototypes of that kind.
- **Save** (was Keep) makes the object yours: a named catalog prototype. The open score, a
  draft, becomes yours itself (no swap); something inside a score is saved as a new one and its
  place gets an instance of it. See "Built-in, draft, yours".
- **No cycles.** An edit that would make a score contain itself is refused with a toast, whether
  it comes through contents (insert, drag into a brace) or through proto (Based on). range and
  layout can therefore always terminate.

## Time (decided here; spec §27.1–27.5 left it open)

`range(o)` → `{min, max}` intrinsic timeline length, where max may be ∞.

- **Short of time, every silence shortens in the same proportion** (Shawn, 2026-12-30; before, nothing was
  ever shortened, and a repeat without room for a run played nothing). What a score asks for is all its
  silences (a random range at its maximum), every repeat once, and ten seconds for each fill (none
  for a fill beside a repeat, which only takes what the runs leave). Given that or more, every
  length is what it says. Given less, each silence, the drawn ones too, keeps the same part of its
  length: a minute of Buddhist passages is a passage and a minute; half a minute is a passage and half
  a minute. Every line and every bell is still there.
- **Required time** is what cannot shorten: the waits between strikes, and sounds. Play is enabled
  only with that much; otherwise the header says "needs at least 12s".
- **Slack** = allocated − what its silences and sounds take. It is poured in score order into the elastic items:
  - **Repeats are greedy.** Each runs once, then takes as many more whole iterations as fit, up
    to its limit, leaving the later repeats room for one run each.
  - **Fills share equally** what the repeats leave.
  - **End anchoring:** whatever is still left becomes an implicit fill immediately before the
    contiguous inelastic tail. One rule covers it: closing content always ends at the end.
  - A nested non-repeating score containing elastic items counts as one fill, and lays out
    what it receives by the same rules.
- **An iteration** of a repeat has a fixed length:
  - fills inside it take nothing
  - a bounded inner repeat runs to its limit
  - an unbounded inner repeat runs once

  So a repeat that contains a fill is only a repeat, and nested "as many as fit" is defined. An
  iteration of zero length runs its limit, or once if the limit is "as many as fit".
- **Draws:** mandatory random lengths are drawn once when Play starts. Each repeat iteration
  draws its own randoms, and starts only if its drawn length fits in the slack still unspent
  (the tail is already excluded from slack).
- **In the practice editor**, timestamps that depend on an undrawn value are not shown. The tail's
  timestamps, measured back from the end, always are.
- **Length when played alone:** a score uses its length property (inherited, so a practice can
  default to 12 min). Inside another score, the parent's allocation decides instead.
  - The header edits the working root's length, and appears only if the score is elastic.
  - Any other object played alone takes its max if finite, otherwise its min.

## Playback

Pressing Play resolves a snapshot (§27.12): edits during a session never reach it. The score
becomes a flat list of events:

- strike a bell at *t*
- show a text or image from *t* for *d*
- play a sound at *t*

Bells are rendered ahead of time by the existing worker and scheduled on the audio clock. The
player is a full-screen overlay showing:

- the name
- a quiet ring that fills over the duration
- the glow from the strike disc when a bell sounds
- texts and images, centred while they show

**X hushes and closes.** Pause and End came in v6 (below).
Playing any single object uses the same player: a bell opens the strike disc (tap to strike
again), a silence plays its length, and a text, image or sound presents itself.

## Practice editor

- **Header:** the name, the duration (directly editable, only when elastic), and Play.
- **Score notation, portrait:**
  - one thin line, timestamps to the left, annotations to the right
  - bells as bell glyphs on the line, text as a quote mark, image as a frame, sound as a wave
  - silence is the line itself with its length beside it
  - fill is three dots on the line with its allocated length
  - a nested score is a brace, with "5×" to its left when it repeats
  - nothing else: no handles, no menus, no row of buttons
- **Landscape** is the same notation rotated, with the catalog and sheet on the right. Its editor
  header is one line (Back, title and length, Play); the bell screen is two columns, the disc
  on the left. The player shows the next bell and its time under the title.
- **Catalog:** hidden. A round + at the bottom right opens it, as a horizontal strip in portrait
  or a vertical one on the right in landscape. Its entries are prototypes:
  - bells (the built-ins and every kept bell)
  - silences (5 min, 2–5 min, fill)
  - scores (Three chimes; Reminders, up to 5×: 4 min then a bell; Random reminders; Closing)
  - texts (Instruction, Reflection, Quote)
  - images (Horizon set)
  - sound (empty, to fill)
  - your kept objects

  **Tap** adds to the selected score, before its last bell, or at its end if it has none.
  **Drag** places precisely, including into braces.
- **Selection** is separate from the sheet (§27.9). Tapping selects and opens the sheet.
  Closing the sheet leaves the selection, so + then adds inside it. Tapping empty space clears
  it.
- **Drag** any item, including a brace with its contents. A trash target appears only while
  dragging.
- **Sheet** (bottom in portrait, right in landscape; it covers the catalog):
  1. **Based on**: the same-kind prototypes
  2. **Name**: blank shows the derived name
  3. the kind's properties, each marked • when customized, with **Restore** to inherit again
  4. actions: **Play**, **Duplicate**, **Delete**, **Keep**, and for a bell **Shape in the
     Workshop**, which opens the existing Workshop on the effective bell and writes its changes
     back as overrides when it closes
- **Derived names:** an unmodified instance shows its prototype's name. A modified one shows
  "Name · " plus a word for a single change (Soft/Firm for force, Deep/High for pitch, the
  length for a silence, "6×" for a repeat), or "Name · changed" for several.
- **Undo** (Ctrl/⌘-Z, and Undo in the toast after Delete or Based on) steps back through
  snapshots of the working tree.

## Opening, keeping, persistence

- **Home** is what you come for, on every platform (web, phones, desktop, watch): **Practices**, to
  run one, and **Bells**, to strike one. Pieces and the other kinds are the editor's (its + sheet).
  Opening a practice opens it as "Built-in, draft, yours" says; a bell's row strikes it (`open`).
  Yours list first in every list, before the built-ins.
- **The draft last open is remembered** across launches, and offered on Home as "Continue".
- **Opening one of yours opens it itself**, from Home or from Based on (**Open ‹name›**); its
  changes are live for everything based on it. There is no separate Update.
- **Built-ins are never changed.**
- **Undo** (Ctrl/⌘-Z, and Undo in the toast after Delete or Based on) steps back through
  snapshots of the whole store.
- **Storage:** objects are kept in localStorage (`bellsynth.objects.v1`), and image and sound
  files in IndexedDB. v3 kept bells migrate into bell prototypes.

## Language check
- **Words:**
  - **Length**: a time span, on every kind, replacing "duration" and "shows for". "Timeline" is
    the internal word for score time.
  - **Based on**: the prototype selector.
  - **Restore**: removes one override. The Workshop's "Return to as built" becomes Restore too.
  - **Save**: makes it yours, under a name, for every kind.
  - **Restore**: one property (its ↺), or the whole of something (the sheet's ↺; a draft's
    header): back to what it is based on, as built. One of yours keeps its name. With Undo.
  - **Delete**: takes something out of a score; on one of yours, deletes it (what is based on it
    keeps a copy). Always with Undo.
  - **Fill**: elastic silence.
  - **Up to n times / As many as fit**: the two forms of repeat.
  - **Hush**: unchanged.
  - "Score" names the kind only.
- **Kinds:** six, all with the same verbs: add, select, Based on, set, Restore, rename, move,
  Duplicate, Delete, Play, Keep. The bell's Workshop is a specialised property editor, not a
  verb.
- **Kernel:** resolve, set, restore, rebase, instantiate, range, layout. insert, remove, move,
  localize, Keep and Remove from catalog derive from them.
- **Second paths:** force is the volume. Tap-to-add and drag both call insert. The sheet's
  Delete and the trash target both call remove.
- **Holes:**
  - Sound has no built-in content.
  - No pause and no graceful early ending in v4 (both came in v6).
  - Fills share equally, with no weights.
  - A score cannot scale its children's force, so there is no score-level volume.

## v5: one table per kind

No new feature: v5 removes second words, second tables and second paths found by the v4 review.
Visible changes, all stated: "Between" for text and image lengths, "Restore all" in the Workshop,
Repeat with no maximum ("Up to…" starts at the number of times it fits now), Open for kept bells.

## The kind table (`src/score/kinds.ts`)

- `KIND[kind]`: `defaults` (the root object's own values; catalog.ts builds the six roots from
  them), `sheet` (the editable properties, in order), `lengths` (the forms of `length` it takes),
  `choice` (what one choice must be, or null), `timedChoices` (it lasts its chosen choice).
- `PROPS: {[K in PropKey]: Guard<Props[K]>}`: one guard per property, tied to its type, so the
  checker and the runtime cannot drift. `propError(kind, key, v)` uses PROPS and KIND; `set`,
  the saved-store loader and patch files all go through it.
- One duration rule, as data: a kind with `lengths` lasts its resolved length; a kind with timed
  choices lasts the chosen one's length (its range is their min..max); anything else is an instant.

| kind | length forms | choices |
|---|---|---|
| bell | — | — |
| silence | exact, between, fill | — |
| text | exact, between | strings |
| image | exact, between | Media |
| sound | — (its chosen file) | Media with a length |
| score | exact (its allotment when played as the whole) | — |

## Words

- `length: Range | 'fill'` everywhere; exact is min = max. `exactOf` is the exact length or null.
- `choices: Choice[]`, `Choice = string | Media`, `Media = {name, src, length?}`, `src` a URL or
  `asset:<id>` (a file kept in this browser). The sheet labels the row with the kind's plural.
- The mallet is `force`, `contact`, `shape`: three properties, each inheriting on its own. The
  sheet's Mallet row sets and restores contact and shape together.
- An object's `name` is the only name; a stored bell is unnamed. `derivedName` is the name it
  would have without its own (the Name placeholder).
- Restore means the prototype, everywhere: `set` of the inherited value is a Restore, so an
  override equal to the inherited value is never a modification. In the Workshop each slot has
  a base (its prototype's patch, or its own as made) and **Restore all** returns to it.
- Delete's word is "Deleted."; `hush(fade)` is the one word for ending sound early.
- One version word, `version`: the saved store is version 2 (version 1 migrates once at load);
  patch files read `formatVersion` as an alias. A newer version is refused with a message.

## Verbs and boundaries

- Kernel verbs return `At {root, path}`: insert, remove, duplicateAt, keepAt, move.
- `src/score/patch.ts`: the one conversion between a bell object and a patch (`ownOfPatch`,
  `patchOf`, `basePatchOf`, `applyPatch`).
- `src/studio`: store.ts (objects, persistence, undo, `doc.root`/`doc.direct`), ui.ts (view
  state: `view, sel, panel: 'none'|'catalog'|'sheet', keeping, geometry`), edit.ts (the editing
  actions, each a kernel verb inside `mutate`). `renderNotation` returns the drop geometry.
- `src/bells`: kept.ts (the bell row over the `Catalog` interface: list, keep, remove; identity is
  the object id), files.ts (patch files, WAV export), audio.ts (live and offline room).
- Named limits that say so: `MAX_LAYOUT_WORK`, `MAX_DEPTH`, `UNDO_DEPTH`, `CACHE_RENDERS`.

## Changes the review asked for, and what they show

- Saved under a new key, `bellsynth.objects.v2`; version 1 is read from the old key once and left
  there, so an older build never misreads a version 2 object.
- Keeping a kept prototype that is open itself keeps a copy; the original is never renamed.
- A typed name is kept as typed (`set` never restores `name`). The Workshop hands back the name it
  showed; `applyPatch` treats that as a rename only if it is neither the derived name nor the
  prototype's.
- Undo restores whether the open score is a kept one (`doc.direct`). Keep in the Workshop is
  undoable with its own word ("Kept ‹name›.").
- Moving a score inside itself is refused with a message.
- Mallet bounds live once, in the engine (`MALLET_BOUNDS`); the property table reads them.
  Patch files are read by the engine's own checks (the bells layer does not import the score):
  `validateBell` is the table's `bell` guard, `validateMallet` uses the same bounds, and
  `cleanShaping` only yields values the table accepts.
- Visible: each clock time is stamped once; a change word is not shown when the length beside it
  already says it; "needs at least" is one message (to the second) in the header and the player;
  a changed mallet reads "· new mallet"; the Workshop's Restore all says "Restored".
- In code the bells' interface is `BellCatalog`: "catalog" means the catalog of prototypes.
- Named second path: a strike-response bell may hold force, contact and shape (the bell root has
  them); they are not played and not shown, because its bell has no mallet.

## Language check

- **Words:** `choices` replaces texts/images/sounds; `Catalog` replaces Library in code;
  `version` is the one version word; "Restore all" is the one new UI word.
- **Kinds:** six, unchanged. Each gets Between where it has a timed display; Open for kept
  scores and bells. Bell and sound have no length by the table, not by omission.
- **Kernel:** unchanged (resolve, set, restore, rebase, instantiate, range, layout) plus the kind
  table as data; set-equal-restores is in `set`.
- **Second paths removed:** four length editors → one; three list editors → one; four
  patch↔object conversions → one; two built-in bell tables → one; two meanings of modified →
  one; two "as built" targets → one; three Delete bodies → one.
- **Second path kept, named:** the Workshop edits a Patch with a base, not an object.
- **Holes:** none opened. Named: a score cannot have a random total length; fills share equally;
  no pause (came in v6); Open for text, image and sound.

# v6: pause and end (§27.11)

- **The player has a position:** seconds into the practice, read off the audio clock while it
  plays and held while it is paused. Play, Resume and End each start a run from a position
  (`playFrom`; a stretch): every bell at or after it goes on the audio clock, a sound file under way starts at
  its offset, and texts, images, the sun, the countdown and the strike arcs are drawn from the
  position. Each run has its own token and sound bus; nothing from an ended run plays.
- **Pause** holds the position and hushes (2 s). **Resume** plays on from it; a ring that was
  hushed is not resumed. One control, labelled for what a tap does; Space toggles it.
- **End** goes to the closing: it hushes, and the closing starts once the hush has faded. The
  closing is the root's end-anchored tail after something elastic (`Layout.closingAt`, null when
  there is none), a fixed wait before the last bell included. End is disabled when there is no
  closing or it has begun. Leaving (Cancel or Done) still leaves at once, without the closing.
- Words: **Pause** / **Resume** (one action and its undo), **End** (go to the closing). Hush
  and "complete" keep their meanings (Close, for the player, became Cancel or Done).
- Pause is disabled while preparing and once the practice is complete. `hush` cancels a strike
  not yet sounded outright (so a bell due during Pause's fade is not heard faintly, then again).
- **Notation:** landscape (any width) runs the score across; portrait runs it down. The canvas
  scrolls along the score only, and the notation fits the other axis. Every bell, text, image and
  sound shows its name beside it (under it, across), with its length under that; a silence or fill
  is its length, with a name only when it has its own.
- Holes, named: a closing that holds an unknown-length item has no `closingAt` (End is disabled);
  no unbounded play; End finishes the whole practice, not a nested score; the strike
  disc has no timeline, so no Pause or End; no lock-screen controls.

# The UI's grammar (consistency pass)

- **One shell for every page** (pages.ts `page`): Home, a practice, the editor, Time and Find, Sync with Add and Join,
  and About each give it their title, one optional quiet line, Back, their signs and the width of their words; it makes
  the ground, the column and the head. The title is 28 px in the reading face; the head stays while the page scrolls
  under it. No page makes or restyles a head of its own (tests/head.test.ts). The player has a name and no head, and
  sheets keep their own header.
- **One row for every list** (row.ts): Home's practices and bells, the + sheet, Sync's devices, Add, About's sources
  and Time's row of the practice a session came from. A list is a pale ground, felt more than seen (`--pane`), with a
  line between its rows; a row is [act][open][more]: Play or Strike first, then the one button or link that a tap
  opens (its sign, name, line and fold arrow all inside), then what it unfolded. A part's heading is larger than the
  names under it. No other code makes a row (tests/row.test.ts).
- **The sky behind a page of words** (Sync with Add and Join, About; `page()` with `sky`): morning to dusk by day, deep
  night to first light by night, moving at half the speed of the words, and still where motion is reduced. The words
  scroll in their own box under the head. Home and a practice keep their painted skies; Time, the editor and sheets are
  plain. Quiet words and warnings on it are a step stronger, so that they read on every colour of it.
- **Parts** (`part()`): a page of words is parts, each a heading and what is under it; on a wide window the heading
  stands beside, in a column of its own.
- **Pages and sheets, one way out each.** A page fills the screen (the practice editor, the
  player): it has **‹ Back** (the player has no word top left: see "Home is the practices; Time is a page", at the end), top left, and slides in from the right
  as it opens and back out as it goes. A sheet comes up over part of a page: it has **× Close**
  in its header, never a word. The + button is a toggle for the catalog, not a way out.
- **× has one meaning by place:** in a header or a corner it is Close; inside a list row it is
  Remove (its label says "Remove ‹name›").
- **Keys:** Esc closes the topmost covering screen (in the practice editor: the panel, then the
  selection, then the editor itself, as Back; a bell's sheet closing hushes it), and in a text
  field Esc first leaves the field. Space does the screen's main act: strike (a bell's sheet),
  Pause/Resume (player). Backspace/Delete deletes the selection; Cmd/Ctrl-Z undoes. No shortcut fires while a
  control that owns its keys has focus. A title names a key only when that key does that act.
- **Messages are sentences** with a period. Success: the past tense of the control's own verb
  and its object ("Saved Dawn.", "Deleted Earth."). A failed act: "Could not ‹verb› ‹object›:
  ‹reason›." (`fail`, below). A refused edit: "That would …".
- **Icon-only controls** carry a title equal to their label.
- **Scores inside a score** are tinted boxes behind their items (deeper ones darker); the box
  is the score's handle. A repeat is an arrow from the score's end back to its start, with its
  count on the arrow, with room at both ends of the box where it meets the line. A whole score
  that repeats has the same arrow, outside every box. No time or duration on the box.
- **Sheets** are one component: a header (Back or ×, the glyph, the name, its changed dot, More
  (…) and Play), the kin strip, then one line per property. The open score's sheet is the
  editor's head, drawn by the same code. The catalog is a sheet titled "Add"; + only
  opens it. Sheets slide in from their edge and back out. Across
  (landscape) they run the full height at the right, over the header; close one to reach Play.
- **Dragging in the score starts only from the grip:** six dots beside the selected object (a
  score's at its box's far corner). Tap selects; the grip appears; drag it. A press anywhere else
  scrolls or selects, never drags. Catalog rows drag from anywhere with a mouse; on touch only a
  sideways move drags (up and down scrolls the list). Every move says so, with Undo.
- **Dragging** leaves the object where it is, highlighted, until it is dropped; a pale copy stands
  where it would land, and the score slides open and closed around it (every redraw slides
  widgets from where they were). Dragging carries the widget itself (a row with its name, a catalog row, a score's box
  with its name). The score shows, pale, what dropping there would make: the real result, laid
  out, times and all; a drop the score would refuse shows nothing and does nothing. Dragging from
  the catalog closes it.
- **One icon family** (icons.ts): line glyphs on a 24 px grid, 1.75 px stroke, round caps, in
  the text colour; play and pause are filled. Primary actions are 56 px filled circles (Play, +,
  the player's Pause/Resume); secondary actions are 44 px targets with no fill (Back, Close, a
  sheet's actions, a catalog row's Play and Strike). Text stays where an icon would not be plain:
  End, Delete, Cancel, Done. More (…) is the one
  menu of a thing's other acts: Save as your own, Restore, Duplicate, Delete (Delete in red); what
  cannot act on the thing is left out (a greyed row has nowhere on a phone to say why). A changed thing's name has a dot after it, not change words.
- **Every bell has one glyph,** the abstract bowl and striker, whatever its family.
- **The built-in practices** are for real use: Sit, Breathe, Short reset, Sit with a halfway
  bell, Body scan, Loving-kindness, Mindfulness bell, Work and rest, Wind-down, Gazing, Sit with
  micropractices. A score's duration says what it is: an exact duration or a range (the time it
  is given when played whole) makes a **practice**; a duration of **fill** makes a **piece**,
  meant to go inside others, taking the time its place gives it. What is made from a practice stays a
  practice, set to ∞ too, and so is one of yours made from nothing but the score kind (an import, a
  link, a sync or an older build can give one): it is on Home. Practices have the brand's
  two-leaf glyph; pieces keep the score glyph. The built-in pieces are Opening bells, Settling in,
  Focus and rest, Slow breaths, A bell, sometime, A micropractice a minute. Retired built-ins
  (Reminders, Random reminders, Guided sit, and the old My practice and My piece) stay defined,
  unlisted, so scores saved from them still open.
  The changed mark shows only your changes, never a built-in's own parts.
- **The catalog** is one list wherever it appears: sections (Practices and Pieces for scores,
  split by duration; the kind's plural for the rest) whose titles stick at the top, each row a
  glyph, the name, a line of its notes and its duration. Its one parameter is what a tap does:
  on Home it opens a practice or strikes a bell (Home shows Practices and Bells); in the +
  sheet it adds, with a search box over name and notes (a section's title narrows to it, as a
  chip), and never lists the open score or what it is based on. A section's title carries + for
  a new one from nothing. Every built-in has notes. A nested score's box shows its plain name in
  its far corner. A silence's sheet is titled as the timeline shows it (its own name, else its
  duration); a silence that fills has the three-dot glyph.
- **A property is one line** whose control carries its meaning; a changed one has the dot (its
  hover says what it was; a tap restores it, with Undo). **Duration** is one pill, − value ▾ +:
  typed in its one notation (`20m`, `1h 30m`, `20–30m`, `fill`), its forms (Exactly, Between,
  Fill) offered by ▾ with the value each would become; a range is drawn with an arrow between its
  ends. **Repeat** is − n× + with ∞ at its top (as many as fit). Steps are 5 s under a minute,
  1 min under ten, then 5 min. Durations past an hour read in hours (1h 5m).
- **The timeline** says START and END over their times. A duration too short is drawn on the
  score: a red bar where it falls, stamped with it, what cannot do its job in red, and Play red
  and disabled, titled with what it needs.
- Words fixed: "Import a bell file" (was "Bring in"); the trash deletes ("Drop here to delete");
  Remove is for lists. Export writes a file; Save makes it yours, and always asks for a name;
  Restore takes it back to as built. Day and Night are the theme's two values, the switch on
  Home.

## When something goes wrong

Whatever fails reaches the person, with the error's own words, so they can tell support or file
an issue on GitHub. Never a silent failure, never a spinner that does not end.

- **One form:** `fail(act, err)` (dom.ts) shows "Could not ‹act›" and the reason under it, on a card that stays until it is
  closed; `reason(err)` gives the error's message. A refused edit is not a
  failure: it says what would not work (store.ts `mutate`). The card names the thing or the file.
- **Two layers (errors.ts).** An expected failure keeps its own words on the card (`Said` marks words written
  for the person). A bug (`Bug`, the language's own TypeError, ReferenceError, RangeError or SyntaxError, a
  native `code: 'internal'`, or anything uncaught that is not `Said`) says "something inside the app broke.
  Report sends the makers the details." on the card; its own words are in the report and Copy. They are told
  apart by what the error is, never by its words.
- **Stacks are whole.** `Error.stackTraceLimit` is 64; every cause is given; what only crosses as words (the
  render worker, the desktop's bridge) sends its stack as words; the phones send theirs in the error's
  `data.trace`. Copy gives it all. Report's address has a limit: the error comes before the practice, and
  what is cut says that Copy the details has the whole of it.
- **Phone plumbing a person cannot act on** (bar colours, listeners) is a note in the messages log
  (`noteError`), with no card.
- **Copy and Report** are on every failure's card (failure.ts, clean.ts): Copy takes its details; Report opens a new issue on GitHub with
  them filled in, which the person reads and sends. Issues are public, so the details are the error, the build, the browser, the kind of
  app, the screen, the last control used (by its own fixed label, never a name), the viewport and, when one was
  playing, **the practice without its words** (score/outline.ts): its bells and how they are struck, durations, scenes, how it was laid out and where it was. That
  outline writes only fields named in it. Names, notes, texts, what an error quotes, addresses and folders are taken out. An act on
  something named is given with the name apart: `fail(['play', name], err)`. The report is made as the failure happens.
- **The last resort:** src/uncaught.ts, imported first, sends every uncaught error and unhandled
  rejection to `fail`. A render worker that dies fails its jobs, whose callers say so; with no job
  running it is said at once.
- **Quiet only with a reason, written beside it** as a comment starting `quiet:`. The cases that
  may be quiet: a probe or a nicety with a working fallback (pointer capture, the audio session,
  the artifact viewer's downloads tool, a picture whose pixels may not be read); an act already
  done (stopping a sound that has stopped); a play the browser refuses before a touch, tried
  again on the next; a probe whose "no" is the answer (a drop that would be refused). A test
  (tests/failures.test.ts) holds every catch that drops its error to this; Biome's `noConsole`
  keeps the console from being the only report.
- **Cancelled is not a failure:** a render stopped on purpose rejects with `Cancelled` (play.ts),
  which is never reported.

## The sky outside the app (Android: screen saver, wallpaper; docs/design/sky.md)

One page, `sky/index.html` (src/sky/page.ts), calls the app's `drawScene` with what a time of day says
(`src/studio/outside.ts`: the sun 06:00 to 18:00, the moon the other half in tonight's phase, a fixed
seed, nothing struck, breathed or said), so no scene is drawn twice. The setting is **Scene**, with the
catalog's names (the build writes `sky/scenes.json`); `SkyView.java` is the one web view set-up. **One
way of choosing, for both:** one Scene, opened by the system's Settings button beside either, and a change
there changes the other. The pickers' pictures are the page itself (`npm run previews`).

- **Screen saver** (`SkyDream`): dim, full screen, a touch ends it. 10 frames a second, one asked for at a
  time, so none queue; the picture wanders up to 16 px over some minutes against burn-in.
- **Wallpaper** (`SkyWallpaper`, `SkyStills`): a web view in no window draws the stills for the coming day
  and is destroyed. `SkyTimes` says which moments (every 5 minutes within 45 of 06:00 and 18:00, else
  every 15: 121 a day, where every 5 for 6 hours was 145) and which still a moment shows. Stills are
  lossless WebP: lossy ones band Space's dark sky (a day of Space is 89 MB). A folder of them is for one scene, size, time zone and
  install of the app.

| When | What shows | What draws |
|---|---|---|
| First start, or a new scene or screen size, nothing kept | a dark ground, then the first still | the day's stills |
| Seen (unlock, home) | this hour's still | nothing |
| Out of sight, or the screen goes off, under half a day kept ahead | | the missing stills |
| Untouched for more than a day | the last day's still nearest the same time of day | new ones when next out of sight |
| Battery saver | the nearest still | nothing; with no still at all, this hour's only |
| Phone turned | this way's still, else the other way's, covering | this way's, when next out of sight |
| Storage full | the nearest still | stops at the first write; said in the app; tried again next time out of sight |
| Web view missing or updating | the nearest still | nothing; said in the app; tried again next time |

The screen saver in battery saver draws one picture and stays on it. With no web view it shows the dark
ground and asks to open the app.

- **Failures** have no card there. They are logged, kept (`SkyView`), and said when the app is next opened,
  by the `problem` event: "Could not draw the screensaver: …" (or wallpaper). A scene that cannot be drawn
  leaves a dark ground (the screen saver says to open the app); a lost web view leaves the dark ground.
- **Tests:** `cd android && ./gradlew testDebugUnitTest` (`SkyTimesTest`); `npm run check` does not run it.

## Messages (toasts, 2027-01-01)

A message asks for as little attention as it can (Shawn's choice of four, review/toasts). One object, dark by day and by night, as large as its
words, at the bottom, over what is there but clear of Play, Duration, Pause and + (`--clear`). It fades in where it stands, rising 4 px, and fades out.

- **A confirmation** is its words: no Close, no clock drawn. It goes by itself (60 ms a character, at least 3.2 s), or by a tap on its words.
- **With something to do** (Undo, Resume): the same, for 8 s at least, with a line that runs out, for the chance does.
- **More than a line:** a card, with Close, and what can be done along its foot.
- **A failure** is the card with what failed as its heading, the reason, and Copy, Report and maybe Undo. It stays until it is closed, and the pages
  that scroll have room at their end to be scrolled clear of it. A passing message covers it, and it comes back after; a newer failure takes its
  place; the same one again changes nothing on the screen.
- It waits under a mouse, a finger or the keyboard; Escape closes it when the keyboard is in it. One function draws them all (dom.ts `show`).

**Whether to say it at all.** What the screen shows by itself (something undone, a device's row going, a device joined on the page it joined on) has no
message: it is said to a screen reader alone and kept in the log (`spoken`). What was typed and cannot be taken is said under its field (`fieldError`).
**While a practice is open,** what is not about it waits until it is left: `'later'`, the last word of `toast` and `fail`, for what nobody asked for just
then (a sync by itself, Health, a newer version elsewhere). The default is now, so a forgotten mark shows too early, never not at all. They are then said one at a
time, in order, the same words once. They are in the log at once; on the screen they are lost if the app is closed first.

**Resume outlives its message.** A practice ended early offers "Resume at 4m:10s" on its own page, under Duration, until another is played or the app is
closed. From that page nothing else is said; from Home the message offers it too. One act for both (player.ts `resume`).

Words: **Report**, one meaning: send a failure to the makers. Reviewed by orin before it was built.

## Sky: the look (2026-12-31)

One look, by day and by night. **The sky is the sit:** sky, sun (by night the moon) and land stand only on Home, a
practice's page and the player. Every other page has the plain ground. The sun is how far through the sit one is: it
waits at the left, crosses and sets; one plain disc, no rays (the day and night switch in menus keeps its signs), and
never good news or a clock on a page. The land is where the bells and Play are, and what belongs to them. Outside the
rule: the light behind the hours on Time, which is data, and the wallpaper and screen saver, which follow the clock.
Things are lines, and there is one sun. Its one sheet is
src/styles.css; the drawings that are read from a thing (its line, its arc) are src/studio/look.ts. The pictures it was judged
by are in review/sky. **Colours, faces and marks are said here and nowhere else.**

- **Name:** Bell & Silence, Meditation timer.
- **Mark** (src/mark.ts): a bowl, and the sun over it; the sun `#ffc24a`, the bowl `#1f4a43` by day and `#eef1f8` by night, on the
  cloud `#edf4f9` wherever it needs a ground (icons, opening screens). `npm run icons` makes every icon and opening screen from it.
- **Colours** (tokens at the head of src/styles.css):

  | | Day | Night |
  |---|---|---|
  | page `--bg` | `#edf4f9` | `#0b1022` |
  | surface | `#fbfdfe` | `#151b34` |
  | ink | `#14252f` | `#eef1f8` |
  | muted | `#465a67` | `#a9b2cb` |
  | line | `#c3d3de` | `#313a5e` |
  | bells and changes `--accent` | `#a86400` | `#f6c65e` |
  | controls `--sage` | `#2f6c96` | `#9db4e0` |
  | selection `--select` | `#0d6480` | `#7fd0e6` |
  | Play `--button` | `#ffc24a` | `#ffcb5c` |
  | land, and words on it | `#2c4b43`, `#f4f7ee` | `#0b1022`, `#eef1f8` |

- **Faces:** Alegreya Sans for the interface; Alegreya for names, titles, notes and the words over a scene; IBM Plex Mono for a
  bell's numbers. All are carried in the page (src/fonts, SIL Open Font License, said in About).
- **Home** is a list: each practice and bell is its name with a line under it, over one sky. Between practices and bells the land
  rises, and half behind the far hill at the left, where the player's sun rises, stands the sun, or tonight's moon (52 px).
- **A practice's line** is as long as it lasts, 12 px a minute everywhere; past the row's width it fades off, as one with no end
  does; too short for a line, it is a dot. Its bells stand where they ring, hollow when chance decides that bell's time (src/studio/ringing.ts). Its shape is its scene's horizon, level in Space; a breathing practice's waves are texture, not time. **A bell's line**
  is its strike and its sound dying away: lower, longer waves; longer ringing, a longer line. A screen reader hears "4 bells",
  "bells by chance", or "bells" for one with no end. A line that cannot be drawn says why, in its row.
- **The practice page** is its own scene, the arc the sun will cross with its bells on it, the duration, Play, the speaker at the right, where the player has it (below), and Edit across from it.
  A practice with no end has the same arc (Shawn, 2027-01-01): it is its first two hours, and at the horizon the line goes on down in dots, each fainter and further on.
  Bells too many for their size are drawn smaller, never run together. On a screen narrower than the arc it is drawn smaller, its ends still on it.
- **Land goes on:** Home pulled up past its end shows land there, not sky.
- **The player:** the sun crosses its arc (by night the moon) and sets at the end; words stand on a darker air of their own. The
  volumes are behind the speaker, called Volumes: they stay until the speaker, a tap on the sky, or Escape. The same speaker is on the practice's page (`studio/volumes.ts`, one part for
  both), so they can be set before Play; with them up, the page is as the player is, Play standing where Pause does. While nothing plays (there, or the player paused
  or ended) a slider let go gives a sample: the practice's own first bell for 1.5 s and a fade, 3 s of its breath or its heart, or one vibration. A practice that plays is its own sample.
- **Output** (Shawn, 2027-01-01; `src/output.ts`): under the volumes, where this device's sound goes, as the system names it (Speaker, a pair of
  headphones, hearing aids). On a phone a tap opens the system's own list, and the phone moves the sound; in the computer app it is a list, **System default**
  first, kept on that computer, and sent again to every audio context made. One that goes away is said, and the sound goes to the system's own until it is
  back. In a browser there is no Output: it names the outputs only to a page allowed the microphone, and the privacy page says this app asks for none.
- **The volume hint** (Shawn, 2027-01-01; iPhone 12 and later, and the SE of 2022): while the speaker is gold and crossed, the black of the phone's
  edge swells in beside its real Volume Up button, with a small gold speaker in it. It swells once more, rests, and goes back in as the volume
  comes up. It turns with the phone. Apple does not tell an app where the button is, so each model's place is written in `src/volume-hint.ts`, from
  Apple's dimensional drawings; a model not written there gets no hint, since one at the wrong place is worse than none.
- **The device's own volume, all the way down** (the phone and tablet apps; a browser and a computer cannot say): while a practice that
  sounds plays (unless all of it that is turned up is bells, and Vibration is on: then it is felt), the speaker is crossed and gold, with one ring going out from it as it becomes so, and the line under Pause says "4:59 · volume is off". That line is
  the one place for how the play stands, and no practice's words come there: a passage keeps to the sky above `--crown`. In Volumes: "This iPhone’s volume is off. Turn it up
  with the volume buttons." Not said where the practice has nothing to sound or our own volumes are off; not known is not off. There is no slider for it: the
  device has its buttons, and ours are for what the practice sounds. `deviceVolume` (native-sit.ts) is the device's; "volume" alone is ours. Reviewed by orin before it was built.
- **Privacy, support, Get the app and To review** wear the same colours, faces and mark (scripts/build.ts `skyPage`).
- **Outside the app** the native places take Sky's colours from one file each (ios/App/Shared/Brand.swift, android values/colors_widget.xml); both phones open on a night sky at night.
- **The score line** begins at the first event and ends at the last, never beyond.

## The style guide

`npm run build` also writes the style guide (dist/guide, and dist/site/guide on GitHub Pages),
generated from the app itself: colour tokens and a census of every font size, space, radius,
duration and literal colour are read from styles.css at build time (scripts/guide-data.ts); icons,
glyphs, catalog rows and sheet controls are drawn by the app's own functions (src/guide/guide.ts);
every screen is the real app put into one state by src/guide/stage.ts (`#s=editor&id=…&sel=…`),
with a store in memory. Change the app, not the guide; add a chapter or a specimen when the app
gains a component.

## Scales and colour jobs

Every font size is a step of one type scale (`--t-caption` 12 … `--t-display` 40); every radius is
`--r-s` 4, `--r-m` 8 or `--r-l` 16 (circles 50%, pills 999px; the score box's 22 px is concentric
with its glyph discs); spacing sits on a 4 px grid, with 2 and 6 for fine work. The guide's census
shows any value off these, so drift is visible at once.

Gold (`--accent`) marks bells and changes: the bell glyph, the dot on anything changed (a
property's and a name's), and the speaker while the device's own volume is off. Sage marks controls: sliders, switches. Lake blue (`--select`, Shawn,
2026-12-01) marks selection and choice, one look: its ring or edge, `--sel-ground` (it at 16%)
behind, for the selected item and group, a chosen option, a pressed toggle, a table row, a
session's rating (its stars filled up to it), and selected text (it at 38%). A value shown, not chosen (a rating on a day's row), is in the star colour. A hovered control's ground is neutral (`--hover-ground`, ink at 7%).
Keyboard focus is a lake-blue ring with a 2 px gap (styles.css `:focus-visible`): where the keyboard is.
Small text keeps 4.5:1 on its ground: a time's unit letters are quieter by size alone, not faint too
(2026-12-29). Notes look the same in a list and on the page they open.
A hover's colour is only where there is a pointer; a finger leaves it behind. A head starts right under
the phone's status bar, which always shows, the player's too (`--head-top`; Shawn, 2026-12-29).
A volume is said by its fill; only "off" is a word.
"Changed" is the dot, never a word: a derived name carries a word only when one word says the
change ("Breath · soft"). A control's value is one style, said small and muted beside its track.

# Built-in, draft, yours

A practice, a piece or a bell is one of three things.

| | What it is | Opening it | Changing it | Its header |
|---|---|---|---|---|
| **Built-in** | shipped; never changed | opens its draft (the one there is, or a new one) | never in place | — |
| **Draft** | changes to a built-in, not saved yet; one per built-in | resumes it | changes the draft | the built-in's name, the dot; More holds **Save as your own…** and **Restore** |
| **Yours** | named by you, saved | opens itself | in place, saved as you go, with Undo | its name, no dot |

- **Save** asks for a name, offering the first free one ("Sit 2"); a taken name is refused and
  says the free one. The draft becomes yours itself.
- **Names are unique within a kind** (scores, bells, texts...), built-ins included, compared
  without case or outer spaces. Save, Rename and Duplicate all hold to it.
- **Yours** have **Rename** (the name in the header is its field), **Duplicate** (a new one of yours,
  next free name), **Restore** (back to what it was saved from) and **Delete**. A draft has
  **Save** and **Restore** (its changes go). A built-in has nothing to restore or delete.
- **+ on the Practices title** (Home, and the + sheet) starts a draft of "My practice": a bell, a
  silence that fills, a bell, 12 min; **+ on Pieces** an empty "My piece" (both unlisted
  built-ins). Texts, images and sounds start from a template ("Your own text", "Your own image");
  a bell from a file (+ on Bells), or from any bell, changed in its sheet and saved.
- **Home** marks a built-in with a draft by the dot; Continue opens the draft last open.
- **Storage, version 4:** an open working copy of one of yours was folded into it; one of a
  built-in became its draft; names two of yours shared were given numbers.

Language check: words: **Save** replaces Keep (one meaning: make it yours under a name);
**Export** takes Save's old file meaning; **Delete** gains "one of yours" and "a draft's changes",
all "gone, with Undo" (a draft's changes going is **Restore**, the word for "back to as built",
now for a whole object as for one property); Remove from the catalog, Keep in the catalog, "· kept" retire. Kinds: score
and bell; text, image and sound save the same way. Second paths removed: open-as-copy versus
open-itself, Keep's root swap, Keep-as-copy, `doc.direct`. Holes closed: name uniqueness;
Rename, Duplicate and Delete for an open score; new practice and piece from nothing.

# A bell after a bell waits a second

A strike takes no time, so two bells in a row were struck together. Now a bell struck after a
bell, with nothing that takes time between them (texts and images take none), waits
**STRIKE_GAP = 1 s** after it: ding, one Mississippi, ding. It holds across scores (a bell, then a
piece that begins with one) and in repeats (a run that ends and begins with a strike waits after
each run). It is part of the layout (src/score/time.ts `strikeGaps`), so ranges, required time,
the editor's times and playback agree. One number for now; it may become a setting.

# Living world

Reviewed by orin (approve with changes; the changes are applied below).

Source: a long brief from Shawn ("Living Images, Reactive Environments, Meditation Visualization and
Adaptive Interface Rendering"). This page maps it onto the app's existing language and says what
gets built first.

## The app today (the language this extends)

- Six kinds: bell, silence, text, image, sound, score. Prototype objects: `{id, proto, own}`; a
  catalog object is a prototype; instances override properties. One property key means one thing.
- text and image take no time: each is shown until the next text **or image** takes its place
  (one media slot in the middle of the player). An image's `choices` are Media `{name, src}` (a
  URL, an inline SVG data URL, or a kept file); one is chosen at random each time.
- The player draws one fixed scene on a canvas: sky, three hills, the sun crossing an arc over the
  practice's length, stars when it sets, sound arcs from the sun at each strike. Text colour is
  picked light or dark from the sky.

## Decisions

### 1. An image is the scene (no new kind)
The image kind becomes the visual environment rather than a picture in the middle. Texts and
images no longer share one slot: **an image lasts until the next image**, **a text until the next
text** (each kind is its own layer). The same persistence rule as today, per kind.

The brief's five "image categories" are not a new property ("image type") or a new choice
shape. A choice stays Media `{name, src}`; a scene the app draws is named in its src, as kept files
are (`asset:<id>`): `scene:hills`, `scene:ocean`, `scene:colour:#rrggbb`, read at one parse point
(`sceneOf`, src/studio/scene.ts).

- Static image: a picture file, shown full-bleed (cover).
- Video: a video file (later phase; decided by the file).
- Live image: `scene:hills`, `scene:ocean`: drawn by a renderer.
- Solid colour / Darkness: `scene:colour:#000000`. Darkness is the built-in `image:darkness`.

Built-ins: `image:hills` "Rolling hills", `image:ocean` "Ocean" (phase 3),
`image:darkness` "Darkness" (the default). The existing picture `image:yours` stays, now full-bleed. Taken out:
`image:meadow` and `image:horizons`; a saved score that named one names `image:hills` or
`image:mountains` instead (RETIRED in src/studio/store.ts).

**Default:** before the first image in a practice, the scene is the catalog's `image:darkness`:
black (resolved, not a copy of its settings in the player). A scene is something a practice says,
so it can be seen and changed in the editor like anything else; the editor shows nothing for the
default. Every library practice opens on a scene of its own (Loving-kindness on the Earth); between them they
meet every scene but darkness, which left the library with Work and rest; a new practice starts dark. The watch draws darkness as black.

Renderer-specific settings (terrain seed, wave activity, breathing amplitude) are **not** in this
phase; when they come they are properties of image objects resolved through the prototype chain like
every other property.

### 2. Breathing: a new kind, `breath` (phase 2)
A breathing pattern is chosen, named, saved and placed in a score, and lasts until another takes
its place: the shape of text and image. So it is a kind. Four properties, each inheriting on its
own (as force, contact and shape do): `inhale`, `holdIn`, `exhale`, `holdOut` (seconds; holds may
be 0). One stated rule: a breath whose inhale and exhale are both 0 is no breathing (the built-in
"No breathing"; a user who zeroes their own gets the same). A breath takes no time in the score
and has no strike gap. The engine eases expansion 0..1 by cosine, holds still, retargets without
a jump, and fades its amplitude in and out over about a cycle.

### 3. Signals: one frame, many listeners
Each animation frame the player computes one read-only `Signals` (src/studio/scene.ts) and hands it
to every scene showing (two during a crossfade): `progress` (0..1 of the practice), `strikes`
(times of bell strikes still resonating), `level` (the sound, eased), `breath` (`expansion` 0..1,
already scaled by how present breathing is; `holding`),
`words` (the text showing, its box and opacity, for a scene that reflects it), and the environment
(`now`, `W`, `H`, `still` for reduced motion). `breath` is the physio body's frame (src/physio)
verbatim. The heart is never shown: it is only heard. Scenes never schedule anything; a strike is one event however many scenes
draw it.

### 4. Continuity: one easing primitive
`src/ease.ts` (below the bell room and the studio; the physio body's glides use the same idea): a critically damped spring `{value, velocity}` with `toward(target, dt,
seconds)`. Retargeting keeps velocity, so nothing jumps. Everything visual that changes goes
through it: scene opacities (emergence from black 8 s, crossfade 8 s, final dissolve 12 s),
breathing amplitude, pause (motion settles over ~1 s; the clock stops at once).

### 5. Words over a scene: one ink, one shadow
The words over a scene (title, guidance, time, the volumes' labels) are one light ink, in a weight
that holds up at arm's length, on a soft dark shadow that follows the letters (CSS `text-shadow`,
three widths: an edge, a body, a wide falloff). They are the same over every scene and at every
hour, so nothing has to look at the scene. A line emerges over 2.5 s after the one before has dissolved over
3.5 s; a line that stays only briefly comes faster in proportion, so it can be read for about two
thirds of its stay at least (`textFades` in `src/ease.ts`). No scrims and no cards: the scene keeps its light.

Until 2026-12-30 each group of words chose its ink and halo from the pixels under it, read back four
times a second. Every reading made the page wait for the graphics chip, which cost a small phone a
quarter to nearly half of its frames; and over a middling sky the words came out grey on grey.

Two more rules keep frames on a small phone (measured on a Galaxy A14, whose screen shows 90 a
second): a scene on its own is painted once and black laid over it to emerge or dissolve (only a crossfade
paints aside), and what moves a few pixels a second, as Earth's planet does, is kept as a picture and
painted again once something in it has moved half a pixel.

### 6. Rolling hills, kept and grown
Same composition. The day gets a real blue: dawn violet, rose/amber/gold sunrise, luminous blue
day (its own palette, not the theme's beige), warm sunset, lavender twilight, indigo night, stars.
Breathing: the hills swell (each layer by its own amount) with the expansion. Bells: the sun's
arcs, as now.

## Phases

1. Ease, signals, scene compositor (black emergence, crossfade, final dissolve), image as scene
   (Media cover, colour, darkness, hills), separate text and image layers, the new day palette,
   words that read over any scene.
2. `breath` kind and engine; hills swell; a tap on the scene shows a small session sheet to turn
   breathing on/off or choose a pattern for this session only.
3. Ocean (water, sun and star reflections, rising water with breath, optional text reflection).
4. Video images; independent breathing pictures (atmospheric light, orb) for scenes that do not
   breathe; mountains, space, earth.
Heartbeat: simulated, never measured. The physio body (ported from the breath project) beats with
a heart coupled to the breath (RSA); it is heard (never shown) only when its volume is up, and nothing
says it is the listener's own heart.

## Language check
- Words: **image** keeps its word and gains its full meaning (the scene); "scene" stays in prose
  and in the `scene:` src scheme; **breath** is a new kind; **inhale, holdIn, exhale, holdOut**
  new property keys (the engine's own four-number timing exists only at its boundary); **Darkness**, **Rolling hills**, **Ocean**, **Gentle /
  Equal / Box breathing**, **No breathing** are catalog names, not words.
- Kinds: image (choice form grows), breath (new): named, saved, placed, duplicated, restored,
  deleted like every kind.
- Kernel: breath reduces to the existing timeless-event shape (takes no time, lasts until the next
  of its kind); the kernel grows by one kind and one choice form.
- Second paths: removed: text and image sharing one slot (each kind now its own layer). Avoided:
  an "image type" property beside the choice; a "disable breathing" verb beside `breath:none`; an
  implicit default object in the editor beside choosing Rolling hills.
- Built beyond the design, kept: **session** (three toggles in the player's session panel, never saved:
  Breathing, Breath sound, Heartbeat; they replace the design's "choose a pattern for this session":
  the pattern is the practice's, the toggles only say what is shown or heard); `Signals.breath.presence`
  (how present breathing is, 0..1, eased: scenes that do not breathe draw the breathing picture by it);
  **Meter** (the sound's level as an eased glow, one for the bells' disc and one for the player);
  `reducedMotion()` (src/dom.ts, the one check); `clamp`, `clamp01`, `rng(seed, stream)` (src/engine/math.ts,
  shared with src/physio); scenes Mountains, Space, Earth (catalog names, `scene:` srcs);
  the breathing pictures (src/studio/breathviz.ts); video as an image's file.
- Holes: closed: images as environments; breathing; continuous contrast. Open: heartbeat, video,
  per-image settings, application-level breathing preferences.

# The sheet is the thing (UX pass, 2026-11-30)

An adversarial look at every place a thing is shown and changed, and what replaces it. The model
(kinds, prototypes, built-in / draft / yours, Save, Restore) stays; its presentation changes.

## What is wrong now

1. **A property takes five marks:** label, value text, control, divider, ↺. Sliders are bare
   tracks; their meaning is in a label above and a value to the right.
2. **Prose explains controls:** "Plays once", "Played whole: a practice, listed under Practices",
   "5 inside. Tap one to change it; drag its grip to move it", "Brightness... are in the Workshop".
3. **Identity is at the bottom:** Based on, Name and Notes hide under More, below the controls;
   Based on is a bare select. Switching Mountains to Ocean means: scroll, More, a select.
4. **Save is three places:** the header's Save opens the sheet, whose foot has a bookmark that
   opens a name form below the actions. Restore is in the header and in the sheet's foot.
   Duplicate (copy in the score) and Save (into the catalog) are two unlabeled icons side by side.
5. **A bell is three screens:** the sheet, the bell room (a giant disc, a centred ‹, the other
   bells listed, mallet row, volume, Hush) and the Workshop (a page of sliders, pictures, Compare
   with left/right slots, a library, import/export, the bench). Play in a bell's sheet opens the
   bell room without the other bells. The bell room and Workshop are the old synthesizer.
6. **Home lists Bells,** which open the bell room; nothing else there can be opened alone either.
7. **New from scratch** is a whole row per section ("New practice", "New piece").
8. **The + sheet's search** cannot narrow to one section, and its sections only scroll.

## The design

**A sheet is the thing.** Its header is its identity; its body is its properties, one line each;
its foot is two acts. Nothing explains itself in prose; hover says the rest.

- **Header:** the glyph, the name, the changed dot, Play, ×.
  - **The glyph sounds it** (a bell strikes; anything else plays, as Play). Play stays for
    things that run in time; a bell's header has no Play, its glyph is the strike.
  - **The name is the name field:** tap it to rename (yours), or to name a draft when saving.
  - **Under the name, its kin:** a strip of the other catalog things of its kind (bells as
    chips; images as scene thumbnails; scores, texts, sounds as names), the one it is based on
    marked. Tap one and it is now based on that (Rebase, keeping its own changes); a bell rings
    as it changes. This is Based on, drawn as a choice among siblings, at the top.
  - Notes are a quiet line under the strip, edited in place.
- **Body: one line per property,** drawn as the player's volumes are: the control carries its
  meaning. A slider's thumb shows the value (f, D3, 35 s, felt); the label sits in the track.
  A choice of a few (the mallet, Exactly/Fill) is one segmented line. Repeat is one pill:
  − 3× + with ∞ at its top end (as many as fit), saying "1 of 10×" when fewer fit, as the
  timeline does.
- **Changed is a dot,** the timeline's: beside a changed property, its hover says what it was
  ("Was f, as built"); tapping the dot restores it (with Undo). The ↺ per row goes.
- **Foot: Duplicate and Delete.** Save is in the header only (a draft's Save, or for something
  inside a score, the name field: "Save as your own"). Restore is the header's, and the dots'.
- **Wider:** the sheet's inner edge drags (and a double-click toggles) between narrow and wide,
  so a bell can be studied at length.
- **A bell's details continue down its sheet,** in folds: Tone (brightness, fullness, shimmer,
  imperfection, width, clack), Room, Partials (the mode table), Pictures (spectrum, decay, wave),
  File (import a bell file, export a recording or the bell). The Workshop and the bell room
  retire as pages. **Compare** becomes: hold the changed dot in the header to hear what it is
  based on (A/B against its base); the left/right slots, library and Keep go (Save is Save).
  Volume is the player's bells volume; Hush is a second tap on the glyph.

**Catalogs.**
- **Home** lists Practices and Bells (a tap strikes a bell). Pieces are met in the editor.
- **A section's sticky title carries +** for a new one from nothing (New practice, New piece,
  Your own text, Your own image, Your own sound, a new bell from a file). The rows for them go.
- **Tap a section's title to narrow to it:** it becomes a chip in the search field ("Bells ×");
  × or Esc widens again. Search and section combine.

## Phases

1. The sheet: header identity (name in place, kin strip, notes line), one-line properties, the
   dot as restore, Save in the header, foot of Duplicate and Delete, prose to hovers.
2. Bells in the sheet: the glyph strikes; details folds from the Workshop; the sheet widens;
   hold to compare; the bell room and Workshop pages retire; Home drops Bells.
3. Catalogs: + on sticky titles; tap a title to narrow; the chip in search.

## Language check

- **Words removed:** Workshop (a place), bell room, Hush, Keep, left/right slots, Compare (as a
  place), More (the fold), the per-row ↺, "New practice"/"New piece" rows.
- **Words kept, one meaning each:** Save (make it yours under a name), Restore (back to as built,
  one property by its dot or the whole by the header), Duplicate (a copy here), Delete, Play,
  Strike (a bell sounding; the glyph does it), Based on (now drawn as kin).
- **Forms changed, not added:** Rebase is the kin strip; Restore one property is the dot; Rename
  and Save-with-a-name are the one name field; narrowing a list is a section chip (a query
  term, like the text).
- **UI actions added:** widen the sheet (a drag or double-click on its edge); hold the header dot
  to hear the base. Both are views, not changes.
- **Kinds:** every kind gets the kin strip, the dot, the name field and its glyph's sound; a bell
  stops being the one kind with pages of its own.
- **Second paths removed:** two Saves, two Restores, bell room versus sheet versus Workshop for
  one bell, Play opening a page.

## Review (orin): approved with changes, taken

- **Rebase gives the sibling as built** (as Based on always has: own changes go, with Undo); the
  design said it kept them, which the model does not do. At the root only one of yours shows
  kin to tap; a draft shows what it is a draft of, not a strip.
- **The glyph identifies only.** Play is in every header; a bell's Play strikes, and strikes
  again while it rings (strikes overlap). Hush is Esc. Space strikes in a bell's sheet.
- **The dot marks and restores one property;** whole Restore is a word in the header. Nothing is
  held on the dot. The base value is drawn in the control (a faint tick where it was), so touch
  sees it too; the dot's target is 44 px.
- **Compare is on the kin strip:** press and hold a kin to hear it, loudness matched (tap still
  means become it). It compares against any sibling, the base included.
- **Every catalog row opens its thing's sheet** (Home, and the + sheet's narrowed section), so
  your bells, texts and images can be renamed, deleted and opened; Home defaults to Practices
  and Pieces.
- **The name field names;** Save is one button in the header wherever saving is possible (a
  draft, something inside a score that is not yours), taking the name in the field (or the
  first free one).
- **The bell's folds keep every Workshop power:** Make a related bell, add a mode, hear-without,
  solo and mute, the scales, the numbers, the recording options. Import is the Bells section's
  + only (a new thing); File keeps Export.
- The kin strip scrolls, the base pinned first. Notes sit under the properties.

# Day and night (2026-11-30)

Shawn asked for day and night: the colours, and the sky of a session, follow which it is; a quiet
way to switch on Home; the change a fade, not a cut.

## The design

- **One setting, two words: Day and Night.** It decides the app's colours (the light and dark
  palettes there are now) and the sky a session plays under. Until it is chosen, it follows the
  device (prefers-color-scheme); once chosen it is kept (localStorage), and the device no longer
  decides. The stylesheet's `data-theme` values become `day` and `night`, so code and screen say
  the same word.
- **The switch is one icon on Home**, at the top right: the sun by day, the moon by night (the
  moon as a thin crescent, which reads as the moon at a glance more surely than a gibbous one). Hover says "Day. Tap for night." / "Night. Tap for day." Nowhere else:
  a session keeps the sky it began with.
- **The change fades:** the whole page crossfades over about a second (the View Transitions API;
  where there is none, it changes at once). Reduced motion: at once.
- **One sky, one circle.** The sun and the moon go round one circle, opposite, with a gap between
  each setting and the other's rising, so only one is ever up. A session shows half of it:
  - Day: from sunrise (the sun peeking over the horizon) to after sunset (the sun well under it):
    what plays now.
  - Night: from dusk (the sun just gone; the moon not yet up) through the moon rising, crossing
    and setting, to the grey before dawn. The sky is the sun's light from under the horizon
    (twilight at the ends, deep night between, the stars out), with the moon's light on it.
- **The moon is tonight's moon:** its phase from the date and time (a synodic month from a known
  new moon), lit on the right side when waxing. From first quarter to full and back (gibbous or
  fuller) it shows its seas: a few soft darker patches where the maria are, on the lit part only.
  The unlit part has a faint earthshine. A bell rings rings from the moon as it does from the sun.
- **Each scene by night:**
  - Hills, mountains, ocean (they share day.ts): the moon in place of the sun; the ocean's path
    of light is the moon's, silver and fainter; mountains' lit faces are the moon's, cool and dim.
  - Earth: the night side passes, dusk to dawn (the towns' lights on); the moon crosses far off
    where the sun was.
  - Space: the moon crosses in place of the luminous body, the colours cool throughout.

## Language check

- **Words:** Day, Night: new on screen, one meaning each (the setting's two values). In code the
  theme values light/dark are renamed day/night, so there is one word everywhere. "Moon" is new,
  a thing drawn, not a word anyone types.
- **Kinds:** none added. The setting is a view preference, not part of a score.
- **Kernel:** nothing grows; scenes get one more signal (night) and a moon to draw.
- **Second paths:** the device and the switch both decide the theme: the switch wins once used,
  the device decides only before. A scene's night is decided by the same setting, not its own.
- **Holes:** the player has no switch (a session keeps its sky); scenes with no sky (darkness, a
  photo) are the same by day and night.

## Review (orin): approved with changes, taken

- **One clock, not a night flag.** The circle is the kernel: a scene is given its place on the
  circle (0..1; Day plays 0 to ½, Night ½ to 1) and reads the sun, the moon and the sky from one
  function of it. A body has a kind (sun or moon), a colour and a light; the bell rings from
  either by one path. No scene asks which setting it is.
- **"Day" has one job.** The sun's cycle was day.ts, DAY, DayColours; it becomes circle.ts,
  SKY (the sky's palette) and Palette, so Day and Night name only the setting's two values.
- **The theme is decided in one place:** a script in the head sets `data-theme` before the first
  paint, from the kept choice or else the device; the stylesheet's prefers-color-scheme copies go.
- **Earth follows the circle too:** its Day is dawn, day, dusk (it was night, day, night); its
  Night is dusk, night, dawn.
- **The switch is named for what it is and does:** "Day. Switch to night." (its label and hover).

Decided where the design was open:
- The moon's phase is the phase at the moment the session starts (a Night session at noon shows
  the moon as it is now). The seas are fixed (their places are the real maria, drawn the same
  every time).
- Once chosen, the setting is kept as `day` or `night`; there is no way back to "the device".
- Pictures outside a session (scene thumbnails) follow the setting as it changes; only a playing
  session keeps its sky.
- Space has no horizon: by Day the luminous body crosses as now; by Night the moon crosses in its
  place, the colours cool.
- Only a tap fades; the first paint takes the theme at once.

# The editor's header: one menu, the length as the one stepper, the overrun on the score (2026-11-30)

Shawn: Restore and Save beside the length are noise; they belong in a "…" menu by Play, and Save is
really "Save as". A length too short should show on the score (draw the end where it falls; mark in
red what cannot do its job), not as words in the header. The length is a time like any other: use
the standard − value + stepper, DRY.

- **More (…)**: an icon button just left of Play, on the editor's header. It opens a small menu
  under it of what can be done to the whole score that is not Play. Today it holds two:
  - **Save as…** — the title becomes a name field (the first free name, chosen); Enter saves, Esc
    leaves it a draft. Offered for a draft with changes, as Save is now; the word "Save" goes.
  - **Restore** — the draft's changes go, with Undo. Offered for a draft with changes.
  An item that cannot be done is not offered; with nothing to offer, the … is not shown (as Save and
  Restore are hidden now). Esc or a tap outside closes the menu. It is a list of buttons (role menu,
  arrow keys move, Enter chooses).
- **Length**: the header's length is `lenStepper` (the sheet's − value + pill), not its own field.
  A piece, which has no length of its own, still shows its range as text.
- **Overrun on the score**: when the length is less than the score needs, the score is drawn at
  what it needs as now, and the end is drawn where the length falls: a short red bar across the
  line there, stamped with the length. Each item that starts at or after the end, or a silence or
  fill that runs past it, is drawn red (its glyph ring and its words). Hovering the bar says "needs
  at least 3m". The header's "needs at least …" line goes. Play stays disabled, as now.

Language check
- Words: "Save as…" replaces "Save" on the score (the sheet's Save for a part, "Save as your own",
  is unchanged); "More" names the … (its aria-label/title). "Restore" unchanged. No other new word.
- Kinds: none touched.
- Kernel: the menu is a place for actions that exist; no new action. The stepper is the existing one.
- Second paths: removes one — the header's own length field (a second time input) becomes the stepper;
  removes the second statement of the overrun (header text) in favour of the score.
- Holes: the … is a new UI form; it will be where later whole-score actions go (export, duplicate),
  so they don't each grow a button.

## Review (orin): approved with changes, taken

- One word: the score's item is **Save as your own…** (the part's "Save as your own" is the same
  action; the "…" because this one asks for a name).
- What cannot be done yet is left out of the …; with nothing in it, the … is not shown.
- Naming commits by Enter or by a ✓ beside the field (no longer by pressing Save again).
- The end bar's hover reads in the stepper's format ("needs at least 3m").
- Open: a part's sheet still has Save and Restore as icon buttons in its header, the score has them
  in More. Same verbs on the same kind of thing in two forms; orin recommends the sheet take the
  same … menu. Not done in this round.

# The score is its own sheet: no side panel for the whole score (2026-11-30)

Shawn: the whole score's side panel repeats the header (name, dot, Play, length). Drop it; the
editor's header *is* the score's sheet. Selecting the whole score opens nothing and covers nothing.

- **The header is the score's sheet, drawn by the sheet's own code** (one renderer, two places: the
  side panel for a part, the page's head for the score). Top line: Back, the glyph, the name, its
  changed dot; at the right, More (…) and Play. No Close (it is the page).
  - The name: a draft's is what it is a draft of (not editable, as now); yours is the sheet's name
    field (type to rename), as in any sheet.
- **Under it, the score's properties, as the sheet draws them**: Length (Exactly | Fill, and the
  − value + stepper when exact), Repeat (− n× + | ∞), Notes (the growing line). Across they sit in
  one wrapping row; upright they stack, and fold away behind a small "Details" toggle so the score
  keeps its height (folded by default on a phone, open on a wide screen; the choice is kept).
  Each has its changed dot, as in a sheet. The kin strip shows here when the score is yours, as the
  panel showed it.
- **More (…) is the sheet's foot too**: Save as your own…, Restore, Duplicate, Delete (each greyed
  when it cannot be done; Duplicate and Delete only for yours, as now). The panel's foot goes for the
  score.
- **Selecting the whole score opens nothing.** The score itself is no longer a thing the panel
  shows: a tap on empty canvas closes any panel (selects nothing); a tap on the title goes to its
  name. Keyboard selection that reached the root (e.g. Esc up from a part) stops at nothing.
- A part's sheet: unchanged now. It takes the same More (…) for its Save as your own / Restore /
  Duplicate / Delete in the next round (orin's open line from the last review).

Language check
- Words: no new words. "Details" names the fold (upright only) — a label, one meaning. Length,
  Repeat, Notes, Save as your own…, Restore, Duplicate, Delete, More: all existing, one meaning each.
- Kinds: score only; every verb it had (rename, repeat, length, notes, save, restore, duplicate,
  delete, play) is still reachable, in one place each.
- Kernel: none; the sheet renderer gains a place to draw into.
- Second paths: removes three (name, Play and length said twice; Save/Restore in two places for the
  score). Selection of [] goes away as a state that opens a panel.
- Holes: a part's foot still differs from the score's More until the next round.

## Review (orin): approved with changes, taken

- No fold and no "Details": the properties sit in one wrapping row, upright too.
- The selection is a part or nothing, by construction: `select` refuses [], and an edit that
  returns the root selects nothing. (Esc was never "up to the root"; that claim is withdrawn.)
- Nothing twice: the page's own title, dot, Play and length markup are gone; the sheet code draws
  them (`renderPage`). The length row has no "the root's is in the header" exceptions; a score
  that holds nothing to stretch shows its length as a range, wherever it is drawn.
- One renderer, no `isRoot`: the header differs only by place (page: Back, the large Play; panel:
  Close) and by what the thing is (a draft asks for a name; Duplicate and Delete are greyed for a
  draft). So a part's sheet takes More (…) in this round: Save as your own, Restore, Duplicate,
  Delete; its foot goes. Duplicate and Delete of the open score are `duplicateAt([])`/`deleteAt([])`.
- No special tap on the title: a name that can be typed is a field, and a tap focuses it.
- After the build (orin's check against the design): Length now comes before Repeat; Delete is red
  again (in the menu); the page's head is not redrawn while one of its fields is being typed in;
  what can be selected is one rule (`selectable`: a part or nothing), used by `select` and `edit`;
  the old foot's styles are gone. Kept, with reasons: `deleteAt([])`/`duplicateAt([])` dispatch on
  the empty path (the open score is a different thing to delete or copy, not a branch on where it
  is drawn); "Save as your own…" keeps its "…" for a draft only, as the earlier review asked (it
  asks for a name; a part's is in its field); Play is greyed only on the page, where the length is
  given and can be too short.

# Duration: one control, typed (2026-11-30)

Shawn: "Length" should be "Duration"; the row is too many controls (Exactly | Between | Fill, then
one or two − value + pills and "to"). Durations are h/m/s values, ranges (two of them), and fill
(take the time it is given). Make it one control.

- **One pill: − value +**, the value typed. What is typed is the duration in its one notation, the
  same one it is shown in everywhere (names.ts `fmtLen`/`fmtRange`):
  - `20m`, `1h 30m`, `45s` — exactly this long;
  - `5–10m` (or `5m-10m`, `5m to 10m`) — between these, chosen by chance each time;
  - `fill` — takes the time its place gives it.
  A form its kind does not take (KIND[k].lengths) is refused with a hint naming the ones it does
  ("A practice is a duration or fill: try 20m or fill").
- **− and +** step an exact value (as `lenStep` does now); on a range they move both ends, keeping
  its width; on fill there is nothing to step, so they are not shown (the pill is the word alone).
- **Finding the forms without buttons**: the field's placeholder and title say what it takes
  ("20m, 5–10m or fill", per kind); the guide's table says it once.
- A score that holds nothing to stretch still shows its duration as a range of text, not a control
  (it is set by what it holds).
- The segmented Exactly | Between | Fill buttons go; so do the second pill and "to".

Language check
- Words: "Duration" replaces "Length" as the UI word for the property, everywhere it is shown (row
  label, hints, guide, aria-labels). "fill" stays (already the word, used in the notation and the
  guide). "Exactly"/"Between" go as UI words (the forms are said by the value itself).
  Open: the code and the stored property key stay `length` (and `LengthForm`, `fmtLen`); renaming
  them changes the saved-data format. One meaning, two spellings across the code/UI line: is that
  acceptable, or rename with a migration?
- Kinds: every kind with a length; the forms each takes are unchanged (KIND[k].lengths).
- Kernel: none; parse and format of the existing notation gain ranges and `fill` (one grammar for
  what is typed and what is shown).
- Second paths: removes one (form chosen by buttons and value typed separately → one typed value).
- Holes: none opened.

## Review (orin): approved with changes, taken

- Fill is found without hover: while the field is typed in, what this kind takes is said under it
  ("20m or fill (a piece)"), and the same words when a value is refused. A score's fill says it
  makes a piece.
- One table: the hint, the refusal and the title come from KIND[k].lengths (`durationHint`); the
  form labels, titles and LEN_HINT are gone.
- The range grammar is pinned (tests): a bare left end takes the right end's unit; put in order;
  equal ends are exact; `-` and `to` are read, `fmtRange`'s form is shown.
- ± on a range moves both ends by the step at its start; − stops before the start goes under 5s.
- The rename (`length` → `duration` in code and saved data, with a migration) is its own commit,
  after this one.

# Duration: its forms shown, not explained; a practice of a range (2026-11-30)

Shawn: the pill resizes (fixed: a steady width); "why can't I do a range on the main score?"; the
help line under it is a sign of a missing affordance.

- **The forms are a choice on the pill, not a hint.** The pill is − value ▾ +. The ▾ (inside, after
  the value) opens the same menu More uses, listing the forms this kind takes, each with the value
  it would become: "Exactly 20m", "Between 20–30m", "Fill" (a score: "Fill (a piece)"); the current
  one is marked. Choosing one sets it (exact→range keeps the start and adds a step's width;
  range→exact keeps the start; fill→exact/range starts from what it is laid out at). Typing in the
  value still works, in the same notation; a refusal's toast names the forms. The help line goes.
- **A practice can be a range** (KIND.score.lengths gains `between`): each time it is played, its
  duration is drawn between the two ends (as a random silence's is). In the editor it is laid out
  twice, at its shortest and longest: it fits when it fits at its shortest; a fill shows its range
  (5–15m); a time stamp after the first fill, which differs between the two, is left out; END shows
  the range (20–30m).

Language check
- Words: "Exactly", "Between", "Fill" (the forms, already the kind table's LengthForm and the old
  buttons' labels), back as menu items. No new word. The ▾ is a form of the existing menu.
- Kinds: score gains the `between` form every timed kind may have; nothing else.
- Kernel: none; drawing a length between two ends exists (silence); the root uses it.
- Second paths: none added; the hint line (a second explanation of the same forms) goes.
- Holes: closes one (score was the one timed kind that could not be a range).

## Review (orin): approved with changes, taken

- The rule, said once: a score's duration is the time it is given when it is played as the whole;
  inside another, its place gives it time (true of exact already; a range adds nothing new there).
- Not laid out twice: `layout` takes a number or a range. Without `draw`, it is laid out at the
  longest and the existing "not known" marks the rest: each fill shows its range, times after a fill
  are left out, the whole's END shows the range. It fits at the shortest. Playing, the range is drawn
  once by the same `draw`. `lengthOf` gives the range.
- The ▾ items are word and value ("Between 20–30m"), so the menu teaches the notation; the hint line
  is gone.

# The timeline's start and end; Play when too short (2026-11-30, Shawn's asks)

- START above 0m:00s and END above the end's time: the two times that matter most, said in words.
  They take no room (the times line up with their items either way). Too short, END is over the red
  bar where the duration falls. A duration not known yet (a range) shows END over its range.
- Too short to play, Play is the error's red (the colour of the bar and of what cannot do its job),
  disabled, titled with what it needs. Not a new state: the same "too short" the score draws.

Language check: "start" and "end" are already the words for these times (the notation's 'end'
stamp, `closingAt`'s "the end"); red is already the one colour for "cannot do its job". No new
word, kind or form.

## Build review (orin), taken
- fill → a time starts from the time it is laid out at; `takesLength` uses `formOf`; the ▾ label
  and the refusal come from the kind table (`durationForms`, the kind's own name); the guide shows
  the real pill (`durationPill`, one control in both); "Length" gone from the guide; `layout` takes a
  range only (exactly 20m is 20–20m); the head's redraw-on-leave listener is added once.
- Next, its own commit: the rename to duration in the code and saved data.

## The rename (orin's first review, item 1): done
The property, its type and forms are `duration` in the code and in saved data (version 5; a
version-4 store's `length` is read as `duration`, an object's own and a sound's in its choices,
by `renameDuration`). `fmtSeconds`/`parseSeconds` say and read a number of seconds;
`fmtDuration`/`parseDuration` a duration (exact, a range, or fill). Layout's own `len` and
`length` (the time an item takes when laid out) are not the property and keep their names.

## One name: bellsilence (2026-11-30)

`bellsynth` was the app's first name; everything it keeps now goes by `bellsilence`. Before the first
paint, head.html moves each localStorage key under `bellsynth.` to the same key under
`bellsilence.` (one rule, by prefix), and src/uncaught.ts tells the person if that could not be
done. Added pictures and sounds move from the `bellsynth-assets` IndexedDB store to
`bellsilence-assets` the first time it is opened; the old store is deleted only once every file is
in the new one. Bell files are written as `bellsilence-patch`; files written as `bellsynth-patch`
still open. The reference recordings (refs/audio) are no longer kept in git; their sources are
listed in refs/audio/CREDITS.md. REVIEW.md, a dated record, was removed (its history is in git).

## Nebulae (2026-11-30)

### What it is
A nebula is a density field D(x, y, t) >= 0, evaluated per pixel in a fragment shader, turned into
light (emission) and shade (transmittance), and composited over the scene:
`result = background × T + E`. No meshes, no images.

### The library: `src/nebula/`, independent of the app
- `types.ts`: a `Nebula` (serializable JSON): `seed`, `family` or explicit `forms`, `place`
  (x, y, scale, aspect, rotation, depth), `turbulence` (warp, broad, fine, strands, strand angle),
  `light` (outer, inner colours; glow; absorption; core threshold), `motion` (breathing, evolution,
  drift). Every number continuous; no GPU state in it.
- `forms`: the geometry words, four of them, each with a sign (+ gas, − cavity):
  - **lobe**: a soft ellipse (centre, radii, rotation, peak, falloff);
  - **filament**: a soft curve with a width profile and taper; a wide one is the spec's "sheet",
    so there is no separate sheet (one form, a width);
  - **shell**: material around a radius, with angular coverage and irregularity;
  - **spiral**: arms around a centre (count, tightness, width), with a core.
  A cavity is any form with a negative sign (multiplicative removal by default, clamped below 1).
- **knot**: the one light word: a small local illumination, gated by the density around it (never
  glows in empty space). Not a form: it adds light, not gas.
- `presets.ts`: the six families (Diffuse Cloud, Cosmic Ribbon, Hollow Shell, Stellar Pillars,
  Spiral Vortex, Ghostly Veil) as seeded compositions of forms and knots, with the spec's default
  numbers and colour pairs. Same seed, same nebula; another seed, a variant.
- `shader.ts`: one fragment shader (WebGL2, WebGL1 fallback), fixed bounded arrays of form and knot
  descriptors as uniforms (no recompiling on a change); value noise, 4-octave fBm with rotation,
  domain warp, directional strands; the spec's emission (diffuse, core, strand), absorption,
  tone mapping `1 − exp(−E·1.55)`, linear colour mixing; no `pow` of a negative base.
- `renderer.ts`: `createNebulaRenderer()` → `{ backend: 'webgl2' | 'webgl1' | 'none', render(nebulae,
  frame) → a canvas to drawImage }`. Renders at a fraction of the scene's size (half by default),
  premultiplied (rgb = E, a = 1 − T), so the 2D scene composites it with plain source-over. Handles
  context loss (falls to 'none' until restored).
- Time: `frame.time` seconds (wrapped to stay precise), `frame.breath` −1..1 from the host (the
  nebula never imposes its own breathing period), evolution and drift independent of breathing.

### In the app
- **Space**: a sky of its own each play, composed from the play's seed (drawn when it starts; Resume
  keeps it, Again draws anew): one or two nebulae of any family, placed, sized and lit by chance, now
  and then only a faint veil. There is no reason to see the same sky twice; a nebula drifts across with the farthest stars, at one pace in seconds
  (`s.at`), coming back in at one side after it leaves by the other (a practice may have no end), its
  colours turning cool → warm with `progress` as now, breathing with `s.breath.expansion`; sometimes
  none, for the empty sky's sake.
- **Earth**: a faint Ghostly Veil far behind the planet, low glow, no knots, so the planet stays the
  subject.
- **Fallback**: with no WebGL ('none'), Space draws its present three gradients; this is said by the
  renderer's `backend`, not claimed equal. A shader that fails to compile is an error under the
  error policy (the user is told, with the details), then the fallback.
- **Reduced motion / still pictures** (sheet thumbnails): the nebula at its time 0, no drift.
- **Cost**: measured on this Mac (frame time with and without), half resolution by default, octave
  count and resolution lowered if a frame runs long.

### Explorer
The guide gains a Nebulae section: the six families as a contact sheet of seeded variants, drawn by
the real renderer, with a seed button and the high-level sliders (size, aspect, curvature, cavities,
turbulence, wisps, density, knots, glow, breathing, evolution, drift), and a density-only view.

### Phases (each shipped and looked at before the next)
1. Forms, noise, warp, light, compositing; the six families; Space uses it.
2. Motion: breathing from the host, evolution, drift, traversal; Earth's veil.
3. Explorer in the guide; cost measured and tuned.

Language check
- Words: "nebula" (already Space's word); forms **lobe, filament, shell, spiral**; **knot** (light);
  **cavity** = a form with a negative sign, not a kind of its own. The spec's **sheet** is dropped:
  in this app "sheet" is the property panel, and a wide filament says it. The six family names are
  the spec's, used only in the library and the explorer, not in the app's UI.
- Kinds: four forms and one light; every form takes the same verbs (placed, scaled, signed, warped,
  animated); every family is a composition of them (no family has its own renderer).
- Kernel: new, self-contained (`src/nebula/`), depends on nothing in the app; the app depends on it
  through `render(nebulae, frame)`.
- Second paths: none. The 2D fallback is the present gradients, said to be a fallback; there is no
  CPU copy of the density maths.
- Holes: Earth gains a nebula; Space's gradients become the fallback.

### Review (orin): approved with changes, taken
- Forms: the kernel is **lobe + filament**, each signed. A shell is a filament on an arc; a spiral
  is a preset (a core lobe and filaments along spirals). If the general curve proves too costly in
  the shader, the shell comes back as a form, with the measurement that says so.
- A negative sign has one meaning: removal, multiplicative, clamped below 1. No second mode.
- A `Nebula` holds forms and knots only; a family is a function `(seed) → Nebula` in presets.ts.
- `light` → `colour` (Light is already the scene's light source); knot stays the only light word.
- The host's breath is `s.breath.expansion`, 0..1, taken as is.
- Still pictures and reduced motion are `s.still`: the nebula follows it.
- WebGL2 only: backend `'webgl2' | 'none'`.
- One shared GL context for everything (the player and every sheet thumbnail); `render` returns the
  same canvas each time, so the caller draws it before the next render. Context created with
  `premultipliedAlpha: true`, `preserveDrawingBuffer: false`.
- A compile failure is reported once a session (`fail()`), then the fallback; context loss falls
  back quietly until restored.
- Tests: presets deterministic, uniform packing within bounds, parameter maps; the shader text is
  linted (no `pow` of a possibly negative base). No headless GL in `npm run check`.
- Fixed uniform arrays, sized and stated: 12 forms, 6 knots.
- Phase 1 ends with the cost measured, before Space depends on it.

### As built (phase 1 and 2)
- `src/nebula/`: types, pack (pure, tested), shader, renderer, presets; `src/studio/nebulae.ts` holds
  the app's one renderer and reports a failure once.
- Forms are lobe and filament only; the shell is five arcs (filaments), the spiral is filaments
  along spirals; the bounds are 12 forms and 6 knots.
- Dense gas dims its own light (emission × e^(−absorption·D/2)).
- Thin gas breaks into wisps: ridged noise erodes every form's edge, so nothing ends in a smooth
  outline (a blob of paint is the failure this prevents).
- A form may be part **dust** (0..1): dust gives no light and shades the light behind it, so a
  column stands dark against the lit cloud it is in, and over empty sky it is not drawn at all. Only
  dust darkens: gas adds light and hides nothing. A knot lights the gas near it, the edges of dense
  gas and the thinning rims of dust most (the faces turned to it). The pillars are dust in a lit cloud.
- The stage draws one sky full frame for looking at it: `stage.html?n=1#s=scene&name=space&seed=3`.
- Premultiplied output with alpha at least the light, so the colour is a valid premultiplied one
  over the dark sky the nebula is always drawn on.
- Motion: breathing (size and glow) from `s.breath.expansion`, evolution (the texture's time),
  drift (a slow wander); Space's nebulae also cross with the farthest stars. `s.still` holds time at 0.
- **The stars drift** wherever the real stars are drawn (every scene's sky, and the watch's), across
  at a constant pace in seconds into the practice (`Signals.at`), not by `progress`: just to be seen
  moving, like clouds, the near layers fastest (0.4% of the shorter side a second) down to the far
  (0.05%), so the parallax is plain. Across, the sky is one turn of the view's width: a star that
  drifts off one side comes back in at the other, so it drifts forever. Reduced motion: at rest.
- Cost, measured in Chrome on this Mac: the CPU side of 6 family views and both scenes is 1.3 ms a
  frame (median), 1.7 ms at p95; the GPU work runs at half the canvas's CSS size.
- Still to come: phase 3, the explorer in the guide.

## Usability round (2026-11-30): the 22 findings of the first-time user review

Source: the report "Bell & Silence — first-time user review". Numbers are its rows.

### Nothing lost by accident (1, 2, 3, 13)
- **Undo is always there.** The undo history is the store's (whole-store snapshots, 80 deep); it
  already outlives the editor. ⌘Z / Ctrl+Z now works on every view, not only the editor. A toast
  that offers Undo no longer times out: it stays until the next change or until dismissed (its
  ✕), so the offer is there as long as it is true. No new Undo button: the toast is the one place
  Undo is offered, and ⌘Z its key.
- **Switching what a practice is based on keeps what you wrote.** `rebase` already keeps a name you
  gave it; it now keeps a description you gave it the same way (notes), so "Evening sit" never
  takes Breathe's words. The contents still follow the new base (that is what switching means).
- **The kin row says what it is.** It gets a visible label, "Based on", at its start (the word the
  sheet already uses, as the row's aria-label and the chips' titles). The chips keep their order
  (catalog order); the current one is marked, not moved first (17).
- **Delete is undone like any change**: the toast's Undo now lasts (above). No confirm dialog.

### Saved means saved (4, 20)
- The dot after a name means one thing: **not saved yet** (a draft). A saved practice based on a
  built-in, with changes of its own, shows no dot; its "based on" is said by the kin row. A small
  gap separates the dot from the name.

### Things go where you expect (5, 6, 22)
- **Adding from the catalog** puts the item after the selection (or at the end when nothing is
  selected), selects it, and the toast says where: "Added Space after Breath." (with Undo).
- **Dragging to the far left** drops before the first item at the score's own level, not inside
  the first group: the drop target before a group's first item belongs to the outer level when the
  pointer is left of the group's own start.
- **Catalog rows** show a + on hover/focus and their title says "Add Space"; nothing else changes.

### The player explains itself (7, 12)
- The strip's icons get titles and labels ("Breath, a bell", "Gentle breathing", "Breathing off");
  the one that is a toggle is a real button with aria-pressed; the rest are not buttons.
- **Done ends a session, and says so** (it was Back; see "Leaving the player"): the toast "Session stopped at 3:12." offers **Resume**, which
  plays on from that moment. (One new word, Resume; Back stays the one way out.)

### Home orients a newcomer (8, 9, 10, 11)
- Your own practices first, in **Practices**, before the built-ins; no italics.
- One line under the title: "Open a practice, choose how long, and press Play." (moved up from the
  foot of the page, not added).
- A caption under each heading: Practices — "Sessions to sit with."; Pieces — "Parts to build your
  own practices from."
- A **?** at the top of Home, beside the day/night switch, opens the guide.

### Polish (14, 15, 16, 18, 19, 21)
- The bell **Breath** is renamed **Hush** (its id stays `bell:breath`; only the name changes), so
  "breath" means breathing. Saved data names ids, so nothing migrates.
- The bell sheet's Tone section starts folded.
- Sheet titles take the free width before truncating.
- Things that take no time (texts, images) show no "0s" in the catalog.
- Search with no result: "Nothing matches ‘rain’."
- Closing a panel clears the selection's highlight (Esc's order is unchanged).

Language check
- Words: **Based on** (existing, now visible); **Yours** (new heading; "your own" is the existing
  phrase in "Save as your own", so it is that word); **Resume** (new, one meaning: play on from
  where Back ended); **Hush** (a bell's name, data, not a UI word); **?** (the guide, already a
  word on the site). Dot: one meaning, unsaved. No second Undo.
- Kinds: none added. Verbs: add (now says where), undo (one place, longer), resume (the player).
- Kernel: rebase gains "keeps own notes" by the rule it already has for the name.
- Second paths: Undo stays one toast + ⌘Z; the instruction line moves, not copied.
- Holes: closes "undo is gone after the toast", "dot means two things".

### Review (orin): approved with changes, all taken
1. Undo is a lasting control: an Undo button in the header (studio and Home), greyed when there is
   nothing to undo, its title naming what it undoes (the undo stack keeps `{snapshot, label}`).
   The toast keeps its timeout and its Undo; ⌘Z works on every view, and on Home it toasts what
   it undid. (The one toast slot means a non-expiring toast would be replaced anyway.)
2. The dot keeps its one meaning, "differs from what it is based on" (DESIGN's table): a practice
   of your own is its own base and shows no dot. This brings the code back to the design.
3. Not Hush (a verb already: Pause hushes, B.hush): the bell Breath becomes **Whisper**, checked
   unused first.
4. What stays yours across a rebase is said once: `OWN = ['name', 'notes']` in model.ts, used by
   rebase and restorable.
5. Yours and Resume are existing words (the Yours kind; the player's resume), reused.
6. One function decides where new things go (add, duplicate, paste): after the selection, at its
   level (after a selected group, not into it); at the end with no selection. The drag's drop
   line indents to the outer level at the far left, so it shows where the item will land.

### As built
- Built as reviewed, with one difference: with nothing selected, a new thing goes before the
  closing bell (as before), not at the very end, so a practice still ends on its bell; the toast says where.
- Found while testing it live: the toast took no clicks at all (`pointer-events: none` on the whole
  toast), so every Undo and Resume on a toast went through to the score behind it. That, not the
  timeout, is why Undo seemed to expire in the user test. A shown toast now takes clicks; an offer
  to act stays 8 s.
- The player's "icons" were its three volumes; each now has its name under it and says on or off.

### Build review (orin, after the merge) and what was done about it
- Restore kept only the name: it now keeps what you wrote (OWN: name and notes), one rule
  (`ownOnly`) used by restoreAll and rebase; tested.
- `light` had come back as a shader word: it is `tone` (glow, absorption, core); knot stays the only
  light word.
- A failure was told from a browser without WebGL2 by matching the error's text: now `problem` is
  set only when building the shader fails; no WebGL2, and a context lost while building, are not
  failures (the latter is built again when the context returns).
- Two Based on labels could share an id: each has its own.
- `sectionOf` took a flag: Home's Yours is decided where the list is drawn (`listedIn`).
- Space was the same sky for every practice: `Signals.seed`, the practice's own number (from its
  id), picks one of six skies (a cloud and a ribbon; a shell over a veil; a vortex; pillars and a
  cloud; a ribbon alone; a quiet veil), the same each time that practice plays.
- Kept, as decided: ? opens How it works on Home (the guide is the design reference, not help);
  How it works no longer repeats the Practices caption. Undo reaches back across practices and
  shows the change where it was made (the editor goes to that practice), saying what was undone.
  Duplicate already puts the copy right after the original, the same place whereNew chooses.

## The real sky (2026-11-30)
Space and Earth's deep shows the real stars of the winter sky around Orion (src/studio/scenes/stars.ts):
about 90 stars to magnitude 4.5, each at its J2000 place (stereographic, east to the left), its
brightness and its colour (B−V). They lie in four layers by their real distance (to 60, 250 and
800 light years, and beyond), and the layers drift against each other, the nearest most: across
over the practice, and slowly about. The constellations stay themselves; the sky has depth.
Every sky draws these same stars, one renderer (`drawStars`, `starsAt`): the deep of Space and
Earth, and the night of Hills, Mountains and Ocean (above the horizon, the low ones fainter; the
Ocean's reflections are of them). No new word: a pure change of what a scene draws, so no orin
review.

## The app on phones (2026-11-30)
Capacitor 9 wraps the site (dist/site) as a native app for iOS (ios/) and Android (android/),
id `com.healtoletgo.bellsilence` (was io.github.shawnvincent.bellsilence until 2026-12-02), configured in capacitor.config.ts (type-checked and
linted with the rest). `npm run wrap` builds the site and copies it into both (`npm run ios` opens it
on the simulators; see The npm commands); open ios/App/App.xcodeproj in Xcode or android/ in
Android Studio to sign. The web app is the
same app: nothing in src knows it is wrapped. Native additions, iOS only so far: the audio session
is `playback` (bells sound with the silent switch on) mixing with other apps, and background audio
is declared, so a session goes on with the screen locked.
Not yet: app
icons and splash, fonts bundled rather than fetched, and store signing.

## Bell & Silence on the wrist and the Lock Screen (design for review)

Asked: iOS supports Live Activities; an Apple Watch app plays meditations with simplified versions
of the animated pictures; browse existing practices and start one from the watch; browse bells and
play one from the watch.

### What exists
- The app is a web app (TypeScript, src/) wrapped by Capacitor 9 (ios/, android/). Nothing in src
  knows it is wrapped. Words: practice (a score that is not a piece), piece, bell, Play (one verb
  for a practice and for a bell: on a bell it strikes it), Pause / Resume, scene (the picture a
  practice shows: hills, mountains, ocean, space, earth...), session (one play of a practice).
- Bells are synthesised in JS (a worker renders PCM per bell patch); a practice is laid out by
  `K.layout(S, id, duration)` into timed events: bell (id, t), breath phases, text, sound files.

### The design
### One bridge: `src/native.ts`
A single module, the only place src knows about the native shell. It detects Capacitor
(`Capacitor.isNativePlatform()`); on the web every call is a no-op. It registers one local plugin,
`Native` (Swift, in ios/App/App), with three calls:
- `session(state)`: the session's state as it changes: `{ id, name, scene, state: 'playing' |
  'paused' | 'ended', startedAt, endsAt, at }`. The player calls it where it already changes state
  (start, pause, resume, end). On iOS it drives the Live Activity.
- `catalog(c)`: what the watch can offer, sent after the store changes (debounced) and at launch:
  `{ practices: [{ id, name, notes, scene, length, events: [{ t, bell }], breath: [{ t, phase,
  len }] }], bells: [{ id, name }] }`. Each practice is laid out once at its default length (a
  range takes its middle).
- `bell(id, wav)`: a bell's sound, rendered by the existing engine at 22.05 kHz mono, trimmed
  below −60 dB, as WAV (the export path already makes WAV). Sent for each bell the catalog uses,
  again when its patch changes (keyed by a hash of the patch, so unchanged bells are not resent).
Native errors come back as rejected promises and reach the user through `fail()` like any other.

### Live Activity (iOS 16.2+)
A widget extension `Session` with `SessionAttributes { id, name, scene }` and
`ContentState { state, startedAt, endsAt, at }`. Lock Screen: the practice's name, the time left
counting down by itself (`Text(timerInterval:)`, no updates needed while it plays), "paused"
when paused, and a simplified picture: the sun on its arc over a hill line (or the moon and stars
for space/earth), its place from the progress. Dynamic Island: compact = leaf mark + time left;
expanded = name, time left, the arc. Ended: shows "complete" and is dismissed after a minute.
No buttons in it (no new action); tapping it opens the app.

### The watch app (watchOS 11, SwiftUI, companion to the iOS app)
Gets the catalog through WatchConnectivity (`updateApplicationContext` for the catalog,
`transferFile` for bell WAVs); keeps them, so it works without the phone nearby.
- Home: two sections, Practices and Bells, as in the app.
- A practice row opens it: name, notes, length, Play.
- Play: a session on the watch itself, in a mindfulness `WKExtendedRuntimeSession` (it stays
  running with the wrist down). Bells sound from the watch speaker at their times, each with a
  haptic tap (heard and felt). The picture is a simplified scene drawn with SwiftUI Canvas +
  TimelineView: sky gradient, the sun crossing its arc over hills (space/earth: dark sky, stars,
  the body crossing); with breath events, a circle that swells and settles with the breath. Time
  left under it. Pause / Resume, and the crown-side back ends it (as Back does in the app).
- A bell row: Play strikes it (sound + haptic). Nothing else.
The watch does not edit anything and does not start a session on the phone.

### Language check
- Words: no new word in the UI. Practices, Bells, Play, Pause, Resume, paused, complete: all the
  app's own. "Live Activity" is Apple's name for the surface, not a word in the app. `Native`
  (the plugin) and `native.ts` are code names for the one boundary.
- Kinds: none added. The catalog is a projection of practices and bells (read-only), the watch's
  "practice" is the app's practice laid out; a bell is the app's bell rendered.
- Kernel: reduces to layout (existing) + render (existing) + three messages across one boundary.
- Second paths: the watch's player is a second player (Swift). It plays only bells at times and
  breath phases from the same layout, so timing is decided once (in layout), not twice. The watch
  picture is a second drawing of scenes, deliberately simpler; scene keys are shared.
- Holes: the watch cannot play sound files, texts or guided voice in a practice (they are
  skipped; a practice that is only those shows "Play this on your phone"). Pieces are not offered
  on the watch (practices only), and nothing can be edited there.

### Review (orin): approved with changes, taken
- Scene is a timeline, not a field: scenes travel as image events; the Live Activity shows no
  scene (the sun's arc only). A photo or a colour scene is drawn as hills on the watch (a hole).
- One events list in the layout's own shape (bell, breath, image), not two lists.
- Practices are laid out exactly as Play lays them out (the same draw), and ones that do not fit
  are left out; a practice with nothing the watch plays is left out (no "play this on your phone").
- States are the app's: playing, paused, complete; leaving is `playing(null)` (dismissed at once).
- The position is said once: `{ id, name, state, at, length }`; Swift stamps it when it arrives.
- `playing`, not `session` (that word already names the breath/heart settings in code).
- One change to the review: a practice's bells are its own instances, not the catalog's, so
  sounds are keyed by the bell's sound (a hash of its patch): events and the Bells list both carry
  that key, and every key gets a WAV.
- Holes, named: the watch has no Resume after leaving, no End, no Again; texts, guided voice and
  sound files are skipped (timing is unchanged, as layout is).

### As built
- src/native.ts: three calls (`playing`, `catalog` as JSON, `bell`), iOS only (no plugin on
  Android: nothing to tell). The catalog also carries the real star chart (`stars.ts`'s `chart()`),
  so the watch draws the same sky. Sent 3 s after launch and whenever the app is put away; bell
  sounds once each to a watch (remembered in `bellsilence.watch.bells` with the ids of the phone and
  watch, so a restored backup on another phone, or another watch, gets them all; on iPhone the
  phone's id is kept beside the bells it holds, and the watch asks for what it lacks): 22.05 kHz mono, trimmed, ≤ 20 s.
  Nothing is laid out or rendered for a watch until the shell says there is one (`watch()`: paired on
  iPhone, connected on Android, or one this phone has sent to before). A phone that can never have one (Android with no Wear OS, an iPad)
  is asked once a run, with one note in the log.
- A watch's session the phone cannot read is never lost: it is kept on the phone as it came
  (`bellsilence.watch.unread`, with its draw), then the watch is told it arrived, so those after it
  are not held up; the person is told once, and a version that can read it takes it in.
- The draws the watch's practices were laid out from are kept (`bellsilence.watch.draws`): the last
  five of each practice, none of a deleted one. A session of an older one is still kept, as one item
  of the length played, or with the draw it carries.
- iOS: NativePlugin (Live Activity by ActivityKit; the phone keeps the catalog and sounds and
  passes them on with WatchConnectivity, again whenever a watch is paired or the app installed),
  registered by BridgeViewController. Widget extension `Session`; watch app `Watch` (watchOS 10+,
  mindfulness runtime session; bells heard and felt).
- One sentence added on the watch, for when nothing has arrived yet: "Open Bell & Silence on your
  iPhone."
- Verified: every target compiles; on the iPhone simulator the catalog (11 practices, 8 bells) and
  12 bell sounds are kept; on a watchOS 11 simulator the watch lists them from the same files; the
  watch's scenes render (real stars included). Not verified: a Live Activity on screen, a session
  on a watch, the phone-to-watch transfer (simulators cannot pair without the watchOS 26.2
  platform), sound and haptics on a real watch.

## Pause / Resume on the Live Activity (design for review)

Asked: the Live Activity (Lock Screen, Dynamic Island expanded) gets the session's Pause / Resume.

### What exists
- The player has one button under the scene: Pause while playing, Resume while paused, Again when
  complete; one function, `togglePause()` (src/studio/player.ts). Space and the media key also
  press it.
- src/native.ts is the one boundary with the shell: three one-way messages out (`playing`,
  `catalog`, `bell`), nothing back but failures. The Live Activity is drawn from `playing`'s state
  `{ id, name, state: playing | paused | complete, at, length }`, stamped on arrival.

### The design
- The Live Activity shows the same button as the player, for the same states: Pause while
  playing, Resume while paused; none when complete (Again is not offered there: starting over
  is done in the app). One App Intent, `PressPause` (iOS 17+, a LiveActivityIntent, so it runs in
  the app's process), labelled by the state it is drawn for.
- One message back across the boundary: the shell tells the page the button was pressed:
  `pressed('pause')` (a Capacitor listener event `pressed` with `{ button: 'pause' }`). The page
  answers exactly as if its own button were pressed: `togglePause()`. Nothing else changes state;
  the player then sends `playing(...)` as it always does, which redraws the Live Activity. So
  the state is decided once, in the player; the shell never changes the activity itself.
- Wiring: main.ts gives native.ts the player's press (`installNative({ pause: togglePause })`),
  so native.ts imports nothing of the player and the player nothing of the listener.
- The intent reaches the plugin through NotificationCenter (one name), as the intent and the
  plugin live in different objects of the same process.
- Below iOS 17 the activity has no button (as now).

### Language check
- Words: Pause, Resume: the app's own. `pressed` (event) and `PressPause` (intent): code names for
  "the Pause/Resume button was pressed", one meaning; `button: 'pause'` names which button (the
  only one today). No new UI word.
- Kinds: none.
- Kernel: a second place to press the existing button; reduces to `togglePause()`.
- Second paths: none for state: the shell only relays the press; the player decides and reports.
- Holes: no Again on the Lock Screen; no End. If iOS has suspended the page while paused (app in
  the background, no sound playing), the press is delivered when the page runs again, and Resume
  then plays from where it was; whether the audio may start without a touch in the app is up to
  iOS (if it is held, the player's "tap to start the sound" says so in the app).

### Review (orin): approved with changes, taken
- A press says the state it asks for (`to: 'playing' | 'paused'`), not "toggle": a press drawn
  from a stale activity, or near the end, does nothing wrong; the player's `press(to)` acts only
  when the state differs, and never when the session is done or closed (Again stays in the app).
- One word: `press` for the event and the intent (`Press`), carrying `{ to }`; no `button` field.
- The boundary's comments name the one message back.
- A press while the page is suspended is kept (`retainUntilConsumed`) until the page takes it.
- The intent reaches the plugin by a static handler on the intent (`Press.handler`), not a
  NotificationCenter name: no fourth word.

### As built
As reviewed. iOS 17+ shows the button on the Lock Screen and in the expanded Dynamic Island.
Verified: it compiles (app and widget). Not verified: pressing it on a device.

### On Android (2026-12-29)
The same two messages, no new word: `playing(state)` in, `press { to }` back (NativePlugin.java, which has
no more of the iPhone's plugin than that, `problem`, and `file` and `share`). What it draws is Android's own player on the Lock
Screen and in the notifications: a media session with the practice's name, how far it is, and Pause or
Resume. SessionService holds it: a foreground service, without which Android puts the app to sleep with the
screen. The page then goes on sounding the practice itself. It stands while the practice is open
(paused too), for a minute once complete, and goes when it is left or the app is swiped away.
Measured on a Galaxy A14, screen off and deep sleep forced: the sound's clock kept time, heartbeats
were started within 3 ms, and Pause and Resume reached the page. Hole: not tried for a whole sit, off its charger.

## What Android alone can do (design for review, 2026-12-31)
The whole design is `docs/android/features.html`: Do Not Disturb during a practice, Health Connect, the scene on the lock screen;
vibration; shortcuts, widget, tile, NFC tag; screensaver and live wallpaper; Devices; Wear OS; folds, tablets and TV. Three shared parts
carry it: one event in (`open({ id, play })`), `playing` with its picture and what is to come, and one sky drawn in Kotlin for the
wallpaper and the watch. Vibration, Do Not Disturb and the lock screen's picture are built (below); Orin
reviews each further step first. **To test before any of it:** the app targets Android 17,
which refuses the local network until the person allows it, so today's sync on an Android 17 phone may already be refused.

## Vibration, Do Not Disturb and the lock screen's picture (built, 2026-12-31)

Designs: `docs/design/vibration.md` and `docs/design/quiet-sit.md` (their "Decided after review" wins).

**One account of what is playing.** `playing` also carries `strikes` (practice times, each with its
feel), `lead` (seconds before the sound: 0.35), `quiet` and `picture` (a JPEG in base64, or null). A
field left out is unchanged; a null state forgets them all. Both phones check them and reject a bad
strike by naming the field. The rest is a second plugin, `Sit` (`src/native-sit.ts`): `motor()`,
`vibrate({ strike })` for one strike now, `doNotDisturb({ ask })` (access alone: unavailable, ask,
on, off), and back `problem` and `note` (the messages log only).

**Vibration** is a slider, last in Volumes (Shawn, 2027-01-01; it was a switch in Home's ⋯): all the way left, as it starts, is off. Shown
where the phone has a motor and the practice has bells, as only they are felt; kept on this phone. Let go while a practice plays, the bells
still to come are said again at it. Turned down, a strike is as a softer one, never under 0.2, which a motor still renders; a motor with one strength says it by
its pulse's length, 40 to 80 ms. Bells struck by hand follow it too. A bell's feel is computed in one
place, `src/bells/feel.ts`, from its compiled modes: the summed decay as at most 16 points, cut under
0.06 or at 6 s, its force scaling it, and `sharp` from the mallet's contact time and where the pitch
energy lies. Hand strikes are caught in `bells/strike.ts`. There too is made the waveform both Android
apps play: the points sampled every 20 ms, a round strike swelling in over at most 60 ms, or one short
pulse without amplitude control; as an alarm's vibration, timed on a thread of its own, so also with the
screen off. iPhone plays them through Core Haptics, only with the screen on. Pause and
leaving silence; a completion lets the last bell finish; a strike over 0.5 s late is skipped, noted.

**Do Not Disturb during practice** (Android 10 on). One rule of the app's own, letting media and
alarms through; calls and messages stay as the person set them. Play and Resume turn it on, a pause
holds it ten minutes, completion and leaving end it, and every launch with nothing playing does. One
alarm (not exact, so no permission) is set before the rule goes on and lifts it if the app has died:
a minute past the expected end, or the pause and ten; a practice with no end keeps moving it. Android
keeps a dead app's rule on, and may run an inexact alarm later than asked, by up to three quarters of
the wait. Previews are never quiet. When it cannot be had, the words say that calls can come through.

**The lock screen's picture** (Android). The practice's first scene, drawn once by the page, without
words; a person's own photograph is never sent (hills); Darkness stays dark. `studio/lock-scene.ts`.

## The app on the desktop (2026-11-30)
Electron 45 wraps the site (dist/site) as a desktop app for macOS and Windows: desktop/main.ts
(type-checked and linted), packaged by scripts/desktop.ts:
`npm run desktop` opens it here; `npm run package` makes dist/desktop/*.dmg and *-mac.zip
(Apple silicon) and the Windows x64 installer (Setup .exe) and a zip,
from a Mac (unsigned, the .exe's details left as Electron's: both need Windows tools).
The window is sandboxed (no Node in the page); links out open in the browser; the menu is the
platform's own without Undo and Redo, so ⌘Z / Ctrl+Z reach the app's Undo. Nothing in src knows
it is here (native.ts finds no Capacitor plugin and does nothing). No new word, so no orin review.
Verified: the Mac app opens on Home with every practice and no error. Not verified: the Windows
app on Windows. Not yet: signing and notarising (the Mac app is signed ad hoc, so another Mac's
Gatekeeper refuses it until it is notarised), an app icon (Electron's for now).

**The title bar is the page's.** The window has no title bar of its own (macOS and Windows; Linux keeps its own). Its controls float over the page, and the page reads where they are by the web's own words, the Window Controls Overlay: `env(titlebar-area-*)` gives `--bar-left` and `--bar-right` (styles.css), the room every top bar keeps clear, 0 on the web and phones. One strip the size of the band moves the window (`app-region: drag`); whatever can be pressed or typed in does not. On Windows the controls' strip takes the colour at the top of the page, which the page says as `theme-color` (theme.ts `themeColor`, read from `--bg`, or the player's black while it covers the page); the shell only listens. Holes: the controls do not fade while a practice plays (the page has no standard word for "playing" the shell could hear), and an installed web app with `window-controls-overlay` has not been tried. The shell keeps its own copy of the two inks for the controls' symbols (desktop/main.ts), a second list until the page can say its ink as it says its ground.

## The app icon (2026-11-30)
The mark (two leaves and the gilded sun, src/mark.ts) is every icon: the favicon (build.ts) and,
by scripts/icons.ts (`npm run icons`, ImageMagick), the iPhone, Apple Watch, Android (adaptive
foreground in its safe circle over the cloud ground, and the fixed square and round icons), the
desktop (macOS's rounded square; electron-builder makes the .icns and .ico) and the page's
home-screen icon. The mark is about three quarters of the icon across (2026-12-29: it was half, and
looked lost on its ground), two thirds where a circle cuts it. One drawing, so the mark is said once. The generated images are kept in git.

# Hearts: a kind, placed like a breath (2026-12-01)
The heartbeat was a volume with nothing to say what it beats like. Now a **heart** is a kind, as a
breath is: placed in a score, it takes no time and is heard until the next heart takes its place.
Its properties: **rate** (beats a minute, 40–130; 0 is no heartbeat, the one rule, as a breath's
inhale and exhale both 0 is no breathing), **variability** (0–100: the RMSSD, in ms, it aims for)
and **coherence** (0–1: how much of that variation follows the breath). `heartOf(S, id)` beside
`breathOf`; the player's `lastAt` takes `'heart'`; `Breathing.guide({ breath, voice, heart, complete })`.
The physio body keeps its own names (meanRate, rmssd); the one mapping is in Breathing.
Built-ins: Resting heart, Calm heart (coherent with the breath), **No heartbeat**; Breathe places a
Calm heart with its breath. The volume keeps its name, **Heartbeat** (what is heard); it shows only
when the practice has a heart that beats, as **Breathing** shows only for a breath that guides
("No breathing" alone no longer shows it). The Heartbeat volume starts at −12 dB
(−4 on a phone, whose speaker hardly sounds it: 2026-12-29); kept volumes
gain `version: 2`, which drops the heartbeat's old kept-off value.

## Language check
- Words: **heart** (kind; UI Heart / Hearts), **rate**, **variability**, **coherence** (property
  keys, one meaning each); **Heartbeat** stays the volume's name. **Resting heart**, **Calm heart**,
  **No heartbeat** are catalog names.
- Kinds: heart is named, saved, placed, duplicated, restored and deleted like every kind.
- Kernel: the timeless event (no time, lasts until the next of its kind); the kernel grows by one kind.
- Second paths: avoided: a "heart off" toggle beside No heartbeat; the engine's names in the UI.
- Holes: closed: heartbeat. Open: the watch does not play hearts (it is sent none).
Reviewed by orin before it was built.

# The npm commands (2026-12-01)
Platform nouns open the app here; verbs act. **desktop** opens the desktop app (built unpackaged,
so it has its own name and icon, about 3 s); **ios** readies the iOS project, builds it for the
Simulator (signed ad hoc), installs and launches it on a paired iPhone and its Apple Watch. Both
say their time against a one-minute budget. **wrap** readies the native projects (the site, the
watch's built-in bells, Capacitor's sync; `wrap ios` or `wrap android` for one); it was `native`,
an adjective in a noun's place, then `sync` (until the sync folder took that word, 2026-12-01). **package** makes every distributable (desktop, ios, android; see Store releases).
`ios` brings the Simulator forward. desktop.ts opens, package.ts packages; their shared steps are
scripts/electron.ts, so there is one way to each. **build**,
**dev**, **check** (with **typecheck**, **lint**, **test**), **format** and **icons** are unchanged.

## Language check
- Words: **ios** (open here, beside desktop), **wrap** (was sync, Capacitor's word for the step, until the sync folder took it; replaces
  native), **package** (every distributable; replaces `desktop.ts mac|win`).
- Second paths removed: `desktop.ts mac|win` beside package.
- Holes: android has no open command; the web has none (build and dev open nothing); iOS and
  Android archives are not packaged.
Reviewed by orin before it was built, with its changes (sync for native; package for every
distributable; desktop timed as ios is; these docs).

# Store releases (2026-12-02)
**package** `[desktop|ios|android]` makes every distributable into dist, or one: the desktop
installers, the signed App Store build (dist/ios/export/App.ipa: an archive exported for App Store
Connect, signed automatically by Xcode with an API key in place of a signed-in Xcode) and the
signed Play build (dist/android/app-release.aab). **release** `[ios|android]` is package and the
upload, nothing else: iOS to TestFlight with `asc` (the App Store Connect CLI, from Homebrew),
Android to Play's internal testing track with Google's Play Developer API
(@googleapis/androidpublisher). Review and the public are reached in the stores, not here. With no
argument both mean every platform, as wrap does. release refuses uncommitted changes and says its
time against the ten-minute budget.
- **The version** has one source, scripts/version.ts: its name is package.json's `version`; the
  build number is the commit count (`git rev-list --count HEAD`; a shallow clone is refused), so it
  always rises and names one commit. ios, package (all three platforms) and release pass it in; the
  projects' own 1.0 and 1 are placeholders for builds made in Xcode or Android Studio.
- **The keys** live outside the repo in ~/.config/healtoletgo/stores.json (mode 600, shared by the
  organisation's apps), read by scripts/stores.ts, which names each missing field and what to make:
  `apple {team, keyId, issuer, keyFile}`, `google {serviceAccountFile, keystoreFile,
  keystorePassword, keyAlias, keyPassword}`. Every path's name ends in File; the Gradle properties
  have the JSON fields' names and come through the environment (never a command line).
- Android builds with Android Studio's Java when JAVA_HOME is unset.
- A rerun of one commit sends nothing new on either store. On Play, a release is a draft until the
  app has first been published (Play's rule), and is rolled out by hand that once.
- The app declares `ITSAppUsesNonExemptEncryption` false: its one cipher (Devices' AES-GCM) is the
  system's own (WebCrypto), which Apple's export rules exempt. Shawn's to confirm in App Store Connect.
- The desktop build carries the same build number (electron-builder's buildVersion).
- Info.plist says why Health is read as well as written (`NSHealthShareUsageDescription`), though the app
  asks only to write and looks up only its own entries: Apple refuses an upload without it.
- `asc` stays the tool for account work (apps, TestFlight groups, metadata); release uses it only
  to upload. Play's listing is in store/play
  (words, pictures, drafted answers), and Apple's in store/apple.

## Language check
- Words: **release** (send to the stores' testers), new; **package** widened from the desktop to
  every platform, as its word always said. Rejected: a second build path inside release.
- File kinds: stores.json (keys, outside the repo).
- Second paths removed: the version in the Xcode and Gradle projects (now placeholders).
- Holes: closed: the iOS and Android archives. Open: listings and screenshots; Windows and macOS
  signing.
Reviewed by orin before it was built, with its changes (release is package plus the upload; no
argument means every platform; one version helper used by ios too; paths named ...File).

# Time: remembered and intended (2026-12-01)

The brief ("A unified language of time", Shawn, Dec 1 2026; 3,253 lines) asks the app to remember
what was played and to hold what is intended, in the notation it already speaks. This is its
design after an adversarial review (mine, and orin's independently). The brief's kernel is kept
whole: **potential and actual** are the axis (not past and future); one notation draws a score, a
session and a day; a timestamp is the control for its time; no goals, badges, guilt or Save; empty
time is the line; local first, no account, nothing paid. What it adds beside that kernel is cut to
what the kernel cannot already say.

## What the kernel already says

- **Potential** is a layout with nothing drawn (`layout(S, id, want)`); **actual** is the same
  layout with its chances taken, cut where it stopped. So a performed score is not a journal of
  events: it is the layout Play made, written once as it plays and cut to the stretches that
  played. Not replayed from a seed: layout changes on purpose (the duration law, below), and the
  past must not change with it. The brief's "performed event" and its progressive journal go.
- **A session** is already a word (the watch's "session", the toast "Session ended at"): one play
  of a practice. It is a record, not an object of the score grammar: it cannot be placed in a score.
- **fill** already says "the room that is left", and a piece played alone already has no end.
- **Positions and durations** are already two notations (`4m:30s`, `4m 30s`; no leading zero on the
  top unit, quiet units). New: a civil time (`7:30am`) and a date (`Dec 1 2026`, `Dec 1` within its
  year), in the same typography (numerals first, am/pm and units quiet, no space before am).

## Records (outside the score grammar)

- **Session** `{id, of, name, played, objects, want, tz, stretches: [{at, to, wall}], how, notes?, rating?}`.
  `of` is the score's id (it may be deleted later: the session stays whole); `name` its name then;
  `played` the layout Play made (its `Item` tree), each moment with its `choice` (the line of text,
  picture or sound chosen for it: the value, not an index into a list that may change; a built-in
  picture is its small drawing itself, an imported file a reference to its asset), and `objects` the least the drawing needs of each
  object in it (name, kind, glyph), so it draws without the store; media by reference (a missing
  asset is a named hole); `want` the duration asked (∞ for an open piece); `stretches` what played
  (position from, position to, and the wall instant it began); `how` is **complete**, **stopped**
  (Close before the end) or **interrupted**. Time played = Σ(to − at): a pause is between
  stretches and is not counted; silence inside a stretch is practice; what End skips is not played
  (drawn outlined: the potential not taken).
- **Who writes what:** the player writes a session's stretches and `how`, Time what you say about it,
  its `notes` and its `rating` (1 to 5; `TIME_OWN`, the one list of them); each changes only its own, in one step (read, change, write), so neither undoes
  the other. `written` is both the open session's heartbeat and the clock of "the later write
  wins": notes written move it (tolerable: an open session is judged stale only at launch). A merge
  takes a session whole, so notes or a rating written on another device lose to a later write here
  (known). A rating read from a file or a folder is one only when it is an integer 1 to 5 (`ratingOf`).
- **What changes in a session:** stretches are appended and `how` is the last written, while it is
  the open session (Resume after Close continues it and makes it open again). It is final when the
  next session begins. Delete leaves a tombstone `{id, deleted}` from the first day, so a later merge
  can tell deleted from never had.
- **Intention** `{id, practice, time, days | date, remind}`: a practice placed in civil time. Its
  practice is an instance (`instantiate`), as a score's child is, so a duration of its own is an own
  value, not an override property. It is named by its practice. `days` is a set of weekdays
  (every day is all seven); `date` makes it once. `remind` is this device's alone, never synced.
  Its occurrences are a function, `occurrences(intention, window)`, never stored.
- **merge(a, b)** is the one way two stores become one (src/merge.ts; Import is a merge, and so is
  any sync later). What is kept is a thing or its **tombstone** `{id, deleted}`, one form for
  objects and sessions alike; by id, **the later write wins whole**: a thing's `written` against a
  tombstone's `deleted`; on equal stamps the tombstone, then the greater canonical JSON, so merge is
  commutative, associative and idempotent (tested on generated cases). Files people add are kept by
  id and merged by union (an id names one file, made once, never another); a file is never deleted
  (a named hole). Per-key
  merging of an object's values waits until it is needed.
- **Ids are made unique everywhere:** `o:` and ten random base-36 characters (version 7 renamed the
  counted ids once, every reference with them, the sessions' `of` after, the map kept until done).
- **Written and deleted are decided in one place:** `persist` stamps each object that changed since
  it was last kept, and leaves a tombstone for each of yours or each draft that went (a part of a
  score goes with its score's own write: merge takes the score whole, and what nothing keeps is
  collected, never tombstoned, so tombstones are as few as the things deleted); no edit says so
  itself, and the kernel never reads `written`. Sessions merge in one step against what is kept,
  tombstones too (`mergeIn`).
- **One gate** (`admit`), at load and after a merge, the same on every device (newest first, then
  id): a place in a score that would hold the score itself is let go from the newest; what cannot be
  read is dropped; one draft per built-in (the newest stays it, any other becomes yours, named
  apart: "Sit 2"); a name is one thing in its kind (the oldest keeps it, "Evening 2").
- **A bundle** is a file's worth of what is kept: `{format: 'bellsilence', version, objects,
  sessions, assets}`; its objects are read through the store's own migrations, and one from a newer
  version is refused. **Export everything** (on Sync) carries all of it; **Export this practice** (any
  thing's ⋯, a session's too) carries one thing and what it reaches (its bases, its contents, the
  files they name; a session is whole in itself, drawn without the store); a bell has **Export sound** too (WAV; a score's sound later). **Import** (on Sync)
  takes any bundle, or a bell file of old, and says under itself what came in ("Imported …", "Deletions in it were
  applied.", "Nothing new in it.") or why it could not, and any name given way; "Nothing here was changed" only for a
  wrong or newer file, refused before anything is taken in (`takeIn` is not atomic).
- **Undo puts back only what its edit changed** (so a merge no longer forgets Undo): each Undo entry
  keeps the objects its edit changed, as they were before it (or absent), and the open score; undone,
  those go back over the store as it is now (what a merge brought since stays), the gate runs (what
  comes back may clash in name or place with what came in), and `persist` stamps them written now:
  an Undo is a write, and wins as one. `mutate` still refuses an edit by the whole-store snapshot
  (nothing merges in during one synchronous edit). Hole, named: undoing an edit to a thing after a
  merge changed that same thing puts it back as it was before your edit, whole; the merged change
  to it is lost. (The sync folder, which kept files beside its bundles, was replaced by Devices,
  2026-12-02: a file in a bundle has one form again, inside it.)
- **A file is handed to the person in one place** (dom.ts `saveFile`): by the artifact viewer's
  downloads, else a download link; on a phone or iPad (whose web view ignores a download link) by the
  share sheet. The shell is one more `Downloads` (`setDownloads`, from native.ts; it wins over the
  viewer's): two messages, `file(name, at, data)` writes a file's bytes a 512 KiB slice at a time
  (`at` counts bytes; 0 begins the file again), so a 17 MB WAV is never one bridge string, and
  `share(name)` shows it in the share sheet (on iPad a popover centred on the page) and ends when
  it closes; closed without a choice is `declined`, quiet, as the viewer's is. "Saved name." means
  handed on (the sheet may have sent it to Messages, not to Files). **On Android (2026-12-31)** the same two messages: Android's
  sheet has no place for the phone itself, so **Save to Files** (the iPhone's words) stands first in it: SaveActivity.java, the system's own
  window for where, then the file written there. `share` answers whether it was `saved`; a file another app took says nothing (Android
  doesn't tell what became of it there), and a save that failed is shown. The files wait in the app's cache for an hour, for the app that took them.
## Recording

- A session begins when a score is played as the whole (Home's play, the editor's Play) and its
  first run starts; striking a bell, or playing a child from its sheet, is a preview and is not kept.
  Resume after Done continues the same session; Again starts a new one. A play is **kept** (written)
  once it has played 30 s (`KEEP_S`, time played, a pause not counted) or played to its end
  (`T.kept`, the one predicate); before that, leaving is **Cancel** and keeps nothing (see "Leaving the
  player"). It is written the moment it becomes kept, then as below.
- Again (played through, the one button starts it over) closes the session complete and opens a
  new one.
- The open session is written at each stretch's start and end, and every 15 s while it plays
  (IndexedDB). One unclosed whose last write is older than 30 s (not playing in another tab) ends
  there, **interrupted**: never extended. The clock is passed in, so this is tested.
- Sessions live in IndexedDB (`bellsilence-time`, beside `bellsilence-assets`), not localStorage;
  export is the backup against a browser's eviction, so it comes early.
- Undo is one stack: an entry is `{label, undo}`, so a session's Delete undoes as an edit does.
- Words taken in code first: the player's `Run` (a stretch of playback) becomes `Stretch`, since
  "run" is a repeat's iteration in the layout; breathing.ts's `Session` (the breath and heart toggles)
  becomes `SessionChoices`.
- **The watch records its own sessions** (built, 2026-12-01). It plays a practice as the phone laid
  it out for the catalog: a **draw** (time/watch.ts), named by the instant it was drawn (`drawn`, in
  each catalog practice) and laid out by chance seeded from it, so the same draw lays out the same
  again. The phone keeps each practice's draws (`bellsilence.watch.draws`: its `{of, name, played,
  objects, want}`, made by session.ts `playedOf`, as `start` makes them); a catalog sent again reuses
  a practice's last draw while it lays out the same and no session of it has come, else draws anew.
  The watch keeps a **record**, only what it alone knows: `{id, of, drawn, tz, stretches, how,
  written}` (Player.swift `Record`; ids as `sessionId`), by the rules above: a stretch begins at Play
  and Resume, ends at Pause; written to a file at each and every 15 s while it plays
  (`Record.checkpoint`, as `CHECKPOINT_MS`); played through it closes complete, left before the end
  stopped; one found open at launch (the app was ended) closes interrupted where it was last
  written, and so does one whose timer stopped for over two checkpoints (the app suspended: what
  passed did not play; Resume begins another). One rule with the phone: a play is kept once it has
  played 30 s or to its end (`Record.kept`, `keepS` mirroring `KEEP_S`, a test pinning the two);
  one not kept is let go on the watch, as Cancel is (and the phone lets go any such that still
  comes). Ended, it is kept among the ended (a file each, named by when it ended) and goes to the phone
  in that order by `transferUserInfo(["session": json])` once WatchConnectivity is active (queued by
  watchOS; it outlasts the app and a phone away). The shell keeps each in a file named by when it
  came and offers it to the page (event `session { json, id }`) at each launch and as it comes, in that
  order, until the page answers `took({ id })`; one with no id is given one. The page takes them in one
  after another (`intake`). The page reads it (`watchRecordOf`: what
  is not a record is kept as it came and said once, above), makes it whole from its draw (`sessionOf`) and keeps it with
  `mergeIn`, the one way a session from elsewhere comes in (so taking one twice is nothing), so
  Time, your devices (a sync soon after) and Apple Health hear it through `onKept`; its practice's older draws
  go then (sessions arrive in the order they ended, one at a time, so none of an older draw is still
  to come), and the next catalog draws that practice anew. A record whose draw is gone (the phone's
  storage cleared) is the practice as one item of the length played. Holes: the watch has no notes
  or rating of its own (they are written on the phone); the draws of a practice changed often and
  never played on the watch accumulate until one of its sessions comes.

## Time: five distances, All to Session (2027-01-01)

The drawing is `review/day/` (published at `/review/day/`, with the motion and the two directions not chosen); this
section is what holds. Shawn, of the drawing with the zoom all the way into a session: brilliant. It grows out of "days
down, hours across" (2026-12-31) and replaces its two sheets, a day's list and a session's page.

**One number** says how near: All 0, Year 1, Month 2, Day 3, Session 4. The foot always names all five, however little
history there is; with three sessions All and Year look alike, which is steadier than words that come and go. Month is
what was called Days. A press on a name goes there through everything between, in under a second, and a press, drag or
pinch on the way takes it over. It lands on the day and session one was at or had in the middle, else the latest. With
reduced motion it is a cut. Nothing crossfades.

**All, Year, Month.** Days go down and hours across, over the light of the hours. Every session is a mark where it
happened, as wide as it was long, yours gold with its name in strong type, another app's thinner and grey. A day is one
row in Month. A pressed day opens Day; on All and Year a press goes to that place in Month. Every distance nearer
scrolls the same way, earlier above.

**Day.** Month's rows turn: each day's hours swing a quarter turn about midnight, so the day reads down. It is one ribbon
of days: empty hours are closed up, the times written beside say how much, and days with no session are not there (Today
keeps its line). A pressed session opens Session.

**Session.** Each mark is drawn out into a line, its stretches as it ran, pauses empty, bells stamped where there is
room, hollow if unplayed. The next session peeks in below, with the gap told ("15m later"). Beside the line is all the
old page had: the name (pressed, it is edited in place), how long, "stopped of 30m", rating, notes, the practice or
where it went, "Also in Calm.", and what played when that is more than bells and silence. ⋯ at the end of the name has
Export and Delete, for yours; Undo is as before. Another app's says "From Calm, through Apple Health. Change or delete it
there." Notes grow and never scroll inside; a field is saved before a zoom takes it away. On a wide screen Day and
Session keep to a column 560 px wide at the left.

**Where one is** is one history entry, rewritten and never pushed: the distance, the day, the session, how far down the
screen it sits (a fraction of the height), and `find`. An old `at` is read as the day, an unknown distance as Month. A
session that is gone gives way to the one it was kept with, the next that day, the one before, then the nearest day.
Nothing is written to the place until other apps' sessions have answered. Back leaves Time, from any distance; Esc closes
Find, then leaves. **Today** is in the head, only when one is elsewhere, and keeps the distance.

**One session, however many apps kept it** (`time/same.ts`, the one rule; Time and Sync use it). Two records are one
when they overlap for over half of the longer. Yours stands for it and two of yours are never one; otherwise the longest,
ties by start then id. Theirs is compared with each of your stretches and with your whole span, and each is compared with
the one that stands only, so overlaps never chain. Deleting yours brings another app's record back, grey, and the message
says so ("Deleted. Calm still has it."). Sync says how many sessions only other apps have, and from how many apps.

**Days and hours** (`time/days.ts`). Yours are read by the clock of the zone it was sat in, another app's by the
phone's. **Hole:** the health bridge sends no zone for theirs, so a sit from a trip is shown at this phone's hour. A
kept zone that cannot be read falls back to the phone's, with a note in the messages. A day is a calendar date (stepped by date, never by
24 hours), a session belongs to the day its first stretch began, and its mark is cut at the day's edge. Length is the
time covered: pauses are not in it and overlaps count once. After a flight west a session can be dated after today; the
last row is the later of the two. Today turns at midnight, on return to the app and on a change of zone.

**Find** (`time/find.ts`) is the magnifier in the head; its x closes it, back where one was. Before typing it lists
what there is, with counts: **Practices** (most first), **Notes and rating** (With notes, 5 stars down), **Time of day**
(Morning to Night, by the session's own clock) and **Other apps**; the times of day are in the day's order. Pressing a line writes its words. Until other apps have
answered the lines have no numbers. One test finds and
counts, so a line's number is what it finds: every word typed begins some word of the session's name, note, apps,
month, day, year, weekday, part of the day, length or rating. A rating and a length are one word each: "3 stars" is
never "3", "10m" is not in "1h 10m", and "45 min" and "1 hour" find lengths too. Case, accents, apostrophes and
punctuation are not looked at; an emoji is a word.
What is found is the same Time with fewer sessions, at every distance: typing keeps the distance and goes to the latest
found, an empty day takes no room and a month of none has no head. A pressed day opens Day; Today is hidden; closing
keeps the session one is at. The count and hours of all found stand under the field; nothing found says
"Nothing with “…”.", never while other apps' sessions are unread. The words are built when Find first needs them and dropped when sessions change. While the field has
the keyboard the page ends where the keyboard begins (the visual viewport), and the keyboard's search key puts it away.
Measured in Chrome slowed four times with 3,000 records: 0.13 s to open, at most 40 ms a keystroke. Not measured with a real keyboard.

**Gestures** (`studio/time-gesture.ts`). Two fingers, or a trackpad's pinch, go nearer and further through all five;
what is under them stays, and letting go goes on to the next distance (more than a fifth of the way) or back. The page is
never zoomed. A finger slid on All names the month under it. `+` and `-` step one distance (never from a field). What
arrives from elsewhere while fingers are down is drawn when they lift. Only rows, words and session pages near the screen
are made. Measured in headless Chrome slowed four times at a phone's size, ten years of sessions, graphics chip on: no
frame over 34 ms going between distances or scrolling. Not measured on a phone, nor with VoiceOver.

**What went, and why.** A day's list and a session's page, both sheets over Time, and **Back to …** between them: a day
and a session are nearer distances now, and one number does what two covers did. Year and All no longer wait to be
earned. **Days** became Month, so that no two words differ by a letter.

Language check: words new: Month, Day, Session; reused: All, Year, Today. Gone: Days, Back to …. Kinds: none added.
Kernel: one number, how near. One press, one job: a word changes how near, scrolling changes where, the arrow leaves.
One exception: hours go across to Month and down from Day; the turn is shown, so it need not be explained. Left open: a
year's name pressed by a key goes to that year, a place pressed on All to its days.

## Leaving the player (Shawn, 2026-12-01)

*Superseded: Cancel is Discard, Done keeps any time played, and both sit round the paused disc; see "Home is the practices; Time is a page", at the end.*

Shawn: "maybe it should be like cancel from the playback page and if you cancel, it doesn't create an
entry and then it goes back to where you were." One rule for where leaving goes, and a word that says
what it does.
- **Where:** the player's way out (it, Esc, the browser's Back: one Back) returns to the place Play was
  pressed, as it was. Home no longer selects the session just played and raises its page; Back never
  skips past the practice. The session is on the line, drawn where it is.
- **What:** the way out is a word, top left. **Cancel** until the play is kept (30 s played, or played
  to its end; `T.kept`): leaving keeps nothing, writes nothing (so nothing syncs or reaches Health),
  says nothing. **Done** once it is kept: the session is kept (stopped, or complete), and left before
  its end the toast offers Resume. A resumed session is kept already, so it shows Done from the start;
  a preview (a part played from its sheet) is never kept, and shows Cancel. What leaving writes and
  offers is one function, `T.leave` (null: Cancel). Again starts a new play,
  Cancel again until it is kept; cancelling it leaves the complete one kept.
- Language check: **Cancel** and **Done** are new, one meaning each (leave keeping nothing; leave
  keeping it); "End and go back" goes. **kept** is the code's word already (`onKept`). No kind added.
  Home's "select what was played" and nav's "skip past a completed practice" both went: where Back
  lands is decided by history alone. Opens: a sit under 30 s is not remembered (deliberate).
- Review (orin): approved with changes, taken: one predicate (`T.kept`, `KEEP_S`) read by the word,
  the first write and leaving; written the moment it is kept; resumed shows Done; the dead paths
  (`lastPlayed`, `playState.complete`, Home's `fresh`/`taken`) removed; the watch's asymmetry named
  (Recording).

## A quieter Home and bell page (Shawn: "minimalist, Zen: simple, elegant, obvious", 2026-12-01)
- The empty line's sentence ("Each practice you play will be here.") went: no explanatory text; the
  line with Now on it is the empty state.
- A catalog row's Play is the secondary style (the icon in ink, no disc), as its Strike is: a
  screen's one filled disc is its main act.
- A bell's pictures (wave, fade, partials) are in its Tone fold, no longer always shown: at rest a
  bell is its name, notes and four pills.

## A session's rating (Shawn: "1–5 rating on sessions", 2026-12-01)

- **What it is:** `rating?: 1…5` on a session (`RATING_MAX`, `RATINGS`), none when absent; Time's to
  write, as the notes are (`TIME_OWN`; `withRating`, stamped `written`; the player's `withKept`
  keeps both as kept). Merged, exported and synced with the session, whole.
- **On a session's page** (not a group's), under the figure, before the notes: one control, a star
  for each step (the `rating` glyph, drawn in the icons' line), filled up to the rating in lake blue,
  the rest outlined in ink. A star taps its rating; the rated star again, none. No word shows;
  screen readers hear "Rating", and each star "3 stars", the rated one pressed. Not undoable (notes
  are not either; tapping again undoes it).
- **In Time:** a day's row and its list show that many small filled stars beside the note; none when unrated, and none
  on the row of a day with more than two sessions.
- **Apple Health:** About carries it (`aboutOf`); a change of it is said again on the samples still
  there, as notes are.

Language check: words **rating** (code, DESIGN, "Rating" to screen readers; not "score", which is a
practice and reads as a mark; not "stars", the sky's). No new kind; a field of Session and of About.
Kernel: none (written as notes are). Second paths removed: what Time owns is one list
(`TIME_OWN`), "changed" in Health one comparison (`sameAbout`), the shell's metadata keys one rule.
Holes, named: a group is not rated at once; a rating is not undoable.

## Seven practices (Shawn, 2026-12-30)

Shawn asked whether all thirteen earn their places. Seven do: **Sit, Breathe, Micropractices, Buddhist passages, Turning words,
Loving-kindness, Mindfulness bell**. Out of the library: Short reset, Sit with a halfway bell and Gazing (Sit, shorter or with one
thing more), Work and rest (a work timer), Wind-down (Breathe does it better) and Body scan (its guidance is on the screen, for eyes
it has asked to close; it may return with a voice). They are retired, not removed: what was made from them still opens.

- **Loving-kindness** is a new score, `score:loving-kindness`, not an edit of `score:metta`: a soft bell brings each line, the
  wishes share the time evenly at any length, and it no longer asks for closed eyes. A changed built-in would change people's copies.
- **Mindfulness bell** rings every 10 to 20 minutes (it was 15 to 45).
- Each practice's note is one short line in the list. The three that said “Sit with” drop it.

Language check: no new kind, property or rule; `retire` is what other built-ins left by.

**Lengths (2027-01-01, the owner).** The library has three: quick, 5 minutes (Breathe); normal, 12 minutes (the others); and
long, an hour or more, which is special (Mindfulness bell, 2 hours). Before, there were 10, 12, 15 and 20: fewer lengths are
fewer to choose among. `catalog.ts` names the quick and the normal one, a new practice takes the normal one, and any length
can still be set. A person's copy that keeps the built-in's length follows it.

## The practice page (Shawn approved the mockup, 2026-12-30)

A practice in the list opened its editor: Duration, Repeat and the whole notation, before a person knew what the practice was. Now a
tap opens **the practice page**, which says what it is and starts it; the editor is one step further, behind **Edit**.

- **On it, top to bottom:** Back and More (the editor's own ⋯, the same items); the whole name, wrapping, never cut; its notes, all of
  them, as paragraphs to read; Duration (the editor's own control); Play, large; Edit, a quiet word beside it. Its name and notes are read
  here and changed in the editor. With no notes, nothing stands in for them. Too short to play, it says so under Duration. A message (a toast) stands over the words, never over Play.
- **In the editor,** long notes take three lines of its head, the last fading into the ground, so the score keeps its room. Tapped to be written, they open to their whole
  length, above the keyboard, and close to three lines when left.
- **Its notes are the one text.** `notes` may have more than one line, on every kind, as a session's do. The lists and the watch show the first line (`firstLine`), the page all of them, and the
  editor's field writes them (Enter is a new line). There is no second property for a description.
- **Where it stands:** a place of its own, `{ view: 'practice', root }`, between Home (or Time) and the editor. Edit goes to the editor on the same root;
  Back there returns here, showing what was changed. It opens the same draft or saved practice that the editor would, so a duration
  set on either is one duration.
- **What opens it:** `open(id)` for any score, wherever it is called (Home, Continue, Time's floor, Based on); a bell opens as it does now. So a practice set
  to ∞, which makes it a piece, stays on its page. Only a new practice (+) goes straight to the editor, since there is nothing to read yet.
- **Gone:** a page whose thing is deleted goes Back, past any other page of that thing, to where it was opened from.
- **Sliding:** of two pages, one moves: the new one over the old going on, the old one off the new going back.
- **Wide screens:** one column, at most 640 px, in the middle. A phone on its side: the page scrolls, Play stays in view.

Language check
- Words: **Edit** (new on screen; the ordinary word, one meaning: open the editor on this). **The practice page** (code `practice`; the word
  the list already uses for the kind). Notes, Duration, Play, Back, More: as they are.
- Kinds: a fourth place in `nav.ts`, a fourth `View`, a page in `pages.ts`. No new object kind or property; `notes` loses a limit (one line).
- Kernel: none.
- Second paths: Play and Duration are the same functions on both pages, not copies; More is one function. Name and notes are written in one place.
- Holes: a bell has no such page (its page is its sheet). One of yours set to ∞ leaves Home's list, being a piece (so before this too).

Reviewed by orin before it was built (approved with changes, taken) and after (as designed).

## Turning words (2026-12-30)

A library practice of twelve minutes (twenty until 2027-01-01) from Shawn's “There. 500 turning words” (`src/turning-words.ts`): a soft bell each minute with one
line at random, as the micropractices and passages are, on the Earth. The text's last section, “There”, is a piece of its own: twenty short lines
in order, twelve seconds each, the last left for thirty. It ended Turning words at first; Shawn took it out
(2026-12-30: the ending had no point, and a short practice was nothing but it), and it stays as a piece. A line that
leans on the one before it (“Turn it over.”) is joined to it, or chance would show it alone: 480 lines make 440 words, none left out.

Language check: no new kind, property or rule; a text, two pieces and a score. **Turning word** is the usual English for the Zen
term and the text's own name. The new built-ins are made last in `catalog.ts`, since children's ids are counted in order.

## The sources (2026-12-30)

Every line the app shows that someone else wrote is quoted word for word from an edition that anyone may use, and the
app says which. A translation has a copyright of its own, however old its text; the 500 passages the app had until
0.4.0 named no translator, so all were replaced.

**The rule.** A translation is given to the public (CC0), or it was printed before 1931 and its translator died over seventy
years ago, which puts it in the public domain nearly everywhere. "Free to read" is not enough: 84000 and Lotsawa House
forbid commercial use, and a scan on the Internet Archive proves nothing.

**The passages.** 268 from the Pali canon in translations of 1881 to 1930 (most from Max Müller's Dhammapada and Fausbøll's Sutta
Nipāta), 232 from thirteen other old books, each checked letter by letter against its scan. For a few hours the Pali lines were Bhikkhu
Sujato's: his translations are CC0, but he asks that they not be used in AI-derived technologies, and this app is written with
AI's help. The licence allows it; Shawn chose to honour the request (2026-12-30). A request beside a licence counts. No safe English was found for
the Bodhicaryāvatāra, the Thirty-Seven Practices, Seven-Point Mind Training, the Eight Verses, Tilopa, Hakuin or the Xinxin Ming, so those are
gone; Śāntideva speaks through his Śikṣāsamuccaya, and the Zen teachers through Nukariya's book of 1913.

**How a line is taken.** The translator's words, old spellings included. It may gain a capital at its start or a full stop at its end, or
lose a translator's brackets and what they explain; verse is set as one line; "…" marks a gap; scanning errors are put right.

**In the code.** `src/sources.ts` has one form, `TextSource` (work, author, translator, year, licence, url, lines), used by
`src/passages.ts` and `src/quotes.ts`. The app's choices and the **About** page are both made from them, so they cannot
disagree. `src/about.html` has the page's own words and four places that `scripts/about.ts` fills when the site is built
(the passages' count and sources, the quotes, the typefaces' notices with their licence whole); a missing place or field stops the build.

## About, inside the app (2026-12-31)

**Its shape:** a title page (the mark, the name, the version and build, **Copy a report** and **Its source**), then
parts: the passages and their sources as rows (how they are quoted, folded), other quotes, the typefaces (the licence
folded), the stars, and where to write.

**A page of the app**, not of the site: an old app would show a newer page, with the wrong rights in it (Shawn). It is a view beside
the others (`{ view: 'about' }`), reached from Home's ⋯, so Back, Esc and the slide are every page's. The build puts its words into
page.html. The site's /about/ opens the app there (testers' older builds, and Apple's answers, name that address). Privacy and Support stay on the site: the stores ask for them.

**Which build.** `scripts/version.ts` is the one source: Version, Build (the stores' number: the count of commits), the date, and the whole
string in semver's form, `1.0.0+575.gbe92abf`, as Dharmatiles writes it, with `.dirty` when what the app is made from was not all committed.
What follows the + is called build metadata. Dharmatiles counts from its last release; here the count is of every commit, so that it is the stores'
own number. The site's build needs the whole history for it (pages.yml). That string, with GitHub's mark after it, is a link to the very commit
on GitHub (Shawn); so a release is refused until its commit is pushed (release.ts).

**Copy.** A copy icon anywhere is `copyButton` (dom.ts): it puts text on the clipboard, is a check for a moment once the clipboard has it,
and is a copy icon again. The word for making another of a thing stays Duplicate, which has no icon. About's is the words **Copy a report**, and takes the **state** of the app (studio/state.ts): what
Export everything carries, without the files' bytes, and `app`: the build, the settings by name, the files' sizes and the last 100 messages. Import takes it.
It has the person's notes in it, and says so beside the build. Never in it: the devices' key, their names and addresses, a join link's token.

Language check: **Version**, **Build** and **Copy**, one meaning each. No new kind. One way fewer to read About. Reviewed by orin before it was built (nine changes, all taken).

## The support page (2026-12-29)

`src/support.html`, built as it is to `dist/site/support/`, beside the privacy page and in its manner: the App Store
asks for a page with a way to reach us. It gives the address, what to try when there is no sound, and a link to
Get the app. Nothing in the app links to it.

## Get the app (Shawn, 2026-12-31)

`src/app.html` and its pictures, `src/app/`, built as they are to `dist/site/app/`, beside Privacy and Support and in their manner: the app is on
iPhone, iPad, Apple Watch and Android for early testers, what it looks like, and one button, **Ask to be a tester**, an email to
bell@healtoletgo.com begun for the person. The address is on the page as text too, for whoever has no mail app. The way to it is the last line
of Home, in a browser only (no `shell`). When the stores are public the same line and page lead to them. Its pictures are the stores' own
made smaller, but for the Android phone's and the iPad's: made again when those are. Each is in its own device's frame, drawn
in CSS, all at one scale (`--mm` to a real millimetre) with their middles on one line, and they drift by in a loop without an end (Shawn), held by a
tap; dragged or thrown, they go on at that speed and ease back into the drift; where motion is unwelcome, a row to scroll. The maker's mark is on a corner: Apple's, as Shawn asked, though Apple's own
guidelines reserve it; Android's robot, with the credit its licence asks for. The caption names what is shown, never the device.
Language check: **Get the app**, one meaning, in both places; "tester" as Support had it. No new kind. Reviewed by orin (it proposed an item in ⋯;
the line at Home's foot is instead of it). Two ways lead to the page: Home's line, for this device, and the end of Add, for the other one (Shawn, 2027-01-01:
Add is the place for the stores' links).

## To review (Shawn, 2026-12-31)

`src/review.json`, made into `dist/site/review/` by scripts/review.ts: what waits for Shawn, what is live, built, being built and next, and what was
decided for Shawn. Kept true with each piece of work, in the same commit. Nothing links to it and it asks search engines to pass by, but the site
and this repository are public, so nothing private goes in it.

## The privacy page (2026-12-01)

`src/privacy.html`, built as it is to `dist/site/privacy/` (GitHub Pages:
bell.healtoletgo.com/privacy/), the page Apple asks of a HealthKit app; its own
colours (a copy of styles.css's day and night inks, kept by hand: the page stands alone and fetches
nothing, so it takes no stylesheet), Sky's faces carried in it. It says what the code does: everything kept on the device
(local storage, IndexedDB); no account, analytics, ads or tracking; Export and Import only the file
you choose; your devices only to each other, on the local network, sealed (Devices); Apple Health written (name, notes, rating),
never read, readable by apps you allow; the watch given practices and bells over Apple's connection;
no location, microphone or camera; and what does reach the network: only the web host serving the page
(the typefaces are carried in the page, src/fonts). Questions go to the repository's public issues. Home's ⋯ has **Privacy**, before About
(Apple's guideline 5.1.1 asks for a link in the app), opening it outside the app (the desktop shell
and Capacitor's open an https window in the system browser). Words: **Privacy**, one meaning.

Reviewed by orin before it was built (approved with changes, all taken: `TIME_OWN`, one list of what
Time writes; the shell's metadata keys from About's own keys; `sameAbout`; `ratingOf` at the edge,
Import and the folder; `RATING_MAX`; the colour jobs said again (selection is lake blue); the stars
drawn as a glyph, not a character; the watch "over Apple's connection", not "directly"; the iOS shell
checked to open the link outside, in Capacitor's own code). Build review (orin), fixes taken: the
ratings one list (`RATINGS`; `Rating` and `RATING_MAX` from it); stars that a failed write did not
keep drawn back; `resaid` for what Health is told again; focus said once; the page's copy of the
colours named. Not tried: Android opening the link.

## Intentions and reminders (later)

- Placing a practice on the line is its own gesture (to be decided: a row dragged onto the line, or
  its own sheet), never a tap on a catalog row, which opens it; + keeps one meaning, a new one.
  Placed, its sheet opens: Practice, At (the stepper pill: − 7:30am +, steps of 5m, typed with its
  am/pm, since a bare 7:30 is a duration), Days (seven weekday chips; none and a date is once),
  Remind me.
- Past occurrences that were not played are not drawn: an intention passing is not a failure.
  An intention never becomes a session; a session begun from its reminder remembers it.
- Reminders are local notifications, native only (iOS now): gentle words ("A moment of
  stillness?"), never escalating. iOS keeps 64 pending; a repeating weekday trigger is one each, so
  about nine every-day intentions fit, and the sheet says so when it is reached. The web cannot keep
  a reminder with the page closed, and says so instead of pretending.

## A score's duration, honoured inside another (later)

The brief's anchors ("a bell at 10m:00s whatever comes before") reduce to a hole closed: a nested
score's `duration` is now ignored inside another (the parent's allocation decides), so one property
means two things by position. The law: **a score's duration means one thing everywhere**: exact or a
range is its time; fill is the time its place gives it. Then "at 10m" is a 10m score followed by the
bell, and the brief's constraint solver is the layout that exists; a conflict is the existing
"needs at least" bar. The editor's sugar: a stamp offers "Starts at 10m:00s", which wraps what comes
before into a score of that duration (Unwrap undoes it). No Placement mode, no anchor property. The
score root's default becomes fill, with a migration so user scores that rely on the inherited 20m
keep it; a layout snapshot test proves the built-ins unchanged.

## Sync

Home's ⋯ has one row, **Sync**, for what keeps itself up to date and for the two things done once. It is a view
(as About is: Back works, also from Time), `studio/sync-page.ts`; what it says is worked out in `studio/sync-state.ts`,
which is pure and tested. The design it was built from is `review/sync/`.

- **A sentence,** the head's quiet line, leads with what matters: "Everything here is synced.", "Studio Mac is
  behind." (it lacks what is new here), "Your iPad could not sync.", "Nothing syncs yet." and the like.
- **Parts:** this device (its own name, and "This iPhone" at its end, or beside it on a wide window); "Syncs with",
  your other devices (furthest behind last) and Apple Health or Health Connect (with none, "Your other devices", what
  joining does, and the button); "A copy in one file". Each row has a sign for what it is. Each is a
  name, how it stands, and a line of your sessions from a year ago to now (equal steps for a day, a week, a month):
  dots where it has them, broken where it lacks them, other apps' as a thin quiet stroke beside it (this device's and
  Health's lines only). A line is drawn from counts per stretch, one path each for line, gaps, dots and strokes, however
  many sessions.
- **A device's row:** "Synced today, 8:52am"; under it only when there is something: "6 new sessions here since" or
  "Changes here since" and "Open Bell & Silence on it, on this network."; "Could not sync at 8:52am: …" with its cause;
  an older or newer version; a file too large. Kept for this, on this device alone (`LastSync`, IndexedDB beside the key,
  never in `Device`, which is merged and sent): when the two last synced directly, the last failure, its version, and a
  digest of what it then had (this device's, less what it wanted and was not given). An older one is given nothing, so
  no digest is kept for it. A device only absent (it cannot be reached) has not failed: that goes to the messages log.
- **Disconnect** (in a device's unfolded row, calm, never red, as nothing is lost; not on this device's own, or
  anywhere in a browser, which could tell the others only on a press) is a goodbye, not a lock: no new key. Pressed, the
  question is asked in its place, "Disconnect iPad, last synced 22 December? Your other devices stop syncing with it as
  each hears. Both keep what they have. If you are giving it away, delete the app there." (never synced: no date; no
  other devices: "This iPhone stops syncing with it."), with **Disconnect** under it; folding the row or leaving puts it
  back. Then "iPad disconnected.", and no Undo.
  - What is left is the device's tombstone `{id, deleted}` in the device list, and **it always wins**
    (`mergeDevices`): however late a `met`, it stays disconnected. Device records are in no bundle, so a tombstone reaches no
    practice or session, no export and no import.
  - At once the removed device is told (`tell`: one request with the device list, if it can be called now) and the
    others are synced with as usual; one out of reach hears later, and that is only logged. It is not called again.
  - A disconnected device that calls is answered with the device list only: nothing else given or taken (a join's code
    stays unused).
  - A device that reads its own tombstone, before it takes anything in or says a join is refused, drops its key, its
    device list and what it kept of last syncs, and takes a new id (`Here.left`). All its practices, bells and sessions
    stay. Its page says "This iPad was disconnected from your devices. Everything here stays. To sync again, join again."
    until it has met a device again; it joins again with a QR code, under the new id.
  - Accepted: one that has not heard still syncs with the removed one, and may relay, until it hears. An older build is
    refused by updated devices and never told (it lists itself as met again, which changes nothing on them).
- **Health’s row:** "Sent", "1 session not sent yet" (a deletion counts), while sending "Sending, 812 left", "Showing only" or "Not allowed"; never "is there" (one deleted
  in Health stays deleted). "Bell & Silence sends them to no other device." It is in the list once Health was asked,
  and unfolds to **Disconnect**, asked in its place: "Disconnect Apple Health? Your sessions stop going there, and other
  apps’ leave Time. What is already there stays." (an iPhone adds where its permission is taken back; Android's is given
  back by the app). Then the row goes and + offers **Connect** again.
- **This device** has a pencil by its name: changed in its own place (Enter, the check or leaving keeps it; Escape puts
  it back; 64 at most, said; emptied, it is the system's again and follows that).
- **+** is Add, in this order: Apple Health or Health Connect with **Connect** (gone once allowed); "On this Wi-Fi", the
  devices found, each with **Join**, and what to do under them (looking: the mark with rings going out; after 20 s
  "Nothing found yet."; both names the same: "Rename this one"); "Not in the list?", the code and **Scan its code**.
  Last, "No app on your other device?" and the address of Get the app, as a link: one address for every device, whose page will lead to the
  stores (not on a website with no camera, which cannot join).
  A website has **Scan its code** alone, whose camera opens in the page (with no camera, it says it cannot join).
- **A join's question** is a page, "Join X?": one sentence, the number if there is one, the two devices, Yes or No. It
  is a place on the history, so Back, Escape and a swipe answer No. What ended it without a join is said on the page it
  returns to. The words are `question()` and `onWifi()` (`sync-state.ts`); the screens `studio/join-page.ts`.
- **A copy in one file:** **Export** (everything) and **Import**, side by side. Pressing Import shows what it does
  and **Choose a file**, and then what came of it. Export of one practice, session or bell stays on that thing.
- The local network is asked for on Add, or on opening Sync once a device is known; a device that has met none does
  not listen at launch. An iPhone's refusal, no Wi-Fi address (so no code) and a refused camera are said on the page.
- **Ways in:** the ⋯ row; "Open Sync" on the messages that a device joined, is newer, or a session waits for Health
  Connect; "through Apple Health" on another app's session on Time; a join code's link.
- A message (toast) stands under the page's words, never over a button or the code.

## Health

The app's records are the authority for its own sessions; Apple Health and Health Connect are a
sink, and a view of others' records. Why it is so: `docs/design/health.md`. The bridge is
`native-health.ts`, the same on both phones (iPhone: `Health.swift`, in the `Native` plugin;
Android: `HealthPlugin.kt`, the plugin `Health`): `health()` gives `{write, read, history}`, each
`unavailable`, `unsupported` (a Health Connect without mindfulness), `update`, `ask`, `on`, `off` or
`unknown`; `connectHealth`, `openHealth` (Android alone: where what is allowed is changed; Apple documents no address for its Health app), `mindful`,
`mindfulAbout`, `mindfulOthers`. Writing not allowed, `mindful` and `mindfulAbout` are refused on
both, though nothing of the session is there.

**Android (Health Connect, `androidx.health.connect:connect-client`):** meditation-type mindfulness
records, `session:i` as `clientRecordId` with the time of writing as its version, the name as title,
the notes; no rating. A session's records are found by those ids among our own, which
[needs no read permission](https://developer.android.com/health-and-fitness/health-connect/test/test-cases),
so a set is replaced and deleted, and notes said again on what is still there, also after a
reinstall. (Hole: on Android 13 and older without history, records older than 30 days before the
first allowance are not read, so not found.) That Health Connect was asked is in no backup or device
transfer. The sheet asks write, read and
history together; history refused, others' older than 30 days before are not given, and it is said.
**Disconnect** (2027-01-01), from Health's row on Sync (`disconnectHealth`): the app writes and
reads nothing from then, other apps' sessions leave Time, what was sent stays in Health, and + offers
it again. The choice is kept on this device (`bellsilence.health.off`), so a launch does not turn it
on by finding the permission still there; while it stands, what the phone allows reads as never
asked. Android gives its permissions back (`revokeHealth`; Android 14 on takes them away when the
app next closes); an iPhone's stay until Settings. Connect (`allowHealth`) starts again and sends
every session; one deleted meanwhile is removed then.

Missing or old Health Connect (Android 9 to 13 need the Play app): Add offers to install or update it, which opens Play.
Without the mindfulness feature: Add says the phone can't keep them yet. Android 8 and work
profiles: nothing of Health on Sync, and the log says why. Revoked: the sessions leave Time, and Sync says how it stands.
Health Connect's "why" opens the privacy page (`HealthRationaleActivity`).

**On Sync** (above). Allow asks to write and to read on the system's one sheet, either refusable. Whenever writing
turns on, here or in the phone's settings, every session is owed to Health and sent (`health.ts` `heard`), so those
kept while it was not yet asked go too; one already deleted there is written again only when writing has been off.

**Writing:** A session is
written once it is final: one mindful sample per stretch of a second or more (what played, without
its pauses; `mindfulOf`), each named `${session}:${i}` (its sync identifier) and carrying its
session (so the session's samples are found again), what played (its name) and its notes, which
Health shows with each sample (and any app allowed to read mindful minutes can read); a rating, when
there is one, goes with them. One message to the shell, `mindful(session,
samples)`: the session's whole set replaces what was written of it, and `[]` is its deleting. One
place sends it (health.ts): every session kept is heard with what was kept before, and only a
session newly final, or with more stretches, or deleted, is sent; a checkpoint is not; notes
changed are said again only on the samples still there (`mindfulAbout(session, about)`, its own
message), so a sample deleted in Health stays deleted (unless its session is resumed and gains a
stretch: its whole set is written again). A write Health refuses (the phone locked, as when a session
ends in a pocket) is kept and sent again when the app is back, and why is in the messages log (a
refusal with the app in front is a card, with the last refusal under it). A session kept while
Health cannot be asked, or while Health Connect needs installing or updating, is owed the same way
(`time/owed.ts`), and the latter is said to someone who had allowed writing. The shell resolves a call
only when it was done: Health not allowing it, a sample it cannot read, a delete or a save that
fails is rejected. What a session says is changed by saving its samples again at a later sync
version, with nothing deleted first. Health's state is asked again when the app is back
and when Sync opens (it can change in Settings). Sessions merged in by Import are written too.
The shell names each thing a session's About says `BellSilence` and its key capitalized
(BellSilenceName, BellSilenceNotes, BellSilenceRating, a number), from the About itself: a new field
of About needs no change there, nor in health.ts (`sameAbout` decides "changed").
**The phone is the one writer to Health.** The watch's sessions come to the phone as records
("Recording") and are written as every session is; the watch has no HealthKit. (This was to be the
other way, the watch writing its own samples and the phone reading them; one writer and one record
is simpler.) Hole: a session played on the watch reaches Health only when the phone's app next runs.

**Reading:** others' mindful sessions are a type of their own (`OtherSession { id, source: { id,
name }, start, end }`, time/other.ts), so export, sync and delete cannot take one. They are read
whole when Time opens or returns to the front (studio/others.ts) and held only while the app runs:
never kept, exported, synced or put in Copy or Report, which say states and counts only
(`tests/health.test.ts` holds each). In Time they open, count and are in the totals, grey,
under the app's name; their page says whose it is and to change or delete it there. Records of our own bundle id are
never read back, and one of theirs that is the same session as one of ours, or of another app's, is counted with it
("One session, however many apps kept it", under Time). Apple never says whether a read was allowed, so asked is `unknown`. A bad entry from the
shell is told by its place and field, never by app or time. Hole: whether they show on the person's
other devices is Shawn's to decide (1.0: only on the phone that read them).

## Sync (only if wanted)

First, **Export everything** and **Import** (Home's ⋯ menu): one file, merged in. Then a folder
(iCloud Drive or any synced folder) that each device merges with: travel with you, no account, no
server, the person's own storage. Shawn's choice (2026-12-01): the folder is all sync needs to be.
Writes at the same time are made impossible rather than resolved: **each device writes only its own
file** in the folder (named by a device id it makes once), written whole to a temporary name and
renamed into place, so no file has two writers and none is read half-written; each device reads
every file there and merges it into its own store (`merge` is commutative and idempotent, so the
order and the repeats do not matter). A folder service's own conflict copies are just more files to
merge. A server and sign-in only if adoption ever pays for them, and then
the same `merge` over another transport. The brief's Supabase, providers, identity linking, device
enrollment and E2E key design are deferred whole: each brings obligations (in-app account deletion,
a privacy policy, provider parity, a free tier that pauses) that a local-first app does not need yet.

### Sync folder (built, 2026-12-01)

Replaced by Devices, 2026-12-02 (below): kept as the record of what was built.

**What it is.** A folder the person chooses (in iCloud Drive, Dropbox, or anywhere their devices
share) that every device keeps in step with by merging: no account, no server. Home's ⋯ has **Sync
folder** (checked while one is chosen), only where a folder can be chosen. Chosen when off: the
system's folder picker, then a sync at once. Chosen when on: it is let go (unchecked; nothing in the
folder is touched). To change the folder: off, then on.

**What is in the folder.**
- `d-<ten base-36>.json`, one per device (the id made once, kept in localStorage; no `:`, which
  Windows' file names refuse): a bundle, the same form Export everything makes, of everything this
  device keeps, tombstones included, in id order (the same things are the same text, so an
  unchanged store writes nothing). Only this device writes its file: no file has two writers.
- `files/<id>`: each file people added, its bytes as they are. Its type is in the bundles
  (`assets[id] = {type}`, with no `data`): **a file in a bundle has two forms**, its bytes in base64
  inside it (a bundle that is one file: Export) or beside it (the folder); taking in reads both
  (`blobOf`), so an Export everything dropped in the folder brings its files. Write-once: an id is
  its bytes, so a file already there is not written again, and none is deleted.
- **Every `.json` in the folder is taken in**, whoever wrote it: other devices', a folder service's
  conflict copies, an export dropped in. One that is not a bundle is left alone; one from a newer
  version is skipped, and said once.

**sync** (`src/studio/sync.ts`, the one verb): take in each bundle whose size or time changed since
this device last saw it (all at launch), its own too, exactly as Import does (`takeIn`, the one way:
files kept by id, objects through `merge` and the gate, sessions through `mergeIn`); then copy out
each file the folder has not; then write this device's bundle when it is not what is kept (written
whole: the browser writes a swap file and moves it into place on close, so none is read
half-written). When: on choosing, at launch, when the app comes back, when it is put away, and each
minute while in front; one at a time (asked while one runs, one more runs after it). Nothing is
said but a name given way ("Evening became Evening 2.", Import's words) and a failure.

**Where.** One path: the File System Access API (`showDirectoryPicker`; the folder's handle kept in
IndexedDB, `bellsilence-folder`): Chrome, Edge and the desktop app (Electron is Chromium). The
desktop shell answers the page's permission checks yes (as Electron does by default for the rest),
so the folder stays allowed across launches, and lets the page into iCloud Drive (which lives in
~/Library, otherwise kept from pages); nothing in src knows. In Chrome after a restart the
permission must be asked with a press: the item stays checked, and the first click or key asks (Chrome's
own prompt; "Allow on every visit" ends that); refused, the folder is let go.

**Privacy.** Sessions are the app's own records and go; nothing read from Apple Health is kept, so
nothing of Health reaches the folder.

**Language check**
- Words: **Sync folder** (UI) and **sync** (code), one meaning: keeping in step through the folder.
  The npm command that readies the native projects, which was `sync`, is now **wrap**. **device**
  (code: one install, whose file it is). **take in** (`takeIn`: what Import and sync share). Kept:
  bundle, merge, tombstone, written, Import, Undo, file. Rejected: round.
- Kinds: none new. A device's file is a bundle (the file kind Export makes); a folder file is a kept
  file under its id.
- Kernel: none new: sync is Import repeated over a folder; `merge` and the gate unchanged.
- Second paths removed: Import's own taking-in is `takeIn`, which sync calls; Undo's whole-store
  snapshot (see Records). Named, allowed: a file's two forms in a bundle (inside, beside).
- Holes: closed: Undo after a merge. Named: no sync folder on iOS (no signing team, so no iCloud
  entitlement; and its web view has no folder picker), nor in Safari or Firefox (no File System
  Access): Export and Import there. Files are never deleted from the folder. A device's file is
  rewritten whole (it grows with the sessions; split by year if it must). A device no longer used
  leaves its file (harmless: taking it in again changes nothing). A sync started as the app is put
  away may not finish (the next launch's covers it). A session's notes written on two devices: the
  later write wins whole (as Import). A file named by a thing but in no bundle's folder stays
  missing (as Import).

Reviewed by orin before it was built (approved with nine changes, all taken: sync the one word and
`npm run wrap`; no "round"; `d-` not `d:`; the type in the bundle, not the path; takeIn the one way;
Undo as its own commit; one sync at a time; the press after a restart; a file's two forms named and
tested).

Build review (orin), fixes taken: a bundle is read again until every file it names has reached
the folder (a service may deliver the bundle first); a bundle is read only when its size or time
changed, and only files not kept here are read; one tab syncs at a time (Web Locks: tabs share a
device's file); a folder moved, deleted or no longer allowed is let go and said once; this device's
file missing is written again; what was seen is of the folder now (forgotten on choosing); the
press that may ask is a click or a key, asked again if refused as no press; a press answered after
the folder was let go does nothing; `bundleOf` makes Export's bundle and the folder's (files inside
or beside, in id order both); the desktop shell allows only file-system checks; `folderChosen`.
Kept, with reason: the folder's names (`deviceFile`, `isBundleName`, `isFileId`) stay in merge.ts
beside the bundle's form, which is pure and tested; sync.ts reads the store.


### Devices (design, 2026-12-02): replaces the sync folder

**What it is.** Your copies of Bell & Silence keep in step by meeting on the same network: no
server, no account, no folder, nothing stored anywhere but your devices (and Apple Health, if
chosen). You are in one place at a time, so meeting is enough: the phone that went on retreat
catches up when it is home with the Mac. The sync folder, its picker and its files are deleted.

**Native and browser, one exchange.**
- A **native** device (the desktop app; the iPhone and iPad app) listens on the local network,
  says it is there (Bonjour, `_bellsilence._tcp`; the instance name is its device id, the TXT
  record only `{v}`, the store's VERSION: nothing readable about you), finds the others, and syncs
  with each it finds, by itself: when one appears, when the app comes to the front, a few seconds
  after something is kept, and each minute while in front. Only while the app is open: a closed or
  backgrounded app is simply absent.
- A **browser** (the official site, https) cannot listen and may not reach a local address
  (Safari forbids it, WebRTC too: tested 2026-12-02 on iOS 26.6). It reaches a native device
  through a window that device serves (`http://<IPv4>:<port>/window`): the page opens it on a press,
  hands it the exchange, the window carries it to its own device (same origin, plain HTTP, allowed)
  and back, and closes (tested: 1 MB each way in 1.8 s on an iPhone). So in a browser, sync is a
  press: **Sync** in Home's ⋯ (and only there), shown once this browser knows a native device. The
  browser keeps its data where it always has (the official site); there is no second copy.
- One native device met is enough: natives sync among themselves, so what a browser gave one
  reaches the rest. The watch is unchanged (it goes through its phone).

**The exchange** (`sync`, the one verb; the same for both). Two requests, each an HTTP POST to the
other device's `/sync`, each body sealed (below), each carrying `version` and `devices` (every
device the sender knows, itself first):
1. The caller sends `{version, devices, have}`. `have` is a **digest**: each of its things' and
   sessions' ids (tombstones included) → SHA-256 of `canonical(k)`, first 16 bytes; and its files'
   ids. The callee answers `{version, devices, give, want}`: `give` is a bundle (Export's form,
   files inside) of what the caller lacks or holds differently; `want` the **ids** the callee lacks
   or holds differently.
2. The caller takes `give` in (`takeIn`, as Import does) and sends `{version, devices, give}` with
   what was wanted; the callee takes it in.
Differing hashes are sent both ways and `merge` decides, the same way on both (commutative,
idempotent, later wins, tombstones win), so no exchange loses a change and a replayed or repeated
one changes nothing. `digest` and `lacking(bundle, have) → {give, want}` are pure, in merge.ts.
- **Versions differ:** the newer device takes from the older (it can read it) and gives nothing;
  the older says once "Another of your devices has a newer Bell & Silence; update this one to sync
  with it."
- **Size:** files are given up to a budget per exchange (8 MB); the rest stay wanted and come next
  time, so it still converges. A file over 45 MB (`LARGEST`) is not given: inside a body it would
  pass the carriers' 64 MB, the whole request would be refused each time, and nothing behind it would
  ever arrive. The device that holds it says so, once; the rest syncs. (A video may be 60 MB, so
  one of 45 to 60 MB stays on the device it was added to.)

**Devices are kept like everything else.** A device record `{id, name, kind, addresses, met}`:
`kind` is only its icon (computer, phone, tablet, browser); whether it can be called is whether it
has addresses (IPv4 and port); `met` is the latest time any of your devices finished an exchange
with it, and plays `written`'s part: the lists in `devices` combine by `mergeKept`, the one merge
(and a removed device is its tombstone, which always wins). **A device's name** is one per device: the system's (the computer's name; Android's device name;
UIDevice's; what the device is, before the shell has said; "Safari on iPhone") until it is typed over
on that device (`nameDevice`; kept in `bellsilence.device.name` only while it differs from the
system's, so that blank follows the system again). Only a device names itself, and the system's own
name is never changed. It is what the others see: found nearby, in the code, questions, toasts and
their lists. A new name reaches them at the next sync, in the record they already keep. Any name from
a code or the network is held to 64 characters with control and direction characters taken out
(`cleanName`, sync.ts).

**Your devices share one key.** Every body is sealed with it: AES-256-GCM (WebCrypto, in the page
on every device) with a random 96-bit IV each time. A body that does not open is refused, quietly.
Nothing more: a replay can only re-offer what merge already holds.

**Joining (2027-01-01).** One join, by a token, reached two ways: a QR code carries it; Nearby
agrees it by a number. `src/join.ts` (pure; tests/join.test.ts) is the join by code and what both
share; `devices.ts` gives it the network, the clock and what is kept.

- **The code** is `https://bell.healtoletgo.com/join/#<IPv4s>/<port>/<id>/<token>/<name>`, token and
  name in base64url. At correction Q it is never more than 57 modules across (151 bytes): the name
  is what still fits, cut at a whole character with "…", and the whole name comes with the first
  answer. The site's `/join/` page leads to `/#join=…`, which is also what an older
  app's code says (no name in it). Both apps claim `/join/` as they do `/play/`.
- **Making a key waits for a join.** Looking and showing a code make none.
- **Two Yeses.** Reading a code asks "Join X?" on the device that read it. Its Yes sends a knock,
  `{knock: {from, name, to}}` sealed with the token's key, every second; the one showing the code
  asks "X wants to join" and answers `{knock: {from, say}}`, `say` being `wait`, `yes`, `no` or
  `busy`. The token opens nothing until Yes is pressed there, and then only for the one that asked.
  Only after `yes` does `sync(here, carry, token)` run, so nothing of anyone's goes over before.
  The shown device makes its key at Yes.
- **How it ends**, each a state: `no-here`, `no-there`, `time` (2 minutes), `silent` (10 s without a
  word: the other went away), `busy`, `two-sets`, `old`; by number also `too-many`.
- **One join at a time.** While a number or a question stands, a knock hears `busy` and an ask for a
  number `{busy: true}`. A code read here ends a number attempt without a word.
- **Done:** the toast says "iPad joined. 9 sessions came from it." on both (none: "iPad joined.").
- **An older app** cannot read a new code ("it is not another device's QR code"). A new app does not
  join by an older one's code, which has no second Yes: "Update Bell & Silence on your other device
  first, then scan again." (`old`), and nothing is sent. Devices joined already sync as before. An
  older build answers a nearby look with 400 and is not listed.
- **In a browser** the website's own camera page reads the code (`studio/scan.ts`, states
  `looking`, `not-ours`, `read`, `refused`, `no-camera`, `failed`; `scanning.ts`), with
  BarcodeDetector where there is one, else jsQR (Apache 2.0, LICENSES.md), loaded only then
  (`/join/reader.js`). The camera is always let go, also while the page is out of sight. The join's
  Yes opens the window in the press; it says what it waits for and what came of it, with Close.
  Two websites cannot join.
- **What a screen asks** (`devices.ts`): `joinNow()`, `joinYes()`, `joinNo()`, `codeRead(text)`,
  `scanned()`, `joinCode()`, `onJoined(name, came)`; `deviceName()`, `systemName()`,
  `nameDevice(typed)`.

**Nearby.** Two native devices join by a press and a number, with no camera. No key and no token is sent: both derive the token, and the join is then
`sync(here, carry, token)`, unchanged. `src/nearby.ts` (pure; tests/nearby.test.ts) is the exchange,
`devices.ts` what gives it the network, the clock and your key.

- **Names only while + shows.** A found device is asked its name, and a new ask (by number or code)
  answered, only while + is in front (`adding()`); an ask already standing goes on while its screen
  is (`shown()`). Nothing is added to what is broadcast. With no key, the advertisement and the
  search stop once + is closed and no join is under way; with a key they go on, for the devices
  joined. Out of front a phone stops looking (an iPhone keeps answering while it runs; Android rests
  whole, unless a sit plays).
- **What the network sees.** The advertisement holds a random id, a version and a port, no name.
  Its host record is the system's: on an iPhone and a Mac it is the computer's mDNS name
  ("Robins-iPhone.local"), which comes from the device's name, so anyone on the network who looks
  can read it (neither NWListener nor `dns-sd -R` takes another). On Windows and Linux the host is
  the id.
- **Bodies** go over `/sync`, JSON with binary in base64, under 4 KB. A presses, B is asked:

  | | A sends | B answers |
  |---|---|---|
  | look | `{look: B's id}` | `{name}` |
  | ask | `{ask: {id, name, to, commit}}` | `{public}` or `{busy: true}` |
  | reveal | `{public: A's}` | `{}` once its hash is `commit` |
  | match, every second | sealed `{from, match: true, false or null}` | the same form |

  `commit` is SHA-256 of A's raw public key; keys are fresh P-256 each attempt. HKDF-SHA-256 of the
  ECDH secret, its info "bell-and-silence nearby" and the SHA-256 of the JSON
  `[commit, A's id, A's name, B's id, B's public, A's public]`, gives 56 bytes: token 16, sealing key
  32, number 8 (mod 1,000,000, shown "042 917"). One in the middle gets a different number on each
  side. `from` stops a message sent back from passing as the other's. Ids, names (at most 64
  characters, no control or direction characters) and key lengths are checked; anything else goes to
  `answer()`, which refuses it, as an older build does (it is then not listed; the code joins it).
- **Yes on both, or nothing.** B's `token()` gives the token only when Yes was pressed on B and A's
  `true` has come; A joins only on B's `true`, having sent its own. `used()` clears it. It is never
  drawn as a code. Whose key is kept: `agreed()`, B as the one shown; B makes a key before its Yes
  if it has none.
- **Limits.** One attempt at a time (another is told busy). Unrevealed ends at 10 s, silence for 10 s
  ends it, nothing outlives 2 minutes. Five asks are answered each time Sync is opened; a sixth is
  not, and B says so. Both pressing: the lower id's ask stands. No, Back, leaving Sync, hiding the
  app or opening the player says No.
- **One line of posts.** Nearby's and sync's go one at a time (Android lets go of the last answer at
  the next POST), and no sync of the found devices starts during an attempt.
- **Looking.** Every 5 s, each found device that is not yours and not removed is asked its name; no
  answer, no row. With a key, opening Sync is enough to listen; without one, Add. While Add is
  shown and the network refused, it is asked for again every 2 s, so allowing it is taken up there.
- **What a page asks** (`devices.ts`): `nearbyOn({shown, adding, changed})`; `nearbyNow()` gives `rows`
  (`{id, name}`), `attempt` (`role` a or b, `name`, `number`, `yes`, `joining`) and `said` (`outcome`
  `no-here`, `no-there`, `time`, `silent`, `busy`, `too-many` or `two-sets`, and `name`); `nearbyPress(id)`,
  `nearbyYes()`, `nearbyNo()` (No, and Back within Sync). The words are `nearbySaid` and
  `nearbyEnded` (sync-state.ts). In a browser there is no Nearby.

**Addresses.** Natives find each other by Bonjour each time. A native listens on one named port
(8742; the next free one only if it is taken), so a browser's remembered addresses survive a
restart. A browser opens the window at the address met most recently; if it has not answered in
four seconds, the page navigates the same window to the next (a navigation, not a new window).

**The window, hardened.** `/window` is a fixed page with a strict CSP, and the shell serves nothing
else but `/sync`. The window takes messages only from the official origin and posts only to it; the
page takes answers only from the window it opened (`event.source`); the window keeps nothing. The
page opens it synchronously in the press, before any await. `/sync` sends no CORS headers and
refuses a body over a cap (64 MB) before opening it.

**Devices** are rows on Sync (above). Add shows the QR code on a native, with **Scan its code** on a phone or tablet;
a browser scans a native device's code with its own camera.

**Where it lives.** All of it (digest, exchange, sealing, joining, Devices) is page code
(`src/studio/devices.ts`, replacing `sync.ts`), the same on every device; the window is its
`carrier` in code. A native shell gives the page one interface, `Shell { say, find, serve, post }`
(say and find: Bonjour; serve: `/window` and `/sync`, each request handed to the page and its answer
returned; post: an HTTP POST to another native, which a page may not make), reached only through
native.ts, the one boundary: the Capacitor plugin implements it, and an Electron preload
(`contextBridge`) the same shape. Electron: Node's http and a pure-JS mDNS. iOS: Network.framework
(`NWListener`, `NWBrowser`), with `NSLocalNetworkUsageDescription`, `NSBonjourServices` and
`NSCameraUsageDescription`.

**Privacy.** Nothing leaves your devices but to your devices, sealed. The key is kept on each
device (IndexedDB; the system keychain later). The privacy page says so, and drops the folder.

**On Android (2026-12-31).** `Devices.java` and `ScanActivity.java`, the iPhone's carrier in
Java, with one difference: a body is never a string on the bridge. A request's body is written to a
file in the app's cache, which the page reads at its file address; the page writes its answer, and
what it posts, with `file`, a slice at a time; a POST's answer comes back as a file too. (As base64
strings, as the iPhone still has them, 45 MB hung a phone and 60 MB killed it.) Android 17 asks for
the local network on Join (or on Sync, once a device is known), and the page says why while it asks. Out of sight
and playing nothing, the app stops answering (Android may freeze it), and answers again in front.
Measured with a computer on the same Wi-Fi: a Galaxy A14 takes a 45 MB file in 40 s and sends it in
47 s, most of it the network (2 MB/s). The Android 17 emulator: 3 s and 14 s. Hole: every carrier
closes a connection after 60 s, so on a network slower than 1 MB/s the largest files never cross.

**Order.** (1) `digest`, `lacking`, seal and open, and the exchange against an injected carrier,
tested in `node:test` with two bundles; (2) `Shell`, the Electron preload, Devices: desktop ↔
desktop; (3) the window, hardened, browser ↔ desktop on an iPhone, and in the same commit the
folder deleted: `deviceFile`, `isBundleName`, `isFileId`, `blobOf`'s, `bundleOf`'s and `takeIn`'s
`beside` (a file in a bundle has one form again: inside it), the `bellsilence-folder` database
(deleted at launch), the test page (`spike/`); (4) the iOS shell and Scan (first checking
`crypto.subtle` in the Capacitor page).

**Language check**
- Words: **Devices** (UI; `device` is already the code's word for one install), **Sync** (UI, a
  browser's press, in ⋯ only; `sync` the code's one verb, now keeping in step with your devices),
  **join** (code and prose; the URL's `#join`), **Scan**, **key**, **token**, **met**, **digest**
  (`have`), **native** and **browser** (prose only, not a field), **carrier** (code: the window; the
  path stays `/window`), **address** (IPv4 and port). Kept: bundle, merge, take in, tombstone,
  device, written. Gone: Sync folder, set. Rejected: network, gateway, peer, participant, household,
  pair, pairing, add (as a verb), code (for the QR: "QR code").
- Kinds: none new in the store; device records join the kept forms, merged by `mergeKept`. Message
  forms: five: digest (`have`), ids (`want`), bundle (`give`, the existing file kind), device records
  (`devices`), and in a join only, the key (`key`). In code, `Here` (what the exchange is given of
  this device, beside `Shell`, what the page is given of the shell) and `answer` (the callee's half of
  `sync`). As built, the carrier's own envelope through the window (the shell's IPC has the same
  shape): `'ready'`, then `{n, body}` each way, or `{n, error}`.
- Kernel: none new: sync is Import over a connection; `merge`, `mergeKept`, `takeIn` and the gate
  unchanged; `digest` and `lacking` are pure beside them.
- Second paths: one exchange for both; one join, by a token: the code carries it, Nearby agrees it; one `Shell` boundary for both
  shells; Sync in one place (⋯; as built, a #join link's toast offers the same press, once, as the
  join's one press).
- Holes: closed: sync on iOS and in Safari and Firefox (the folder's holes). Named: a browser syncs
  only on a press; one key (zero-one-infinity broken: the unified form, later, is a list of keys,
  the newest sealing, any opening, the newest handed on, which covers both "Start over" and two sets
  meeting); a removed
  device (Remove) is not locked out, and a stolen one keeps the key; someone who recorded the
  joining traffic and later sees a photo of the QR code learns the key (closing it takes ECDH); two
  natives without a camera between them cannot join (copy the link); the iPhone app and Safari on
  the same iPhone cannot sync (one is always in the background); the window tested only in iOS
  Safari (desktop Chrome's Local Network Access and HTTPS-First, and Firefox's HTTPS-Only, are
  unverified); the firewall prompt on macOS and Windows; networks that keep
  devices apart (they catch up at home); a native in the background is absent. Named in building:
  a #join link made by someone on your own network takes your key and what is kept, on one press
  (only private addresses are called, so no one off your network; closing it takes the device
  shown being confirmed: ECDH and a check of its name); the window can
  navigate the page that opened it (only a device at a private address you joined or met); the
  window's script is `'unsafe-inline'`, not hashed (the page hands it over; only the origin is
  written into it).

Reviewed by orin before it was built: approved with fourteen changes, all taken (no freshness
window or seen cache; no `set` in Bonjour; `devices` in every message, one shape; device records
merged by `mergeKept` on `met`; `kind` only the icon; four message forms, the hash named, `digest`
and `lacking` pure; join the one word, `carrier` in code; a named port, IPv4; the version rule; one
`Shell` boundary; the window hardened; who makes the key and the token's strength; the holes named;
a give's budget, and the folder's subtractions in the step that ships the window).

**As built (1), 2026-12-02.** `digest` and `lacking` in merge.ts; `lacking` takes the two digests
and returns ids both ways (`give`, `want`), and the exchange makes the `give` bundle from those ids,
so a file is read only when it is given (the budget counts its bytes then). Sealing, the join and the
exchange itself (`sync`, and `answer`, its callee half) are `src/sync.ts`, beside merge.ts and free of
the page, so `node:test` runs them against a carrier that is a function (tests/sync.test.ts); what is
kept here is given to it as `Here` (devices.ts, step 2). Two files are named sync.ts until step 3
deletes the folder's (`src/studio/sync.ts`). One base64 pair, `base64Of` and `bytesOf`, in merge.ts.
`mergeKept` and `later` are told the stamp to go by (`written`; a device's `met`, as `mergeDevices`).
A join's first request carries the caller's key if it has one, and its answer the key agreed (none,
or not 32 bytes: refused); the token opens only that first request. Which key: one side without a
key takes the other's; two different keys, the side that has met no other device takes the other's
(so a device that made its key only to show its QR code, or a browser whose storage was cleared,
joins); both have met others: refused. Holes named: whether a caller has met others is its own
`devices` claim (harmless: whoever holds the token is given the key anyway); a replayed request
changes nothing kept but a device's `met`; the shown device keeps the agreed key before the newcomer
has it (an answer lost, it scans again); a thing a newer version reads differently (migrated) hashes
apart for good and is sent again each exchange, merge deciding the same each time.

**As built (2), 2026-12-02.** `Shell` in native.ts (`shell`, null in a browser); the desktop app's is
its preload (`contextBridge`, desktop/preload.ts) over its main process (desktop/shell.ts: Node's
http on 8742 or the next free, bonjour-service). `say` answers what the system calls the device, its
kind and its addresses, so the page names itself from the shell; `find` tells a page loaded again of
each device already found, and a device gone from the network is found with no address (absent).
`/sync` takes only a body sent as bytes (`application/octet-stream`), so another web page's POST
needs a preflight no CORS answers; another device has four seconds to take a connection, thirty to
answer. devices.ts gives the exchange what is kept here (`Here`) and keeps the devices known
(localStorage `bellsilence.devices`) and the key (IndexedDB `bellsilence-key`; none is made before
the one kept is read). Objects kept are heard (`onKeptObjects`, beside the sessions' `onKept`) to
sync a few seconds after; the front is a page shown again or a desktop window focused again. A device's
code's token is made as the code is drawn, made again when it is used, refused or lapses while shown,
and let go when the code is left. A join link opens Sync, which asks "Join X?". (Two desktops were
joined and tested by a link, before there was a question: two instances, their own user data, CDP;
edits reached the other within seconds.) One sync at a time, a join too. A device that
gives no answer is only absent (the messages log); one that answers no is a failure its row shows. Said: "<name>
joined."; refused: "Not joined: both already sync with others." What comes in is
drawn, but not under the typing (a session's notes): once it is left.

**As built (3), 2026-12-02.** The window is page code (devices.ts `WINDOW`), served by the shell as
the page answers `/window`: blank, it posts `'ready'` to the official origin on load, takes
`{n, body}` only from that origin and from its opener, POSTs the body to its own `/sync`, and posts
back `{n, body}` or `{n, error}`. The page opens it in the press (`window.open`, a popup where the
browser has them), waits four seconds for `'ready'` from that window at that origin, else navigates
it to the next address (a join's addresses, or those of the native devices it knows, the one met
most recently first), then carries the exchange through it (`carrierOf`), each answer taken only
from that window, and closes it. In a browser the press is **Sync now**, on Sync, on the
device met most recently. A #join link in a browser opens Sync and is held until its press: "Join
your other device." with Sync now on the toast (and under the list). A failure is said ("Could not sync with
your other devices: …": "none of them answered", "your other device refused", "its window was
blocked"); the window closed by the person is quiet. One press at a time; the key kept here is read
before the exchange. Only private IPv4 addresses (10/8, 172.16/12, 192.168/16) are joined or
remembered.
Tested in Chrome on the Mac against two desktop instances, the official host mapped to a local
https copy of the site: the join (both ways, "Chrome on Mac joined."), a later Sync from ⋯ (passed
on desktop to desktop by itself), a dead address first (passed over after four seconds), and a
page of another origin that opens the window and posts to it (nothing heard, nothing carried). The
folder is gone: its module, its names in merge.ts, `beside` (an asset's `data` is required), the
desktop app's file-system permission and iCloud allowance, `spike/`, and the `bellsilence-folder`
database (deleted at launch).

**As built (4), 2026-12-02.** crypto.subtle is in the Capacitor page (`capacitor://localhost` is a
secure context; HKDF and AES-GCM there), so the exchange runs in the iPhone and iPad app as it is.
Its Shell is the app's plugin (native.ts `pluginShell`, bytes in base64 across the bridge;
ios/App/App/Devices.swift): an `NWListener` on IPv4 (8742, the next free one if it is taken) that
serves only /window and /sync (bytes only; 64 MB refused; the window's CSP), its Bonjour service set
before it starts (set on one already started, it is not said, so saying anew starts it again on its
port); an `NWBrowser`, each device found resolved by a connection made and let go (its IPv4 and
port); and a POST by `URLSession` (four seconds to take the connection, thirty to answer, the
answer capped at 64 MB; no ATS key: an IPv4 address is outside ATS, tested). The listener lets go a
connection that sends nothing in a minute, and holds at most 64 MB of bodies at once. Its addresses
are its Wi-Fi and Ethernet ones (`en*`: not the cellular network or a VPN). Its port, cap, waits,
routes and CSP are the desktop's, kept the same by hand (each file names the other). Info.plist:
`NSLocalNetworkUsageDescription`, `NSBonjourServices` (`_bellsilence._tcp`),
`NSCameraUsageDescription`. **Scan** (Devices, above the QR code): the camera
(AVFoundation, `AVCaptureMetadataOutput`, QR only) full screen with Cancel; what it reads is joined
as a #join link would be; not another device's code: "Could not join your other device: it is not
another device's QR code"; no camera (the Simulator): "…: this device has no camera"; not allowed:
said under the code, by Scan, as "This iPhone may not use the camera.", with **Open Settings** (this
app's own page there; the same button where the local network is refused). iOS asks once: after a no
it answers no at once, without asking. Turned off by Screen Time or a manager, it says that. Tested in the Simulator against two
desktops on the Mac: joined (a #join put in its page, as no camera is there), everything taken;
found by Bonjour both ways, and a thing kept on a desktop reached the iPhone through its listener
in seconds. Not tested: Scan with a camera; a real iPhone's local-network prompt. The privacy page
says the camera (in Devices). A request refused is answered with no body, on both shells (`{n}`).
Named holes: the local network not allowed (the person said no) is said once, "the local network is
not allowed (Settings, Bell & Silence)", and the device is absent until it is; a request or answer
crosses the bridge as one base64 string (a 17 MB sound is about 23 MB of it, each way: untested on
a device); Bonjour lets anyone on the network claim a known id (the exchange is sealed, so it
learns nothing, but a device can be kept from being called there); each device found costs one
empty connection to it (its listener answers 400).

**Fix, 2026-12-02 (109e004).** The desktop app renamed the Mac ("aetherbox-6.local"): bonjour-service
answered for the computer's own name beside mDNSResponder. On a Mac, Bonjour now goes through the
system's responder (`dns-sd -R`, `-B`, `-L`, desktop/mdns.ts), each child dying with the app; on
Windows and Linux, bonjour-service under a host named by the device's id.

## Where this departs from the brief, and why

- **Cut:** streaks (they are a debt); a calendar grid (a second view of the same data); the
  schematic/proportional switch (scale decides it); a Connections destination (one Health switch and
  Export/Import until there is sync); intention Name; "Repeat: Every day" (Repeat is a count; Days is
  its own row); Placement/anchor (the duration law); the performed-event journal (`realize`); health
  import into storage (read-through); the server.
- **Deferred:** the drag ruler and snapping (placing is timestamp-first, then the ruler calls the
  same placing); continuous zoom (four scales first); Android health.
- **Kept, decided:** a position under a minute keeps its colon (`0m:08s`): the brief's table shows
  `8s`, but its own rule says the colon is what tells a position from a duration. A range is typed
  with a dash and drawn with an arrow, as it already is (`20–30m` shows `20 → 30m`); dates too
  (`Nov 28 → Dec 4`): one range notation.

## Phases (each ships whole)

1. **Remembered sessions and Time.** The renames (Stretch, SessionChoices); the Session record in
   `bellsilence-time` with tombstones and an injected clock; the recorder (opens at the first
   stretch, appends, checkpoints, Close stopped, Resume continues, Again new, interrupted); the
   played layout saved; `renderNotation` given its layout, store and form, the day drawn through
   it; civil time and date; the toast's position said as a position; the Time page (PAGES, Home's
   control, days, Now, sessions solid); the session sheet; Delete with Undo through one stack; tests
   of the recorder (fake clock), interrupted, and the played layout's round trip.
2. **Export everything / Import** through `merge`.
3. **The duration law** and "Starts at".
4. **Intentions** and iOS reminders.
5. **Scales** and range totals.
6. **Apple Health**: write, then read-through; the watch's sessions.
7. **Folder sync.**
8. The ruler and drag; corrections and entries by hand.

## Language check

- **Words (phase 1):** new: Time, Now; Started, Time played, How and its complete / stopped /
  interrupted (complete is the Lock Screen's word already); solid and outlined (the two forms;
  "solid" in code, never "filled"); stretch (code). Kept: session, Duration, Score, Delete, Undo,
  fill, ∞. Later phases: intention, At, Days, Remind me (4). Rejected: Placement, anchor,
  realization, aggregate, streak, Connections, intention Name, Asked, Repeat for a calendar.
- **Kinds:** the score kinds are unchanged. Session and intention are records with every verb a
  record needs (open its sheet, Delete, Undo), and are not placeable, on purpose.
- **Kernel:** no change to `layout`; new functions `occurrences` and `merge` (later). The duration
  law removes a meaning instead of adding one.
- **Second paths removed:** a journal beside the layout; an override beside own values; a mode
  beside nesting; a health store beside the read; a watch writer beside the phone's (the watch's
  sessions come to the phone as records, 2026-12-01).
- **Holes:** closed: a nested score's duration ignored by position. Opened, named: reminders native
  only (iOS cap 64); no Android health; no drag ruler before phase 8; a played layout's missing
  asset; an intention for "any practice" opens Home; the watch's own sessions unrecorded until
  phase 6 (closed 2026-12-01); civil times in 12-hour form only (24-hour locales later); phase 3's fill default makes
  Home's + create pieces unless + sets a duration; phase 4's intention instances are roots for
  `collect`.

## Review (orin): approved with changes, taken

Ten changes, all taken above: keep the played layout, not a seed (layout will change, the past must
not); `stretch`, since `run` is a repeat's; breathing's `Session` renamed; which parts of a session
change, and Again; tombstones and one undo stack in phase 1; interrupted only past 30 s (two tabs);
the renderer given its layout (most of phase 1); Duration not Asked, Score not Practice, and the
sheet's words listed; range notation settled (drawn with an arrow, as the grammar says);
`bellsilence-time`, and At for an intention's time. Also: the toast said a position as a duration
(fixed), a civil time always carries am/pm, Duplicate dropped (never specified).

## Home is the practices; Time is a page. The player's way out is below its disc (Shawn, 2026-12-08)

Shawn: "having the timeline there all the time has very limited value … it should just be a
practice list that you just start running things"; and of the player: "if you're in the middle of a
practice, the only thing you should be able to do is pause. Once you're paused you should be able to
get out or cancel … after the final bell, get out or cancel or record."

**Home** is the catalog, the whole page: its head (the brand, small; then, in one group at the right, Undo, **Time**, More; day or night
is More's first item, saying what a tap does), then Continue (a part with one row), Practices (+), Bells (+: a bell from a file, as in the editor's catalog), as the catalog sheet has them now. No line, no sheet
over it, no Close for the catalog.

**Time** is a page (as the editor and player are: it slides in from the right, ‹ Back top left, Esc and the browser's
Back close it). What is on it: "Time: days down, hours across", above. Its button in Home's head is the `time` icon:
the sun or the moon where it stands now, redrawn every 15 minutes and whenever Home shows. Title and label "Time".

**The player** has no word top left. Its one control row is the disc, centred, and two words
either side of it:
- **Playing:** the disc is Pause, alone. Nothing else leaves. Esc and the browser's (or Android's: MainActivity.java asks the page) Back pause
  it; Back puts its history entry back, so the player stays.
- **Paused:** the disc is Resume; **Discard** at its left, **Done** at its right.
- **Ended** (the last bell has sounded): the disc is Again; Discard and Done as paused. The time
  line under the disc says nothing ("complete" goes).
- **Done** leaves, keeping the session: complete when played to its end, else stopped (the toast
  "Session stopped at 3:12." with Resume, as now). It keeps any length played: Done is a person
  saying they sat, so `KEEP_S` no longer decides what leaving keeps. Done with no time played
  keeps nothing and says nothing (as Discard, silently).
- **Discard** is confirmed in place: a first tap turns that same control into "Discard?" in the danger
  red (Delete's colour); a second tap discards. Any other tap or key, Resume, Again, Done, or 4 s
  passing returns it to "Discard". No dialog, no new button. It leaves keeping nothing of this play: nothing synced, nothing sent to Health. The toast
  "Discarded." offers **Undo**, which keeps it as Done would (the record is dropped at once; Undo
  writes it back). On a resumed play, Discard drops only what this play added: the session as
  it was closed before Resume stays.
- **Again** keeps the ended play (as Done would) and starts a new one.
- While paused or ended, Esc and Back do nothing (they never choose for you; Back puts its entry
  back).
- **Warm-up** (Shawn, 2027-01-01; `studio/warm-up.ts`): quiet between Play and the start of a practice, to settle in, 5 s unless changed (off to 1 minute),
  chosen under Duration. One for every practice, kept on the device. It is before the practice: not in the score, its time or its session. It is counted
  down on the disc where Pause will stand, with **Back** alone, as in Preparing. Every start from the beginning has it (Again, a link, a widget), never
  Resume or a preview. In the code it is the player's `lead`. A practice started on the watch has none yet: the watch has its own player.
- **Preparing** (before the first sound), nothing has played: **Back** alone, keeping nothing, so a
  practice that never starts cannot trap you.
- A **preview** (a part played from its sheet) is never kept: paused or ended it shows **Back**
  only (the pages' word for leaving; no toast), never Discard or Done.
- **Writing:** while it plays, a session is written open, so a play the app loses is found later
  (stale: interrupted, or complete if it reached its end), as now. Nothing reaches sync or Health
  until it is closed by Done or found stale; Discard removes the open record; a stale play under `KEEP_S` leaves a tombstone. Sync sends only
  closed sessions and tombstones (`devices.ts`, `kept`). The automatic close
  at the last bell goes: the end leaves it open until Done, Discard or Again.

Language check
- Words: **Done** keeps its one meaning (leave, keeping the play); **Discard** is new, replacing
  **Cancel** (leave keeping nothing) — Cancel read as "cancel what?" beside a paused practice; in
  the editor's sense of discard there is no other use. **Time** returns as the page's name (the
  word the line had before it was Home). "complete" leaves the player's screen; it stays the code's
  word for a session played to its end.
- Kinds: none added. Time joins the pages (`pages.ts` PAGES), with Back like the others.
- Kernel: Done and Discard are `T.leave`'s two answers made explicit; the 30 s `kept` predicate
  remains only for a play found stale.
- Second paths: closed: the top-left word and the automatic close at the end both go; one place
  each for leaving (the two words) and for keeping (Done/Again, or stale).
- Thresholds, two rules named apart in the code: Done keeps any time played above zero; `KEEP_S`
  (30 s) decides only whether a stale play is kept.
- Shawn, 2026-12-08: Discard is confirmed by a second tap, and its toast offers Undo (as Delete's does).
- Review (orin): approved with changes, taken: Discard's Undo, Discard on a resumed play, Done at
  zero, the preview's Back, Back re-pushed, two thresholds, the hand's redraw, one name. Not taken:
  Back leaving as Discard when paused (Shawn: no way out but the two words).
- Holes: a preview has no Done (nothing of it is kept). The watch keeps its own end (Recording) until it is given the same words.

## Wear OS (2026-12-31)

The design is `docs/design/wear.md`; this is what is built of it. The module `android/wear` (Kotlin, Compose for Wear,
Wear OS 4 and later) has the phone app's id and key; its version code is the phone's plus 1,000,000,000. It has been
tried on emulators only, never on a wrist, and no phone has been joined to a watch.

- **Screens:** Home (the mark, practices, bells; a tap on a bell strikes it), a practice (its length, a line with its
  bells, notes, Play), the player, ambient, and after a practice: its name, Complete, the time, Done. A list's row
  shrinks toward the round edge and is not drawn where it would be cut or under the clock (`Round.kt`). The player is
  Sky by night: the arc with a dot for each bell, the breath as a swelling circle, the time left, Pause, and paused:
  Resume and Done. A passage is set as large as fits, down to 12 sp, then turns by whole lines, fading where there is
  more; while it shows and plays, the count and Pause step back until a tap. Ambient is black: the time of day, the
  name, the arc and the minutes left, redrawn once a minute. Back and a swipe stop. The type is Alegreya and Alegreya
  Sans, made from `src/fonts` by `python3 scripts/watch-fonts.py` (fontTools; the TTFs are committed).
- **Built-ins:** `scripts/wear-assets.ts` (run by `npm run wrap`) writes the catalog and sounds, from the code the phone
  lays practices out with (`src/watch-catalog.ts`). A practice that lays out differently by chance is listed up to six
  times, `drawn` 1 to 6, each with its draw (`part`), which a session of it carries to the phone: the phone keeps
  what was played, whatever its own version would lay out. No stars or scenes are sent to Wear OS.
- **One strike:** the sound (media audio, taking transient focus so others duck; a watch with no vibrator and no sound says so) and the bell's own feel (`src/bells/feel.ts`, carried in the catalog's
  `feels`) as the same waveform the phone plays, with alarm usage.
- **Time:** a foreground service (media playback) holds a wake lock; positions come from `elapsedRealtime`. No exact
  alarm. After a gap only the latest missed bell is struck; a gap over 30 s begins a new stretch of the record.
- **Data Layer:** phone `/catalog`, `/bell/{key}` (assets; WatchLink.java); watch `/session/{id}`, oldest first, the
  next once the phone is seen to delete the last, and again if its item is gone unseen (the phone merges by id); watch
  `/problem/{when}` with its build, device and stack, kept on the watch until the Data Layer has it. A phone with no
  Data Layer is a note, and nothing counts as sent.
- **Report:** every problem stays on Home with Report and Close; the report page has the words, build, device,
  battery and stacks; "Sent to your phone." only when every failure is on its way and a phone is connected, else a QR
  code of a short issue address. A volume turned off is not a
  problem: only with no vibrator does Play say "Volume is off."
- **Closed by the watch:** a session still open at the next start is ended and said, with Android's exit reason.
- **Battery:** the level at the start and end of the last session goes in any report. **What an hour costs is not
  known:** an emulator's battery does not drain; it needs a wrist.
- **Release:** `node scripts/package.ts android` makes `dist/android/wear-release.aab` beside the phone's, signed.
  `release android` uploads the phone's alone.
- **Tests:** `./gradlew :wear:testDebugUnitTest`; `node scripts/wear-sit.ts <serial> [practice | hour]` measures a real
  sit with the display off and doze forced. A debug build of the watch app has `PretendPhone`, which does a phone's
  part; of the phone app, `PretendWatch`, which hands it a watch's session or problem (no Data Layer needed). The
  phone has taken and stored a session and shown a watch's problem this way, on an emulator.
- **Not yet:** the upload to `wear:qa`, the privacy words about Google's Data Layer, "Not tried on a wrist" in the
  listing and on Home, and joining a watch to a phone (it needs a Google account on the phone).

# Ways in (2026-12-31)

Built from docs/design/ways-in.md and nfc.md. A way in only names a practice and starts it.

**One link, one event.** `https://bell.healtoletgo.com/play/#<id>`. Every way in uses it; each shell hands it to the
page unread as `open { url }` (the `Ways` plugin, src/native-ways.ts, kept until the page takes it), and src/link.ts
is its one parser. In a browser `/play/` leads to `/#play=<id>`, which the web app plays.

**What it does** (src/studio/ways.ts). It plays the practice as its row on Home does. With something open: the same
one paused resumes; the same one playing, nothing; one that has ended and waits for Done is kept as Done keeps it;
another playing or paused is never replaced, and the card says “‹name› is still playing” with **Play “name”**, which
keeps the open one as Done would. A practice that cannot be played shows its page. "That link doesn't name a
practice." "That practice was deleted." (a tombstone says so) "That practice isn't on this device." Paused: "‹name› is paused". An endless one: "‹name› is a piece, not a practice", over its page. A retired built-in's link goes to the one in its place. Sound held for
want of a touch is the player's own stuck sound.

**The site.** scripts/build.ts writes `play/`, `.well-known/apple-app-site-association` and `assetlinks.json`;
pages.yml stays on upload-pages-artifact v3 (v4 drops dot folders) and fetches both files after a deploy. Only
`/play/` is claimed. assetlinks.json names the upload key's certificate and Play's app signing one; the build fails without either.

**What the phones are told** (`practices`, at launch and when the app is put away): every practice on Home, latest
played first, `{ id, name, duration, played? }`; the watch's catalog is apart. The icon's long press shows four
(Android dynamic shortcuts, iPhone quick actions). A pinned Android shortcut to a practice gone says "This practice is
no longer in Bell & Silence." A refusal: "Could not update your phone's shortcuts".

**Tags.** ⋯ on a practice's page has **Write to NFC tag** where the device has NFC (not iPad, not a browser, not a
part or a piece); a built-in practice too. The tag holds the link alone, is not locked, and has no Android
Application Record. Bridge: `nfc`, `writeTag`, `nfcSettings`; a refusal is a code, and its words are in
src/link.ts (`tagRefusal`): "Could not write the tag: ‹why›". Cancel is a note. Written: "Written. Tap the tag to
start “Sit”.", or for one of yours "Written. It starts “Sit” on your devices only."

**The widget, tile, control and voice.** Each shows a practice's name and plays it by the link; a small widget is one
target. Android: a widget whose practice is chosen in a list titled "Practice"; a Quick Settings tile, Play over the
last practice's name, then Pause or Resume, which press the open session without opening the app; the themed icon; a
voice declaration (res/xml/shortcuts.xml), shipped and not advertised. No prompt to add the tile. iPhone: a small
widget (iOS 17 on; none on 16), a Control Center button (iOS 18 on), Siri ("Play Sit in Bell & Silence", "Meditate with
Bell & Silence"; also "Bell and Silence"), all one intent (Shared/Play.swift), reading the app group. With nothing
played yet, the tile and Siri use Sit. The widget's words when it has nothing to show: "Open Bell & Silence once",
"Can't read your practices" (the reason is in the app's messages), "Not in your practices", "Choose a practice".
The control's glyph is the system's play until the mark is drawn as a symbol.

**Needs the App ID's capabilities** (Apple's portal) before a device build signs: Associated Domains, NFC Tag Reading,
App Groups (`group.com.healtoletgo.bellsilence`, on the app and on its Session extension).
