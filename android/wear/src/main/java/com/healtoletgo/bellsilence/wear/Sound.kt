// A bell, heard from the watch and felt on the wrist.
package com.healtoletgo.bellsilence.wear

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibratorManager
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** A mono 16-bit WAV's rate and samples, as watch-sound.ts writes them; throws on anything else. */
fun wavOf(bytes: ByteArray): Pair<Int, ByteArray> {
    val b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    require(bytes.size > 44 && String(bytes, 0, 4) == "RIFF" && String(bytes, 8, 4) == "WAVE") { "not a WAV file" }
    var at = 12
    var rate = 0
    while (at + 8 <= bytes.size) {
        val name = String(bytes, at, 4)
        val size = b.getInt(at + 4)
        require(size >= 0 && at + 8L + size <= bytes.size) { "a WAV cut short at its $name chunk" }
        if (name == "fmt ") {
            require(b.getShort(at + 8).toInt() == 1 && b.getShort(at + 10).toInt() == 1 && b.getShort(at + 22).toInt() == 16) {
                "a WAV that is not mono 16-bit PCM"
            }
            rate = b.getInt(at + 12)
        }
        if (name == "data") {
            require(rate > 0 && size > 0) { "a WAV with no format or no sound" }
            return rate to bytes.copyOfRange(at + 8, at + 8 + size)
        }
        at += 8 + size + (size and 1)
    }
    throw IllegalArgumentException("a WAV with no data chunk")
}

/**
 * A feel as Android's waveform: each point's strength until the next. A round strike (sharpness low)
 * swells in over at most 60 ms; a crisp one begins at its strength.
 */
fun waveform(feel: Feel): Pair<LongArray, IntArray> {
    val timings = mutableListOf<Long>()
    val amplitudes = mutableListOf<Int>()
    fun add(ms: Long, strength: Double) {
        if (ms <= 0) return
        timings.add(ms)
        amplitudes.add((strength * 255).roundToInt().coerceIn(0, 255))
    }
    val first = feel.points.first().second
    val swell = (60 * (1 - feel.sharp.coerceIn(0.0, 1.0))).toLong()
    add(swell / 2, first / 3)
    add(swell - swell / 2, first * 2 / 3)
    for ((from, to) in feel.points.zipWithNext()) add(((to.first - from.first) * 1000).roundToLong(), from.second)
    // a feel of one point is a tap
    if (timings.isEmpty()) add(120, first)
    return timings.toLongArray() to amplitudes.toIntArray()
}

class Sound(private val context: Context, private val feels: () -> Map<String, Feel>) {
    private val tracks = HashMap<String, AudioTrack>()
    private val vibrator = context.getSystemService(VibratorManager::class.java).defaultVibrator
    private val main = Handler(Looper.getMainLooper())
    private val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

    /** Ready the sounds a practice needs, so each plays on its time. */
    fun prepare(keys: Set<String>) {
        for (k in keys) if (k !in tracks) {
            try {
                // the phone's, else the one built in
                val sent = File(context.filesDir, "bells/$k.wav")
                val bytes = if (sent.exists()) sent.readBytes() else context.assets.open("bells/$k.wav").use { it.readBytes() }
                val (rate, pcm) = wavOf(bytes)
                val track = AudioTrack.Builder()
                    .setAudioAttributes(attributes)
                    .setAudioFormat(
                        AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
                    )
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(pcm.size)
                    .build()
                val wrote = track.write(pcm, 0, pcm.size)
                if (wrote != pcm.size) {
                    track.release()
                    throw IOException("the audio took $wrote of ${pcm.size} bytes")
                }
                tracks[k] = track
            } catch (e: Exception) {
                Problems.add("open a bell's sound", e)
            }
        }
    }

    /** One strike: felt and heard together. */
    fun strike(bell: Bell) {
        feel(bell)
        prepare(setOf(bell.bell))
        // one that could not be opened has been said
        val track = tracks[bell.bell] ?: return
        try {
            unheard()?.let { Problems.say("Could not sound a bell: ${it.substringBefore('.').replaceFirstChar(Char::lowercase)}.") }
            // from its start again, if it was struck before
            if (track.playState != AudioTrack.PLAYSTATE_STOPPED) track.stop()
            check(track.reloadStaticData() == AudioTrack.SUCCESS) { "the sound could not be rewound" }
            val gain = 10.0.pow(minOf(0.0, bell.force) / 20).toFloat()
            check(track.setVolume(gain) == AudioTrack.SUCCESS) { "its loudness $gain was refused" }
            track.play()
            main.postDelayed({
                // still this strike's track, and nothing has come out of it
                if (tracks[bell.bell] === track && track.playState == AudioTrack.PLAYSTATE_PLAYING && track.playbackHeadPosition == 0)
                    Problems.add("sound a bell", IllegalStateException("the sound did not start within 1 s"))
            }, 1000)
        } catch (e: IllegalStateException) {
            Problems.add("sound a bell", e)
        }
    }

    /** The bell's own feel (src/bells/feel.ts); one pulse on a motor with no strengths, or for a bell with no feel. */
    private fun feel(bell: Bell) {
        try {
            check(vibrator.hasVibrator()) { "this watch has no vibrator" }
            val feel = feels()[bell.feelKey]
            val effect = if (feel != null && vibrator.hasAmplitudeControl()) {
                val (timings, amplitudes) = waveform(feel)
                VibrationEffect.createWaveform(timings, amplitudes, -1)
            } else {
                VibrationEffect.createOneShot(120, VibrationEffect.DEFAULT_AMPLITUDE)
            }
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } catch (e: RuntimeException) {
            Problems.add("feel a bell", e)
        }
    }

    /** Why a bell would not be heard, said before Play; null when it can be. */
    fun unheard(): String? {
        val audio = context.getSystemService(AudioManager::class.java)
        return when {
            audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).none { it.type != AudioDeviceInfo.TYPE_TELEPHONY } ->
                "This watch has no speaker. Bells are felt only."
            audio.getStreamVolume(AudioManager.STREAM_MUSIC) == 0 -> "Volume is off. Bells are felt only."
            else -> null
        }
    }

    fun hush() {
        vibrator.cancel()
        tracks.values.forEach { it.pause() }
    }

    fun release() {
        main.removeCallbacksAndMessages(null)
        vibrator.cancel()
        tracks.values.forEach { it.release() }
        tracks.clear()
    }
}
