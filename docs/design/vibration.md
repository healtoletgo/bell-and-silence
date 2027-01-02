# Vibration: a bell you can feel

## Decided after review (2026-12-31)

Where the design below says otherwise, this wins.

1. One account of what is playing: `playing` gains `strikes` (practice times), `quiet` and `picture`; a field left out is unchanged. `vibrate({ strike })` is for one strike now, by hand, and changes nothing that is to come. A separate query says what the motor can do.
2. Pause silences what is to come. An ending lets the last bell finish. The 0.35 s lead is counted.
3. Hand strikes are caught in src/bells/strike.ts, which every strike passes through.
4. **Vibration** is a slider in the player's Volumes, and hand strikes follow it (Shawn, 2027-01-01; until then a switch in Home's ⋯). Breath and heartbeat: later. Without amplitude control, one pulse.

**Recommendation.** One switch, **Vibration**, off until chosen. Each strike's feel is computed once, in the page, from the bell's own strike and decay, and both phones play that. One bridge call.

## What a person sees and does

- **Vibration** sits with the volume controls in the player. Turning it on strikes once through the motor, so the person knows at once what it does and whether it works.
- It then applies to every bell: in a practice, and struck by hand. It works with the bells' volume all the way down.
- It is kept on this phone and not synced.
- It is absent where there is nothing to shake (iPad, many tablets, desktop, web).
- Android: works with the screen off. iPhone: only with the screen on. The app already keeps an iPhone's screen awake while a practice plays; if the person locks it, bells sound and are not felt. No message at each lock; the support page says: "On iPhone you feel bells only while the screen is on."

## How a bell feels

The page already compiles a bell into modes, each with a frequency, amplitude and T60 (`Plan` in `src/engine`). A new pure function `feelOf(patch)` reduces that to:

```
{ points: [[seconds, strength 0..1], …]   // at most 16, the summed decay envelope
  sharp: 0..1 }                           // from mallet contact time and where the pitch energy lies
```

- A soft mallet on a low bowl: a round onset, a long falling hum. A hard strike on a small chime: a crisp tick, gone quickly.
- Force (the mallet's dB) scales strength.
- The tail is cut when it falls under a floor a motor can render, and at 6 s. Both numbers are tuned on phones.
- A new strike replaces the one still ringing: there is one motor.

## What the hardware does

| Phone | What plays |
|---|---|
| iPhone with Core Haptics | A transient (intensity, `sharp`) and a continuous event whose intensity follows `points`. The closest to a bell. |
| Android with amplitude control | `VibrationEffect.createWaveform` sampling `points`. Strength swells and dies; `sharp` is ignored. |
| Android without it (the cheap Galaxy A14 is the case in mind; ask the phone, don't assume the model) | Any non-zero strength is full. So one short pulse per strike, about 30 to 80 ms by force. No imitation of decay: chopped buzzing is worse than a tap. |
| No vibrator, iPad | No switch. |

Envelope effects and primitives can wait: more code paths.

## Screen off, silent mode, Do Not Disturb (Android)

A background vibration must be "attentional". Choose **`USAGE_ALARM`**. Notification and ringtone usage follow the notification and ring settings, so silent mode or a quiet sit would likely mute them. Alarm follows the person's alarm vibration setting and is normally let through Do Not Disturb. This is the reasoning, not a documented promise: test on stock Android and Samsung, with silent mode, Do Not Disturb, and battery saver.

The session's foreground service already holds a wake lock while playing, so it times the strikes itself.

## Permissions and refusals

- Android: `VIBRATE`, granted on install, no prompt.
- iPhone: none.
- The person may have vibration turned down or off in system settings. The app cannot reliably tell. The strike on turning the switch on is the check. Support page: "Felt nothing? Turn up vibration (Android: alarm vibration) in your phone's settings."

## Failures

| Case | Behaviour |
|---|---|
| `feelOf` cannot compile the bell | "Could not make the vibration for “Bowl”: …" with stack. The bell still sounds. |
| iPhone engine fails to start or restart | "Could not vibrate: …" once per practice; every occurrence in the log. |
| iPhone engine stopped (locked, call, idle) | Expected: a note with the reason; restarted before the next strike. |
| Android service refused (screen-off) | The existing message, "keep the practice playing with the screen off". |
| Malformed strikes across the bridge | Rejected, naming the field. |
| Strike found late (more than 0.5 s) | Skipped, with a note; never queued to fire in a burst. |

## Bridge (same on both phones)

```
vibrate({ strikes: [{ in: seconds, points, sharp }] }) → { motor: 'none' | 'pulse' | 'strength' }
```

It **replaces** everything still to come; `[]` stops. A hand strike is one strike with `in: 0`. An empty call at launch answers whether to show the switch.

Callers, all in the page: `playFrom` sends the stretch's bells (it already schedules exactly these), `endStretch` sends `[]` (pause, end, leave), `strike` sends one. The shell knows nothing of practices or bells.

`docs/android/features.html` instead puts "what is to come" on `playing`. A separate call also covers hand strikes, so there is one path; that page should be updated.

## Build order

1. `feelOf` and its tests; the switch; `vibrate` for hand strikes on both phones.
2. Practices with the screen on.
3. Android screen off, in `SessionService`.
4. Tune floor, cap and pulse lengths on phones.

## Testing

- Unit: `feelOf` (longer T60 gives a longer feel; harder mallet, higher `sharp`; at most 16 points; finite values). Fake bridge: pause sends `[]`, resume sends only what remains.
- Simulators: the iPhone simulator has no haptics, so it only shows the switch hidden; add a log line per strike. The Android emulator can show requested effects (`adb shell dumpsys vibrator_manager`), not feel.
- Real phones only: how it feels; A14 amplitude answer; screen off for an hour and drift from the sound; silent and Do Not Disturb; Samsung; whether the buzz on a table or cushion spoils the bell.

## Facts

Checked 2026-12-31: [Android haptics APIs](https://developer.android.com/develop/ui/views/haptics/haptics-apis) (amplitude control, envelope and primitive support, attentional-only background), [VibrationAttributes](https://developer.android.com/reference/android/os/VibrationAttributes), [preparing Core Haptics](https://developer.apple.com/documentation/corehaptics/preparing-your-app-to-play-haptics) (capability check, stop reasons, iPad has none). Not checked: Core Haptics' 30 s limit on continuous events, the effect of iOS's System Haptics setting, the A14's motor, alarm usage under Do Not Disturb.

## Language check

- Words: **Vibration** (one meaning: what the phone lets you feel; Android's and everyday English), **strike** (reused), `vibrate`. `feel` names the computed shape, in code only.
- Kinds: none. Feel is derived from a bell, never stored or edited, so every bell, built-in or yours, has one.
- Kernel: a second rendering of the same compiled bell, beside sound.
- Second paths: none for timing; the page's layout stays the only schedule. Two motors' renderers, one input.
- Holes: bells gain a felt form. Breath and heartbeat stay unfelt.

## Open decisions

1. Breath and heartbeat under the same switch? **Later, same switch**; bells first, as asked.
2. A second place for the switch outside the player? **No.** Someone who only strikes by hand finds it late; add to Home's ⋯ only if that is real.
3. Pulse or nothing on phones without amplitude control? **Pulse.**
