import Foundation

public enum BookParseError: LocalizedError, Sendable {
    case emptyInput
    case invalidJSON(String)
    case missingContent(String)

    public var errorDescription: String? {
        switch self {
        case .emptyInput:
            return "请先粘贴或选择绘本内容。"
        case .invalidJSON(let detail):
            return "JSON 格式解析失败：\(detail)"
        case .missingContent(let detail):
            return detail
        }
    }
}

public enum BookParser {
    private static let stopwords: Set<String> = [
        "a", "an", "the", "and", "or", "but", "if", "in", "on", "at", "to", "for", "of",
        "with", "by", "from", "up", "out", "as", "is", "am", "are", "was", "were", "be",
        "been", "being", "have", "has", "had", "do", "does", "did", "will", "would",
        "could", "should", "can", "may", "might", "it", "its", "he", "she", "they",
        "them", "their", "we", "our", "you", "your", "i", "me", "my", "this", "that",
        "these", "those", "there", "here", "then", "than", "so", "not", "no", "yes",
        "very", "too", "all", "one", "two", "said", "says", "into", "over", "under"
    ]

    private static let abbreviations: [(String, String)] = [
        ("Mr.", "Mr__DOT__"), ("Mrs.", "Mrs__DOT__"), ("Ms.", "Ms__DOT__"),
        ("Dr.", "Dr__DOT__"), ("Prof.", "Prof__DOT__"), ("St.", "St__DOT__"),
        ("Jr.", "Jr__DOT__"), ("Sr.", "Sr__DOT__"), ("a.m.", "a__DOT__m__DOT__"),
        ("p.m.", "p__DOT__m__DOT__"), ("A.M.", "A__DOT__M__DOT__"), ("P.M.", "P__DOT__M__DOT__")
    ]

    private static let themeKeywords: [(String, [String])] = [
        ("space", ["space", "star", "stars", "moon", "planet", "rocket", "astronaut", "galaxy", "太空", "宇宙", "星星", "火箭"]),
        ("ocean", ["ocean", "sea", "whale", "dolphin", "fish", "coral", "beach", "wave", "海洋", "大海", "鲸鱼", "海豚"]),
        ("forest", ["forest", "wood", "woods", "tree", "trees", "owl", "fox", "deer", "bear", "森林", "树林", "狐狸", "小熊"]),
        ("dinosaur", ["dinosaur", "dino", "fossil", "jurassic", "恐龙", "化石"]),
        ("garden", ["garden", "flower", "seed", "plant", "butterfly", "bee", "sun", "morning", "花园", "花朵", "种子", "蝴蝶"]),
        ("baking", ["bake", "baking", "cake", "cookie", "bread", "kitchen", "oven", "pie", "烘焙", "蛋糕", "饼干", "面包"]),
        ("robot", ["robot", "gear", "machine", "code", "invent", "science", "机器人", "发明", "科学"]),
        ("school", ["school", "class", "teacher", "desk", "library", "book", "friend", "学校", "教室", "老师"]),
        ("winter", ["snow", "winter", "ice", "snowman", "scarf", "cold", "冬天", "下雪", "雪人"]),
        ("farm", ["farm", "cow", "pig", "sheep", "duck", "barn", "tractor", "农场", "小羊", "小鸭"]),
        ("music", ["music", "song", "piano", "drum", "violin", "sing", "melody", "音乐", "唱歌", "钢琴"])
    ]

