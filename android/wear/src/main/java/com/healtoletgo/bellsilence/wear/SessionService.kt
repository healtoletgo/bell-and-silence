// The practice while it plays: a foreground service holding a wake lock, so its bells keep time with
// the screen off. It drives the Player; the screen only shows what it says.
package com.healtoletgo.bellsilence.wear

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.compose.runtime.mutableStateOf
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity
import java.io.IOException
import java.util.TimeZone
import org.json.JSONObject

/** What the player's screen shows: where the practice was at `stamp` (elapsed ms). */
data class Now(val name: String, val state: State, val at: Double, val length: Double, val stamp: Long, val note: String? = null, val before: Int = 0)

/** A practice that played to its end, until Done. */
data class Ended(val name: String, val played: Double)

class SessionService : Service(), Watch {
    private val app get() = application as App
    private val main = Handler(Looper.getMainLooper())
    private val clock = object : Clock {
        override fun elapsed() = SystemClock.elapsedRealtime()
        override fun wall() = System.currentTimeMillis()
    }
    private lateinit var sound: Sound
    private lateinit var awake: PowerManager.WakeLock
    private var player: Player? = null

    /** said once at Play: nothing will tell of a bell */
    private var silent: String? = null
    private var silentUntil = 0L
    private var problemsBefore = 0
    private val tick = Runnable { step() }
    private val end = Runnable { leave() }

    override fun onCreate() {
        super.onCreate()
        sound = Sound(this) { app.library.feels }
        awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bellsilence:session")
        awake.setReferenceCounted(false)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            when (intent?.action) {
                PLAY -> play(intent.getStringExtra(ID)!!)
                PAUSE -> player?.pause()
                RESUME -> player?.resume()
                STOP -> {
                    player?.stop()
                    leave()
                }
            }
            step()
        } catch (e: Exception) {
            Problems.add("play this practice", e)
            // asked to start in the foreground, Android ends the whole app unless it does, even to stop at once
            if (intent?.action == PLAY) front("Bell & Silence")
            leave()
        }
        return START_NOT_STICKY
    }

    private fun play(id: String) {
        player?.stop()
        ended.value = null
        main.removeCallbacks(end)
        val practice = app.library.draw(id)
        // before anything this Play can fail at, so the player shows each
        problemsBefore = Problems.shown.size
        front(practice.name)
        awake.acquire(AWAKE_MS)
        sound.prepare(practice.bells.map { it.bell }.toSet())
        silent = sound.silent()
        silentUntil = SystemClock.elapsedRealtime() + SAID_MS
        app.sitBegan()
        player = Player(practice, clock, this, TimeZone.getDefault().id).also { it.start() }
    }

    private fun front(name: String) {
        try {
            startForeground(NOTE, notification(name), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } catch (e: RuntimeException) {
            // refused: it plays while the screen is on
            Problems.add("keep the practice playing with the screen off", e)
        }
    }

    private fun step() {
        main.removeCallbacks(tick)
        val p = player ?: return
        p.tick()
        practice = p.practice
        val note = silent.takeIf { SystemClock.elapsedRealtime() < silentUntil }
        now.value = Now(p.practice.name, p.state, p.at, p.practice.length, SystemClock.elapsedRealtime(), note, problemsBefore)
        when (p.state) {
            State.playing -> {
                if (!awake.isHeld) awake.acquire(AWAKE_MS)
                main.postDelayed(tick, p.nextTickMs())
            }
            State.paused -> {
                sound.hush()
                if (awake.isHeld) awake.release()
            }
            State.complete -> if (!main.hasCallbacks(end)) {
                // the last bell rings out before the watch may sleep (a bell is 20 s at most)
                ended.value = Ended(p.practice.name, p.record.stretches.sumOf { it.to - it.at })
                awake.acquire(RING_MS)
                main.postDelayed(end, RING_MS)
            }
            State.left -> {}
        }
    }

    private fun leave() {
        main.removeCallbacks(tick)
        main.removeCallbacks(end)
        player = null
        now.value = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun notification(name: String): Notification {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, "Practice playing", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val b = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mark)
            .setContentTitle(name)
            .setContentIntent(open)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
        OngoingActivity.Builder(this, NOTE, b).setStaticIcon(R.drawable.ic_mark).setTouchIntent(open).build().apply(this)
        return b.build()
    }

    override fun strike(bell: Bell) = sound.strike(bell)
    override fun keep(record: Record) = app.records.write(record)
    override fun end(record: Record) {
        app.records.end(record, System.currentTimeMillis())
        app.sitEnded(record.stretches.sumOf { it.to - it.at })
        app.link.sync()
    }
    override fun problem(message: String) = Problems.say(message)

    override fun log(strike: Strike) {
        val line = JSONObject()
            .put("session", strike.session).put("t", strike.t).put("bell", strike.bell)
            .put("due", strike.due).put("struck", strike.struck ?: JSONObject.NULL).put("lateMs", strike.lateMs)
        // a test build's timing log (scripts/wear-sit.ts)
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
        try {
            // one sit's lines and more; the older half goes when it grows
            if (app.strikes.length() > 200_000) app.strikes.writeText(app.strikes.readLines().takeLast(500).joinToString("") { "$it\n" })
            app.strikes.appendText("$line\n")
        } catch (e: IOException) {
            Problems.add("record when a bell was struck", e)
        }
    }

    /** A session still open here is left open: the next launch ends it, interrupted. */
    override fun onDestroy() {
        main.removeCallbacks(tick)
        main.removeCallbacks(end)
        if (awake.isHeld) awake.release()
        sound.release()
        now.value = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val PLAY = "play"
        const val PAUSE = "pause"
        const val RESUME = "resume"
        const val STOP = "stop"
        const val ID = "id"
        private const val CHANNEL = "session"
        private const val NOTE = 1
        /** how long what is said at Play stays */
        private const val SAID_MS = 8_000L
        private const val RING_MS = 21_000L
        /** the longest the watch is kept awake for one stretch, so nothing forgotten holds it for ever */
        private const val AWAKE_MS = 24 * 3600_000L

        val now = mutableStateOf<Now?>(null)
        val ended = mutableStateOf<Ended?>(null)
        /** the practice `now` is of */
        var practice: Practice? = null
            private set

        fun send(context: Context, action: String, id: String? = null) {
            val i = Intent(context, SessionService::class.java).setAction(action).putExtra(ID, id)
            try {
                if (action == PLAY) context.startForegroundService(i) else context.startService(i)
            } catch (e: RuntimeException) {
                Problems.add("$action the practice", e)
            }
        }
    }
}
