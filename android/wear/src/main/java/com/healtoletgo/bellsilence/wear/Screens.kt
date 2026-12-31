// The screens: Home (practices, bells), a practice, the player, ambient, and what it says afterwards.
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.TransformingLazyColumn
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberTransformingLazyColumnState
import androidx.wear.compose.material3.ScreenScaffold
import androidx.wear.compose.material3.Text
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.delay

/** A length, as the app writes it (src/score/names.ts fmtSeconds): 20m, 2h, 1h 30m, 45s. */
fun lengthOf(seconds: Double): String {
    if (seconds.isInfinite()) return "∞"
    val all = Math.round(seconds)
    if (all < 60) return "${all}s"
    val h = all / 3600
    val m = all / 60 % 60
    val s = all % 60
    return listOfNotNull(if (h > 0) "${h}h" else null, if (m > 0) "${m}m" else null, if (s > 0) "${s}s" else null)
        .joinToString(" ")
}

/** A time left, as the app counts it (fmtClock): 13m:55s, 0m:05s, 1h:00m:05s. */
fun clock(seconds: Double): String {
    if (seconds.isInfinite()) return "∞"
    val s = kotlin.math.ceil(maxOf(0.0, seconds)).toLong()
    val ss = "%02ds".format(s % 60)
    return if (s >= 3600) "%dh:%02dm:%s".format(s / 3600, s / 60 % 60, ss) else "${s / 60}m:$ss"
}

/** A share of the screen's width. */
@Composable
private fun across(share: Float): Dp = (LocalConfiguration.current.screenWidthDp * share).dp

@Composable
fun List(content: TransformingLazyColumnScope.() -> Unit) {
    val state = rememberTransformingLazyColumnState()
    ScreenScaffold(state) { padding ->
        TransformingLazyColumn(Modifier.fillMaxSize(), state = state, contentPadding = padding, content = content)
    }
}

/** A list's row, centred, inside the round edge. */
@Composable
fun Item(content: @Composable () -> Unit) =
    Box(Modifier.fillMaxWidth(), Alignment.Center) {
        Box(Modifier.fitRound().widthIn(max = across(0.8f)), Alignment.Center) { content() }
    }

@Composable
private fun Title(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier, color = Sky.ink, fontFamily = Sky.head, fontSize = 18.sp, textAlign = TextAlign.Center)

@Composable
fun Quiet(text: String, modifier: Modifier = Modifier) =
    Text(text, modifier, color = Sky.muted, fontFamily = Sky.body, fontSize = 14.sp, textAlign = TextAlign.Center)

