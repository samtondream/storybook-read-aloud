import Foundation

public enum BookGenerateError: LocalizedError, Sendable {
    case emptyTopic

    public var errorDescription: String? {
        switch self {
        case .emptyTopic:
            return "请输入绘本主题（例如：太空探索、森林小狐狸、Ocean）。"
        }
    }
}

public enum BookGenerator {
    private struct Blueprint {
        let key: String
        let keywords: [String]
        let englishTopic: String
        let chineseTopic: String
        let defaultHero: String
        let companion: String
        let companionZh: String
        let setting: String
        let settingZh: String
        let goal: String
        let goalZh: String
        let obstacle: String
        let obstacleZh: String
        let treasure: String
        let treasureZh: String
    }

    private static let blueprints: [Blueprint] = [
        Blueprint(
            key: "space",
            keywords: ["space", "star", "stars", "moon", "planet", "rocket", "astronaut", "太空", "宇宙", "星球", "火箭", "月亮", "星星"],
            englishTopic: "space exploration",
            chineseTopic: "太空探索",
            defaultHero: "Leo",
            companion: "Beep the little star robot",
            companionZh: "小星机器人 Beep",
            setting: "silver rocket",
            settingZh: "银色火箭",
            goal: "find the glowing Star Map",
            goalZh: "寻找发光的星图",
            obstacle: "a swirling comet cloud",
            obstacleZh: "旋转的彗星云",
            treasure: "a friendly moon lantern",
            treasureZh: "友善的月亮灯笼"
        ),
        Blueprint(
            key: "ocean",
            keywords: ["ocean", "sea", "whale", "dolphin", "fish", "coral", "beach", "海洋", "大海", "海底", "鲸鱼", "海豚", "珊瑚"],
            englishTopic: "the deep blue ocean",
            chineseTopic: "蔚蓝海洋",
            defaultHero: "Mia",
            companion: "Pip the playful dolphin",
            companionZh: "爱玩耍的小海豚 Pip",
            setting: "coral cove",
            settingZh: "珊瑚海湾",
            goal: "find the singing seashell",
            goalZh: "寻找会唱歌的海螺",
            obstacle: "a misty seaweed maze",
            obstacleZh: "迷雾海草迷宫",
            treasure: "a pearl that glows softly",
            treasureZh: "温柔发光的珍珠"
        ),
        Blueprint(
            key: "forest",
            keywords: ["forest", "woods", "tree", "fox", "owl", "bear", "rabbit", "森林", "树林", "狐狸", "小熊", "小兔", "动物"],
            englishTopic: "the whispering forest",
            chineseTopic: "森林探险",
            defaultHero: "Milo",
            companion: "Ollie the wise owl",
            companionZh: "聪明的猫头鹰 Ollie",
            setting: "pine trail",
            settingZh: "松林小径",
            goal: "return a lost acorn crown",
            goalZh: "送回丢失的橡果皇冠",
            obstacle: "a rushing stepping-stone brook",
            obstacleZh: "湍急的踏石小溪",
            treasure: "a warm woodland picnic",
            treasureZh: "温暖的林间野餐"
        ),
        Blueprint(
            key: "dinosaur",
            keywords: ["dinosaur", "dino", "fossil", "egg", "恐龙", "化石", "恐龙蛋"],
            englishTopic: "the friendly dinosaur valley",
            chineseTopic: "恐龙山谷",
            defaultHero: "Noah",
            companion: "Dino the green baby triceratops",
            companionZh: "绿色小三角龙 Dino",
            setting: "fern valley",
            settingZh: "蕨类山谷",
            goal: "help Dino find his herd",
            goalZh: "帮 Dino 找到家人",
            obstacle: "a muddy canyon path",
            obstacleZh: "泥泞的峡谷小路",
            treasure: "a sunny meadow reunion",
            treasureZh: "阳光草地的重逢"
        ),
        Blueprint(
            key: "garden",
            keywords: ["garden", "flower", "seed", "butterfly", "bee", "spring", "plant", "花园", "种子", "花朵", "蝴蝶", "春天"],
            englishTopic: "the sunny garden",
            chineseTopic: "阳光花园",
            defaultHero: "Lily",
            companion: "Buzzy the golden bee",
            companionZh: "金色小蜜蜂 Buzzy",
            setting: "flower garden",
            settingZh: "百花小园",
            goal: "grow a rainbow sunflower",
            goalZh: "种出彩虹向日葵",
            obstacle: "a sudden afternoon rainstorm",
            obstacleZh: "突如其来的午后阵雨",
            treasure: "bright golden petals",
            treasureZh: "灿烂的金色花瓣"
        ),
        Blueprint(
            key: "baking",
            keywords: ["bake", "baking", "cake", "cookie", "bread", "kitchen", "cooking", "烘焙", "蛋糕", "饼干", "做饭", "面包"],
            englishTopic: "weekend baking",
            chineseTopic: "快乐烘焙",
            defaultHero: "Emma",
            companion: "Whisk the kitchen cat",
            companionZh: "厨房小猫 Whisk",
            setting: "warm kitchen",
            settingZh: "温暖厨房",
            goal: "bake a honey berry pie",
            goalZh: "烤一个蜂蜜莓果派",
            obstacle: "a missing jar of cinnamon",
            obstacleZh: "找不到的肉桂罐子",
            treasure: "a golden sweet pie to share",
            treasureZh: "金黄香甜的分享派"
        ),
        Blueprint(
            key: "robot",
            keywords: ["robot", "science", "invent", "machine", "ai", "code", "机器人", "科技", "发明", "编程"],
            englishTopic: "the clever robot workshop",
            chineseTopic: "机器人实验室",
            defaultHero: "Lucas",
            companion: "Spark the helper robot",
            companionZh: "助手机器人 Spark",
            setting: "bright workshop",
            settingZh: "明亮工坊",
            goal: "build a solar music box",
            goalZh: "制作太阳能音乐盒",
            obstacle: "a loose copper wire",
            obstacleZh: "松动的铜导线",
            treasure: "a cheerful chiming melody",
            treasureZh: "欢快的叮咚旋律"
        ),
        Blueprint(
            key: "winter",
            keywords: ["snow", "winter", "ice", "snowman", "christmas", "冬天", "下雪", "雪人", "冰雪"],
            englishTopic: "a snowy winter morning",
            chineseTopic: "冬日雪景",
            defaultHero: "Max",
            companion: "Snowy the red-scarf snowman",
            companionZh: "戴红围巾的雪人 Snowy",
            setting: "snowy park",
            settingZh: "白雪公园",
            goal: "build the cozy snow fort",
            goalZh: "建造温暖的雪堡",
            obstacle: "a chilly gust of wind",
            obstacleZh: "一阵刺骨的寒风",
            treasure: "warm cocoa with friends",
            treasureZh: "和朋友一起喝热可可"
        )
    ]

