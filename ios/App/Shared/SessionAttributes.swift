// The Live Activity's data, shared by the app (which starts and updates it) and the Session widget
// (which draws it). The position is sent as the player has it (where it is, of how long) and
// stamped when it arrives: the end is worked out here, never sent.
import ActivityKit
import Foundation

struct SessionAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /** playing, paused or complete */
        var state: String
        /** where the session is, seconds */
        var at: Double
        /** how long it is, seconds */
        var length: Double
        /** when `at` was true */
        var stamped: Date

        var startedAt: Date { stamped.addingTimeInterval(-at) }
        var endsAt: Date { stamped.addingTimeInterval(length - at) }
        var progress: Double { length > 0 ? min(1, max(0, at / length)) : 0 }
    }

    /** the practice's id and name */
    var id: String
    var name: String
}
