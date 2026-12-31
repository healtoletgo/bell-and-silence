// The plainest screens that start and stop a sit: the practices, and the player. The Apple Watch
// app's screens come in a later step (docs/design/wear.md).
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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text

class MainActivity : ComponentActivity() {
    private var asked: String? = null
    // refused: the practice plays, and the watch face will not show it
    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) Problems.say("Could not show the practice on the watch face: notifications are not allowed.")
        asked?.let { SessionService.send(this, SessionService.PLAY, it) }
        asked = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Screens() } }
        sitAsked(intent)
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

    @androidx.compose.runtime.Composable
    private fun Screens() {
        val now = SessionService.now.value
        // back and the swipe stop the session, or leave the app
        val back = { if (SessionService.now.value != null) SessionService.send(this, SessionService.STOP) else finish() }
        BackHandler { back() }
        BasicSwipeToDismissBox(onDismissed = back) { behind ->
            if (behind) return@BasicSwipeToDismissBox
            if (now == null) Practices() else Playing(now)
        }
    }

    @androidx.compose.runtime.Composable
    private fun Practices() {
        val list = rememberTransformingLazyColumnState()
        ScreenScaffold(list) { padding ->
            TransformingLazyColumn(state = list, contentPadding = padding) {
                item { Text("Practices") }
                items((application as App).library.listed) { p ->
                    Button(onClick = { play(p.id) }, modifier = Modifier.fillMaxWidth()) { Text("${p.name} · ${clock(p.length)}") }
                }
                items(Problems.shown) { Text(it, textAlign = TextAlign.Center) }
                if (Problems.shown.isNotEmpty()) item { Button(onClick = Problems::dismiss) { Text("Close") } }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun Playing(now: Now) {
        Column(Modifier.fillMaxSize(), Arrangement.Center, Alignment.CenterHorizontally) {
            Text(now.name, textAlign = TextAlign.Center)
            Text(
                when (now.state) {
                    State.complete -> "complete"
                    State.paused -> "paused · ${clock(now.length - now.at)}"
                    else -> clock(now.length - now.at)
                }
            )
            Problems.shown.lastOrNull()?.let { Text(it, textAlign = TextAlign.Center) }
            if (now.state != State.complete) Button(onClick = {
                SessionService.send(this@MainActivity, if (now.state == State.paused) SessionService.RESUME else SessionService.PAUSE)
            }) { Text(if (now.state == State.paused) "Resume" else "Pause") }
        }
    }
}

/** A time left, as the app writes it: 1:02:03, 2:03. */
fun clock(seconds: Double): String {
    val s = kotlin.math.ceil(maxOf(0.0, seconds)).toLong()
    return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
}
