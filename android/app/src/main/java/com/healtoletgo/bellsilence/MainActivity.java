package com.healtoletgo.bellsilence;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativePlugin.class);
        registerPlugin(HealthPlugin.class);
        registerPlugin(WaysPlugin.class);
        registerPlugin(SitPlugin.class);
        // a link is played once: not again when Android starts the app over, or reopens it from Recents
        boolean old = savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (old) setIntent(new Intent(this, MainActivity.class));
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // until the page draws, the web view shows the opening screen's ground: capacitor.config.ts has the
        // day's one colour, which at night is a white flash between the opening screen and the page
        getBridge().getWebView().setBackgroundColor(getColor(R.color.splash_ground));
        // Android's Back is the page's Back (src/studio/nav.ts), which pauses a practice. With no page
        // beneath, the app goes out of sight as it is; it is not ended
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // the page goes back itself, by its own count of the places beneath (nav.ts, Entry.i):
                // the web view's goBack skips a place put there without a touch, as the player's is
                // after a Back has paused it
                getBridge().getWebView().evaluateJavascript(
                    "history.state && history.state.i > 0 ? (history.back(), true) : false",
                    (went) -> {
                        if (!"true".equals(went)) moveTaskToBack(true);
                    }
                );
            }
        });
    }
}
