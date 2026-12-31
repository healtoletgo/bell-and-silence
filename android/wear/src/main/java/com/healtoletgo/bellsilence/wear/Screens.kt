// The screens: Home (practices, bells), a practice, the player, and what it says afterwards.
package com.healtoletgo.bellsilence.wear

import android.os.SystemClock
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.delay

/** A time left, as the new look writes it: 1h:59m, 12m:24s, 45s. */
fun clock(seconds: Double): String {
    val s = kotlin.math.ceil(maxOf(0.0, seconds)).toLong()
    return when {
        s >= 3600 -> "%dh:%02dm".format(s / 3600, s / 60 % 60)
        s >= 60 -> "%dm:%02ds".format(s / 60, s % 60)
        else -> "${s}s"
    }
}

@Composable
private fun List(content: TransformingLazyColumnScope.() -> Unit) {
    val state = rememberTransformingLazyColumnState()
    ScreenScaffold(state) { padding ->
        TransformingLazyColumn(state = state, contentPadding = padding, content = content)
    }
}

@Composable
private fun Title(text: String) =
    Text(text, Modifier.fillMaxWidth(), color = Sky.ink, fontFamily = Sky.head, fontSize = 17.sp, textAlign = TextAlign.Center)

@Composable
private fun Quiet(text: String) =
    Text(text, Modifier.fillMaxWidth().padding(vertical = 2.dp), color = Sky.muted, fontSize = 13.sp, textAlign = TextAlign.Center)

@Composable
private fun Line(name: String, under: String, onClick: () -> Unit) =
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick)
            .heightIn(min = 48.dp).padding(horizontal = 8.dp, vertical = 4.dp),
        Arrangement.Center,
    ) {
        Text(name, color = Sky.ink, fontFamily = Sky.head, fontSize = 16.sp)
        if (under.isNotEmpty()) Text(under, color = Sky.muted, fontSize = 12.sp, maxLines = 1)
    }

@Composable
fun Pill(label: String, onClick: () -> Unit) =
    Box(
        Modifier.clip(RoundedCornerShape(24.dp)).background(Sky.cream).clickable(onClick = onClick)
            .heightIn(min = 48.dp).padding(horizontal = 24.dp),
        Alignment.Center,
    ) { Text(label, color = Sky.onCream, fontSize = 15.sp) }

enum class Glyph(val label: String) { Pause("Pause"), Resume("Resume"), Done("Done") }

/** The player's round cream button, its glyph drawn in line. */
@Composable
private fun Round(glyph: Glyph, onClick: () -> Unit) =
    Box(
        Modifier.size(48.dp).clip(CircleShape).background(Sky.cream).clickable(onClick = onClick)
            .semantics { contentDescription = glyph.label },
        Alignment.Center,
    ) { Canvas(Modifier.size(20.dp)) { draw(glyph) } }

private fun DrawScope.draw(glyph: Glyph) {
    val w = size.width
    when (glyph) {
        Glyph.Pause -> for (x in listOf(0.22f, 0.6f)) drawRect(Sky.onCream, Offset(w * x, w * 0.12f), Size(w * 0.18f, w * 0.76f))
        Glyph.Resume -> drawPath(Path().apply {
            moveTo(w * 0.24f, w * 0.1f)
            lineTo(w * 0.86f, w * 0.5f)
            lineTo(w * 0.24f, w * 0.9f)
            close()
        }, Sky.onCream)
        Glyph.Done -> drawPath(Path().apply {
            moveTo(w * 0.12f, w * 0.54f)
            lineTo(w * 0.4f, w * 0.8f)
            lineTo(w * 0.9f, w * 0.24f)
        }, Sky.onCream, style = Stroke(w * 0.13f, cap = StrokeCap.Round))
    }
}

