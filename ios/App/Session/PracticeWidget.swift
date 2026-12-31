// The small widget (iOS 17 on): one practice's name and duration, and a touch anywhere plays it; and
// the Control Center button (iOS 18 on), "Play Sit".
import AppIntents
import SwiftUI
import WidgetKit

/// The system's own picker for which practice a widget or control is.
@available(iOS 17.0, *)
struct ChoosePractice: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Practice"

    @Parameter(title: "Practice") var practice: PracticeEntity?
}

struct PracticeShown: TimelineEntry {
    let date: Date
    let title: String
    let detail: String
    /// none: nothing to play
    let link: URL?
}

/// What a widget of this choice says now.
private func shown(_ chosen: PracticeEntity?) -> PracticeShown {
    let now = Date()
    do {
        guard let list = try Practices.read() else {
            return PracticeShown(date: now, title: "Open Bell & Silence once", detail: "", link: nil)
        }
        guard let chosen else {
            return PracticeShown(date: now, title: "Choose a practice", detail: "Touch and hold, then Edit Widget", link: nil)
        }
        guard let p = list.first(where: { $0.id == chosen.id }) else {
            return PracticeShown(date: now, title: "Not in your practices", detail: "Touch and hold to choose another", link: nil)
        }
        return PracticeShown(date: now, title: p.name, detail: p.duration, link: Ways.link(p.id))
    } catch {
        // said in the app's messages too, when it next opens (WaysPlugin)
        NSLog("Bell & Silence: could not read the practices: \(error)")
        return PracticeShown(date: now, title: "Can't read your practices", detail: "Open Bell & Silence", link: nil)
    }
}

@available(iOS 17.0, *)
struct PracticeTimeline: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> PracticeShown {
        PracticeShown(date: Date(), title: "Practice", detail: "", link: nil)
    }
    func snapshot(for configuration: ChoosePractice, in context: Context) async -> PracticeShown {
        shown(configuration.practice)
    }
    func timeline(for configuration: ChoosePractice, in context: Context) async -> Timeline<PracticeShown> {
        // drawn anew when the app tells the practices again
        Timeline(entries: [shown(configuration.practice)], policy: .never)
    }
}

@available(iOS 17.0, *)
struct PracticeWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "practice", intent: ChoosePractice.self, provider: PracticeTimeline()) { e in
            VStack(alignment: .leading, spacing: 4) {
                Text(e.title).font(.system(.headline, design: .serif)).foregroundStyle(Brand.inkByHour).lineLimit(3)
                Text(e.detail).font(.caption).foregroundStyle(.secondary).lineLimit(3)
                Spacer(minLength: 0)
                if e.link != nil {
                    Image("play").foregroundStyle(Brand.buttonInk).padding(8).background(Brand.button, in: Circle())
                        .accessibilityLabel("Play")
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .containerBackground(Brand.pageByHour, for: .widget)
            .widgetURL(e.link)
        }
        .configurationDisplayName("Practice")
        .supportedFamilies([.systemSmall])
    }
}

@available(iOS 18.0, *)
struct ChooseControl: ControlConfigurationIntent {
    static var title: LocalizedStringResource = "Practice"

    @Parameter(title: "Practice") var practice: PracticeEntity?
}

@available(iOS 18.0, *)
struct ControlShown: AppIntentControlValueProvider {
    func previewValue(configuration: ChooseControl) -> PracticeEntity? { configuration.practice }
    func currentValue(configuration: ChooseControl) async throws -> PracticeEntity? {
        // its name as it is now; none when unchosen; gone, its id with no name, so a press still says so
        guard let chosen = configuration.practice else { return nil }
        let list = try Practices.read() ?? []
        return PracticeEntity(id: chosen.id, name: list.first { $0.id == chosen.id }?.name ?? "")
    }
}

@available(iOS 18.0, *)
struct PlayControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        AppIntentControlConfiguration(kind: "play", provider: ControlShown()) { practice in
            ControlWidgetButton(action: PlayChosen(practice: practice)) {
                // the mark needs drawing as a symbol before it can stand here
                let name = practice?.name ?? ""
                Label(name.isEmpty ? "Choose a practice" : "Play \(name)", systemImage: "play.fill")
            }
        }
        .displayName("Play")
        .promptsForUserConfiguration()
    }
}
