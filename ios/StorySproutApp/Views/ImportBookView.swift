import SwiftUI
import UniformTypeIdentifiers
import StorySproutCore

struct ImportBookView: View {
    @EnvironmentObject var store: AppStore

    @State private var rawText = ""
    @State private var filename = ""
    @State private var titleOverride = ""
    @State private var ageGroup: AgeGroup = .age6to8
    @State private var difficulty: Difficulty = .intermediate
    @State private var parsedPreview: PictureBook?
    @State private var errorMsg: String?
    @State private var showFileImporter = false

    var body: some View {
        NavigationStack {
            Form {
                Section("1. 快速模板或导入本地文件") {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack {
                            Button("TXT 示例") { loadTemplate("text", name: "sample.txt") }
                            Button("Markdown 示例") { loadTemplate("markdown", name: "sample.md") }
                            Button("JSON 示例") { loadTemplate("json", name: "sample.json") }
                            Button("CSV 示例") { loadTemplate("csv", name: "sample.csv") }
                        }
                        .buttonStyle(.bordered)
                    }
                    Button {
                        showFileImporter = true
                    } label: {
                        Label(filename.isEmpty ? "从“文件”选择 TXT / MD / JSON / CSV" : "已选文件：\(filename)", systemImage: "doc.badge.plus")
                    }
                }

                Section("2. 绘本参数（可选覆盖）") {
                    TextField("绘本标题（留空自动识别）", text: $titleOverride)
                    Picker("适合年龄", selection: $ageGroup) {
                        ForEach(AgeGroup.allCases) { age in
                            Text(age.displayName).tag(age)
                        }
                    }
                    Picker("难度等级", selection: $difficulty) {
                        ForEach(Difficulty.allCases) { diff in
                            Text(diff.displayName).tag(diff)
                        }
                    }
                }

                Section("3. 粘贴或编辑绘本原文") {
                    TextEditor(text: $rawText)
                        .frame(minHeight: 160)
                        .font(.system(.footnote, design: .monospaced))
                    Button("🔍 解析预览") {
                        parseNow()
                    }
                    .buttonStyle(.borderedProminent)
                }

                if let errorMsg {
                    Section {
                        Text(errorMsg)
                            .foregroundStyle(.red)
                    }
                }

                if let preview = parsedPreview {
                    Section("4. 解析结果预览（\(preview.pages.count) 页 · \(preview.vocabLevel)）") {
                        ForEach(preview.pages) { page in
                            VStack(alignment: .leading, spacing: 4) {
                                Text("第 \(page.pageNumber) 页 · \(page.sceneTitle) (\(page.plotStage))")
                                    .font(.subheadline.bold())
                                ForEach(page.sentences) { sent in
                                    Text("• \(sent.text)")
                                        .font(.caption)
                                    if !sent.chineseHint.isEmpty {
                                        Text("  \(sent.chineseHint)")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            }
                        }

                        Button("导入并开始跟读 →") {
                            store.saveBookAndOpen(preview)
                            parsedPreview = nil
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.green)
                    }
                }
            }
            .navigationTitle("导入绘本")
            .fileImporter(
                isPresented: $showFileImporter,
                allowedContentTypes: [.plainText, .json, .commaSeparatedText],
                allowsMultipleSelection: false
            ) { result in
                guard case .success(let urls) = result, let url = urls.first else { return }
                let didAccess = url.startAccessingSecurityScopedResource()
                defer { if didAccess { url.stopAccessingSecurityScopedResource() } }
                if let text = try? String(contentsOf: url, encoding: .utf8) {
                    filename = url.lastPathComponent
                    rawText = text
                    parseNow()
                }
            }
        }
    }

    private func loadTemplate(_ key: String, name: String) {
        filename = name
        rawText = BookParser.importTemplates[key] ?? ""
        parseNow()
    }

    private func parseNow() {
        errorMsg = nil
        do {
            parsedPreview = try BookParser.parse(
                rawText: rawText,
                filename: filename,
                titleOverride: titleOverride,
                ageOverride: ageGroup,
                difficultyOverride: difficulty
            )
        } catch {
            parsedPreview = nil
            errorMsg = error.localizedDescription
        }
    }
}
