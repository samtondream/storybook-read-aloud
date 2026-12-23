import Foundation
import Testing
@testable import StorySproutCore

@Suite("StorySproutCore Tests")
struct StorySproutCoreTests {
    @Test("Evaluator handles exact, contractions, and UK/US spelling equivalents")
    func evaluatorExactContractionsAndUkUs() {
        let exact = ReadingEvaluator.evaluate(
            targetSentence: "The warm sun shines in the blue sky!",
            spokenTranscript: "the warm sun shines in the blue sky"
        )
        #expect(exact.accuracy == 100)
        #expect(exact.passed == true)
        #expect(exact.stars == 3)

        let ukUs = ReadingEvaluator.evaluate(
            targetSentence: "My favorite color in the center is gray.",
            spokenTranscript: "My favourite colour in the centre is grey"
        )
        #expect(ukUs.accuracy == 100)
        #expect(ukUs.passed == true)

        let contractions = ReadingEvaluator.evaluate(
            targetSentence: "It's sunny to see 3 stars!",
            spokenTranscript: "it is sunny too sea three stars"
        )
        #expect(contractions.accuracy == 100)
        #expect(contractions.passed == true)
    }

    @Test("Evaluator detects missing words and fails low accuracy")
    func evaluatorMissingWordAndLowAccuracy() {
        let missing = ReadingEvaluator.evaluate(
            targetSentence: "Milo walks into the green garden.",
            spokenTranscript: "Milo walks the green garden",
            difficulty: .beginner
        )
        #expect(missing.passed == true)
        #expect(missing.missedWords == ["into"])

        let low = ReadingEvaluator.evaluate(
            targetSentence: "Luna looks through her silver telescope every night.",
            spokenTranscript: "Luna"
        )
        #expect(low.passed == false)
        #expect(low.stars == 0)
        #expect(!low.tips.isEmpty)
    }

    @Test("ProgressTracker enforces sequential lock and completion")
    func progressTrackerSequentialLockAndCompletion() {
        let book = SampleBooks.all[0]
        let flat = ProgressTracker.flattenSentences(book: book)
        var progress = ProgressTracker.initialProgress(for: book)

        #expect(ProgressTracker.canAccessSentence(progress, globalIndex: 0) == true)
        #expect(ProgressTracker.canAccessSentence(progress, globalIndex: 1) == false)
        #expect(ProgressTracker.goToSentence(progress, book: book, targetIndex: 1).blocked == true)

        let failEval = ReadingEvaluator.evaluate(targetSentence: flat[0].sentence.text, spokenTranscript: "wrong")
        let failOutcome = ProgressTracker.recordAttempt(progress: progress, book: book, globalIndex: 0, evaluation: failEval)
        progress = failOutcome.progress
        #expect(failOutcome.newlyUnlocked == false)
        #expect(progress.unlockedIndex == 0)

        for idx in 0..<flat.count {
            let passEval = ReadingEvaluator.evaluate(targetSentence: flat[idx].sentence.text, spokenTranscript: flat[idx].sentence.text)
            let outcome = ProgressTracker.recordAttempt(progress: progress, book: book, globalIndex: idx, evaluation: passEval)
            progress = outcome.progress
            if idx < flat.count - 1 {
                #expect(outcome.newlyUnlocked == true)
                progress = ProgressTracker.advanceSentence(progress, book: book).progress
            } else {
                #expect(outcome.bookJustCompleted == true)
            }
        }

        let stats = ProgressTracker.stats(for: progress, book: book)
        #expect(stats.isCompleted == true)
        #expect(stats.percent == 100)
    }

    @Test("BookParser supports TXT, Markdown, JSON, and CSV formats")
    func bookParserAllFormats() throws {
        let txtBook = try BookParser.parse(rawText: BookParser.importTemplates["text"]!)
        #expect(txtBook.title == "The Little Blue Boat")
        #expect(txtBook.pages.count == 2)
        #expect(txtBook.pages[0].sentences[0].chineseHint == "Sam 有一艘蓝色的小船。")

        let mdBook = try BookParser.parse(rawText: BookParser.importTemplates["markdown"]!, filename: "garden.md")
        #expect(mdBook.ageGroup == .age3to5)
        #expect(mdBook.pages.count == 2)

        let jsonBook = try BookParser.parse(rawText: BookParser.importTemplates["json"]!, filename: "fox.json")
        #expect(jsonBook.title == "Pip the Curious Fox")
        #expect(jsonBook.pages.count == 2)

        let csvBook = try BookParser.parse(rawText: BookParser.importTemplates["csv"]!, filename: "school.csv")
        #expect(csvBook.pages.count == 2)
        #expect(csvBook.pages[0].sentences[0].text == "The school bell rings at eight o'clock.")
    }

    @Test("BookGenerator and VoiceCatalog produce expected US/UK profiles and stories")
    func bookGeneratorAndVoiceCatalog() throws {
        let young = try BookGenerator.generate(topic: "花园蝴蝶", ageGroup: .age3to5, difficulty: .beginner)
        let older = try BookGenerator.generate(topic: "Paper Airplane", ageGroup: .age9to12, difficulty: .advanced, pageCount: 4)

        #expect(young.pages.count == 5)
        #expect(young.theme == "garden")
        #expect(older.pages.count == 4)
        #expect(older.theme == "adventure")
        #expect(older.title.lowercased().contains("paper airplane"))

        let usStory = VoiceCatalog.profile(accent: .us, style: .story)
        let ukMale = VoiceCatalog.profile(accent: .uk, style: .male)
        #expect(usStory.neuralVoiceID == "en-US-AnaNeural")
        #expect(ukMale.neuralVoiceID == "en-GB-RyanNeural")
        #expect(VoiceCatalog.edgeRateString(for: 0.75) == "-25%")
        #expect(VoiceCatalog.edgeRateString(for: 1.0) == "+0%")
        #expect(usStory.elevenLabsVoiceID == "EXAVITQu4vr4xnSDxMaL")
        #expect(ukMale.elevenLabsVoiceID == "JBFqnCBsd6RMkjVDRZzb")
        #expect(VoiceCatalog.buildExpressiveText("Watch out!", tone: .auto, plotStage: "挑战") == "[whispers] Watch out!")
        #expect(VoiceCatalog.buildExpressiveText("rocket", tone: .auto, plotStage: "挑战", isSingleWord: true) == "rocket")
        #expect(VoiceCatalog.buildExpressiveText("Hello!", tone: .neutral) == "Hello!")
    }

    @Test("CharacterProfile and illustrated PictureBook Codable round-trip")
    func characterProfileCodableRoundTrip() throws {
        let hero = CharacterProfile(name: "Leo", artStyle: "watercolor", hairStyle: "short", hasGlasses: true)
        var book = try BookGenerator.generate(topic: "太空探索", ageGroup: .age6to8, difficulty: .intermediate, heroName: "Leo", pageCount: 3)
        book.characterProfile = hero
        book.avatarUrl = "/assets/img-demo.png"

        let encoded = try JSONEncoder().encode(book)
        let decoded = try JSONDecoder().decode(PictureBook.self, from: encoded)
        #expect(decoded.characterProfile?.name == "Leo")
        #expect(decoded.characterProfile?.hasGlasses == true)
        #expect(decoded.avatarUrl == "/assets/img-demo.png")
    }
}
