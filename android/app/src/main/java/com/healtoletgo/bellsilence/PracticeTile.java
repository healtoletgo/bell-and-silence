package com.healtoletgo.bellsilence;

import android.app.PendingIntent;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import android.util.Log;
import java.io.IOException;
import java.util.List;
import org.json.JSONException;

/**
 * The Quick Settings tile: Play over the last practice's name; while one is open, Pause or Resume,
 * which press it (SessionService) without opening the app.
 */
public class PracticeTile extends TileService {

    /** The tile while Android shows it: it is drawn again when the session or the list changes. */
    private static PracticeTile shown;

    /** On the main thread or a plugin's: the drawing is posted to the main one. */
    static void refresh() {
        new Handler(Looper.getMainLooper()).post(() -> {
            if (shown != null) shown.draw();
        });
    }

    /** The list, or null: none yet, or unreadable, and then Play still means Sit. */
    private List<Practices.Practice> listed() {
        try {
            return Practices.read(this);
        } catch (IOException | JSONException e) {
            // said in the app's messages when it next opens (WaysPlugin.load)
            Log.e("BellSilence", "Could not read the practices", e);
            return null;
        }
    }

    @Override
    public void onStartListening() {
        shown = this;
        draw();
    }

    @Override
    public void onStopListening() {
        shown = null;
    }

    private void draw() {
        Tile tile = getQsTile();
        if (tile == null) return;
        SessionService.Session s = SessionService.open();
        String word = s == null ? "Play" : s.is("playing") ? "Pause" : "Resume";
        String name;
        if (s != null) name = s.name;
        else {
            List<Practices.Practice> list = listed();
            Practices.Practice p = Practices.find(list, Practices.lastId(list));
            name = p != null ? p.name : "Sit";
        }
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_mark));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.setLabel(word);
            tile.setSubtitle(name);
        } else tile.setLabel(word + " " + name);
        tile.setState(s != null && s.is("playing") ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        SessionService.Session s = SessionService.open();
        if (s != null) {
            SessionService.press(s.is("playing") ? "paused" : "playing");
            return;
        }
        if (isLocked()) unlockAndRun(this::play);
        else play();
    }

    @SuppressWarnings("deprecation")
    private void play() {
        Intent open = Practices.play(this, Practices.lastId(listed()));
        if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(
            PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );
        else startActivityAndCollapse(open);
    }
}
