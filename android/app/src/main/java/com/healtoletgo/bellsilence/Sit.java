package com.healtoletgo.bellsilence;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * What `playing` says beside the session (src/native.ts, NowPlaying): the bells to be felt, whether
 * the phone is to be hushed, the lock screen's picture. A field left out is unchanged; no state at
 * all (the session left) forgets them. The page decides; this only does what it says.
 */
final class Sit {

    /** One bell's strike: when (seconds into the practice), and how it feels (src/bells/feel.ts). */
    static final class Strike {

        final double t;
        final double[][] points;
        final double sharp;

        Strike(double t, double[][] points, double sharp) {
            this.t = t;
            this.points = points;
            this.sharp = sharp;
        }
    }

    static List<Strike> strikes = Collections.emptyList();
    /** whether the phone is to be hushed while it plays */
    private static boolean quiet;
    /** the lock screen's picture; null: none */
    static Bitmap picture;
    private static final int PICTURE_BYTES = 512 * 1024;

    /** Where a failure no call waits for, and a note for the messages log, are told (SitPlugin). */
    interface Tell {
        void problem(String doing, Exception e);
        void note(String doing, String error);
    }

    static Tell tell;

    private Sit() {}

    static void problem(String doing, Exception e) {
        Log.e("Sit", doing, e);
        if (tell != null) tell.problem(doing, e);
    }

    static void note(String doing, String error) {
        Log.w("Sit", doing + ": " + error);
        if (tell != null) tell.note(doing, error);
    }

    static void playing(Context context, JSObject s) throws JSONException {
        if (s == null) {
            left(context);
            return;
        }
        if (s.has("strikes")) {
            JSONArray all = s.getJSONArray("strikes");
            List<Strike> read = new ArrayList<>(all.length());
            for (int i = 0; i < all.length(); i++) {
                String at = "strikes[" + i + "]";
                JSObject o = JSObject.fromJSONObject(all.getJSONObject(i));
                read.add(strike(at, number(o.opt("t"), at + ".t", 0, 1e7), o));
            }
            strikes = read;
        }
        if (s.has("picture")) picture(s.isNull("picture") ? null : s.getString("picture"));
        if (s.has("quiet")) quiet = s.getBoolean("quiet");
        String state = s.getString("state");
        hush(context, state, s);
        // a bell struck as the practice completes still sounds, and is still felt
        if ("playing".equals(state)) Felt.schedule(
            context,
            strikes,
            s.getDouble("at"),
            s.has("lead") ? number(s.opt("lead"), "lead", 0, 5) : 0
        );
        else if ("paused".equals(state)) Felt.silence(context);
    }

    static void left(Context context) {
        Felt.silence(context);
        strikes = Collections.emptyList();
        picture = null;
        quiet = false;
        Quiet.release(context);
    }

    private static void hush(Context context, String state, JSObject s) throws JSONException {
        if (!quiet || "complete".equals(state)) Quiet.release(context);
        else if ("paused".equals(state)) Quiet.pause(context);
        else {
            long ms = -1;
            if (!s.isNull("length")) {
                double left = s.getDouble("length") - s.getDouble("at") + (s.has("lead") ? s.getDouble("lead") : 0);
                ms = Math.round(Math.max(0, left) * 1000) + Quiet.PAST_END_MS;
            }
            Quiet.hold(context, ms);
        }
    }

    /** A JPEG in base64; one that is not is said, and there is no picture (never the one before). */
    private static void picture(String jpeg) {
        picture = null;
        if (jpeg == null) return;
        try {
            byte[] bytes = Base64.decode(jpeg, Base64.DEFAULT);
            if (bytes.length > PICTURE_BYTES) throw new IOException("the picture is " + bytes.length + " bytes; the most is " + PICTURE_BYTES);
            picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (picture == null) throw new IOException("the picture is not a JPEG that can be read");
        } catch (IOException | IllegalArgumentException e) {
            problem("show the lock screen picture", e);
        }
    }

    /** A strike's feel, checked: points in time order, strengths and sharpness 0..1. */
    static Strike strike(String at, double t, JSObject o) throws JSONException {
        JSONArray p = o.getJSONArray("points");
        if (p.length() < 1 || p.length() > 16) throw new JSONException(at + ".points has 1 to 16, not " + p.length());
        double[][] points = new double[p.length()][];
        double last = 0;
        for (int i = 0; i < p.length(); i++) {
            String here = at + ".points[" + i + "]";
            JSONArray pair = p.getJSONArray(i);
            last = number(pair.opt(0), here + " time", last, 30);
            points[i] = new double[] { last, number(pair.opt(1), here + " strength", 0, 1) };
        }
        return new Strike(t, points, number(o.opt("sharp"), at + ".sharp", 0, 1));
    }

    static double number(Object v, String name, double min, double max) throws JSONException {
        double x = v instanceof Number ? ((Number) v).doubleValue() : Double.NaN;
        if (!(x >= min && x <= max)) throw new JSONException(name + " is a number from " + min + " to " + max + ", not " + v);
        return x;
    }
}
