import Foundation

public struct AttemptOutcome: Sendable {
    public let progress: BookProgress
    public let blocked: Bool
    public let newlyUnlocked: Bool
    public let bookJustCompleted: Bool
    public let reason: String?
}

public struct NavigationOutcome: Sendable {
    public let progress: BookProgress
    public let blocked: Bool
    public let reason: String?
}

public enum ProgressTracker {
    public static func flattenSentences(book: PictureBook) -> [FlattenedSentence] {
        var result: [FlattenedSentence] = []
        var globalIndex = 0
        for (pageIndex, page) in book.pages.enumerated() {
            for (sentenceIndex, sentence) in page.sentences.enumerated() {
                result.append(
                    FlattenedSentence(
                        globalIndex: globalIndex,
                        pageIndex: pageIndex,
                        sentenceIndex: sentenceIndex,
                        pageNumber: page.pageNumber,
                        sentence: sentence
                    )
                )
                globalIndex += 1
            }
        }
        return result
    }

    public static func initialProgress(for book: PictureBook) -> BookProgress {
        BookProgress(bookId: book.id, unlockedIndex: 0, currentIndex: 0, attempts: [:], completedAt: nil)
    }

    public static func normalize(_ progress: BookProgress?, for book: PictureBook) -> BookProgress {
        let flat = flattenSentences(book: book)
        guard let progress, !flat.isEmpty else {
            return initialProgress(for: book)
        }
        let maxIndex = flat.count - 1
        let unlocked = max(0, min(maxIndex, progress.unlockedIndex))
        let current = max(0, min(unlocked, progress.currentIndex))
        return BookProgress(
            bookId: book.id,
            unlockedIndex: unlocked,
            currentIndex: current,
            attempts: progress.attempts,
            completedAt: progress.completedAt
        )
    }

    public static func canAccessSentence(_ progress: BookProgress, globalIndex: Int) -> Bool {
        globalIndex >= 0 && globalIndex <= progress.unlockedIndex
    }

    public static func canAccessPage(_ progress: BookProgress, book: PictureBook, pageIndex: Int) -> Bool {
        let flat = flattenSentences(book: book)
        guard let first = flat.first(where: { $0.pageIndex == pageIndex }) else { return false }
        return canAccessSentence(progress, globalIndex: first.globalIndex)
    }

    public static func canAdvanceFromCurrent(_ progress: BookProgress, book: PictureBook) -> Bool {
        let flat = flattenSentences(book: book)
        guard !flat.isEmpty else { return false }
        let passedCurrent = progress.attempts[progress.currentIndex]?.passed == true
        return passedCurrent && progress.currentIndex < flat.count - 1
    }

    public static func recordAttempt(
        progress: BookProgress,
        book: PictureBook,
        globalIndex: Int,
        evaluation: ReadingEvaluation
    ) -> AttemptOutcome {
        let safe = normalize(progress, for: book)
        let flat = flattenSentences(book: book)
        guard !flat.isEmpty, canAccessSentence(safe, globalIndex: globalIndex) else {
            return AttemptOutcome(
                progress: safe,
                blocked: true,
                newlyUnlocked: false,
                bookJustCompleted: false,
                reason: "该句子尚未解锁，请先完成前面的句子朗读。"
            )
        }

        let prev = safe.attempts[globalIndex] ?? SentenceAttempt()
        let updated = SentenceAttempt(
            count: prev.count + 1,
            passed: prev.passed || evaluation.passed,
            bestAccuracy: max(prev.bestAccuracy, evaluation.accuracy),
            bestStars: max(prev.bestStars, evaluation.stars),
            lastAccuracy: evaluation.accuracy,
            lastTranscript: evaluation.spokenTranscript,
            lastWordResults: evaluation.wordResults
        )

        var nextAttempts = safe.attempts
        nextAttempts[globalIndex] = updated

        var nextUnlocked = safe.unlockedIndex
        var newlyUnlocked = false
        if evaluation.passed && globalIndex + 1 < flat.count && globalIndex + 1 > safe.unlockedIndex {
            nextUnlocked = globalIndex + 1
            newlyUnlocked = true
        }

        let allPassed = flat.allSatisfy { nextAttempts[$0.globalIndex]?.passed == true }
        let bookJustCompleted = allPassed && safe.completedAt == nil
        let completedAt = allPassed ? (safe.completedAt ?? ISO8601DateFormatter().string(from: Date())) : nil

        let nextProgress = BookProgress(
            bookId: safe.bookId,
            unlockedIndex: nextUnlocked,
            currentIndex: safe.currentIndex,
            attempts: nextAttempts,
            completedAt: completedAt
        )

        return AttemptOutcome(
            progress: nextProgress,
            blocked: false,
            newlyUnlocked: newlyUnlocked,
            bookJustCompleted: bookJustCompleted,
            reason: nil
        )
    }

