package com.healtoletgo.bellsilence;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.service.dreams.DreamService;
import android.view.Gravity;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.TextView;

/**
 * The screen saver: the app's scene at the clock's hour, moving slowly, dim, with no words and no
 * sound; a touch ends it. What fails leaves the dark ground and is said in the app (SkyView).
 */
public class SkyDream extends DreamService {

    /** Frames a second: the sky moves slowly, so few are drawn. */
    private static final int FPS = 10;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable late = () -> {
        SkyView.problem(this, "draw the screensaver", "no picture after 10 seconds", "");
        say();
    };
    private FrameLayout ground;
    private WebView web;

    @Override
    public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);
        setFullscreen(true);
        setScreenBright(false);
        ground = new FrameLayout(this);
        ground.setBackgroundColor(SkyView.GROUND);
        setContentView(ground);
        try {
            String query = "scene=" + Uri.encode(SkyView.scene(this)) + "&fps=" + FPS + "&shift";
            // in battery saver: one picture of this moment, and no more
            if (getSystemService(PowerManager.class).isPowerSaveMode()) query += "&at=" + System.currentTimeMillis();
            web = SkyView.make(this, query, "screensaver", new SkyView.Watcher() {
                @Override
                public void ready() {
                    clock.removeCallbacks(late);
                }

                @Override
                public void failed() {
                    say();
                }

                @Override
                public void gone() {
                    // the dark ground stays
                    drop();
                }
            });
            ground.addView(web);
            clock.postDelayed(late, 10_000);
        } catch (RuntimeException e) {
            // no web view here, or it is being updated
            SkyView.problem(this, "draw the screensaver", e);
            say();
        }
    }

    /** The scene cannot be drawn: the dark ground and why. */
    private void say() {
        drop();
        TextView words = new TextView(this);
        words.setText("Bell & Silence couldn't draw this scene. Open the app to see why.");
        words.setTextColor(0xff8a8a80);
        words.setGravity(Gravity.CENTER);
        int pad = Math.round(32 * getResources().getDisplayMetrics().density);
        words.setPadding(pad, pad, pad, pad);
        ground.removeAllViews();
        ground.addView(words);
    }

    private void drop() {
        clock.removeCallbacks(late);
        if (web == null) return;
        ground.removeView(web);
        web.destroy();
        web = null;
    }

    @Override
    public void onDreamingStopped() {
        clock.removeCallbacks(late);
        if (web != null) web.onPause();
        super.onDreamingStopped();
    }

    @Override
    public void onDetachedFromWindow() {
        drop();
        super.onDetachedFromWindow();
    }
}
