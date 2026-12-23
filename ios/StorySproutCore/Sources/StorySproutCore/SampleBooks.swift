import Foundation

public enum SampleBooks {
    private static func makeBook(
        id: String,
        title: String,
        theme: String,
        ageGroup: AgeGroup,
        difficulty: Difficulty,
        rawPages: [(sceneTitle: String, plotStage: String, timeOfDay: String, sentences: [(String, String, String)])]
    ) -> PictureBook {
        let pages: [BookPage] = rawPages.enumerated().map { idx, rp in
            let pNum = idx + 1
            let sents = rp.sentences.map { BookSentence(id: $0.0, text: $0.1, chineseHint: $0.2) }
            return BookPage(
                pageNumber: pNum,
                sceneTitle: rp.sceneTitle,
                plotStage: rp.plotStage,
                illustration: PageIllustration(theme: theme, mood: "warm", timeOfDay: rp.timeOfDay, pageNumber: pNum),
                vocabDifficulty: BookParser.analyzeVocabulary(sentences: sents),
                sentences: sents
            )
        }
        let overall = BookParser.analyzeVocabulary(sentences: pages.flatMap(\.sentences))
        return PictureBook(
            id: id,
            title: title,
            theme: theme,
            ageGroup: ageGroup,
            difficulty: difficulty,
            vocabLevel: overall.level,
            source: .builtin,
            createdAt: "2026-01-01T00:00:00Z",
            pages: pages
        )
    }

    public static let all: [PictureBook] = [
        makeBook(
            id: "builtin-milo-morning",
            title: "Milo's Sunny Morning",
            theme: "garden",
            ageGroup: .age3to5,
            difficulty: .beginner,
            rawPages: [
                ("Wake Up", "开端", "morning", [
                    ("m1-s1", "The warm sun shines in the blue sky.", "温暖的太阳照耀在蓝色的天空中。"),
                    ("m1-s2", "Milo the little cat opens his eyes.", "小猫 Milo 睁开了眼睛。")
                ]),
                ("Into the Garden", "探索", "day", [
                    ("m2-s1", "Milo walks into the green garden.", "Milo 走进绿色的花园。"),
                    ("m2-s2", "He sees three yellow flowers by the path.", "他在小路旁看见了三朵黄色的花。")
                ]),
                ("A New Friend", "相遇", "day", [
                    ("m3-s1", "A small blue bird sits on a tree.", "一只蓝色的小鸟停在树上。"),
                    ("m3-s2", "\"Good morning, bird!\" says Milo.", "“早上好，小鸟！”Milo 说。")
                ]),
                ("Play Time", "高潮", "day", [
                    ("m4-s1", "They jump and chase a red butterfly.", "他们跳起来追逐一只红色的蝴蝶。")
                ]),
                ("Happy Nap", "结局", "sunset", [
                    ("m5-s1", "Now Milo drinks milk and takes a cozy nap.", "现在 Milo 喝了牛奶，舒舒服服地打个盹。")
                ])
            ]
        ),
        makeBook(
            id: "builtin-luna-starmap",
            title: "Luna and the Star Map",
            theme: "space",
            ageGroup: .age6to8,
            difficulty: .intermediate,
            rawPages: [
                ("The Attic Telescope", "开端", "evening", [
                    ("l1-s1", "Luna looks through her silver telescope every night.", "Luna 每天晚上都用她的银色望远镜看星空。"),
                    ("l1-s2", "Tonight, a tiny golden star blinks twice at her!", "今晚，一颗小小的金星朝她眨了两次眼！")
                ]),
                ("Launch Time", "启程", "night", [
                    ("l2-s1", "She puts on her white helmet and climbs into a paper rocket.", "她戴上白色头盔，爬进了一艘纸火箭。"),
                    ("l2-s2", "Whoosh! Up they zoom past fluffy silver clouds.", "嗖的一声！他们飞越了松软的银色云朵。")
                ]),
                ("The Lost Map", "探索", "night", [
                    ("l3-s1", "On the crescent moon, a friendly robot waves a map.", "在弯弯的月亮上，一位友善的机器人挥舞着地图。"),
                    ("l3-s2", "\"Two stars are missing from our sky!\" he explains.", "“我们的天空少了两颗星星！”他解释道。")
                ]),
                ("Comet Cloud", "挑战", "night", [
                    ("l4-s1", "They steer carefully around a swirling comet cloud.", "他们小心地绕过一团旋转的彗星云。"),
                    ("l4-s2", "Luna spots the missing stars hiding behind Saturn.", "Luna 发现失踪的星星躲在土星后面。")
                ]),
                ("Homeward Glow", "结局", "sunset", [
                    ("l5-s1", "With the stars back in place, the whole galaxy shines brightly.", "星星回到原位后，整片银河闪闪发光。"),
                    ("l5-s2", "Luna drifts safely back to bed with a big smile.", "Luna 带着灿烂的笑容安全回到床上。")
                ])
            ]
        ),
        makeBook(
            id: "builtin-whispering-woods",
            title: "The Secret of Whispering Woods",
            theme: "forest",
            ageGroup: .age9to12,
            difficulty: .advanced,
            rawPages: [
                ("The Brass Compass", "开端", "morning", [
                    ("w1-s1", "Noah discovered an old brass compass beside the forest trail.", "Noah 在森林小径旁发现了一个古老的黄铜指南针。"),
                    ("w1-s2", "Instead of pointing north, the needle spun toward the mist.", "指针没有指向北方，而是转到了迷雾的方向。")
                ]),
                ("Two Explorers", "结伴", "day", [
                    ("w2-s1", "His sister Maya brought a flashlight and a notebook for clues.", "他的妹妹 Maya 带上了手电筒和记录线索的笔记本。"),
                    ("w2-s2", "Tall oak trees whispered softly as the two explorers stepped inside.", "高大的橡树轻声低语，两位探险者走了进去。")
                ]),
                ("The Mossy Bridge", "挑战", "day", [
                    ("w3-s1", "They reached a rushing stream where stepping stones looked slippery.", "他们来到一条湍急的小溪旁，溪上的踏石看起来很滑。"),
                    ("w3-s2", "Working calmly together, they tested each stone before crossing.", "他们冷静地配合，每一步都先试探稳固再过河。")
                ]),
                ("The Lantern Hollow", "高潮", "dusk", [
                    ("w4-s1", "Inside a hollow tree, dozens of fireflies lit up an ancient map.", "在一棵空心树里，几十只萤火虫照亮了一张古老的地图。"),
                    ("w4-s2", "It marked the secret spring that kept the entire forest green.", "地图上标注着让整片森林保持翠绿的秘密泉眼。")
                ]),
                ("Guardians of the Woods", "结局", "sunset", [
                    ("w5-s1", "Noah and Maya promised to protect the quiet spring for future seasons.", "Noah 和 Maya 约定为未来的四季守护这处安静的泉眼。")
                ])
            ]
        )
    ]
}
