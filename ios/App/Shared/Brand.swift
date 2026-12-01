// What the phone's Live Activity and the watch both say and show: the session's states, its clock,
// and the brand's colours (src/styles.css: --sagebrand, --gilded).
import SwiftUI

/** A session's state, in the words the page sends (src/native.ts NowPlaying.state). */
enum SessionState: String, Codable, Hashable {
    case playing, paused, complete
}

enum Brand {
    static let sage = Color(red: 0.48, green: 0.56, blue: 0.39)
    static let gilded = Color(red: 0.84, green: 0.65, blue: 0.29)
    /** the wordmark's ink on a dark ground (--sand #f3eee4), and its line under (--sagebrand #7a8f63) */
    static let sand = Color(red: 0.953, green: 0.933, blue: 0.894)
    static let sageBrand = Color(red: 0.478, green: 0.561, blue: 0.388)
    /** the primary button on a dark ground, as Night draws it (--button #b5c391, its ink --sage-ink #1d241b) */
    static let button = Color(red: 0.71, green: 0.76, blue: 0.57)
    static let buttonInk = Color(red: 0.11, green: 0.14, blue: 0.11)
    /** a row's glyph, as Night draws it (styles.css .glyph): on --surface #273024 ringed in --line
        #36412f; a bell in --accent #dcb05a, anything else in --sage #a9bb88 */
    static let glyphGround = Color(red: 0.153, green: 0.188, blue: 0.141)
    static let glyphRing = Color(red: 0.212, green: 0.255, blue: 0.184)
    static let glyphBell = Color(red: 0.863, green: 0.69, blue: 0.353)
    static let glyphOther = Color(red: 0.663, green: 0.733, blue: 0.533)
}

/** Seconds as a clock: 4:05, or 1:02:05 past an hour. */
func clock(_ s: Double) -> String {
    let t = Int(max(0, s.rounded()))
    if t >= 3600 { return String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) }
    return String(format: "%d:%02d", t / 60, t % 60)
}
