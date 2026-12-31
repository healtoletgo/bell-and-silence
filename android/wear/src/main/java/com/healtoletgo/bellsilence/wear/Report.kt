// A report kept on the watch: all of it in words, and a QR code of a GitHub issue's address for a
// phone's camera, cut to fit. With a phone connected, it has gone to the phone already.
package com.healtoletgo.bellsilence.wear

import java.net.URLEncoder

/** The most an address holds and still makes a code a camera reads off a watch. */
const val QR_ROOM = 320
private const val ISSUE = "https://github.com/healtoletgo/bell-and-silence/issues/new?"

/** The address of a new issue, its body cut until it fits; and whether it was cut. */
fun issueUrl(words: String, rest: String): Pair<String, Boolean> {
    fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    var title = words.take(60)
    while (ISSUE.length + enc(title).length > QR_ROOM / 2) title = title.dropLast(4)
    var body = "$words\n$rest"
    fun url() = "${ISSUE}title=${enc(title)}&body=${enc(body)}"
    var cut = title != words
    while (url().length > QR_ROOM && body.isNotEmpty()) {
        body = body.dropLast(8)
        cut = true
    }
    return url() to cut
}
