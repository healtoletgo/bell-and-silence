# Phylomorph spike handoff — December 5, 2026, 11:26

## Where to pick up

Shawn is exploring a unified Phylomorph library in TypeScript. They want to see live experiments on their phone quickly. Use a short build/browser check, publish as soon as the result is usable, and verify the public bytes. Keep the existing explorations and their artwork and motion as references. The spike is free to rewrite internally.

- Live demo: https://healtoletgo.com/phylomorph/
- Generated standalone page: `docs/phylomorph-lab/explorer.html`
- Shell: `src/phylomorph-spike/page.html`
- Design: `docs/ink/phylomorph-library.html`
- Build: `node scripts/phylomorph-spike.ts`. The builder embeds the relevant MakeHuman mesh, cloth, breath targets and fitted skeleton. The page opens directly from disk and needs WebGL2. It makes no runtime asset requests.
- Primary repo: `healtoletgo/bell-and-silence` on `main`. Spike, generated HTML, design and this handoff are workspace additions, not committed here yet. `docs/human-form/body.bin` was already untracked. The spike builds from the tracked `body.b64.txt`.

## What the library should mean

Everything bounded and visible in this scene is ink. Skin, bones and clothes are independent inks sharing a pose, and a posed surface is ink held in a shape. Leaves, stems, grass, hills, the sun disc and the strand can all release that material into drops. Stars are already drops. The backdrop is a wash of light; the sun disc is independent from its illumination and halo. Use places as the common attachment and release contract. Preserve the shape, motion and materials that make a plant a plant and a figure a figure.

Ink has a soft threshold and pools like mercury. An attached strand and its beads should share a field, so connections are visible before pinching off. Cloth, flowers and HUD ink should be able to use the same transmission response if supplied with suitable thickness and light. Shared air is a local signal, with delayed bend for plants and flow for free ink. Keep things moving for the right reasons. Light has soft edges, travels along a path, and may light nearby ink. The pulse along a strand is light alone.

The experiment first faded a body and drew an unrelated gold cloud. That was rejected. The current renderer rasterizes retained surface support at the release front and combines it with nearby released drops before resolving one edge. Drops retain their source pigment and opacity. During breakup retained surface pixels use their actual projected depth and loose drops use the group’s plane. This is a projected field, not a volumetric fluid. The head and neck shares use radius squared as area; there is no calibrated volume budget for a whole body or hill.

## Code map

- `ink.ts` defines the scene, sampled shapes/places, shared materials, `airAt`, profiled strips, field submissions and drop operations. `wet.ts` samples stable barycentric places and progressively releases them. `render.ts` draws WebGL2 mesh coverage, projected fields, and soft lights. The carrier FBO holds retained shape colour, opacity and depth for the wet resolve. Reuse a single target.
- `body.ts` evaluates mesh breath and rotation, fitted cloth, skeleton, and the posed fingertip. The body builder now applies the same default morph basis used when the skeleton was fitted. Raw base mesh vs. fitted geometry caused bones to stick out. The spike uses a small per-bone inset as additional clearance.
- `garden.ts` builds growth stages, curled leaves, petal strips, wind and bloom places. `landscape.ts` builds dissolvable hill strips, sun disc, star field and the separate soft sky wash.
- `explorer.ts` assembles the scene and the page controls. Portrait puts the stage before all controls, including playback, and pins it at the top while the controls scroll. Verified at 390 × 844 and 820 × 1180 and published.
- References: `docs/ink/guide.html`, `docs/ink/ink-and-light.html` (especially `lightOf`, send/receive and attachment), `docs/human-form/explorer.html`, `docs/vegetation/study.html`, `docs/app/mockup.html`, `docs/connect/walkthrough.html`. The previous human-form handoff covers the standalone body reference.

## Latest requested change

Shawn asked that blobs visibly split from the figure and flower, the resting gold bead disappear from the wrist, the ink strand attach directly to the fingertips, and the traveling pulse be soft light, following the original Ink and Light examples.

The working copy now uses a mesh point nearest the index fingertip and a generated petal-edge place. It builds the strand from overlapping drop samples whose spacing follows the path, tinted from the skin at one end to the petal at the other. Shed ink starts at those same places and stretches a neck before separation, using the same area-splitting helper as the full-scene wet release. **Send light** schedules soft moving and arriving lights only. **Split ink** separately releases drops, which also split on the out-breath. There is no resting wrist bead or solid ink in the light pulse. TypeScript and scoped lint passed and the standalone HTML was rebuilt. A short Chrome smoke check rendered the intact strand, a diffuse pulse, and separately released translucent drops. The standalone page was uploaded to the site repo in commit `8dd1ba6b23ee3e06bce15dc1b229315d0d47f1ef` from local blob `ef6a858fe1d2aa1a12bde65815285bce29770e39`. The fresh URL is https://healtoletgo.com/phylomorph/?v=fingertips. Verified HTTP 200 and byte-for-byte equality with the local built page.

## Fast publish and browser check

GitHub Pages for the root site uses `healtoletgo/healtoletgo.github.io`, branch `main`, root. The demo lives at `phylomorph/index.html` in that repository. Publish one self-contained file directly with `gh api --method PUT .../contents/phylomorph/index.html --input <temp>/healtoletgo-phylomorph-upload.json`. The JSON contains `message`, `branch: "main"`, `content` (base64 of the complete generated file), and `sha` (the Git blob SHA of the previous live file, not the previous commit SHA). To avoid a remote read, record `git hash-object docs/phylomorph-lab/explorer.html` before editing/rebuilding if you already verified the local file is identical to the live page. Otherwise get the SHA from the contents API. Do not edit the sibling site working tree or trigger the app’s full release to ship the demo.

Poll the public URL, preferably with a fresh query string. Check 200 and compare downloaded bytes with the local generated HTML. It takes a Pages deploy, usually short. Last verified live revision before this iteration is the portrait fix, site commit `00237ea0a1fcd42b29c770cf14f0b05a4b5b7b28`, blob `1141236891cbab8f603c35a044153814e5820247`.

Muted Chrome headless with CDP is sufficient for a fast check. A Mac headless tab may report `document.hidden`, which suppresses RAF. Startup and paused UI edits draw immediately. Emulate reduced motion or explicitly pause, then step controls and inspect a still screenshot. The throwaway test client is `<temp>/phylomorph-spike-verify.mjs` and the debug port in this session was 19481. Keep tests small for Shawn’s interactive iteration. The original app’s full 227-test suite passed during the first spike; no need to run it on each art adjustment.

## Open design checks

- Look at the new strand at several turns and while growing the plant. The projected field cannot give detached drops per-fragment depth around a turned hand.
- Watch a release up close and make sure the neck makes it read as part of its source, rather than a new blob appearing nearby. The small direct shedding effect has no measurable donor geometry loss. Whole-form breakup uses the actual carrier release front.
- Keep the light pulse diffuse and visibly separate from matter. The app’s own connection indicators have stricter meaning rules than this practice-like explorer.
- Keep the sun draggable in portrait and preserve the sticky stage. Touch uses vertical page scrolling over the canvas, so vertical sun drag by touch may need a dedicated hit target if requested.
