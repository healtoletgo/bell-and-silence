package com.healtoletgo.bellsilence;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import java.io.IOException;
import java.util.List;
import org.json.JSONException;

/** Which practice a widget shows: the system's list, titled "Practice", asked on placing it. */
public class PracticeWidgetSetup extends Activity {

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        int widget = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setResult(RESULT_CANCELED);
        if (widget == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        AlertDialog.Builder dialog = new AlertDialog.Builder(this, R.style.SkyDialog).setTitle("Practice").setOnDismissListener((d) -> finish());
        List<Practices.Practice> list = null;
        String why = "Open Bell & Silence once";
        try {
            list = Practices.read(this);
        } catch (IOException | JSONException e) {
            Log.e("BellSilence", "Could not read the practices", e);
            why = "Could not read your practices: " + e.getMessage();
        }
        if (list == null || list.isEmpty()) {
            dialog.setMessage(why).setPositiveButton("Open Bell & Silence", (d, w) ->
                startActivity(new Intent(this, MainActivity.class))
            );
        } else {
            List<Practices.Practice> practices = list;
            String[] names = practices.stream().map((p) -> p.name).toArray(String[]::new);
            dialog.setItems(names, (d, which) -> {
                PracticeWidget.chosen(this).edit().putString(String.valueOf(widget), practices.get(which).id).apply();
                PracticeWidget.draw(this, AppWidgetManager.getInstance(this), widget);
                setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget));
            });
        }
        dialog.show();
    }
}
