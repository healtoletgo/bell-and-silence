package com.healtoletgo.bellsilence;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;
import java.util.Arrays;
import java.util.List;

/**
 * Bells through the motor. The strikes to come are timed here, so they go on with the screen off
 * while SessionService holds the phone awake; a new strike replaces the one still ringing, there
 * being one motor. Played as an alarm's vibration: that is heard in the background, in silent mode
 * and, normally, in Do Not Disturb.
 */
final class Felt {

    private static final String TAG = "Felt";
    /** a thread of its own: the app's main one, busy drawing as a practice starts, would hold a strike up */
    private static final Handler timer = timer();
    /** what marks the strikes to come, to drop them together */
    private static final Object PENDING = new Object();
    /** a strike found later than this is skipped, never fired in a burst */
    private static final long LATE_MS = 500;
    /** as src/bells/feel.ts STEP_MS */
    private static final int STEP_MS = 20;

    /** a failure was said for this practice: the rest only go to the log */
    private static volatile boolean said;

    private Felt() {}

    private static Handler timer() {
        HandlerThread t = new HandlerThread("felt", Process.THREAD_PRIORITY_AUDIO);
        t.start();
        return new Handler(t.getLooper());
    }

    private static Vibrator vibrator(Context c) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? c.getSystemService(VibratorManager.class).getDefaultVibrator()
            : c.getSystemService(Vibrator.class);
    }

    static String motor(Context c) {
        Vibrator v = vibrator(c);
        if (v == null || !v.hasVibrator()) return "none";
        return v.hasAmplitudeControl() ? "strength" : "pulse";
    }

    /** The strikes at or after `at` (seconds into the practice), `lead` seconds from now; they replace any to come. */
    static void schedule(Context context, List<Sit.Strike> strikes, double at, double lead) {
        Context c = context.getApplicationContext();
        timer.removeCallbacksAndMessages(PENDING);
        long now = SystemClock.elapsedRealtime();
        for (Sit.Strike s : strikes) {
            if (s.t < at - 0.001) continue;
            long delay = Math.round((s.t - at + lead) * 1000);
            timer.postAtTime(
                () -> {
                    long late = SystemClock.elapsedRealtime() - now - delay;
                    Log.i(TAG, "strike at " + s.t + " s of the practice, " + late + " ms late");
                    if (late > LATE_MS) Sit.note("vibrate for a bell", "it came " + late + " ms late, so it was skipped");
                    else play(c, s);
                },
                PENDING,
                SystemClock.uptimeMillis() + delay
            );
        }
    }

    /** Nothing more is felt: what is to come is dropped, and the motor stopped. */
    static void silence(Context c) {
        timer.removeCallbacksAndMessages(PENDING);
        try {
            Vibrator v = vibrator(c);
            if (v != null && v.hasVibrator()) v.cancel();
        } catch (RuntimeException e) {
            Sit.problem("stop the vibration", e);
        }
    }

    /** The practice is left. */
    static void left(Context c) {
        silence(c);
        said = false;
    }

    static void play(Context c, Sit.Strike s) {
        try {
            Vibrator v = vibrator(c);
            if (v == null || !v.hasVibrator()) return;
            VibrationEffect effect = v.hasAmplitudeControl()
                ? wave(s.wave)
                // chopped buzzing is worse than a tap
                : VibrationEffect.createOneShot(s.pulse, VibrationEffect.DEFAULT_AMPLITUDE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) v.vibrate(
                effect,
                VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM)
            );
            else v.vibrate(effect, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
        } catch (RuntimeException e) {
            if (said) Sit.note("vibrate", String.valueOf(e));
            else Sit.problem("vibrate", e);
            said = true;
        }
    }

    private static VibrationEffect wave(int[] wave) {
        long[] timings = new long[wave.length];
        Arrays.fill(timings, STEP_MS);
        return VibrationEffect.createWaveform(timings, wave, -1);
    }
}
