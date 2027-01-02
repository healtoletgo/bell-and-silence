package com.healtoletgo.bellsilence;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.ResolveInfo;
import android.media.AudioManager;
import android.media.MediaRouter;
import android.media.MediaRouter2;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Android's side of src/native-sit.ts: what the motor can do (`motor`), one strike now (`vibrate`);
 * how loud this device is set (`deviceVolume`) and where its sound goes (`output`), each heard again as it changes;
 * the system's own list of outputs (`chooseOutput`);
 * Do Not Disturb's access (`doNotDisturb`), back go `problem` and `note`. What is to come with a practice arrives with `playing` (Sit).
 */
@CapacitorPlugin(name = "Sit")
public class SitPlugin extends Plugin {

    /** What the system says as a volume changes. Not in Android's own list; androidx.media3 listens to the same two. */
    private static final String CHANGED = "android.media.VOLUME_CHANGED_ACTION", MUTED = "android.media.STREAM_MUTE_CHANGED_ACTION";
    /** this device's volume, watched from the first time it is asked for */
    private BroadcastReceiver loud;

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

    /** How loud the sound of media, which the bells are, is set: 0 to 1. */
    private double level() {
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (audio.isStreamMute(AudioManager.STREAM_MUSIC)) return 0;
        int most = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        return (double) audio.getStreamVolume(AudioManager.STREAM_MUSIC) / most;
    }

    @PluginMethod
    public void deviceVolume(PluginCall call) {
        try {
            if (loud == null) {
                BroadcastReceiver heard = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        notifyListeners("deviceVolume", new JSObject().put("level", level()));
                    }
                };
                IntentFilter both = new IntentFilter(CHANGED);
                both.addAction(MUTED);
                ContextCompat.registerReceiver(getContext(), heard, both, ContextCompat.RECEIVER_NOT_EXPORTED);
                loud = heard;
            }
            call.resolve(new JSObject().put("level", level()));
        } catch (RuntimeException e) {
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

    /** the output, watched from the first time it is asked for; on the main thread, as MediaRouter wants */
    private MediaRouter.Callback routed;

    private MediaRouter router() {
        return (MediaRouter) getContext().getSystemService(Context.MEDIA_ROUTER_SERVICE);
    }

    /** What the sound goes to, as Android names it: Phone, or what is connected. */
    private JSObject outputNow() {
        CharSequence name = router().getSelectedRoute(MediaRouter.ROUTE_TYPE_LIVE_AUDIO).getName(getContext());
        return new JSObject().put("name", name == null ? "" : name.toString());
    }

    @PluginMethod
    public void output(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (routed == null) {
                    routed = new MediaRouter.SimpleCallback() {
                        @Override
                        public void onRouteSelected(MediaRouter r, int type, MediaRouter.RouteInfo to) {
                            notifyListeners("output", outputNow());
                        }

                        @Override
                        public void onRouteChanged(MediaRouter r, MediaRouter.RouteInfo of) {
                            notifyListeners("output", outputNow());
                        }
                    };
                    router().addCallback(MediaRouter.ROUTE_TYPE_LIVE_AUDIO, routed);
                }
                call.resolve(outputNow());
            } catch (RuntimeException e) {
                NativePlugin.refuse(call, String.valueOf(e), e);
            }
        });
    }

    /** What Android 12 and 13 open their list with, asked of the system alone; androidx.mediarouter asks the same. */
    private static final String LIST = "com.android.systemui.action.LAUNCH_MEDIA_OUTPUT_DIALOG";

    /** The system's list of outputs; where a phone has none to open, its Bluetooth settings, which connect headphones and hearing aids. */
    @PluginMethod
    public void chooseOutput(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (!openList()) getActivity().startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
                call.resolve();
            } catch (RuntimeException e) {
                NativePlugin.refuse(call, String.valueOf(e), e);
            }
        });
    }

    private boolean openList() {
        if (Build.VERSION.SDK_INT >= 34) return MediaRouter2.getInstance(getContext()).showSystemOutputSwitcher();
        if (Build.VERSION.SDK_INT < 31) return false;
        Intent list = new Intent(LIST).putExtra("package_name", getContext().getPackageName());
        for (ResolveInfo r : getContext().getPackageManager().queryBroadcastReceivers(list, 0)) {
            ActivityInfo a = r.activityInfo;
            if (a == null || (a.applicationInfo.flags & ApplicationInfo.FLAG_SYSTEM) == 0) continue;
            getContext().sendBroadcast(list.setPackage(a.packageName));
            return true;
        }
        return false;
    }

    @Override
    protected void handleOnDestroy() {
        Sit.tell = null;
        if (routed != null) router().removeCallback(routed);
        routed = null;
        if (loud != null) getContext().unregisterReceiver(loud);
        loud = null;
    }
}
