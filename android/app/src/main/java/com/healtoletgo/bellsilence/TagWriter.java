package com.healtoletgo.bellsilence;

import android.app.Activity;
import android.app.AlertDialog;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * One wait for a tag, to write a link on it: the dialog, the reader, and how it ended, told to the
 * call once with a code (src/link.ts, tagRefusal). Its own record alone, so Android opens the link
 * as it opens any (no Android Application Record). The tag is not locked.
 */
final class TagWriter implements NfcAdapter.ReaderCallback {

    private final Activity activity;
    private final NfcAdapter nfc;
    private final NdefMessage message;
    private final PluginCall call;
    private AlertDialog dialog;
    private boolean ended;

    TagWriter(Activity activity, String url, PluginCall call) {
        this.activity = activity;
        this.nfc = NfcAdapter.getDefaultAdapter(activity);
        this.message = new NdefMessage(NdefRecord.createUri(url));
        this.call = call;
    }

    /** On the main thread. */
    void start() {
        if (nfc == null || !nfc.isEnabled()) {
            ended = true;
            call.reject("NFC is off or absent", "off");
            return;
        }
        dialog = new AlertDialog.Builder(activity, R.style.SkyDialog)
            .setMessage("Hold the back of your phone to the tag.")
            .setNegativeButton("Cancel", (d, which) -> cancel())
            .setOnCancelListener((d) -> cancel())
            .show();
        nfc.enableReaderMode(
            activity,
            this,
            NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V,
            null
        );
    }

    /** On the main thread. */
    void cancel() {
        end(() -> call.reject("declined", "declined"));
    }

    /** On the main thread: the wait is over, and the call told once. */
    private void end(Runnable tell) {
        if (ended) return;
        ended = true;
        nfc.disableReaderMode(activity);
        dialog.dismiss();
        tell.run();
    }

    private static JSObject trace(Exception e) {
        StringWriter out = new StringWriter();
        e.printStackTrace(new PrintWriter(out));
        return new JSObject().put("trace", out.toString());
    }

    /** On the NFC thread. */
    @Override
    public void onTagDiscovered(Tag tag) {
        Runnable told;
        try {
            told = write(tag);
        } catch (TagLostException e) {
            told = () -> call.reject("the tag was lost", "moved", e);
        } catch (IOException e) {
            String why = e.getMessage() == null ? String.valueOf(e) : e.getMessage();
            told = () -> call.reject(why, null, e, trace(e));
        } catch (Exception e) {
            told = () -> call.reject(String.valueOf(e), "internal", e, trace(e));
        }
        Runnable then = told;
        activity.runOnUiThread(() -> end(then));
    }

    private Runnable write(Tag tag) throws Exception {
        int needs = message.toByteArray().length;
        Ndef ndef = Ndef.get(tag);
        if (ndef != null) {
            try (ndef) {
                ndef.connect();
                if (!ndef.isWritable()) return () -> call.reject("locked", "locked");
                int holds = ndef.getMaxSize();
                if (holds < needs) return () -> call.reject("small", "small", new JSObject().put("holds", holds).put("needs", needs));
                ndef.writeNdefMessage(message);
            }
        } else {
            NdefFormatable blank = NdefFormatable.get(tag);
            if (blank == null) return () -> call.reject("not NDEF", "format");
            try (blank) {
                blank.connect();
                blank.format(message);
            }
        }
        return call::resolve;
    }
}
