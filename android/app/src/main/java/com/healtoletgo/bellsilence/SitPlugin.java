package com.healtoletgo.bellsilence;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Android's side of src/native-sit.ts: what the motor can do (`motor`), one strike now (`vibrate`);
 * Do Not Disturb's access (`doNotDisturb`), back go `problem` and `note`. What is to come with a practice arrives with `playing` (Sit).
 */
@CapacitorPlugin(name = "Sit")
public class SitPlugin extends Plugin {

    @Override
    public void load() {
        Sit.tell = new Sit.Tell() {
            @Override
            public void problem(String doing, Exception e, String say) {
                JSObject p = NativePlugin.problemOf(doing, e);
                if (say != null) p.put("say", say);
                notifyListeners("problem", p, true);
            }

            @Override
            public void note(String doing, String error) {
                notifyListeners("note", new JSObject().put("doing", doing).put("error", error), true);
            }
        };
        // at every launch: off, unless a practice is playing
        if (!SessionService.running()) Quiet.release(getContext());
    }

    @PluginMethod
    public void motor(PluginCall call) {
        try {
            call.resolve(new JSObject().put("motor", Felt.motor(getContext())));
        } catch (RuntimeException e) {
            NativePlugin.refuse(call, String.valueOf(e), e);
        }
    }

    @PluginMethod
    public void vibrate(PluginCall call) {
        try {
            JSObject strike = call.getObject("strike");
            if (strike == null) throw new JSONException("vibrate needs a strike");
            Felt.play(getContext(), Sit.strike("strike", 0, strike));
            call.resolve();
        } catch (JSONException e) {
            NativePlugin.refuse(call, String.valueOf(e), e);
        }
    }

    /**
     * Access alone ('unavailable', 'ask', 'on', 'off'); with `ask`, the person is told what it does,
     * and Android's page for it opens; answered on their return.
     */
    @PluginMethod
    public void doNotDisturb(PluginCall call) {
        String state = Quiet.access(getContext());
        if (!Boolean.TRUE.equals(call.getBoolean("ask")) || "on".equals(state) || "unavailable".equals(state)) {
            answer(call, state);
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                new AlertDialog.Builder(getActivity(), R.style.SkyDialog)
                    .setMessage(
                        "While a practice plays, Bell & Silence turns on Do Not Disturb. Alarms still ring, and so does anyone you already let through. Android asks you to allow this on the next screen."
                    )
                    .setNegativeButton("Not now", (d, w) -> answer(call, state))
                    .setPositiveButton("Open Settings", (d, w) -> open(call))
                    .setOnCancelListener((d) -> answer(call, state))
                    .show();
            } catch (RuntimeException e) {
                NativePlugin.refuse(call, String.valueOf(e), e);
            }
        });
    }

    private void open(PluginCall call) {
        try {
            startActivityForResult(call, new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS), "allowed");
            Quiet.asked(getContext());
        } catch (ActivityNotFoundException e) {
            // a work or restricted phone
            Sit.note("open Do Not Disturb settings", String.valueOf(e));
            answer(call, "unavailable");
        }
    }

    @ActivityCallback
    private void allowed(PluginCall call, ActivityResult result) {
        if (call != null) answer(call, Quiet.access(getContext()));
    }

    private static void answer(PluginCall call, String state) {
        call.resolve(new JSObject().put("state", state));
    }

    @Override
    protected void handleOnDestroy() {
        Sit.tell = null;
    }
}
