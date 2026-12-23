/**
 * Built-in curated sample English picture books across 3-5, 6-8, and 9-12 age tiers.
 */

import { analyzePageVocabulary } from './parser.js';

function enrichBook(rawBook) {
  const pages = rawBook.pages.map((page) => ({
    ...page,
    vocabDifficulty: analyzePageVocabulary(page.sentences)
  }));
  const allSentences = pages.flatMap((p) => p.sentences);
  const overall = analyzePageVocabulary(allSentences);
  return {
    ...rawBook,
    vocabLevel: overall.level,
    source: 'builtin',
    pages
  };
}

export const SAMPLE_BOOKS = [
  enrichBook({
    id: 'builtin-milo-morning',
    title: "Milo's Sunny Morning",
    subtitle: '适合启蒙阶段 · 短句韵律',
    theme: 'garden',
    ageGroup: '3-5',
    difficulty: 'beginner',
    pages: [
      {
        pageNumber: 1,
        sceneTitle: 'Wake Up',
        plotStage: '开端',
        illustration: { theme: 'garden', mood: 'morning', timeOfDay: 'morning', pageNumber: 1 },
        sentences: [
          { id: 'm1-s1', text: 'The warm sun shines in the blue sky.', chineseHint: '温暖的太阳照耀在蓝色的天空中。' },
          { id: 'm1-s2', text: 'Milo the little cat opens his eyes.', chineseHint: '小猫 Milo 睁开了眼睛。' }
        ]
      },
      {
        pageNumber: 2,
        sceneTitle: 'Into the Garden',
        plotStage: '探索',
        illustration: { theme: 'garden', mood: 'curious', timeOfDay: 'day', pageNumber: 2 },
        sentences: [
          { id: 'm2-s1', text: 'Milo walks into the green garden.', chineseHint: 'Milo 走进绿色的花园。' },
          { id: 'm2-s2', text: 'He sees three yellow flowers by the path.', chineseHint: '他在小路旁看见了三朵黄色的花。' }
        ]
      },
      {
        pageNumber: 3,
        sceneTitle: 'A New Friend',
        plotStage: '相遇',
        illustration: { theme: 'garden', mood: 'wonder', timeOfDay: 'day', pageNumber: 3 },
        sentences: [
          { id: 'm3-s1', text: 'A small blue bird sits on a tree.', chineseHint: '一只蓝色的小鸟停在树上。' },
          { id: 'm3-s2', text: '"Good morning, bird!" says Milo.', chineseHint: '“早上好，小鸟！”Milo 说。' }
        ]
      },
      {
        pageNumber: 4,
        sceneTitle: 'Play Time',
        plotStage: '高潮',
        illustration: { theme: 'garden', mood: 'joyful', timeOfDay: 'day', pageNumber: 4 },
        sentences: [
          { id: 'm4-s1', text: 'They jump and chase a red butterfly.', chineseHint: '他们跳起来追逐一只红色的蝴蝶。' }
        ]
      },
      {
        pageNumber: 5,
        sceneTitle: 'Happy Nap',
        plotStage: '结局',
        illustration: { theme: 'garden', mood: 'warm', timeOfDay: 'sunset', pageNumber: 5 },
        sentences: [
          { id: 'm5-s1', text: 'Now Milo drinks milk and takes a cozy nap.', chineseHint: '现在 Milo 喝了牛奶，舒舒服服地打个盹。' }
        ]
      }
    ]
  }),

  enrichBook({
    id: 'builtin-luna-starmap',
    title: 'Luna and the Star Map',
    subtitle: '小学中低段 · 太空冒险故事',
    theme: 'space',
    ageGroup: '6-8',
    difficulty: 'intermediate',
    pages: [
      {
        pageNumber: 1,
        sceneTitle: 'The Attic Telescope',
        plotStage: '开端',
        illustration: { theme: 'space', mood: 'morning', timeOfDay: 'evening', pageNumber: 1 },
        sentences: [
          { id: 'l1-s1', text: 'Luna looks through her silver telescope every night.', chineseHint: 'Luna 每天晚上都用她的银色望远镜看星空。' },
          { id: 'l1-s2', text: 'Tonight, a tiny golden star blinks twice at her!', chineseHint: '今晚，一颗小小的金星朝她眨了两次眼！' }
        ]
      },
      {
        pageNumber: 2,
        sceneTitle: 'Launch Time',
        plotStage: '启程',
        illustration: { theme: 'space', mood: 'curious', timeOfDay: 'night', pageNumber: 2 },
        sentences: [
          { id: 'l2-s1', text: 'She puts on her white helmet and climbs into a paper rocket.', chineseHint: '她戴上白色头盔，爬进了一艘纸火箭。' },
          { id: 'l2-s2', text: 'Whoosh! Up they zoom past fluffy silver clouds.', chineseHint: '嗖的一声！他们飞越了松软的银色云朵。' }
        ]
      },
      {
        pageNumber: 3,
        sceneTitle: 'The Lost Map',
        plotStage: '探索',
        illustration: { theme: 'space', mood: 'wonder', timeOfDay: 'night', pageNumber: 3 },
        sentences: [
          { id: 'l3-s1', text: 'On the crescent moon, a friendly robot waves a map.', chineseHint: '在弯弯的月亮上，一位友善的机器人挥舞着地图。' },
          { id: 'l3-s2', text: '"Two stars are missing from our sky!" he explains.', chineseHint: '“我们的天空少了两颗星星！”他解释道。' }
        ]
      },
      {
        pageNumber: 4,
        sceneTitle: 'Comet Cloud',
        plotStage: '挑战',
        illustration: { theme: 'space', mood: 'challenge', timeOfDay: 'night', pageNumber: 4 },
        sentences: [
          { id: 'l4-s1', text: 'They steer carefully around a swirling comet cloud.', chineseHint: '他们小心地绕过一团旋转的彗星云。' },
          { id: 'l4-s2', text: 'Luna spots the missing stars hiding behind Saturn.', chineseHint: 'Luna 发现失踪的星星躲在土星后面。' }
        ]
      },
      {
        pageNumber: 5,
        sceneTitle: 'Homeward Glow',
        plotStage: '结局',
        illustration: { theme: 'space', mood: 'joyful', timeOfDay: 'sunset', pageNumber: 5 },
        sentences: [
          { id: 'l5-s1', text: 'With the stars back in place, the whole galaxy shines brightly.', chineseHint: '星星回到原位后，整片银河闪闪发光。' },
          { id: 'l5-s2', text: 'Luna drifts safely back to bed with a big smile.', chineseHint: 'Luna 带着灿烂的笑容安全回到床上。' }
        ]
      }
    ]
  }),

  enrichBook({
    id: 'builtin-whispering-woods',
    title: 'The Secret of Whispering Woods',
    subtitle: '小学高段 · 森林解谜与合作',
    theme: 'forest',
    ageGroup: '9-12',
    difficulty: 'advanced',
    pages: [
      {
        pageNumber: 1,
        sceneTitle: 'The Brass Compass',
        plotStage: '开端',
        illustration: { theme: 'forest', mood: 'morning', timeOfDay: 'morning', pageNumber: 1 },
        sentences: [
          { id: 'w1-s1', text: 'Noah discovered an old brass compass beside the forest trail.', chineseHint: 'Noah 在森林小径旁发现了一个古老的黄铜指南针。' },
          { id: 'w1-s2', text: 'Instead of pointing north, the needle spun toward the mist.', chineseHint: '指针没有指向北方，而是转到了迷雾的方向。' }
        ]
      },
      {
        pageNumber: 2,
        sceneTitle: 'Two Explorers',
        plotStage: '结伴',
        illustration: { theme: 'forest', mood: 'curious', timeOfDay: 'day', pageNumber: 2 },
        sentences: [
          { id: 'w2-s1', text: 'His sister Maya brought a flashlight and a notebook for clues.', chineseHint: '他的妹妹 Maya 带上了手电筒和记录线索的笔记本。' },
          { id: 'w2-s2', text: 'Tall oak trees whispered softly as the two explorers stepped inside.', chineseHint: `高大的橡树轻声低语，两位探险者走了进去。` }
        ]
      },
      {
        pageNumber: 3,
        sceneTitle: 'The Mossy Bridge',
        plotStage: '挑战',
        illustration: { theme: 'forest', mood: 'challenge', timeOfDay: 'day', pageNumber: 3 },
        sentences: [
          { id: 'w3-s1', text: 'They reached a rushing stream where stepping stones looked slippery.', chineseHint: '他们来到一条湍急的小溪旁，溪上的踏石看起来很滑。' },
          { id: 'w3-s2', text: 'Working calmly together, they tested each stone before crossing.', chineseHint: '他们冷静地配合，每一步都先试探稳固再过河。' }
        ]
      },
      {
        pageNumber: 4,
        sceneTitle: 'The Lantern Hollow',
        plotStage: '高潮',
        illustration: { theme: 'forest', mood: 'wonder', timeOfDay: 'dusk', pageNumber: 4 },
        sentences: [
          { id: 'w4-s1', text: 'Inside a hollow tree, dozens of fireflies lit up an ancient map.', chineseHint: '在一棵空心树里，几十只萤火虫照亮了一张古老的地图。' },
          { id: 'w4-s2', text: 'It marked the secret spring that kept the entire forest green.', chineseHint: '地图上标注着让整片森林保持翠绿的秘密泉眼。' }
        ]
      },
      {
        pageNumber: 5,
        sceneTitle: 'Guardians of the Woods',
        plotStage: '结局',
        illustration: { theme: 'forest', mood: 'joyful', timeOfDay: 'sunset', pageNumber: 5 },
        sentences: [
          { id: 'w5-s1', text: 'Noah and Maya promised to protect the quiet spring for future seasons.', chineseHint: 'Noah 和 Maya 约定为未来的四季守护这处安静的泉眼。' }
        ]
      }
    ]
  })
];