    public static let importTemplates: [String: String] = [
        "text": """
        Title: The Little Blue Boat
        Age: 6-8
        Difficulty: beginner
        Theme: ocean

        Page 1: Setting Sail
        Sam has a little blue boat. | Sam 有一艘蓝色的小船。
        The morning sea is calm and bright. | 早晨的大海平静又明亮。

        Page 2: Meeting a Friend
        A silver dolphin jumps beside the boat. | 一只银色海豚在小船旁跃出水面。
        "Hello, dolphin!" says Sam with a big smile. | “你好，海豚！”Sam 露出灿烂的笑容说。
        """,
        "markdown": """
        # Title: Lily's Garden Surprise
        Age: 3-5
        Difficulty: beginner
        Theme: garden

        ## Page 1: A Tiny Seed
        Lily puts a tiny seed into the brown soil. | Lily 把一颗小种子放进棕色的泥土里。
        She gives it cool water every morning. | 她每天早上给它浇凉凉的水。

        ## Page 2: A Green Sprout
        One sunny day, a little green sprout pops up! | 一个晴朗的日子，一株绿芽冒了出来！
        Lily claps her hands and laughs happily. | Lily 拍拍手，开心地笑了起来。
        """,
        "json": """
        {
          "title": "Pip the Curious Fox",
          "theme": "forest",
          "ageGroup": "6-8",
          "difficulty": "intermediate",
          "pages": [
            {
              "pageNumber": 1,
              "sceneTitle": "Morning in the Woods",
              "plotStage": "开端",
              "sentences": [
                { "text": "Pip the little red fox wakes up under a tall pine tree.", "chineseHint": "小红狐 Pip 在一棵高大的松树下醒来。" },
                { "text": "He smells sweet berries drifting from the sunny valley.", "chineseHint": "他闻到了阳光山谷飘来的甜美浆果香。" }
              ]
            },
            {
              "pageNumber": 2,
              "sceneTitle": "Sharing the Basket",
              "plotStage": "结局",
              "sentences": [
                { "text": "Pip finds a basket of blueberries and shares them with Owl.", "chineseHint": "Pip 找到一篮蓝莓，并和猫头鹰分享。" }
              ]
            }
          ]
        }
        """,
        "csv": """
        page,scene,sentence,hint
        1,Morning Bell,"The school bell rings at eight o'clock.",学校的铃声在八点响起。
        1,Morning Bell,"Mia opens her bright notebook on the desk.",Mia 在课桌上打开了明亮的笔记本。
        2,Art Class,"Today the students paint colorful birds together.",今天同学们一起画彩色的鸟儿。
        """
    ]

    public static func inferTheme(from text: String) -> String {
        let lower = text.lowercased()
        for (theme, words) in themeKeywords {
            for w in words {
                if w.range(of: "^[a-z0-9\\s-]+$", options: .regularExpression) != nil {
                    let escaped = NSRegularExpression.escapedPattern(for: w)
                    if lower.range(of: "\\b\(escaped)\\b", options: .regularExpression) != nil {
                        return theme
                    }
                } else if lower.contains(w) {
                    return theme
                }
            }
        }
        return "adventure"
    }

    public static func splitIntoSentences(_ text: String) -> [String] {
        var working = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if working.isEmpty { return [] }

        for (abbr, token) in abbreviations {
            working = working.replacingOccurrences(of: abbr, with: token)
        }
        working = working.replacingOccurrences(
            of: "(\\d)\\.(\\d)",
            with: "$1__DEC__$2",
            options: .regularExpression
        )
        working = working.replacingOccurrences(of: "...", with: "__ELLIPSIS__")

        let collapsed = working.replacingOccurrences(of: "\\n+", with: " ", options: .regularExpression)
        let pattern = "(?<=[.!?][\"'”’)]?)\\s+(?=[A-Z0-9\"“‘(])"
        let regex = try? NSRegularExpression(pattern: pattern)
        let nsRange = NSRange(collapsed.startIndex..<collapsed.endIndex, in: collapsed)

        var chunks: [String] = []
        var lastIndex = collapsed.startIndex
        if let regex {
            for match in regex.matches(in: collapsed, range: nsRange) {
                if let range = Range(match.range, in: collapsed) {
                    chunks.append(String(collapsed[lastIndex..<range.lowerBound]))
                    lastIndex = range.upperBound
                }
            }
        }
        chunks.append(String(collapsed[lastIndex...]))

        return chunks.compactMap { chunk in
            var restored = chunk
                .replacingOccurrences(of: "__DEC__", with: ".")
                .replacingOccurrences(of: "__ELLIPSIS__", with: "...")
            for (abbr, token) in abbreviations {
                restored = restored.replacingOccurrences(of: token, with: abbr)
            }
            let cleaned = restored.trimmingCharacters(in: .whitespacesAndNewlines)
            return cleaned.isEmpty ? nil : cleaned
        }
    }

