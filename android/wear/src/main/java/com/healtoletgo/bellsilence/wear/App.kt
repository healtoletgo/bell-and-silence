package com.healtoletgo.bellsilence.wear

import android.app.Application
import java.io.File

class App : Application() {
    lateinit var records: Records
        private set
    lateinit var library: Library
        private set

    /** what Home says about where sessions go, when they go nowhere */
    var note: String? = null
        private set

    override fun onCreate() {
        super.onCreate()
        Problems.open(filesDir)
        records = Records(filesDir, Problems::add)
        // one left open ends, interrupted, before any other begins
        records.endOpen(System.currentTimeMillis())
        library = try {
            Library.parse(assets.open("catalog.json").use { it.readBytes().decodeToString() })
        } catch (e: Exception) {
            Problems.add("read the built-in practices", e)
            Library(emptyList())
        }
    }

    /** Each bell's due and struck times, a line each (read by scripts/wear-sit.ts). */
    val strikes: File get() = File(filesDir, "strikes.jsonl")
}
