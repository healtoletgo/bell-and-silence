package com.healtoletgo.bellsilence;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import android.widget.RemoteViews;
import java.io.IOException;
import java.util.List;
import org.json.JSONException;

/** The small widget: one practice's name and duration; a touch anywhere plays it. */
public class PracticeWidget extends AppWidgetProvider {

    /** Which practice each widget shows, by its number. */
    static SharedPreferences chosen(Context c) {
        return c.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    static void redrawAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, PracticeWidget.class))) draw(c, m, id);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) draw(c, m, id);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor e = chosen(c).edit();
        for (int id : ids) e.remove(String.valueOf(id));
        e.apply();
    }

    static void draw(Context c, AppWidgetManager m, int widget) {
        String id = chosen(c).getString(String.valueOf(widget), null);
        String name, detail = "";
        Intent open = new Intent(c, MainActivity.class);
        boolean plays = false;
        try {
            List<Practices.Practice> list = Practices.read(c);
            Practices.Practice p = Practices.find(list, id);
            if (list == null) name = "Open Bell & Silence once";
            else if (p == null) {
                name = "Not in your practices";
                detail = "Touch and hold to choose another";
            } else {
                name = p.name;
                detail = p.duration;
                open = Practices.play(c, p.id);
                plays = true;
            }
        } catch (IOException | JSONException e) {
            // said in the app's messages too, when it next opens (WaysPlugin.load)
            Log.e("BellSilence", "Could not read the practices", e);
            name = "Can’t read your practices";
            detail = "Open Bell & Silence";
        }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_practice);
        v.setTextViewText(R.id.name, name);
        v.setTextViewText(R.id.detail, detail);
        v.setViewVisibility(R.id.play, plays ? android.view.View.VISIBLE : android.view.View.GONE);
        v.setOnClickPendingIntent(
            R.id.widget,
            PendingIntent.getActivity(c, widget, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );
        m.updateAppWidget(widget, v);
    }
}
