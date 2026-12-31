# Bell & Silence on Wear OS (design, not reviewed)

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. Time is proved first: a sit of an hour with the screen off, timed, before any screen is drawn. The built-in catalog and `Record` come with that step.
2. A failure travels to the phone as a data item into its `problem` path, with the watch's build and device; the phone cleans it and reports it. There is no cleaner in Kotlin. With no phone, or an iPhone: the whole report on the watch, and a short QR code.
3. It says a bell could not be felt only when there is no vibrator or the call threw. No public listener tells more.
4. The built-ins ship with several draws each, so chance stays chance, and the phone is given those draws.
5. The next session is sent once the phone has deleted the last.
6. After a gap only the latest missed bell is struck; the rest are reported.
7. No About, battery prediction, 20% line or full sky. Darkness, the arc and the breath. "Not tried on a wrist" is said in the listing and on Home.
8. One sentence shape, "Could not …: reason", and only what is known: "stopped for 40 s", never why.
9. Oldest system: Wear OS 4. Vibration has alarm usage.

**The shape:** the Apple Watch app again, in Kotlin with Compose for Wear, as a module `:wear` in `android/`. The phone lays practices out and renders bells as now; Google's Data Layer carries them. The watch plays inside a foreground service and says when it was late, silent or unfelt. The built-in practices and bells ship inside it, so it works with no phone or beside an iPhone.

It is tested on emulators only.

## Feature by feature

| Apple Watch app today | Wear OS |
|---|---|
| Home: wordmark, **Practices**, **Bells**, held section titles | Same. The rotary input scrolls, one click a row; a scroll bar shows |
| Practice (name, length, notes, **Play**); a bell's row strikes it with a click | Same |
| Player: scene, sun's arc, stars, breath circle, the practice's text, Pause / Resume, time left, `paused`, `complete` | Same, on a Compose Canvas, on a round screen |
| Back stops the session | Swipe to dismiss does the same. The side button leaves it playing |
| A mindfulness session keeps it running wrist-down | A foreground service, an ongoing activity and a wake lock |
| Built-in bells inside the app; others sent by the phone | Same, **plus** the built-in practices inside the app |
| `Record`: written every 15 s, kept after 30 s or when complete, `complete` / `stopped` / `interrupted` | The same JSON, the same rules |
| Problems shown on Home and the player | Same, plus **Report** |

The classes keep their names (`Library`, `Player`, `Record`, `Sound`, `clock()`). As on the Apple Watch, there are no hearts, sound files, guided voice or editing.

## The module

