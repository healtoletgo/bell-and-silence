package com.healtoletgo.bellsilence;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Base64;
import android.util.Log;

/**
 * What a watch sends, handed to the phone's end of the link (WatchLink) while the app is open, so that end is
 * tried with no watch and on an emulator with no Data Layer:
 *   am broadcast -n <app>/com.healtoletgo.bellsilence.PretendWatch --es path /session/abc --es json <base64>
 */
public class PretendWatch extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String path = intent.getStringExtra("path"), json = intent.getStringExtra("json");
        if (WatchLink.live == null || path == null || json == null) {
            Log.e("pretend", "open the app, and give a path and its json");
            return;
        }
        Log.i("pretend", path + (WatchLink.live.take(path, Base64.decode(json, Base64.DEFAULT)) ? " taken" : " is not a watch's"));
    }
}