    public static func analyzeVocabulary(sentences: [BookSentence]) -> PageVocabulary {
        let texts = sentences.map(\.text).filter { !$0.isEmpty }
        guard !texts.isEmpty else {
            return PageVocabulary(level: "基础 Pre-A1", cefr: "Pre-A1", avgWordsPerSentence: 0, uniqueWordCount: 0, keyWords: [])
        }

        var counts: [Int] = []
        var allUnique: Set<String> = []
        var contentWords: [String: (length: Int, tier: String)] = [:]

        for sentence in texts {
            let cleaned = sentence.lowercased().replacingOccurrences(of: "[^a-z'\\s-]", with: " ", options: .regularExpression)
            let words = cleaned.split(whereSeparator: \.isWhitespace).map { String($0).trimmingCharacters(in: CharacterSet(charactersIn: "'")) }.filter { !$0.isEmpty }
            counts.append(words.count)
            for w in words {
                allUnique.insert(w)
                if !stopwords.contains(w) && w.count >= 3 && contentWords[w] == nil {
                    let tier = w.count >= 8 ? "进阶词" : (w.count >= 6 ? "核心词" : "基础词")
                    contentWords[w] = (w.count, tier)
                }
            }
        }

        let avg = Double(counts.reduce(0, +)) / Double(max(1, counts.count))
        let longCount = contentWords.values.filter { $0.length >= 7 }.count

        let level: String
        let cefr: String
        if avg > 11 || longCount >= 3 {
            level = "挑战 A2"
            cefr = "A2"
        } else if avg > 6.5 || longCount >= 1 {
            level = "进阶 A1"
            cefr = "A1"
        } else {
            level = "基础 Pre-A1"
            cefr = "Pre-A1"
        }

        let sortedKeys = contentWords
            .sorted { $0.value.length > $1.value.length }
            .prefix(5)
            .map { VocabWord(word: $0.key, tier: $0.value.tier) }

        return PageVocabulary(
            level: level,
            cefr: cefr,
            avgWordsPerSentence: (avg * 10).rounded() / 10,
            uniqueWordCount: allUnique.count,
            keyWords: sortedKeys
        )
    }

    public static func parse(
        rawText: String,
        filename: String = "",
        titleOverride: String? = nil,
        ageOverride: AgeGroup? = nil,
        difficultyOverride: Difficulty? = nil
    ) throws -> PictureBook {
        let trimmed = rawText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { throw BookParseError.emptyInput }

        let format = detectFormat(trimmed, filename: filename)
        switch format {
        case "json":
            return try parseJSON(trimmed, titleOverride: titleOverride, ageOverride: ageOverride, difficultyOverride: difficultyOverride)
        case "csv":
            return try parseCSV(trimmed, titleOverride: titleOverride, ageOverride: ageOverride, difficultyOverride: difficultyOverride)
        default:
            return try parseTextOrMarkdown(trimmed, titleOverride: titleOverride, ageOverride: ageOverride, difficultyOverride: difficultyOverride)
        }
    }

    private static func detectFormat(_ text: String, filename: String) -> String {
        let lower = filename.lowercased()
        if lower.hasSuffix(".json") { return "json" }
        if lower.hasSuffix(".csv") { return "csv" }
        if lower.hasSuffix(".md") || lower.hasSuffix(".markdown") { return "markdown" }

        if text.hasPrefix("{") || text.hasPrefix("[") { return "json" }
        let lines = text.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if lines.count >= 2 && lines[0].contains(",") && lines[1].contains(",") &&
            lines[0].range(of: "^(page|sentence|1,)", options: [.regularExpression, .caseInsensitive]) != nil {
            return "csv"
        }
        return "text"
    }