/** What went wrong, each with Report beside, and Close for them all. */
private fun TransformingLazyColumnScope.problems(report: () -> Unit) {
    items(Problems.shown) { Quiet(it) }
    if (Problems.shown.isNotEmpty()) item {
        Row(Modifier.fillMaxWidth(), Arrangement.Center) {
            Pill("Report", report)
            Spacer(Modifier.width(6.dp))
            Pill("Close", Problems::dismiss)
        }
    }
}

@Composable
fun Home(library: Library, note: String?, open: (String) -> Unit, strike: (Bell) -> Unit, report: () -> Unit) = List {
    item {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Mark(Modifier.width(36.dp).height(26.dp))
            Title("Bell & Silence")
        }
    }
    problems(report)
    item { Quiet("Practices") }
    items(library.listed) { p -> Line(p.name, clock(p.length)) { open(p.id) } }
    item { Quiet("Bells") }
    items(library.bells) { b -> Line(b.name, b.notes) { strike(b.strike) } }
    if (note != null) item { Quiet(note) }
}

@Composable
fun PracticePage(practice: Practice, unheard: String?, play: () -> Unit, report: () -> Unit) = List {
    item { Title(practice.name) }
    item { Quiet(clock(practice.length)) }
    if (practice.notes.isNotEmpty()) item { Quiet(practice.notes) }
    if (unheard != null) item { Quiet(unheard) }
    item { Box(Modifier.fillMaxWidth(), Alignment.Center) { Pill("Play", play) } }
    problems(report)
}

/** The player: the picture, the practice's name or its text, the time left, and Pause, or Resume and Done. */
@Composable
fun Player(now: Now, practice: Practice, send: (String) -> Unit) {
    var frame by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    // the breath moves between the service's ticks; without one, the ticks are enough
    LaunchedEffect(now.state, practice) {
        while (now.state == State.playing && practice.breaths.isNotEmpty()) {
            delay(50)
            frame = SystemClock.elapsedRealtime()
        }
    }
    val at = if (now.state == State.playing) minOf(now.length, now.at + maxOf(0L, frame - now.stamp) / 1000.0) else now.at
    val playing = now.state == State.playing
    Box(Modifier.fillMaxSize()) {
        Picture(
            (at / now.length).toFloat(),
            practice.bells.map { (it.t / now.length).toFloat() }.distinct(),
            if (now.state == State.complete) null else practice.breath(at)?.toFloat(),
        )
        Column(Modifier.fillMaxSize().padding(horizontal = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.weight(1f).padding(top = 34.dp), Alignment.Center) {
                val text = practice.text(at)
                if (text == null) Title(now.name) else Text(
                    text, Modifier.verticalScroll(rememberScrollState()),
                    color = Sky.ink, fontFamily = Sky.head, fontSize = 13.sp, textAlign = TextAlign.Center,
                )
            }
            if (now.state == State.paused) Quiet("paused")
            Text(clock(now.length - at), color = Sky.ink, fontFamily = Sky.head, fontSize = 18.sp)
            Problems.shown.lastOrNull()?.let {
                Text(it, color = Sky.accent, fontSize = 11.sp, textAlign = TextAlign.Center, maxLines = 2)
            }
            Row(Modifier.padding(top = 4.dp, bottom = 14.dp)) {
                Round(if (playing) Glyph.Pause else Glyph.Resume) {
                    send(if (playing) SessionService.PAUSE else SessionService.RESUME)
                }
                if (!playing) {
                    Spacer(Modifier.width(12.dp))
                    Round(Glyph.Done) { send(SessionService.STOP) }
                }
            }
        }
    }
}

/** What it says after a practice played to its end. */
@Composable
fun Afterwards(ended: Ended, done: () -> Unit, report: () -> Unit) = List {
    item { Title(ended.name) }
    item { Quiet("complete") }
    item { Quiet(clock(ended.played)) }
    item { Box(Modifier.fillMaxWidth(), Alignment.Center) { Pill("Done", done) } }
    problems(report)
}
