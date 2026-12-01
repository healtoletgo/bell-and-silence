// Bell & Silence on the wrist: the practices and bells the phone sends, a practice played here
// (bells heard and felt, the sky made simple), and a bell played with a tap. Nothing is edited here.
import SwiftUI

@main
struct WatchApp: App {
    @StateObject private var library = Library()
    var body: some Scene {
        WindowGroup { HomeView().environmentObject(library) }
    }
}
