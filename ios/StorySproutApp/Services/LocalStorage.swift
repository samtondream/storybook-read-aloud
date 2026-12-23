import Foundation
import StorySproutCore

struct UserPreferences: Codable, Equatable {
    var accent: Accent = .us
    var voiceStyle: VoiceStyle = .story
    var ttsEngine: String = "auto"
    var elevenLabsModel: String = "eleven_v4"
    var expressiveTone: String = "auto"
    var elevenLabsVoiceId: String = ""
    var speechRate: Double = 0.9
    var showChineseHint: Bool = true
    var customThreshold: Int? = nil
    var neuralServerURL: String = ""
    var aiProvider: String = "auto"
    var aiModel: String = ""
    var accessCode: String = ""
}

enum LocalStorage {
    private static var baseDir: URL {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let dir = support.appendingPathComponent("StorySprout", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private static var booksURL: URL { baseDir.appendingPathComponent("custom_books.json") }
    private static var progressURL: URL { baseDir.appendingPathComponent("progress_map.json") }
    private static var prefsURL: URL { baseDir.appendingPathComponent("preferences.json") }

    static func loadCustomBooks() -> [PictureBook] {
        guard let data = try? Data(contentsOf: booksURL),
              let decoded = try? JSONDecoder().decode([PictureBook].self, from: data) else {
            return []
        }
        return decoded
    }

    static func saveCustomBooks(_ books: [PictureBook]) {
        guard let data = try? JSONEncoder().encode(books) else { return }
        try? data.write(to: booksURL, options: .atomic)
    }

    static func loadProgressMap() -> [String: BookProgress] {
        guard let data = try? Data(contentsOf: progressURL),
              let decoded = try? JSONDecoder().decode([String: BookProgress].self, from: data) else {
            return [:]
        }
        return decoded
    }

    static func saveProgressMap(_ map: [String: BookProgress]) {
        guard let data = try? JSONEncoder().encode(map) else { return }
        try? data.write(to: progressURL, options: .atomic)
    }

    static func loadPreferences() -> UserPreferences {
        guard let data = try? Data(contentsOf: prefsURL),
              let decoded = try? JSONDecoder().decode(UserPreferences.self, from: data) else {
            return UserPreferences()
        }
        return decoded
    }

    static func savePreferences(_ prefs: UserPreferences) {
        guard let data = try? JSONEncoder().encode(prefs) else { return }
        try? data.write(to: prefsURL, options: .atomic)
    }
}