    public static func goToSentence(_ progress: BookProgress, book: PictureBook, targetIndex: Int) -> NavigationOutcome {
        let safe = normalize(progress, for: book)
        let flat = flattenSentences(book: book)
        guard targetIndex >= 0 && targetIndex < flat.count else {
            return NavigationOutcome(progress: safe, blocked: true, reason: "目标句子超出范围。")
        }
        guard canAccessSentence(safe, globalIndex: targetIndex) else {
            return NavigationOutcome(
                progress: safe,
                blocked: true,
                reason: "请先完成第 \(safe.unlockedIndex + 1) 句的朗读校验，再解锁后续句子。"
            )
        }
        var next = safe
        next.currentIndex = targetIndex
        return NavigationOutcome(progress: next, blocked: false, reason: nil)
    }

    public static func advanceSentence(_ progress: BookProgress, book: PictureBook) -> NavigationOutcome {
        let safe = normalize(progress, for: book)
        guard canAdvanceFromCurrent(safe, book: book) else {
            return NavigationOutcome(
                progress: safe,
                blocked: true,
                reason: "请先朗读并通过当前句子的校验，才能进入下一句。"
            )
        }
        return goToSentence(safe, book: book, targetIndex: safe.currentIndex + 1)
    }

    public static func goToPage(_ progress: BookProgress, book: PictureBook, pageIndex: Int) -> NavigationOutcome {
        let safe = normalize(progress, for: book)
        let flat = flattenSentences(book: book)
        guard let first = flat.first(where: { $0.pageIndex == pageIndex }) else {
            return NavigationOutcome(progress: safe, blocked: true, reason: "目标页面不存在。")
        }
        return goToSentence(safe, book: book, targetIndex: first.globalIndex)
    }

    public static func stats(for progress: BookProgress?, book: PictureBook) -> ProgressStats {
        let safe = normalize(progress, for: book)
        let flat = flattenSentences(book: book)
        let totalSentences = flat.count
        var passedCount = 0
        var totalStars = 0
        for item in flat {
            if let att = safe.attempts[item.globalIndex], att.passed {
                passedCount += 1
                totalStars += att.bestStars
            }
        }
        let currentItem = safe.currentIndex < flat.count ? flat[safe.currentIndex] : nil
        let percent = totalSentences > 0 ? Int((Double(passedCount) / Double(totalSentences) * 100.0).rounded()) : 0
        return ProgressStats(
            passedCount: passedCount,
            totalSentences: totalSentences,
            percent: percent,
            totalStars: totalStars,
            maxStars: totalSentences * 3,
            currentIndex: safe.currentIndex,
            unlockedIndex: safe.unlockedIndex,
            currentPageIndex: currentItem?.pageIndex ?? 0,
            currentPageNumber: currentItem?.pageNumber ?? 1,
            currentSentenceInPage: (currentItem?.sentenceIndex ?? 0) + 1,
            totalPages: book.pages.count,
            isCompleted: totalSentences > 0 && passedCount == totalSentences
        )
    }
}