    private static func matchesKeyword(_ lowerText: String, _ kw: String) -> Bool {
        if kw.range(of: "^[a-z0-9\\s-]+$", options: .regularExpression) != nil {
            let escaped = NSRegularExpression.escapedPattern(for: kw)
            return lowerText.range(of: "\\b\(escaped)\\b", options: .regularExpression) != nil
        }
        return lowerText.contains(kw)
    }

    public static func generate(
        topic: String,
        ageGroup: AgeGroup = .age6to8,
        difficulty: Difficulty = .intermediate,
        heroName: String = "",
        pageCount: Int? = nil
    ) throws -> PictureBook {
        let trimmedTopic = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedTopic.isEmpty else { throw BookGenerateError.emptyTopic }

        let cleanHero = heroName
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "[^a-zA-Z\\s'-]", with: "", options: .regularExpression)
        let lowerTopic = trimmedTopic.lowercased()

        let matched = blueprints.first { bp in
            bp.keywords.contains { matchesKeyword(lowerTopic, $0) }
        }

        let key = matched?.key ?? "adventure"
        let englishTopic = matched?.englishTopic ?? (trimmedTopic.range(of: "[a-zA-Z]{2,}", options: .regularExpression) != nil ? trimmedTopic : "a wonderful new adventure")
        let chineseTopic = matched?.chineseTopic ?? trimmedTopic
        let hero = cleanHero.isEmpty ? (matched?.defaultHero ?? "Ava") : String(cleanHero.prefix(18))
        let companion = matched?.companion ?? "Pip the helpful puppy"
        let companionZh = matched?.companionZh ?? "热心的小狗 Pip"
        let companionShort = String(companion.split(separator: " ").first ?? "Pip")
        let setting = matched?.setting ?? "sunny hillside"
        let settingZh = matched?.settingZh ?? "阳光山坡"
        let goal = matched?.goal ?? "explore \(englishTopic)"
        let goalZh = matched?.goalZh ?? "探索「\(trimmedTopic)」"
        let obstacle = matched?.obstacle ?? "a tricky wooden bridge"
        let obstacleZh = matched?.obstacleZh ?? "一座难走的木桥"
        let treasure = matched?.treasure ?? "a shining memory to remember"
        let treasureZh = matched?.treasureZh ?? "一段闪亮的回忆"

