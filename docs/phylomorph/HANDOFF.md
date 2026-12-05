# Phylomorph scene — handoff (2026-12-05)

Live: https://healtoletgo.com/phylomorph/scene.html (the scene) and https://healtoletgo.com/phylomorph/ (the design page,
section 18 is the latest technical review). Both link each other.

## What it is

One ink library (`src/ink`, the ink core shared by the scene and studies) drawing a whole scene: sky, hills, mist, a branch, grass and
plumes, a posed human body (the Human Form explorer's, baked to `docs/phylomorph/body.bin`), an ensō, and light. Every
thing is drops/strokes; anything can divide into beads and settle onto anything else.

Current composition: dusk; the person seated left of centre on a low crest, facing a sun low on the right; each
out-breath gold beads rise **from the heart** and lay an arc of a large brushed ensō round the sun. They gather back into the chest; a branch
over the top-left corner; tall backlit plumes at the right edge; dark page. The page opens playing **chapters**: Dusk,
Night, Onto plants, The person returns, Day, Reaching up (loop).

## Files

| File | What |
|---|---|
| `src/phylomorph/scene.ts` | the scene: things, layout (`lay`, `bankTop`), body playback, ensō, forms and same-frame Onto places, `relight` (sky), the `page` API |
| `src/phylomorph/main.ts` | controls; one address reader `read()`; `toward()` easing; chapters (`CHAPTERS`); dev-only `?bench=WxHxDPR` |
| `src/phylomorph/page.html` | page and CSS (view sticky + square on phones) |
| `src/phylomorph/nature.ts` | air, blades, grass, plume, land/ridge, flower (used in the Plant study), **branch** (ported from the foreground study) |
| `src/phylomorph/sky.ts` | the app's sky by the sun's height; Day/Dusk/Night are sun heights (`SUN_AT`) |
| `src/phylomorph/body.ts` | body.bin reader, poses/routes, FK, skinning, `inkOf`, `boneEnd` |
| `src/ink/divide.ts` | mass-conserving whole-form division, used by the new scene and studies |
| `src/phylomorph/studies/` | Ink, Plant and Body design subpages and their live examples |
| `scripts/phylomorph.ts` | builds the scene and three design studies (single files, with Body and the scene fetching the adjacent bake) |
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

- Ensō beads leave and return to the same posed heart landmark as the chest light.
- The new Ink, Plant and Body subpages use the shared core. The review documents frame evaluation, stroke and surface inputs, and the browser release checks.
- Division now preserves mass and respects its bead budget. Onto samples the current target and the scene validates addresses.
- Ink core: strokes finer than 1 px radius space drops up to 0.9 px (mass scaled), drops < 1 px apart always join
  (`NEAR`). Scene 141k → 26k drops, CPU 24 → 5 ms/frame at phone size; sub-pixel stems no longer beaded.
- Ink core: field texels per CSS px adapt (0.5 → up to 1 on small scenes) — fixed the iPhone shimmer of thin strokes.
- Chapters (Orin's "video chapters" form), with Orin's post-build fixes (keyboard, per-frame resets, pure reader).
- Recomposition (ensō round the sun, branch, plumes, crest, dark page, square phone view; strand/flower/Send light removed).
- Divide scatters; land lifts only a little; bead budget by size. Onto (divide onto another kind).
- Sky by the sun's height; mist; frame grass; ink core `at`/`depth`/`material` may be functions of the frame.

## Open (ranked)

1. **Test on a real iPhone** (flicker fix and 5× cost cut verified only in headless Chrome at phone size).
2. Check Canvas appearance and frame times on real Safari and WKWebView. The fallback has simpler lighting.
3. The UI as ink (poses chosen in the view). The scene still uses pose buttons.
4. Make Divide follow the breath.
5. Carry explicit strokes and sampled surfaces through the next renderer revision. Decimate body drops by projected size
   and use stable surface places for overlays.
6. Visual details: the ensō's olive tint at dusk, the small meadow tufts, the night circle's place after sunset, and the
   plumes' ladder-like heads.
