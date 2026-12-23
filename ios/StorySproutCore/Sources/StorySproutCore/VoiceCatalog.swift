import Foundation

public enum ElevenLabsModel: String, Codable, CaseIterable, Identifiable, Sendable {
    case v4 = "eleven_v4"
    case v4Turbo = "eleven_v4_turbo"
    case v3 = "eleven_v3"

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .v4: return "ElevenLabs V4（电影级绘本情感）"
        case .v4Turbo: return "ElevenLabs V4 Turbo（低延迟实时）"
        case .v3: return "ElevenLabs V3（高表现力兼容）"
        }
    }
}

public enum ExpressiveTone: String, Codable, CaseIterable, Identifiable, Sendable {
    case auto
    case story
    case cheerful
    case whisper
    case excited
    case neutral

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .auto: return "自动匹配情节语气"
        case .story: return "温暖讲故事"
        case .cheerful: return "欢快鼓励"
        case .whisper: return "神秘悄悄话"
        case .excited: return "惊喜兴奋"
        case .neutral: return "标准无标签"
        }
    }

    public var audioTag: String {
        switch self {
        case .auto: return ""
        case .story: return "[warmly]"
        case .cheerful: return "[cheerfully]"
        case .whisper: return "[whispers]"
        case .excited: return "[excited]"
        case .neutral: return ""
        }
    }
}

public struct VoiceProfile: Hashable, Sendable {
    public let accent: Accent
    public let style: VoiceStyle
    public let neuralVoiceID: String
    public let elevenLabsVoiceID: String
    public let displayLabel: String
    public let applePreferredNames: [String]
}

public enum VoiceCatalog {
    public static func profile(accent: Accent, style: VoiceStyle) -> VoiceProfile {
        switch (accent, style) {
        case (.us, .story):
            return VoiceProfile(
                accent: .us,
                style: .story,
                neuralVoiceID: "en-US-AnaNeural",
                elevenLabsVoiceID: "EXAVITQu4vr4xnSDxMaL",
                displayLabel: "美式童声绘本 (Ana / Sarah)",
                applePreferredNames: ["Ava", "Samantha", "Nicky", "Allison", "Alex"]
            )
        case (.us, .clear):
            return VoiceProfile(
                accent: .us,
                style: .clear,
                neuralVoiceID: "en-US-AriaNeural",
                elevenLabsVoiceID: "21m00Tcm4TlvDq8ikWAM",
                displayLabel: "美式清晰女声 (Aria / Rachel)",
                applePreferredNames: ["Zoe", "Samantha", "Ava", "Susan", "Victoria"]
            )
        case (.us, .male):
            return VoiceProfile(
                accent: .us,
                style: .male,
                neuralVoiceID: "en-US-GuyNeural",
                elevenLabsVoiceID: "pNInz6obpgDQGcFmaJgB",
                displayLabel: "美式温暖男声 (Guy / Adam)",
                applePreferredNames: ["Aaron", "Evan", "Nathan", "Alex", "Fred"]
            )
        case (.uk, .story):
            return VoiceProfile(
                accent: .uk,
                style: .story,
                neuralVoiceID: "en-GB-MaisieNeural",
                elevenLabsVoiceID: "ThT5KcBeYPX3keUQqHPh",
                displayLabel: "英式童声绘本 (Maisie / Dorothy)",
                applePreferredNames: ["Serena", "Martha", "Kate", "Stephanie"]
            )
        case (.uk, .clear):
            return VoiceProfile(
                accent: .uk,
                style: .clear,
                neuralVoiceID: "en-GB-SoniaNeural",
                elevenLabsVoiceID: "Xb7hH8MSUJpSbSDYk0k2",
                displayLabel: "英式标准女声 (Sonia / Alice)",
                applePreferredNames: ["Stephanie", "Serena", "Kate", "Martha"]
            )
        case (.uk, .male):
            return VoiceProfile(
                accent: .uk,
                style: .male,
                neuralVoiceID: "en-GB-RyanNeural",
                elevenLabsVoiceID: "JBFqnCBsd6RMkjVDRZzb",
                displayLabel: "英式标准男声 (Ryan / George)",
                applePreferredNames: ["Arthur", "Daniel", "Oliver", "Malcolm"]
            )
        }
    }

    public static func buildExpressiveText(
        _ text: String,
        tone: ExpressiveTone = .neutral,
        plotStage: String = "",
        isSingleWord: Bool = false
    ) -> String {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return "" }
        if isSingleWord || tone == .neutral { return clean }

        let tag: String
        if tone == .auto {
            if plotStage.contains("开端") { tag = "[cheerfully]" }
            else if plotStage.contains("探索") || plotStage.contains("相遇") { tag = "[curiously]" }
            else if plotStage.contains("挑战") { tag = "[whispers]" }
            else if plotStage.contains("高潮") || plotStage.contains("转折") { tag = "[excited]" }
            else { tag = "[warmly]" }
        } else {
            tag = tone.audioTag
        }

        return tag.isEmpty ? clean : "\(tag) \(clean)"
    }

    public static func edgeRateString(for rate: Double) -> String {
        let clamped = max(0.65, min(1.25, rate))
        let pct = Int(((clamped - 1.0) * 100.0).rounded())
        return pct >= 0 ? "+\(pct)%" : "\(pct)%"
    }
}
