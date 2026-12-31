// The watch's catalog (src/watch-catalog.ts): the one built into the app (each practice once for each
// of its draws), or the phone's once it has sent one. Its sounds are bells/<key>.wav.
package com.healtoletgo.bellsilence.wear

import org.json.JSONArray
import org.json.JSONObject

/** A bell at its time (s): its sound's key, and how hard it is struck (dB, 0 the loudest). */
data class Bell(val t: Double, val bell: String, val force: Double) {
    val feelKey get() = "$bell/${if (force == Math.rint(force)) force.toLong() else force}"
}

/** A breath's pattern: seconds in, held in, out, held out. */
data class Pattern(val inhale: Double, val holdIn: Double, val exhale: Double, val holdOut: Double)

/** What holds from its time until the next of its kind (a breath of null guides none). */
data class From<T>(val t: Double, val value: T)

/** One draw of a practice: what the watch plays of it. */
data class Practice(
    val id: String,
    val name: String,
    val length: Double,
    val drawn: Long,
    val bells: List<Bell>,
    val notes: String = "",
    val breaths: List<From<Pattern?>> = emptyList(),
    val texts: List<From<String>> = emptyList(),
    /** a built-in draw's own account of what it lays out (src/time/session.ts Played), for the phone */
    val part: String? = null,
) {
    /** The text showing at `at` seconds, or null. */
    fun text(at: Double): String? = texts.lastOrNull { it.t <= at }?.value?.ifEmpty { null }

    /** The breath at `at`, 0 out .. 1 in; null when none is guided. */
    fun breath(at: Double): Double? {
        val from = breaths.lastOrNull { it.t <= at } ?: return null
        val p = from.value ?: return null
        val cycle = p.inhale + p.holdIn + p.exhale + p.holdOut
        if (cycle <= 0) return null
        val u = (at - from.t) % cycle
        val ease = { x: Double -> 0.5 - 0.5 * kotlin.math.cos(Math.PI * x.coerceIn(0.0, 1.0)) }
        return when {
            u < p.inhale -> ease(u / p.inhale)
            u < p.inhale + p.holdIn -> 1.0
            u < p.inhale + p.holdIn + p.exhale -> 1 - ease((u - p.inhale - p.holdIn) / p.exhale)
            else -> 0.0
        }
    }
}

/** A bell of the Bells list: struck by a tap. */
data class Listed(val id: String, val name: String, val notes: String, val strike: Bell)

/** How a strike is felt (src/bells/feel.ts): a strength 0..255 every STEP_MS, and the pulse (ms) of a motor with none. */
data class Feel(val wave: List<Int>, val pulse: Long)

class Library(
    val practices: List<Practice>,
    val bells: List<Listed> = emptyList(),
    val feels: Map<String, Feel> = emptyMap(),
) {
    /** Each practice once, in the catalog's order. */
    val listed: List<Practice> get() = practices.distinctBy { it.id }

    /** One of a practice's draws, by chance. */
    fun draw(id: String): Practice =
        practices.filter { it.id == id }.randomOrNull() ?: throw IllegalArgumentException("catalog: no practice $id")

    companion object {
        private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }

        private fun bell(t: Double, o: JSONObject) = Bell(t, o.getString("bell"), o.getDouble("force"))

        /** Throws, naming the field, on anything that is not a catalog. */
        fun parse(json: String): Library {
            val c = JSONObject(json)
            val practices = c.getJSONArray("practices").objects().mapIndexed { i, p ->
                val events = p.getJSONArray("events").objects()
                fun of(kind: String) = events.filter { it.getString("kind") == kind }.sortedBy { it.getDouble("t") }
                val bells = of("bell").map { bell(it.getDouble("t"), it) }
                // null: a practice with no end (∞), which the phone's JSON writes so
                require(p.has("length")) { "catalog: practices[$i] has no length" }
                val length = if (p.isNull("length")) Double.POSITIVE_INFINITY else p.getDouble("length")
                require(length > 0) { "catalog: practices[$i].length is $length, not above 0" }
                require(bells.all { it.t >= 0 && it.t <= length }) { "catalog: practices[$i] has a bell outside 0..$length" }
                val breaths = of("breath").map { e ->
                    val b = if (e.isNull("pattern")) null else e.getJSONObject("pattern")
                    From(e.getDouble("t"), b?.let {
                        Pattern(it.getDouble("inhale"), it.getDouble("holdIn"), it.getDouble("exhale"), it.getDouble("holdOut"))
                    })
                }
                val texts = of("text").map { From(it.getDouble("t"), it.getString("text")) }
                Practice(p.getString("id"), p.getString("name"), length, p.getLong("drawn"), bells, p.getString("notes"), breaths, texts, p.optJSONObject("part")?.toString())
            }
            val bells = c.getJSONArray("bells").objects().map {
                Listed(it.getString("id"), it.getString("name"), it.getString("notes"), bell(0.0, it))
            }
            val feels = HashMap<String, Feel>()
            c.optJSONObject("feels")?.let { all ->
                for (key in all.keys()) {
                    val f = all.getJSONObject(key)
                    val w = f.getJSONArray("wave")
                    val wave = (0 until w.length()).map { n ->
                        val a = w.getInt(n)
                        require(a in 0..255) { "catalog: feels.$key.wave[$n] is $a, not 0..255" }
                        a
                    }
                    require(wave.size in 1..300) { "catalog: feels.$key.wave has ${wave.size}, not 1 to 300" }
                    val pulse = f.getLong("pulse")
                    require(pulse in 1..200) { "catalog: feels.$key.pulse is $pulse, not 1 to 200" }
                    feels[key] = Feel(wave, pulse)
                }
            }
            return Library(practices, bells, feels)
        }
    }
}
