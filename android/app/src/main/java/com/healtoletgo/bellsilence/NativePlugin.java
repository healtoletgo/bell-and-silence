package com.healtoletgo.bellsilence;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Parcelable;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.Locale;

/**
 * Android's side of the boundary (src/native.ts), as far as Android has one: the session as it
 * changes comes in (`playing`), and goes to SessionService, which keeps it heard with the screen off
 * and shows it; back goes `press { to }`, Pause or Resume pressed there, which the page decides on,
 * and `problem { doing, error }`, a failure no call waits for. A file for the person comes in a slice at a time
 * (`file`), and is offered in the share sheet (`share`).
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

    // ---------- a file, handed to the person ----------
    /** How long a file handed to another app is kept for it to read. */
    private static final long KEPT = 60 * 60 * 1000;

    private File file(String name) throws IOException {
        String n = name == null ? "" : name.replace('/', '-');
        if (n.isEmpty() || n.equals(".") || n.equals("..")) throw new IOException("A file needs a name, not “" + n + "”");
        return new File(new File(getContext().getCacheDir(), "files"), n);
    }

    /** Bytes of a file (base64), written at `at`, a count of bytes; at 0 the file begins again. */
    @PluginMethod
    public void file(PluginCall call) {
        try {
            File f = file(call.getString("name"));
            Integer at = call.getInt("at");
            String data = call.getString("data");
            if (at == null || at < 0 || data == null) throw new IOException("A slice needs its place and its bytes");
            if (at == 0) begin(f.getParentFile());
            try (RandomAccessFile out = new RandomAccessFile(f, "rw")) {
                out.setLength(at);
                out.seek(at);
                out.write(Base64.decode(data, Base64.DEFAULT));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e), e);
        }
    }

    /** The folder there, and the files other apps have had time to read gone from it. */
    private void begin(File dir) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Could not make " + dir);
        File[] old = dir.listFiles((File f) -> System.currentTimeMillis() - f.lastModified() > KEPT);
        if (old == null) throw new IOException("Could not read " + dir);
        for (File f : old) if (!f.delete()) throw new IOException("Could not delete " + f);
    }

    /** The share sheet that is up: what is known of how it ended. */
    private boolean taken;
    private boolean saved;
    private Exception saveError;
    private boolean saving;
    private BroadcastReceiver chosen;

    /**
     * The file written under this name, in the share sheet, with Save to Files first. Resolved with `saved`: true when it was
     * written where the person chose, false when another app took it (Android doesn't say what became
     * of it there); `declined` when nothing was chosen.
     */
    @PluginMethod
    public void share(PluginCall call) {
        try {
            File f = file(call.getString("name"));
            if (!f.isFile()) throw new IOException(f.getName() + " was not written");
            String n = f.getName();
            String type = MimeTypeMap.getSingleton()
                .getMimeTypeFromExtension(n.substring(n.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
            if (type == null) type = "application/octet-stream";
            Context c = getContext();
            Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", f);

            taken = saved = saving = false;
            saveError = null;
            SaveActivity.ended = (done, error) -> {
                saving = true;
                saved = done;
                saveError = error;
            };
            String action = c.getPackageName() + ".TAKEN";
            letGo();
            chosen = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    taken = true;
                }
            };
            ContextCompat.registerReceiver(c, chosen, new IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED);

            Intent send = new Intent(Intent.ACTION_SEND)
                .setType(type)
                .putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TITLE, n)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // the sheet itself reads it too, to show what is being shared
            send.setClipData(ClipData.newUri(c.getContentResolver(), n, uri));
            Intent save = new Intent(c, SaveActivity.class).setType(type).putExtra(SaveActivity.PATH, f.getPath());
            PendingIntent heard = PendingIntent.getBroadcast(
                c,
                0,
                new Intent(action).setPackage(c.getPackageName()),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            Intent sheet = Intent.createChooser(send, null, heard.getIntentSender())
                .putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[] { save });
            startActivityForResult(call, sheet, "shared");
        } catch (Exception e) {
            letGo();
            call.reject(String.valueOf(e), e);
        }
    }

    /** The app is in front again, the sheet closed and whatever was chosen in it left. */
    @ActivityCallback
    private void shared(PluginCall call, ActivityResult result) {
        letGo();
        if (call == null) return;
        if (saveError != null) call.reject(String.valueOf(saveError), saveError);
        else if (saved || (taken && !saving)) call.resolve(new JSObject().put("saved", saved));
        else call.reject("declined", "declined");
    }

    private void letGo() {
        if (chosen != null) getContext().unregisterReceiver(chosen);
        chosen = null;
    }

    /** The page is going (the app swiped away): nothing plays any more. */
    @Override
    protected void handleOnDestroy() {
        letGo();
        SaveActivity.ended = null;
        SessionService.leave(getContext());
        SessionService.listener = null;
    }
}
