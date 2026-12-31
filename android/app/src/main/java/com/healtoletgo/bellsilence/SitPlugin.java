package com.healtoletgo.bellsilence;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Android's side of src/native-sit.ts: what the motor can do (`motor`), one strike now (`vibrate`);
 * back go `problem` and `note`. What is to come with a practice arrives with `playing` (Sit).
 */
@CapacitorPlugin(name = "Sit")
public class SitPlugin extends Plugin {

    @Override
    public void load() {
        Sit.tell = new Sit.Tell() {
            @Override
            public void problem(String doing, Exception e) {
                notifyListeners("problem", NativePlugin.problemOf(doing, e), true);
            }

            @Override
            public void note(String doing, String error) {
                notifyListeners("note", new JSObject().put("doing", doing).put("error", error), true);
            }
        };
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

    @Override
    protected void handleOnDestroy() {
        Sit.tell = null;
    }
}
