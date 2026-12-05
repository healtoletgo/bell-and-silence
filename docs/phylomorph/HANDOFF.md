# Phylomorph scene — handoff (2026-12-05)

Live: https://healtoletgo.com/phylomorph/scene.html (the scene) and https://healtoletgo.com/phylomorph/ (the design page,
sections 16–17 are the latest review passes). Both link each other.

## What it is

One ink library (`src/ink`, the ink core shared with the app) drawing a whole scene: sky, hills, mist, a branch, grass and
plumes, a posed human body (the Human Form explorer's, baked to `docs/phylomorph/body.bin`), an ensō, and light. Every
thing is drops/strokes; anything can divide into beads and settle onto anything else.

Current composition: dusk; the person seated left of centre on a low crest, facing a sun low on the right; each
out-breath gold beads rise **from the crown of the head** and lay an arc of a large brushed ensō round the sun; a branch
over the top-left corner; tall backlit plumes at the right edge; dark page. The page opens playing **chapters**: Dusk,
Night, Onto plants, The person returns, Day, Reaching up (loop).

## Files

| File | What |
|---|---|
| `src/phylomorph/scene.ts` | the scene: things, layout (`lay`, `bankTop`), body playback, ensō, divide (`loosen` → `release.ts`), Onto places, `relight` (sky), the `page` API |
| `src/phylomorph/main.ts` | controls; one address reader `read()`; `toward()` easing; chapters (`CHAPTERS`); dev-only `?bench=WxHxDPR` |
| `src/phylomorph/page.html` | page and CSS (view sticky + square on phones) |
| `src/phylomorph/nature.ts` | air, blades, grass, plume, land/ridge, flower (unused now), **branch** (ported from the foreground study) |
| `src/phylomorph/sky.ts` | the app's sky by the sun's height; Day/Dusk/Night are sun heights (`SUN_AT`) |
| `src/phylomorph/body.ts` | body.bin reader, poses/routes, FK, skinning, `inkOf`, `boneEnd` |
| `src/phylomorph/release.ts` | divide-into-beads; `onto` places; per-bead scatter |
| `scripts/phylomorph.ts` | builds `docs/phylomorph/scene.html` (single file) |
| `scripts/phylomorph-body.ts` (+ `phylomorph-body/bake.js`) | re-bakes body.bin from the explorer (headless Chrome) |
| `scripts/phylomorph-bench.ts` | `node scripts/phylomorph-bench.ts 390x390x3 "chapter=1"` — core bench via headless Chrome |
| `scripts/publish-site.ts` | `node scripts/publish-site.ts <local> <site path> ...` → one commit to the site repo, live in ~25 s |

## Loop

1. Edit → `node scripts/phylomorph.ts` (0.5 s).
2. Look: headless Chrome screenshots (`--mute-audio`, `--virtual-time-budget`), with `?t=56000` to hold time, plus any
   address (`?night&pose=reach&drops=1&scope=person&onto=plants`, `?chapter=3`). Shots are occasionally flaky: retake
   under a fresh name. Check every style × Day/Dusk/Night, and a phone size (500×900 DPR 3).
3. Gate: `npm run check` — **test its exit code**, not a piped tail (one round went out unlinted that way).
4. Branch → commit → ff-merge to main → push → publish → `curl | cmp` to confirm live.

Never commit local paths, usernames or emails (publish-site refuses them); never commit `docs/human-form/body.bin` or
mocap data; `git add` named files only.

## Done this session (newest first)

- Ensō beads leave from the crown of the head (from a hand they read as peeing in standing poses).
- Ink core: strokes finer than 1 px radius space drops up to 0.9 px (mass scaled), drops < 1 px apart always join
  (`NEAR`). Scene 141k → 26k drops, CPU 24 → 5 ms/frame at phone size; sub-pixel stems no longer beaded.
- Ink core: field texels per CSS px adapt (0.5 → up to 1 on small scenes) — fixed the iPhone shimmer of thin strokes.
- Chapters (Orin's "video chapters" form), with Orin's post-build fixes (keyboard, per-frame resets, pure reader).
- Recomposition (ensō round the sun, branch, plumes, crest, dark page, square phone view; strand/flower/Send light removed).
- Divide scatters; land lifts only a little; bead budget by size. Onto (divide onto another kind).
- Sky by the sun's height; mist; frame grass; ink core `at`/`depth`/`material` may be functions of the frame.

## Open (ranked)

1. **Test on a real iPhone** (flicker fix and 5× cost cut verified only in headless Chrome at phone size).
2. Orin's open items: Onto's "budget = places" not built (fixed 2,000 places); Onto offers the dividing kind itself
   (falls back to the air — drop it from the select or say so); chapter name "The person returns" is not a page word;
   the removals (strand, flower, Send light, light page theme) were never reviewed.
3. The UI as ink (poses chosen in the view, not buttons) — the design's stated direction, not started.
4. Make Divide follow the breath (out to the meadow on the out-breath, home on the in-breath).
5. Orin's code list: one core `divide` replacing release/loosen/most/scope; fewer short-lived objects per drop;
   decimate skin drops below a texel; one style table in the core ("hidden" as absent).
6. Visual: ensō reads dark olive at dusk (could be brighter gold); meadow tufts small; night ensō sits in the hills
   once the sun has set (maybe a moon); plumes' heads still a little ladder-like.
7. Design page: section 3/8 updated for the new composition; sections 5–13 still describe some first-composition
   details (the hand-laid ensō) — sweep them.
