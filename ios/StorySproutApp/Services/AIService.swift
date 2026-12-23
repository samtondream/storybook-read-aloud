import Foundation
import StorySproutCore

struct AIExplainResult: Codable, Sendable {
    struct KeyWord: Codable, Identifiable, Sendable {
        var id: String { word }
        let word: String
        let ipa: String
        let meaning: String
        let example: String
    }

    let translation: String
    let keyWords: [KeyWord]
    let grammarTip: String
    let engine: String
    let provider: String
    let model: String
}

struct AICoachResult: Codable, Sendable {
    struct WordTip: Codable, Identifiable, Sendable {
        var id: String { word }
        let word: String
        let phoneticTip: String
        let practiceTip: String
    }

    let praise: String
    let summary: String
    let wordTips: [WordTip]
    let nextStep: String
    let engine: String
    let provider: String
    let model: String
}

@MainActor
enum AIService {
    private static func makeRequest(
        endpointPath: String,
        serverURL: String,
        prefs: UserPreferences,
        body: [String: Any]
    ) throws -> URLRequest {
        let trimmed = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let base = URL(string: trimmed), !trimmed.isEmpty else {
            throw URLError(.badURL)
        }
        var req = URLRequest(url: base.appendingPathComponent(endpointPath))
        req.httpMethod = "POST"
        req.timeoutInterval = 15
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !prefs.aiProvider.isEmpty {
            req.setValue(prefs.aiProvider, forHTTPHeaderField: "X-AI-Provider")
        }
        if !prefs.aiModel.isEmpty {
            req.setValue(prefs.aiModel, forHTTPHeaderField: "X-AI-Model")
        }
        if !prefs.accessCode.isEmpty {
            req.setValue(prefs.accessCode, forHTTPHeaderField: "X-Access-Code")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        return req
    }

    static func explainSentence(
        sentence: String,
        ageGroup: AgeGroup,
        prefs: UserPreferences
    ) async -> AIExplainResult {
        if let req = try? makeRequest(
            endpointPath: "api/ai/explain",
            serverURL: prefs.neuralServerURL,
            prefs: prefs,
            body: [
                "sentence": sentence,
                "ageGroup": ageGroup.rawValue,
                "accent": prefs.accent.rawValue
            ]
        ) {
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200,
               let decoded = try? JSONDecoder().decode(AIExplainResult.self, from: data) {
                return decoded
            }
        }

        let vocab = BookParser.analyzeVocabulary(sentences: [BookSentence(id: "tmp", text: sentence)])
        return AIExplainResult(
            translation: "（本地模式）配置服务端地址后可使用 Gemini/GPT/Claude 进行整句精讲。",
            keyWords: vocab.keyWords.map {
                AIExplainResult.KeyWord(word: $0.word, ipa: "", meaning: "\($0.tier) · 点击句中单词可听发音", example: sentence)
            },
            grammarTip: "本句词汇难度 \(vocab.level)，共 \(vocab.uniqueWordCount) 个不同词，注意清晰朗读每个音节。",
            engine: "local",
            provider: "local",
            model: "offline-vocab"
        )
    }

    static func coachReading(
        evaluation: ReadingEvaluation,
        ageGroup: AgeGroup,
        prefs: UserPreferences
    ) async -> AICoachResult {
        if let req = try? makeRequest(
            endpointPath: "api/ai/coach",
            serverURL: prefs.neuralServerURL,
            prefs: prefs,
            body: [
                "targetSentence": evaluation.targetSentence,
                "spokenTranscript": evaluation.spokenTranscript,
                "missedWords": evaluation.missedWords,
                "closeWords": evaluation.closeWords,
                "accuracy": evaluation.accuracy,
                "accent": prefs.accent.rawValue,
                "ageGroup": ageGroup.rawValue
            ]
        ) {
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200,
               let decoded = try? JSONDecoder().decode(AICoachResult.self, from: data) {
                return decoded
            }
        }

        let focus = Array((evaluation.missedWords + evaluation.closeWords).prefix(3))
        return AICoachResult(
            praise: evaluation.accuracy >= 80 ? "读得真棒！语调越来越自然了！" : "勇敢开口就很棒，再试一次会更清晰！",
            summary: focus.isEmpty ? "整句发音很完整，继续保持！" : "建议重点练习：\(focus.joined(separator: "、"))。",
            wordTips: focus.map {
                AICoachResult.WordTip(
                    word: $0,
                    phoneticTip: "注意清辅音与词尾收音清晰。",
                    practiceTip: "点击该词先慢速跟读两遍。"
                )
            },
            nextStep: "先调慢语速听一遍示范，再完整跟读一次。",
            engine: "local",
            provider: "local",
            model: "offline-phonics"
        )
    }

    static func generateBook(
        topic: String,
        ageGroup: AgeGroup,
        difficulty: Difficulty,
        heroName: String,
        pageCount: Int,
        prefs: UserPreferences
    ) async throws -> (book: PictureBook, engineLabel: String) {
        if let req = try? makeRequest(
            endpointPath: "api/generate-book",
            serverURL: prefs.neuralServerURL,
            prefs: prefs,
            body: [
                "topic": topic,
                "ageGroup": ageGroup.rawValue,
                "difficulty": difficulty.rawValue,
                "heroName": heroName,
                "pageCount": pageCount
            ]
        ) {
            struct GenEnvelope: Decodable {
                let book: PictureBook
                let engine: String?
                let provider: String?
                let model: String?
            }
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200,
               let decoded = try? JSONDecoder().decode(GenEnvelope.self, from: data) {
                let label = decoded.engine == "llm"
                    ? "\(decoded.provider ?? "AI") · \(decoded.model ?? "")"
                    : "服务端模板"
                return (decoded.book, label)
            }
        }

        let local = try BookGenerator.generate(
            topic: topic,
            ageGroup: ageGroup,
            difficulty: difficulty,
            heroName: heroName,
            pageCount: pageCount
        )
        return (local, "本地智能引擎")
    }

    static func createShareURL(for book: PictureBook, prefs: UserPreferences) async -> String? {
        guard let encodedBook = try? JSONEncoder().encode(book),
              let bookObj = try? JSONSerialization.jsonObject(with: encodedBook),
              let req = try? makeRequest(
                endpointPath: "api/share",
                serverURL: prefs.neuralServerURL,
                prefs: prefs,
                body: ["book": bookObj]
              ) else {
            return nil
        }
        struct ShareResp: Decodable { let sharePath: String }
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              let http = resp as? HTTPURLResponse,
              http.statusCode == 200,
              let decoded = try? JSONDecoder().decode(ShareResp.self, from: data) else {
            return nil
        }
        let base = prefs.neuralServerURL.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "/+$", with: "", options: .regularExpression)
        return base + decoded.sharePath
    }

