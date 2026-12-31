# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2026-12-31.

## In hand (2026-12-31)

- **About is a page of the app and messages are cards** with Close, a ring for their time, and on a failure Copy and Report (DESIGN.md, “About,
  inside the app”, “Messages”). Seen in Chrome and, for About and Copy, in the iPhone simulator; Report and the cards not yet on a phone.
- **Vesper's audit is done** (`docs/visual-audit/`: 41 findings; 29 of 75 messages unclear or wrong). None of it is fixed. Shawn asked for bolder:
  three directions for the whole look are being drawn in the worktree `bellandsilence-identity` (branch `identity`), for Shawn to choose from. The
  small visual fixes wait for that choice; the unclear messages don't depend on it.
- **Android's own features are designed, not built** (`docs/android/features.html`), with five decisions for Shawn. Test sync on Android 17 first.
- **The plan (Shawn, 2026-12-31): one 1.0 with everything, nothing public before it.** The new look; native sync on Android; Health on both phones, reading
  other apps' mindfulness too; Do Not Disturb; the scene on the lock screen; NFC; vibration; widgets and shortcuts; screensaver and wallpaper; Wear OS, from the
  simulator. Then a second full review, and both stores once. Android stays in testing until it has 12 testers.
- **Native sync on Android is built and tested** (branch `android-sync`, not merged; DESIGN.md, "On Android" under Devices): with a stand-in computer
  (`src/sync.ts` in Node) on the Android 17 emulator and the Galaxy A14 over real Wi-Fi (found by Bonjour, synced both ways, 45 MB both ways), and on
  the Android 16 emulator (advertised and browsed; one sync). Not yet: a join by scanning a real QR code, a real desktop app or iPhone as the other end,
  Android 17 on a real phone. Next: merge, then a build for testing.
- **Android build 583** (the share sheet for Export and WAV) is with Google's internal testers only.
- **Build 577 is everywhere** (2026-12-31): TestFlight, the App Store draft (with its reviewer notes), Google's internal test; sent to Google's review
  for the closed test, where 563 stays until it passes (Google says up to 7 days).
- **Waits for Shawn:** sending Google Play's listing for review: its draft has the eight new phone pictures and the new description
  (`store/play/full.txt`). Submitting to Apple.

- **Wear OS is built but for the upload** (branch `wear`; DESIGN.md, “Wear OS”): screens, ambient, strike with feel,
  Data Layer, Report, signed bundle by `package`. Tried on Wear OS 6 emulators (AVDs `Wear`, `WearLarge`) only; the phone's
  intake by a stand-in. **For Shawn:** join a watch and phone (needs his Google account on a phone emulator, or real
  devices); battery cost needs a wrist. `./gradlew assembleDebug` needs `npm run wrap android` first.

## The ways in and NFC (branch `ways`, 2026-12-31; not merged)

Built (DESIGN.md, “Ways in”): the link, the practices sent to the phones, long press, NFC writing, widget, tile, themed icon,
Siri, Control Center. Builds and `npm run check` pass. Tried on a Galaxy A14 (Android 15): a link from cold, again, another
while playing and paused, the tile's Pause and Resume, a link while locked (it plays behind the lock screen). On an
Android 16 emulator: long press, widget (add, choose, play, delete its practice), tile Play and Pause, ended and waiting
for Done, themed icon. Since Android 15 `am force-stop` stops widget taps until the app is opened: test with `am kill`.
**Untried: a written tag (needs a hand), the phone's own long press, widget and tile Play, anything on an iPhone but a
link's card in the simulator, and voice.** The widget's picker preview is only the icon.
Before release, on the App ID: Associated Domains, NFC Tag Reading, App Groups (`group.com.healtoletgo.bellsilence`, app
and Session extension), or a device build will not sign. The control needs the mark drawn as a symbol.

## Version 1.0.0 (2026-12-30)

Shawn decided: free everywhere, and 1.0 is the first release on both platforms. All 500 passages are lines from public-domain
translations, and Home's ⋯ has **About**, naming every source (DESIGN.md, “The sources”). The library is now seven practices (DESIGN.md, “Seven practices”): the build to submit is the one with them, 572, and
both stores' descriptions (`store/`) must be put in again, since the ones there name practices that are gone. A tap on a practice
opens **the practice page** (DESIGN.md), its editor behind Edit. Build 568 has 268 lines of
Bhikkhu Sujato's, who asks that his work not be used in AI-derived technologies; Shawn had them replaced, so don't submit it. The
closed test's 563 still holds the first, uncredited passages: its release is made by hand in Play Console.

## Next: Android, onto a phone and into Play's internal testing

