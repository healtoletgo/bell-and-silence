# The sky outside the app (Android)

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. The screensaver first. The wallpaper is tried as a prototype first: can a web view draw while attached to no window?
2. The wallpaper must not show an old hour: one start draws the coming hours' stills and the right one is shown; no web view starts as the person unlocks. The picker says it is a still picture.
3. No sky is drawn in Kotlin: what features.html, wear.md and DESIGN.md say of one is replaced by this.
4. Scene names come from the app's own catalog, never a list in Java. `seed` is fixed, so Space keeps its nebulae. The page's theme is set from the clock: 06:00 to 18:00, no location.

Design for 1.0. Built: the screen saver, and the wallpaper (DESIGN.md, "The sky outside the app", says
what differs). A web view in no window does draw, the WebGL nebulae too, on an emulator.

**Both are the app's own drawing code in a web view. The screensaver shows it moving. The wallpaper takes a still of it every five minutes and hands Android the picture.** No scene is ported, so the look cannot drift. iPhone allows neither.

This replaces, for the wallpaper, the native Kotlin sky proposed in `docs/android/features.html`.

## What a person sees

**Screensaver.** In Android's Settings, under Screen saver, "Bell & Silence". While the phone charges or sits in a dock ([DreamService](https://developer.android.com/reference/android/service/dreams/DreamService)): the scene, full screen, dimmed. No words, controls or sound. A touch ends it.

**Live wallpaper.** In the phone's wallpaper picker, "Bell & Silence", with "The app's scene, with the sun or moon where the hour puts it." The same scene, still.

**One setting, shared:** "Scene", with Hills (default), Mountains, Ocean, Space, Earth, the names the app already uses. It is reached from the system's own Settings button beside each. Nothing is added inside the app.

**The hour.** The sun is up 06:00 to 18:00 by the phone's clock, the moon the other half, in tonight's phase. No location. The app's Day or Night choice does not apply: outside, the clock decides.

## One sky page

`sky/index.html`, built with the site, draws one scene from `scene`, width, height and time. It calls `drawScene` with `Signals` for a session as long as the day, as `src/guide/stage.ts` already does for one still:

- `circle` = hours since 06:00, divided by 24
- `progress` = how far through that half (which also selects sun or moon)
- `moon` = `moonPhase(now)`
- no strikes, breath or words

That mapping is one function (`src/studio/outside.ts`). The page carries the app's stylesheet, since scenes read `--accent`.

The page's address says what to draw; the shell (`SkyView.java`) writes it.

| Parameter | Means | Left out |
|---|---|---|
| `scene` | the scene's id, as in `sky/scenes.json` | the first, the hills |
| `thing` | `screensaver` or `wallpaper`: what a failure says could not be drawn | `screensaver` |
| `fps` | frames a second, over 0 and at most 30 | 10 |
| `shift` | the picture wanders against burn-in | still |
| `at` | a time in ms: that one moment is drawn, and no more | the clock, moving |
| `stills` | nothing is drawn until asked, by `sky.still(ms)`, which returns the picture | it draws itself |
| `px`, `py` | the picture's size in the screen's pixels | the view's |

## Drawing the wallpaper

A web view works in a `DreamService`. A wallpaper has only a surface.

