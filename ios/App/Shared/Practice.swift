// The practices for what iPhone shows while the app is closed (the widget, the Control Center button,
// Siri): the list the page last told (src/link.ts, Listed), in the app group, which the app and its
// widget extension both read; and each as the system's pickers know one.
import AppIntents
import Foundation

enum Practices {
    private static let group = "group.com.healtoletgo.bellsilence"
    private static let key = "practices"
    /// What Play means with nothing played yet.
    static let sit = "score:sit"

    struct Unreadable: LocalizedError {
        let errorDescription: String?
    }

    private static func store() throws -> UserDefaults {
        guard FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil,
            let store = UserDefaults(suiteName: group)
        else { throw Unreadable(errorDescription: "this build has no app group \(group)") }
        return store
    }

    static func keep(_ json: String) throws {
        try store().set(json, forKey: key)
    }

    /// The list kept; nil when the app has never told it (never opened). Unreadable: it throws.
    static func read() throws -> [Listed]? {
        guard let json = try store().string(forKey: key) else { return nil }
        return try JSONDecoder().decode([Listed].self, from: Data(json.utf8))
    }

    /// The list, or none with the reason logged (the app says it in its messages: WaysPlugin).
    static func listed() -> [Listed] {
        do { return try read() ?? [] } catch {
            NSLog("Bell & Silence: could not read the practices: \(error)")
            return []
        }
    }

    /// The one played last (the list is latest first), else Sit; an id is always had.
    static func last() -> String {
        let list = listed()
        if let first = list.first, first.played != nil { return first.id }
        return list.first { $0.id == sit }?.id ?? list.first?.id ?? sit
    }
}

struct PracticeEntity: AppEntity {
    let id: String
    let name: String

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Practice"
    static var defaultQuery = PracticeQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct PracticeQuery: EntityQuery {
    /// A chosen practice that is gone stays chosen, so what shows it can say so.
    func entities(for identifiers: [String]) async throws -> [PracticeEntity] {
        let list = Practices.listed()
        return identifiers.map { id in
            PracticeEntity(id: id, name: list.first { $0.id == id }?.name ?? "Not in your practices")
        }
    }

    func suggestedEntities() async throws -> [PracticeEntity] {
        try (Practices.read() ?? []).map { PracticeEntity(id: $0.id, name: $0.name) }
    }
}
