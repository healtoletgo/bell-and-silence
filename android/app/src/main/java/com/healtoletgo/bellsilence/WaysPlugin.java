package com.healtoletgo.bellsilence;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.nfc.NfcAdapter;
import android.provider.Settings;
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
        // a list the widget and tile could not read is said here, where a person sees it
        try {
            Practices.read(getContext());
        } catch (IOException | JSONException e) {
            notifyListeners(
                "problem",
                new JSObject().put("doing", "read your practices for the widget").put("error", String.valueOf(e)),
                true
            );
        }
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
        PracticeWidget.redrawAll(getContext());
        PracticeTile.refresh();
        Shortcuts.update(getContext(), list);
    }

    // ---------- tags ----------
    private TagWriter writing;

    @PluginMethod
    public void nfc(PluginCall call) {
        NfcAdapter nfc = NfcAdapter.getDefaultAdapter(getContext());
        call.resolve(new JSObject().put("state", nfc == null ? "none" : nfc.isEnabled() ? "on" : "off"));
    }

    /** A dialog asks for the tag; it closes when the tag is written, refused, or Cancel is pressed. */
    @PluginMethod
    public void writeTag(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("writeTag: no url", "internal");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (writing != null) writing.cancel();
            writing = new TagWriter(getActivity(), url, call);
            writing.start();
        });
    }

    @PluginMethod
    public void nfcSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_NFC_SETTINGS));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("this phone has no NFC settings to open", e);
        }
    }

    @Override
    protected void handleOnPause() {
        // a tag can't be written from behind: the wait ends
        if (writing != null) writing.cancel();
    }

    private void take(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        // Android 16 on sends a tag's link as VIEW; before it, as NDEF_DISCOVERED
        if (!Intent.ACTION_VIEW.equals(action) && !"android.nfc.action.NDEF_DISCOVERED".equals(action)) return;
        Uri link = intent.getData();
        if (link == null || !"https".equals(link.getScheme())) {
            String why = link == null ? "it has no address" : "it is not an https address";
            JSObject said = new JSObject().put("doing", "open a link").put("error", why).put("quiet", true);
            notifyListeners("problem", said, true);
            return;
        }
        notifyListeners("open", new JSObject().put("url", link.toString()), true);
    }
}
