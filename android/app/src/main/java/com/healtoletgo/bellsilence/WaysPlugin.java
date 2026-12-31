package com.healtoletgo.bellsilence;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.List;
import org.json.JSONException;

/**
 * Android's side of the ways in (src/native-ways.ts). A link that reaches the app (a tag, a widget, a
 * shortcut, the tile, a voice, another app) goes to the page unread as `open { url }`, kept until the
 * page takes it. The page reads it (src/link.ts). `practices { json }` comes the other way: the list
 * the phone shows while the app is closed.
 */
@CapacitorPlugin(name = "Ways")
public class WaysPlugin extends Plugin {

    @Override
    public void load() {
        // the link the app was started by (MainActivity has taken away one already played)
        take(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        take(intent);
    }

    /** The practices as they are now: kept, and everything that shows them redrawn. */
    @PluginMethod
    public void practices(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("practices: no list", "internal");
            return;
        }
        try {
            List<Practices.Practice> list = Practices.parse(json);
            Practices.keep(getContext(), json);
            show(list);
            call.resolve();
        } catch (IOException | JSONException | RuntimeException e) {
            StringWriter trace = new StringWriter();
            e.printStackTrace(new PrintWriter(trace));
            call.reject(String.valueOf(e), "internal", e, new JSObject().put("trace", trace.toString()));
        }
    }

    private void show(List<Practices.Practice> list) {
        Shortcuts.update(getContext(), list);
    }

    private void take(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        // Android 16 on sends a tag's link as VIEW; before it, as NDEF_DISCOVERED
        if (!Intent.ACTION_VIEW.equals(action) && !"android.nfc.action.NDEF_DISCOVERED".equals(action)) return;
        Uri link = intent.getData();
        if (link == null || !"https".equals(link.getScheme())) return;
        notifyListeners("open", new JSObject().put("url", link.toString()), true);
    }
}
