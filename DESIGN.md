# Bellsynth v1 — design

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
