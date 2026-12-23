import Foundation

public enum Accent: String, Codable, CaseIterable, Identifiable, Sendable {
    case us = "en-US"
    case uk = "en-GB"

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .us: return "美式发音 (US)"
        case .uk: return "英式发音 (UK)"
        }
    }

    public var shortLabel: String {
        switch self {
        case .us: return "美式 US"
        case .uk: return "英式 UK"
        }
    }

    public var flag: String {
        switch self {
        case .us: return "🇺🇸"
        case .uk: return "🇬🇧"
        }
    }
}

public enum VoiceStyle: String, Codable, CaseIterable, Identifiable, Sendable {
    case story
    case clear
    case male

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .story: return "绘本童声"
        case .clear: return "清晰女声"
        case .male: return "温暖男声"
        }
    }
}

public enum AgeGroup: String, Codable, CaseIterable, Identifiable, Sendable {
    case age3to5 = "3-5"
    case age6to8 = "6-8"
    case age9to12 = "9-12"

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .age3to5: return "3-5 岁"
        case .age6to8: return "6-8 岁"
        case .age9to12: return "9-12 岁"
        }
    }
}

public enum Difficulty: String, Codable, CaseIterable, Identifiable, Sendable {
    case beginner
    case intermediate
    case advanced

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .beginner: return "基础 Beginner"
        case .intermediate: return "进阶 Intermediate"
        case .advanced: return "挑战 Advanced"
        }
    }

    public var shortLabel: String {
        switch self {
        case .beginner: return "基础"
        case .intermediate: return "进阶"
        case .advanced: return "挑战"
        }
    }

    public var defaultThreshold: Int {
        switch self {
        case .beginner: return 70
        case .intermediate: return 75
        case .advanced: return 80
        }
    }
}

public enum BookSource: String, Codable, Sendable {
    case builtin
    case imported
    case generated

    public var displayName: String {
        switch self {
        case .builtin: return "内置精选"
        case .imported: return "导入绘本"
        case .generated: return "智能生成"
        }
    }
}

public struct VocabWord: Codable, Hashable, Identifiable, Sendable {
    public var id: String { word }
    public let word: String
    public let tier: String

    public init(word: String, tier: String) {
        self.word = word
        self.tier = tier
    }
}

public struct PageVocabulary: Codable, Hashable, Sendable {
    public let level: String
    public let cefr: String
    public let avgWordsPerSentence: Double
    public let uniqueWordCount: Int
    public let keyWords: [VocabWord]

    public init(
        level: String,
        cefr: String,
        avgWordsPerSentence: Double,
        uniqueWordCount: Int,
        keyWords: [VocabWord]
    ) {
        self.level = level
        self.cefr = cefr
        self.avgWordsPerSentence = avgWordsPerSentence
        self.uniqueWordCount = uniqueWordCount
        self.keyWords = keyWords
    }
}

public struct CharacterProfile: Codable, Hashable, Sendable {
    public let name: String
    public let artStyle: String
    public let hairStyle: String
    public let hairColor: String
    public let skinTone: String
    public let outfitColor: String
    public let outfitDescription: String
    public let hasGlasses: Bool
    public let personality: String
    public var avatarUrl: String?

    public init(
        name: String,
        artStyle: String = "watercolor",
        hairStyle: String = "bob",
        hairColor: String = "#3b2820",
        skinTone: String = "#ffd7ba",
        outfitColor: String = "#ff7a45",
        outfitDescription: String = "a cozy colorful storybook sweater",
        hasGlasses: Bool = false,
        personality: String = "curious, kind, and brave",
        avatarUrl: String? = nil
    ) {
        self.name = name
        self.artStyle = artStyle
        self.hairStyle = hairStyle
        self.hairColor = hairColor
        self.skinTone = skinTone
        self.outfitColor = outfitColor
        self.outfitDescription = outfitDescription
        self.hasGlasses = hasGlasses
        self.personality = personality
        self.avatarUrl = avatarUrl
    }
}

public struct PageIllustration: Codable, Hashable, Sendable {
    public let theme: String
    public let mood: String
    public let timeOfDay: String
    public let pageNumber: Int
    public var imageUrl: String?
    public var artStyle: String?
    public var character: CharacterProfile?

    public init(
        theme: String,
        mood: String,
        timeOfDay: String,
        pageNumber: Int,
        imageUrl: String? = nil,
        artStyle: String? = nil,
        character: CharacterProfile? = nil
    ) {
        self.theme = theme
        self.mood = mood
        self.timeOfDay = timeOfDay
        self.pageNumber = pageNumber
        self.imageUrl = imageUrl
        self.artStyle = artStyle
        self.character = character
    }
}

public struct BookSentence: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let text: String
    public let chineseHint: String

    public init(id: String, text: String, chineseHint: String = "") {
        self.id = id
        self.text = text
        self.chineseHint = chineseHint
    }
}

public struct BookPage: Codable, Hashable, Identifiable, Sendable {
    public var id: Int { pageNumber }
    public let pageNumber: Int
    public let sceneTitle: String
    public let plotStage: String
    public let illustration: PageIllustration
    public let vocabDifficulty: PageVocabulary
    public let sentences: [BookSentence]

