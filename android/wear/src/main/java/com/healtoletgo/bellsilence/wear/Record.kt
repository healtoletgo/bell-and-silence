// What the watch alone knows of a session it played, in the Apple Watch app's format and by its rules
// (ios/App/Watch/Player.swift `Record`; src/time/watch.ts `WatchRecord`).
package com.healtoletgo.bellsilence.wear

import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** How a session ended, in the app's words (src/time/session.ts How). */
enum class How { complete, stopped, interrupted }

/** A stretch that played: from a position to a position (s), begun at a wall instant (ms since 1970). */
data class Stretch(val at: Double, var to: Double, val wall: Long)

data class Record(
    val id: String,
    val of: String,
    val drawn: Long,
    val tz: String,
    val stretches: MutableList<Stretch>,
    var how: How?,
    var written: Long,
    /** the draw itself, of a built-in practice: the phone never laid it out */
    val part: String? = null,
) {
    /** a stretch begins (Resume): open again */
    fun begin(at: Double, now: Long) {
        stretches.add(Stretch(at, at, now))
        how = null
        written = now
    }

    /** the last stretch has reached `pos` */
    fun reach(pos: Double, now: Long) {
        stretches.lastOrNull()?.let { it.to = maxOf(it.to, pos) }
        written = now
    }

    fun close(how: How) {
        this.how = how
    }

    /** Whether it is kept: it played KEEP_S (pauses not counted) or to its end. */
    val kept: Boolean get() = how == How.complete || stretches.sumOf { it.to - it.at } >= KEEP_S

    fun json(): JSONObject = JSONObject()
        .put("id", id).put("of", of).put("drawn", drawn).put("tz", tz)
        .put("stretches", JSONArray(stretches.map { JSONObject().put("at", it.at).put("to", it.to).put("wall", it.wall) }))
        // none while open, as the Apple Watch writes it
        .putOpt("how", how?.name)
        .put("written", written)
        .putOpt("part", part?.let(::JSONObject))

    companion object {
        /** as session.ts CHECKPOINT_MS: how often the open session is written while it plays */
        const val CHECKPOINT_MS = 15_000L
        /** as session.ts KEEP_S */
        const val KEEP_S = 30.0

        /** A new session id, as session.ts sessionId: `s`, the time and five random characters, in base 36. */
        fun newId(now: Long): String = "s" + now.toString(36) + (0 until 60_466_176).random().toString(36).padStart(5, '0')

        fun of(json: JSONObject): Record {
            val s = json.getJSONArray("stretches")
            return Record(
                json.getString("id"), json.getString("of"), json.getLong("drawn"), json.getString("tz"),
                MutableList(s.length()) { i ->
                    val x = s.getJSONObject(i)
                    Stretch(x.getDouble("at"), x.getDouble("to"), x.getLong("wall"))
                },
                if (json.has("how")) How.valueOf(json.getString("how")) else null,
                json.getLong("written"),
                json.optJSONObject("part")?.toString(),
            )
        }
    }
}

/** The sessions on this watch: the open one (session.json), and those ended and not yet sent (ended/). */
class Records(private val dir: File, private val problem: (String, Throwable) -> Unit) {
    private val open = File(dir, "session.json")
    val ended = File(dir, "ended")

    private fun put(file: File, text: String) {
        val tmp = File(file.path + ".tmp")
        tmp.writeText(text)
        if (!tmp.renameTo(file)) throw IOException("could not rename ${tmp.name} to ${file.name}")
    }

    fun write(r: Record) {
        try {
            put(open, r.json().toString())
        } catch (e: IOException) {
            problem("keep this session", e)
        }
    }

    /** A session ended: among the ended and no longer open. One not kept is let go. */
    fun end(r: Record, now: Long) {
        try {
            if (r.kept) {
                if (!ended.isDirectory && !ended.mkdirs()) throw IOException("could not make ${ended.path}")
                put(File(ended, "%015d-%s.json".format(now, r.id)), r.json().toString())
            }
            if (open.exists() && !open.delete()) throw IOException("could not delete ${open.name}")
        } catch (e: IOException) {
            problem("keep this session", e)
        }
    }

    /** The one left open (the app was ended while it played): interrupted where it was last written. */
    fun endOpen(now: Long): Boolean {
        if (!open.exists()) return false
        val r = try {
            Record.of(JSONObject(open.readText()))
        } catch (e: Exception) {
            if (e !is IOException && e !is JSONException && e !is IllegalArgumentException) throw e
            // set aside, not deleted: it can still be looked at
            if (!open.renameTo(File(dir, "session.bad.json"))) problem("set aside an unreadable session", IOException(open.path))
            problem("read the last session", e)
            return true
        }
        if (r.how == null) r.close(How.interrupted)
        end(r, now)
        return true
    }
}
