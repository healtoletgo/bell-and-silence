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
            VibrationEffect effect = v.hasAmplitudeControl() ? wave(s.points) : pulse(s.points);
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

    /** Without amplitude control, one short pulse, longer for a harder strike: chopped buzzing is worse than a tap. */
    private static VibrationEffect pulse(double[][] points) {
        return VibrationEffect.createOneShot(30 + Math.round(50 * points[0][1]), VibrationEffect.DEFAULT_AMPLITUDE);
    }

    /** The bell's decay, sampled every STEP_MS. */
    private static VibrationEffect wave(double[][] points) {
        int n = Math.max(1, (int) Math.ceil((points[points.length - 1][0] * 1000) / STEP_MS));
        long[] timings = new long[n];
        int[] amplitudes = new int[n];
        int k = 0;
        for (int i = 0; i < n; i++) {
            double t = ((i + 0.5) * STEP_MS) / 1000;
            while (k < points.length - 2 && points[k + 1][0] < t) k++;
            double[] a = points[k], b = points[Math.min(k + 1, points.length - 1)];
            double f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
            timings[i] = STEP_MS;
            amplitudes[i] = (int) Math.round(255 * (a[1] + (b[1] - a[1]) * f));
        }
        return VibrationEffect.createWaveform(timings, amplitudes, -1);
    }
}