- `include ':wear'` in `android/settings.gradle`. Same `applicationId` and signing key as the phone, which both the [Data Layer](https://developer.android.com/training/wearables/data/overview) and [review](https://developer.android.com/docs/quality-guidelines/wear-app-quality) require (WO-G7). Same `.cable` debug suffix.
- Manifest: `uses-feature android.hardware.type.watch`, and `com.google.android.wearable.standalone` = `true` ([packaging](https://developer.android.com/training/wearables/packaging)).
- `targetSdk` and `compileSdk` as the phone's (37). `minSdk` 33, Wear OS 4 (decision 2). No Capacitor.
- **Version:** name from `package.json`. Version codes must differ between phone and watch, so the watch's is `1_000_000_000 + commit count`. R8 runs with `-dontobfuscate`, so reported stacks can be read.
- **Release:** its own AAB on its own track. `release android` uploads both in one edit: the phone to `internal`, the watch to `wear:qa`, which is [Wear's internal track](https://developers.google.com/android-publisher/tracks) (`wear:internal` does not exist).
- **Once, in Play Console:** add the Wear OS form factor and a screenshot, opt in to Wear review, declare the `mediaPlayback` [foreground service](https://developer.android.com/develop/background-work/services/fgs/service-types).

## What travels

The Android phone's `NativePlugin` gains the iPhone's watch calls (`catalog`, `bell`, `took`, the `session` event), and `native.ts` stops treating them as iOS only.

| Data Layer item | Direction | Meaning |
|---|---|---|
| `/catalog` | to watch | the same `Catalog` JSON |
| `/bell/{key}` | to watch | the same 22.05 kHz mono WAV |
| `/session/{id}` | to phone | the same `WatchRecord` JSON |

- All are stored data items, synced when the two next meet; catalog and WAVs travel as attached Assets, since a data item itself is small. No `need` request: the watch reads what is there. **To test:** items put before the watch app was installed do arrive.
- The phone files each session as the iPhone shell does, then deletes the item; `sessionOf` is unchanged.
- **Built-ins:** the build writes a catalog of the built-in practices, in the same format, beside the bells `scripts/watch-bells.ts` already makes. The phone's catalog replaces it.
- **iPhone, or no phone:** the Data Layer [does not reach an iPhone](https://developer.android.com/training/wearables/data/overview). The watch plays the built-ins; sessions stay on it, and Home says "Sessions on this watch are not sent to an iPhone."
- Without Google Play services the phone records a note. Data may pass through Google's servers, encrypted: say so in the privacy policy.

## Keeping time with the screen off

- **Play** starts `SessionService`, type `mediaPlayback`, while the app is visible. An app targeting Android 17 whose service was not started that way [is silenced with no error](https://developer.android.com/about/versions/17/changes/bg-audio).
- Position comes from `elapsedRealtime()`; the wall clock only stamps the `Record`.
- While playing it holds a partial wake lock ([allowed for media](https://developer.android.com/training/wearables/apps/power)). A silent sit may not count as media: Play flags over [2 hours of wake lock a day](https://developer.android.com/topic/performance/vitals/wakelock), if common.
- An [`OngoingActivity`](https://developer.android.com/training/wearables/notifications/ongoing-activity) puts the icon on the watch face and returns in one tap (required, WO-V4). It needs the notification permission, asked at the first Play. If refused, the sit plays and the player says the watch face will not show it.
- **No exact alarms:** one permission is [limited to a few kinds of app](https://developer.android.com/develop/background-work/services/alarms), the other sends the person to Settings. Measured lateness will show if we need one.
- **Ambient:** an app targeting 36 or later [stays on screen dimmed](https://developer.android.com/training/wearables/always-on), updating about once a minute. Draw black, at most 15% lit: time of day, the practice's name, an outline of the arc. No seconds, stars or motion. Bells do not depend on drawing.

## Sound and vibration

- Bells are media audio. Most Wear watches have a speaker; Google says to [play *media* only through headphones](https://developer.android.com/training/wearables/overlays/audio), and allows the speaker for alerts and exercise cues. A struck bell is a cue: use whatever output there is.
- Before **Play**, say what is true: "This watch has no speaker. Bells are felt only." or "Volume is off. Bells are felt only." Play still works.
- Each bell is one short vibration, `USAGE_ALARM`, which Android [lets a background app use](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/services/core/java/com/android/server/vibrator/VibrationSettings.java). No breath or heartbeat patterns.

## What it checks, and what it says

Each shows on the player, stays with `complete` and on Home until dismissed, and goes in the report.

| Check | What the person reads |
|---|---|
| Each bell: due time against played time, over 1 s late | "Bells ran late, by up to 4 s." |
| Tick gap over 30 s | "The watch slept. The session was interrupted." |
| Output present, volume above zero, focus granted | "This watch made no sound:" and why |
| Each strike: the audio write succeeds and the play position advances | "A bell did not sound." |
| Vibrator present, and its state listener reports a start | "A bell could not be felt." |
| At launch, an open `session.json`, with Android's `ApplicationExitInfo` | "The watch closed the app during a practice:" and why |
| Service or ongoing activity refused | the error's words |
| Battery at Play low for the length | "The battery may not last this practice." |

No check can prove a person heard or felt a bell.

## Report

- **Report** appears beside every problem, with the phone's format (`failureText`, `issueUrl`): words, full stack and causes, build, device, time. An uncaught crash is written to a file and shown at the next launch.
- It opens the filled-in GitHub issue on the paired phone ([`RemoteActivityHelper`](https://developer.android.com/reference/androidx/wear/remote/interactions/RemoteActivityHelper)).
- If that fails, it shows the same address as a QR code for any phone's camera, cut to fit as `failureText` already cuts, and says "The error's details were cut to fit." The report stays on the watch until dismissed.
- The names of the person's own practices and bells are removed first, by `clean.ts`'s rules in Kotlin, pinned by shared test cases. Never practice text.

## Review requirements that shape the screens

From the [quality list](https://developer.android.com/docs/quality-guidelines/wear-app-quality): the person's font size (V1), 48 dp targets (V2), swipe to close (V3), restored state (V5), scroll bar (V8), black background (V13, decision 3), 12 sp text (V14), icon splash (V15), nothing clipped on a 192 dp round screen (V16), 64-bit, an unframed square screenshot (G5).

**Tiles and complications: not in 1.0.** Neither is nearly free.

## Emulators, and what stands in for a wrist

Install `android-wear-signed;arm64-v8a` images for API 37.2 ([Wear OS 7.1](https://developer.android.com/training/wearables/versions/7-1)) and 36, and `android-wear;arm64-v8a` for 33, each as needed on small (192 dp) and large (227 dp) round devices. None is installed. Pairing needs a Play Store phone image (here already) and the [companion app](https://developer.android.com/training/wearables/get-started/connect-phone), with a Google sign-in.

| Stands in for | Test |
|---|---|
| Wrist down for an hour | A 60-minute practice; `dumpsys battery unplug`, `input keyevent KEYCODE_SLEEP`, `dumpsys deviceidle force-idle`. Every bell under 1 s late, the `Record` complete |
| Hearing | `cmd audio set-enable-hardening throw`; each bell in `dumpsys audio`, no `AudioHardening` log line |
| Feeling | Each bell in `dumpsys vibrator_manager`, not ignored |
| The system killing it | `adb shell am kill` / `stop-app` mid-sit; the next launch says so |
| Phone away | Unpair, play, pair again: the session arrives once |
| Failures | Injected: no speaker, zero volume, refused notification, late tick, bad catalog, bad WAV. Each line and a full Report |
| Screens; three players agreeing | Screenshots at both sizes, largest font, ambient. Shared JSON cases for catalog, clock, breath, `Record` |

## What no emulator shows

| Risk | How the app would reveal it |
|---|---|
| An emulator hardly sleeps; a real watch does | late-bell and interrupted lines |
| A maker's battery saver kills the app | the exit reason at next launch |
| The speaker's amplifier wakes slowly and clips the strike | **It would not.** Put 200 ms of silence before each bell |
| A bell too quiet, harsh, or a vibration too weak | **It would not.** Only people can tell; About on the watch says it has not been tried on a wrist and offers Report |
| Battery drain | start and end level in any report; a line if a sit took over 20% |
| Bluetooth headphones, palm-to-screen, water lock, bedtime mode | the sound and vibration checks, in part |
| A slow or lost transfer over real Bluetooth | the phone's history lacks the session; the watch cannot know |

## Build order

1. **Prove time** (M): module, images, `SessionService`, one built-in practice, lateness log, the hour-long sleep test.
2. **Sound, vibration, checks, Report** (M).
3. **The screens** (M): Home, practice, player, sky, ambient.
4. **Built-in catalog and `Record`** (S).
5. **The phone and Data Layer** (M), tested with a paired pair.
6. **Release** (S): version code, `wear:qa`, console, listing, privacy words.

## Before release

**The listing** says, of the watch app: "Not tried on a wrist. Bells, vibration and battery have been tried on emulators
alone; if something is wrong, Report on the watch sends what happened."

**Privacy words, a draft for the owner to read** (not yet on any page):

> **Your watch.** The app on your phone sends your watch its practices and bells; the watch sends back each session you
> played there (which practice, when, how long) and any failure (what went wrong, the app's version, the watch's model).
> This travels through Google's Wear OS Data Layer, part of Google Play services: directly over Bluetooth when the two
> are near, otherwise it may pass through Google's servers, encrypted. Nothing is sent to us.
>
> **Report on the watch.** With no phone connected, Report shows a QR code: an address of our public issue page, filled
> in with the error's words, the app's version, the watch's model, its battery level and the time. Nothing is sent until
> you scan it and post the issue yourself, where anyone can read it.

**The upload** of `wear-release.aab` to the `wear:qa` track is not wired: `TRACKS` in `scripts/release.ts` names it.

## Language check

- **Words:** all the app's (practice, bell, Play, Pause, Resume, `paused`, `complete`, Report) and the Apple Watch's class names. `wear` is Google's word for the module. New sentences only for failures, no new terms.
- **Kinds:** none added.
- **Kernel:** unchanged: the same `layout`, renderer, `Catalog`, WAV and `WatchRecord` over another transport.
- **Second paths:** a third player (Swift, TypeScript, Kotlin) and a second cleaner of reports, held by shared test cases. The scene is drawn once more in Kotlin, to be shared with a future wallpaper.
- **Holes:** closed: Android watch; a watch with no phone. Open: hearts, iPhone pairing, tiles, widgets, complications.
- **Review:** `orin`, before building.

## Open decisions

1. **Built-in practices inside the watch app?** Yes. Otherwise it is empty with no Android phone, perhaps also to a reviewer.
2. **Oldest Wear OS?** 4 (API 33): fewer images and permission cases. 3 (API 30) reaches older watches.
3. **The player's sky against "black background"?** Keep Home and practice black, and fade the sky to black at the rim. If review refuses, use the darkness scene.
4. **Vibration at `USAGE_ALARM`, so it can be felt in Do Not Disturb?** Yes, for a sit the person started.
5. **Run the hour test on real Pixel Watches in [Firebase Test Lab](https://firebase.google.com/docs/test-lab)?** Yes, if it suits: nothing is bought or worn, and it shows real sleep. Not checked: run limit, price, whether audio can be read.
