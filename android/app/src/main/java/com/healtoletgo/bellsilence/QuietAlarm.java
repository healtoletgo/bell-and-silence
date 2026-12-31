package com.healtoletgo.bellsilence;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/** Lifts Do Not Disturb when the app is not there to (Quiet): by its alarm, and after a restart, which drops alarms. */
public class QuietAlarm extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.i("Quiet", "woken: " + intent.getAction());
        Quiet.release(context);
    }
}
