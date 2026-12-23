/**
 * Age- & difficulty-calibrated automatic English picture book generator.
 * Generates multi-page stories with page numbers, sentences, vocabulary difficulty, and simple plot arcs.
 */

import { analyzePageVocabulary } from './parser.js';
import { getDefaultThreshold } from './evaluator.js';

const TOPIC_BLUEPRINTS = [
  {
    key: 'space',
    keywords: ['space', 'star', 'stars', 'moon', 'planet', 'rocket', 'astronaut', '太空', '宇宙', '星球', '火箭', '月亮', '星星'],
    englishTopic: 'space exploration',
    chineseTopic: '太空探索',
    defaultHero: 'Leo',
    companion: 'Beep the little star robot',
    companionZh: '小星机器人 Beep',
    setting: 'silver rocket',
    settingZh: '银色火箭',
    goal: 'find the glowing Star Map',
    goalZh: '寻找发光的星图',
    obstacle: 'a swirling comet cloud',
    obstacleZh: '旋转的彗星云',
    treasure: 'a friendly moon lantern',
    treasureZh: '友善的月亮灯笼'
  },
  {
    key: 'ocean',
    keywords: ['ocean', 'sea', 'whale', 'dolphin', 'fish', 'coral', 'beach', '海洋', '大海', '海底', '鲸鱼', '海豚', '珊瑚'],
    englishTopic: 'the deep blue ocean',
    chineseTopic: '蔚蓝海洋',
    defaultHero: 'Mia',
    companion: 'Pip the playful dolphin',
    companionZh: '爱玩耍的小海豚 Pip',
    setting: 'coral cove',
    settingZh: '珊瑚海湾',
    goal: 'find the singing seashell',
    goalZh: '寻找会唱歌的海螺',
    obstacle: 'a misty seaweed maze',
    obstacleZh: '迷雾海草迷宫',
    treasure: 'a pearl that glows softly',
    treasureZh: '温柔发光的珍珠'
  },
  {
    key: 'forest',
    keywords: ['forest', 'woods', 'tree', 'fox', 'owl', 'bear', 'rabbit', '森林', '树林', '狐狸', '小熊', '小兔', '动物'],
    englishTopic: 'the whispering forest',
    chineseTopic: '森林探险',
    defaultHero: 'Milo',
    companion: 'Ollie the wise owl',
    companionZh: '聪明的猫头鹰 Ollie',
    setting: 'pine trail',
    settingZh: '松林小径',
    goal: 'return a lost acorn crown',
    goalZh: '送回丢失的橡果皇冠',
    obstacle: 'a rushing stepping-stone brook',
    obstacleZh: '湍急的踏石小溪',
    treasure: 'a warm woodland picnic',
    treasureZh: '温暖的林间野餐'
  },
  {
    key: 'dinosaur',
    keywords: ['dinosaur', 'dino', 'fossil', 'egg', '恐龙', '化石', '恐龙蛋'],
    englishTopic: 'the friendly dinosaur valley',
    chineseTopic: '恐龙山谷',
    defaultHero: 'Noah',
    companion: 'Dino the green baby triceratops',
    companionZh: '绿色小三角龙 Dino',
    setting: 'fern valley',
    settingZh: '蕨类山谷',
    goal: 'help Dino find his herd',
    goalZh: '帮 Dino 找到家人',
    obstacle: 'a muddy canyon path',
    obstacleZh: '泥泞的峡谷小路',
    treasure: 'a sunny meadow reunion',
    treasureZh: '阳光草地的重逢'
  },
  {
    key: 'garden',
    keywords: ['garden', 'flower', 'seed', 'butterfly', 'bee', 'spring', 'plant', '花园', '种子', '花朵', '蝴蝶', '春天'],
    englishTopic: 'the sunny garden',
    chineseTopic: '阳光花园',
    defaultHero: 'Lily',
    companion: 'Buzzy the golden bee',
    companionZh: '金色小蜜蜂 Buzzy',
    setting: 'flower garden',
    settingZh: '百花小园',
    goal: 'grow a rainbow sunflower',
    goalZh: '种出彩虹向日葵',
    obstacle: 'a sudden afternoon rainstorm',
    obstacleZh: '突如其来的午后阵雨',
    treasure: 'bright golden petals',
    treasureZh: '灿烂的金色花瓣'
  },
  {
    key: 'baking',
    keywords: ['bake', 'baking', 'cake', 'cookie', 'bread', 'kitchen', 'cooking', '烘焙', '蛋糕', '饼干', '做饭', '面包'],
    englishTopic: 'weekend baking',
    chineseTopic: '快乐烘焙',
    defaultHero: 'Emma',
    companion: 'Whisk the kitchen cat',
    companionZh: '厨房小猫 Whisk',
    setting: 'warm kitchen',
    settingZh: '温暖厨房',
    goal: 'bake a honey berry pie',
    goalZh: '烤一个蜂蜜莓果派',
    obstacle: 'a missing jar of cinnamon',
    obstacleZh: '找不到的肉桂罐子',
    treasure: 'a golden sweet pie to share',
    treasureZh: '金黄香甜的分享派'
  },
  {
    key: 'robot',
    keywords: ['robot', 'science', 'invent', 'machine', 'ai', 'code', '机器人', '科技', '发明', '编程'],
    englishTopic: 'the clever robot workshop',
    chineseTopic: '机器人实验室',
    defaultHero: 'Lucas',
    companion: 'Spark the helper robot',
    companionZh: '助手机器人 Spark',
    setting: 'bright workshop',
    settingZh: '明亮工坊',
    goal: 'build a solar music box',
    goalZh: '制作太阳能音乐盒',
    obstacle: 'a loose copper wire',
    obstacleZh: '松动的铜导线',
    treasure: 'a cheerful chiming melody',
    treasureZh: '欢快的叮咚旋律'
  },
  {
    key: 'school',
    keywords: ['school', 'library', 'friend', 'class', 'teacher', 'study', '学校', '校园', '图书馆', '友谊'],
    englishTopic: 'a cheerful school day',
    chineseTopic: '校园故事',
    defaultHero: 'Chloe',
    companion: 'Ben her deskmate',
    companionZh: '同桌 Ben',
    setting: 'sunny classroom',
    settingZh: '阳光教室',
    goal: 'finish the class storybook poster',
    goalZh: '完成班级故事海报',
    obstacle: 'a spilled cup of blue paint',
    obstacleZh: '打翻的蓝色颜料杯',
    treasure: 'a creative ocean wave drawing',
    treasureZh: '充满创意的海浪画作'
  },
  {
    key: 'winter',
    keywords: ['snow', 'winter', 'ice', 'snowman', 'christmas', '冬天', '下雪', '雪人', '冰雪'],
    englishTopic: 'a snowy winter morning',
    chineseTopic: '冬日雪景',
    defaultHero: 'Max',
    companion: 'Snowy the red-scarf snowman',
    companionZh: '戴红围巾的雪人 Snowy',
    setting: 'snowy park',
    settingZh: '白雪公园',
    goal: 'build the cozy snow fort',
    goalZh: '建造温暖的雪堡',
    obstacle: 'a chilly gust of wind',
    obstacleZh: '一阵刺骨的寒风',
    treasure: 'warm cocoa with friends',
    treasureZh: '和朋友一起喝热可可'
  },
  {
    key: 'farm',
    keywords: ['farm', 'cow', 'sheep', 'duck', 'chicken', 'horse', '农场', '牧场', '小羊', '小鸭'],
    englishTopic: 'the morning farm',
    chineseTopic: '快乐农场',
    defaultHero: 'Oliver',
    companion: 'Daisy the woolly lamb',
    companionZh: '毛茸茸的小羊 Daisy',
    setting: 'red barn',
    settingZh: '红色谷仓',
    goal: 'find the missing wooden bell',
    goalZh: '找回丢失的木铃铛',
    obstacle: 'a tall stack of golden hay',
    obstacleZh: '高高的金色干草堆',
    treasure: 'a joyful barnyard chorus',
    treasureZh: '快乐的农场大合唱'
  },
  {
    key: 'music',
    keywords: ['music', 'song', 'piano', 'guitar', 'violin', 'sing', '音乐', '钢琴', '唱歌', '乐器'],
    englishTopic: 'the magic music festival',
    chineseTopic: '音乐节',
    defaultHero: 'Aria',
    companion: 'Lark the singing bird',
    companionZh: '爱唱歌的小鸟 Lark',
    setting: 'town square',
    settingZh: '小镇广场',
    goal: 'play the opening melody',
    goalZh: '演奏开场旋律',
    obstacle: 'a nervous flutter before stage time',
    obstacleZh: '上台前紧张的心跳',
    treasure: 'warm applause from everyone',
    treasureZh: '大家热烈的掌声'
  }
];

