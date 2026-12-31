package com.healtoletgo.bellsilence;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The alarm that lifts Do Not Disturb when the app is not there to (Quiet). */
public class QuietAlarm extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Quiet.release(context);
    }
}
