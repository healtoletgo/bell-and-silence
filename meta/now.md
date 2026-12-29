# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2026-12-29.

## Next: Android, onto a phone and into Play's internal testing

Shawn asked to take this up again on 2026-12-29 and has an Android phone at hand. In order:

1. **Done on 2026-12-29:** the developer account (personal; phone and number verified), the app in Play
   Console, a testers' list, and the upload key (outside the repository, beside Apple's; Shawn is to back it up).
2. **The app is on the phone by cable** (a Galaxy A14 5G, Android 15): `npm run build`, `npm run wrap android`,
   `./gradlew assembleDebug` in `android/`, then `adb install -r -d`. This test copy must probably be
   deleted before Play's copy can go on, and its sessions with it. Shawn has still to say how it sounds.
3. **The first bundle goes up by hand:** `npm run package android` writes `dist/android/app-release.aab`;
   Shawn puts it in Play Console, Internal testing, Create new release.
4. **For `npm run release android` after that:** a Google Cloud service account and its JSON key, the
   Google Play Developer API turned on, and the account invited in Play Console with release rights for
   this app. Its path is `google.serviceAccountFile` in `~/.config/healtoletgo/stores.json`, the only field
   still empty. Until the app is first published, a release sent this way is a draft that Shawn rolls out by hand.

**Before the public can have it:** a personal account made after 2023-11-13 needs a closed test with at
least 12 testers opted in for 14 days running, and then applies for production. Internal testing
does not need this. Google's pages:
[the phone check](https://support.google.com/googleplay/android-developer/answer/14316361),
[the testing rule](https://support.google.com/googleplay/android-developer/answer/14151465).

## What the Android app lacks

- **It does not keep playing with the screen off.** That needs a foreground service, and it is not
  built. For a meditation timer this matters most.
- The Android shell is `MainActivity.java` alone. It has none of the iPhone's own parts: no Lock Screen
  controls, watch, health record or share sheet for files.
- **The heartbeat was all but silent on the A14's speaker;** at full it could be heard. Phones now sound it 3.5 dB
  louder and start it at −4 dB, not −12 (a volume once moved is kept as it was). Not in build 560; Shawn is to judge it.
- Seen working on the phone: Back, the timer, the bars' colours, about 65 frames a second. The bells and breath
  sound fine to Shawn. Not judged: vibration, and a practice with the screen off.

## iPhone: working, in TestFlight

- **Build 557 (308ba50)** is processed and ready for the internal testers. A build's number is the commit count.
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
- The App Store listing and screenshots.

## Traps

- Driving the phone with `adb shell input`: check that the app is in front before every tap. Once it was
  not, and the taps went to the phone's Settings.
- `release` refuses uncommitted changes, so commit first. Any commit raises the build number.
- An upload Apple calls `AWAITING_UPLOAD` is a leftover, not a build on its way.
- Never play the chimes aloud on the laptop: silent renders only.
- Android builds use Android Studio's Java when `JAVA_HOME` is unset. SDK platform 37 is installed.
- How releases and keys work: `DESIGN.md`, “Store releases”.
