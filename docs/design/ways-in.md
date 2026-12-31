# Ways in: widget, icon, voice, tile, control

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. One link and one event for every way in: `https://bell.healtoletgo.com/play/#<id>`, and `open { url }` from the shell, which passes the link unread. One parser, in the page, reads it. Every way in plays, so there is no `&play` and no `open` that only shows. In a browser `/play/` leads to `/#play=<id>`, beside `#join=` and `/about/`; the web app plays it.
2. The watch's catalog stays as it is. Phones are sent `practices: [{ id, name, duration, played? }]` from the same listing; `duration` is the app's own text (20–30m). Practices too short to play are in it, so nothing is called deleted that is not.
3. An id is always sent; none is guessed. With nothing played yet, the tile and Siri use Sit.
4. An id this device does not know: "That practice isn't on this device." Where a tombstone exists: that it was deleted.
5. While something is open: the same practice paused, resume; the same playing, nothing; one that has ended and waits for Done does not block; another one playing or paused is never replaced, and the message offers Play “name”.
6. Failures read "Could not …: reason", and the stuck-sound message is reused.
7. A small widget is one target. None on iOS 16. Android's voice declaration ships and is not advertised. No prompt to add the tile.

Design for 1.0. Nothing is built.

**Every way in makes one call, `open({ id, play })`, fed by the list the watch already gets.** Each only shows a practice's name and starts it. None adds a control inside the app.

## The link and the call

Assumed form (the NFC design must match):

- `https://bell.healtoletgo.com/p/#<id>` opens that practice's page.
- `https://bell.healtoletgo.com/p/#<id>&play` plays it.

A path of its own, so the app claims `/p/` and not the whole site. The id is the fragment, so no server sees it. The id survives a rename. It needs `apple-app-site-association` and `assetlinks.json` on the site, and a small `/p/` page for phones without the app: "Open this on a phone with Bell & Silence."

Native code sends the page `open({ id, play })`, kept until the page is ready (a cold start). `play` does what Play on Home's row does. `id` omitted with `play` means the practice played last.

If a practice is already playing or paused: the same one shows the player. Another one is not replaced: "“Sit” is still playing. Pause it, then tap Done."

## What a person sees

| Way in | Shows | Does |
|---|---|---|
| Long press on the icon | Up to four practices, latest played first | Plays it |
| Widget (small, one practice) | Name, length, Play | Play plays; elsewhere opens its page |
| Quick Settings tile (Android) | "Play" over the last practice's name; then "Pause" or "Resume" | Plays; then pauses or resumes without opening the app |
| Control Center button (iPhone) | The mark, "Play Sit" | Plays it |
| Siri | "Play Sit in Bell & Silence", "Meditate with Bell & Silence" | Plays it, or the last one |
| Themed icon (Android 13+) | The mark in the phone's tint | Nothing new |

