/**
 * Picture book content importer & parser.
 * Supports TXT, Markdown, JSON, and CSV inputs and outputs canonical book objects.
 */

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of',
  'with', 'by', 'from', 'up', 'out', 'as', 'is', 'am', 'are', 'was', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'could', 'should', 'can', 'may', 'might', 'it', 'its', 'he', 'she', 'they',
  'them', 'their', 'we', 'our', 'you', 'your', 'i', 'me', 'my', 'this', 'that',
  'these', 'those', 'there', 'here', 'then', 'than', 'so', 'not', 'no', 'yes',
  'very', 'too', 'all', 'one', 'two', 'said', 'says', 'into', 'over', 'under'
]);

const ABBREVIATION_PROTECT = [
  ['Mr.', 'Mr__DOT__'],
  ['Mrs.', 'Mrs__DOT__'],
  ['Ms.', 'Ms__DOT__'],
  ['Dr.', 'Dr__DOT__'],
  ['Prof.', 'Prof__DOT__'],
  ['St.', 'St__DOT__'],
  ['Jr.', 'Jr__DOT__'],
  ['Sr.', 'Sr__DOT__'],
  ['a.m.', 'a__DOT__m__DOT__'],
  ['p.m.', 'p__DOT__m__DOT__'],
  ['A.M.', 'A__DOT__M__DOT__'],
  ['P.M.', 'P__DOT__M__DOT__']
];

const THEME_KEYWORDS = [
  { theme: 'space', words: ['space', 'star', 'stars', 'moon', 'planet', 'rocket', 'astronaut', 'galaxy', '太空', '宇宙', '星星', '火箭'] },
  { theme: 'ocean', words: ['ocean', 'sea', 'whale', 'dolphin', 'fish', 'coral', 'beach', 'wave', '海洋', '大海', '鲸鱼', '海豚'] },
  { theme: 'forest', words: ['forest', 'wood', 'woods', 'tree', 'trees', 'owl', 'fox', 'deer', 'bear', '森林', '树林', '狐狸', '小熊'] },
  { theme: 'dinosaur', words: ['dinosaur', 'dino', 'fossil', 'trex', 'jurassic', '恐龙', '化石'] },
  { theme: 'garden', words: ['garden', 'flower', 'seed', 'plant', 'butterfly', 'bee', 'sun', 'morning', '花园', '花朵', '种子', '蝴蝶'] },
  { theme: 'baking', words: ['bake', 'baking', 'cake', 'cookie', 'bread', 'kitchen', 'oven', 'pie', '烘焙', '蛋糕', '饼干', '面包'] },
  { theme: 'robot', words: ['robot', 'gear', 'machine', 'code', 'invent', 'science', '机器人', '发明', '科学'] },
  { theme: 'school', words: ['school', 'class', 'teacher', 'desk', 'library', 'book', 'friend', '学校', '教室', '老师'] },
  { theme: 'winter', words: ['snow', 'winter', 'ice', 'snowman', 'scarf', 'cold', '冬天', '下雪', '雪人'] },
  { theme: 'farm', words: ['farm', 'cow', 'pig', 'sheep', 'duck', 'barn', 'tractor', '农场', '小羊', '小鸭'] },
  { theme: 'music', words: ['music', 'song', 'piano', 'drum', 'violin', 'sing', 'melody', '音乐', '唱歌', '钢琴'] }
];

