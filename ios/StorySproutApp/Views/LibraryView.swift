import SwiftUI
import StorySproutCore

struct LibraryView: View {
    @EnvironmentObject var store: AppStore
    @Binding var showVoiceSettings: Bool

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    heroCard

                    HStack {
                        Text("绘本馆藏")
                            .font(.title3.bold())
                        Spacer()
                        Text("共 \(store.allBooks.count) 本")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }

                    LazyVStack(spacing: 14) {
                        ForEach(store.allBooks) { book in
                            BookLibraryCard(book: book)
                        }
                    }
                }
                .padding()
            }
            .background(Color(red: 1.0, green: 0.985, blue: 0.95))
            .navigationTitle("StorySprout 绘本乐园")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showVoiceSettings = true
                    } label: {
                        HStack(spacing: 4) {
                            Text(store.prefs.accent.flag)
                            Text(store.prefs.accent.shortLabel)
                                .font(.caption.bold())
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(Color.orange.opacity(0.14))
                        .clipShape(Capsule())
                    }
                }
            }
        }
    }

    private var heroCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("选一本英文绘本，开启声音冒险！")
                .font(.headline)
            Text("按顺序朗读每一句，通过准确度校验即可解锁下一句。支持美式与英式纯正发音切换。")
                .font(.subheadline)
                .foregroundStyle(.secondary)

            HStack(spacing: 10) {
                Button {
                    store.selectedTab = 2
                } label: {
                    Label("导入绘本", systemImage: "square.and.arrow.down")
                        .font(.subheadline.bold())
                }
                .buttonStyle(.bordered)

                Button {
                    store.selectedTab = 3
                } label: {
                    Label("生成绘本", systemImage: "sparkles")
                        .font(.subheadline.bold())
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(
                colors: [Color(red: 1.0, green: 0.92, blue: 0.82), Color(red: 0.91, green: 0.97, blue: 0.96)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        )
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

private struct BookLibraryCard: View {
    @EnvironmentObject var store: AppStore
    let book: PictureBook

    var body: some View {
        let prog = store.progress(for: book)
        let stats = ProgressTracker.stats(for: prog, book: book)

        VStack(alignment: .leading, spacing: 12) {
            StoryIllustrationView(
                theme: book.theme,
                pageNumber: 1,
                timeOfDay: book.pages.first?.illustration.timeOfDay ?? "day",
                imageUrl: book.pages.first?.illustration.imageUrl ?? book.avatarUrl,
                character: book.characterProfile ?? book.pages.first?.illustration.character,
                serverBaseURL: store.prefs.neuralServerURL
            )
            .frame(height: 140)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(book.title)
                        .font(.headline)
                    Spacer()
                    if book.source != .builtin {
                        Button(role: .destructive) {
                            store.deleteCustomBook(book)
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption)
                        }
                    }
                }

                HStack(spacing: 6) {
                    TagBadge(text: book.ageGroup.displayName, bg: Color.blue.opacity(0.12), fg: .blue)
                    TagBadge(text: book.difficulty.shortLabel, bg: Color.orange.opacity(0.15), fg: .orange)
                    TagBadge(text: book.vocabLevel, bg: Color.teal.opacity(0.14), fg: .teal)
                    TagBadge(text: book.source.displayName, bg: Color.purple.opacity(0.12), fg: .purple)
                }

                HStack {
                    Text("跟读进度 \(stats.passedCount)/\(stats.totalSentences) 句 (\(stats.percent)%)")
                    Spacer()
                    Text("⭐ \(stats.totalStars)/\(stats.maxStars)")
                        .foregroundStyle(.orange)
                }
                .font(.caption)
                .foregroundStyle(.secondary)

                ProgressView(value: Double(stats.passedCount), total: Double(max(1, stats.totalSentences)))
                    .tint(.green)

                Button {
                    store.openBook(book)
                } label: {
                    Text(stats.isCompleted ? "再读一遍" : (stats.passedCount > 0 ? "继续跟读" : "开始跟读"))
                        .font(.subheadline.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .shadow(color: .black.opacity(0.06), radius: 10, y: 4)
    }
}

struct TagBadge: View {
    let text: String
    let bg: Color
    let fg: Color

    var body: some View {
        Text(text)
            .font(.caption2.bold())
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(bg)
            .foregroundStyle(fg)
            .clipShape(Capsule())
    }
}
