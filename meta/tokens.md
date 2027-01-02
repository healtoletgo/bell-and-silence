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
| 2026-12-08 | builder | Sonnet | Time page: the catalog sheet beside the timeline, one renderer shared with Home (prototype) | 71,493 | 19 | 125 s | complete; not seen in a browser |
| 2026-12-31 | orin | Opus | Reviews of the feature designs, messages and code (eight runs) | 611,425 | — | — | findings taken, listed in each design |
| 2026-12-31 | builder | Sonnet | Messages cleaned after the audit | 203,910 | — | — | live |
| 2026-12-31 | builder | Sonnet | Devices in step on Android, natively | 190,120 | — | — | with the testers |
| 2026-12-31 | builder | Sonnet | Links, NFC, shortcuts, widgets, tile (first run) | 234,246 | — | — | complete |
| 2026-12-31 | builder | Sonnet | The same: a second review mended, tried on the Galaxy | 310,313 | 74 | 1092 s | joined |
| 2026-12-31 | builder | Sonnet | Health on both phones | 192,334 | — | — | complete |
| 2026-12-31 | builder | Sonnet | Health tried on an iPhone simulator | 344,585 | 118 | 1550 s | two faults and eight findings mended |
| 2026-12-31 | builder | Sonnet | Health Connect tried on an Android emulator | 155,762 | 57 | 776 s | one fault mended |
| 2026-12-31 | builder | Sonnet | Vibration, Do Not Disturb, lock screen picture | 265,691 | 87 | 2578 s | built; nine findings being mended |
| 2026-12-31 | orin | Opus | Second look at vibration and quiet | 92,524 | 10 | 83 s | five to mend before release |
| 2026-12-31 | orin | Opus | Sky's controls and marks | 115,275 | 23 | 109 s | thirteen findings |
| 2026-12-31 | builder | Sonnet | Sky joined with the app | 248,382 | 78 | 1655 s | complete, looked at |
| 2026-12-31 | builder | Sonnet | Wear OS: keeping time | 187,518 | 65 | 1871 s | 21 of 21 bells within 18 ms on an emulator |
| 2026-12-31 | designer | Opus | Designs of the seven features (four runs) | 768,056 | — | — | written up in docs/design |
| 2026-12-31 | vesper | Opus | The audit, three looks, and Sky (three runs) | 468,104 | — | — | Sky picked |
| 2026-12-31 | builder | Sonnet | Vibration and quiet: nine findings mended | 311,726 | 25 | 857 s | Do Not Disturb lifted after a restart |
| 2026-12-31 | builder | Sonnet | Sky joined with every feature; old pages finished | 363,984 | 71 | 1013 s | live |
| 2026-12-31 | builder | Sonnet | Android screensaver, and the wallpaper proved | 225,363 | 70 | 1779 s | a web view in no window does draw |
| 2026-12-31 | builder | Sonnet | The wallpaper brought to production | 283,460 | 29 | 1102 s | joined |
| 2026-12-31 | builder | Sonnet | Today's features on the real Galaxy | 231,240 | 186 | 2401 s | three faults no emulator showed |
| 2026-12-31 | builder | Sonnet | Wear OS: screens, link with the phone, an hour’s sit | 320,459 | 87 | 4505 s | 13 of 13 bells within 14 ms |
| 2026-12-31 | builder | Sonnet | Wear OS: polish, dim face, fonts, package | 146,999 | 134 | 5685 s | joined |
| 2026-12-31 | vesper | Opus | Second full audit | 210,884 | 104 | 2185 s | eleven to mend, ten more should be |
| 2026-12-31 | builder | Sonnet | Vesper's second audit mended | 280,689 | 135 | 2035 s | live |
| 2026-12-31 | orin | Opus | Second look at Wear OS and the Android sky | 180,476 | 18 | 135 s | twelve findings |
| 2026-12-31 | builder | Sonnet | The wallpaper out of the backup | 301,741 | 7 | 117 s | proved on the Galaxy |
| 2026-12-31 | builder | Sonnet | Wear OS: second review mended | 227,393 | 20 | 736 s | joined |
| 2026-12-31 | riven | Opus | Last readiness check before 1.0 | 210,776 | 34 | 202 s | testers yes, on three conditions; public not yet |
| 2026-12-31 | builder | Sonnet | The readiness check's findings mended | 138,877 | 30 | 394 s | five mends |
| 2026-12-31 | builder | Sonnet | Updating 597 to the new build, with data, on both phones | 222,426 | 142 | 2519 s | nothing lost |
| 2026-12-31 | vesper | Opus | One page for export, import, Health and devices: a proposal | 243,405 | 36 | 592 s | at /review/copies/ |
| 2026-12-31 | vesper | Opus | Copies redrawn as one list; a mark for other apps' sessions | 333,610 | 24 | 512 s | at /review/copies/ |
| 2026-12-31 | vesper | Opus | The page becomes Sync, files out of the list | 118,144 | 18 | 412 s | at /review/sync/ |
| 2026-12-31 | orin | Opus | Sync and Remove reviewed before building | 139,779 | 20 | 124 s | no "Up to date": what no device can know |
| 2026-12-31 | builder | Sonnet | The Sync page, and its mends after review | 633,713 | 85 | 1,485 s | one page for four menu rows |
| 2026-12-31 | orin | Opus | Sync as built, against what was agreed | 141,422 | 24 | 151 s | five to mend before merging, mended |
| 2026-12-31 | vesper | Opus | Time proposed: days down, hours across | 216,535 | 45 | 995 s | at /review/time/ |
| 2026-12-31 | vesper | Opus | Time: a day is one row, however full | 279,535 | 17 | 621 s | from the owner's retreat question |
| 2026-12-31 | builder | Sonnet | Removing a device | 171,143 | 26 | 342 s | a tombstone that always wins |
| 2026-12-31 | orin | Opus | The new Time, before building and as built | 254,020 | 34 | 261 s | would have hidden a sit inside a longer one |
| 2026-12-31 | builder | Sonnet | The new Time, step 1, and its mends | 670,094 | 68 | 1,122 s | Days, Year, All |
| 2026-12-31 | builder | Sonnet | Find, pinching and sliding in Time, and mends | 532,316 | 74 | 1,472 s | steps 2 and 3 |
| 2026-12-31 | orin | Opus | Find and pinching as built; joining a nearby device designed | 241,170 | 24 | 424 s | |
| 2026-12-31 | builder | Sonnet | The exchange by which nearby devices join, without its page | 209,752 | 26 | 602 s | on branch nearby |
| 2027-01-01 | vesper | Opus | A day as the nearest distance of Time | 156,253 | 30 | 1,119 s | at /review/day/ |
| 2027-01-01 | vesper | Opus | Joining, case by case; every way behind + | 290,401 | 38 | 1,711 s | at /review/join/ |
| 2027-01-01 | orin | Opus | Joining: words, steps and code, adversarial | 103,723 | 17 | 96 s | 10 findings |
| 2027-01-01 | general-purpose | Opus | Joining as ten newcomers, adversarial | 113,780 | 22 | 552 s | 10 findings |
| 2027-01-01 | vesper | Opus | Time at five distances, all scrolling (so far) | 321,379 | 31 | 1,697 s | at /review/day/ |
| 2027-01-01 | vesper | Opus | Joining: the code on +, websites scan, one question after every scan | 192,644 | 56 | 2,856 s | at /review/join/ |
| 2027-01-01 | vesper | Opus | Time at five distances, drawn to its end | 345,521 | 43 | 2,815 s | at /review/day/ |
| 2027-01-01 | orin | Opus | Time at five distances, before building | 105,271 | 11 | 97 s | 7 settled |
| 2027-01-01 | builder | Sonnet | Time at five distances, built | 120,098 | 91 | 1,761 s | both sheets gone |
| 2027-01-01 | riven | Opus | Time at five distances, before merging | 131,409 | 29 | 305 s | 2 blockers, mended |
| 2027-01-01 | vesper | Opus | joining: Disconnect, looking, off the ground | 226,310 total | 13 | 659 s | at /review/join/ |
| 2027-01-01 | builder | Sonnet | library lengths: 5, 12, or hours | 109,528 | 17 | 198 s | right the first time |
| 2027-01-01 | vesper | Opus | joining: device names and the pencil | 283,897 total | 13 | 671 s | at /review/join/ |
| 2027-01-01 | vesper | Opus | the whole look, reviewed | 280,423 | 71 | 2,288 s | at /review/whole/ |
| 2027-01-01 | builder | Sonnet | one shell and one header for every page; plain ground | 269,858 | 68 | 1,118 s | -52 lines |
| 2027-01-01 | riven | Opus | one header, before merging | 116,370 | 33 | 770 s | 2 blockers, mended |
| 2027-01-01 | vesper | Opus | joining, redrawn to the whole look | 331,426 total | 16 | 942 s | at /review/join/ |
| 2027-01-01 | orin | Opus | one header, and what else is drawn twice | 179,053 | 26 | 180 s | ten steps |
| 2027-01-01 | vesper | Opus | sky that scrolls, rows, text pages | 255,981 | 43 | 995 s | at /review/look/ |
| 2027-01-01 | orin | Opus | the sky and the row, before building | 110,083 | 14 | 70 s | 15 rulings |
| 2027-01-01 | builder | Sonnet | joining, underneath | 287,215 | 73 | 1,088 s | branch nearby |
| 2027-01-01 | riven | Opus | joining, security gate | 125,538 | 20 | 182 s | 3 blockers; one was live |
| 2027-01-01 | builder | Sonnet | joining, the gate's mends | 337,086 | 18 | 222 s | merged with main |
| 2027-01-01 | builder | Sonnet | the sky, the row, Sync and About | 327,617 | 82 | 1,373 s | |
| 2027-01-01 | vesper | Opus | the joining demo in the new look | 116,741 | 27 | 1,715 s | review/join |
| 2027-01-01 | riven | Opus | the new look, gate | 137,532 | 14 | 130 s | passed |
| 2027-01-01 | builder | Sonnet | the joining screens | 343,384 | 35 | 1,457 s | branch nearby |
| 2027-01-01 | orin | Opus | review of all the code | 200,242 | 63 | 473 s | 36 clear, 7 for the owner |
| 2027-01-01 | builder | Opus | the watch and the shells fail loudly | 144,030 | 34 | 385 s | done |
| 2027-01-01 | riven | Opus | gate on joining, whole | 199,995 | 36 | 1160 s | fail: 1 blocker, mended |
| 2027-01-01 | builder | Opus | the store of practices made safe | 182,871 | 55 | 608 s | done, to be gated |
| 2027-01-01 | riven | Opus | gate on the safe store | 97,542 | 23 | 346 s | fail: 2 blockers, mended |
| 2027-01-01 | orin | Opus | the app's address at the end of Add | 44,246 | 4 | 25 s | build, with new words |
| 2027-01-01 | orin | Opus | the device's volume at zero, said in the player | 42,077 | 3 | 29 s | approved with changes, taken |
| 2027-01-01 | orin | Opus | Vibration as a slider in Volumes | 56,813 | 5 | 39 s | build, with three changes, taken |
| 2027-01-01 | orin | Opus | the sliders, samples, endless arc and notes, as built | 97,235 | 11 | 62 s | not yet: four faults, mended |
| 2027-01-01 | vesper | Opus | three designs for the messages (toasts) | 186,346 | 31 | 730 s | published for Shawn to pick |
| 2027-01-01 | orin | Opus | messages that ask for less, before they were built | 57,146 | 6 | 51 s | build, with seven changes, six taken |
| 2027-01-01 | orin | Opus | the volume hint, Output and the warm-up, before they were built | 76,396 | 9 | 75 s | the hint built with its changes |
| 2027-01-02 | vesper | Opus | fit and finish of build 835, with fresh eyes | 299,773 | 95 | 1580 s | 18 findings, on /review/fresh/ |
| 2027-01-02 | general | Opus | ten tasks walked as six people, build 835 | 229,936 | 84 | 2288 s | 19 findings, on /review/fresh/ |