@Composable
private fun Line(name: String, under: String, onClick: () -> Unit) =
    Column(
        Modifier.clip(RoundedCornerShape(16.dp)).clickable(onClick = onClick)
            .heightIn(min = 48.dp).padding(horizontal = 10.dp, vertical = 2.dp),
        Arrangement.Center, Alignment.CenterHorizontally,
    ) {
        Text(name, color = Sky.ink, fontFamily = Sky.head, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (under.isNotEmpty()) {
            Text(under, color = Sky.muted, fontFamily = Sky.body, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }

@Composable
fun Pill(label: String, onClick: () -> Unit) =
    Box(
        Modifier.clip(RoundedCornerShape(24.dp)).background(Sky.cream).clickable(onClick = onClick)
            .heightIn(min = 48.dp).padding(horizontal = 24.dp),
        Alignment.Center,
    ) { Text(label, color = Sky.onCream, fontFamily = Sky.body, fontSize = 16.sp) }

private enum class Glyph(val label: String) { Pause("Pause"), Resume("Resume"), Done("Done") }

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

/** What went wrong, then Report and Close. */
private fun TransformingLazyColumnScope.problems(report: () -> Unit) {
    items(Problems.shown) { Item { Quiet(it) } }
    if (Problems.shown.isNotEmpty()) {
        item { Item { Pill("Report", report) } }
        item { Item { Pill("Close", Problems::dismiss) } }
    }
}

@Composable
fun Home(library: Library, note: String?, open: (String) -> Unit, strike: (Bell) -> Unit, report: () -> Unit) = List {
    item {
        Item {
            Column(Modifier.padding(top = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Mark(Modifier.width(36.dp).height(26.dp))
                Title("Bell & Silence")
            }
        }
    }
    problems(report)
    item { Item { Quiet("Practices") } }
    items(library.listed) { p -> Item { Line(p.name, lengthOf(p.length)) { open(p.id) } } }
    item { Item { Quiet("Bells") } }
    items(library.bells) { b -> Item { Line(b.name, b.notes) { strike(b.strike) } } }
    if (note != null) item { Item { Quiet(note) } }
}

@Composable
fun PracticePage(practice: Practice, unheard: String?, play: () -> Unit, report: () -> Unit) = List {
    item { Item { Title(practice.name, Modifier.padding(top = 8.dp)) } }
    item { Item { Quiet(lengthOf(practice.length)) } }
    item {
        Item { BellLine(practice.bells.map { (it.t / practice.length).toFloat() }.distinct(), Modifier.width(across(0.6f)).height(8.dp)) }
    }
    if (practice.notes.isNotEmpty()) item { Item { Quiet(practice.notes) } }
    if (unheard != null) item { Item { Quiet(unheard) } }
    item { Item { Pill("Play", play) } }
    problems(report)
}

/**
 * The player: the picture, the practice's name or its words, the time left, and Pause, or Resume and Done.
 * While words show and it plays, the count and Pause step back; a tap brings them for a few seconds.
 */
@Composable
fun Player(now: Now, practice: Practice, send: (String) -> Unit) {
    var frame by remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    var asked by remember { mutableLongStateOf(0L) }
    var called by remember { mutableStateOf(false) }
    // the breath moves between the service's ticks; without one, the ticks are enough
    LaunchedEffect(now.state, practice) {
        while (now.state == State.playing && practice.breaths.isNotEmpty()) {
            delay(50)
            frame = SystemClock.elapsedRealtime()
        }
    }
    LaunchedEffect(asked) {
        if (asked != 0L) {
            called = true
            delay(CALLED_MS)
            called = false
        }
    }
    val at = if (now.state == State.playing) minOf(now.length, now.at + maxOf(0L, frame - now.stamp) / 1000.0) else now.at
    val playing = now.state == State.playing
    val index = practice.texts.indexOfLast { it.t <= at }
    val text = practice.texts.getOrNull(index)?.value?.ifEmpty { null }
    val progress = if (text == null) 0f else {
        val from = practice.texts[index].t
        val to = practice.texts.getOrNull(index + 1)?.t ?: now.length
        ((at - from) / maxOf(1.0, to - from)).toFloat()
    }
    val controls = text == null || !playing || called
    Box(Modifier.fillMaxSize().clickable(enabled = text != null, interactionSource = null, indication = null) {
        asked = SystemClock.elapsedRealtime()
    }) {
        Picture(
            (at / now.length).toFloat(),
            practice.bells.map { (it.t / now.length).toFloat() }.distinct(),
            if (now.state == State.complete) null else practice.breath(at)?.toFloat(),
        )
        if (!controls && text != null) {
            Words(text, progress, Modifier.align(Alignment.Center).width(across(0.70f)).height(across(0.58f)))
        } else {
            Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(across(0.14f)))
                Box(Modifier.weight(1f).width(across(0.66f)), Alignment.Center) {
                    if (text == null) Title(now.name) else Words(text, progress, Modifier.fillMaxSize())
                }
                // a failure, or what is to be said once at Play
                // an older failure stays on Home: it is not said over a new practice
                (now.note ?: Problems.shown.drop(now.before).lastOrNull())?.let {
                    Text(
                        it, Modifier.width(across(0.7f)), color = Sky.accent, fontFamily = Sky.body, fontSize = 12.sp,
                        textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(
                    clock(if (now.length.isInfinite()) at else now.length - at) + if (now.state == State.paused) " · paused" else "",
                    color = Sky.ink, fontFamily = Sky.head, fontSize = 17.sp,
                )
                Row(Modifier.padding(top = 2.dp, bottom = across(0.06f))) {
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
}

private const val CALLED_MS = 5000L

/** Ambient: the time of day, the practice, the arc and the time left, redrawn a minute at a time. */
@Composable
fun Ambient(now: Now, at: Double) {
    Box(Modifier.fillMaxSize().background(Color.Black), Alignment.Center) {
        Dimmed((at / now.length).toFloat())
        Column(Modifier.width(across(0.66f)), horizontalAlignment = Alignment.CenterHorizontally) {
            Quiet(LocalTime.now().format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)))
            Title(now.name)
            // to the minute: it is not redrawn sooner
            Quiet(
                if (now.state == State.paused) "Paused" else lengthOf(maxOf(1.0, kotlin.math.ceil((now.length - at) / 60)) * 60),
            )
        }
    }
}

/** What it says after a practice played to its end. */
@Composable
fun Afterwards(ended: Ended, done: () -> Unit, report: () -> Unit) = List {
    item { Item { Title(ended.name, Modifier.padding(top = 8.dp)) } }
    item { Item { Quiet("Complete") } }
    item { Item { Quiet(lengthOf(ended.played)) } }
    item { Item { Pill("Done", done) } }
    problems(report)
}
