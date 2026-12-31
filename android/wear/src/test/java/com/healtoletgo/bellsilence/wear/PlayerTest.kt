// A whole sit, much faster than life: the built-in catalog played by a clock that is moved by hand.
package com.healtoletgo.bellsilence.wear

import java.io.File
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerTest {
    private val library = Library.parse(File("src/main/assets/catalog.json").readText())

    private class Fake : Clock, Watch {
        var ms = 0L
        val struck = mutableListOf<Double>()
        val logs = mutableListOf<Strike>()
        val problems = mutableListOf<String>()
        var kept = 0
        var ended: Record? = null
        override fun elapsed() = ms
        override fun wall() = 1_796_000_000_000 + ms
        override fun strike(bell: Bell) { struck.add(bell.t) }
        override fun keep(record: Record) { kept++ }
        override fun end(record: Record) { assertNull(ended); ended = record }
        override fun log(strike: Strike) { logs.add(strike) }
        override fun problem(message: String) { problems.add(message) }

        /** ticks as the service does, until `to` (ms) or the end */
        fun run(p: Player, to: Long = Long.MAX_VALUE) {
            while (p.state == State.playing && ms < to) {
                ms = minOf(to, ms + p.nextTickMs())
                p.tick()
            }
        }
    }

    private fun played(p: Practice): Pair<Fake, Player> {
        val f = Fake()
        return f to Player(p, f, f, "UTC").also { it.start() }
    }

    private fun stretches(r: Record) = r.stretches.map { it.at to it.to }

    @Test fun `every built-in sit strikes every bell on time and ends complete`() {
        assertEquals(7, library.listed.size)
        for (practice in library.practices) {
            val (f, p) = played(practice)
            f.run(p)
            assertEquals(State.complete, p.state)
            assertEquals(practice.bells.map { it.t }, f.struck)
            assertTrue(f.logs.all { it.lateMs <= 1 && it.struck != null })
            assertEquals(emptyList<String>(), f.problems)
            assertEquals(How.complete, f.ended!!.how)
            assertEquals(listOf(0.0 to practice.length), stretches(f.ended!!))
            // written while it played, every 15 s
            assertTrue(f.kept >= practice.length / 16)
        }
    }

    @Test fun `every bell of a practice has its sound, in the form Sound reads`() {
        for (key in library.practices.flatMap { it.bells }.map { it.bell }.toSet())
            assertEquals(22050, wavOf(File("src/main/assets/bells/$key.wav").readBytes()).first)
    }

    @Test fun `every strike has its feel, and it plays as a waveform as long as the feel`() {
        val strikes = library.practices.flatMap { it.bells } + library.bells.map { it.strike }
        for (bell in strikes) {
            val feel = library.feels.getValue(bell.feelKey)
            val (timings, amplitudes) = waveform(feel)
            assertEquals(timings.size, amplitudes.size)
            assertTrue(timings.all { it > 0 } && amplitudes.all { it in 0..255 })
            assertEquals(feel.wave, amplitudes.toList())
            assertTrue(timings.sum() in 20..6000)
        }
    }

    private val sit = Practice("score:x", "X", 600.0, 1, listOf(0.0, 60.0, 120.0, 120.0, 180.0, 600.0).map { Bell(it, "a", 0.0) })

    @Test fun `after a gap only the latest missed bell is struck, and the gap is not played`() {
        val (f, p) = played(sit)
        f.run(p, 30_000)
        f.ms = 150_000
        p.tick()
        f.run(p)
        assertEquals(listOf(0.0, 120.0, 120.0, 180.0, 600.0), f.struck)
        assertEquals(listOf(60.0), f.logs.filter { it.struck == null }.map { it.t })
        assertTrue("Could not keep time: the watch stopped for 120 s." in f.problems)
        assertTrue("Could not strike 1 bell: the watch stopped for 120 s." in f.problems)
        assertTrue("Could not strike bells on time: up to 30 s late." in f.problems)
        assertEquals(listOf(0.0 to 30.0, 150.0 to 600.0), stretches(f.ended!!))
    }

    @Test fun `a gap past the end strikes the last bell and completes`() {
        val (f, p) = played(sit)
        f.ms = 700_000
        p.tick()
        // 180 is the latest one missed, 600 is on time
        assertEquals(listOf(0.0, 180.0, 600.0), f.struck)
        assertEquals(State.complete, p.state)
    }

    @Test fun `a pause holds the practice, and a resume strikes nothing twice`() {
        val (f, p) = played(sit)
        f.run(p, 60_000)
        p.pause()
        f.ms += 500_000
        p.tick()
        assertEquals(60.0, p.at, 0.0)
        p.resume()
        f.run(p)
        assertEquals(sit.bells.map { it.t }, f.struck)
        assertEquals(emptyList<String>(), f.problems)
        assertEquals(listOf(0.0 to 60.0, 60.0 to 600.0), stretches(f.ended!!))
    }

    @Test fun `stopped is kept after 30 s, as the Apple Watch keeps it`() {
        for ((ms, kept) in listOf(29_000L to false, 30_000L to true)) {
            val (f, p) = played(sit)
            f.run(p, ms)
            p.stop()
            assertEquals(How.stopped, f.ended!!.how)
            assertEquals(kept, f.ended!!.kept)
        }
    }

    @Test fun `sessions go oldest first, and one is let go only when the phone is seen to delete it`() {
        val dir = java.nio.file.Files.createTempDirectory("outbox").toFile()
        val ended = File(dir, "ended").apply { mkdirs() }
        File(ended, "002-b.json").writeText("""{"id":"b"}""")
        File(ended, "001-a.json").writeText("""{"id":"a"}""")
        val there = mutableSetOf<String>()
        val puts = mutableListOf<String>()
        val outbox = Outbox(dir, object : Items {
            override fun exists(path: String) = path in there
            override fun put(path: String, bytes: ByteArray) { puts.add(path); there.add(path) }
        })
        outbox.send()
        outbox.send()
        assertEquals(listOf("/session/a"), puts)
        // the Data Layer wiped: no deletion seen, so it goes again
        there.clear()
        outbox.send()
        assertEquals(listOf("/session/a", "/session/a"), puts)
        outbox.took("a")
        there.clear()
        outbox.send()
        assertEquals(listOf("/session/a", "/session/a", "/session/b"), puts)
        outbox.took("b")
        outbox.send()
        assertEquals(0, ended.listFiles()!!.size)
        dir.deleteRecursively()
    }

    @Test fun `a failure waits until the Data Layer has it, over a restart`() {
        val dir = java.nio.file.Files.createTempDirectory("unsent").toFile()
        var up = false
        val puts = mutableListOf<String>()
        val items = object : Items {
            override fun exists(path: String) = false
            override fun put(path: String, bytes: ByteArray) {
                if (!up) throw java.io.IOException("no Data Layer")
                puts.add("$path ${bytes.decodeToString()}")
            }
        }
        Unsent(dir).keep("first", 5)
        Unsent(dir).keep("second", 5)
        org.junit.Assert.assertThrows(java.io.IOException::class.java) { Unsent(dir).send(items) }
        assertTrue(!Unsent(dir).isEmpty)
        up = true
        Unsent(dir).send(items)
        assertEquals(listOf("/problem/5 first", "/problem/6 second"), puts)
        assertTrue(Unsent(dir).isEmpty)
        for (n in 1..30) Unsent(dir).keep("$n", 100L + n)
        assertEquals(20, File(dir, "unsent").listFiles()!!.size)
        dir.deleteRecursively()
    }

    @Test fun `a session of a built-in draw carries the draw to the phone`() {
        val practice = library.draw("score:sit")
        val r = Record("s1", practice.id, practice.drawn, "UTC", mutableListOf(Stretch(0.0, 40.0, 1_000)), How.stopped, 1_000, practice.part)
        assertEquals("score:sit", Record.of(r.json()).json().getJSONObject("part").getString("of"))
    }

    @Test fun `the report's address fits a code a watch can show, and says when it was cut`() {
        val (short, cut) = issueUrl("Could not x: y.", "Build: 1")
        assertTrue(!cut && short.length <= QR_ROOM)
        val (long, wasCut) = issueUrl("Could not keep this session: " + "é ".repeat(300), "Build: 1")
        assertTrue(wasCut && long.length <= QR_ROOM)
    }

    @Test fun `times are written as the app writes them`() {
        assertEquals(listOf("45s", "20m", "2h", "1h 30m"), listOf(45.0, 1200.0, 7200.0, 5400.0).map(::lengthOf))
        assertEquals(listOf("0m:05s", "13m:55s", "1h:00m:05s"), listOf(5.0, 835.0, 3605.0).map(::clock))
    }

    @Test fun `a long passage turns by whole lines, and its last line is reached`() {
        assertEquals(listOf(0), pages(5, 6))
        for ((lines, fit) in listOf(7 to 6, 20 to 5, 3 to 1)) {
            val starts = pages(lines, fit)
            assertEquals(lines, starts.last() + fit)
            assertTrue(starts.zipWithNext().all { (a, b) -> b - a in 1..maxOf(1, fit) })
        }
    }

    @Test fun `a row inside the round screen keeps its size, and one near the edge is made to fit`() {
        assertEquals(1f, fitInCircle(100f, 40f, 0f, 190f))
        val s = fitInCircle(300f, 40f, 140f, 190f)
        assertTrue(s < 1f && s > 0f)
        assertTrue(Math.hypot(150.0 * s, 140.0 + 20 * s) <= 190.5)
        assertEquals(0f, fitInCircle(100f, 40f, 200f, 190f))
    }

    @Test fun `a record is written as the Apple Watch writes it, and an open one ends interrupted`() {
        val fixture = JSONObject(File("../../tests/fixtures/watch-session.json").readText())
        // the same names, and the same values back
        val read = Record.of(fixture)
        assertEquals(fixture.keys().asSequence().toSet(), read.json().keys().asSequence().toSet())
        assertEquals(read, Record.of(JSONObject(read.json().toString())))

        val dir = java.nio.file.Files.createTempDirectory("records").toFile()
        val problems = mutableListOf<String>()
        val records = Records(dir) { doing, _ -> problems.add(doing) }
        val open = Record.of(fixture).apply { how = null }
        assertTrue(!open.json().has("how"))
        records.write(open)
        records.endOpen(5)
        val ended = records.ended.listFiles()!!.single()
        assertEquals(How.interrupted, Record.of(JSONObject(ended.readText())).how)
        assertTrue(!File(dir, "session.json").exists())

        File(dir, "session.json").writeText("{")
        records.endOpen(6)
        assertEquals(listOf("read the last session"), problems)
        assertTrue(File(dir, "session.bad.json").exists())
        dir.deleteRecursively()
    }
}
