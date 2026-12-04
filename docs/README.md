# Design pages

Every design page, mockup, walkthrough and review of Bell & Silence lives here. Each one is a single self-contained HTML file, and each published version is a commit, so `git log -p -- <file>` shows its whole history. The tag `design-pages-2026-12-04` marks the state of all of them before the consolidation that followed.

Each was also published as a private claude.ai page (the link column). The file here is the source; republish from it.

| Page | File | Published | What it is | State |
|---|---|---|---|---|
| Bell & Silence, Mocked Up | `app/mockup.html` | https://claude.ai/artifact/2guU21gkRtGU3JT7H5oDSh | The whole app in one page: every page sketched, and every way of connecting devices (and getting the app from a browser) played step by step in ink, each step marked today or not built. Supersedes the walkthrough's flows. | Current |
| Foregrounds for the drawn scenes | `landscape/foreground.html` | https://claude.ai/artifact/71fWMwbQf4ugL1oNCj8qrN | Design for procedural foreground grass, plumes, branches and stones on Rolling hills, Grassland and Mountains: depth bands, wind as the breath's air, measured costs, a plan for the app. | Design; not built; needs orin |
| Vegetation, in Ink | `vegetation/study.html` | https://claude.ai/artifact/UStryfNUZZoakCFghRZtVF | Deep dive: realistic outlines, light through leaves and blades, six growth workshops from nothing, grown plants in breath or one-way air, all with controls; costs and findings. | Study |
| Vegetation: speed and realism assessment | `vegetation/assessment.html` | https://claude.ai/artifact/VbSN8H6Mg4BpjUJ2vNV9eM | Critical assessment of the vegetation study: the bench measured only command queuing (real cost ~100 ms a frame), shadow blur is ~95%; a WebGL2 prototype is ~30× faster rebuilding and ~250× faster drawing; a small library API; realism fixes ranked. | Review |
| Human Form Explorer | `human-form/explorer.html` | https://claude.ai/artifact/JPaScsQ5ECGKeX46o1Szy5 | Phases 1–2: a procedural body (19 bones, 48 round cones) drawn as ink in one WebGL2 shader; smooth 360° turning, IK posing with joint limits, seven preset poses, six styles, five materials, overlays anchored in body coordinates. | Exploration; needs orin |
| Human Form: spec | `human-form/spec.yaml` | — | Conversation-derived spec for the human form in ink: requirements, the accepted visual direction, addressing, layers, sensation fields, articulation, prior art and a phased explorer plan. Extremely draft; mostly proposals. | Source material |
| Human Form: style board | `human-form/style-board.png` | — | The accepted visual north star ("Yes, perfect"): ten renderings of one figure, poses, views, layers, interactive states and the swatch language. | Accepted direction |
| Phylomorph | `ink/guide.html` | https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp | The root: one medium, so a drop, a plant and a person can become one another; detail by size on screen, ordered by a ladder from the hands to the sky; the three parts and how they relate; screens and scenes; twelve small explorers for practices. Rewritten 2026-12-04. | Current; republish pending |
| Ink and light | `ink/ink-and-light.html` | served beside the guide: https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp (ink-and-light.html) | The medium: field ink and light, verbs and sentences, things, parts and lines, text and presses on ink, the size rule, one space; every demo of the old root. | Current |
| The natural world | `ink/natural-world.html` | served beside the guide: https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp (natural-world.html) | Sub-design: land, water, plants, sky, sun and moon, clouds, nebulae and stars mapped onto ink and light; the landscape, live. Studies linked as evidence. | Skeleton |
| The human form | `ink/human-form.html` | served beside the guide: https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp (human-form.html) | Sub-design: hands, face and body mapped onto ink and light; places on the skin; words to settle. The explorer as evidence. | Skeleton |
| Where Phylomorph stands | `ink/assessment.html` | served beside the guide: https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp (assessment.html) | Assessment of the language and its studies: contradictions, things built more than once, shared in code or only in prose, top risks, the restructure and orin's review. | Review |
| Ten breaths, one ensō | `explorers/ten-breaths.html` | https://claude.ai/artifact/BwbmMLjRKwrYBBTHpcq2BS | The first practice explorer: a breath mover lays one arc per out-breath; at ten the ensō closes, turns and gathers back. Drawn by the shared ink core. | Explorer |
| The ink core | `ink/core.html` | served beside the guide: https://claude.ai/artifact/FoxZBGm2ZaYpQFTosnWMhp (core.html) | Design of src/ink, the one renderer all ink stands on: module map, API, how the three renderers map onto it, porting notes, orin's two reviews. | Current |
| Bell & Silence's rules | `ink/bell-and-silence.html` | https://claude.ai/artifact/DQd8H719h6cCYq7rPQHnmA | The app's dialect of Phylomorph: only what it narrows (no press on ink, a still camera, plants without meaning) and what its indicators mean (the ring, the mark, Devices' drops), with the mark alive in ink. | Current; orin approved |
| Ink: wholes, parts and lines | `ink/world.html` | https://claude.ai/artifact/G8LKFejkGY177n9dUx1bZb | Folded into the guide's Things, parts and lines; the file is now a stub. | Superseded |
| Connecting, Walked Through | `connect/walkthrough.html` | https://claude.ai/artifact/ERjWiWEYaTJsjtG2M7VkKD | Mockup and walkthrough of how devices connect (nearby, QR code, opt-in sound) and of Apple Health, by device kind, with real-user journeys and a five-person test script. | Current; round 5 |
| Ensō Visual Review | `chime-review/visual.html` | https://claude.ai/artifact/7XHvvaWgJaUmAAMG5bnkmf | The join's visuals: the ensō unrolling, the listener, the curious body. Earlier than the ink guide; partly superseded by it and by the walkthrough. Still says "carrier" in places. | Historic, partly superseded |
| Chime Tones Review | `chime-review/tones.html` | https://claude.ai/artifact/KZq9G3rfqgc8abjB1Y8f2Z | Review of the join's tones. | Review |
| Chime Detection Review | `chime-review/detection.html` | https://claude.ai/artifact/DY2BYKwEZZecVbyYYPAEC1 | Review of detecting the tones. | Review |
| The chime: a code and architecture review | `chime-review/code.html` | https://claude.ai/artifact/5G9Rtn9S8BWB67XBX83NYY | Code and architecture review of the chime. | Review |
| Living Rhythm | `explorations/living-rhythm.html` | https://claude.ai/artifact/FqksKuwbUGEFCvs4uyX8gx | Exploration: one simulated body breathing and beating, driving sound, a landscape and strip charts from one clock. Covers a subset of the app's breath and landscape. | Exploration; saved from its published copy |
| Whirlpool Yin-Yang | `explorations/whirlpool-yin-yang.html` | https://claude.ai/artifact/DyfPUKB5n9MgbXLzow2H3h | The Heal to Let Go mark as a studio tool, with its exports. | Exploration; saved from its published copy |

Not here, because the repo builds them:

- **The app**: `npm run build` writes `dist/bell-and-silence.html`, published at https://claude.ai/artifact/To7Q6c7WthFDQnux5gLPT2.
- **The style guide**: generated from the app by `scripts/guide-data.ts` into `dist/guide/`.

The two explorations were saved from their published copies on 2026-12-04; their earlier versions exist only in claude.ai's version history of those pages.
