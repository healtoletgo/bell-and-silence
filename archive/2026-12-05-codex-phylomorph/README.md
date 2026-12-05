# Codex's Phylomorph spike (archived 2026-12-05)

Codex wrote all of this on 2026-12-05: a design page ("One Phylomorph library") and a spike called Breathing Meadow. Shawn set it aside: the spike lacked the beauty of the ink and vegetation studies. Its renderer was written from scratch instead of reusing the originals' drawing code, and the design page's later rounds were never reviewed by Orin.

It is kept for reference only. Temp-folder paths in the handoff are shown as `<temp>/`. Nothing here is built, type-checked or linted.

| Path | What it was |
|---|---|
| `docs/phylomorph-library.html` | The design page (was `docs/ink/phylomorph-library.html`) |
| `src/phylomorph-spike/` | The spike's source: its own scene model, a WebGL2 renderer, body, garden and landscape |
| `scripts/phylomorph-spike.ts` | Its builder; its paths assume the old locations |
| `docs/phylomorph-lab/explorer.html` | The built page (1.5 MB, body data embedded). Not committed; the same bytes are live at healtoletgo.com/phylomorph/archive/codex-breathing-meadow.html |
| `meta/2026-12-05-11-26-phylomorph-spike-handoff.md` | Codex's handoff notes |

What replaced it: `docs/phylomorph/`, built on the ink core (`src/ink`).
