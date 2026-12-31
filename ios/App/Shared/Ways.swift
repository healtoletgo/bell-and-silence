// The ways in, as iPhone's native code knows them: the link every one of them uses (src/link.ts,
// PLAY_LINK), and the practices as the page last told them, latest played first.
import Foundation

struct Listed: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    /// as the app writes it
    let duration: String
    /// ms; none if never
    let played: Double?
}

enum Ways {
    static func link(_ id: String) -> URL? {
        let written = id.addingPercentEncoding(withAllowedCharacters: .urlFragmentAllowed) ?? id
        return URL(string: "https://bell.healtoletgo.com/play/#\(written)")
    }
}

/// A link from the app's own native code (a quick action, Siri, the control) on its way to the page:
/// held until the app's plugin is there to take it.
@MainActor enum Arrived {
    private static var waiting: URL?
    static var handler: ((URL) -> Void)? {
        didSet {
            if let url = waiting, let handler {
                waiting = nil
                handler(url)
            }
        }
    }
    static func take(_ url: URL) {
        if let handler { handler(url) } else { waiting = url }
    }
}
