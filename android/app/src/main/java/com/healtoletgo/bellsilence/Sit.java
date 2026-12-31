package com.healtoletgo.bellsilence;

import android.content.Context;
import com.getcapacitor.JSObject;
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

    private Sit() {}

    static void playing(Context context, JSObject s) throws JSONException {
        if (s == null) {
            left();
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
    }

    static void left() {
        strikes = Collections.emptyList();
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
