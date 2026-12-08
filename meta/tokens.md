# Token ledger

What the harness reports for each finished agent, per [the working agreement](https://healtoletgo.com/working.html) section 9. One row per agent run.
Continued runs (SendMessage) get their own row, recording the increase over the last row. One row per session for the main thread, and a weekly total.

| Date | Role | Model | Job | Tokens | Tool calls | Time | Outcome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-08 | web-fetch | — | Read working.html for the rules beyond the CLAUDE.md summary | 16,304 | 1 | 16 s | complete |
| 2026-12-08 | orin | Opus | Review: Home is the practices, Time a page, the player's Discard/Done (before build) | 20,729 | 5 | 36 s | approved with 8 changes; 7 taken |
| 2026-12-08 | builder | Sonnet | Home is the practices, Time a page, player Discard/Done (production, own worktree; two spec changes mid-run) | 156,228 | 59 | 456 s | complete, check passes; not seen in a browser; open sessions still synced (fixed by the designer) |
| 2026-12-08 | orin | Opus | Before-merge review of the Home/Time/player branch | 45,396 | 10 | 40 s | matches with fixes; preparing trap fixed, rest noted in DESIGN |
| 2026-12-08 | critic | Opus | Look at Home, Time, player in Chrome | 41,231 | 16 | 37 s | nothing seen: Chrome can't reach localhost (already in memory; the brief should have said so) |
| 2026-12-08 | critic | Opus | Look at the live Home, Time, player (phone, desktop, day, night) | 70,650 | 55 | 181 s | 6 defects; Again state and true viewports not seen |
| 2026-12-08 | builder | Sonnet | Five visual fixes from the live look (prototype, own worktree) | 56,315 | 18 | 81 s | 4 fixed; returned "placeholder" as its report; clock format not touched (pre-existing) |
| 2026-12-08 | builder | Sonnet | Home header group (Undo, Time, More), day/night in More, safe areas, one right edge, full-width bands, sticky fix, ensō brush (prototype) | 58,919 | 15 | 130 s | all 7 done; not seen in a browser |
| 2026-12-08 | builder | Sonnet | Time page: the catalog sheet beside the timeline, one renderer shared with Home (prototype) | not reported yet | — | — | complete; not seen in a browser |
