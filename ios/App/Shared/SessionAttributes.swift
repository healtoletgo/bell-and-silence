// The Live Activity's data, shared by the app (which starts and updates it) and the Session widget
// (which draws it). The position is sent as the player has it (where it is, of how long) and
// stamped when it arrives: the end is worked out here, never sent.
import ActivityKit
import Foundation

struct SessionAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var state: SessionState
        /** where the session is, seconds */
        var at: Double
        /** how long it is, seconds; nil when it has no end (a piece played alone, until it is stopped) */
        var length: Double?
        /** when `at` was true */
        var stamped: Date

        var startedAt: Date { stamped.addingTimeInterval(-at) }
        /** nil: it has no end */
        var endsAt: Date? { length.map { stamped.addingTimeInterval($0 - at) } }
        var progress: Double { if let l = length, l > 0 { min(1, max(0, at / l)) } else { 0 } }
    }

    /** the practice's id and name */
    var id: String
    var name: String
}