    static func designCharacterFromPhoto(
        photoDataUrl: String,
        childName: String,
        artStyle: String,
        ageGroup: AgeGroup,
        prefs: UserPreferences
    ) async -> (character: CharacterProfile, avatarUrl: String?, engineLabel: String) {
        if let req = try? makeRequest(
            endpointPath: "api/ai/design-character",
            serverURL: prefs.neuralServerURL,
            prefs: prefs,
            body: [
                "photoDataUrl": photoDataUrl,
                "childName": childName,
                "artStyle": artStyle,
                "ageGroup": ageGroup.rawValue
            ]
        ) {
            struct DesignResp: Decodable {
                let characterProfile: CharacterProfile
                let avatarUrl: String?
                let imageEngine: String?
            }
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200,
               let decoded = try? JSONDecoder().decode(DesignResp.self, from: data) {
                return (decoded.characterProfile, decoded.avatarUrl, decoded.imageEngine ?? "AI 造型")
            }
        }

        let safeName = childName.trimmingCharacters(in: .whitespacesAndNewlines)
        let fallback = CharacterProfile(name: safeName.isEmpty ? "Sunny" : safeName, artStyle: artStyle)
        return (fallback, nil, "本地矢量卡通")
    }

    static func createPhotoStorybook(
        photoDataUrl: String,
        childName: String,
        topic: String,
        ageGroup: AgeGroup,
        difficulty: Difficulty,
        artStyle: String,
        pageCount: Int,
        existingCharacter: CharacterProfile?,
        existingAvatarUrl: String?,
        prefs: UserPreferences
    ) async throws -> (book: PictureBook, character: CharacterProfile, avatarUrl: String?, engineLabel: String) {
        var body: [String: Any] = [
            "photoDataUrl": photoDataUrl,
            "childName": childName,
            "topic": topic,
            "ageGroup": ageGroup.rawValue,
            "difficulty": difficulty.rawValue,
            "artStyle": artStyle,
            "pageCount": pageCount
        ]
        if let existingCharacter,
           let encoded = try? JSONEncoder().encode(existingCharacter),
           let obj = try? JSONSerialization.jsonObject(with: encoded) {
            body["existingCharacter"] = obj
        }
        if let existingAvatarUrl {
            body["existingAvatarUrl"] = existingAvatarUrl
        }

        if let req = try? makeRequest(
            endpointPath: "api/ai/photo-storybook",
            serverURL: prefs.neuralServerURL,
            prefs: prefs,
            body: body
        ) {
            struct PhotoBookResp: Decodable {
                let book: PictureBook
                let characterProfile: CharacterProfile
                let avatarUrl: String?
                let storyEngine: String?
                let imageEngine: String?
            }
            if let (data, resp) = try? await URLSession.shared.data(for: req),
               let http = resp as? HTTPURLResponse,
               http.statusCode == 200,
               let decoded = try? JSONDecoder().decode(PhotoBookResp.self, from: data) {
                let label = "\(decoded.storyEngine ?? "AI") · \(decoded.imageEngine ?? "插画")"
                return (decoded.book, decoded.characterProfile, decoded.avatarUrl, label)
            }
        }

        let safeName = childName.trimmingCharacters(in: .whitespacesAndNewlines)
        let char = existingCharacter ?? CharacterProfile(name: safeName.isEmpty ? "Sunny" : safeName, artStyle: artStyle)
        let generated = try BookGenerator.generate(
            topic: topic,
            ageGroup: ageGroup,
            difficulty: difficulty,
            heroName: char.name,
            pageCount: pageCount
        )
        let updatedPages = generated.pages.map { page in
            var ill = page.illustration
            ill.artStyle = artStyle
            ill.character = char
            return BookPage(
                pageNumber: page.pageNumber,
                sceneTitle: page.sceneTitle,
                plotStage: page.plotStage,
                illustration: ill,
                vocabDifficulty: page.vocabDifficulty,
                sentences: page.sentences
            )
        }
        let personalized = PictureBook(
            id: generated.id,
            title: generated.title,
            theme: generated.theme,
            ageGroup: generated.ageGroup,
            difficulty: generated.difficulty,
            vocabLevel: generated.vocabLevel,
            source: .generated,
            createdAt: generated.createdAt,
            pages: updatedPages,
            characterProfile: char,
            avatarUrl: existingAvatarUrl
        )
        return (personalized, char, existingAvatarUrl, "本地定制卡通")
    }
}
