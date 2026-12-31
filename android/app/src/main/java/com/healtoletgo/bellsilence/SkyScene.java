package com.healtoletgo.bellsilence;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import java.io.IOException;
import java.util.List;
import org.json.JSONException;

/** The screen saver's one setting, reached from the system's Settings button: "Scene". */
public class SkyScene extends Activity {

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        AlertDialog.Builder dialog = new AlertDialog.Builder(this, R.style.SkyDialog).setTitle("Scene").setOnDismissListener((d) -> finish());
        try {
            List<String[]> scenes = SkyView.scenes(this);
            String[] names = scenes.stream().map((s) -> s[1]).toArray(String[]::new);
            String now = SkyView.scene(this);
            int at = -1;
            for (int i = 0; i < scenes.size(); i++) if (scenes.get(i)[0].equals(now)) at = i;
            dialog.setSingleChoiceItems(names, at, (d, which) -> {
                SkyView.prefs(this).edit().putString("scene", scenes.get(which)[0]).apply();
                d.dismiss();
            });
        } catch (IOException | JSONException e) {
            SkyView.problem(this, "list the scenes", e);
            dialog.setMessage("Could not list the scenes: " + e.getMessage());
        }
        dialog.show();
    }
}