export const IMPORT_TEMPLATES = {
  text: `Title: The Little Blue Boat
Age: 6-8
Difficulty: beginner
Theme: ocean

Page 1: Setting Sail
Sam has a little blue boat. | Sam 有一艘蓝色的小船。
The morning sea is calm and bright. | 早晨的大海平静又明亮。

Page 2: Meeting a Friend
A silver dolphin jumps beside the boat. | 一只银色海豚在小船旁跃出水面。
"Hello, dolphin!" says Sam with a big smile. | “你好，海豚！”Sam 露出灿烂的笑容说。

Page 3: Back Home
The warm sun sets behind the golden waves. | 温暖的太阳落在金色的海浪后面。
Sam sails safely back to the quiet harbor. | Sam 安全地驶回了宁静的港湾。`,

  markdown: `# Title: Lily's Garden Surprise
Age: 3-5
Difficulty: beginner
Theme: garden

## Page 1: A Tiny Seed
Lily puts a tiny seed into the brown soil. | Lily 把一颗小种子放进棕色的泥土里。
She gives it cool water every morning. | 她每天早上给它浇凉凉的水。

## Page 2: A Green Sprout
One sunny day, a little green sprout pops up! | 一个晴朗的日子，一株绿芽冒了出来！
Lily claps her hands and laughs happily. | Lily 拍拍手，开心地笑了起来。`,

  json: JSON.stringify(
    {
      title: 'Pip the Curious Fox',
      theme: 'forest',
      ageGroup: '6-8',
      difficulty: 'intermediate',
      pages: [
        {
          pageNumber: 1,
          sceneTitle: 'Morning in the Woods',
          plotStage: '开端',
          sentences: [
            { text: 'Pip the little red fox wakes up under a tall pine tree.', chineseHint: '小红狐 Pip 在一棵高大的松树下醒来。' },
            { text: 'He smells sweet berries drifting from the sunny valley.', chineseHint: '他闻到了阳光山谷飘来的甜美浆果香。' }
          ]
        },
        {
          pageNumber: 2,
          sceneTitle: 'Sharing the Basket',
          plotStage: '结局',
          sentences: [
            { text: 'Pip finds a basket of blueberries and shares them with Owl.', chineseHint: 'Pip 找到一篮蓝莓，并和猫头鹰分享。' },
            { text: 'Together they enjoy a cheerful picnic in the woods.', chineseHint: '他们一起在树林里享受了愉快的野餐。' }
          ]
        }
      ]
    },
    null,
    2
  ),

  csv: `page,scene,sentence,hint
1,Morning Bell,"The school bell rings at eight o'clock.",学校的铃声在八点响起。
1,Morning Bell,"Mia opens her bright notebook on the desk.",Mia 在课桌上打开了明亮的笔记本。
2,Art Class,"Today the students paint colorful birds together.",今天同学们一起画彩色的鸟儿。
2,Art Class,"Everyone hangs their artwork on the classroom wall.",大家把自己的作品挂在了教室墙上。`
};

/**
 * Infer a visual illustration theme from title/content keywords.
 * @param {string} text
 * @returns {string}
 */
export function inferTheme(text) {
  const lower = String(text || '').toLowerCase();
  for (const entry of THEME_KEYWORDS) {
    const hit = entry.words.some((w) => {
      if (/^[a-z0-9\s-]+$/i.test(w)) {
        const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`\\b${escaped}\\b`, 'i').test(lower);
      }
      return lower.includes(w);
    });
    if (hit) {
      return entry.theme;
    }
  }
  return 'adventure';
}

/**
 * Split English prose into clean sentences while protecting common abbreviations & decimals.
 * @param {string} text
 * @returns {string[]}
 */
export function splitIntoSentences(text) {
  let working = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!working) return [];

  for (const [abbr, token] of ABBREVIATION_PROTECT) {
    working = working.split(abbr).join(token);
  }

  // Protect decimal numbers like 3.5 or 12.8
  working = working.replace(/(\d)\.(\d)/g, '$1__DEC__$2');
  // Protect ellipsis
  working = working.replace(/\.\.\./g, '__ELLIPSIS__');

  // Split after sentence-ending punctuation (optionally followed by closing quote/paren) followed by whitespace/newline
  const rawChunks = working
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?]["'”’)]?)\s+(?=[A-Z0-9"“‘(])/);

  const sentences = [];
  for (const chunk of rawChunks) {
    let restored = chunk
      .replace(/__DEC__/g, '.')
      .replace(/__ELLIPSIS__/g, '...');

    for (const [abbr, token] of ABBREVIATION_PROTECT) {
      restored = restored.split(token).join(abbr);
    }

    const cleaned = restored.trim();
    if (cleaned) {
      sentences.push(cleaned);
    }
  }

  return sentences;
}

