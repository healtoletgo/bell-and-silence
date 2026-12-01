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
    /** the primary button on a dark ground, as Night draws it (--button #b5c391, its ink --sage-ink #1d241b) */
    static let button = Color(red: 0.71, green: 0.76, blue: 0.57)
    static let buttonInk = Color(red: 0.11, green: 0.14, blue: 0.11)
}

/** Seconds as a clock: 4:05, or 1:02:05 past an hour. */
func clock(_ s: Double) -> String {
    let t = Int(max(0, s.rounded()))
    if t >= 3600 { return String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) }
    return String(format: "%d:%02d", t / 60, t % 60)
}
