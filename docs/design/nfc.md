# NFC: a tag that starts a practice

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. The link, the event and what happens while something is open are ways-in.md's, and only there.
2. The menu item stays **Write to NFC tag**. After writing one of your own practices: "Starts “Sit” on your devices."
3. No Android Application Record. Built-in practices can be written too. The Pages action must keep `.well-known` (upload-pages-artifact v4 drops it).

**Recommendation.** A tag holds one ordinary link, `https://bell.healtoletgo.com/p/#<id>&play`, the form `ways-in.md` uses for every way in. Both phones write it and read it through their own link handling. One menu item is the only new control.

## What a person sees and does

- On a practice's page, ⋯ has **Write to NFC tag**. It is absent for a single bell, on a device without NFC (iPad, many tablets) and in a browser.
- iPhone shows Apple's sheet: "Hold the top of your iPhone to the tag." Android shows a small dialog: "Hold the back of your phone to the tag." with **Cancel**.
- Done: "Written. Tap the tag to start “Sit”." Writing replaces what was on the tag. The tag is not locked.
- To start: hold the phone to the tag.

| Situation | What happens |
|---|---|
| iPhone, screen on, unlocked (XS or later) | A notification. Tapping it opens the app, and the practice starts. |
| iPhone locked, screen lit | A notification; tapping asks to unlock first. |
| iPhone screen off; also camera or Wallet in use, or Airplane mode | Nothing is read. |
| Android unlocked, up to 16 | Opens and starts at once (test on 16). |
| Android 17 | An "open link" notification; one tap starts it. |
| Android locked or screen off | Nothing is read. |
| App closed | It opens, then starts. A force-stopped app may get no NFC on Android 17. |
| The same practice playing or paused | The player is shown. |
| Another practice playing or paused | It is not replaced: "“Sit” is still playing. Pause it, then tap Done." |
| Practice deleted, another person's, or not synced here | Home. "That practice isn't in Bell & Silence on this phone." A built-in practice starts anywhere: its id is the same for all. |
| The link has no readable id | "That link doesn't name a practice." |
| Practice can't be laid out | Its page, with the message Play already gives. |
| App not installed | The browser opens `/p/`: "Open this on a phone with Bell & Silence." |

No opening message says "tag": the same link arrives from elsewhere.

## Writing: failures

| Case | Words |
|---|---|
| NFC off (Android) | "NFC is off. Turn it on, then try again." with **Settings** |
| Locked tag | "This tag is locked. Use another one." |
| Not an NDEF tag | "This tag can't hold a link. Use an NDEF tag, such as NTAG213." |
| Too small | "This tag is too small. It holds N bytes; the link needs M." |
| Moved away | "The tag moved before it was written. Hold it still and try again." |
| Two tags (iPhone) | "More than one tag. Hold just one." |
| No tag within the system's time | "No tag found." |
| Cancel | Nothing on screen; a note in messages. |
| Anything else | "Could not write the tag: …", with the full stack in the report. |

## Permissions

- iPhone: the Near Field Communication Tag Reading capability, entitlement value `TAG`, and `NFCReaderUsageDescription`: "To write a practice to an NFC tag." No prompt for background reading.
- Android: `android.permission.NFC` (no prompt), `uses-feature` NFC `required="false"`. From Android 16 a person can stop an app being launched by tags (Settings, Apps, Special app access, Launch via NFC). Whether this covers link tags needs a phone.

## What the site and apps need

**Apple.** Serve `https://bell.healtoletgo.com/.well-known/apple-app-site-association`, without redirect:

```json
{"applinks":{"details":[{"appIDs":["<TEAMID>.com.healtoletgo.bellsilence"],
  "components":[{"/":"/p/"}]}]}}
```

The app gets Associated Domains `applinks:bell.healtoletgo.com`. Only `/p/` is claimed, so `#join`, privacy and support stay in the browser. Apple's CDN fetches the file; devices refresh about weekly.

**Android.** Serve `/.well-known/assetlinks.json` naming the package and the SHA-256 of the **Play app signing** certificate (add the debug one while testing). Manifest:

