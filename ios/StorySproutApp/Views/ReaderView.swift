import SwiftUI
import StorySproutCore

struct ReaderView: View {
    @EnvironmentObject var store: AppStore
    @EnvironmentObject var speech: SpeechService
    @Binding var showVoiceSettings: Bool

    @State private var showManualInput = false
    @State private var manualText = ""
    @State private var explainResult: AIExplainResult?
    @State private var coachResult: AICoachResult?
    @State private var isLoadingExplain = false
    @State private var isLoadingCoach = false

    var body: some View {
        let book = store.activeBook
        let progress = store.activeProgress
        let flat = ProgressTracker.flattenSentences(book: book)
        let stats = ProgressTracker.stats(for: progress, book: book)
        let currentFlat = flat[min(progress.currentIndex, max(0, flat.count - 1))]
        let page = book.pages[currentFlat.pageIndex]
        let pageSentences = flat.filter { $0.pageIndex == currentFlat.pageIndex }
        let currentAttempt = progress.attempts[currentFlat.globalIndex]

        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    progressHeader(book: book, stats: stats)

                    if let banner = store.alertBanner {
                        Text(banner)
                            .font(.caption.bold())
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.orange.opacity(0.16))
                            .foregroundStyle(.orange)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }

                    if let speechErr = speech.errorMessage {
                        Text(speechErr)
                            .font(.caption.bold())
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.red.opacity(0.12))
                            .foregroundStyle(.red)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }

                    visualPageCard(book: book, page: page)
                    sentencePracticeCard(
                        book: book,
                        pageSentences: pageSentences,
                        currentFlat: currentFlat,
                        progress: progress,
                        currentAttempt: currentAttempt,
                        totalSentences: flat.count
                    )
                    pronunciationControlsCard(currentSentence: currentFlat.sentence.text, plotStage: page.plotStage)

                    if speech.isRecording {
                        HStack(spacing: 8) {
                            ProgressView()
                            Text(speech.interimTranscript.isEmpty ? "正在倾听你的英文朗读..." : "识别中：\(speech.interimTranscript)")
                                .font(.subheadline)
                                .foregroundStyle(.orange)
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.orange.opacity(0.1))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    if showManualInput {
                        manualPracticeCard
                    }

                    if let eval = store.lastEvaluation, eval.targetSentence == currentFlat.sentence.text {
                        feedbackCard(eval: eval, isFinal: currentFlat.globalIndex == flat.count - 1)
                    }

                    navigationFooter(book: book, progress: progress, currentFlat: currentFlat, flatCount: flat.count, currentAttempt: currentAttempt)
                    pageStrip(book: book, progress: progress, flat: flat, currentPageIndex: currentFlat.pageIndex)
                }
                .padding()
            }
            .background(Color(red: 1.0, green: 0.985, blue: 0.95))
            .navigationTitle(book.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("重置") {
                        store.resetActiveBookProgress()
                    }
                    .font(.caption)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    HStack(spacing: 8) {
                        ShareLink(
                            item: buildBookShareText(book),
                            subject: Text("分享英文绘本：\(book.title)")
                        ) {
                            Image(systemName: "square.and.arrow.up")
                        }

                        Button {
                            showVoiceSettings = true
                        } label: {
                            Text("\(store.prefs.accent.flag) \(store.prefs.accent.shortLabel)")
                                .font(.caption.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(Color.orange.opacity(0.14))
                                .clipShape(Capsule())
                        }
                    }
                }
            }
            .sheet(isPresented: $store.showCompletionSheet) {
                CompletionCelebrationView(book: book, stats: stats)
            }
        }
    }

    private func progressHeader(book: PictureBook, stats: ProgressStats) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("已完成 \(stats.passedCount)/\(stats.totalSentences) 句 (\(stats.percent)%)")
                    .font(.caption.bold())
                Spacer()
                Text("⭐ \(stats.totalStars)/\(stats.maxStars)")
                    .font(.caption.bold())
                    .foregroundStyle(.orange)
            }
            ProgressView(value: Double(stats.passedCount), total: Double(max(1, stats.totalSentences)))
                .tint(.green)
        }
        .padding(12)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func visualPageCard(book: PictureBook, page: BookPage) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                TagBadge(text: "第 \(page.pageNumber)/\(book.pages.count) 页", bg: Color.orange.opacity(0.15), fg: .orange)
                TagBadge(text: "情节：\(page.plotStage)", bg: Color.gray.opacity(0.12), fg: .secondary)
                Spacer()
                Text(page.vocabDifficulty.level)
                    .font(.caption2.bold())
                    .foregroundStyle(.teal)
            }

            StoryIllustrationView(
                theme: page.illustration.theme,
                pageNumber: page.pageNumber,
                timeOfDay: page.illustration.timeOfDay,
                imageUrl: page.illustration.imageUrl,
                character: page.illustration.character ?? book.characterProfile,
                serverBaseURL: store.prefs.neuralServerURL
            )
            .frame(height: 175)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

            if !page.vocabDifficulty.keyWords.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(page.vocabDifficulty.keyWords) { kw in
                            Button {
                                speech.speak(
                                    text: kw.word,
                                    accent: store.prefs.accent,
                                    style: store.prefs.voiceStyle,
                                    rate: 0.85,
                                    neuralServerURL: store.prefs.neuralServerURL
                                )
                            } label: {
                                HStack(spacing: 4) {
                                    Image(systemName: "speaker.wave.2.fill")
                                        .font(.caption2)
                                    Text(kw.word)
                                        .font(.caption.bold())
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color.teal.opacity(0.1))
                                .foregroundStyle(.teal)
                                .clipShape(Capsule())
                            }
                        }
                    }
                }
            }
        }
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func sentencePracticeCard(
        book: PictureBook,
        pageSentences: [FlattenedSentence],
        currentFlat: FlattenedSentence,
        progress: BookProgress,
        currentAttempt: SentenceAttempt?,
        totalSentences: Int
    ) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Array(pageSentences.enumerated()), id: \.element.id) { localIdx, item in
                        let passed = progress.attempts[item.globalIndex]?.passed == true
                        let unlocked = ProgressTracker.canAccessSentence(progress, globalIndex: item.globalIndex)
                        let isCurrent = item.globalIndex == progress.currentIndex
                        Button {
                            store.jumpToSentence(item.globalIndex)
                        } label: {
                            Text("\(passed ? "✓ " : (!unlocked ? "🔒 " : ""))第 \(localIdx + 1) 句")
                                .font(.caption.bold())
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(isCurrent ? Color.orange.opacity(0.2) : (passed ? Color.green.opacity(0.15) : Color.gray.opacity(0.1)))
                                .foregroundStyle(isCurrent ? .orange : (passed ? .green : (unlocked ? .primary : .secondary)))
                                .clipShape(Capsule())
                        }
                    }
                }
            }

            HStack {
                Text("总进度 第 \(currentFlat.globalIndex + 1)/\(totalSentences) 句")
                    .font(.caption.bold())
                    .foregroundStyle(.teal)
                Spacer()
                Text(currentAttempt?.passed == true ? "✓ 已通过 (\(currentAttempt?.bestAccuracy ?? 0)%)" : "待跟读解锁下一句")
                    .font(.caption.bold())
                    .foregroundStyle(currentAttempt?.passed == true ? .green : .secondary)
            }

            // Word-level interactive display
            let evalForSentence = (store.lastEvaluation?.targetSentence == currentFlat.sentence.text) ? store.lastEvaluation : nil
            WordFlowLayout(spacing: 6) {
                if let eval = evalForSentence, !eval.wordResults.isEmpty {
                    ForEach(eval.wordResults) { wr in
                        Button {
                            speech.speak(
                                text: wr.cleanWord,
                                accent: store.prefs.accent,
                                style: store.prefs.voiceStyle,
                                rate: 0.85,
                                neuralServerURL: store.prefs.neuralServerURL
                            )
                        } label: {
                            Text(wr.word)
                                .font(.title2.bold())
                                .padding(.horizontal, 6)
                                .padding(.vertical, 3)
                                .background(wordBackground(wr.status))
                                .foregroundStyle(wordForeground(wr.status))
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                    }
                } else {
                    let words = currentFlat.sentence.text.split(separator: " ").map(String.init)
                    ForEach(Array(words.enumerated()), id: \.offset) { _, word in
                        let clean = word.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
                        Button {
                            speech.speak(
                                text: clean.isEmpty ? word : clean,
                                accent: store.prefs.accent,
                                style: store.prefs.voiceStyle,
                                rate: 0.85,
                                neuralServerURL: store.prefs.neuralServerURL
                            )
                        } label: {
                            Text(word)
                                .font(.title2.bold())
                                .padding(.horizontal, 4)
                                .padding(.vertical, 2)
                                .foregroundStyle(.primary)
                        }
                    }
                }
            }

            Divider()

            HStack {
                Text(store.prefs.showChineseHint ? (currentFlat.sentence.chineseHint.isEmpty ? "结合画面理解句意吧" : currentFlat.sentence.chineseHint) : "中文提示已隐藏")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Spacer()
                Button(isLoadingExplain ? "讲解中..." : "💡 AI 讲讲") {
                    isLoadingExplain = true
                    Task {
                        explainResult = await AIService.explainSentence(
                            sentence: currentFlat.sentence.text,
                            ageGroup: book.ageGroup,
                            prefs: store.prefs
                        )
                        isLoadingExplain = false
                    }
                }
                .font(.caption.bold())
                .disabled(isLoadingExplain)

                Button(store.prefs.showChineseHint ? "隐藏" : "显示") {
                    store.prefs.showChineseHint.toggle()
                    store.savePreferences()
                }
                .font(.caption.bold())
            }

            if let explain = explainResult {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text("💡 \(explain.translation)")
                            .font(.caption.bold())
                        Spacer()
                        Button {
                            let script = "这句英文的意思是：\(explain.translation) \(currentFlat.sentence.text) \(explain.grammarTip)"
                            speech.speak(
                                text: script,
                                accent: store.prefs.accent,
                                style: store.prefs.voiceStyle,
                                rate: store.prefs.speechRate,
                                neuralServerURL: store.prefs.neuralServerURL,
                                ttsEngine: store.prefs.ttsEngine,
                                elevenLabsModel: store.prefs.elevenLabsModel,
                                tone: "cheerful",
                                isBilingual: true,
                                customVoiceId: store.prefs.elevenLabsVoiceId,
                                accessCode: store.prefs.accessCode
                            )
                        } label: {
                            Label("双语听讲解", systemImage: "speaker.wave.2.fill")
                                .font(.caption2.bold())
                        }
                    }
                    ForEach(explain.keyWords) { kw in
                        Text("• \(kw.word) \(kw.ipa): \(kw.meaning)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                    if !explain.grammarTip.isEmpty {
                        Text("小贴士：\(explain.grammarTip)")
                            .font(.caption2)
                            .foregroundStyle(.blue)
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.blue.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func pronunciationControlsCard(currentSentence: String, plotStage: String = "") -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Picker("口音", selection: $store.prefs.accent) {
                    ForEach(Accent.allCases) { accent in
                        Text("\(accent.flag) \(accent.shortLabel)").tag(accent)
                    }
                }
                .pickerStyle(.segmented)
                .onChange(of: store.prefs.accent) { _ in
                    store.savePreferences()
                }

                Button {
                    showVoiceSettings = true
                } label: {
                    Image(systemName: "slider.horizontal.3")
                        .padding(8)
                        .background(Color.gray.opacity(0.12))
                        .clipShape(Circle())
                }
            }

            HStack(spacing: 10) {
                Button {
                    speech.speak(
                        text: currentSentence,
                        accent: store.prefs.accent,
                        style: store.prefs.voiceStyle,
                        rate: store.prefs.speechRate,
                        neuralServerURL: store.prefs.neuralServerURL,
                        ttsEngine: store.prefs.ttsEngine,
                        elevenLabsModel: store.prefs.elevenLabsModel,
                        tone: store.prefs.expressiveTone,
                        plotStage: plotStage,
                        customVoiceId: store.prefs.elevenLabsVoiceId,
                        accessCode: store.prefs.accessCode
                    )
                } label: {
                    Label("听示范", systemImage: "speaker.wave.2.fill")
                        .font(.subheadline.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                }
                .buttonStyle(.bordered)

                Button {
                    if speech.isRecording {
                        speech.stopRecording(commitFinal: true) { spoken in
                            store.submitTranscript(spoken)
                        }
                    } else {
                        speech.startRecording(accent: store.prefs.accent) { spoken in
                            store.submitTranscript(spoken)
                        }
                    }
                } label: {
                    Label(speech.isRecording ? "停止并评测" : "开始跟读", systemImage: speech.isRecording ? "stop.circle.fill" : "mic.fill")
                        .font(.subheadline.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                }
                .buttonStyle(.borderedProminent)
                .tint(speech.isRecording ? .red : .orange)
            }

            HStack {
                Text(speech.activeVoiceStatus)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                Spacer()
                Button(showManualInput ? "收起手动输入" : "无麦克风练习") {
                    showManualInput.toggle()
                }
                .font(.caption.bold())
            }
        }
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var manualPracticeCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("模拟/无麦克风练习（共用准确度校验）：")
                .font(.caption.bold())
                .foregroundStyle(.secondary)
            HStack {
                TextField("输入或粘贴朗读的英文句子...", text: $manualText)
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                Button("校验") {
                    store.submitTranscript(manualText)
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .padding(12)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func feedbackCard(eval: ReadingEvaluation, isFinal: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(eval.feedbackTitle) \(String(repeating: "⭐", count: eval.stars))")
                        .font(.headline)
                    Text(eval.feedbackDetail)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text("\(eval.accuracy)%")
                    .font(.title3.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Color.white)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
            }

            ProgressView(value: Double(eval.accuracy), total: 100)
                .tint(eval.passed ? .green : .orange)

            Text("识别结果：\(eval.spokenTranscript.isEmpty ? "（未识别到语音）" : eval.spokenTranscript)")
                .font(.caption)

            ForEach(eval.tips, id: \.self) { tip in
                Text("• \(tip)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 10) {
                Button(isLoadingCoach ? "分析中..." : "🤖 AI 教练点评") {
                    isLoadingCoach = true
                    Task {
                        coachResult = await AIService.coachReading(
                            evaluation: eval,
                            ageGroup: store.activeBook.ageGroup,
                            prefs: store.prefs
                        )
                        isLoadingCoach = false
                    }
                }
                .buttonStyle(.bordered)
                .disabled(isLoadingCoach)

                if eval.passed && !isFinal {
                    Button("进入下一句 →") {
                        manualText = ""
                        explainResult = nil
                        coachResult = nil
                        store.advanceToNextSentence()
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                }
            }

            if let coach = coachResult {
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text("🤖 \(coach.praise)")
                            .font(.caption.bold())
                        Spacer()
                        Button {
                            let script = "\(coach.praise) \(coach.summary) \(coach.nextStep)"
                            speech.speak(
                                text: script,
                                accent: store.prefs.accent,
                                style: store.prefs.voiceStyle,
                                rate: store.prefs.speechRate,
                                neuralServerURL: store.prefs.neuralServerURL,
                                ttsEngine: store.prefs.ttsEngine,
                                elevenLabsModel: store.prefs.elevenLabsModel,
                                tone: "cheerful",
                                isBilingual: true,
                                customVoiceId: store.prefs.elevenLabsVoiceId,
                                accessCode: store.prefs.accessCode
                            )
                        } label: {
                            Label("双语听点评", systemImage: "speaker.wave.2.fill")
                                .font(.caption2.bold())
                        }
                    }
                    if !coach.summary.isEmpty {
                        Text(coach.summary)
                            .font(.caption2)
                    }
                    ForEach(coach.wordTips) { wt in
                        Text("• \(wt.word)：\(wt.phoneticTip)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.85))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }
        }
        .padding(14)
        .background(eval.passed ? Color.green.opacity(0.14) : Color.orange.opacity(0.14))
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func navigationFooter(
        book: PictureBook,
        progress: BookProgress,
        currentFlat: FlattenedSentence,
        flatCount: Int,
        currentAttempt: SentenceAttempt?
    ) -> some View {
        let canAdvance = ProgressTracker.canAdvanceFromCurrent(progress, book: book)
        let isFinal = currentFlat.globalIndex == flatCount - 1

        return HStack {
            Button("← 上一句") {
                manualText = ""
                store.jumpToSentence(currentFlat.globalIndex - 1)
            }
            .buttonStyle(.bordered)
            .disabled(currentFlat.globalIndex == 0)

            Spacer()

            Button(isFinal ? (currentAttempt?.passed == true ? "🎉 完成全书" : "🔒 通过后完成") : (canAdvance ? "下一句 →" : "🔒 先通过当前句")) {
                manualText = ""
                store.advanceToNextSentence()
            }
            .buttonStyle(.borderedProminent)
            .disabled(isFinal ? currentAttempt?.passed != true : !canAdvance)
        }
    }

    private func pageStrip(book: PictureBook, progress: BookProgress, flat: [FlattenedSentence], currentPageIndex: Int) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Array(book.pages.enumerated()), id: \.element.id) { pIdx, p in
                    let unlocked = ProgressTracker.canAccessPage(progress, book: book, pageIndex: pIdx)
                    let items = flat.filter { $0.pageIndex == pIdx }
                    let done = !items.isEmpty && items.allSatisfy { progress.attempts[$0.globalIndex]?.passed == true }
                    Button {
                        store.jumpToPage(pIdx)
                    } label: {
                        Text("\(done ? "✓ " : (!unlocked ? "🔒 " : ""))P\(p.pageNumber) · \(p.plotStage)")
                            .font(.caption.bold())
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(pIdx == currentPageIndex ? Color.orange.opacity(0.2) : (done ? Color.green.opacity(0.15) : Color.white))
                            .foregroundStyle(pIdx == currentPageIndex ? .orange : (done ? .green : (unlocked ? .primary : .secondary)))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                }
            }
        }
    }

    private func wordBackground(_ status: WordStatus) -> Color {
        switch status {
        case .matched: return Color.green.opacity(0.16)
        case .close: return Color.orange.opacity(0.2)
        case .missed: return Color.red.opacity(0.16)
        }
    }

    private func wordForeground(_ status: WordStatus) -> Color {
        switch status {
        case .matched: return Color(red: 0.09, green: 0.42, blue: 0.25)
        case .close: return .orange
        case .missed: return .red
        }
    }

    private func buildBookShareText(_ book: PictureBook) -> String {
        let lines = book.pages.map { p in
            "Page \(p.pageNumber): " + p.sentences.map(\.text).joined(separator: " ")
        }.joined(separator: "\n")
        return "📖 推荐你用 StorySprout 跟我一起跟读英文绘本《\(book.title)》(\(book.ageGroup.displayName))：\n\n\(lines)"
    }
}

private struct CompletionCelebrationView: View {
    @Environment(\.dismiss) var dismiss
    @EnvironmentObject var store: AppStore
    let book: PictureBook
    let stats: ProgressStats

    var body: some View {
        VStack(spacing: 16) {
            Text("🏆")
                .font(.system(size: 60))
            Text("整本绘本跟读通关！")
                .font(.title2.bold())
            Text("你已完成《\(book.title)》全部 \(stats.totalSentences) 句英文跟读，共获得 \(stats.totalStars) / \(stats.maxStars) 颗星星！")
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
            HStack(spacing: 12) {
                Button("留在本页复习") {
                    dismiss()
                }
                .buttonStyle(.bordered)
                Button("返回书架") {
                    dismiss()
                    store.selectedTab = 0
                }
                .buttonStyle(.borderedProminent)
            }
        }
        .padding(24)
    }
}

struct WordFlowLayout: Layout {
    var spacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > maxWidth && x > 0 {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: maxWidth.isFinite ? maxWidth : x, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX && x > bounds.minX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            subview.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