Shawn asked to take this up again on 2026-12-29 and has an Android phone at hand. In order:

1. **Done on 2026-12-29:** the developer account (personal; phone and number verified), the app in Play
   Console, a testers' list, and the upload key (outside the repository, beside Apple's; Shawn is to back it up).
2. **To try a build by cable:** `npm run build`, `npm run wrap android`, `./gradlew assembleDebug` in `android/`,
   `adb install -r`. It is an app of its own, “B&S cable”, beside the one from Play.
3. **Play's internal testing works (2026-12-29).** Build 560 went up by hand; 561 went by `npm run release android`,
   which sends straight to the testers in under half a minute. Its key is a Google service account's,
   beside the others outside the repository; it may release to testing tracks only.
4. **Google published it to the closed test on 2026-12-29** (“Alpha”; Canada, Colombia, United States), hours after it was
   submitted: the store listing, Play's questions and build 563. The words, pictures and answers are in `store/play/`.
5. **The eight new phone pictures (`store/play/phone-*.png`) are saved in Play Console's draft (2026-12-31);** the public listing shows the seven old
   ones until it is sent for review. Apple's draft has its new ones. **The listing is changed by hand, in Play Console.** The release key's account is refused when it saves the listing, even with
   “Manage store presence”; its releases to internal testing work.
6. **The closed test needs 12 testers; its list has 1.** `npm run release android` sends to internal testing only.

**Before the public can have it:** a personal account made after 2023-11-13 needs a closed test with at
least 12 testers opted in for 14 days running, and then applies for production. Internal testing
does not need this. Google's pages:
[the phone check](https://support.google.com/googleplay/android-developer/answer/14316361),
[the testing rule](https://support.google.com/googleplay/android-developer/answer/14151465).

## What the Android app lacks

- **Playing with the screen off is built** (`SessionService.java`; DESIGN.md, “On Android”), measured for 40 s in
  forced deep sleep. Shawn has still to try a whole sit, off the charger.
- It has no watch or health record, as the iPhone has; it meets your other devices itself (on the branch `android-sync`).
- **The heartbeat was all but silent on the A14's speaker;** at full it could be heard. Phones now sound it 3.5 dB
  louder and start it at −4 dB, not −12 (a volume once moved is kept as it was). In build 561; Shawn is to judge it.
- Seen working on the phone: Back, the timer, the bars' colours, about 65 frames a second. The bells and breath
  sound fine to Shawn. Not judged: vibration, and a whole sit.

## iPhone: working, in TestFlight

- A build's number is the commit count.
- **The App Store draft is filled in, not submitted (2026-12-29):** words and pictures, from `store/apple/`. What is left is Shawn's
  and is listed in `store/apple/answers.md`: copyright holder, contact, age rating, privacy, content rights, and submitting it.
  Confirm on the iPhone first that the frozen sound is cured.
- `npm run release ios` builds, signs and uploads in about 3 minutes; Apple then takes from under a minute to 25.
- **The frozen sound (fixed in 22c9c9c, not yet confirmed on the phone).** In 555 no practice played: iOS
  called the sound running while its clock stood still. Closing and reopening the app cured it. The
  player now watches the clock (`src/bells/clock.ts`), makes the sound again once, then asks for a tap.
  The fix was tested only in Chrome with a clock held still. The trigger is not known; a paused
  picture-in-picture video was there. If a tap doesn't cure it, the next place to look is the audio
  session in `ios/App/App/AppDelegate.swift`, which never reactivates after an interruption.
- The larger icon (308ba50) waits for Shawn's eye.
- Up to build 557, Discard kept a practice once it had been saved (about 30 s): closing the player wrote it again. Fixed after.

## Waiting for Shawn's word

- Reading other apps' past meditations from Apple Health: declined for now.
- The practice rows' glyphs, the Time glyph, the sun and stars, and a sharper (3x) player canvas.

## Traps

- Driving the phone with `adb shell input`: check that the app is in front before every tap. Once it was
  not, and the taps went to the phone's Settings.
- `release` refuses uncommitted changes, so commit first. Any commit raises the build number.
- An upload Apple calls `AWAITING_UPLOAD` is a leftover, not a build on its way.
- `adb screenrecord` breaks up when the phone's screen goes off: record before and after it separately.
- `npm run ios` ends in an error here: `open -a Simulator` finds no application of that name. The apps are built, installed and
  launched by then.
- Never play the chimes aloud on the laptop: silent renders only.
- Android builds use Android Studio's Java when `JAVA_HOME` is unset. SDK platform 37 is installed.
- How releases and keys work: `DESIGN.md`, “Store releases”.
