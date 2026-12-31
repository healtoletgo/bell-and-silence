// The watch's catalog (src/watch-catalog.ts), as built into the app: each practice once for each of
// its draws, and its bells. Its sounds are bells/<key>.wav.
package com.healtoletgo.bellsilence.wear

import org.json.JSONObject

/** A bell at its time (s): its sound's key, and how hard it is struck (dB, 0 the loudest). */
data class Bell(val t: Double, val bell: String, val force: Double)

/** One draw of a practice: what step 1 plays of it, its bells. */
data class Practice(val id: String, val name: String, val length: Double, val drawn: Long, val bells: List<Bell>)

class Library(val practices: List<Practice>) {
    /** Each practice once, in the catalog's order. */
    val listed: List<Practice> get() = practices.distinctBy { it.id }

    /** One of a practice's draws, by chance. */
    fun draw(id: String): Practice =
        practices.filter { it.id == id }.randomOrNull() ?: throw IllegalArgumentException("catalog: no practice $id")

    companion object {
        /** Throws, naming the field, on anything that is not a catalog. */
        fun parse(json: String): Library {
            val list = JSONObject(json).getJSONArray("practices")
            return Library(List(list.length()) { i ->
                val p = list.getJSONObject(i)
                val events = p.getJSONArray("events")
                val bells = (0 until events.length()).map { events.getJSONObject(it) }
                    .filter { it.getString("kind") == "bell" }
                    .map { Bell(it.getDouble("t"), it.getString("bell"), it.getDouble("force")) }
                    .sortedBy { it.t }
                val length = p.getDouble("length")
                require(length > 0) { "catalog: practices[$i].length is $length, not above 0" }
                require(bells.all { it.t >= 0 && it.t <= length }) { "catalog: practices[$i] has a bell outside 0..$length" }
                Practice(p.getString("id"), p.getString("name"), length, p.getLong("drawn"), bells)
            })
        }
    }
}
