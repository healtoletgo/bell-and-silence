# Design pages

Every design page, mockup, walkthrough and review of Bell & Silence lives here. Each one is a single self-contained HTML file (the visual audit alone is a folder), and each published version is a commit, so `git log -p -- <file>` shows its whole history. The tag `design-pages-2026-12-04` marks the state of all of them before the consolidation that followed.

Each was also published as a private claude.ai page (the link column). The file here is the source; republish from it.

| Page | File | Published | What it is | State |
|---|---|---|---|---|
| Bell & Silence, Mocked Up | `app/mockup.html` | https://claude.ai/artifact/2guU21gkRtGU3JT7H5oDSh | The whole app in one page: every page sketched, and every way of connecting devices (and getting the app from a browser) played step by step in ink, each step marked today or not built. Supersedes the walkthrough's flows. | Current |
| Bell & Silence on Android | `android/features.html` | https://claude.ai/artifact/4deEpV5o1jgMUSqEUPKQCs | The design for every Android feature: Do Not Disturb, Health Connect, the lock screen, vibration, widgets, wallpaper, devices, the watch; their order, risks and decisions. | For review; nothing built |
| Bell & Silence visual audit | `visual-audit/index.html` | https://claude.ai/artifact/KMXe2Qdex9mZapkefBZFcD | Vesper's audit of 2026-12-31: 41 findings, and all 75 messages. It loads the files beside it, so open it through a web server. `proposals.patch` is her untested draft of the fixes. | Review; its look is being taken further |
| Messages and About, mocked up | `app/messages.html` | https://claude.ai/artifact/A7CkwRTrb7kC8hrtXtCLVS | The three layouts for a message, by day and by night, and the About page. Layout A was built. | Done |
| Connecting, Walked Through | `connect/walkthrough.html` | https://claude.ai/artifact/ERjWiWEYaTJsjtG2M7VkKD | Mockup and walkthrough of how devices connect (nearby, QR code, opt-in sound) and of Apple Health, by device kind, with real-user journeys and a five-person test script. | Current; round 5 |
| Ensō Visual Review | `chime-review/visual.html` | https://claude.ai/artifact/7XHvvaWgJaUmAAMG5bnkmf | The join's visuals: the ensō unrolling, the listener, the curious body. Earlier than the ink guide; partly superseded by it and by the walkthrough. Still says "carrier" in places. | Historic, partly superseded |
| Chime Tones Review | `chime-review/tones.html` | https://claude.ai/artifact/KZq9G3rfqgc8abjB1Y8f2Z | Review of the join's tones. | Review |
| Chime Detection Review | `chime-review/detection.html` | https://claude.ai/artifact/DY2BYKwEZZecVbyYYPAEC1 | Review of detecting the tones. | Review |
| The chime: a code and architecture review | `chime-review/code.html` | https://claude.ai/artifact/5G9Rtn9S8BWB67XBX83NYY | Code and architecture review of the chime. | Review |
| Living Rhythm | `explorations/living-rhythm.html` | https://claude.ai/artifact/FqksKuwbUGEFCvs4uyX8gx | Exploration: one simulated body breathing and beating, driving sound, a landscape and strip charts from one clock. Covers a subset of the app's breath and landscape. | Exploration; saved from its published copy |
| Whirlpool Yin-Yang | `explorations/whirlpool-yin-yang.html` | https://claude.ai/artifact/DyfPUKB5n9MgbXLzow2H3h | The Heal to Let Go mark as a studio tool, with its exports. | Exploration; saved from its published copy |

Phylomorph's pages (the ink, plants, landscape and the human form, and the ink core's design) moved to [healtoletgo/phylomorph](https://github.com/healtoletgo/phylomorph) on 2026-12-06, with their history. Bell & Silence's own rules for the ink are there too, at `docs/ink/bell-and-silence.html`.

Not here, because the repo builds them:

- **The app**: `npm run build` writes `dist/bell-and-silence.html`, published at https://claude.ai/artifact/To7Q6c7WthFDQnux5gLPT2.
- **The style guide**: generated from the app by `scripts/guide-data.ts` into `dist/guide/`.

The two explorations were saved from their published copies on 2026-12-04; their earlier versions exist only in claude.ai's version history of those pages.
