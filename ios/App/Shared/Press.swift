// The Live Activity's Pause / Resume: a press asking for a state ("playing" or "paused", the words
// of the session's own state). It runs in the app's process (LiveActivityIntent) and is handed to
// the page, whose player decides; the activity is redrawn when the player says where it is.
import AppIntents
import Foundation

@available(iOS 17.0, *)
struct Press: LiveActivityIntent {
    static var title: LocalizedStringResource = "Pause or Resume"
    static var isDiscoverable = false

    @Parameter(title: "To") var to: String

    init() {}
    init(to: String) { self.to = to }

    /** Set by the app (NativePlugin), which passes a press on to the page; unset in the widget. */
    @MainActor static var handler: ((String) -> Void)?

    func perform() async throws -> some IntentResult {
        await MainActor.run { Press.handler?(to) }
        return .result()
    }
}
