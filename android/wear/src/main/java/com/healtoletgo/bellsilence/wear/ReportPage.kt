package com.healtoletgo.bellsilence.wear

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.items
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import java.time.Instant

@Composable
private fun Code(address: String) {
    // a square that fits inside the round screen
    val side = (LocalConfiguration.current.screenWidthDp * 0.66f).dp
    // margin 2: the white around it a camera needs
    val bits = remember(address) {
        QRCodeWriter().encode(address, BarcodeFormat.QR_CODE, 0, 0, mapOf(EncodeHintType.MARGIN to 2))
    }
    Canvas(Modifier.size(side)) {
        drawRect(Color.White)
        val one = size.width / bits.width
        for (y in 0 until bits.height) for (x in 0 until bits.width) {
            if (bits[x, y]) drawRect(Color.Black, Offset(x * one, y * one), Size(one + 0.5f, one + 0.5f))
        }
    }
}

/** Words as short lines, each a row of the list: a long block could not stay inside a round screen. */
fun lines(text: String, most: Int = 24): kotlin.collections.List<String> = text.lines().flatMap { line ->
    val out = mutableListOf("")
    for (word in line.trim().split(' ')) {
        for (piece in word.chunked(most)) {
            if (out.last().isNotEmpty() && out.last().length + 1 + piece.length > most) out.add("")
            out[out.lastIndex] = (out.last() + " " + piece).trim()
        }
    }
    out.filter { it.isNotEmpty() }
}

@Composable
fun ReportPage(app: App) {
    var phone by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(Unit) { app.link.connected { phone = it } }
    val words = Problems.shown.joinToString("\n")
    val about = remember { "Build: ${app.link.build()}\nOn: ${app.link.device()}\n${app.battery()}\nAt: ${Instant.now()}" }
    val (address, cut) = issueUrl(words, about)
    val said = lines("$words\n$about\n${Problems.details()}")
    // made once it is known whether a phone is there: a code put above what already shows would be out of sight
    if (phone != null) List {
        item { Item { Quiet("Report") } }
        if (phone == true) item { Item { Quiet("Sent to your phone.") } }
        if (phone == false && words.isNotEmpty()) {
            item { Box(Modifier.fillMaxWidth(), Alignment.Center) { Code(address) } }
            if (cut) item { Item { Quiet("The error’s details were cut to fit.") } }
        }
        items(said) { Item { Quiet(it) } }
    }
}
