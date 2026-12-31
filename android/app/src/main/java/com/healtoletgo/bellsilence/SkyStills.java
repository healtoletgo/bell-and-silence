package com.healtoletgo.bellsilence;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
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

/**
 * The wallpaper's pictures: one start of a web view, attached to no window, draws the stills for the
 * coming day (every 5 minutes for 6 hours, then every 15), and is destroyed. Kept as files named by
 * their time, for one scene at one size; only those missing are drawn.
 */
final class SkyStills {

    private static final long MIN = 60_000, NEAR = 6 * 60 * MIN, FAR = 24 * 60 * MIN;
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
    }

    private File folder(int w, int h) {
        return new File(context.getFilesDir(), "sky/" + SkyView.scene(context) + "-" + w + "x" + h);
    }

    /** The still for the time `now`, or null when none is near enough to be this hour's. */
    File at(int w, int h, long now) {
        long best = -1;
        for (long t : times(folder(w, h))) if (t <= now && t > best) best = t;
        return best < 0 || now - best > 20 * MIN ? null : new File(folder(w, h), best + ".webp");
    }

    private static List<Long> times(File folder) {
        List<Long> all = new ArrayList<>();
        String[] names = folder.list();
        if (names == null) return all;
        for (String n : names) if (n.matches("\\d+\\.webp")) all.add(Long.parseLong(n.substring(0, n.length() - 5)));
        return all;
    }

    /** Draw what is missing, when the stills do not reach far enough (or there are none). */
    void fill(int w, int h) {
        if (web != null || w <= 0 || h <= 0) return;
        long now = System.currentTimeMillis();
        File to = folder(w, h);
        long last = times(to).stream().mapToLong(Long::longValue).max().orElse(0);
        if (at(w, h, now) != null && last - now > FAR - 6 * 60 * MIN) return;
        if (!to.isDirectory() && !to.mkdirs()) {
            SkyView.problem(context, "draw the wallpaper", "could not make " + to, "");
            return;
        }
        forget(to, now);
        folder = to;
        wanted.clear();
        for (long t = now - now % (5 * MIN); t <= now + FAR; t += t - now < NEAR ? 5 * MIN : 15 * MIN) {
            if (!new File(to, t + ".webp").exists()) wanted.add(t);
        }
        count = 0;
        began = now;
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
            Log.i(SkyView.TAG, "sky: " + count + " stills in " + (System.currentTimeMillis() - began) + " ms, in " + folder);
            stop(null);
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
            try {
                byte[] bytes = Base64.decode(value.substring(comma + 1, value.length() - 1).replace("\\/", "/"), Base64.DEFAULT);
                // named apart: the picker's preview and the wallpaper itself may draw at once
                File part = new File(folder, t + "-" + System.identityHashCode(this) + ".part");
                try (FileOutputStream out = new FileOutputStream(part)) {
                    out.write(bytes);
                }
                if (!part.renameTo(new File(folder, t + ".webp"))) throw new IOException("could not name " + part);
            } catch (IOException | IllegalArgumentException e) {
                SkyView.problem(context, "draw the wallpaper", e);
                stop(null);
                return;
            }
            if (count++ == 0) drawn.run();
            next();
        });
    }

    /** Stills of other scenes and sizes, and of hours gone by. */
    private void forget(File keep, long now) {
        File[] folders = keep.getParentFile().listFiles();
        if (folders == null) return;
        for (File f : folders) {
            File[] files = f.listFiles();
            if (files == null) continue;
            for (File s : files) {
                String n = s.getName();
                // another start's half-written file is left to it for a minute
                if (n.endsWith(".part") && now - s.lastModified() < MIN) continue;
                boolean gone = !f.equals(keep) || !n.matches("\\d+\\.webp")
                    || Long.parseLong(n.substring(0, n.length() - 5)) < now - 20 * MIN;
                if (gone && !s.delete()) Log.w(SkyView.TAG, "Could not delete the old still " + s);
            }
            if (!f.equals(keep) && !f.delete()) Log.w(SkyView.TAG, "Could not delete the old folder " + f);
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
