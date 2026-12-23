import Foundation

public enum ReadingEvaluator {
    private static let contractions: [String: [String]] = [
        "i'm": ["i", "am"],
        "don't": ["do", "not"],
        "it's": ["it", "is"],
        "can't": ["cannot"],
        "let's": ["let", "us"],
        "we're": ["we", "are"],
        "they're": ["they", "are"],
        "you're": ["you", "are"],
        "he's": ["he", "is"],
        "she's": ["she", "is"],
        "that's": ["that", "is"],
        "there's": ["there", "is"],
        "didn't": ["did", "not"],
        "won't": ["will", "not"],
        "isn't": ["is", "not"],
        "wasn't": ["was", "not"],
        "couldn't": ["could", "not"],
        "wouldn't": ["would", "not"],
        "shouldn't": ["should", "not"],
        "aren't": ["are", "not"],
        "weren't": ["were", "not"],
        "haven't": ["have", "not"],
        "hasn't": ["has", "not"],
        "we'll": ["we", "will"],
        "i'll": ["i", "will"],
        "you'll": ["you", "will"],
        "it'll": ["it", "will"],
        "they'll": ["they", "will"],
        "i've": ["i", "have"],
        "we've": ["we", "have"],
        "you've": ["you", "have"],
        "they've": ["they", "have"],
        "what's": ["what", "is"],
        "where's": ["where", "is"],
        "who's": ["who", "is"]
    ]

    private static let numberWords: [String: String] = [
        "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four",
        "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine",
        "10": "ten", "11": "eleven", "12": "twelve", "13": "thirteen", "14": "fourteen",
        "15": "fifteen", "16": "sixteen", "17": "seventeen", "18": "eighteen", "19": "nineteen",
        "20": "twenty"
    ]

    private static let equivalentGroups: [[String]] = [
        ["to", "too", "two"], ["see", "sea"], ["sun", "son"], ["for", "four"],
        ["one", "won"], ["red", "read"], ["blue", "blew"], ["no", "know"],
        ["here", "hear"], ["there", "their"], ["bear", "bare"], ["tail", "tale"],
        ["flower", "flour"], ["night", "knight"], ["right", "write"], ["wood", "would"],
        ["ate", "eight"], ["by", "bye", "buy"], ["our", "hour"], ["meet", "meat"],
        ["pair", "pear"], ["wait", "weight"], ["week", "weak"], ["sail", "sale"],
        ["bee", "be"], ["hi", "high"], ["new", "knew"], ["wear", "where"],
        ["eye", "i"], ["dear", "deer"],
        // UK / US spelling equivalents
        ["color", "colour"], ["colors", "colours"], ["favorite", "favourite"],
        ["favorites", "favourites"], ["neighbor", "neighbour"], ["neighbors", "neighbours"],
        ["center", "centre"], ["gray", "grey"], ["mom", "mum"],
        ["flavor", "flavour"], ["humor", "humour"], ["honor", "honour"],
        ["traveling", "travelling"], ["traveled", "travelled"],
        ["meter", "metre"], ["theater", "theatre"], ["practice", "practise"],
        ["realize", "realise"], ["apologize", "apologise"]
    ]

    private static let equivalentIndex: [String: Set<String>] = {
        var index: [String: Set<String>] = [:]
        for group in equivalentGroups {
            let groupSet = Set(group)
            for word in group {
                index[word, default: []].formUnion(groupSet)
            }
        }
        return index
    }()

    private static func unifyTypography(_ text: String) -> String {
        text
            .replacingOccurrences(of: "\u{2018}", with: "'")
            .replacingOccurrences(of: "\u{2019}", with: "'")
            .replacingOccurrences(of: "\u{201B}", with: "'")
            .replacingOccurrences(of: "`", with: "'")
            .replacingOccurrences(of: "\u{201C}", with: "\"")
            .replacingOccurrences(of: "\u{201D}", with: "\"")
            .replacingOccurrences(of: "\u{2013}", with: " ")
            .replacingOccurrences(of: "\u{2014}", with: " ")
    }

