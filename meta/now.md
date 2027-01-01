# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2027-01-01.

## In hand (2027-01-01)

- **The plan (Shawn): one 1.0 with everything, nothing public before it.** Finished pieces go to TestFlight and Google's testers. Then both stores
  once, each with Shawn's own yes. Android stays in testing until it has 12 testers for 14 days.
- **Everything planned is built and on `main`:** the Sky look; native sync on Android; Health on both phones; Do Not Disturb; the lock screen's picture;
  links, NFC, widget, tile, shortcuts, Siri; vibration; the Android screensaver and wallpaper; Wear OS. DESIGN.md and `docs/design/` say how each works.
- **Reviewed:** Vesper's second audit (`review/audit/`) is mended but for its M11 and Y5. Orin's findings on Wear OS and the sky, and Riven's on the
  app, are mended. Riven: testers yes, on conditions; the public not yet.
- **Updating build 597 (what testers have) with data in it lost nothing,** on an Android emulator (release build) and an iPhone simulator: exports
  before and after are the same. Not yet done on real phones.
- **`src/review.json` is the page Shawn reviews from** (`/review/`): keep it true with each piece.

- **Live on the site (2027-01-01): Time at five distances** (All, Year, Month, Day, Session; `review/day/` is the drawing). Not yet tried on a real phone.
  A note on a session is saved at each pause in writing; a reload within half a second of the last letter loses only what came after the last pause.
- **TestFlight and Google's internal testers both have 756**, with this Time and a mended address check in sync links. The closed test still has 577.
- **Live (2027-01-01): the new look** (`review/look/`): one header, a sky at half speed behind pages of words, List 2 on a paler ground, Sync, + and About laid
  out anew. An opened page's title takes the focus. Not tried on a real phone: the sky under a finger, the swipe back.
- **Shawn, 2027-01-01, then left: "I accept all recommendations. Please proceed without me."** Next: joining (`review/join/` and its ten recommendations), its
  screens being BUILT on branch `nearby`; then one code for one thing; then Orin's review of all the code. Still needs Shawn's own yes: the privacy page's
  words (NO NATIVE BUILD WITH JOINING goes out before it: release the look first, merge `nearby` after), Apple's form for device names, any store
  submission. To be shown moving first: Play as Pause's disc, and the practice's sky passing into the player. Recommendations 9 and 10 of `review/whole/` are not accepted yet.
- **Then, one code for one thing, a step at a time (Shawn, 2027-01-01: "let's go"):** dates and numbers in words (one form, "Dec 22"); renaming (blank always
  brings the default back); underlined words; pills over a scene; one stylesheet for Privacy, Support and Get the app, and one mark; hand-made icon buttons;
  the words of an empty search ("Nothing matches 'x'."); raw colours and sizes. Each with a test that keeps it one.
- **After this round (Shawn):** Orin reviews all the code: simple, normal, elegant, robust, fast; things done twice; swallowed errors; what can be deleted.
  The skill is `lean-and-loud`. Then the mends, a step at a time.
- **Library lengths (2027-01-01):** 5 minutes (Breathe), 12 (the rest), or hours. The store pictures and the site's device pictures still show the old
  ones: for the remake at the end.
- **Device names:** Android, Mac and Windows say the name their owner gave. An iPhone or iPad says only "iPhone" or "iPad" until Apple grants the entitlement
  `com.apple.developer.device-information.user-assigned-device-name`, which Shawn must ask for with pictures of the feature. The app's code needs no change then.
  Decided: design as if it is granted, ask when the screens are built. Every device's name can also be changed in the app, by a pencil on Sync, whatever the system says.
- **In design:** joining a device (`review/join/`): + holds Health, this Wi-Fi, and the code; websites scan too; every scan ends in "Join iPhone?".
  Disconnect, not Remove, everywhere. Decided: the device that shows the code asks Yes too, and nothing goes over before it; an older app is never joined.
- **Built on branch `nearby`, not merged or released:** the exchange and the joining screens (Add, the question, the website's camera, the
  pencil, Disconnect). Walked with two copies over a faked network in headless Chrome; no real phone, camera or network yet. Nothing of it
  goes out before the privacy page's words.

**Waits for Shawn**

- Nothing for Android's Health form: it was sent for Google's review on 2027-01-01 (up to 7 days). `npm run release android` works
  again since. When a new permission makes Google refuse: a draft by the API, published by hand in Play Console, then the form appears.
- 12 people who accept the closed test's invitation: none has yet.
- The privacy page's words: Wear OS (a draft is in `docs/design/wear.md`; its first paragraph says nothing goes to any server, which the Data Layer
  makes untrue), Android under Devices, and what an NFC tag is given. Don't publish them before a yes.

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
