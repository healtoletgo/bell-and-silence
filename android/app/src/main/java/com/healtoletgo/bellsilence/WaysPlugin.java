package com.healtoletgo.bellsilence;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android's side of the ways in (src/native-ways.ts). A link that reaches the app (a tag, a widget, a
 * shortcut, the tile, a voice, another app) goes to the page unread as `open { url }`, kept until the
 * page takes it. The page reads it (src/link.ts).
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
