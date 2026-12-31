package com.healtoletgo.bellsilence;

import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.webkit.WebView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;

/**
 * The wallpaper's pictures: one start of a web view, attached to no window, draws the stills for the
 * coming day (SkyTimes.plan) and is destroyed. Kept as files named by their time, in a folder for one
 * scene, size, time zone and install of the app; only those missing are drawn, and old ones go once
 * the new day is whole. In battery saver nothing is drawn, but one still
 * where there is none. They are kept out of backups.
 */
final class SkyStills {

    private static final long MIN = SkyTimes.MIN, HOUR = SkyTimes.HOUR;
    private final Context context;
    private final Runnable drawn;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final ArrayDeque<Long> wanted = new ArrayDeque<>();
    private final Runnable late = () -> stop("took over 10 seconds");
    private WebView web;
    private File folder;
    private int count;
    private long began;

    /** `drawn` runs after the first still of a start, and after the last. */
    SkyStills(Context context, Runnable drawn) {
        this.context = context;
        this.drawn = drawn;
        dropBackedUp(context);
    }

    /** An earlier build kept the stills where they are backed up: they go (and are drawn again). */
    static void dropBackedUp(Context c) {
        File old = new File(c.getFilesDir(), "sky/");
        if (old.exists()) delete(old);
    }

    private static void delete(File f) {
        File[] in = f.listFiles();
        if (in != null) for (File one : in) delete(one);
        if (!f.delete()) Log.w(SkyView.TAG, "Could not delete the old still " + f);
    }

    /** What the folder's stills are of: they are another's when any of it differs. */
    private String scene() {
        return SkyView.scene(context) + "-";
    }

