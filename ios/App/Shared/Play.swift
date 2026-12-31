// The one intent for Siri, the Control Center button and Shortcuts: it opens the app with the
// practice's link, which the page plays (src/link.ts). It runs in the app's process.
import AppIntents
import Foundation

struct PlayPractice: AppIntent {
    static var title: LocalizedStringResource = "Play"
    static var description = IntentDescription("Play a practice.")
    static var openAppWhenRun = true

    @Parameter(title: "Practice") var practice: PracticeEntity?

    init() {}
    init(practice: PracticeEntity?) { self.practice = practice }

    @MainActor func perform() async throws -> some IntentResult {
        // none named: the one played last
        let id = practice?.id ?? Practices.last()
        guard let url = Ways.link(id) else { throw Practices.Unreadable(errorDescription: "no link for \(id)") }
        Arrived.take(url)
        return .result()
    }
}

/// The Control Center button's: the practice chosen for it, and nothing when none is. One since
/// deleted sends its id, so the page says so.
struct PlayChosen: AppIntent {
    static var title: LocalizedStringResource = "Play"
    static var isDiscoverable = false
    static var openAppWhenRun = true

    @Parameter(title: "Practice") var practice: PracticeEntity?

    init() {}
    init(practice: PracticeEntity?) { self.practice = practice }

    @MainActor func perform() async throws -> some IntentResult {
        guard let id = practice?.id else { return .result() }
        guard let url = Ways.link(id) else { throw Practices.Unreadable(errorDescription: "no link for \(id)") }
        Arrived.take(url)
        return .result()
    }
}
