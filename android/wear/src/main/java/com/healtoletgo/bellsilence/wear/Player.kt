// A practice played: its bells at their times, kept by a clock that runs through sleep, and the record
// of it. Pure (no Android), so a whole sit is tested much faster than life; SessionService drives it.
package com.healtoletgo.bellsilence.wear

import kotlin.math.ceil

interface Clock {
    /** ms since the watch started, sleep included: where the practice is */
    fun elapsed(): Long
    /** ms since 1970: only stamps what is recorded */
    fun wall(): Long
}

enum class State { playing, paused, complete, left }

/** A bell's time: when it was due (wall ms), when it was struck (null: it was not), and how late. */
data class Strike(val session: String, val t: Double, val bell: String, val due: Long, val struck: Long?, val lateMs: Long)

/** What the player asks of the watch. */
interface Watch {
    fun strike(bell: Bell)
    fun keep(record: Record)
    fun end(record: Record)
    fun log(strike: Strike)
    fun problem(message: String)
}

class Player(val practice: Practice, private val clock: Clock, private val watch: Watch, tz: String) {
    var state = State.playing
        private set
    private var held = 0.0
    private var since = clock.elapsed()
    private var ticked = since
    private var reached = 0.0
    private var next = 0
    private var latest = 0L
    private var missed = 0
    val record = clock.wall().let { now ->
        Record(Record.newId(now), practice.id, practice.drawn, tz, mutableListOf(Stretch(0.0, 0.0, now)), null, now, practice.part)
    }

    /** Where the practice is, seconds. */
    val at: Double
        get() = when (state) {
            State.playing -> position(clock.elapsed())
            State.complete -> practice.length
            else -> held
        }

    private fun position(now: Long) = minOf(practice.length, held + (now - since) / 1000.0)

    fun start() {
        watch.keep(record)
        tick()
    }

    fun tick() {
        if (state != State.playing) return
        val now = clock.elapsed()
        val gap = now - ticked
        ticked = now
        val pos = position(now)
        val stopped = gap > GAP_MS
        if (stopped) {
            watch.problem("Could not keep time: the watch stopped for ${gap / 1000} s.")
            // what passed did not play: the stretch ends where it was, and another begins here
            record.reach(reached, clock.wall())
            record.begin(pos, clock.wall())
        }
        reached = pos
        strikeDue(pos, stopped, gap)
        if (pos >= practice.length) {
            state = State.complete
            record.reach(practice.length, clock.wall())
            record.close(How.complete)
            watch.end(record)
        } else if (stopped || clock.wall() - record.written >= Record.CHECKPOINT_MS) {
            record.reach(pos, clock.wall())
            watch.keep(record)
        }
    }

    /** Every bell that is due: those on time, and of the late ones only the latest. */
    private fun strikeDue(pos: Double, stopped: Boolean, gap: Long) {
        val from = next
        while (next < practice.bells.size && practice.bells[next].t <= pos) next++
        if (next == from) return
        val due = practice.bells.subList(from, next)
        val lastLate = due.lastOrNull { pos - it.t > LATE_S }?.t
        var dropped = 0
        for (b in due) {
            val late = ((pos - b.t) * 1000).toLong()
            val wall = clock.wall()
            if (pos - b.t > LATE_S && b.t != lastLate) {
                dropped++
                watch.log(Strike(record.id, b.t, b.bell, wall - late, null, late))
                continue
            }
            val before = clock.elapsed()
            watch.strike(b)
            val took = clock.elapsed() - before
            watch.log(Strike(record.id, b.t, b.bell, wall - late, wall + took, late + took))
            if (late + took > LATE_S * 1000 && late + took > latest) {
                latest = late + took
                watch.problem("Could not strike bells on time: up to ${ceil(latest / 1000.0).toInt()} s late.")
            }
        }
        if (dropped > 0) {
            missed += dropped
            val why = if (stopped) "the watch stopped for ${gap / 1000} s" else "they were over ${LATE_S.toInt()} s late"
            watch.problem("Could not strike $missed ${if (missed == 1) "bell" else "bells"}: $why.")
        }
    }

    /** How long until the next tick is wanted (ms): the next bell or the end, and never over a second. */
    fun nextTickMs(): Long {
        val t = practice.bells.getOrNull(next)?.t ?: practice.length
        return ceil((t - at) * 1000).toLong().coerceIn(1, 1000)
    }

    fun pause() {
        if (state != State.playing) return
        tick()
        if (state != State.playing) return
        held = position(clock.elapsed())
        state = State.paused
        record.reach(held, clock.wall())
        watch.keep(record)
    }

    fun resume() {
        if (state != State.paused) return
        since = clock.elapsed()
        ticked = since
        state = State.playing
        record.begin(held, clock.wall())
        watch.keep(record)
    }

    /** Left before the end: stopped where it was. */
    fun stop() {
        if (state == State.playing) tick()
        if (state == State.complete || state == State.left) return
        if (state == State.playing) {
            held = position(clock.elapsed())
            record.reach(held, clock.wall())
        }
        state = State.left
        record.close(How.stopped)
        watch.end(record)
    }

    companion object {
        /** a bell later than this is late */
        const val LATE_S = 1.0
        /** no tick for this long: the watch was stopped, and what passed did not play */
        const val GAP_MS = 30_000L
    }
}
