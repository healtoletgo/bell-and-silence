package com.healtoletgo.bellsilence;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android's side of the boundary (src/native.ts), as far as Android has one: the session as it
 * changes comes in (`playing`), and goes to SessionService, which keeps it heard with the screen off
 * and shows it; back goes `press { to }`, Pause or Resume pressed there, which the page decides on,
 * and `problem { doing, error }`, a failure no call waits for.
 */
@CapacitorPlugin(name = "Native")
public class NativePlugin extends Plugin {

    @Override
    public void load() {
        SessionService.listener = new SessionService.Listener() {
            @Override
            public void press(String to) {
                // kept until the page takes it
                notifyListeners("press", new JSObject().put("to", to), true);
            }

            @Override
            public void problem(String doing, Exception e) {
                notifyListeners("problem", new JSObject().put("doing", doing).put("error", String.valueOf(e)), true);
            }
        };
    }

    @PluginMethod
    public void playing(PluginCall call) {
        JSObject s = call.getObject("state");
        getActivity().runOnUiThread(() -> {
            try {
                if (s == null) SessionService.leave(getContext());
                else SessionService.show(getContext(), SessionService.Session.of(s));
                call.resolve();
            } catch (Exception e) {
                call.reject(String.valueOf(e), e);
            }
        });
    }

    /** The page is going (the app swiped away): nothing plays any more. */
    @Override
    protected void handleOnDestroy() {
        SessionService.leave(getContext());
        SessionService.listener = null;
    }
}