    private String era() {
        long installed = 0;
        try {
            installed = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).lastUpdateTime;
        } catch (PackageManager.NameNotFoundException e) {
            SkyView.problem(context, "draw the wallpaper", e);
        }
        return "-" + TimeZone.getDefault().getID().replace('/', '_') + "-" + installed;
    }

    private File folder(int w, int h) {
        // not backed up: tens of megabytes, drawn again from nothing
        return new File(context.getNoBackupFilesDir(), "sky/" + scene() + w + "x" + h + era());
    }

    /** The still to show at `now` at this size, or null when there is none at all. */
    File at(int w, int h, long now) {
        File from = folder(w, h);
        long t = SkyTimes.pick(times(from), now, TimeZone.getDefault());
        return t < 0 ? null : new File(from, t + ".webp");
    }

    private static List<Long> times(File folder) {
        List<Long> all = new ArrayList<>();
        String[] names = folder.list();
        if (names == null) return all;
        for (String n : names) if (n.matches("\\d+\\.webp")) all.add(Long.parseLong(n.substring(0, n.length() - 5)));
        return all;
    }

    /** Draw what is missing, when less than half a day is kept ahead. */
    void fill(int w, int h) {
        if (web != null || w <= 0 || h <= 0) return;
        boolean saver = context.getSystemService(PowerManager.class).isPowerSaveMode();
        // in battery saver only a wallpaper with nothing to show is drawn for: one still, of this hour
        if (saver && (at(w, h, 0) != null || at(h, w, 0) != null)) return;
        long now = System.currentTimeMillis();
        File to = folder(w, h);
        List<Long> kept = times(to);
        long last = kept.stream().mapToLong(Long::longValue).max().orElse(0);
        long shown = SkyTimes.pick(kept, now, TimeZone.getDefault());
        if (shown <= now && now - shown <= SkyTimes.FRESH && shown >= 0 && last - now > 12 * HOUR) return;
        if (!to.isDirectory() && !to.mkdirs()) {
            SkyView.problem(context, "draw the wallpaper", "could not make " + to, "");
            return;
        }
        folder = to;
        wanted.clear();
        for (long t : SkyTimes.plan(now, TimeZone.getDefault())) {
            if (!new File(to, t + ".webp").exists()) wanted.add(t);
            if (saver) break;
        }
        count = 0;
        began = SystemClock.elapsedRealtime();
        try {
            web = SkyView.make(context, "scene=" + SkyView.scene(context) + "&stills&px=" + w + "&py=" + h, "wallpaper", new SkyView.Watcher() {
                @Override
                public void ready() {
                    next();
                }

                @Override
                public void failed() {
                    stop(null);
                }

                @Override
                public void gone() {
                    stop(null);
                }
            });
        } catch (RuntimeException e) {
            SkyView.problem(context, "draw the wallpaper", e);
            return;
        }
        // no window gives it a size: it is given the screen's
        web.measure(
            View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        web.layout(0, 0, w, h);
        clock.postDelayed(late, 10_000);
    }

    private void next() {
        clock.removeCallbacks(late);
        if (web == null) return;
        Long t = wanted.poll();
        if (t == null) {
            Log.i(SkyView.TAG, "sky: " + count + " stills in " + (SystemClock.elapsedRealtime() - began) + " ms, in " + folder);
            stop(null);
            forget(folder, System.currentTimeMillis());
            drawn.run();
            return;
        }
        clock.postDelayed(late, 10_000);
        web.evaluateJavascript("sky.still(" + t + ")", (value) -> {
            if (web == null) return;
            // a JSON string: a data URL, whose only escapes would be of "/"
            int comma = value.indexOf(',');
            if (!value.startsWith("\"data:image/webp") || comma < 0) {
                stop("the page gave no picture");
                return;
            }
            // named apart: the picker's preview and the wallpaper itself may draw at once
            File part = new File(folder, t + "-" + System.identityHashCode(this) + ".part");
            try {
                byte[] bytes = Base64.decode(value.substring(comma + 1, value.length() - 1).replace("\\/", "/"), Base64.DEFAULT);
                try (FileOutputStream out = new FileOutputStream(part)) {
                    out.write(bytes);
                }
                if (!part.renameTo(new File(folder, t + ".webp"))) throw new IOException("could not name " + part);
            } catch (IOException | IllegalArgumentException e) {
                // a full phone, mostly: what is kept stays, and it is tried again at the next fill
                if (part.exists() && !part.delete()) Log.w(SkyView.TAG, "Could not delete " + part);
                SkyView.problem(context, "draw the wallpaper", e);
                stop(null);
                return;
            }
            if (count++ == 0) drawn.run();
            next();
        });
    }

    /** Once a day is whole: the hours gone by, and other scenes' and installs' stills (not the other way up). */
    private void forget(File keep, long now) {
        File[] folders = keep.getParentFile().listFiles();
        if (folders == null) return;
        for (File f : folders) {
            File[] files = f.listFiles();
            if (files == null) continue;
            boolean mine = f.getName().startsWith(scene()) && f.getName().endsWith(era());
            for (File s : files) {
                String n = s.getName();
                // another start's half-written file is left to it for a minute
                if (n.endsWith(".part") && now - s.lastModified() < MIN) continue;
                boolean gone = !mine || !n.matches("\\d+\\.webp")
                    || (f.equals(keep) && Long.parseLong(n.substring(0, n.length() - 5)) < now - SkyTimes.FRESH);
                if (gone && !s.delete()) Log.w(SkyView.TAG, "Could not delete the old still " + s);
            }
            String[] left = f.list();
            if (!mine && left != null && left.length == 0 && !f.delete()) Log.w(SkyView.TAG, "Could not delete the old folder " + f);
        }
    }

    /** The web view goes; `why` is a failure to say. It is tried again at the next fill, never in a loop. */
    void stop(String why) {
        clock.removeCallbacks(late);
        wanted.clear();
        if (web == null) return;
        if (why != null) SkyView.problem(context, "draw the wallpaper", why, "");
        web.destroy();
        web = null;
    }
}
