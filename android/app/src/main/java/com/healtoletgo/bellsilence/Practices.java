package com.healtoletgo.bellsilence;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The practices as the page last told them (src/link.ts, Listed), latest played first: what the
 * shortcuts, the widget and the tile show while the app is closed. The one reader of that list.
 */
final class Practices {

    static final class Practice {

        final String id;
        final String name;
        /** as the app writes it */
        final String duration;
        /** ms; 0: never */
        final long played;

        Practice(String id, String name, String duration, long played) {
            this.id = id;
            this.name = name;
            this.duration = duration;
            this.played = played;
        }
    }

    /** What Play means with nothing played yet. */
    private static final String SIT = "score:sit";

    private static AtomicFile file(Context c) {
        return new AtomicFile(new File(c.getFilesDir(), "practices.json"));
    }

    static List<Practice> parse(String json) throws JSONException {
        JSONArray a = new JSONArray(json);
        List<Practice> list = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.getJSONObject(i);
            list.add(new Practice(o.getString("id"), o.getString("name"), o.getString("duration"), o.optLong("played", 0)));
        }
        return list;
    }

    static void keep(Context c, String json) throws IOException {
        AtomicFile f = file(c);
        FileOutputStream out = f.startWrite();
        try {
            out.write(json.getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            f.failWrite(out);
            throw e;
        }
        f.finishWrite(out);
    }

    /** The list kept; null when the app has never told it (never opened). Unreadable: it throws. */
    static List<Practice> read(Context c) throws IOException, JSONException {
        AtomicFile f = file(c);
        if (!f.getBaseFile().exists()) return null;
        return parse(new String(f.readFully(), StandardCharsets.UTF_8));
    }

    /** The one played last, else Sit, else the first; null when there are none. */
    static Practice last(List<Practice> list) {
        if (list == null || list.isEmpty()) return null;
        // latest played first
        if (list.get(0).played > 0) return list.get(0);
        Practice sit = find(list, SIT);
        return sit != null ? sit : list.get(0);
    }

    static Practice find(List<Practice> list, String id) {
        if (list != null) for (Practice p : list) if (p.id.equals(id)) return p;
        return null;
    }

    /** A practice's link (src/link.ts, PLAY_LINK). */
    static String link(String id) {
        return "https://bell.healtoletgo.com/play/#" + Uri.encode(id, ":");
    }

    /** The app, opened by that link. */
    static Intent play(Context c, String id) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse(link(id)), c, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    }
}
