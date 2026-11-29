# Bell & Silence: technical review and what is left

Branch `typescript`, 2026-11-28. This page covers three things:
- what the port to strict TypeScript did
- what two independent reviews found (one for correctness, one, orin, for language and architecture), and what was fixed
- what is still open against the meditation spec (§26 acceptance, §27 open questions) and the synthesizer spec (§26 phases, §33 definition of done)

## The port

- **TypeScript.** Every source file and both scripts are strict TypeScript. tsc runs with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `erasableSyntaxOnly` and `verbatimModuleSyntax`.
- **Lint.** Biome checks TypeScript, CSS and the page's HTML, and any warning fails the run.
- **Build.** esbuild bundles the render worker into the page, then writes the artifact page and the Pages site.
- **Check.** `npm run check` runs types, lint, 47 tests and the build in about 1 s, against a 2 minute budget. It says when it is over budget.
- **Deploy.** CI on main runs `npm ci && npm run check` and deploys `dist/site`.

Bugs found during the port and fixed in it:
- "As many as fit" was stored as `Infinity`. JSON turned it into `null` (that is, "once") whenever a score was kept or undone. It is now `'all'`.
- Remove from catalog dropped derivatives' own names.

## Review findings, fixed (commit 9542014)

| Finding | Effect before | Now |
|---|---|---|
| A second render cancelled the first | A score with two different bells played only one, and a WAV export could vanish without a message | The worker takes jobs in turn, one chunk each, so every job finishes. A cancel stops only its own job. Tested. |
| Player strikes were placed by a 250 ms timer | In a hidden or locked tab the timers throttle, and bells came late | Every bell is put on the audio clock at the start. |
| Prepare failure was ignored | The sun moved and nothing sounded | The player closes with a message. |
| Empty `modes` was accepted | Deleting the last partial bricked the Workshop, and the broken bell could be kept | Rejected in validation, refused in the table. |
| Residual, T60 and mallet values were unbounded | NaN output, values around 1e38, a bell cut to 0.1 s, or `compile` hanging | Bounded in `validateBell` and in the new `validateMallet`. Tested. |
| `cleanShaping` checked only types | `room: "x"` threw in every strike | Values are checked against what each characteristic allows. Moved to the engine. Tested. |
| Workshop returned the active slot | Comparing with B, then closing, wrote B onto the score | It returns slot A. |
| A sound's slot length was drawn apart from the file chosen | Later events landed at the wrong times | The file is chosen first, and its length is used. Tested. |
| Remove from catalog shared children | Editing one derivative's child changed another's | Each derivative gets its own children. Tested. |
| `rebase` accepted any prototype | A bell could become a text | It throws unless the kinds match. Tested. |
| A chain that does not end was silently cut off at 1000 links | Wrong values were read | It throws. Tested. |
| Corrupt or cyclic saved data | Stack overflow, or the store silently overwritten | Unreadable objects are dropped, a copy is kept, and a message appears. |
| An edit could make a score impossible to lay out | The editor froze, and only Ctrl-Z recovered | Such an edit is refused, and rendering is guarded. |
| No-op edits | Each pushed an undo step | They leave no undo step. Ids are never reused after an undo. |
| Shimmer target with pitch | Off by the pitch factor | Fixed. Tested. |
| Brightness target with fullness | Missed by up to 4 dB/oct | Aimed after fullness. Tested. |
| AudioContext interruption (a call, Siri) | The timeline froze and bells came late | It resumes on `statechange` and when the page is visible again. |
| IndexedDB | A quota abort hung "Add images", and a failed open was cached forever | Abort rejects, and a failed open is retried. |
| Voices whose render failed | They leaked | They are released. |
| Render cache | Evicted in insertion order, and room changes forced re-renders | Least recently used, and the room is not part of the key. |
| Replaying while open | Animation loops stacked up | One loop. |
| Sound files on Close | Cut off hard | 2 s fade, like the bells. |
| An emptied mode-table cell | Set the value to 0 | The old value is put back. |
| Length box | Whole minutes only, 1 to 600 | Any number of minutes above zero. |
| Page ids | Four ids were used by nothing, and the id test checked only one direction | Unused ids removed; the test checks both directions. |

