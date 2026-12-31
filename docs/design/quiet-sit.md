# A quiet sit (Android)

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. The page keeps the choice; the shell only does what `playing` says. `quiet: false` is sent for previews. `doNotDisturb({ ask })` reports access alone, in Health's words: unavailable, ask, on, off.
2. A pause holds it for ten minutes, not an hour (missed calls); Resume begins it again. One alarm, set again at each change (the expected end and a minute, or the pause and ten), lifts it if the app has died. It ships with the rule, never after.
3. The item, in Home's ⋯: **Do Not Disturb during practice**. When it could not be had: that calls can come through.
4. The lock screen shows the first scene only: a hidden page draws no more.

**Recommendation.** Two things. **Do Not Disturb** during a practice: one menu item, off until chosen, through the app's own rule. **The scene on the lock screen**: no control; the practice's own scene behind its name, hills in place of a personal photograph. Health Connect, listed beside these in `docs/android/features.html`, is not designed here.

## Do Not Disturb

### What a person sees and does

Home's ⋯ has **Do Not Disturb**, with a check when on. Android 10 and later; absent elsewhere.

First choosing, a dialog:

> While a practice plays, Bell & Silence turns on Do Not Disturb. Alarms still ring, and so does anyone you already let through. Android asks you to allow this on the next screen.

**Not now** · **Open Settings**. On return, allowed: the item is checked. Not allowed: "Do Not Disturb stays off. It wasn't allowed."

After that there is nothing to do:

| Moment | Phone |
|---|---|
| Play, Resume | Hushed |
| Pause | Stays hushed, for up to an hour |
| Complete, or left | Released |
| Do Not Disturb already on | Stays on afterwards: only our rule ends |
| Person turns it off mid-sit | Stays off until the next Play or Resume |

Hand strikes and previews don't hush.

### The rule

One `AutomaticZenRule` named "Bell & Silence", description "While a practice plays", priority filter. Its policy **allows media and alarms** and leaves calls and messages to the person's own settings. Without allowing media, a person's defaults could mute the bells. No screen dimming, greyscale or always-on changes. It shows in Android's settings, and its configuration screen is the app.

`SessionService` sets the rule's state from the state it already receives in `playing`. On Android 15 and later it marks the change as the person's action.

### Never left quiet

Off when the service stops; off at every launch unless playing; and a non-exact alarm (no permission) a minute after the expected end. A practice with no end renews it. Android does not say what happens to a rule when the app's process dies, so test it. A force stop cancels alarms too; then the next launch or the person's own swipe ends it.

### Permissions and failures

`ACCESS_NOTIFICATION_POLICY`, then Do Not Disturb access, granted only on Android's page (`ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS`). Health Connect aside, Google Play's forms should be re-read for this release.

| Case | Words |
|---|---|
| No such settings page (work or restricted phone) | "This phone doesn't let apps use Do Not Disturb." |
| Access withdrawn since | At Play: "Do Not Disturb isn't allowed any more, so this sit isn't quiet." with **Allow** |
| Rule switched off in Android's settings | "Bell & Silence is turned off in your phone's Do Not Disturb settings, so this sit isn't quiet." |
| Rule deleted there | Made again, with a note |
| Cannot turn on | "Could not turn on Do Not Disturb: …" with stack |
| Cannot turn off | "Do Not Disturb may still be on. Swipe down from the top to turn it off." with stack |

The practice plays in every case.

## The scene on the lock screen

### What a person sees

The player on the lock screen and in the quick panel shows the practice's scene (hills, ocean, stars) behind its name, with Pause or Resume as today. It changes when the practice changes scene. It is a still picture without words or controls.

- A person's own photograph is never sent: **hills** instead, in the theme the sit began in. Lock screens are seen by others.
- Darkness stays dark.
- Each phone maker draws the player its own way; some may crop, blur or tint.

### How

The page draws the scene once into a 512 × 512 JPEG; the service puts it in the media session's `METADATA_KEY_ALBUM_ART` (Android's current guide lists the `…_URI` key, so test the bitmap on Android 13 to 17). Nothing to grant.

Failures: "Could not draw the lock screen picture: …" or "Could not show…", with stack; the player stands without a picture, never with the previous scene's. A picture that isn't a decodable JPEG, or is over 512 KB, is rejected by name.

## Bridge (same shape on both phones)

```
doNotDisturb({ on?: boolean, ask?: boolean }) → { state: 'unavailable' | 'off' | 'on' | 'blocked' }
picture({ jpeg: string | null })             → { shown: boolean }
```

`on` records the choice (kept by the shell, which must act with the page busy); `ask` may open Android's page and resolves on return; `blocked` means chosen but not allowed. No `on` only reads. iPhone answers `unavailable` and `shown: false`: it has no such permission for apps, and its Live Activity is separate. Failures no call waits for use the existing `problem { doing, error }`.

`picture` is its own call, not a field of `playing` as the earlier page has it: `playing` is sent at every pause, and the picture changes only with the scene.

## Build order

1. Lock screen picture (no permission, small).
2. Menu item, access, rule on and off.
3. The safety offs and the failure words.

## Testing

- Unit: the page sends hills for a photo; asks again only on change.
- Emulator (Android 10, 15, 17 images): access flow, rule in settings, `adb shell dumpsys notification` for state, a test notification during a sit, `adb shell am kill` and force stop mid-sit, lock screen picture.
- iPhone simulator: the item is absent; calls answer as above.
- Real phones only: a real call, repeat callers and alarms; bells still audible; a whole sit off the charger; Samsung's own Do Not Disturb (Modes) and lock screen.

## Facts

Checked 2026-12-31: [NotificationManager](https://developer.android.com/reference/android/app/NotificationManager) (access, rules, rule state, apps targeting 15 cannot set the global filter), [AutomaticZenRule.Builder](https://developer.android.com/reference/android/app/AutomaticZenRule.Builder) (needs a configuration activity or provider; device effects), [media controls](https://developer.android.com/media/implement/surfaces/mobile). Not checked: rule behaviour on process death, user-disabled rules, artwork on Samsung.

## Language check

- Words: **Do Not Disturb** (Android's own, so no "quiet mode"; "hush" already means ending a sound), **scene** (reused), bridge `doNotDisturb`, `picture`.
- Kinds: none. The rule is Android's; the app keeps one yes-or-no.
- Kernel: both follow `playing` and the scene events already laid out.
- Second paths: "is a practice playing" is decided only by the page's `playing`. The lock picture is the page's own drawing, not a second renderer.
- Holes: Android gains quiet and a picture. iPhone has neither here.

## Open decisions

1. Off until chosen? **Yes**; a hushed phone should not surprise.
2. Stay hushed through Pause? **Yes, one hour at most.**
3. A switch to allow one's own photo on the lock screen? **No.**
4. A practice whose scene is Darkness: dark or hills? **Dark**, as chosen.
