package com.healtoletgo.bellsilence;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import org.json.JSONException;

/**
 * A practice being played, as Android knows one: while this runs in the foreground the app is not
 * put to sleep with the screen, so the page goes on sounding it; and it stands on the lock screen,
 * with its name, how far it is, and Pause or Resume. It holds no state of its own: the page says
 * (NativePlugin.playing), and a press is only passed to the page.
 */
public class SessionService extends Service {

    interface Listener {
        void press(String to);
        void problem(String doing, Exception e);
        /** nothing is played any more: Android may put the app to sleep */
        void ended();
    }

    /** The session as the page says it (src/native.ts, NowPlaying), and when that was. */
    static final class Session {

        final String name;
        final String state;
        final long at;
        /** ms; -1: it has no end */
        final long length;
        /** when `at` is heard: as it was said, and after a warm-up */
        final long said;

        private Session(String name, String state, long at, long length, long lead) {
            this.name = name;
            this.state = state;
            this.at = at;
            this.length = length;
            said = SystemClock.elapsedRealtime() + lead;
        }

        static Session of(JSObject s) throws JSONException {
            String state = s.getString("state");
            if (!PLAYING.equals(state) && !PAUSED.equals(state) && !COMPLETE.equals(state)) throw new JSONException(
                "state is playing, paused or complete, not " + state
            );
            double at = s.getDouble("at");
            long length = s.isNull("length") ? -1 : Math.round(s.getDouble("length") * 1000);
            return new Session(s.getString("name"), state, Math.round(at * 1000), length, Math.round(s.optDouble("lead", 0) * 1000));
        }

        boolean is(String state) {
            return this.state.equals(state);
        }
    }

    private static final String PLAYING = "playing", PAUSED = "paused", COMPLETE = "complete";
    private static final String CHANNEL = "session";
    private static final int ID = 1;
    /** How long a completed practice still stands there, as on the iPhone. */
    private static final long COMPLETE_MS = 60_000;
    /** The longest the phone is kept awake for one stretch: a day, so nothing forgotten holds it for ever. */
    private static final long AWAKE_MS = 24 * 3600_000L;

    static Listener listener;
    private static SessionService running;
    private static Session now;
    /** Asked to start, and not yet started: stopping it then would be a crash (Android holds it to its start). */
    private static boolean starting;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable end = this::stopSelf;
    private MediaSession media;
    private PowerManager.WakeLock awake;

    /** The session open and not over, for the tile; null when none is. */
    static Session open() {
        return now == null || now.is(COMPLETE) ? null : now;
    }

    /** Show the session as it is now; the service starts with a practice, and only then. */
    static void show(Context context, Session s) {
        now = s;
        PracticeTile.refresh();
        if (running != null) running.draw();
        else if (!s.is(COMPLETE) && !starting) {
            context.startForegroundService(new Intent(context, SessionService.class));
            starting = true;
        }
    }

    /** Whether a practice keeps the app awake. */
    static boolean running() {
        return running != null || starting;
    }

    /** The session was left. */
    static void leave(Context context) {
        now = null;
        PracticeTile.refresh();
        // starting: it finds no session, and stops itself
        if (!starting) context.stopService(new Intent(context, SessionService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Practice playing", NotificationManager.IMPORTANCE_LOW);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bellsilence:session");
        awake.setReferenceCounted(false);
        media = new MediaSession(this, "Bell & Silence");
        media.setCallback(
            new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    press(PLAYING);
                }

                @Override
                public void onPause() {
                    press(PAUSED);
                }
            }
        );
        media.setActive(true);
    }

    /** Started by show, or by the notification's own button (its action: the state asked for). */
    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        starting = false;
        String asked = intent == null ? null : intent.getAction();
        if (asked != null) press(asked);
        draw();
        // the practice is the page's: without the page there is nothing to start again
        return START_NOT_STICKY;
    }

    static void press(String to) {
        if (listener != null) listener.press(to);
    }

    private void draw() {
        Session s = now;
        main.removeCallbacks(end);
        try {
            Notification n = notification(s);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(
                ID,
                n,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
            else startForeground(ID, n);
        } catch (RuntimeException e) {
            // Android refused: the practice plays on while the screen is on
            if (listener != null) listener.problem("keep the practice playing with the screen off", e);
            stopSelf();
            return;
        }
        if (s != null && s.is(PLAYING)) awake.acquire(AWAKE_MS);
        else if (awake.isHeld()) awake.release();
        if (s == null) stopSelf();
        else if (s.is(COMPLETE)) main.postDelayed(end, COMPLETE_MS);
    }

    private Notification notification(Session s) {
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mark)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setContentIntent(
                PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)
            );
        if (s == null) return b.build();
        boolean playing = s.is(PLAYING), complete = s.is(COMPLETE);
        MediaMetadata.Builder about = new MediaMetadata.Builder();
        if (Sit.picture != null) {
            about.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, Sit.picture);
            b.setLargeIcon(Sit.picture);
        }
        media.setMetadata(
            about
                .putString(MediaMetadata.METADATA_KEY_TITLE, s.name)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, "Bell & Silence")
                .putLong(MediaMetadata.METADATA_KEY_DURATION, s.length)
                .build()
        );
        media.setPlaybackState(
            new PlaybackState.Builder()
                .setActions(complete ? 0 : playing ? PlaybackState.ACTION_PAUSE : PlaybackState.ACTION_PLAY)
                .setState(
                    complete ? PlaybackState.STATE_STOPPED : playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                    s.at,
                    playing ? 1 : 0,
                    s.said
                )
                .build()
        );
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(media.getSessionToken());
        if (!complete) {
            // before Android 13 the button is the notification's; from it on, the media session's
            b.addAction(
                new Notification.Action.Builder(
                    Icon.createWithResource(this, playing ? R.drawable.ic_pause : R.drawable.ic_play),
                    playing ? "Pause" : "Resume",
                    PendingIntent.getService(
                        this,
                        0,
                        new Intent(playing ? PAUSED : PLAYING, null, this, SessionService.class),
                        PendingIntent.FLAG_IMMUTABLE
                    )
                ).build()
            );
            style.setShowActionsInCompactView(0);
        }
        return b.setContentTitle(s.name).setContentText(complete ? "Complete" : "Bell & Silence").setOngoing(playing).setStyle(style).build();
    }

    /** The app swiped away: its page is gone, and the sound with it. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        Quiet.release(this);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        main.removeCallbacks(end);
        if (awake.isHeld()) awake.release();
        media.release();
        running = null;
        // stopped with nothing playing: nothing is left hushed
        if (open() == null) Quiet.release(this);
        if (listener != null) listener.ended();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