function matchesKeyword(lowerText, kw) {
  if (/^[a-z0-9\s-]+$/i.test(kw)) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(lowerText);
  }
  return lowerText.includes(kw);
}

function resolveBlueprint(topicInput, heroName) {
  const rawTopic = String(topicInput || '').trim();
  const lower = rawTopic.toLowerCase();

  const matched = TOPIC_BLUEPRINTS.find((bp) => bp.keywords.some((kw) => matchesKeyword(lower, kw)));
  if (matched) {
    return {
      ...matched,
      hero: heroName || matched.defaultHero,
      displayTopic: rawTopic
    };
  }

  // Generic custom topic builder that weaves any English or Chinese topic cleanly
  const hasAsciiTopic = /[a-zA-Z]{2,}/.test(rawTopic);
  const safeEnglish = hasAsciiTopic ? rawTopic : 'a wonderful new adventure';
  const hero = heroName || 'Ava';

  return {
    key: 'adventure',
    englishTopic: safeEnglish,
    chineseTopic: rawTopic,
    defaultHero: hero,
    hero,
    displayTopic: rawTopic,
    companion: 'Pip the helpful puppy',
    companionZh: '热心的小狗 Pip',
    setting: 'sunny hillside',
    settingZh: '阳光山坡',
    goal: `explore ${safeEnglish}`,
    goalZh: `探索「${rawTopic}」`,
    obstacle: 'a tricky wooden bridge',
    obstacleZh: '一座难走的木桥',
    treasure: 'a shining memory to remember',
    treasureZh: '一段闪亮的回忆'
  };
}