- `MainActivity`: `VIEW` + `BROWSABLE`, `autoVerify`, https, host, `path="/p/"`. Android 16 and later send link tags here.
- For Android 15 and earlier: an `NDEF_DISCOVERED` filter with the same data, on an `activity-alias` guarded by `DISPATCH_NFC_MESSAGE`. Android 17 requires that guard on NFC targets; on `MainActivity` itself it would stop the launcher opening the app.

**GitHub Pages.** `scripts/build.ts` writes both files and `p/index.html` (the id is after `#`, so no server sees it). `.nojekyll` is already written. `pages.yml` uses `upload-pages-artifact@v3`; **v4 drops dot files**, which would silently remove `.well-known`. Add a post-deploy fetch of both files that fails the run. Pages may serve the Apple file without a JSON content type; Apple's technote does not ask for one, but check the CDN copy.

## Bridge (same on both phones)

- `nfc()` → `{ state: 'none' | 'off' | 'on' }`
- `writeTag({ url })` → `{}`; rejects `declined`, or a code and message from the table
- `cancelTag()` (Android's dialog; iPhone's sheet cancels itself)
- event `open { id, play }`, as in `ways-in.md`, kept until the page takes it. Each shell reads the link; a bad one arrives as `problem`.

iPhone: `App.swift` already forwards `onOpenURL` and `onContinueUserActivity` to Capacitor; the plugin listens for those. Android: `onCreate` and `onNewIntent`. Writing uses `NFCNDEFReaderSession` and Android reader mode. No new npm plugin.

Capacitor lets Android's web view play without a touch (checked in its source). iPhone, and Android 17's background-sound rule, need a real phone; held sound gets the player's existing message and tap.

## Build order

1. `open`, the messages, the `/p/` page (shared with `ways-in.md`, testable with no NFC).
2. The two site files and app link entries.
3. Writing: Android, then iPhone.
4. Old-Android NFC alias.

## Testing

- Unit: good and bad links, and the unknown / playing decisions.
- Simulators: `xcrun simctl openurl booted <link>`; `adb shell am start -a android.intent.action.VIEW -d <link>`; `adb shell pm get-app-links com.healtoletgo.bellsilence`; `?mode=developer` skips Apple's CDN in development.
- Real phones only: writing, every row of the table, locked behaviour, cold start with sound, Samsung.

## Facts

Checked 2026-12-31: [iPhone background tag reading](https://developer.apple.com/documentation/corenfc/adding-support-for-background-tag-reading), [universal link debugging](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links), [associated domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains), [writing NDEF](https://developer.apple.com/documentation/corenfc/building-an-nfc-tag-reader-app), [NFC entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.nfc.readersession.formats), [Android NFC](https://developer.android.com/develop/connectivity/nfc/nfc), [App Links](https://developer.android.com/training/app-links/verify-applinks), [upload-pages-artifact v4](https://github.com/actions/upload-pages-artifact/releases/tag/v4.0.0). Not checked: NTAG213 capacity, iPhone's session time limit.

## Language check

- Words: **practice** (reused), **NFC tag**, **Write** (both platforms'). Bridge `open` (shared), `writeTag`, `nfc`.
- Kinds: none added. A link holds a practice's id; a tag is not something the app keeps.
- Kernel: a link is a `playWhole(id)` asked from outside.
- Second paths: one link and one event for tag, widget, shortcut, voice. Two shells read the link, so they share test cases. Android has two intent doors by OS version, both ending in `open`.
- Holes: opens "start from outside". Left: a link cannot carry a practice to someone else (Export does).

## Open decisions

1. A tap starts playing, not only opens? **Yes**; that is the point of a tag by the cushion.
2. Add an Android Application Record so an uninstalled phone goes to Play? **No**: iPhone and Android then behave alike.
3. Should `/p/` offer the web app for built-in practices? **Not yet**; one plain sentence.
4. Offer writing on built-in practices? **Yes.**
