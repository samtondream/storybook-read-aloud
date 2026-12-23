import Foundation
import StorySproutCore

@MainActor
final class AppStore: ObservableObject {
    @Published var customBooks: [PictureBook] = []
    @Published var progressMap: [String: BookProgress] = [:]
    @Published var activeBookID: String = SampleBooks.all[0].id
    @Published var prefs: UserPreferences = LocalStorage.loadPreferences()
    @Published var lastEvaluation: ReadingEvaluation?
    @Published var selectedTab: Int = 0
    @Published var alertBanner: String?
    @Published var showCompletionSheet: Bool = false

    init() {
        customBooks = LocalStorage.loadCustomBooks()
        progressMap = LocalStorage.loadProgressMap()
        if let first = allBooks.first {
            activeBookID = first.id
        }
    }

    var allBooks: [PictureBook] {
        customBooks + SampleBooks.all
    }

    var activeBook: PictureBook {
        allBooks.first { $0.id == activeBookID } ?? SampleBooks.all[0]
    }

    var activeProgress: BookProgress {
        let book = activeBook
        return ProgressTracker.normalize(progressMap[book.id], for: book)
    }

    func progress(for book: PictureBook) -> BookProgress {
        ProgressTracker.normalize(progressMap[book.id], for: book)
    }

    func openBook(_ book: PictureBook) {
        activeBookID = book.id
        if progressMap[book.id] == nil {
            progressMap[book.id] = ProgressTracker.initialProgress(for: book)
            LocalStorage.saveProgressMap(progressMap)
        }
        lastEvaluation = nil
        alertBanner = nil
        selectedTab = 1
    }

    func submitTranscript(_ transcript: String) {
        let book = activeBook
        let currentProgress = activeProgress
        let flat = ProgressTracker.flattenSentences(book: book)
        guard currentProgress.currentIndex < flat.count else { return }
        let target = flat[currentProgress.currentIndex]

        let eval = ReadingEvaluator.evaluate(
            targetSentence: target.sentence.text,
            spokenTranscript: transcript,
            difficulty: book.difficulty,
            thresholdOverride: prefs.customThreshold
        )
        let outcome = ProgressTracker.recordAttempt(
            progress: currentProgress,
            book: book,
            globalIndex: target.globalIndex,
            evaluation: eval
        )
        progressMap[book.id] = outcome.progress
        LocalStorage.saveProgressMap(progressMap)
        lastEvaluation = eval

        if outcome.bookJustCompleted {
            showCompletionSheet = true
        } else if outcome.newlyUnlocked {
            alertBanner = "朗读过关！已解锁下一句 🎉"
        } else {
            alertBanner = nil
        }
    }

    func jumpToSentence(_ globalIndex: Int) {
        let book = activeBook
        let res = ProgressTracker.goToSentence(activeProgress, book: book, targetIndex: globalIndex)
        if res.blocked {
            alertBanner = res.reason
            return
        }
        progressMap[book.id] = res.progress
        LocalStorage.saveProgressMap(progressMap)
        lastEvaluation = nil
        alertBanner = nil
    }

    func jumpToPage(_ pageIndex: Int) {
        let book = activeBook
        let res = ProgressTracker.goToPage(activeProgress, book: book, pageIndex: pageIndex)
        if res.blocked {
            alertBanner = res.reason
            return
        }
        progressMap[book.id] = res.progress
        LocalStorage.saveProgressMap(progressMap)
        lastEvaluation = nil
        alertBanner = nil
    }

    func advanceToNextSentence() {
        let book = activeBook
        let flat = ProgressTracker.flattenSentences(book: book)
        let current = activeProgress
        if current.currentIndex == flat.count - 1 {
            if current.attempts[current.currentIndex]?.passed == true {
                showCompletionSheet = true
            } else {
                alertBanner = "请先通过最后一句的朗读校验。"
            }
            return
        }
        let res = ProgressTracker.advanceSentence(current, book: book)
        if res.blocked {
            alertBanner = res.reason
            return
        }
        progressMap[book.id] = res.progress
        LocalStorage.saveProgressMap(progressMap)
        lastEvaluation = nil
        alertBanner = nil
    }

    func resetActiveBookProgress() {
        let book = activeBook
        progressMap[book.id] = ProgressTracker.initialProgress(for: book)
        LocalStorage.saveProgressMap(progressMap)
        lastEvaluation = nil
        alertBanner = "已重置本书进度，回到第 1 句。"
    }

    func saveBookAndOpen(_ book: PictureBook) {
        customBooks.removeAll { $0.id == book.id }
        customBooks.insert(book, at: 0)
        LocalStorage.saveCustomBooks(customBooks)
        openBook(book)
    }

    func deleteCustomBook(_ book: PictureBook) {
        customBooks.removeAll { $0.id == book.id }
        progressMap.removeValue(forKey: book.id)
        LocalStorage.saveCustomBooks(customBooks)
        LocalStorage.saveProgressMap(progressMap)
        if activeBookID == book.id, let first = allBooks.first {
            activeBookID = first.id
        }
    }

    func savePreferences() {
        LocalStorage.savePreferences(prefs)
    }
}
