// What the phone's Live Activity and the watch both say and show: the session's states, its clock,
// and Sky's colours.
import SwiftUI

/** A session's state, in the words the page sends (src/native.ts NowPlaying.state). */
enum SessionState: String, Codable, Hashable {
    case playing, paused, complete
}

/** Sky's colours (src/styles.css), the one place the native code has them. The Lock Screen, the
    Dynamic Island and the watch are dark: these are Night's, but for the sun and Play. */
enum Brand {
    /** the sun (--sun) */
    static let sun = Color(red: 1.0, green: 0.761, blue: 0.29)
    /** a hill under it */
    static let hill = Color(red: 0.435, green: 0.576, blue: 0.455)
    /** the page (--bg), and words on it (--ink) */
    static let ground = Color(red: 0.043, green: 0.063, blue: 0.133)
    static let ink = Color(red: 0.933, green: 0.945, blue: 0.973)
    /** Play (--button) and its sign (--accent-ink) */
    static let button = Color(red: 1.0, green: 0.796, blue: 0.361)
    static let buttonInk = Color(red: 0.102, green: 0.078, blue: 0.016)
    /** a row's glyph: on --surface ringed in --line; a bell in --accent, anything else in --sage */
    static let glyphGround = Color(red: 0.082, green: 0.106, blue: 0.204)
    static let glyphRing = Color(red: 0.192, green: 0.227, blue: 0.369)
    static let glyphBell = Color(red: 0.965, green: 0.776, blue: 0.369)
    static let glyphOther = Color(red: 0.616, green: 0.706, blue: 0.878)
#if os(iOS)
    /** the Home Screen follows the phone's day and night: the page and its words in each */
    static let pageByHour = byHour(UIColor(red: 0.929, green: 0.957, blue: 0.976, alpha: 1), UIColor(ground))
    static let inkByHour = byHour(UIColor(red: 0.078, green: 0.145, blue: 0.184, alpha: 1), UIColor(ink))
    private static func byHour(_ day: UIColor, _ night: UIColor) -> Color {
        Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? night : day })
    }
#endif
}

/** Seconds as a clock: 4:05, or 1:02:05 past an hour. */
func clock(_ s: Double) -> String {
    // a practice with no end: Int(infinity) would stop the app
    if s.isInfinite { return "∞" }
    let t = Int(max(0, s.rounded()))
    if t >= 3600 { return String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) }
    return String(format: "%d:%02d", t / 60, t % 60)
}
