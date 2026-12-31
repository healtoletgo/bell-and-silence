package com.healtoletgo.bellsilence;

import android.app.AlarmManager;
import android.app.AutomaticZenRule;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.notification.Condition;
import android.service.notification.ZenPolicy;
import android.util.Log;
import java.io.IOException;

/**
 * Do Not Disturb during a practice, by a rule of the app's own: media and alarms are let through,
 * calls and messages are as the person set them; only this rule ends afterwards. It is never on
 * without an alarm that lifts it if the app has died (QuietAlarm): the alarm is set first. Android
 * 10 and later.
 */
final class Quiet {

    private static final String TAG = "Quiet", NAME = "Bell & Silence", WHEN = "While a practice plays";
    private static final Uri CONDITION = Uri.parse("bellsilence://quiet");
    /** a pause holds it this long */
    static final long PAUSE_MS = 10 * 60_000;
    /** past a practice's end, before the alarm lifts it */
    static final long PAST_END_MS = 60_000;
    /** a practice with no end: the alarm is this far off, and set again well before */
    private static final long ENDLESS_MS = 3600_000, RENEW_MS = 1800_000;

    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final Object LATER = new Object();

    private Quiet() {}

    private static SharedPreferences kept(Context c) {
        return c.getSharedPreferences("quiet", Context.MODE_PRIVATE);
    }

    private static NotificationManager notifications(Context c) {
        return c.getSystemService(NotificationManager.class);
    }

    /** Access alone: 'unavailable', 'ask' (not asked yet), 'on', 'off'. */
    static String access(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return "unavailable";
        if (notifications(c).isNotificationPolicyAccessGranted()) return "on";
        return kept(c).getBoolean("asked", false) ? "off" : "ask";
    }

    static void asked(Context c) {
        kept(c).edit().putBoolean("asked", true).apply();
    }

    /** Hush until `ms` past now at the latest (-1: a practice with no end). Each Play and Resume calls it. */
    static void hold(Context context, long ms) {
        Context c = context.getApplicationContext();
        main.removeCallbacksAndMessages(LATER);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        // the page has said so to the person; here only for the log
        if (!notifications(c).isNotificationPolicyAccessGranted()) {
            Sit.note("turn on Do Not Disturb", "it is not allowed");
            return;
        }
        try {
            lift(c, ms < 0 ? ENDLESS_MS : ms);
            String id = rule(c);
            // off and on again: one the person turned off mid-practice comes back with Play or Resume
            set(c, id, false);
            set(c, id, true);
            kept(c).edit().putBoolean("held", true).apply();
            if (ms < 0) renew(c);
        } catch (IOException | RuntimeException e) {
            Sit.problem("turn on Do Not Disturb", e);
            release(c);
        }
    }

    private static void renew(Context c) {
        main.postAtTime(
            () -> {
                try {
                    lift(c, ENDLESS_MS);
                    renew(c);
                } catch (RuntimeException e) {
                    Sit.problem("keep Do Not Disturb on", e);
                    release(c);
                }
            },
            LATER,
            SystemClock.uptimeMillis() + RENEW_MS
        );
    }

    /** Paused: held for ten minutes more, so that calls are not missed for long. */
    static void pause(Context context) {
        Context c = context.getApplicationContext();
        main.removeCallbacksAndMessages(LATER);
        if (!kept(c).getBoolean("held", false)) return;
        try {
            lift(c, PAUSE_MS);
            main.postAtTime(() -> release(c), LATER, SystemClock.uptimeMillis() + PAUSE_MS);
        } catch (RuntimeException e) {
            Sit.problem("turn off Do Not Disturb later", e);
            release(c);
        }
    }

    /** The rule off, then its alarm gone; the alarm stays while the rule may still be on. */
    static void release(Context context) {
        Context c = context.getApplicationContext();
        main.removeCallbacksAndMessages(LATER);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return;
        String id = kept(c).getString("rule", null);
        if (kept(c).getBoolean("held", false) && id != null) {
            try {
                if (notifications(c).isNotificationPolicyAccessGranted()) {
                    if (notifications(c).getAutomaticZenRule(id) != null) set(c, id, false);
                } else if (notifications(c).getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL) {
                    // turned off in Settings, access takes the rule with it; taken otherwise, the rule can stay on
                    throw new IllegalStateException("the app is no longer allowed to turn it off");
                }
            } catch (RuntimeException e) {
                Sit.problem("turn off Do Not Disturb", e, "Swipe down from the top to turn it off.");
                return;
            }
        }
        kept(c).edit().putBoolean("held", false).apply();
        c.getSystemService(AlarmManager.class).cancel(alarm(c));
    }

    private static PendingIntent alarm(Context c) {
        return PendingIntent.getBroadcast(
            c,
            0,
            new Intent(c, QuietAlarm.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    /** The one alarm, moved to `ms` from now. Not exact, so it needs no permission. */
    private static void lift(Context c, long ms) {
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(
            AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + ms,
            alarm(c)
        );
        Log.i(TAG, "alarm lifts it in " + ms / 1000 + " s");
    }

    /** The app's rule, made if it is not there. */
    private static String rule(Context c) throws IOException {
        NotificationManager n = notifications(c);
        String id = kept(c).getString("rule", null);
        AutomaticZenRule there = id == null ? null : n.getAutomaticZenRule(id);
        if (there != null) {
            if (!there.isEnabled()) throw new IOException(
                "Bell & Silence is turned off in your phone's Do Not Disturb settings, so calls can come through"
            );
            return id;
        }
        if (id != null) Sit.note("find the Do Not Disturb rule", "it was deleted, so it is made again");
        ZenPolicy policy = new ZenPolicy.Builder().allowMedia(true).allowAlarms(true).build();
        ComponentName app = new ComponentName(c, MainActivity.class);
        AutomaticZenRule rule = null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            try {
                rule = new AutomaticZenRule.Builder(NAME, CONDITION)
                    .setConfigurationActivity(app)
                    .setZenPolicy(policy)
                    .setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
                    .setTriggerDescription(WHEN)
                    .build();
            } catch (NoSuchMethodError e) {
                // some phones say Android 15 and lack what it added (a Galaxy A14): the older rule serves
                Sit.note("make the Do Not Disturb rule the Android 15 way", "this phone has not got it, so it is made the older way");
            }
        }
        if (rule == null) rule = new AutomaticZenRule(NAME, null, app, CONDITION, policy, NotificationManager.INTERRUPTION_FILTER_PRIORITY, true);
        id = n.addAutomaticZenRule(rule);
        kept(c).edit().putString("rule", id).apply();
        return id;
    }

    private static void set(Context c, String id, boolean on) {
        int state = on ? Condition.STATE_TRUE : Condition.STATE_FALSE;
        Condition condition = null;
        // from Android 15, marked as the person's own doing: they pressed Play
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            try {
                condition = new Condition(CONDITION, WHEN, state, Condition.SOURCE_USER_ACTION);
            } catch (NoSuchMethodError e) {
                Log.w(TAG, "this phone cannot mark the change as the person's own", e);
            }
        }
        if (condition == null) condition = new Condition(CONDITION, WHEN, state);
        notifications(c).setAutomaticZenRuleState(id, condition);
        Log.i(TAG, on ? "on" : "off");
    }
}
