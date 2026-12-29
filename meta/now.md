# Where Bell & Silence stands

The handoff for whoever works here next: one file, kept true as the work goes on. This repository is
public, so no keys and nothing private. Last written 2026-12-29, at 308ba50.

## Next: Android, onto a phone and into Play's internal testing

Shawn asked to take this up again on 2026-12-29 and has an Android phone at hand. In order:

1. **Ask Shawn what Play Console's home page shows.** How far the developer account got is not
   recorded anywhere here. Google asks a new personal account to prove it has a real Android phone:
   open the task on the home page, scan its QR code, install the Play Console app, sign in as the
   account's owner, tap Verify. The phone must run Android 10 or newer and not be rooted.
2. **Try the app on the phone by cable,** which needs no account. On the phone: Developer options,
   USB debugging, then accept this Mac. `~/Library/Android/sdk/platform-tools/adb devices` must list
   it (on 2026-12-29 it listed none). The app needs Android 8 (API 26) or newer.
3. **Make the upload keystore,** outside the repository. Shawn must have a backup of it and its password.
4. **Create the app in Play Console,** package `com.healtoletgo.bellsilence`. This and the agreements are Shawn's to do.
5. **Make a Google Cloud service account** and its JSON key, turn on the Google Play Developer API,
   and invite the account in Play Console with release rights for this app.
6. **Fill the `google` part of `~/.config/healtoletgo/stores.json`.** Only `keyAlias` is filled. Empty:
   `serviceAccountFile`, `keystoreFile`, `keystorePassword`, `keyPassword`. `scripts/stores.ts` says what each is.
7. **`npm run package android`,** then **`npm run release android`** (to the internal track). Neither
   has been run with real keys. Until the app is first published, the release is a draft that Shawn
   rolls out by hand in Play Console. Google may want the first bundle uploaded by hand too: check.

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
- Sound, vibration, Back and the look have not been judged on a real Android phone.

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

## Waiting for Shawn's word

- Reading other apps' past meditations from Apple Health: declined for now.
- The practice rows' glyphs, the Time glyph, the sun and stars, and a sharper (3x) player canvas.
- The App Store listing and screenshots.

## Traps

- `release` refuses uncommitted changes, so commit first. Any commit raises the build number.
- An upload Apple calls `AWAITING_UPLOAD` is a leftover, not a build on its way.
- Never play the chimes aloud on the laptop: silent renders only.
- Android builds use Android Studio's Java when `JAVA_HOME` is unset. SDK platform 37 is installed.
- How releases and keys work: `DESIGN.md`, “Store releases”.
