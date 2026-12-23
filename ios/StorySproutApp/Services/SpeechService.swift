import Foundation
import AVFoundation
import Speech
import CryptoKit
import StorySproutCore

@MainActor
final class SpeechService: NSObject, ObservableObject {
    @Published var isSpeaking = false
    @Published var isRecording = false
    @Published var interimTranscript = ""
    @Published var activeVoiceStatus = "Apple 系统高清语音"
    @Published var errorMessage: String?

    private let synthesizer = AVSpeechSynthesizer()
    private var audioPlayer: AVAudioPlayer?
    private var audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var speechRecognizer: SFSpeechRecognizer?
    private var latestTranscript = ""
    private var playbackTask: Task<Void, Never>?

    override init() {
        super.init()
        synthesizer.delegate = self
    }

    // MARK: - Playback (Neural Server TTS -> Apple High-Quality AVSpeechSynthesizer)

    func stopSpeaking() {
        playbackTask?.cancel()
        playbackTask = nil
        audioPlayer?.stop()
        audioPlayer = nil
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        isSpeaking = false
    }

    func speak(
        text: String,
        accent: Accent,
        style: VoiceStyle,
        rate: Double,
        neuralServerURL: String,
        ttsEngine: String = "auto",
        elevenLabsModel: String = "eleven_v4",
        tone: String = "auto",
        plotStage: String = "",
        isSingleWord: Bool = false,
        isBilingual: Bool = false,
        customVoiceId: String = "",
        accessCode: String = ""
    ) {
        let cleanText = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanText.isEmpty else { return }
        stopSpeaking()
        errorMessage = nil

        let trimmedServer = neuralServerURL.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedServer.isEmpty, let baseURL = URL(string: trimmedServer) {
            playbackTask = Task {
                do {
                    let result = try await fetchOrLoadCachedNeuralTTS(
                        text: cleanText,
                        accent: accent,
                        style: style,
                        rate: rate,
                        baseURL: baseURL,
                        ttsEngine: ttsEngine,
                        elevenLabsModel: elevenLabsModel,
                        tone: tone,
                        plotStage: plotStage,
                        isSingleWord: isSingleWord,
                        isBilingual: isBilingual,
                        customVoiceId: customVoiceId,
                        accessCode: accessCode
                    )
                    guard !Task.isCancelled else { return }
                    try playMP3Data(result.data)
                    if result.engine == "elevenlabs-v4" || result.model.hasPrefix("eleven_") {
                        activeVoiceStatus = "⚡ \(accent.flag) ElevenLabs \(result.model)"
                    } else {
                        let profile = VoiceCatalog.profile(accent: accent, style: style)
                        activeVoiceStatus = "✨ \(accent.flag) 神经网络示范 (\(profile.neuralVoiceID))"
                    }
                } catch {
                    guard !Task.isCancelled else { return }
                    speakWithAppleVoice(cleanText, accent: accent, style: style, rate: rate, isBilingual: isBilingual)
                }
            }
        } else {
            speakWithAppleVoice(cleanText, accent: accent, style: style, rate: rate, isBilingual: isBilingual)
        }
    }