## Review findings, still open

### Correctness, lower severity

- **Asset sweep.** Image and sound blobs are never deleted when no object refers to them, and object URLs are never revoked. IndexedDB grows without bound.
- **Strike cost.** `strikeAt` recompiles the patch on the main thread for every strike, and each voice gets its own 7 s ConvolverNode. Cache the plan beside the PCM, and use one bus per room.
- **Repeat cap.** "As many as fit" stops at 10001 iterations without saying so. Only a very short silence repeated for a long time reaches it.
- **Seed hash.** In the seeded hash, `math.ts:38`, the second half contributes nothing. Seeds are effectively 32-bit. Fixing it changes every seeded variation, so it needs a decision.
- **Room channels.** The room impulse response draws its two channels' "shared" noise separately, so they are uncorrelated. Fixing it changes how every room sounds, so it needs a decision.
- **Export.**
  - Choosing 2 channels for a mono bell silently writes mono.
  - The zip has no date and no UTF-8 flag.
  - Every slider tick runs an extra compile at the export rate.
- **Test gaps.**
  - The store: `mutate`, undo, persistence and migration. It touches `localStorage` at import, so testing it needs a shim or a split.
  - The player's scheduling: needs a fake clock.
  - `parsePatchFile`: it lives beside DOM code.

### Language and architecture (orin)

orin's verdict is that the score kernel is clean, but the studio store, the sheet, and the seam between the bells and the studio are drifting. Each item below changes or adds words, so it needs a design note and an orin pass before it is built.

1. **`length` has three shapes.**
   - Today it is a range or `'fill'` for silences, a number for text and image, and a number for a score played alone.
   - It has four editors: three in the sheet and one in the header.
   - Proposal: `length` is always a range or `'fill'`, where exact means min = max. Text and image then get "Between" for free, one editor serves every kind, and a migration runs once at load.
2. **Per-kind knowledge lives in eight places.**
   - They are Props, the catalog roots, the sheet's if-chain, `mediaRange`, `LISTS`, `changeWord`, the glyph table and `glyph()`.
   - DESIGN says each kind is declared once.
   - Proposal: one `KIND` table, `{props, items, range, glyph}`, which the sheet and the layout read.
3. **One meaning, three words.** `texts`, `images` and `sounds` all mean "the list one is chosen from". Proposal: one word (`items` or `choices`) and one list editor.
4. **Converting between a patch and an object happens in four places.**
   - The mallet has three shapes, and its strength is spelled `force` in one place and `strengthDb` in another.
   - A bell's name is stored twice, as `own.name` and `own.bell.name`.
   - Proposal: one `ownOfPatch` / `patchOf` pair in a bells adapter, not in the store.
5. **Restore versus "Return to as built".**
   - DESIGN says the Workshop's reset becomes Restore. The page still says "Return to as built".
   - It resets to the built-in preset, not to the prototype, so a kept bell resets wrong.
   - The Workshop's "set" marker disagrees with the sheet's •.
6. **"Modified" has two definitions.** `isModified` counts a rename; `changedKeys` does not. Decide whether naming counts.
7. **Verbs written in the UI, not the kernel.**
   - Duplicate, Keep and Delete are written in the sheet, and Delete three times.
   - Proposal: `duplicateAt`, `keep` and `removeAt` in the model.
8. **Kept bells and ids.**
   - Library, catalog and kept bells are three words for one table.
   - The Workshop's Keep has a dead replace branch, and a kept bell's slot never shows as selected (its `user-…` id is not its `o:…` id).
   - There are two tables of built-in bells (`presets.ts` and `catalog.ts`).
9. **Kinds missing verbs.** "Open ‹name›" is hidden for kept bells and other non-scores.
10. **Boundaries.**
    - The store mixes persistence, undo and UI state.
    - The player imports from the notation, drag imports from the sheet, and `drops`/`geom` are shared mutable exports.
    - The offline room renderer sits in `library.ts`.
11. **The saved store has no version and no validation of values.** The patch file writes `formatVersion` and never reads it.
12. **Arbitrary caps.** Repeat 999, the default 4, undo 80, cache 24: name them, and make them throw or say so.
13. **`check.ts` repeats `package.json`.** It copies the four commands and uses a different test glob.

