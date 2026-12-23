import SwiftUI
import PhotosUI
import StorySproutCore
#if canImport(UIKit)
import UIKit
#endif

struct GenerateBookView: View {
    @EnvironmentObject var store: AppStore

    @State private var mode: Int = 0 // 0 = Photo Studio, 1 = Topic Quick Create
    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var photoDataUrl: String = ""
    @State private var previewImageData: Data?

    @State private var childName = ""
    @State private var artStyle = "watercolor"
    @State private var topic = ""
    @State private var ageGroup: AgeGroup = .age6to8
    @State private var difficulty: Difficulty = .intermediate
    @State private var heroName = ""
    @State private var pageCount = 5

    @State private var designedCharacter: CharacterProfile?
    @State private var designedAvatarUrl: String?
    @State private var previewBook: PictureBook?
    @State private var engineLabel = ""
    @State private var isGenerating = false
    @State private var errorMsg: String?

    private let suggestedTopics = ["太空冒险", "森林小动物", "海底奇遇", "阳光花园", "快乐烘焙", "冬日雪人"]
    private let artStyles: [(id: String, name: String)] = [
        ("watercolor", "🎨 温暖水彩绘本风"),
        ("pixar3d", "🧸 3D 萌系动画风"),
        ("crayon", "🖍️ 童趣蜡笔手绘风"),
        ("anime", "🌿 治愈手绘动画风")
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("创作模式", selection: $mode) {
                        Text("📸 照片定制绘本").tag(0)
                        Text("📝 纯主题生成").tag(1)
                    }
                    .pickerStyle(.segmented)
                }

                if mode == 0 {
                    photoUploadSection
                }

