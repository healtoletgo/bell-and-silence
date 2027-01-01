package com.healtoletgo.bellsilence;

import android.Manifest;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Parcelable;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.RandomAccessFile;
import java.io.StringWriter;
import java.util.Locale;

/**
 * Android's side of the boundary (src/native.ts), as far as Android has one: the session as it
 * changes comes in (`playing`), and goes to SessionService, which keeps it heard with the screen off
 * and shows it; back goes `press { to }`, Pause or Resume pressed there, which the page decides on,
 * and `problem { doing, error }`, a failure no call waits for. A file for the person comes in a slice at a time
 * (`file`), and is offered in the share sheet (`share`). Your devices: Devices.java carries what passes between them
 * (`serve`, `say`, `find`, `answer`, `post`; `found` and `request` back), a body always as a file (written with
 * `file`, read by the page at its file address), once the local network is allowed (`network`),
 * and `scan` reads a QR code with the camera.
 */
@CapacitorPlugin(
    name = "Native",
    permissions = {
        @Permission(alias = NativePlugin.NETWORK, strings = { "android.permission.ACCESS_LOCAL_NETWORK" }),
        @Permission(alias = NativePlugin.CAMERA, strings = { Manifest.permission.CAMERA })
    }
)
public class NativePlugin extends Plugin {

    static final String NETWORK = "network", CAMERA = "camera";
    private Devices devices;
    private WatchLink watch;

    @Override
    public void load() {
        // stills an earlier build kept among the backed-up files
        SkyStills.dropBackedUp(getContext());
        watch = new WatchLink(
            getContext(),
            new WatchLink.Tell() {
                @Override
                public void session(String id, String json) {
                    notifyListeners("session", new JSObject().put("json", json).put("id", id), true);
                }

                @Override
                public void problem(JSObject problem) {
                    notifyListeners("problem", problem, true);
                }

                @Override
                public void problem(String doing, Exception e) {
                    notifyListeners("problem", problemOf(doing, e), true);
                }

                @Override
                public void note(String doing, Exception e) {
                    notifyListeners("note", new JSObject().put("doing", doing).put("error", String.valueOf(e)), true);
                }
            }
        );
        devices = new Devices(
            getContext(),
            new Devices.Tell() {
                @Override
                public void tell(String event, JSObject data) {
                    notifyListeners(event, data);
                }

                @Override
                public void problem(String doing, Exception e) {
                    notifyListeners("problem", problemOf(doing, e), true);
                }

                @Override
                public void note(String doing, Exception e) {
                    notifyListeners("problem", problemOf(doing, e).put("quiet", true), true);
                }
            }
        );
        SessionService.listener = new SessionService.Listener() {
            @Override
            public void press(String to) {
                // kept until the page takes it
                notifyListeners("press", new JSObject().put("to", to), true);
            }

            @Override
            public void problem(String doing, Exception e) {
                notifyListeners("problem", problemOf(doing, e).put("say", "keep the screen on until this session ends"), true);
            }

            @Override
            public void ended() {
                if (away) devices.rest();
            }
        };
    }

    /** What the screen saver could not do while the app was away, kept until now (SkyView). */
    private void skyProblems() {
        for (JSObject p : SkyView.takeProblems(getContext())) notifyListeners("problem", p, true);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        skyProblems();
    }

    @PluginMethod
    public void playing(PluginCall call) {
        JSObject s = call.getObject("state");
        getActivity().runOnUiThread(() -> {
            try {
                SessionService.Session session = s == null ? null : SessionService.Session.of(s);
                // what goes with the session never stops it being shown, and kept playing
                Exception beside = null;
                try {
                    Sit.playing(getContext(), s, session);
                } catch (Exception e) {
                    beside = e;
                }
                if (session == null) SessionService.leave(getContext());
                else SessionService.show(getContext(), session);
                if (beside == null) call.resolve();
                else refuse(call, String.valueOf(beside), beside);
            } catch (Exception e) {
                refuse(call, String.valueOf(e), e);
            }
        });
    }