/**
 * Estimate vocabulary difficulty and extract key content words for a list of sentences.
 * @param {Array<{ text: string } | string>} sentences
 */
export function analyzePageVocabulary(sentences) {
  const texts = (sentences || []).map((s) => (typeof s === 'string' ? s : s?.text || '')).filter(Boolean);
  if (texts.length === 0) {
    return {
      level: '基础 Pre-A1',
      cefr: 'Pre-A1',
      avgWordsPerSentence: 0,
      uniqueWordCount: 0,
      keyWords: []
    };
  }

  const wordCountsPerSentence = [];
  const uniqueContentWords = new Map();
  const allUnique = new Set();

  for (const sentence of texts) {
    const words = sentence
      .toLowerCase()
      .replace(/[^a-z'\s-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    wordCountsPerSentence.push(words.length);

    for (const w of words) {
      const clean = w.replace(/^'+|'+$/g, '');
      if (!clean) continue;
      allUnique.add(clean);
      if (!STOPWORDS.has(clean) && clean.length >= 3) {
        if (!uniqueContentWords.has(clean)) {
          uniqueContentWords.set(clean, {
            word: clean,
            length: clean.length,
            tier: clean.length >= 8 ? '进阶词' : clean.length >= 6 ? '核心词' : '基础词'
          });
        }
      }
    }
  }

  const avgWords =
    wordCountsPerSentence.reduce((a, b) => a + b, 0) / Math.max(1, wordCountsPerSentence.length);
  const longWords = [...uniqueContentWords.values()].filter((w) => w.length >= 7).length;

  let level = '基础 Pre-A1';
  let cefr = 'Pre-A1';
  if (avgWords > 11 || longWords >= 3) {
    level = '挑战 A2';
    cefr = 'A2';
  } else if (avgWords > 6.5 || longWords >= 1) {
    level = '进阶 A1';
    cefr = 'A1';
  }

  const keyWords = [...uniqueContentWords.values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, 5)
    .map(({ word, tier }) => ({ word, tier }));

  return {
    level,
    cefr,
    avgWordsPerSentence: Number(avgWords.toFixed(1)),
    uniqueWordCount: allUnique.size,
    keyWords
  };
}

function parseSentenceLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // Support `English sentence | 中文提示`
  const pipeIdx = trimmed.indexOf('|');
  if (pipeIdx !== -1) {
    const enPart = trimmed.slice(0, pipeIdx).trim();
    const zhPart = trimmed.slice(pipeIdx + 1).trim();
    if (!enPart) return null;
    const subSentences = splitIntoSentences(enPart);
    return subSentences.map((text, idx) => ({
      text,
      chineseHint: idx === subSentences.length - 1 ? zhPart : ''
    }));
  }

  return splitIntoSentences(trimmed).map((text) => ({ text, chineseHint: '' }));
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCsvFormat(rawText, overrides) {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    throw new Error('CSV 内容为空，无法解析绘本。');
  }

  const firstRow = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstRow.includes('sentence') || firstRow.includes('text') || firstRow.includes('page');

  let pageCol = 0;
  let sceneCol = -1;
  let sentenceCol = 1;
  let hintCol = 2;
  let startIdx = 0;

  if (hasHeader) {
    startIdx = 1;
    pageCol = firstRow.findIndex((c) => c === 'page' || c === 'pagenumber' || c === '页码');
    sceneCol = firstRow.findIndex((c) => c === 'scene' || c === 'scenetitle' || c === 'title');
    sentenceCol = firstRow.findIndex((c) => c === 'sentence' || c === 'text' || c === '句子');
    hintCol = firstRow.findIndex((c) => c === 'hint' || c === 'chinesehint' || c === '中文');
    if (sentenceCol === -1) {
      throw new Error('CSV 表头中缺少 sentence 或 text 列。');
    }
  } else if (firstRow.length >= 4) {
    pageCol = 0;
    sceneCol = 1;
    sentenceCol = 2;
    hintCol = 3;
  }

  const pageMap = new Map();
  for (let i = startIdx; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const rawPage = pageCol >= 0 ? cols[pageCol] : '1';
    const pageNum = Math.max(1, parseInt(rawPage, 10) || 1);
    const sceneTitle = sceneCol >= 0 ? cols[sceneCol] || '' : '';
    const sentenceText = cols[sentenceCol] || '';
    const hint = hintCol >= 0 ? cols[hintCol] || '' : '';

    if (!sentenceText) continue;
    if (!pageMap.has(pageNum)) {
      pageMap.set(pageNum, { pageNumber: pageNum, sceneTitle, sentences: [] });
    }
    const bucket = pageMap.get(pageNum);
    if (sceneTitle && !bucket.sceneTitle) bucket.sceneTitle = sceneTitle;
    for (const s of splitIntoSentences(sentenceText)) {
      bucket.sentences.push({ text: s, chineseHint: hint });
    }
  }

  const pages = [...pageMap.values()].sort((a, b) => a.pageNumber - b.pageNumber);
  if (pages.length === 0) {
    throw new Error('未能从 CSV 中解析出有效的英文句子。');
  }

  return buildCanonicalBook({
    title: overrides.title || 'Imported CSV Storybook',
    theme: overrides.theme,
    ageGroup: overrides.ageGroup,
    difficulty: overrides.difficulty,
    pages
  });
}

function parseJsonFormat(rawText, overrides) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`JSON 格式解析失败：${err.message}`);
  }

  let rawPages = [];
  let meta = {};

  if (Array.isArray(data)) {
    rawPages = data;
  } else if (data && typeof data === 'object') {
    meta = data;
    if (Array.isArray(data.pages)) {
      rawPages = data.pages;
    } else if (Array.isArray(data.sentences)) {
      rawPages = [{ pageNumber: 1, sentences: data.sentences }];
    }
  }

  if (rawPages.length === 0) {
    throw new Error('JSON 中缺少 pages 数组或有效句子。');
  }

  const pages = rawPages
    .map((p, idx) => {
      if (typeof p === 'string') {
        const sents = splitIntoSentences(p).map((text) => ({ text, chineseHint: '' }));
        return { pageNumber: idx + 1, sceneTitle: `Page ${idx + 1}`, sentences: sents };
      }

      const rawSentences = Array.isArray(p.sentences)
        ? p.sentences
        : typeof p.text === 'string'
          ? splitIntoSentences(p.text)
          : [];

      const sentences = rawSentences
        .flatMap((s) => {
          if (typeof s === 'string') {
            return splitIntoSentences(s).map((text) => ({ text, chineseHint: '' }));
          }
          if (s && typeof s.text === 'string' && s.text.trim()) {
            return [{ text: s.text.trim(), chineseHint: String(s.chineseHint || s.hint || '').trim() }];
          }
          return [];
        });

      return {
        pageNumber: Number(p.pageNumber) || idx + 1,
        sceneTitle: p.sceneTitle || p.title || `Page ${idx + 1}`,
        plotStage: p.plotStage || '',
        illustration: p.illustration || null,
        sentences
      };
    })
    .filter((p) => p.sentences.length > 0);

  if (pages.length === 0) {
    throw new Error('JSON 绘本中没有任何有效句子。');
  }

  return buildCanonicalBook({
    title: overrides.title || meta.title || 'Imported JSON Storybook',
    theme: overrides.theme || meta.theme,
    ageGroup: overrides.ageGroup || meta.ageGroup,
    difficulty: overrides.difficulty || meta.difficulty,
    pages
  });
}

