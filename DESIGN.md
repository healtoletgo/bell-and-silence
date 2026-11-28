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