        let titleTopic = englishTopic.capitalized
        let title: String
        switch ageGroup {
        case .age3to5: title = "\(hero) and \(titleTopic)"
        case .age6to8: title = difficulty == .advanced ? "\(hero)'s Journey into \(titleTopic)" : "\(hero) Explores \(titleTopic)"
        case .age9to12: title = "\(hero)'s Journey into \(titleTopic)"
        }

        var templates: [(sceneTitle: String, plotStage: String, sentences: [(String, String)])]
        switch ageGroup {
        case .age3to5:
            templates = [
                ("Wake Up & Go", "开端", [
                    ("\(hero) wakes up on a bright morning.", "\(hero) 在明亮的早晨醒来。"),
                    ("Today is a fun day for \(englishTopic).", "今天是体验\(chineseTopic)的快乐一天。")
                ]),
                ("Meet a Friend", "相遇", [
                    ("\(hero) meets \(companion).", "\(hero) 遇见了\(companionZh)。"),
                    ("They smile and wave hello!", "他们微笑着挥手打招呼！")
                ]),
                ("A Small Surprise", "探索", [
                    ("They walk together to the \(setting).", "他们一起走向\(settingZh)。"),
                    ("Look! Something shiny is waiting there.", "快看！闪闪发光的东西正在那里等着。")
                ]),
                ("Try Together", "挑战", [
                    ("Oh no, they see \(obstacle).", "哦不，他们遇到了\(obstacleZh)。"),
                    ("\(hero) takes a deep breath and tries slowly.", "\(hero) 深吸一口气，慢慢地尝试。")
                ]),
                ("Happy Ending", "结局", [
                    ("Hooray! They find \(treasure).", "太棒了！他们找到了\(treasureZh)。"),
                    ("What a happy day for \(hero)!", "对 \(hero) 来说真是开心的一天！")
                ])
            ]
        case .age6to8:
            templates = [
                ("A Curious Morning", "开端", [
                    (difficulty == .beginner ? "\(hero) packs a small red bag at home." : "\(hero) packs a bright backpack and steps outside into the fresh morning air.", "\(hero) 收拾好背包，走进清新的晨光中。"),
                    ("Today, \(hero) wants to \(goal).", "今天，\(hero) 想要\(goalZh)。")
                ]),
                ("A Helpful Partner", "相遇", [
                    ("Near the \(setting), \(hero) meets \(companion).", "在\(settingZh)附近，\(hero) 遇见了\(companionZh)。"),
                    ("\"Can I come with you?\" asks \(companionShort) happily.", "“我可以和你一起去吗？”\(companionShort) 开心地问道。")
                ]),
                ("Following the Clues", "探索", [
                    ("Together, they follow tiny clues across the \(setting).", "他们一起顺着线索穿过\(settingZh)。"),
                    ("Every step feels exciting and full of new wonders.", "每一步都让人兴奋，充满了新的惊奇。")
                ]),
                ("Facing the Challenge", "挑战", [
                    ("Suddenly, \(obstacle) blocks their way forward.", "突然，\(obstacleZh)挡住了他们前进的路。"),
                    ("\(hero) pauses, checks the clues, and stays calm.", "\(hero) 停下脚步，冷静思考办法。")
                ]),
                ("Teamwork Wins", "转折", [
                    ("\(hero) and \(companionShort) work side by side with a clever plan.", "\(hero) 和 \(companionShort) 用巧妙的计划并肩合作。"),
                    ("Soon they pass safely and discover \(treasure)!", "很快他们顺利通过，发现了\(treasureZh)！")
                ]),
                ("Home with a Smile", "结局", [
                    ("As the warm sky turns gold, they walk home singing softly.", "当天空变成温暖的金色，他们轻声唱着歌回家。"),
                    ("Sharing \(englishTopic) with a friend makes every moment special.", "和朋友一起分享\(chineseTopic)，让每一刻都变得特别。")
                ])
            ]
        case .age9to12:
            templates = [
                ("The Invitation", "开端", [
                    ("Early Saturday morning, \(hero) opened a worn notebook filled with sketches about \(englishTopic).", "周六清晨，\(hero) 打开了一本画满关于\(chineseTopic)草图的旧笔记本。"),
                    ("Today was the perfect opportunity to \(goal) and test every careful observation.", "今天正是\(goalZh)的绝佳机会。")
                ]),
                ("An Unexpected Ally", "相遇", [
                    ("At the edge of the \(setting), \(hero) teamed up with \(companion).", "在\(settingZh)边缘，\(hero) 与\(companionZh)结伴同行。"),
                    ("Having two pairs of sharp eyes meant they could notice patterns others might miss.", "两双敏锐的眼睛让他们能发现别人容易忽略的规律。")
                ]),
                ("Deep in Discovery", "探索", [
                    ("They measured distances, listened closely to quiet sounds, and mapped each clue.", "他们测量距离、仔细聆听细微的声音，并标出每一条线索。"),
                    ("Curiosity turned ordinary details into fascinating pieces of a larger puzzle.", "好奇心把平凡的细节变成了大拼图中迷人的一块。")
                ]),
                ("The Turning Point", "挑战", [
                    ("Halfway through the journey, \(obstacle) threatened to slow them down.", "旅途过半时，\(obstacleZh)差点让他们停滞不前。"),
                    ("Instead of giving up, \(hero) sketched a smart solution and asked \(companionShort) for feedback.", "\(hero) 没有放弃，而是画出一个巧妙的方案并向 \(companionShort) 请教。")
                ]),
                ("A Bright Discovery", "高潮", [
                    ("By combining patience and teamwork, they solved the problem and uncovered \(treasure).", "凭借耐心与团队合作，他们解决了难题，找到了\(treasureZh)。"),
                    ("Both friends cheered quietly as light danced across the \(setting).", "当光芒在\(settingZh)上跳动时，两个朋友欣喜地欢呼。")
                ]),
                ("Lessons Remembered", "结局", [
                    ("Walking home under the evening sky, \(hero) wrote one final note in the journal.", "在傍晚的天空下回家时，\(hero) 在日记本上写下最后一条笔记。"),
                    ("True adventure begins when curiosity meets courage and kind collaboration.", "当好奇心遇上勇气与友善的合作，真正的冒险便开始了。")
                ])
            ]
        }