function buildTitle(bp, ageGroup, difficulty) {
  const topicLabel = bp.key === 'adventure' && /[a-zA-Z]{2,}/.test(bp.englishTopic)
    ? bp.englishTopic.replace(/\b\w/g, (c) => c.toUpperCase())
    : bp.englishTopic.replace(/\b\w/g, (c) => c.toUpperCase());

  if (ageGroup === '3-5') {
    return `${bp.hero} and ${topicLabel}`;
  }
  if (difficulty === 'advanced' || ageGroup === '9-12') {
    return `${bp.hero}'s Journey into ${topicLabel}`;
  }
  return `${bp.hero} Explores ${topicLabel}`;
}

function buildPageTemplates(bp, ageGroup, difficulty) {
  const h = bp.hero;
  const c = bp.companion;
  const cz = bp.companionZh;

  if (ageGroup === '3-5') {
    // Short, rhythmic Pre-A1 sentences
    const easyPages = [
      {
        sceneTitle: 'Wake Up & Go',
        plotStage: '开端',
        sentences: [
          { text: `${h} wakes up on a bright morning.`, chineseHint: `${h} 在明亮的早晨醒来。` },
          ...(difficulty !== 'beginner'
            ? [{ text: `Today is a fun day for ${bp.englishTopic}.`, chineseHint: `今天是体验${bp.chineseTopic}的快乐一天。` }]
            : [])
        ]
      },
      {
        sceneTitle: 'Meet a Friend',
        plotStage: '相遇',
        sentences: [
          { text: `${h} meets ${c}.`, chineseHint: `${h} 遇见了${cz}。` },
          { text: `They smile and wave hello!`, chineseHint: `他们微笑着挥手打招呼！` }
        ]
      },
      {
        sceneTitle: 'A Small Surprise',
        plotStage: '探索',
        sentences: [
          { text: `They walk together to the ${bp.setting}.`, chineseHint: `他们一起走向${bp.settingZh}。` },
          { text: `Look! Something shiny is waiting there.`, chineseHint: `快看！闪闪发光的东西正在那里等着。` }
        ]
      },
      {
        sceneTitle: 'Try Together',
        plotStage: '挑战',
        sentences: [
          { text: `Oh no, they see ${bp.obstacle}.`, chineseHint: `哦不，他们遇到了${bp.obstacleZh}。` },
          { text: `${h} takes a deep breath and tries slowly.`, chineseHint: `${h} 深吸一口气，慢慢地尝试。` }
        ]
      },
      {
        sceneTitle: 'Happy Ending',
        plotStage: '结局',
        sentences: [
          { text: `Hooray! They find ${bp.treasure}.`, chineseHint: `太棒了！他们找到了${bp.treasureZh}。` },
          { text: `What a happy day for ${h}!`, chineseHint: `对 ${h} 来说真是开心的一天！` }
        ]
      }
    ];
    return easyPages;
  }

  if (ageGroup === '6-8') {
    const mid = difficulty === 'beginner';
    const adv = difficulty === 'advanced';
    return [
      {
        sceneTitle: 'A Curious Morning',
        plotStage: '开端',
        sentences: [
          {
            text: mid
              ? `${h} packs a small red bag at home.`
              : `${h} packs a bright backpack and steps outside into the fresh morning air.`,
            chineseHint: `${h} 收拾好背包，走进清新的晨光中。`
          },
          {
            text: `Today, ${h} wants to ${bp.goal}.`,
            chineseHint: `今天，${h} 想要${bp.goalZh}。`
          }
        ]
      },
      {
        sceneTitle: 'A Helpful Partner',
        plotStage: '相遇',
        sentences: [
          {
            text: `Near the ${bp.setting}, ${h} meets ${c}.`,
            chineseHint: `在${bp.settingZh}附近，${h} 遇见了${cz}。`
          },
          {
            text: adv
              ? `"May I join your expedition?" asks ${c.split(' ')[0]} eagerly.`
              : `"Can I come with you?" asks ${c.split(' ')[0]} happily.`,
            chineseHint: `“我可以和你一起去吗？”${c.split(' ')[0]} 开心地问道。`
          }
        ]
      },
      {
        sceneTitle: 'Following the Clues',
        plotStage: '探索',
        sentences: [
          {
            text: `Together, they follow tiny clues across the ${bp.setting}.`,
            chineseHint: `他们一起顺着线索穿过${bp.settingZh}。`
          },
          {
            text: adv
              ? `Every detail around them sparkles with wonder and hidden secrets.`
              : `Every step feels exciting and full of new wonders.`,
            chineseHint: `每一步都让人兴奋，充满了新的惊奇。`
          }
        ]
      },
      {
        sceneTitle: 'Facing the Challenge',
        plotStage: '挑战',
        sentences: [
          {
            text: `Suddenly, ${bp.obstacle} blocks their way forward.`,
            chineseHint: `突然，${bp.obstacleZh}挡住了他们前进的路。`
          },
          {
            text: mid
              ? `${h} stops and thinks carefully.`
              : `${h} pauses, checks the clues, and stays calm.`,
            chineseHint: `${h} 停下脚步，冷静思考办法。`
          }
        ]
      },
      {
        sceneTitle: 'Teamwork Wins',
        plotStage: '转折',
        sentences: [
          {
            text: `${h} and ${c.split(' ')[0]} work side by side with a clever plan.`,
            chineseHint: `${h} 和 ${c.split(' ')[0]} 用巧妙的计划并肩合作。`
          },
          {
            text: `Soon they pass safely and discover ${bp.treasure}!`,
            chineseHint: `很快他们顺利通过，发现了${bp.treasureZh}！`
          }
        ]
      },
      {
        sceneTitle: 'Home with a Smile',
        plotStage: '结局',
        sentences: [
          {
            text: `As the warm sky turns gold, they walk home singing softly.`,
            chineseHint: `当天空变成温暖的金色，他们轻声唱着歌回家。`
          },
          {
            text: `Sharing ${bp.englishTopic} with a friend makes every moment special.`,
            chineseHint: `和朋友一起分享${bp.chineseTopic}，让每一刻都变得特别。`
          }
        ]
      }
    ];
  }

  // Age 9-12: richer A2 narrative with descriptive detail & reflection
  const isAdv = difficulty === 'advanced';
  return [
    {
      sceneTitle: 'The Invitation',
      plotStage: '开端',
      sentences: [
        {
          text: `Early Saturday morning, ${h} opened a worn notebook filled with sketches about ${bp.englishTopic}.`,
          chineseHint: `周六清晨，${h} 打开了一本画满关于${bp.chineseTopic}草图的旧笔记本。`
        },
        {
          text: isAdv
            ? `Today was the perfect opportunity to ${bp.goal} and test every careful observation.`
            : `Today felt like the right day to ${bp.goal}.`,
          chineseHint: `今天正是${bp.goalZh}的绝佳机会。`
        }
      ]
    },
    {
      sceneTitle: 'An Unexpected Ally',
      plotStage: '相遇',
      sentences: [
        {
          text: `At the edge of the ${bp.setting}, ${h} teamed up with ${c}.`,
          chineseHint: `在${bp.settingZh}边缘，${h} 与${cz}结伴同行。`
        },
        {
          text: `Having two pairs of sharp eyes meant they could notice patterns others might miss.`,
          chineseHint: `两双敏锐的眼睛让他们能发现别人容易忽略的规律。`
        }
      ]
    },
    {
      sceneTitle: 'Deep in Discovery',
      plotStage: '探索',
      sentences: [
        {
          text: `They measured distances, listened closely to quiet sounds, and mapped each clue.`,
          chineseHint: `他们测量距离、仔细聆听细微的声音，并标出每一条线索。`
        },
        {
          text: isAdv
            ? `Curiosity turned ordinary details into fascinating pieces of a larger puzzle.`
            : `Step by step, the mystery started to make clear sense.`,
          chineseHint: `好奇心把平凡的细节变成了大拼图中迷人的一块。`
        }
      ]
    },
    {
      sceneTitle: 'The Turning Point',
      plotStage: '挑战',
      sentences: [
        {
          text: `Halfway through the journey, ${bp.obstacle} threatened to slow them down.`,
          chineseHint: `旅途过半时，${bp.obstacleZh}差点让他们停滞不前。`
        },
        {
          text: `Instead of giving up, ${h} sketched a smart solution and asked ${c.split(' ')[0]} for feedback.`,
          chineseHint: `${h} 没有放弃，而是画出一个巧妙的方案并向 ${c.split(' ')[0]} 请教。`
        }
      ]
    },
    {
      sceneTitle: 'A Bright Discovery',
      plotStage: '高潮',
      sentences: [
        {
          text: `By combining patience and teamwork, they solved the problem and uncovered ${bp.treasure}.`,
          chineseHint: `凭借耐心与团队合作，他们解决了难题，找到了${bp.treasureZh}。`
        },
        {
          text: `Both friends cheered quietly as light danced across the ${bp.setting}.`,
          chineseHint: `当光芒在${bp.settingZh}上跳动时，两个朋友欣喜地欢呼。`
        }
      ]
    },
    {
      sceneTitle: 'Lessons Remembered',
      plotStage: '结局',
      sentences: [
        {
          text: `Walking home under the evening sky, ${h} wrote one final note in the journal.`,
          chineseHint: `在傍晚的天空下回家时，${h} 在日记本上写下最后一条笔记。`
        },
        {
          text: isAdv
            ? `True adventure begins when curiosity meets courage and kind collaboration.`
            : `Good questions, courage, and teamwork always lead to wonderful discoveries.`,
          chineseHint: `当好奇心遇上勇气与友善的合作，真正的冒险便开始了。`
        }
      ]
    }
  ];
}

