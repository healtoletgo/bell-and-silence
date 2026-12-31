// The one activity: which screen shows, and Back.
package com.healtoletgo.bellsilence.wear

import android.Manifest
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.TimeText
import androidx.wear.ambient.AmbientLifecycleObserver

class MainActivity : ComponentActivity() {
    private var asked: String? = null
    private var page by mutableStateOf<String?>(null)
    private lateinit var sound: Sound

    /** the position the dimmed screen shows (s), read a minute at a time; null when not ambient */
    private var dimmed by mutableStateOf<Double?>(null)
    private val ambient = object : AmbientLifecycleObserver.AmbientLifecycleCallback {
        override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) = read()
        override fun onUpdateAmbient() = read()
        override fun onExitAmbient() {
            dimmed = null
        }

        private fun read() {
            val now = SessionService.now.value
            dimmed = if (now == null) 0.0 else if (now.state != State.playing) now.at
            else minOf(now.length, now.at + (android.os.SystemClock.elapsedRealtime() - now.stamp) / 1000.0)
        }
    }
    private val app get() = application as App

    // refused: the practice plays, and the watch face will not show it
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) Problems.say("Could not show the practice on the watch face: notifications are not allowed.")
        asked?.let { SessionService.send(this, SessionService.PLAY, it) }
        asked = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        sound = Sound(this) { app.library.feels }
        lifecycle.addObserver(AmbientLifecycleObserver(this, ambient))
        page = savedInstanceState?.getString(PAGE)
        // the player has the rim to itself: no time over its arc
        setContent { MaterialTheme { AppScaffold(timeText = { if (SessionService.now.value == null) TimeText() }) { Screens() } } }
        sitAsked(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(PAGE, page)
    }

    override fun onDestroy() {
        sound.release()
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        sitAsked(intent)
    }

    /** A debug build alone starts a practice from outside (scripts/wear-sit.ts). */
    private fun sitAsked(intent: Intent) {
        val id = intent.getStringExtra("sit") ?: return
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) SessionService.send(this, SessionService.PLAY, id)
    }

    private fun play(id: String) {
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            SessionService.send(this, SessionService.PLAY, id)
        } else {
            asked = id
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun back() {
        when {
            SessionService.now.value != null -> {
                SessionService.ended.value = null
                SessionService.send(this, SessionService.STOP)
            }
            SessionService.ended.value != null -> SessionService.ended.value = null
            page != null -> page = null
            else -> finish()
        }
    }

    @Composable
    private fun Screens() {
        val now = SessionService.now.value
        val ended = SessionService.ended.value
        BackHandler { back() }
        val at = dimmed
        if (at != null && now != null) {
            Ambient(now, at)
            return
        }
        BasicSwipeToDismissBox(onDismissed = ::back) { behind ->
            if (behind) return@BasicSwipeToDismissBox
            Box(Modifier.fillMaxSize().background(Color.Black)) {
                val library = app.library
                val playing = SessionService.practice
                val opened = page?.let { id -> library.listed.firstOrNull { it.id == id } }
                val report = { page = REPORT }
                when {
                    page == REPORT -> ReportPage(app)
                    ended != null -> Afterwards(ended, { back(); SessionService.send(this@MainActivity, SessionService.STOP) }, report)
                    now != null && playing != null -> Player(now, playing) { SessionService.send(this@MainActivity, it) }
                    opened != null -> PracticePage(opened, sound.unheard(), { play(opened.id) }, report)
                    else -> Home(library, app.note, { page = it }, sound::strike, report)
                }
            }
        }
    }

    private companion object {
        const val PAGE = "page"
        const val REPORT = "report"
    }
}