    // ---------- your watch (WatchLink) ----------
    /** Text, on the phone's clipboard. */
    @PluginMethod
    public void copy(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("no text to copy", "internal");
            return;
        }
        getContext().getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Bell & Silence", text));
        call.resolve();
    }

    @PluginMethod
    public void watch(PluginCall call) {
        watch.who(
            (phone, watches) -> {
                JSArray ids = new JSArray();
                for (String id : watches) ids.put(id);
                call.resolve(new JSObject().put("phone", phone).put("watches", ids));
            },
            done(call)
        );
    }

    @PluginMethod
    public void catalog(PluginCall call) {
        String json = call.getString("json");
        if (json == null) call.reject("no catalog", "internal");
        else watch.put("/catalog", "json", json.getBytes(java.nio.charset.StandardCharsets.UTF_8), done(call));
    }

    @PluginMethod
    public void bell(PluginCall call) {
        String key = call.getString("key"), wav = call.getString("wav");
        if (key == null || wav == null || !key.matches("[0-9a-z]+")) call.reject("no bell sound", "internal");
        else watch.put("/bell/" + key, "wav", Base64.decode(wav, Base64.DEFAULT), done(call));
    }

    @PluginMethod
    public void took(PluginCall call) {
        String id = call.getString("id");
        if (id == null || !id.matches("[0-9a-z]+")) call.reject("no session", "internal");
        else watch.took(id, done(call));
    }

    private WatchLink.Done done(PluginCall call) {
        return (e) -> {
            if (e == null) call.resolve();
            else if (WatchLink.absent(e)) call.reject(String.valueOf(e), "absent", e);
            else refuse(call, e.getMessage() == null ? String.valueOf(e) : e.getMessage(), e);
        };
    }

    // ---------- failures ----------
    /** An exception's whole stack, its causes too (Log.getStackTraceString leaves out some). */
    private static String trace(Throwable e) {
        StringWriter out = new StringWriter();
        e.printStackTrace(new PrintWriter(out));
        return out.toString();
    }

    /** The app's own failure, not the person's: the page says so on the card, and keeps these words and the stack. */
    static void refuse(PluginCall call, String words, Exception e) {
        call.reject(words, "internal", e, new JSObject().put("trace", trace(e)));
    }

    /** A failure no call waits for. An IOException's words are written to be read; anything else is the app's own. */
    static JSObject problemOf(String doing, Exception e) {
        boolean said = e instanceof IOException && e.getMessage() != null;
        return new JSObject()
            .put("doing", doing)
            .put("error", said ? e.getMessage() : String.valueOf(e))
            .put("trace", trace(e))
            .put("internal", !said);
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
            refuse(call, String.valueOf(e), e);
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
            refuse(call, String.valueOf(e), e);
        }
    }

    /** The app is in front again, the sheet closed and whatever was chosen in it left. */
    @ActivityCallback
    private void shared(PluginCall call, ActivityResult result) {
        letGo();
        if (call == null) return;
        if (saveError != null) refuse(call, String.valueOf(saveError), saveError);
        else if (saved || (taken && !saving)) call.resolve(new JSObject().put("saved", saved));
        else call.reject("declined", "declined");
    }

    private void letGo() {
        if (chosen != null) getContext().unregisterReceiver(chosen);
        chosen = null;
    }

    // ---------- your devices ----------
    /** Whether the app is out of sight. */
    private boolean away;

    @Override
    protected void handleOnStart() {
        away = false;
        // what the watch sent while the app was out of sight
        watch.look();
    }

    @Override
    protected void handleOnStop() {
        away = true;
        if (!SessionService.running()) devices.rest();
    }

    /** Whether the local network is allowed: before Android 17 it always is. */
    private boolean allowed() {
        return Build.VERSION.SDK_INT < 37 || getPermissionState(NETWORK) == PermissionState.GRANTED;
    }

    /** Whether your other devices can be reached (`allowed`); with `ask`, Android asks the person first when it may. */
    @PluginMethod
    public void network(PluginCall call) {
        if (allowed() || !Boolean.TRUE.equals(call.getBoolean("ask"))) networkAsked(call);
        else requestPermissionForAlias(NETWORK, call, "networkAsked");
    }

    @PermissionCallback
    private void networkAsked(PluginCall call) {
        call.resolve(new JSObject().put("allowed", allowed()));
    }

    /** Something to do on the network, off the main thread: its answer, or its failure said. */
    private interface Doing {
        JSObject go() throws Exception;
    }

    private void doing(PluginCall call, Doing d) {
        devices.run(() -> {
            try {
                call.resolve(d.go());
            } catch (IOException e) {
                call.reject(e.getMessage() == null ? String.valueOf(e) : e.getMessage(), null, e, new JSObject().put("trace", trace(e)));
            } catch (Exception e) {
                refuse(call, String.valueOf(e), e);
            }
        });
    }

    @PluginMethod
    public void serve(PluginCall call) {
        doing(call, () -> {
            devices.serve();
            return new JSObject();
        });
    }

    @PluginMethod
    public void say(PluginCall call) {
        String id = call.getString("id");
        Integer v = call.getInt("v");
        if (id == null || v == null) refuse(call, "say: no id or v", new IllegalArgumentException("say: no id or v"));
        else doing(call, () -> allowed() ? devices.say(id, v) : devices.me(0));
    }

    @PluginMethod
    public void rest(PluginCall call) {
        devices.rest();
        call.resolve();
    }

    @PluginMethod
    public void find(PluginCall call) {
        devices.find();
        call.resolve();
    }

    /** The answer to request `n`: the file written under `name` (`file`); no name: refused. */
    @PluginMethod
    public void answer(PluginCall call) {
        Integer n = call.getInt("n");
        String name = call.getString("name");
        if (n == null) {
            refuse(call, "answer: no n", new IllegalArgumentException("answer: no n"));
            return;
        }
        try {
            devices.answer(n, name == null ? null : file(name));
            call.resolve();
        } catch (IOException e) {
            devices.answer(n, null);
            refuse(call, String.valueOf(e), e);
        }
    }

    /** The file written under `name`, sent to another device: where its answer is (`file`, for the page to read). */
    @PluginMethod
    public void post(PluginCall call) {
        String name = call.getString("name");
        if (name == null) refuse(call, "post: no name", new IllegalArgumentException("post: no name"));
        else doing(call, () -> {
            File body = file(name);
            try {
                return new JSObject().put("file", devices.post(call.getString("address"), body).getPath());
            } finally {
                // a note, not thrown: a throw here would take the place of the answer, or of the network's own error
                if (!body.delete()) {
                    notifyListeners("problem", problemOf("delete a file sent to another device", new IOException("Could not delete " + body)).put("quiet", true), true);
                }
            }
        });
    }

    /** A QR code read by the camera: its text; none when it was closed without one. */
    @PluginMethod
    public void scan(PluginCall call) {
        if (getPermissionState(CAMERA) == PermissionState.GRANTED) cameraAsked(call);
        else requestPermissionForAlias(CAMERA, call, "cameraAsked");
    }

    @PermissionCallback
    private void cameraAsked(PluginCall call) {
        if (getPermissionState(CAMERA) != PermissionState.GRANTED) call.reject(
            "the camera is not allowed. Allow it in Settings, under Apps, Bell & Silence, Permissions",
            "refused"
        );
        else startActivityForResult(call, new Intent(getContext(), ScanActivity.class), "scanned");
    }

    /** This app's own page in Settings, where its permissions are. */
    @PluginMethod
    public void settings(PluginCall call) {
        try {
            getActivity().startActivity(
                new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null))
            );
            call.resolve();
        } catch (ActivityNotFoundException e) {
            refuse(call, String.valueOf(e), e);
        }
    }

    @ActivityCallback
    private void scanned(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent r = result.getData();
        String error = r == null ? null : r.getStringExtra(ScanActivity.ERROR);
        String text = r == null ? null : r.getStringExtra(ScanActivity.TEXT);
        if (error != null) call.reject(error);
        else call.resolve(text == null ? new JSObject() : new JSObject().put("text", text));
    }

    /** The page is going (the app swiped away): nothing plays any more. */
    @Override
    protected void handleOnDestroy() {
        watch.close();
        devices.close();
        letGo();
        SaveActivity.ended = null;
        Sit.left(getContext());
        SessionService.leave(getContext());
        SessionService.listener = null;
    }
}
