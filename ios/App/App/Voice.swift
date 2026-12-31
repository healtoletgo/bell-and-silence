// What Siri hears: "Play Sit in Bell & Silence", "Meditate with Bell & Silence".
import AppIntents

struct Voice: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: PlayPractice(),
            phrases: [
                "Play \(\.$practice) in \(.applicationName)",
                "Meditate with \(.applicationName)",
            ],
            shortTitle: "Play",
            systemImageName: "play.fill"
        )
    }
}
