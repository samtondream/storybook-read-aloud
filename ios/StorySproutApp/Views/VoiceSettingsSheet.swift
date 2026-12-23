import SwiftUI
import StorySproutCore

struct VoiceSettingsSheet: View {
    @Environment(\.dismiss) var dismiss
    @EnvironmentObject var store: AppStore
    @EnvironmentObject var speech: SpeechService

    private let aiProviders: [(id: String, name: String)] = [
        ("auto", "自动优选 (服务端已配模型)"),
        ("gemini", "Google Gemini"),
        ("openai", "OpenAI GPT"),
        ("anthropic", "Anthropic Claude"),
        ("deepseek", "DeepSeek 深度求索"),
        ("openrouter", "OpenRouter 多模型聚合")
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("选择示范发音口音") {
                    Picker("口音", selection: $store.prefs.accent) {
                        ForEach(Accent.allCases) { accent in
                            Text("\(accent.flag) \(accent.displayName)").tag(accent)
                        }
                    }
                    .pickerStyle(.segmented)

                    Picker("示范音色", selection: $store.prefs.voiceStyle) {
                        ForEach(VoiceStyle.allCases) { style in
                            Text(style.displayName).tag(style)
                        }
                    }

                    let profile = VoiceCatalog.profile(accent: store.prefs.accent, style: store.prefs.voiceStyle)
                    Text("当前匹配音色：\(profile.displayLabel)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Section("语速调节") {
                    HStack {
                        Text("朗读语速")
                        Spacer()
                        Text(String(format: "%.2fx", store.prefs.speechRate))
                            .foregroundStyle(.secondary)
                    }
                    Slider(value: $store.prefs.speechRate, in: 0.70...1.15, step: 0.05)

                    Button("🎧 试听当前口音示范") {
                        let sample = store.prefs.accent == .uk
                            ? "Hello! Today we're going to read a lovely British English story together."
                            : "Hi there! Let's read this fun American English storybook together."
                        speech.speak(
                            text: sample,
                            accent: store.prefs.accent,
                            style: store.prefs.voiceStyle,
                            rate: store.prefs.speechRate,
                            neuralServerURL: store.prefs.neuralServerURL,
                            ttsEngine: store.prefs.ttsEngine,
                            elevenLabsModel: store.prefs.elevenLabsModel,
                            tone: store.prefs.expressiveTone,
                            customVoiceId: store.prefs.elevenLabsVoiceId,
                            accessCode: store.prefs.accessCode
                        )
                    }
                    .buttonStyle(.borderedProminent)
                }

                Section("🎙️ ElevenLabs V4 声音引擎") {
                    Picker("语音引擎", selection: $store.prefs.ttsEngine) {
                        Text("自动优选 (V4 → Edge)").tag("auto")
                        Text("优先 ElevenLabs V4").tag("elevenlabs")
                        Text("仅免费 Edge Neural").tag("edge")
                    }

                    Picker("V4 模型版本", selection: $store.prefs.elevenLabsModel) {
                        ForEach(ElevenLabsModel.allCases) { model in
                            Text(model.displayName).tag(model.rawValue)
                        }
                    }

                    Picker("情感语气标签", selection: $store.prefs.expressiveTone) {
                        ForEach(ExpressiveTone.allCases) { tone in
                            Text(tone.displayName).tag(tone.rawValue)
                        }
                    }

                    TextField("自定义 Voice ID（可选，克隆声音 ID）", text: $store.prefs.elevenLabsVoiceId)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)

                    Button("🎧 试听 V4 中英韩无缝混读") {
                        speech.speak(
                            text: "你好！欢迎来到 StorySprout。Today we are going to read a wonderful story together! 안녕하세요, 一起开心学英语吧！",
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
                    }
                    .buttonStyle(.bordered)
                }

                Section("世界大模型与云端分享服务") {
                    TextField("服务地址，如 https://xxx.onrender.com 或 http://192.168.1.8:3456", text: $store.prefs.neuralServerURL)
                        .keyboardType(.URL)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)

                    Picker("大模型提供商", selection: $store.prefs.aiProvider) {
                        ForEach(aiProviders, id: \.id) { item in
                            Text(item.name).tag(item.id)
                        }
                    }

                    TextField("指定模型名（可选，如 gemini-3.8-flash / gpt-4.1-mini）", text: $store.prefs.aiModel)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)

                    SecureField("好友访问口令（若服务端开启）", text: $store.prefs.accessCode)

                    Text("连接服务端后可同步启用美式/英式真人级神经网络示范发音，以及 Gemini / GPT / Claude / DeepSeek 绘本创作、读音教练和逐句精讲；留空则纯离线运行。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("发音、口音与 AI 设置")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") {
                        store.savePreferences()
                        dismiss()
                    }
                }
            }
        }
    }
}