                Section(mode == 0 ? "2. 主角与故事主题" : "1. 绘本主题") {
                    if mode == 0 {
                        TextField("孩子英文名 / 小主角名（如 Leo / Mia）", text: $childName)
                        Picker("卡通插画风格", selection: $artStyle) {
                            ForEach(artStyles, id: \.id) { style in
                                Text(style.name).tag(style.id)
                            }
                        }
                    }

                    TextField("输入主题（中英文皆可，如：太空冒险）", text: $topic)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack {
                            ForEach(suggestedTopics, id: \.self) { item in
                                Button(item) {
                                    topic = item
                                }
                                .buttonStyle(.bordered)
                                .font(.caption)
                            }
                        }
                    }
                }

                Section(mode == 0 ? "3. 年龄段与难度" : "2. 年龄段与难度") {
                    Picker("目标年龄段", selection: $ageGroup) {
                        ForEach(AgeGroup.allCases) { age in
                            Text(age.displayName).tag(age)
                        }
                    }
                    Picker("词汇与句式难度", selection: $difficulty) {
                        ForEach(Difficulty.allCases) { diff in
                            Text(diff.displayName).tag(diff)
                        }
                    }
                    if mode == 1 {
                        TextField("主角英文名（可选，如 Leo）", text: $heroName)
                    }
                    Stepper("绘本页数：\(pageCount) 页", value: $pageCount, in: 3...6)

                    if mode == 0 {
                        Button("🎨 1. 先设计卡通形象") {
                            designCharacterNow()
                        }
                        .buttonStyle(.bordered)
                        .disabled(isGenerating)

                        Button(isGenerating ? "⏳ 正在定制图文绘本..." : "✨ 2. 一键生成专属图文绘本") {
                            generatePhotoBookNow()
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(isGenerating)
                    } else {
                        Button(isGenerating ? "⏳ 正在生成绘本..." : "✨ 立即生成绘本") {
                            generateTopicBookNow()
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(isGenerating)
                    }
                }

                if let char = designedCharacter, mode == 0 {
                    Section("专属卡通形象") {
                        HStack(spacing: 12) {
                            CartoonHeroBadge(character: char)
                            VStack(alignment: .leading, spacing: 4) {
                                Text("主角：\(char.name)")
                                    .font(.subheadline.bold())
                                Text("性格：\(char.personality)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Text("穿搭：\(char.outfitDescription)")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }

                if let errorMsg {
                    Section {
                        Text(errorMsg)
                            .foregroundStyle(.red)
                    }
                }

                if let book = previewBook {
                    Section("绘本预览 · \(book.title)") {
                        HStack {
                            TagBadge(text: book.ageGroup.displayName, bg: Color.blue.opacity(0.12), fg: .blue)
                            TagBadge(text: book.difficulty.shortLabel, bg: Color.orange.opacity(0.15), fg: .orange)
                            TagBadge(text: book.vocabLevel, bg: Color.teal.opacity(0.14), fg: .teal)
                            if !engineLabel.isEmpty {
                                TagBadge(text: engineLabel, bg: Color.purple.opacity(0.12), fg: .purple)
                            }
                        }

                        ForEach(book.pages) { page in
                            VStack(alignment: .leading, spacing: 6) {
                                StoryIllustrationView(
                                    theme: page.illustration.theme,
                                    pageNumber: page.pageNumber,
                                    timeOfDay: page.illustration.timeOfDay,
                                    imageUrl: page.illustration.imageUrl,
                                    character: page.illustration.character ?? book.characterProfile,
                                    serverBaseURL: store.prefs.neuralServerURL
                                )
                                .frame(height: 120)
                                .clipShape(RoundedRectangle(cornerRadius: 12))

                                Text("第 \(page.pageNumber) 页 · \(page.sceneTitle) (\(page.plotStage)) · \(page.vocabDifficulty.level)")
                                    .font(.subheadline.bold())
                                ForEach(page.sentences) { sent in
                                    Text("• \(sent.text)")
                                        .font(.caption)
                                    if !sent.chineseHint.isEmpty {
                                        Text("  \(sent.chineseHint)")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }

                        Button("💾 保存并开始跟读 →") {
                            store.saveBookAndOpen(book)
                            previewBook = nil
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.green)
                    }
                }
            }
            .navigationTitle("AI 绘本创作")
        }
    }

    private var photoUploadSection: some View {
        Section("1. 上传孩子照片") {
            HStack(spacing: 12) {
                if let previewImageData, let thumbnail = makePreviewImage(from: previewImageData) {
                    thumbnail
                        .resizable()
                        .scaledToFill()
                        .frame(width: 64, height: 64)
                        .clipShape(Circle())
                } else {
                    Image(systemName: "person.crop.circle.badge.plus")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 52, height: 52)
                        .foregroundStyle(.orange)
                }

                VStack(alignment: .leading, spacing: 4) {
                    PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                        Text(previewImageData == nil ? "从相册选择孩子照片" : "更换照片")
                            .font(.subheadline.bold())
                    }
                    Text("🔒 原始照片仅用于实时提取特征并生成卡通造型，不会保存在服务器上。")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }
            .onChange(of: selectedPhotoItem) { newItem in
                guard let newItem else { return }
                Task {
                    if let rawData = try? await newItem.loadTransferable(type: Data.self) {
                        let jpegData = compressPhotoToJPEG(rawData) ?? rawData
                        previewImageData = jpegData
                        photoDataUrl = "data:image/jpeg;base64,\(jpegData.base64EncodedString())"
                        designedCharacter = nil
                        designedAvatarUrl = nil
                    }
                }
            }
        }
    }

    private func makePreviewImage(from data: Data) -> Image? {
        #if canImport(UIKit)
        guard let uiImage = UIImage(data: data) else { return nil }
        return Image(uiImage: uiImage)
        #else
        return nil
        #endif
    }

    private func compressPhotoToJPEG(_ data: Data) -> Data? {
        #if canImport(UIKit)
        guard let image = UIImage(data: data) else { return nil }
        let maxSide: CGFloat = 768
        let ratio = min(1.0, maxSide / max(image.size.width, image.size.height))
        let targetSize = CGSize(width: image.size.width * ratio, height: image.size.height * ratio)
        let renderer = UIGraphicsImageRenderer(size: targetSize)
        let resized = renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: targetSize))
        }
        return resized.jpegData(compressionQuality: 0.82)
        #else
        return data
        #endif
    }

    private func designCharacterNow() {
        errorMsg = nil
        isGenerating = true
        Task {
            let res = await AIService.designCharacterFromPhoto(
                photoDataUrl: photoDataUrl,
                childName: childName.isEmpty ? "Sunny" : childName,
                artStyle: artStyle,
                ageGroup: ageGroup,
                prefs: store.prefs
            )
            designedCharacter = res.character
            designedAvatarUrl = res.avatarUrl
            isGenerating = false
        }
    }

    private func generatePhotoBookNow() {
        errorMsg = nil
        let cleanTopic = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        isGenerating = true
        Task {
            do {
                let res = try await AIService.createPhotoStorybook(
                    photoDataUrl: photoDataUrl,
                    childName: childName.isEmpty ? "Sunny" : childName,
                    topic: cleanTopic.isEmpty ? "神奇森林冒险" : cleanTopic,
                    ageGroup: ageGroup,
                    difficulty: difficulty,
                    artStyle: artStyle,
                    pageCount: pageCount,
                    existingCharacter: designedCharacter,
                    existingAvatarUrl: designedAvatarUrl,
                    prefs: store.prefs
                )
                designedCharacter = res.character
                designedAvatarUrl = res.avatarUrl
                previewBook = res.book
                engineLabel = res.engineLabel
            } catch {
                errorMsg = error.localizedDescription
            }
            isGenerating = false
        }
    }

    private func generateTopicBookNow() {
        errorMsg = nil
        let cleanTopic = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanTopic.isEmpty else {
            errorMsg = "请输入绘本主题（例如：太空探索、森林小狐狸）。"
            return
        }
        isGenerating = true
        Task {
            do {
                let res = try await AIService.generateBook(
                    topic: cleanTopic,
                    ageGroup: ageGroup,
                    difficulty: difficulty,
                    heroName: heroName,
                    pageCount: pageCount,
                    prefs: store.prefs
                )
                previewBook = res.book
                engineLabel = res.engineLabel
            } catch {
                previewBook = nil
                errorMsg = error.localizedDescription
            }
            isGenerating = false
        }
    }
}