## Meditation spec §26: acceptance criteria

Every criterion in §26 is met, by tests or by checking in the page. The ones worth noting:

- **Every supported object can be played.**
  - Bells, scores, silences, texts and images all play.
  - A fill on its own plays for 0 s, since there is nothing to fill.
  - A sound with no files plays nothing.
- **Timestamps.** The notation shows only known times, and uses "…×" where the iteration count depends on random lengths (§27.3).
- **Undo** covers every edit, including prototype replacement and drag deletion.

## Meditation spec §27: open questions, and what the code currently assumes

These were left open on purpose. The code had to choose something; each choice below needs your confirmation or a change.

| § | Question | What the code does now |
|---|---|---|
| 27.1 | Several elastic siblings | Repeats take whole iterations greedily, in order, and fills share the rest equally. An earlier repeat can starve a later one. This is decided in DESIGN. |
| 27.2 | Random durations | Mandatory random lengths are drawn once at Play. Each repeat iteration is drawn before deciding whether it fits. |
| 27.3 | Uncertain timestamps | Only known times are shown, never estimates. |
| 27.4 | Bell length versus audible length | A bell takes 0 s in the score, and its sound rings on over what follows. |
| 27.5 | Media timing | Text and images block for their length. Their display lasts the same length. |
| 27.6 | Editing inherited children | The whole list is localized, children and all, on the first edit. |
| 27.7 | Names | "Base · word" for one change, "Base · changed" for several. A rename counts as modified for Continue but not in the name (see orin 6). |
| 27.8 | Nested expansion | Inline braces only. No collapse, no separate canvas. |
| 27.9 | Selection while adding | A selected score receives taps from the catalog. Closing the sheet keeps the selection. |
| 27.10 | No final bell | A tap adds at the end. |
| 27.11 | Unbounded play and ending early | There is no unbounded play. X hushes over 2 s and closes. There is no pause, and the closing content does not run. |
| 27.12 | Live inheritance while playing | Bells are snapshotted at Play. |
| 27.13 | Persistence | localStorage holds objects and IndexedDB holds files. The working score is kept. Keep always makes a new prototype. Opening a kept score edits it for everything based on it. Removing from the catalog merges the prototype into its derivatives. |
| 27.14 | Undo | Snapshots of the whole store, with Ctrl/⌘-Z and Undo in toasts. There is no redo. |
| 27.15 | Player | A sun on an arc, sound arcs, and a countdown you can hide by tapping it. No pause. |

## Synthesizer spec

| Phase / milestone | State |
|---|---|
| 1. Mathematical foundation | Done, with tests 27.1 to 27.11. |
| 2. Interactive synthesizer | Done: playback, presets, controls, mode editor, spectrum, decay, transforms, WAV export. |
| 3. Acoustic refinement | Done: mallet pulses, presets, groups, residual, stereo, rooms, A/B, seeded variations. |
| §33 first prototype | Met: eight distinct bells, strike, shape, mallets, partials, spectrum and decay, variations, A/B, WAV, save and reload. |
| 4. Recording analysis (§19, §20) | **Not started**: import, onset, multiresolution FFT, fitting, reconstruction, residual. This is the whole of §33's second milestone. |
| §15 time-varying modes | **Not started.** Validation rejects trajectories. |
| §22 morphing | **Not started.** |
| 5. Advanced (AudioWorklet, position-dependent excitation, statistical families) | Not started; optional by the spec. |
| §28 perceptual evaluation | Not done: it needs listening sessions, not code. |

## Suggested order from here

1. **Merge `typescript`** to main. Pages redeploys through the new check.
2. **Design pass on orin items 1 to 4** (length, the KIND table, `items`, patch/object conversion), since they share one refactor. Write the language check, have orin review it, then build it with a load-time migration.
3. **Decide the §27 assumptions** above, especially 27.11 (pause, ending early, unbounded play) and 27.5 (media that stays visible during a silence).
4. **Asset sweep and strike cost** (correctness, lower severity).
5. **Recording analysis (Phase 4)**, the next big feature, if the synthesizer side is still wanted.
