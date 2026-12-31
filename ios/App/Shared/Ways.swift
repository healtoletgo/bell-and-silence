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

/// Why something that arrived could not be a link.
struct NoLink: LocalizedError {
    let errorDescription: String?
}

/// A link from the app's own native code (a quick action, Siri, the control) on its way to the page,
/// or why there is none: held until the app's plugin is there to take it.
@MainActor enum Arrived {
    private static var waiting: Result<URL, NoLink>?
    static var handler: ((Result<URL, NoLink>) -> Void)? {
        didSet {
            if let arrived = waiting, let handler {
                waiting = nil
                handler(arrived)
            }
        }
    }
    static func take(_ url: URL) { pass(.success(url)) }
    static func fail(_ why: String) { pass(.failure(NoLink(errorDescription: why))) }
    private static func pass(_ arrived: Result<URL, NoLink>) {
        if let handler { handler(arrived) } else { waiting = arrived }
    }
}
