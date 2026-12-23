import SwiftUI

struct RootTabView: View {
    @EnvironmentObject var store: AppStore
    @State private var showVoiceSettings = false

    var body: some View {
        TabView(selection: $store.selectedTab) {
            LibraryView(showVoiceSettings: $showVoiceSettings)
                .tabItem {
                    Label("书架", systemImage: "books.vertical.fill")
                }
                .tag(0)

            ReaderView(showVoiceSettings: $showVoiceSettings)
                .tabItem {
                    Label("跟读", systemImage: "mic.fill")
                }
                .tag(1)

            ImportBookView()
                .tabItem {
                    Label("导入", systemImage: "square.and.arrow.down.fill")
                }
                .tag(2)

            GenerateBookView()
                .tabItem {
                    Label("生成", systemImage: "sparkles")
                }
                .tag(3)
        }
        .sheet(isPresented: $showVoiceSettings) {
            VoiceSettingsSheet()
        }
    }
}