    private static func trimNonAlnumApostrophe(_ s: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'"))
        return s.unicodeScalars
            .drop(while: { !allowed.contains($0) })
            .reversed()
            .drop(while: { !allowed.contains($0) })
            .reversed()
            .reduce(into: "") { $0.append(Character($1)) }
    }

    private static func trimDisplayPunctuation(_ s: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'?!.,;:"))
        let leadingTrimmed = s.unicodeScalars.drop(while: { !CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "'")).contains($0) })
        let trailingTrimmed = leadingTrimmed.reversed().drop(while: { !allowed.contains($0) }).reversed()
        return trailingTrimmed.reduce(into: "") { $0.append(Character($1)) }
    }

    private static func expandRawToken(_ rawToken: String) -> [String] {
        let lowered = trimNonAlnumApostrophe(unifyTypography(rawToken).lowercased())
        if lowered.isEmpty { return [] }
        if let expanded = contractions[lowered] {
            return expanded
        }
        if lowered.contains("-") {
            return lowered.split(separator: "-").flatMap { expandRawToken(String($0)) }
        }
        let stripped = lowered.replacingOccurrences(of: "'", with: "")
        if stripped.isEmpty { return [] }
        if let numberWord = numberWords[stripped] {
            return [numberWord]
        }
        return [stripped]
    }

    public static func normalizeText(_ text: String) -> [String] {
        let cleaned = unifyTypography(text)
            .replacingOccurrences(of: "--", with: " ")
            .replacingOccurrences(of: "-", with: " ")
            .replacingOccurrences(of: "/", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        if cleaned.isEmpty { return [] }
        return cleaned
            .split(whereSeparator: \.isWhitespace)
            .flatMap { expandRawToken(String($0)) }
    }

    public static func levenshtein(_ a: String, _ b: String) -> Int {
        if a == b { return 0 }
        let aChars = Array(a)
        let bChars = Array(b)
        if aChars.isEmpty { return bChars.count }
        if bChars.isEmpty { return aChars.count }

        var prev = Array(0...bChars.count)
        var curr = Array(repeating: 0, count: bChars.count + 1)

        for i in 1...aChars.count {
            curr[0] = i
            for j in 1...bChars.count {
                let cost = aChars[i - 1] == bChars[j - 1] ? 0 : 1
                curr[j] = min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
            }
            prev = curr
        }
        return prev[bChars.count]
    }

    private static func classifyPair(_ target: String, _ spoken: String) -> (WordStatus, Double) {
        if target == spoken { return (.matched, 1.0) }
        if let eq = equivalentIndex[target], eq.contains(spoken) {
            return (.matched, 1.0)
        }
        let dist = levenshtein(target, spoken)
        let maxLen = max(target.count, spoken.count)
        if (maxLen >= 4 && dist <= 1) || (maxLen >= 7 && dist <= 2) {
            return (.close, 0.75)
        }
        return (.missed, 0.0)
    }

    private struct AlignedToken {
        let status: WordStatus
        let score: Double
        let spokenWord: String?
    }

    private static func alignTokens(_ targetTokens: [String], _ spokenTokens: [String]) -> (aligned: [AlignedToken], extraCount: Int) {
        let n = targetTokens.count
        let m = spokenTokens.count
        let gapPenalty = -1.0

        var dp = Array(repeating: Array(repeating: 0.0, count: m + 1), count: n + 1)
        var trace = Array(repeating: Array(repeating: 0, count: m + 1), count: n + 1)

        if n > 0 {
            for i in 1...n {
                dp[i][0] = Double(i) * gapPenalty
                trace[i][0] = 2
            }
        }
        if m > 0 {
            for j in 1...m {
                dp[0][j] = Double(j) * gapPenalty
                trace[0][j] = 3
            }
        }

        if n > 0 && m > 0 {
            for i in 1...n {
                for j in 1...m {
                    let (status, _) = classifyPair(targetTokens[i - 1], spokenTokens[j - 1])
                    let pairWeight: Double = status == .matched ? 3.0 : (status == .close ? 1.5 : -2.0)
                    let diag = dp[i - 1][j - 1] + pairWeight
                    let up = dp[i - 1][j] + gapPenalty
                    let left = dp[i][j - 1] + gapPenalty

                    if diag >= up && diag >= left {
                        dp[i][j] = diag
                        trace[i][j] = 1
                    } else if up >= left {
                        dp[i][j] = up
                        trace[i][j] = 2
                    } else {
                        dp[i][j] = left
                        trace[i][j] = 3
                    }
                }
            }
        }

        var aligned = Array(repeating: AlignedToken(status: .missed, score: 0, spokenWord: nil), count: n)
        var i = n
        var j = m
        var extraCount = 0

        while i > 0 || j > 0 {
            let move = trace[i][j]
            if i > 0 && j > 0 && move == 1 {
                let (status, score) = classifyPair(targetTokens[i - 1], spokenTokens[j - 1])
                aligned[i - 1] = AlignedToken(status: status, score: score, spokenWord: spokenTokens[j - 1])
                if status == .missed { extraCount += 1 }
                i -= 1
                j -= 1
            } else if i > 0 && (j == 0 || move == 2) {
                aligned[i - 1] = AlignedToken(status: .missed, score: 0, spokenWord: nil)
                i -= 1
            } else {
                extraCount += 1
                j -= 1
            }
        }

        return (aligned, extraCount)
    }

    public static func evaluate(
        targetSentence: String,
        spokenTranscript: String,
        difficulty: Difficulty = .intermediate,
        thresholdOverride: Int? = nil
    ) -> ReadingEvaluation {
        let threshold = max(10, min(100, thresholdOverride ?? difficulty.defaultThreshold))
        let cleaned = unifyTypography(targetSentence)
            .replacingOccurrences(of: "--", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        struct DisplayWord {
            let raw: String
            let clean: String
        }

        var displayWords: [DisplayWord] = []
        var normTokens: [String] = []
        var tokenToDisplay: [Int] = []

        if !cleaned.isEmpty {
            for part in cleaned.split(whereSeparator: \.isWhitespace) {
                let piece = String(part)
                let expanded = expandRawToken(piece)
                if expanded.isEmpty { continue }
                let idx = displayWords.count
                let cleanDisplay = trimDisplayPunctuation(piece)
                displayWords.append(DisplayWord(raw: piece, clean: cleanDisplay.isEmpty ? piece : cleanDisplay))
                for tok in expanded {
                    normTokens.append(tok)
                    tokenToDisplay.append(idx)
                }
            }
        }

        let spokenTokens = normalizeText(spokenTranscript)

        if normTokens.isEmpty {
            return ReadingEvaluation(
                targetSentence: targetSentence,
                spokenTranscript: spokenTranscript,
                accuracy: 0,
                threshold: threshold,
                passed: false,
                stars: 0,
                wordResults: [],
                missedWords: [],
                closeWords: [],
                feedbackTitle: "句子为空",
                feedbackDetail: "当前没有可评测的英文句子。",
                tips: ["请先选择一条有效的英文句子。"]
            )
        }

        if spokenTokens.isEmpty {
            let results = displayWords.enumerated().map { idx, dw in
                WordEvaluation(id: idx, word: dw.raw, cleanWord: dw.clean, status: .missed, spokenWord: nil)
            }
            return ReadingEvaluation(
                targetSentence: targetSentence,
                spokenTranscript: spokenTranscript.trimmingCharacters(in: .whitespacesAndNewlines),
                accuracy: 0,
                threshold: threshold,
                passed: false,
                stars: 0,
                wordResults: results,
                missedWords: displayWords.map(\.clean),
                closeWords: [],
                feedbackTitle: "还没有听到声音哦",
                feedbackDetail: "请靠近麦克风，清晰朗读句子后再试一次。",
                tips: [
                    "可以先点击“听示范”，跟着标准发音慢慢读。",
                    "如果处于安静环境，可切换“无麦克风练习”输入校验。"
                ]
            )
        }

        let (aligned, extraCount) = alignTokens(normTokens, spokenTokens)
        var buckets = Array(repeating: [AlignedToken](), count: displayWords.count)
        for (tIdx, item) in aligned.enumerated() {
            buckets[tokenToDisplay[tIdx]].append(item)
        }

        let wordResults: [WordEvaluation] = displayWords.enumerated().map { idx, dw in
            let items = buckets[idx]
            let allMatched = items.allSatisfy { $0.status == .matched }
            let allMissed = items.allSatisfy { $0.status == .missed }
            let anyMissed = items.contains { $0.status == .missed }
            let status: WordStatus = allMatched ? .matched : (allMissed ? .missed : (anyMissed ? .close : .close))
            let spoken = items.compactMap(\.spokenWord).joined(separator: " ")
            return WordEvaluation(
                id: idx,
                word: dw.raw,
                cleanWord: dw.clean,
                status: status,
                spokenWord: spoken.isEmpty ? nil : spoken
            )
        }

        let scoreSum = aligned.reduce(0.0) { $0 + $1.score }
        let baseAccuracy = (scoreSum / Double(normTokens.count)) * 100.0
        let excessExtras = max(0, extraCount - 1)
        let extraPenalty = min(20, excessExtras * 4)
        let accuracy = max(0, min(100, Int(baseAccuracy.rounded()) - extraPenalty))

        let passed = accuracy >= threshold
        let stars = accuracy >= 90 ? 3 : (passed ? 2 : 0)

        let missedWords = wordResults.filter { $0.status == .missed }.map(\.cleanWord)
        let closeWords = wordResults.filter { $0.status == .close }.map(\.cleanWord)

        let feedbackTitle: String
        let feedbackDetail: String
        var tips: [String] = []

        if accuracy >= 95 {
            feedbackTitle = "太棒了！发音非常标准！"
            feedbackDetail = "准确度 \(accuracy)%，已顺利解锁下一句。"
        } else if passed {
            feedbackTitle = "朗读过关！继续加油！"
            feedbackDetail = "准确度 \(accuracy)%（达标线 \(threshold)%），成功解锁下一句。"
            let watch = (missedWords + closeWords).prefix(3)
            if !watch.isEmpty {
                tips.append("可以再留意一下这些词的发音：\(watch.joined(separator: "、"))。")
            }
        } else {
            feedbackTitle = "还差一点点，再试一次吧！"
            feedbackDetail = "本次准确度 \(accuracy)%，达到 \(threshold)% 就能解锁下一句。"
            if !missedWords.isEmpty {
                tips.append("重点练习未识别出的单词：\(missedWords.prefix(4).joined(separator: "、"))（点击句中单词可听单个发音）。")
            }
            if !closeWords.isEmpty {
                tips.append("发音接近但可更清晰的词：\(closeWords.prefix(3).joined(separator: "、"))。")
            }
            if tips.isEmpty {
                tips.append("试着放慢语速，把每个单词读完整。")
            }
        }

        return ReadingEvaluation(
            targetSentence: targetSentence,
            spokenTranscript: spokenTranscript.trimmingCharacters(in: .whitespacesAndNewlines),
            accuracy: accuracy,
            threshold: threshold,
            passed: passed,
            stars: stars,
            wordResults: wordResults,
            missedWords: missedWords,
            closeWords: closeWords,
            feedbackTitle: feedbackTitle,
            feedbackDetail: feedbackDetail,
            tips: tips
        )
    }
}
