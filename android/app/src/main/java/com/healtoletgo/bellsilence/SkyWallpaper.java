package com.healtoletgo.bellsilence;

import android.app.WallpaperColors;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;
import java.io.File;

/**
 * The wallpaper: the still of this hour (SkyStills), on the surface. It paints a kept picture when seen;
 * more are drawn while it is out of sight or the screen goes off, never as the person unlocks.
 */
public class SkyWallpaper extends WallpaperService {

    @Override
    public Engine onCreateEngine() {
        return new Sky();
    }

    private class Sky extends Engine implements SharedPreferences.OnSharedPreferenceChangeListener {

        private final Handler clock = new Handler(Looper.getMainLooper());
        private final SkyStills stills = new SkyStills(SkyWallpaper.this, this::paint);
        private final Runnable tick = this::paint;
        private final BroadcastReceiver off = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                stills.fill(w, h);
            }
        };
        private int w, h;
        private Bitmap picture;
        private File shown;

        @Override
        public void onCreate(SurfaceHolder holder) {
            super.onCreate(holder);
            SkyView.prefs(SkyWallpaper.this).registerOnSharedPreferenceChangeListener(this);
            registerReceiver(off, new IntentFilter(Intent.ACTION_SCREEN_OFF));
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            super.onSurfaceChanged(holder, format, width, height);
            if (width != w || height != h) stills.stop(null);
            w = width;
            h = height;
            paint();
            // a new size or a first start: there is nothing kept to show
            if (stills.at(w, h, System.currentTimeMillis()) == null) stills.fill(w, h);
        }

        @Override
        public void onVisibilityChanged(boolean visible) {
            if (visible) paint();
            else {
                clock.removeCallbacks(tick);
                stills.fill(w, h);
            }
        }

        @Override
        public void onSharedPreferenceChanged(SharedPreferences p, String key) {
            if (!"scene".equals(key)) return;
            stills.stop(null);
            stills.fill(w, h);
        }

        private void paint() {
            clock.removeCallbacks(tick);
            long now = System.currentTimeMillis();
            File file = w > 0 ? stills.at(w, h, now) : null;
            if (file != null && !file.equals(shown)) {
                Bitmap next = BitmapFactory.decodeFile(file.getPath());
                if (next == null) {
                    SkyView.problem(SkyWallpaper.this, "draw the wallpaper", "could not read " + file.getName(), "");
                    if (!file.delete()) SkyView.problem(SkyWallpaper.this, "draw the wallpaper", "could not delete " + file, "");
                } else {
                    picture = next;
                    shown = file;
                    if (Build.VERSION.SDK_INT >= 27) notifyColorsChanged();
                }
            }
            SurfaceHolder holder = getSurfaceHolder();
            if (holder.getSurface().isValid()) {
                Canvas canvas = holder.lockCanvas();
                if (canvas != null) {
                    canvas.drawColor(SkyView.GROUND);
                    // with no still for this hour the last one stays, never a white ground
                    if (picture != null) canvas.drawBitmap(picture, 0, 0, null);
                    holder.unlockCanvasAndPost(canvas);
                }
            }
            if (isVisible()) clock.postDelayed(tick, 5 * 60_000 - now % (5 * 60_000) + 500);
        }

        @Override
        public WallpaperColors onComputeColors() {
            return Build.VERSION.SDK_INT >= 27 && picture != null ? WallpaperColors.fromBitmap(picture) : null;
        }

        @Override
        public void onDestroy() {
            clock.removeCallbacks(tick);
            unregisterReceiver(off);
            SkyView.prefs(SkyWallpaper.this).unregisterOnSharedPreferenceChangeListener(this);
            stills.stop(null);
            super.onDestroy();
        }
    }
}
