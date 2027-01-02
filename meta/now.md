# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2027-01-02.

## In hand (2027-01-01)

- **The plan (Shawn): one 1.0 with everything, nothing public before it.** Finished pieces go to TestFlight and Google's testers. Then both stores
  once, each with Shawn's own yes. Android stays in testing until it has 12 testers for 14 days.
- **Everything planned is built and on `main`:** the Sky look; native sync on Android; Health on both phones; Do Not Disturb; the lock screen's picture;
  links, NFC, widget, tile, shortcuts, Siri; vibration; the Android screensaver and wallpaper; Wear OS. DESIGN.md and `docs/design/` say how each works.
- **Reviewed:** Vesper's second audit (`review/audit/`) is mended but for its M11 and Y5. Orin's findings on Wear OS and the sky, and Riven's on the
  app, are mended. Riven: testers yes, on conditions; the public not yet.
- **Updating build 597 (what testers have) with data in it lost nothing,** on an Android emulator (release build) and an iPhone simulator: exports
  before and after are the same. Not yet done on real phones.
- **A review with fresh eyes, 2027-01-02** (`review/fresh/`, build 835): 37 findings, seven of them choices that wait for Shawn. Nothing in it is mended yet.
  First: Space starts a sit over (`player.ts`, the page beneath stays live), one draft for every new practice (`edit.ts` `openNew`), cut names in Session.
- **`src/review.json` is the page Shawn reviews from** (`/review/`): keep it true with each piece.

- **Live on the site (2027-01-01): Time at five distances** (All, Year, Month, Day, Session; `review/day/` is the drawing). Not yet tried on a real phone.
  A note on a session is saved at each pause in writing; a reload within half a second of the last letter loses only what came after the last pause.
- **TestFlight and Google's internal testers were sent 819** (2027-01-01): joining, on top of 793's new look and safe store. The closed test still has 577.
  From 821 on: a refused camera is said by Scan, with Open Settings (Shawn's iPhone refused it without asking: iOS asks once). That button was not pressed on an iPhone.
  Release one platform at a time: side by side, the second can see the first's half-written files and refuse.
- **Live (2027-01-01): the new look** (`review/look/`): one header, a sky at half speed behind pages of words, List 2 on a paler ground, Sync, + and About laid
  out anew. An opened page's title takes the focus. Not tried on a real phone: the sky under a finger, the swipe back.
- **Shawn, 2027-01-01, then left: "I accept all recommendations. Please proceed without me."**
- **Joining is out (2027-01-01):** Shawn approved `docs/design/privacy-words.md`, now in `src/privacy.html`; `nearby` is merged. It does not join older
  versions, so every device needs the new build. NEVER TRIED BETWEEN REAL PHONES on real Wi-Fi: that is Shawn's next look.
- **Add ends with bell.healtoletgo.com/app** (Shawn asked for the stores' links there). Neither store lists the app yet. WHEN THEY DO: put both stores'
  links on `src/app.html`; Add and Home already lead there.
- **The device's own volume at zero is said in the player** (Shawn, 2027-01-01; phone and tablet apps): gold crossed speaker, "· volume is off" under Pause. No slider for it.
  Tried on an Android emulator. NOT on an iPhone: does it know the volume before the first Play, and after a change made behind another app?
- **The volume hint is live** (`src/volume-hint.ts`): iPhones only, drawn beside Volume Up from Apple's drawings. Not seen on a real phone.
- **The warm-up is live** (`src/studio/warm-up.ts`; DESIGN.md, Warm-up): the watch's own player has none yet. Both lock screens were changed for it and not seen.
- **Output is live** (`src/output.ts`; DESIGN.md, Output): tried on an Android emulator and in the Mac app. NOT on an iPhone: its list is opened by pressing the button inside
  Apple's AVRoutePickerView. For Shawn: browsers (they would have to ask for the microphone); whether a practice pauses when headphones go away.
- **Vibration is a slider in Volumes, and Volumes are on the practice page too** (Shawn, 2027-01-01; `studio/volumes.ts`), with samples while nothing plays. With them: ∞ drawn as two
  hours that go on, the editor's notes opening when written in, land under Home's end. Vibration's strength was not felt on a real phone yet.
- **Messages (toasts)** are built as the fourth design (DESIGN.md, "Messages"), with Resume on a practice's page. Not tried on a real phone or with a screen reader. Shawn has not said whether failures should offer a Retry.
- **Orin's review of all the code is being mended, a step at a time.** Live: shared sounds, no silent bell, no idle frame loop, one wake lock, minified page, the
  watch's sessions kept until they arrive, the native code under the no-silent-catch test.
  Live too: two tabs merge, newer and damaged stores are never written over, Import says what it left out.
  Left: a place to save the copy of a damaged store after a reload, the editor preview's empty catch, unused exports (knip), `native.ts` reaching into
  `studio/`, smaller doubles (the WAV writer, `isTombstone` four times, the ripple loop). Four questions for Shawn are on `/review/`, under Next.
- **One code for one thing** (Shawn: "let's go"): done but for the underlined words (one `word()`, in `src/studio/sync-parts.ts`), the last hand-made icon buttons, and raw colours and sizes.
- To be shown moving first: Play as Pause's disc, and the practice's sky passing into the player.
- **To publish:** commit, then run the full check, push to `main`, and wait for the Pages workflow: a push whose lint fails is refused by the site's own check, so look at it.
- **Library lengths (2027-01-01):** 5 minutes (Breathe), 12 (the rest), or hours. The store pictures and the site's device pictures still show the old
  ones: for the remake at the end.
- **Device names:** Android, Mac and Windows say the name their owner gave. An iPhone or iPad says only "iPhone" or "iPad" until Apple grants the entitlement
  `com.apple.developer.device-information.user-assigned-device-name`, which Shawn must ask for with pictures of the feature. The app's code needs no change then.
  Decided: design as if it is granted, ask when the screens are built. Every device's name can also be changed in the app, by a pencil on Sync, whatever the system says.

**Waits for Shawn**

- Nothing for Android's Health form: it was sent for Google's review on 2027-01-01 (up to 7 days). `npm run release android` works
  again since. When a new permission makes Google refuse: a draft by the API, published by hand in Play Console, then the form appears.
- 12 people who accept the closed test's invitation: none has yet.
- Apple's form for device names, sent by Shawn, with pictures of the joining screens.

**Before the public**

- On real phones: the update over 597 with data; the Play build once on the Galaxy; an NFC tag; the wallpaper set; iPhone vibration, Health, widget, Siri.
- A real watch joined to a phone, or the listing says it was not tried (`docs/design/wear.md`). The `wear:qa` upload is untried.
- New store pictures and descriptions, once, at the end. Don't submit the App Store draft that holds 577.

**Later:** a web link starts sound at once (accept, or ask first); `Native.file` on Android takes bad base64 without a word; the widget's drawn
scenes; sync in the background.

**Traps:** `./gradlew assembleDebug` needs `npm run wrap android` first. Since Android 15 `am force-stop` stops widget taps until the app is opened:
test with `am kill`. In a worktree `android/capacitor.settings.gradle` changes only its path: don't commit it. The build number is the count of commits.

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
