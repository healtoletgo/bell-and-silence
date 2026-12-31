# Health: Apple Health and Health Connect (design, not built)

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. One item, Apple Health or Health Connect, not two: choosing it asks for writing and reading together, and the system's own sheet lets the person refuse either. Turning either off is done in the system's settings. Who writes already chooses again to read.
2. On screen they are sessions. In the code `OtherSession { id, source: { id, name }, start, end }` is a type of its own, so export, sync and delete cannot take one. They open, group, count and are in the totals. The app's name is the mark; no softer ink, no title.
3. The iPhone's bridge is mended first: it resolves when nothing was written, ignores delete errors, drops bad samples, and health.ts loses the error.
4. One of theirs is hidden only when both ends are within a minute of one of ours. Totals are of time covered, so overlaps count once.
5. Read when Time opens or returns to the front. Android reports only what is granted, so that we asked is kept.
6. "12 sessions from 3 other apps". On Android "mindfulness sessions". History past 30 days is asked for.
7. Order: the bridge; iPhone reading and Time; Android writing and reading together.
8. 1.0 shows them on the phone that read them. Whether they may show on the person's other devices is Shawn's to decide.

**Shape.** One Health feature with one bridge on both phones and two separate choices: **write** my sessions, and **show** other apps' sessions on Time. Other apps' sessions are read afresh, never kept as ours.

Purpose: one person's practice on one line, wherever it happened.

## What a person sees

Home's ⋯ has two checkable items, both off:

| Item | Under it |
|---|---|
| **Apple Health** / **Health Connect** | Each session written as mindful minutes |
| **Other apps’ sessions** | Show them on Time, from Apple Health / Health Connect |

**Writing** works as built.

**Showing, iPhone and iPad.** Choosing it opens Apple's sheet for reading Mindful Minutes. Apple [never says whether reading was allowed](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data), so the check means "chosen":

- Found: "Showing 12 sessions from Insight Timer and Calm."
- None: "No sessions from other apps found. If you expect some, look in Settings › Health › Data Access & Devices › Bell & Silence."
- Turned off: "Other apps’ sessions are hidden. They are still in Apple Health."

Apple may give only recent history; we show what we get.

Purpose string: "Bell & Silence shows the mindfulness sessions other apps saved on your Time line, and finds its own to keep their notes up to date."

**Showing, Android.** Choosing it opens Health Connect's sheet for reading mindfulness, and history. Found and none as above, ending "look in Health Connect."

- Refused: "Health Connect didn’t allow it." with **Open Health Connect** (Android stops showing the sheet after repeated refusals).
- History refused: "Showing sessions from 30 days before you first allowed Health Connect." Without `READ_HEALTH_DATA_HISTORY`, that is the limit for others' records ([read data](https://developer.android.com/health-and-fitness/health-connect/read-data)).
- Revoked (checked on every return to the app): the item unchecks, the sessions leave Time, and once: "Bell & Silence can no longer read from Health Connect."
- Health Connect missing or outdated (Android 9 to 13 need the Play app): "Health Connect needs to be installed or updated first." Choosing opens its Play page.
- Installed but without mindfulness (`FEATURE_MINDFULNESS_SESSION` off): "This phone’s Health Connect can’t keep mindfulness sessions yet. A system update may add it."
- Android 8, and work profiles: no items. Health Connect [does not work there](https://developer.android.com/health-and-fitness/health-connect/availability). The reason is logged.

A failed read or write goes to the one error place with operation and stack. The last list stays: "Couldn’t read Apple Health. Showing what was read before."

## Other apps' sessions on Time

- On the line like ours, at their times, in the soft ink, labelled with the app's name and the length. Not outlined: outline already means "did not play" or "intended".
- Tapped, the sheet shows the app's name, when, how long, the record's title if it has one, and: "From Insight Timer, through Apple Health. Change or delete it there."
- No rename, rating, notes, delete, export or Play, and we do not read their notes.
- Groups work as now: same name if all share it, a count, and time played. A mixed group's menu says **Delete your 2 sessions**; a group of only others has no menu.
- **Totals are time:** "played" is the union of the intervals, so overlaps never count twice.

**Duplicates, two rules:**
1. Records our own apps wrote (our bundle id or package) are never read back as others'.
2. Another app's record lying within one of our sessions (a minute's slack) is not drawn: copies made by other apps, or a watch logging the same sit.