    private func fetchOrLoadCachedNeuralTTS(
        text: String,
        accent: Accent,
        style: VoiceStyle,
        rate: Double,
        baseURL: URL,
        ttsEngine: String,
        elevenLabsModel: String,
        tone: String,
        plotStage: String,
        isSingleWord: Bool,
        isBilingual: Bool,
        customVoiceId: String,
        accessCode: String
    ) async throws -> (data: Data, engine: String, model: String) {
        let profile = VoiceCatalog.profile(accent: accent, style: style)
        let edgeRate = VoiceCatalog.edgeRateString(for: rate)
        let keyString = "\(ttsEngine)|\(customVoiceId.isEmpty ? profile.elevenLabsVoiceID : customVoiceId)|\(elevenLabsModel)|\(tone)|\(plotStage)|\(isSingleWord ? 1 : 0)|\(edgeRate)|\(text)"
        let digest = SHA256.hash(data: Data(keyString.utf8))
        let hex = digest.map { String(format: "%02x", $0) }.joined()

        let cachesDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let ttsDir = cachesDir.appendingPathComponent("StorySproutTTS", isDirectory: true)
        try? FileManager.default.createDirectory(at: ttsDir, withIntermediateDirectories: true)
        let fileURL = ttsDir.appendingPathComponent("\(hex).mp3")

        if let cached = try? Data(contentsOf: fileURL), !cached.isEmpty {
            return (cached, "cache", ttsEngine == "edge" ? "edge-neural" : elevenLabsModel)
        }

        let endpoint = baseURL.appendingPathComponent("api/tts")
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 12
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !accessCode.isEmpty {
            request.setValue(accessCode, forHTTPHeaderField: "X-Access-Code")
        }
        if !ttsEngine.isEmpty {
            request.setValue(ttsEngine, forHTTPHeaderField: "X-TTS-Engine")
        }
        if !elevenLabsModel.isEmpty {
            request.setValue(elevenLabsModel, forHTTPHeaderField: "X-ElevenLabs-Model")
        }
        if !customVoiceId.isEmpty {
            request.setValue(customVoiceId, forHTTPHeaderField: "X-ElevenLabs-Voice-ID")
        }

        let payload: [String: Any] = [
            "text": text,
            "accent": accent.rawValue,
            "style": style.rawValue,
            "rate": rate,
            "ttsEngine": ttsEngine,
            "modelId": elevenLabsModel,
            "tone": tone,
            "plotStage": plotStage,
            "isSingleWord": isSingleWord,
            "isBilingual": isBilingual,
            "customVoiceId": customVoiceId
        ]
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, !data.isEmpty else {
            throw URLError(.badServerResponse)
        }
        try? data.write(to: fileURL, options: .atomic)
        let engineHeader = http.value(forHTTPHeaderField: "X-TTS-Engine") ?? "edge-neural"
        let modelHeader = http.value(forHTTPHeaderField: "X-TTS-Model") ?? elevenLabsModel
        return (data, engineHeader, modelHeader)
    }

    private func playMP3Data(_ data: Data) throws {
        try configurePlaybackAudioSession()
        let player = try AVAudioPlayer(data: data)
        player.delegate = self
        player.prepareToPlay()
        audioPlayer = player
        isSpeaking = true
        player.play()
    }

    private func speakWithAppleVoice(_ text: String, accent: Accent, style: VoiceStyle, rate: Double, isBilingual: Bool = false) {
        try? configurePlaybackAudioSession()
        let utterance = AVSpeechUtterance(string: text)
        let hasChinese = text.range(of: "\\p{Han}", options: .regularExpression) != nil
        if isBilingual && hasChinese {
            utterance.voice = AVSpeechSynthesisVoice(language: "zh-CN")
            activeVoiceStatus = "🇨🇳 系统双语语音 (zh-CN)"
        } else {
            let selectedVoice = bestAppleVoice(for: accent, style: style)
            utterance.voice = selectedVoice ?? AVSpeechSynthesisVoice(language: accent.rawValue)
            let voiceName = selectedVoice?.name ?? accent.rawValue
            let qualityTag: String
            if let q = selectedVoice?.quality {
                switch q {
                case .premium: qualityTag = "Siri/超清"
                case .enhanced: qualityTag = "增强"
                default: qualityTag = "系统"
                }
            } else {
                qualityTag = "系统"
            }
            activeVoiceStatus = "\(accent.flag) \(voiceName) (\(qualityTag))"
        }

        let clamped = max(0.65, min(1.25, rate))
        utterance.rate = Float(AVSpeechUtteranceDefaultSpeechRate) * Float(clamped)
        utterance.pitchMultiplier = style == .male ? 0.94 : 1.04

        isSpeaking = true
        synthesizer.speak(utterance)
    }

    private func bestAppleVoice(for accent: Accent, style: VoiceStyle) -> AVSpeechSynthesisVoice? {
        let profile = VoiceCatalog.profile(accent: accent, style: style)
        let voices = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.language.replacingOccurrences(of: "_", with: "-").lowercased() == accent.rawValue.lowercased()
        }
        guard !voices.isEmpty else { return AVSpeechSynthesisVoice(language: accent.rawValue) }

