import SwiftUI

@main
struct StorySproutApp: App {
    @StateObject private var store = AppStore()
    @StateObject private var speech = SpeechService()

    var body: some Scene {
        WindowGroup {
            RootTabView()
                .environmentObject(store)
                .environmentObject(speech)
                .tint(Color(red: 1.0, green: 0.48, blue: 0.27))
        }
    }
}