        if let requested = pageCount, requested >= 3 && requested < templates.count {
            templates = Array(templates.prefix(requested - 1)) + [templates.last!]
        }

        let moods = ["morning", "curious", "wonder", "challenge", "warm", "joyful"]
        let times = ["morning", "day", "day", "dusk", "sunset", "evening"]

        let pages: [BookPage] = templates.enumerated().map { idx, tpl in
            let pNum = idx + 1
            let sents = tpl.sentences.enumerated().map { sIdx, pair in
                BookSentence(id: "gen-p\(pNum)-s\(sIdx + 1)", text: pair.0, chineseHint: pair.1)
            }
            return BookPage(
                pageNumber: pNum,
                sceneTitle: tpl.sceneTitle,
                plotStage: tpl.plotStage,
                illustration: PageIllustration(theme: key, mood: moods[idx % moods.count], timeOfDay: times[idx % times.count], pageNumber: pNum),
                vocabDifficulty: BookParser.analyzeVocabulary(sentences: sents),
                sentences: sents
            )
        }

        let overallVocab = BookParser.analyzeVocabulary(sentences: pages.flatMap(\.sentences))
        return PictureBook(
            id: "generated-\(UUID().uuidString.prefix(8))",
            title: title,
            theme: key,
            ageGroup: ageGroup,
            difficulty: difficulty,
            vocabLevel: overallVocab.level,
            source: .generated,
            createdAt: ISO8601DateFormatter().string(from: Date()),
            pages: pages
        )
    }
}