function parseTextOrMarkdownFormat(rawText, overrides) {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const meta = {
    title: '',
    ageGroup: '',
    difficulty: '',
    theme: ''
  };

  const bodyLines = [];
  let inHeader = true;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (inHeader && !trimmed) continue;

    const metaMatch = trimmed.match(/^(?:#\s*)?(Title|标题|Age|AgeGroup|年龄|Difficulty|难度|Theme|主题)\s*[:：]\s*(.+)$/i);
    if (inHeader && metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'title' || key === '标题') meta.title = val;
      else if (key === 'age' || key === 'agegroup' || key === '年龄') meta.ageGroup = val;
      else if (key === 'difficulty' || key === '难度') meta.difficulty = val.toLowerCase();
      else if (key === 'theme' || key === '主题') meta.theme = val.toLowerCase();
      continue;
    }

    inHeader = false;
    bodyLines.push(rawLine);
  }

  // Check if explicit page markers exist
  const pageMarkerRegex = /^(?:#{1,3}\s*)?(?:Page|P)\s*(\d+)\b(?:\s*[:：\-—]\s*(.*))?$|^第\s*(\d+)\s*页(?:\s*[:：\-—]\s*(.*))?$|^---+\s*$/i;
  const hasExplicitPages = bodyLines.some((line) => pageMarkerRegex.test(line.trim()));

  const pages = [];

  if (hasExplicitPages) {
    let currentPage = null;

    for (const rawLine of bodyLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const match = trimmed.match(pageMarkerRegex);
      if (match) {
        if (currentPage && currentPage.sentences.length > 0) {
          pages.push(currentPage);
        }
        const explicitNum = Number(match[1] || match[3]) || pages.length + 1;
        const explicitScene = (match[2] || match[4] || '').trim();
        currentPage = {
          pageNumber: explicitNum,
          sceneTitle: explicitScene || `Page ${explicitNum}`,
          sentences: []
        };
        continue;
      }

      if (!currentPage) {
        currentPage = { pageNumber: 1, sceneTitle: 'Page 1', sentences: [] };
      }

      const cleanLine = trimmed.replace(/^[-*]\s+/, '');
      const parsed = parseSentenceLine(cleanLine);
      if (parsed) currentPage.sentences.push(...parsed);
    }

    if (currentPage && currentPage.sentences.length > 0) {
      pages.push(currentPage);
    }
  } else {
    // Auto-paginate by paragraphs or groups of 2 sentences
    const nonEmptyParagraphs = bodyLines
      .join('\n')
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (nonEmptyParagraphs.length > 1) {
      nonEmptyParagraphs.forEach((para, idx) => {
        const paraLines = para.split('\n').map((l) => l.trim()).filter(Boolean);
        const sentences = [];
        for (const l of paraLines) {
          const parsed = parseSentenceLine(l.replace(/^[-*]\s+/, ''));
          if (parsed) sentences.push(...parsed);
        }
        if (sentences.length > 0) {
          pages.push({
            pageNumber: pages.length + 1,
            sceneTitle: `Page ${idx + 1}`,
            sentences
          });
        }
      });
    } else {
      const allLines = bodyLines.map((l) => l.trim()).filter(Boolean);
      const allSentences = [];
      for (const l of allLines) {
        const parsed = parseSentenceLine(l.replace(/^[-*]\s+/, ''));
        if (parsed) allSentences.push(...parsed);
      }
      const perPage = 2;
      for (let i = 0; i < allSentences.length; i += perPage) {
        const pageNum = pages.length + 1;
        pages.push({
          pageNumber: pageNum,
          sceneTitle: `Page ${pageNum}`,
          sentences: allSentences.slice(i, i + perPage)
        });
      }
    }
  }

  if (pages.length === 0) {
    throw new Error('未能从文本中识别出有效的英文绘本句子，请检查内容格式。');
  }

  return buildCanonicalBook({
    title: overrides.title || meta.title || 'Imported Picture Book',
    theme: overrides.theme || meta.theme,
    ageGroup: overrides.ageGroup || meta.ageGroup,
    difficulty: overrides.difficulty || meta.difficulty,
    pages
  });
}

function buildCanonicalBook({ title, theme, ageGroup, difficulty, pages }) {
  const allText = `${title} ${pages.map((p) => p.sentences.map((s) => s.text).join(' ')).join(' ')}`;
  const resolvedTheme = theme || inferTheme(allText);

  const normalizedDifficulty = ['beginner', 'intermediate', 'advanced'].includes(String(difficulty).toLowerCase())
    ? String(difficulty).toLowerCase()
    : 'intermediate';

  const normalizedAge = ['3-5', '6-8', '9-12'].includes(String(ageGroup))
    ? String(ageGroup)
    : '6-8';

  const moods = ['morning', 'curious', 'wonder', 'warm', 'joyful'];
  const stageLabels = ['开端', '发展', '探索', '高潮', '结局'];

  const canonicalPages = pages.map((page, idx) => {
    const pageNumber = idx + 1;
    const vocabDifficulty = analyzePageVocabulary(page.sentences);
    const stageIdx = Math.min(stageLabels.length - 1, Math.floor((idx / Math.max(1, pages.length - 1)) * (stageLabels.length - 1)));
    return {
      pageNumber,
      sceneTitle: page.sceneTitle || `Page ${pageNumber}`,
      plotStage: page.plotStage || stageLabels[stageIdx],
      illustration: page.illustration || {
        theme: resolvedTheme,
        mood: moods[idx % moods.length],
        timeOfDay: idx === pages.length - 1 ? 'sunset' : idx === 0 ? 'morning' : 'day',
        pageNumber
      },
      vocabDifficulty,
      sentences: page.sentences.map((s, sIdx) => ({
        id: `p${pageNumber}-s${sIdx + 1}`,
        text: s.text,
        chineseHint: s.chineseHint || ''
      }))
    };
  });

  const allSentences = canonicalPages.flatMap((p) => p.sentences);
  const overallVocab = analyzePageVocabulary(allSentences);

  return {
    id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: String(title || 'Imported Storybook').trim(),
    theme: resolvedTheme,
    ageGroup: normalizedAge,
    difficulty: normalizedDifficulty,
    vocabLevel: overallVocab.level,
    source: 'imported',
    createdAt: new Date().toISOString(),
    pages: canonicalPages
  };
}

/**
 * Detect format from filename or raw text.
 * @param {string} rawText
 * @param {string} [filename]
 * @returns {'json' | 'csv' | 'markdown' | 'text'}
 */
export function detectImportFormat(rawText, filename = '') {
  const lowerName = String(filename || '').toLowerCase();
  if (lowerName.endsWith('.json')) return 'json';
  if (lowerName.endsWith('.csv')) return 'csv';
  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) return 'markdown';

  const trimmed = String(rawText || '').trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  const lines = trimmed.split(/\r?\n/).filter(Boolean);
  if (lines.length >= 2 && lines[0].includes(',') && lines[1].includes(',') && /^(page|sentence|1,)/i.test(lines[0])) {
    return 'csv';
  }
  if (/^#{1,3}\s+/m.test(trimmed)) return 'markdown';
  return 'text';
}

/**
 * Parse raw picture book content into a structured, reader-ready book object.
 * @param {string} rawText
 * @param {{ format?: string, filename?: string, title?: string, ageGroup?: string, difficulty?: string, theme?: string }} [options]
 */
export function parseBookContent(rawText, options = {}) {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('请先粘贴或上传绘本内容。');
  }

  const format = options.format && options.format !== 'auto'
    ? options.format
    : detectImportFormat(text, options.filename);

  const overrides = {
    title: options.title ? String(options.title).trim() : '',
    ageGroup: options.ageGroup || '',
    difficulty: options.difficulty || '',
    theme: options.theme || ''
  };

  if (format === 'json') return parseJsonFormat(text, overrides);
  if (format === 'csv') return parseCsvFormat(text, overrides);
  return parseTextOrMarkdownFormat(text, overrides);
}