    private struct RawPage {
        var pageNumber: Int
        var sceneTitle: String
        var plotStage: String
        var sentences: [(text: String, hint: String)]
    }

    private static func parseSentenceLine(_ line: String) -> [(String, String)] {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return [] }
        if let pipe = trimmed.firstIndex(of: "|") {
            let en = String(trimmed[..<pipe]).trimmingCharacters(in: .whitespaces)
            let zh = String(trimmed[trimmed.index(after: pipe)...]).trimmingCharacters(in: .whitespaces)
            if en.isEmpty { return [] }
            let subs = splitIntoSentences(en)
            return subs.enumerated().map { idx, text in
                (text, idx == subs.count - 1 ? zh : "")
            }
        }
        return splitIntoSentences(trimmed).map { ($0, "") }
    }

    private static func parseTextOrMarkdown(
        _ text: String,
        titleOverride: String?,
        ageOverride: AgeGroup?,
        difficultyOverride: Difficulty?
    ) throws -> PictureBook {
        let lines = text.replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
        var metaTitle = ""
        var metaAge = ""
        var metaDiff = ""
        var metaTheme = ""
        var bodyLines: [String] = []
        var inHeader = true

        let metaRegex = try! NSRegularExpression(pattern: "^(?:#\\s*)?(Title|标题|Age|AgeGroup|年龄|Difficulty|难度|Theme|主题)\\s*[:：]\\s*(.+)$", options: .caseInsensitive)

        for rawLine in lines {
            let trimmed = rawLine.trimmingCharacters(in: .whitespaces)
            if inHeader && trimmed.isEmpty { continue }
            let range = NSRange(trimmed.startIndex..<trimmed.endIndex, in: trimmed)
            if inHeader, let match = metaRegex.firstMatch(in: trimmed, range: range),
               let keyRange = Range(match.range(at: 1), in: trimmed),
               let valRange = Range(match.range(at: 2), in: trimmed) {
                let key = trimmed[keyRange].lowercased()
                let val = String(trimmed[valRange]).trimmingCharacters(in: .whitespaces)
                if key == "title" || key == "标题" { metaTitle = val }
                else if key == "age" || key == "agegroup" || key == "年龄" { metaAge = val }
                else if key == "difficulty" || key == "难度" { metaDiff = val.lowercased() }
                else if key == "theme" || key == "主题" { metaTheme = val.lowercased() }
                continue
            }
            inHeader = false
            bodyLines.append(rawLine)
        }

        let markerRegex = try! NSRegularExpression(
            pattern: "^(?:#{1,3}\\s*)?(?:Page|P)\\s*(\\d+)\\b(?:\\s*[:：\\-—]\\s*(.*))?$|^第\\s*(\\d+)\\s*页(?:\\s*[:：\\-—]\\s*(.*))?$|^---+\\s*$",
            options: .caseInsensitive
        )

        let hasMarkers = bodyLines.contains { line in
            let t = line.trimmingCharacters(in: .whitespaces)
            return markerRegex.firstMatch(in: t, range: NSRange(t.startIndex..<t.endIndex, in: t)) != nil
        }

        var pages: [RawPage] = []

        if hasMarkers {
            var current: RawPage?
            for rawLine in bodyLines {
                let t = rawLine.trimmingCharacters(in: .whitespaces)
                if t.isEmpty { continue }
                let range = NSRange(t.startIndex..<t.endIndex, in: t)
                if let match = markerRegex.firstMatch(in: t, range: range) {
                    if let cur = current, !cur.sentences.isEmpty {
                        pages.append(cur)
                    }
                    let numStr = [1, 3].compactMap { idx -> String? in
                        guard let r = Range(match.range(at: idx), in: t) else { return nil }
                        return String(t[r])
                    }.first
                    let sceneStr = [2, 4].compactMap { idx -> String? in
                        guard let r = Range(match.range(at: idx), in: t) else { return nil }
                        return String(t[r])
                    }.first?.trimmingCharacters(in: .whitespaces) ?? ""
                    let pNum = Int(numStr ?? "") ?? (pages.count + 1)
                    current = RawPage(pageNumber: pNum, sceneTitle: sceneStr.isEmpty ? "Page \(pNum)" : sceneStr, plotStage: "", sentences: [])
                    continue
                }
                if current == nil {
                    current = RawPage(pageNumber: 1, sceneTitle: "Page 1", plotStage: "", sentences: [])
                }
                let cleanLine = t.replacingOccurrences(of: "^[-*]\\s+", with: "", options: .regularExpression)
                current?.sentences.append(contentsOf: parseSentenceLine(cleanLine))
            }
            if let cur = current, !cur.sentences.isEmpty {
                pages.append(cur)
            }
        } else {
            let body = bodyLines.joined(separator: "\n")
            let paragraphs = body.components(separatedBy: "\n\n").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            if paragraphs.count > 1 {
                for (idx, para) in paragraphs.enumerated() {
                    var sents: [(String, String)] = []
                    for line in para.components(separatedBy: "\n") {
                        sents.append(contentsOf: parseSentenceLine(line))
                    }
                    if !sents.isEmpty {
                        pages.append(RawPage(pageNumber: pages.count + 1, sceneTitle: "Page \(idx + 1)", plotStage: "", sentences: sents))
                    }
                }
            } else {
                var allSents: [(String, String)] = []
                for line in bodyLines {
                    allSents.append(contentsOf: parseSentenceLine(line))
                }
                var idx = 0
                while idx < allSents.count {
                    let end = min(allSents.count, idx + 2)
                    let pNum = pages.count + 1
                    pages.append(RawPage(pageNumber: pNum, sceneTitle: "Page \(pNum)", plotStage: "", sentences: Array(allSents[idx..<end])))
                    idx = end
                }
            }
        }

        guard !pages.isEmpty else {
            throw BookParseError.missingContent("未能从文本中识别出有效的英文句子，请检查格式。")
        }

        let resolvedTitle = (titleOverride?.isEmpty == false ? titleOverride! : (metaTitle.isEmpty ? "Imported Picture Book" : metaTitle))
        let resolvedAge = ageOverride ?? AgeGroup(rawValue: metaAge) ?? .age6to8
        let resolvedDiff = difficultyOverride ?? Difficulty(rawValue: metaDiff) ?? .intermediate

        return buildCanonicalBook(
            title: resolvedTitle,
            themeHint: metaTheme,
            ageGroup: resolvedAge,
            difficulty: resolvedDiff,
            rawPages: pages
        )
    }

    private struct JSONSentenceInput: Decodable {
        let text: String?
        let chineseHint: String?
        let hint: String?
    }

    private struct JSONPageInput: Decodable {
        let pageNumber: Int?
        let sceneTitle: String?
        let title: String?
        let plotStage: String?
        let sentences: [JSONSentenceWrapper]?
    }

    private enum JSONSentenceWrapper: Decodable {
        case string(String)
        case object(JSONSentenceInput)

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let str = try? container.decode(String.self) {
                self = .string(str)
            } else {
                self = .object(try container.decode(JSONSentenceInput.self))
            }
        }
    }

    private struct JSONBookInput: Decodable {
        let title: String?
        let theme: String?
        let ageGroup: String?
        let difficulty: String?
        let pages: [JSONPageInput]?
    }

    private static func parseJSON(
        _ text: String,
        titleOverride: String?,
        ageOverride: AgeGroup?,
        difficultyOverride: Difficulty?
    ) throws -> PictureBook {
        guard let data = text.data(using: .utf8) else {
            throw BookParseError.invalidJSON("UTF-8 编码错误")
        }
        let decoded: JSONBookInput
        do {
            decoded = try JSONDecoder().decode(JSONBookInput.self, from: data)
        } catch {
            throw BookParseError.invalidJSON(error.localizedDescription)
        }
        guard let inputPages = decoded.pages, !inputPages.isEmpty else {
            throw BookParseError.missingContent("JSON 中缺少 pages 数组或有效句子。")
        }

        var rawPages: [RawPage] = []
        for (idx, p) in inputPages.enumerated() {
            var sents: [(String, String)] = []
            for item in p.sentences ?? [] {
                switch item {
                case .string(let s):
                    for sub in splitIntoSentences(s) { sents.append((sub, "")) }
                case .object(let obj):
                    if let t = obj.text?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty {
                        let h = (obj.chineseHint ?? obj.hint ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                        sents.append((t, h))
                    }
                }
            }
            if !sents.isEmpty {
                rawPages.append(RawPage(
                    pageNumber: p.pageNumber ?? (idx + 1),
                    sceneTitle: p.sceneTitle ?? p.title ?? "Page \(idx + 1)",
                    plotStage: p.plotStage ?? "",
                    sentences: sents
                ))
            }
        }

        guard !rawPages.isEmpty else {
            throw BookParseError.missingContent("JSON 绘本中没有任何有效句子。")
        }

        return buildCanonicalBook(
            title: titleOverride?.isEmpty == false ? titleOverride! : (decoded.title ?? "Imported JSON Storybook"),
            themeHint: decoded.theme ?? "",
            ageGroup: ageOverride ?? AgeGroup(rawValue: decoded.ageGroup ?? "") ?? .age6to8,
            difficulty: difficultyOverride ?? Difficulty(rawValue: decoded.difficulty ?? "") ?? .intermediate,
            rawPages: rawPages
        )
    }

    private static func parseCSVLine(_ line: String) -> [String] {
        var fields: [String] = []
        var current = ""
        var inQuotes = false
        let chars = Array(line)
        var i = 0
        while i < chars.count {
            let ch = chars[i]
            if ch == "\"" {
                if inQuotes && i + 1 < chars.count && chars[i + 1] == "\"" {
                    current.append("\"")
                    i += 1
                } else {
                    inQuotes.toggle()
                }
            } else if ch == "," && !inQuotes {
                fields.append(current.trimmingCharacters(in: .whitespaces))
                current = ""
            } else {
                current.append(ch)
            }
            i += 1
        }
        fields.append(current.trimmingCharacters(in: .whitespaces))
        return fields
    }

    private static func parseCSV(
        _ text: String,
        titleOverride: String?,
        ageOverride: AgeGroup?,
        difficultyOverride: Difficulty?
    ) throws -> PictureBook {
        let lines = text.replacingOccurrences(of: "\r\n", with: "\n")
            .components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        guard !lines.isEmpty else { throw BookParseError.emptyInput }

        let firstRow = parseCSVLine(lines[0]).map { $0.lowercased() }
        let hasHeader = firstRow.contains("sentence") || firstRow.contains("text") || firstRow.contains("page")

        var pageCol = 0
        var sceneCol = -1
        var sentenceCol = 1
        var hintCol = 2
        var startIdx = 0

        if hasHeader {
            startIdx = 1
            pageCol = firstRow.firstIndex(where: { $0 == "page" || $0 == "pagenumber" }) ?? 0
            sceneCol = firstRow.firstIndex(where: { $0 == "scene" || $0 == "scenetitle" || $0 == "title" }) ?? -1
            sentenceCol = firstRow.firstIndex(where: { $0 == "sentence" || $0 == "text" }) ?? -1
            hintCol = firstRow.firstIndex(where: { $0 == "hint" || $0 == "chinesehint" }) ?? -1
            if sentenceCol == -1 {
                throw BookParseError.missingContent("CSV 表头缺少 sentence 或 text 列。")
            }
        } else if firstRow.count >= 4 {
            pageCol = 0; sceneCol = 1; sentenceCol = 2; hintCol = 3
        }

        var buckets: [Int: RawPage] = [:]
        for line in lines.dropFirst(startIdx) {
            let cols = parseCSVLine(line)
            guard sentenceCol < cols.count else { continue }
            let pNum = max(1, Int(pageCol < cols.count ? cols[pageCol] : "1") ?? 1)
            let scene = (sceneCol >= 0 && sceneCol < cols.count) ? cols[sceneCol] : ""
            let sentText = cols[sentenceCol]
            let hint = (hintCol >= 0 && hintCol < cols.count) ? cols[hintCol] : ""
            if sentText.isEmpty { continue }

            var bucket = buckets[pNum] ?? RawPage(pageNumber: pNum, sceneTitle: scene, plotStage: "", sentences: [])
            if !scene.isEmpty && bucket.sceneTitle.isEmpty { bucket.sceneTitle = scene }
            for sub in splitIntoSentences(sentText) {
                bucket.sentences.append((sub, hint))
            }
            buckets[pNum] = bucket
        }

        let sortedPages = buckets.values.sorted { $0.pageNumber < $1.pageNumber }
        guard !sortedPages.isEmpty else {
            throw BookParseError.missingContent("未能从 CSV 中解析出有效的英文句子。")
        }

        return buildCanonicalBook(
            title: titleOverride?.isEmpty == false ? titleOverride! : "Imported CSV Storybook",
            themeHint: "",
            ageGroup: ageOverride ?? .age6to8,
            difficulty: difficultyOverride ?? .intermediate,
            rawPages: sortedPages
        )
    }

    private static func buildCanonicalBook(
        title: String,
        themeHint: String,
        ageGroup: AgeGroup,
        difficulty: Difficulty,
        rawPages: [RawPage]
    ) -> PictureBook {
        let allEnglish = title + " " + rawPages.flatMap { $0.sentences.map(\.0) }.joined(separator: " ")
        let theme = themeHint.isEmpty ? inferTheme(from: allEnglish) : themeHint
        let moods = ["morning", "curious", "wonder", "warm", "joyful"]
        let stages = ["开端", "发展", "探索", "高潮", "结局"]

        let pages: [BookPage] = rawPages.enumerated().map { idx, rp in
            let pNum = idx + 1
            let bookSentences = rp.sentences.enumerated().map { sIdx, pair in
                BookSentence(id: "imp-p\(pNum)-s\(sIdx + 1)", text: pair.text, chineseHint: pair.hint)
            }
            let stageIdx = min(stages.count - 1, Int(Double(idx) / Double(max(1, rawPages.count - 1)) * Double(stages.count - 1)))
            return BookPage(
                pageNumber: pNum,
                sceneTitle: rp.sceneTitle.isEmpty ? "Page \(pNum)" : rp.sceneTitle,
                plotStage: rp.plotStage.isEmpty ? stages[stageIdx] : rp.plotStage,
                illustration: PageIllustration(
                    theme: theme,
                    mood: moods[idx % moods.count],
                    timeOfDay: idx == rawPages.count - 1 ? "sunset" : (idx == 0 ? "morning" : "day"),
                    pageNumber: pNum
                ),
                vocabDifficulty: analyzeVocabulary(sentences: bookSentences),
                sentences: bookSentences
            )
        }

        let overallVocab = analyzeVocabulary(sentences: pages.flatMap(\.sentences))
        return PictureBook(
            id: "imported-\(UUID().uuidString.prefix(8))",
            title: title.trimmingCharacters(in: .whitespacesAndNewlines),
            theme: theme,
            ageGroup: ageGroup,
            difficulty: difficulty,
            vocabLevel: overallVocab.level,
            source: .imported,
            createdAt: ISO8601DateFormatter().string(from: Date()),
            pages: pages
        )
    }
}