    public init(
        pageNumber: Int,
        sceneTitle: String,
        plotStage: String,
        illustration: PageIllustration,
        vocabDifficulty: PageVocabulary,
        sentences: [BookSentence]
    ) {
        self.pageNumber = pageNumber
        self.sceneTitle = sceneTitle
        self.plotStage = plotStage
        self.illustration = illustration
        self.vocabDifficulty = vocabDifficulty
        self.sentences = sentences
    }
}

public struct PictureBook: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let title: String
    public let theme: String
    public let ageGroup: AgeGroup
    public let difficulty: Difficulty
    public let vocabLevel: String
    public let source: BookSource
    public let createdAt: String
    public let pages: [BookPage]
    public var characterProfile: CharacterProfile?
    public var avatarUrl: String?

    public init(
        id: String,
        title: String,
        theme: String,
        ageGroup: AgeGroup,
        difficulty: Difficulty,
        vocabLevel: String,
        source: BookSource,
        createdAt: String,
        pages: [BookPage],
        characterProfile: CharacterProfile? = nil,
        avatarUrl: String? = nil
    ) {
        self.id = id
        self.title = title
        self.theme = theme
        self.ageGroup = ageGroup
        self.difficulty = difficulty
        self.vocabLevel = vocabLevel
        self.source = source
        self.createdAt = createdAt
        self.pages = pages
        self.characterProfile = characterProfile
        self.avatarUrl = avatarUrl
    }
}

public enum WordStatus: String, Codable, Sendable {
    case matched
    case close
    case missed
}

public struct WordEvaluation: Codable, Hashable, Identifiable, Sendable {
    public let id: Int
    public let word: String
    public let cleanWord: String
    public let status: WordStatus
    public let spokenWord: String?

    public init(id: Int, word: String, cleanWord: String, status: WordStatus, spokenWord: String?) {
        self.id = id
        self.word = word
        self.cleanWord = cleanWord
        self.status = status
        self.spokenWord = spokenWord
    }
}

public struct ReadingEvaluation: Codable, Hashable, Sendable {
    public let targetSentence: String
    public let spokenTranscript: String
    public let accuracy: Int
    public let threshold: Int
    public let passed: Bool
    public let stars: Int
    public let wordResults: [WordEvaluation]
    public let missedWords: [String]
    public let closeWords: [String]
    public let feedbackTitle: String
    public let feedbackDetail: String
    public let tips: [String]

    public init(
        targetSentence: String,
        spokenTranscript: String,
        accuracy: Int,
        threshold: Int,
        passed: Bool,
        stars: Int,
        wordResults: [WordEvaluation],
        missedWords: [String],
        closeWords: [String],
        feedbackTitle: String,
        feedbackDetail: String,
        tips: [String]
    ) {
        self.targetSentence = targetSentence
        self.spokenTranscript = spokenTranscript
        self.accuracy = accuracy
        self.threshold = threshold
        self.passed = passed
        self.stars = stars
        self.wordResults = wordResults
        self.missedWords = missedWords
        self.closeWords = closeWords
        self.feedbackTitle = feedbackTitle
        self.feedbackDetail = feedbackDetail
        self.tips = tips
    }
}

public struct SentenceAttempt: Codable, Hashable, Sendable {
    public var count: Int
    public var passed: Bool
    public var bestAccuracy: Int
    public var bestStars: Int
    public var lastAccuracy: Int
    public var lastTranscript: String
    public var lastWordResults: [WordEvaluation]

    public init(
        count: Int = 0,
        passed: Bool = false,
        bestAccuracy: Int = 0,
        bestStars: Int = 0,
        lastAccuracy: Int = 0,
        lastTranscript: String = "",
        lastWordResults: [WordEvaluation] = []
    ) {
        self.count = count
        self.passed = passed
        self.bestAccuracy = bestAccuracy
        self.bestStars = bestStars
        self.lastAccuracy = lastAccuracy
        self.lastTranscript = lastTranscript
        self.lastWordResults = lastWordResults
    }
}

public struct BookProgress: Codable, Hashable, Sendable {
    public let bookId: String
    public var unlockedIndex: Int
    public var currentIndex: Int
    public var attempts: [Int: SentenceAttempt]
    public var completedAt: String?

    public init(
        bookId: String,
        unlockedIndex: Int = 0,
        currentIndex: Int = 0,
        attempts: [Int: SentenceAttempt] = [:],
        completedAt: String? = nil
    ) {
        self.bookId = bookId
        self.unlockedIndex = unlockedIndex
        self.currentIndex = currentIndex
        self.attempts = attempts
        self.completedAt = completedAt
    }
}

public struct FlattenedSentence: Hashable, Identifiable, Sendable {
    public var id: Int { globalIndex }
    public let globalIndex: Int
    public let pageIndex: Int
    public let sentenceIndex: Int
    public let pageNumber: Int
    public let sentence: BookSentence
}

public struct ProgressStats: Hashable, Sendable {
    public let passedCount: Int
    public let totalSentences: Int
    public let percent: Int
    public let totalStars: Int
    public let maxStars: Int
    public let currentIndex: Int
    public let unlockedIndex: Int
    public let currentPageIndex: Int
    public let currentPageNumber: Int
    public let currentSentenceInPage: Int
    public let totalPages: Int
    public let isCompleted: Bool
}