/**
 * Generate an age- & difficulty-calibrated picture book object.
 *
 * @param {{ topic: string, ageGroup?: '3-5'|'6-8'|'9-12', difficulty?: 'beginner'|'intermediate'|'advanced', heroName?: string, pageCount?: number }} params
 */
export function generatePictureBook(params = {}) {
  const topic = String(params.topic || '').trim();
  if (!topic) {
    throw new Error('请输入绘本主题（例如：太空探索、森林小狐狸、Ocean）。');
  }

  const ageGroup = ['3-5', '6-8', '9-12'].includes(params.ageGroup) ? params.ageGroup : '6-8';
  const difficulty = ['beginner', 'intermediate', 'advanced'].includes(params.difficulty)
    ? params.difficulty
    : 'intermediate';
  const heroName = String(params.heroName || '').trim().replace(/[^a-zA-Z\s'-]/g, '').slice(0, 18);

  const blueprint = resolveBlueprint(topic, heroName);
  const title = buildTitle(blueprint, ageGroup, difficulty);
  let templates = buildPageTemplates(blueprint, ageGroup, difficulty);

  const requestedCount = Number(params.pageCount);
  if (Number.isInteger(requestedCount) && requestedCount >= 3 && requestedCount <= templates.length) {
    // Keep opening and ending, slice middle cleanly
    if (requestedCount < templates.length) {
      templates = [
        ...templates.slice(0, requestedCount - 1),
        templates[templates.length - 1]
      ];
    }
  }

  const moods = ['morning', 'curious', 'wonder', 'challenge', 'warm', 'joyful'];
  const times = ['morning', 'day', 'day', 'dusk', 'sunset', 'evening'];

  const pages = templates.map((tpl, idx) => {
    const pageNumber = idx + 1;
    const vocabDifficulty = analyzePageVocabulary(tpl.sentences);
    return {
      pageNumber,
      sceneTitle: tpl.sceneTitle,
      plotStage: tpl.plotStage,
      illustration: {
        theme: blueprint.key,
        mood: moods[idx % moods.length],
        timeOfDay: times[idx % times.length],
        pageNumber
      },
      vocabDifficulty,
      sentences: tpl.sentences.map((s, sIdx) => ({
        id: `gen-p${pageNumber}-s${sIdx + 1}`,
        text: s.text,
        chineseHint: s.chineseHint
      }))
    };
  });

  const allSentences = pages.flatMap((p) => p.sentences);
  const overallVocab = analyzePageVocabulary(allSentences);

  return {
    id: `generated-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    topic,
    theme: blueprint.key,
    ageGroup,
    difficulty,
    vocabLevel: overallVocab.level,
    targetThreshold: getDefaultThreshold(difficulty),
    source: 'generated',
    createdAt: new Date().toISOString(),
    pages
  };
}