- **Choosing a practice** (widget, control): the system's own picker, titled "Practice". Android asks on placing the widget and allows changing it ([configuration](https://developer.android.com/develop/ui/views/appwidgets/configuration)). On iPhone an unchosen widget says "Choose a practice" and "Touch and hold, then Edit Widget".
- **Versions:** the configurable iPhone widget needs iOS 17 ([AppIntentConfiguration](https://developer.apple.com/documentation/widgetkit/appintentconfiguration)); Control Center needs iOS 18 ([controls](https://developer.apple.com/documentation/widgetkit/creating-controls-to-perform-actions-across-the-system)). The project targets iOS 16, where only Siri ([16.0](https://developer.apple.com/documentation/appintents/appshortcutsprovider)) and the icon menu appear.
- **Playing always opens the app**, since the page makes the sound. From a locked phone the tile asks to unlock first ([tiles](https://developer.android.com/develop/ui/views/quicksettings-tiles)).
- **Tile:** no prompt to add it and no menu item; it is in Android's own tile editor. From Android 14 it opens the app with a `PendingIntent`.

## Voice on Android: a limit

iPhone can do "Play Sit". Android has no dependable equivalent today. The route is App Actions in `shortcuts.xml` ([overview](https://developer.android.com/develop/devices/assistant/overview)), built for Assistant, which Gemini is replacing; whether Gemini still honours it I could not confirm. The successor, AppFunctions, was reported still in private preview ([announcement](https://android-developers.googleblog.com/2026/02/the-intelligent-os-making-ai-agents.html)). So: declare `actions.intent.OPEN_APP_FEATURE` for the practices, test on real phones, and promise nothing in the store text until it works. "Open Bell & Silence" needs no work.

## What native code knows while the app is closed

The catalog (`src/native.ts`), extended rather than copied:

- Send it on Android too (today only iOS does).
- List **every** practice on Home, including those the watch cannot play; the watch filters on `events` (one line in `Library.swift`).
- Add `played` (last time, omitted if never) for the order.

It is already sent at launch and whenever the app is put away. On arrival the shell refreshes widgets, shortcuts, tile, control and Siri's names ([updateAppShortcutParameters](https://developer.apple.com/documentation/appintents/appshortcutsprovider/updateappshortcutparameters())).

iPhone extensions cannot read the app's own `UserDefaults`, so the catalog moves to an App Group (new entitlement). Android keeps it in the app's files.

**Renamed:** the id holds, so everything shows the new name after the next send. A change synced from another device shows once this app has been opened.

**Deleted** (or set to ∞, so no longer a practice):

| Where | What it says |
|---|---|
| Widget | "Not in your practices" / "Touch and hold to choose another" |
| Control | "Choose a practice" |
| Pinned Android shortcut (disabled) | "This practice is no longer in Bell & Silence." |
| Old link, tag or Siri shortcut | Home, with "That practice isn't in Bell & Silence on this phone." |

## Failures

| Failure | What it says |
|---|---|
| Never opened, so no catalog | Widget: "Open Bell & Silence once" |
| Catalog unreadable | Widget: "Can't read your practices" / "Open Bell & Silence"; the reason reaches the app's messages through `problem` |
| Link with no readable id | Home: "That link doesn't name a practice." |
| Too short to play | Its page, with the existing line under Duration |
| The web view will not start sound without a touch | Player paused, "Tap Resume to begin." |
| A shortcut or widget update is refused | App's messages: "Couldn't update your phone's shortcuts: <error>" |

Android 17 silences background audio without saying so ([hardening](https://developer.android.com/about/versions/17/changes/bg-audio)). Starting from a visible app is allowed, so start `SessionService` there, as now.

## Native pieces and files

- **Shared:** `src/native.ts` (the catalog, the `open` listener), one `openPractice` in `src/studio/`, a `/p/` page in the build.
- **Android:** `MainActivity.java` (link and shortcut intents), `Catalog.java` (the one reader), `PracticeWidget.java` with a picker activity and `res/xml` provider, `PracticeTile.java`, `res/xml/shortcuts.xml`, `<monochrome>` in both adaptive icons, the manifest. Shortcuts are dynamic, four ([limits](https://developer.android.com/guide/topics/ui/shortcuts/managing-shortcuts)).
- **iPhone:** `Shared/Practice.swift` (entity and reader), `Shared/Play.swift` (**one** intent for Siri, control and picker, running in the app as `Press.swift` does), widget and control in the existing `Session` extension, `shortcutItems` in `AppDelegate.swift`, App Group and Associated Domains entitlements, "Bell and Silence" as an alternative app name.

To be drawn: the widget (day, night, chosen, unchosen, gone), the Play mark, a one-colour mark for tile, control and themed icon.

## Build order

1. `open({ id, play })`, the link, the catalog on both phones.
2. Themed icon (independent).
3. Long press.
4. Widgets.
5. Tile and control.
6. Siri, then the Android voice trial.

## Testing

**Simulator and emulator:** links (`xcrun simctl openurl booted …`, `adb shell am start -a android.intent.action.VIEW -d …`), icon menu, widgets, themed icon, tile, control (iOS 18), the intent from the Shortcuts app; then rename and delete and look at each, from a cold start too.

**Only a real phone:** Siri hearing the names and "Bell and Silence"; Gemini; that a cold start from a tile or widget makes a sound (Android 17, Samsung); link verification on a store-signed build; a locked phone.

## Language check

- **Words:** no new word in the app. "Play", "Pause", "Resume", "Practice", "Done" keep their meanings. "Meditate" appears only as a spoken phrase, because people say it.
- **Kinds:** none added. A widget, shortcut or control is a projection of a practice.
- **Kernel:** `open` and Play; the catalog gains one field.
- **Second paths:** one call, one catalog, one Swift intent, one Java reader. Tile and Lock Screen pause both use `press`.
- **Holes:** pieces and bells have no way in (as on the watch, practices only).

## Open decisions

1. **Android voice.** Recommend: ship the declaration, test, do not advertise it.
2. **Does a link with `&play` sound at once?** Recommend yes; a tap on a tag or widget is the request.
3. **One small widget only?** Recommend yes for 1.0.
4. **Widget on iOS 16?** Recommend none, over a second configuration system.
5. **Offer the tile from inside the app?** Recommend no.
