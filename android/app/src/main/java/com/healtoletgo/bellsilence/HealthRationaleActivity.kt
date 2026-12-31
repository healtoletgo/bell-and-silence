// Why Bell & Silence asks for Health Connect: Health Connect opens this from its permission sheet and
// its settings, and it opens the privacy page, which says what is written and read.

package com.healtoletgo.bellsilence

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.widget.Toast

private const val PRIVACY = "https://bell.healtoletgo.com/privacy/"

class HealthRationaleActivity : Activity() {
    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(PRIVACY)))
        } catch (e: ActivityNotFoundException) {
            Log.e("Health", "no browser to show the privacy page", e)
            Toast.makeText(this, "Our privacy page is at $PRIVACY", Toast.LENGTH_LONG).show()
        }
        finish()
    }
}
