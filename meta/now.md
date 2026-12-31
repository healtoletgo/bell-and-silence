# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2026-12-31.

## In hand (2026-12-31)

- **About is a page of the app and messages are cards** with Close, a ring for their time, and on a failure Copy and Report (DESIGN.md, “About,
  inside the app”, “Messages”). Seen in Chrome and, for About and Copy, in the iPhone simulator; Report and the cards not yet on a phone.
- **Next:** a visual craftsmanship audit of the whole app by Vesper (`~/.claude/agents/vesper.md`), which changes nothing here.
- **Waits for Shawn:** sending Google Play's listing for review, and putting 577 in Play's closed test, which still has
  563 (0.4.0). The App Store draft has 577.
  Also his: Android's own backup (`allowBackup`) may copy practices and sessions to the person's Google account, which the privacy page doesn't say; Apple's
  reviewer notes are empty.
  Play's listing: its draft has the eight new phone pictures and the new description (`store/play/full.txt`), saved 2026-12-31.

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
- It has no watch, health record or share sheet for files, as the iPhone has.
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