        // Sort highest quality (.premium > .enhanced > .default), then preferred name rank
        let sorted = voices.sorted { lhs, rhs in
            if lhs.quality.rawValue != rhs.quality.rawValue {
                return lhs.quality.rawValue > rhs.quality.rawValue
            }
            let lhsRank = profile.applePreferredNames.firstIndex { lhs.name.localizedCaseInsensitiveContains($0) } ?? 999
            let rhsRank = profile.applePreferredNames.firstIndex { rhs.name.localizedCaseInsensitiveContains($0) } ?? 999
            return lhsRank < rhsRank
        }
        return sorted.first
    }

    private func configurePlaybackAudioSession() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
        try session.setActive(true)
    }

    // MARK: - Live Speech Recognition (en-US / en-GB)

    func startRecording(accent: Accent, onFinal: @escaping @MainActor (String) -> Void) {
        stopSpeaking()
        errorMessage = nil

        SFSpeechRecognizer.requestAuthorization { [weak self] authStatus in
            Task { @MainActor in
                guard let self else { return }
                switch authStatus {
                case .authorized:
                    self.requestMicrophoneAndRecord(accent: accent, onFinal: onFinal)
                case .denied, .restricted:
                    self.errorMessage = "请在 iOS 设置中允许 StorySprout 使用语音识别，或使用下方的“无麦克风练习”。"
                case .notDetermined:
                    self.errorMessage = "语音识别权限尚未授予，请重试。"
                @unknown default:
                    self.errorMessage = "语音识别暂不可用。"
                }
            }
        }
    }

    private func requestMicrophoneAndRecord(accent: Accent, onFinal: @escaping @MainActor (String) -> Void) {
        AVAudioSession.sharedInstance().requestRecordPermission { [weak self] granted in
            Task { @MainActor in
                guard let self else { return }
                guard granted else {
                    self.errorMessage = "请在 iOS 设置中允许麦克风访问，或使用“无麦克风练习”。"
                    return
                }
                self.beginAudioCapture(accent: accent, onFinal: onFinal)
            }
        }
    }

    private func beginAudioCapture(accent: Accent, onFinal: @escaping @MainActor (String) -> Void) {
        stopRecording(commitFinal: false)

        let recognizer = SFSpeechRecognizer(locale: Locale(identifier: accent.rawValue))
        guard let recognizer, recognizer.isAvailable else {
            errorMessage = "当前设备暂不支持 \(accent.displayName) 语音识别，可使用“无麦克风练习”。"
            return
        }
        speechRecognizer = recognizer

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            recognitionRequest = request
            latestTranscript = ""
            interimTranscript = ""

            let inputNode = audioEngine.inputNode
            let recordingFormat = inputNode.outputFormat(forBus: 0)
            inputNode.removeTap(onBus: 0)
            inputNode.installTap(onBus: 0, bufferSize: 1024, format: recordingFormat) { buffer, _ in
                request.append(buffer)
            }

            audioEngine.prepare()
            try audioEngine.start()
            isRecording = true

            var didDeliver = false
            recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                Task { @MainActor in
                    guard let self else { return }
                    if let result {
                        let text = result.bestTranscription.formattedString
                        self.latestTranscript = text
                        self.interimTranscript = text
                        if result.isFinal && !didDeliver {
                            didDeliver = true
                            self.cleanupAudioEngine()
                            onFinal(text)
                        }
                    }
                    if let error, !didDeliver {
                        let spoken = self.latestTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
                        self.cleanupAudioEngine()
                        if !spoken.isEmpty {
                            didDeliver = true
                            onFinal(spoken)
                        } else {
                            self.errorMessage = "未能识别到清晰语音（\(error.localizedDescription)），请重试。"
                        }
                    }
                }
            }
        } catch {
            cleanupAudioEngine()
            errorMessage = "无法启动麦克风录音：\(error.localizedDescription)"
        }
    }

    func stopRecording(commitFinal: Bool = true, onFinal: (@MainActor (String) -> Void)? = nil) {
        let captured = latestTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        recognitionRequest?.endAudio()
        if !commitFinal {
            recognitionTask?.cancel()
            cleanupAudioEngine()
            return
        }
        // Give SFSpeechRecognizer a brief moment to emit final result, or commit captured partial
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 250_000_000)
            if self.isRecording {
                self.cleanupAudioEngine()
                onFinal?(captured)
            }
        }
    }

    private func cleanupAudioEngine() {
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        audioEngine.inputNode.removeTap(onBus: 0)
        recognitionRequest = nil
        recognitionTask = nil
        isRecording = false
    }
}

extension SpeechService: AVSpeechSynthesizerDelegate {
    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isSpeaking = false
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor in
            self.isSpeaking = false
        }
    }
}

extension SpeechService: AVAudioPlayerDelegate {
    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        Task { @MainActor in
            self.isSpeaking = false
        }
    }
}