| Way | Look | Cost to run | Cost to keep | Verdict |
|---|---|---|---|---|
| Web view, still copied to the surface | The app's | One short start every 5 min while seen | Almost none | **Take** |
| Web view on a private virtual display ([DisplayManager](https://developer.android.com/reference/android/hardware/display/DisplayManager), no permission needed) | The app's, moving | A web view and compositor in memory all the time | Small | Keep for animation later |
| Port to Kotlin Canvas | Close, then drifts | Lowest | A second copy of about 2,000 lines and the star table | No |
| Port to OpenGL | Same drift | Low moving | Largest | No |
| Pre-rendered pictures or video | An approximation: hour, moon and screen size vary | Low | Large files, rebuilt on each change | No |

**How the still works.** A web view attached to no window loads the sky page, draws once, and returns the canvas as a PNG through a JavaScript interface. The wallpaper decodes it, paints it on its surface, keeps the bitmap (about 10 MB at 1080×2400) and destroys the web view.

**Unproven, so prototype first:** that an unattached web view in a service draws every scene, including the WebGL nebulae. If not, draw on a virtual display into an `ImageReader` and take one frame. The rest of the design is unchanged.

Five minutes moves the sun about 6 pixels on a phone. The water does not ripple.

## Battery, memory, stopping

**Wallpaper.** Draws only while visible: `onVisibilityChanged(false)` cancels the timer. On becoming visible it paints the kept bitmap at once, then redraws if it is over five minutes old. `onSurfaceDestroyed` releases everything. It also reports `onComputeColors` (Android 8.1+), so the phone's tints match.

**Screensaver.** `setScreenBright(false)`, `setFullscreen(true)`, `setInteractive(false)`. At most 30 frames a second, dropping frames rather than queueing them; measure and lower it. The picture shifts a few pixels every minute against burn-in. `onDreamingStopped` pauses the web view; `onDetachedFromWindow` destroys it. It runs only charging or docked.

## Failures and what they say

A screensaver or wallpaper has no toast. Each failure is shown where possible and recorded natively, then passed to the app's messages at the next launch through the existing `problem` event.

| Failure | On screen | In messages |
|---|---|---|
| Page fails to load or its script throws | "Bell & Silence couldn't draw this scene. Open the app to see why." on the dark background | "Couldn't draw the screensaver: <error and stack>" (or "wallpaper") |
| Web view process dies (`onRenderProcessGone`) | Screensaver ends; wallpaper keeps its last picture | "The system stopped drawing the screensaver." |
| No picture within 10 seconds | As the first row; with a last picture, keep it | "Drawing the wallpaper took over 10 seconds." |
| Web view missing or updating | As the first row | The system's error |
| Saved scene unknown | Hills | "No scene called “x”; showing Hills." |

The wallpaper retries at its next redraw, never in a loop.

## Native pieces and files

- **Shared:** `src/studio/outside.ts`, the sky page, `scripts/build.ts`; the scenes unchanged.
- **Android (`java/com/healtoletgo/bellsilence/`):** `SkyView.java` (the one web view set-up, assets served by `WebViewAssetLoader`, console and crash handling), `SkyDream.java`, `SkyWallpaper.java`, `SkyScene.java` (the one setting screen).
- **Manifest:** the dream service with `BIND_DREAM_SERVICE`; the wallpaper service with `BIND_WALLPAPER`; `android.software.live_wallpaper` not required. `res/xml/sky_dream.xml` and `sky_wallpaper.xml` name the setting screen and a preview picture.

To be drawn: a preview picture for each picker and the setting screen. Scenes come from the app, so a restyle reaches both.

Minimum Android is 8 (the app's `minSdk` 26); the same code serves 8 to 17.

## Build order

1. The sky page and `outside.ts`, checked in a browser beside the player.
2. Screensaver.
3. Setting screen.
4. Wallpaper spike: every scene drawn unattached, timed, on a real phone.
5. Wallpaper.

## Testing

**Emulator (API 26 and 37):** start the screensaver with `adb shell am start -n com.android.systemui/.Somnambulator`; pick the wallpaper; change the clock through dawn, noon, dusk, midnight; every scene, both orientations; `adb shell dumpsys meminfo`; confirm in the log that nothing draws when covered or with the screen off; break the page on purpose and read the message.

**Only a real phone:** battery over a night and a day; memory and speed on a small phone (Galaxy A14); the nebulae on its graphics chip; whether Samsung and others stop or restrict either; that the wallpaper returns after a restart; the colour beside the app's own.

## Language check

- **Words:** no new word on screen. "Scene" and the five names are the app's; "screen saver" and "wallpaper" are Android's.
- **Kinds:** none added. Outside, a scene is told a time of day in place of a practice's progress.
- **Kernel:** `drawScene(Signals)`, unchanged.
- **Second paths:** one drawing, one web view set-up, one setting, one clock-to-circle function. The sun's hours outside are fixed, while in the app a session spans its half of the circle: a stated difference.
- **Holes:** a person's own picture or video and the plain colour are not offered; no breath or bells outside.

## Open decisions

1. **Is a wallpaper that changes every five minutes, with still water, enough for 1.0?** Recommend yes; add motion only if it looks dead on a real phone.
2. **One scene for both, or one each?** Recommend one.
3. **The scene of the last practice instead of a setting?** Recommend no: the wallpaper would change for a reason nobody sees.
4. **Sunrise by location?** Recommend no: a permission for a small gain.
5. **Screensaver brightness?** Recommend dim; no setting.
