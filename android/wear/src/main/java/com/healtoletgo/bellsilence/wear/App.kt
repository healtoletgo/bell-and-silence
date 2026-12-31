package com.healtoletgo.bellsilence.wear

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.wear.phone.interactions.PhoneTypeHelper
import java.io.File

class App : Application() {
    lateinit var records: Records
        private set
    lateinit var link: Link
        private set

    /** the built-in catalog, until the phone's replaces it */
    var library by mutableStateOf(Library(emptyList()))

    /** what Home says about where sessions go, when they go nowhere */
    var note: String? = null
        private set

    override fun onCreate() {
        super.onCreate()
        Problems.open(filesDir)
        // a crash is kept with its stack, to be shown and reported at the next launch
        val crash = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            Problems.add("keep the app running", e)
            crash?.uncaughtException(thread, e)
        }
        records = Records(filesDir, Problems::add)
        link = Link(this)
        Problems.sent = link::problem
        // one left open ends, interrupted, before any other begins
        records.endOpen(System.currentTimeMillis())
        library = load()
        if (PhoneTypeHelper.getPhoneDeviceType(this) == PhoneTypeHelper.DEVICE_TYPE_IOS) {
            note = "Sessions on this watch are not sent to an iPhone."
        }
        link.sync()
    }

    private fun load(): Library {
        val sent = File(filesDir, "catalog.json")
        if (sent.exists()) {
            try {
                return Library.parse(sent.readText())
            } catch (e: Exception) {
                Problems.add("read your phone's practices", e)
            }
        }
        return try {
            Library.parse(assets.open("catalog.json").use { it.readBytes().decodeToString() })
        } catch (e: Exception) {
            Problems.add("read the built-in practices", e)
            Library(emptyList())
        }
    }

    /** Each bell's due and struck times, a line each (read by scripts/wear-sit.ts). */
    val strikes: File get() = File(filesDir, "strikes.jsonl")
}