**Edits and deletions** need no tracking: each look (launch, return, opening Time) reads the whole list, paged and off the main thread, and replaces the last.

**Export, Copy, Report.** Export everything and session export never include them. Copy and Report say only states and counts ("read: on, 14 sessions, 2 apps"), with full stack traces. No app names, titles or times, since a report is a public issue.

## Decision: may they appear on your other devices?

The earlier plan: others' records are never copied into ours or synced. Shawn's wish to synchronize "all of these mindfulness stuff" may want them in the browser and on the computer. Apple already shares Health among iPhone, iPad and watch, so the gap is browser, computer and Android.

**What the rules say** (read 2026-12-31; none addresses our exact case):

| Source | Says | For a sealed, direct, local exchange |
|---|---|---|
| [App Review 5.1.3(ii)](https://developer.apple.com/app-store/review/guidelines/) | Apps "may not store personal health information in iCloud" | Allowed, if no receiving copy can reach iCloud, including iCloud Backup |
| [HealthKit privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) | No disclosure "to a third party without express permission", and even then only to a health or fitness service | The person's own device is no third party |
| [Developer agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) | Do not use "Apple Software or Services (including iCloud…)" to "create, receive, maintain or transmit any sensitive, individually-identifiable health information" unless Apple permits it in writing | **Unclear.** It sits beside HIPAA wording; read literally it is very wide |
| [Play Health Connect policy](https://support.google.com/googleplay/android-developer/answer/9888170) | Use limited to visible features; third-party transfers only in named cases; "All other transfers… prohibited" | Not addressed; a visible, chosen feature to one's own devices fits the intent |
| [Play health permissions FAQ](https://support.google.com/googleplay/android-developer/answer/12991134) | "Do not use health and fitness data APIs with apps that sync data between incompatible devices or platforms." | **The real risk.** "Incompatible" is not defined; phone to browser could be read that way |

Neither store's privacy form counts such an exchange: Apple's ["collect"](https://developer.apple.com/app-store/app-privacy-details/) means transmitted so that we or partners can access it, and Google [exempts end-to-end encrypted data](https://support.google.com/googleplay/android-developer/answer/10787469).

**Options**
- **A. Each phone reads its own.** Nothing leaves. Safest; browser and computer show only ours.
- **B. Shown, not kept, on browser and computer.** A third item, off: **Show on your other devices**, "Other apps’ sessions, sent sealed to your browser and computer only. Turning this off removes them when they next meet." Each phone's current list replaces its older one whole, never merged, exported or edited, and held apart from sessions. Phones accept none, so it enters no phone backup (a computer's own backup may include it).
- **C. Copy into our records and sync.** Rejected: their edits and deletions would be lost, and they would enter exports and phone backups.

**Recommendation: B**, built last so that A ships whole without it, and declared plainly to both stores. If either store objects, remove the third item; nothing else changes. The cost is a possible review delay for 1.0.

## Writing on Android

`src/studio/health.ts` decides what to send, as now. Each stretch is a meditation-type `MindfulnessSessionRecord` with `clientRecordId` `session:i`, a rising version, the practice's name and the notes. There is no rating field. Before notes are said again, or a session is deleted, we find which of our own records remain, so one deleted there stays deleted. Whether reading our own needs the read permission is **to be tested**; if it does, the phone keeps the ids it wrote.

## Bridge: the same on both phones

| Call | Gives |
|---|---|
| `health()` | `{write, read}`, each `unavailable`, `update`, `ask`, `on`, `off` or `unknown` |
| `connectHealth({for: 'write' \| 'read'})` | the same, after doing what gets there: the sheet, the Play page, or Health Connect |
| `mindful`, `mindfulAbout` | unchanged |
| `mindfulOthers()` | `{sessions: [{id, app, appName, start, end, title?}]}` |

`unknown` is Apple's hidden read answer. The result is checked at the boundary (fields, finite times, `end > start`); a bad entry is reported, not dropped silently. Android also needs the permission-rationale activity, which opens the privacy page.

## Privacy page and store forms

Privacy page, replacing both Health paragraphs:

> If you allow it, the app writes your sessions to Apple Health (iPhone, iPad) or Health Connect (Android), with the practice's name and your notes; Apple Health also gets your rating. If you choose Other apps’ sessions, it reads the mindfulness sessions other apps saved there and shows them on Time. They are not added to your sessions or your exports. Other apps you allow can read what we wrote.

With B add: "If you choose Show on your other devices, they are also sent, sealed, to your own browser and computer over your local network, and nowhere else." Without B: "They do not leave the phone."

- **Play:** Health apps declaration for write, read and history, each justified ("shows your whole mindfulness practice on one timeline"). `store/play/answers.md` "reads no health data" changes. Data safety stays "none".
- **Apple:** new usage string, review notes, listing text that makes Health use evident. App Privacy stays "Data Not Collected".
- **DESIGN.md and `docs/android/features.html`** change to match; "after 1.0" is superseded.

## Who writes such records (web search only, not tested)

Health Connect: [Calm](https://support.calm.com/hc/en-us/articles/54298569943323-How-to-Sync-with-Health-Connect-on-Android-replaces-Google-Fit). Apple Health: [Happier](https://support.meditatehappier.com/article/21-connect-health-app-and-happier-meditation-app), [Muse](https://choosemuse.my.site.com/s/article/Integrating-Muse-with-Apple-Health?language=en_US); Calm and Headspace by secondary sources. Unconfirmed: Insight Timer, Medito, Balance, Waking Up, Samsung Health, and Headspace on Android. Name no app in store text until seen on a phone.

## Build order

1. Android writing (bridge `health`, `connectHealth`, `mindful`; names from the phone).
2. Reading on both, and Time.
3. Privacy page, declarations, review notes.
4. B, if decided.

## Testing

**Simulators.** iPhone: add Mindful Minutes by hand in the Health app, allow, refuse, delete there. Android 16 emulator: write others' records with Google's Health Connect Toolbox or a debug-only writer; revoke; check the 30-day edge and a missing provider. Unit tests: union totals, duplicate rules, bad bridge entries, nothing of others in export or report, B's replace and empty list.

**Real phones only.** What real apps write; an older Android with the Play app, and a Samsung; watch sessions; whether iPhone and iPad writes of one session appear twice in Apple Health; a locked phone at a session's end; Apple's limited-history sheet; B over a real network.

## Language check

- **Words:** **Other apps’ sessions** (ones we did not record); **Show on your other devices** (B). Apple Health and Health Connect are the platforms' names. In code, `source` (app and name).
- **Kinds:** a session with a source: drawn, grouped and summed like any; not edited, exported or deleted, since it is not ours. B adds a per-phone list.
- **Kernel:** no new store of sessions; Time draws ours plus a read list.
- **Second paths:** B replaces rather than merges, because Health owns these, not us. Duplicates are decided once, in the page.
- **Holes:** closes Android writing and reading on both. Leaves others' sessions on another phone or tablet, notes or ratings on them, and Android ratings.
- **Review:** `orin` before building.

## Open decisions

1. **Other devices?** Recommend B, last, removable.
2. **Ask Android for history older than 30 days?** Recommend yes: the line is the point, and refusal is harmless.
3. **Two items, or one for both?** Recommend two: writing and reading are different trusts.
4. **Where the items live** (⋯ as built, or the Devices row of the Connect design)? Recommend ⋯ for 1.0, beside the built one.
5. **Ask Apple and Google about B first?** Recommend no: state it in the review notes.
