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

/** How a strike is felt (src/bells/feel.ts): [seconds after the strike, strength 0..1], and how crisp. */
data class Feel(val points: List<Pair<Double, Double>>, val sharp: Double)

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
                Practice(p.getString("id"), p.getString("name"), length, p.getLong("drawn"), bells, p.getString("notes"), breaths, texts)
            }
            val bells = c.getJSONArray("bells").objects().map {
                Listed(it.getString("id"), it.getString("name"), it.getString("notes"), bell(0.0, it))
            }
            val feels = HashMap<String, Feel>()
            c.optJSONObject("feels")?.let { all ->
                for (key in all.keys()) {
                    val f = all.getJSONObject(key)
                    val points = f.getJSONArray("points")
                    feels[key] = Feel(
                        (0 until points.length()).map { n ->
                            val pair = points.getJSONArray(n)
                            val t = pair.getDouble(0)
                            val strength = pair.getDouble(1)
                            require(t >= 0 && t <= 30 && strength >= 0 && strength <= 1) { "catalog: feels.$key.points[$n] is [$t, $strength]" }
                            t to strength
                        },
                        f.getDouble("sharp"),
                    )
                }
            }
            return Library(practices, bells, feels)
        }
    }
}
