import UIKit

// Almost empty. SwiftUI owns the window, and a scene delegate that implements
// scene(_:openURLContexts:) would take URL delivery away from App.swift's .onOpenURL.
// This exists so per-scene UIKit APIs that SwiftUI does not surface have somewhere to go.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    /// A quick action (the icon's long press), with the app already running.
    func windowScene(
        _ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        completionHandler(SceneDelegate.take(shortcutItem))
    }

    /// Its practice's link, on to the page; false when the action names none.
    @discardableResult static func take(_ item: UIApplicationShortcutItem) -> Bool {
        guard let id = item.userInfo?["id"] as? String, let url = Ways.link(id) else {
            Task { @MainActor in Arrived.fail("the quick action names no practice") }
            return false
        }
        Task { @MainActor in Arrived.take(url) }
        return true
    }
}
