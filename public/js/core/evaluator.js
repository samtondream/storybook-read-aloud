/**
 * Speech recognition text normalization, Needleman-Wunsch alignment,
 * and reading accuracy scoring for English picture books.
 */

const CONTRACTIONS = new Map([
  ["i'm", ['i', 'am']],
  ["don't", ['do', 'not']],
  ["it's", ['it', 'is']],
  ["can't", ['cannot']],
  ["let's", ['let', 'us']],
  ["we're", ['we', 'are']],
  ["they're", ['they', 'are']],
  ["you're", ['you', 'are']],
  ["he's", ['he', 'is']],
  ["she's", ['she', 'is']],
  ["that's", ['that', 'is']],
  ["there's", ['there', 'is']],
  ["didn't", ['did', 'not']],
  ["won't", ['will', 'not']],
  ["isn't", ['is', 'not']],
  ["wasn't", ['was', 'not']],
  ["couldn't", ['could', 'not']],
  ["wouldn't", ['would', 'not']],
  ["shouldn't", ['should', 'not']],
  ["aren't", ['are', 'not']],
  ["weren't", ['were', 'not']],
  ["haven't", ['have', 'not']],
  ["hasn't", ['has', 'not']],
  ["we'll", ['we', 'will']],
  ["i'll", ['i', 'will']],
  ["you'll", ['you', 'will']],
  ["it'll", ['it', 'will']],
  ["they'll", ['they', 'will']],
  ["i've", ['i', 'have']],
  ["we've", ['we', 'have']],
  ["you've", ['you', 'have']],
  ["they've", ['they', 'have']],
  ["what's", ['what', 'is']],
  ["where's", ['where', 'is']],
  ["who's", ['who', 'is']]
]);

const NUMBER_WORDS = new Map([
  ['0', 'zero'],
  ['1', 'one'],
  ['2', 'two'],
  ['3', 'three'],
  ['4', 'four'],
  ['5', 'five'],
  ['6', 'six'],
  ['7', 'seven'],
  ['8', 'eight'],
  ['9', 'nine'],
  ['10', 'ten'],
  ['11', 'eleven'],
  ['12', 'twelve'],
  ['13', 'thirteen'],
  ['14', 'fourteen'],
  ['15', 'fifteen'],
  ['16', 'sixteen'],
  ['17', 'seventeen'],
  ['18', 'eighteen'],
  ['19', 'nineteen'],
  ['20', 'twenty']
]);

const HOMOPHONE_GROUPS = [
  ['to', 'too', 'two'],
  ['see', 'sea'],
  ['sun', 'son'],
  ['for', 'four'],
  ['one', 'won'],
  ['red', 'read'],
  ['blue', 'blew'],
  ['no', 'know'],
  ['here', 'hear'],
  ['there', 'their', 'theyre'],
  ['bear', 'bare'],
  ['tail', 'tale'],
  ['flower', 'flour'],
  ['night', 'knight'],
  ['right', 'write'],
  ['wood', 'would'],
  ['ate', 'eight'],
  ['by', 'bye', 'buy'],
  ['our', 'hour'],
  ['meet', 'meat'],
  ['pair', 'pear'],
  ['wait', 'weight'],
  ['week', 'weak'],
  ['sail', 'sale'],
  ['bee', 'be'],
  ['hi', 'high'],
  ['new', 'knew'],
  ['wear', 'where'],
  ['eye', 'i'],
  ['dear', 'deer']
];

const UK_US_EQUIVALENTS = [
  ['color', 'colour'],
  ['colors', 'colours'],
  ['favorite', 'favourite'],
  ['favorites', 'favourites'],
  ['neighbor', 'neighbour'],
  ['neighbors', 'neighbours'],
  ['center', 'centre'],
  ['gray', 'grey'],
  ['mom', 'mum'],
  ['flavor', 'flavour'],
  ['humor', 'humour'],
  ['honor', 'honour'],
  ['traveling', 'travelling'],
  ['traveled', 'travelled'],
  ['meter', 'metre'],
  ['theater', 'theatre'],
  ['practice', 'practise'],
  ['realize', 'realise'],
  ['apologize', 'apologise']
];

const HOMOPHONE_INDEX = new Map();
for (const group of [...HOMOPHONE_GROUPS, ...UK_US_EQUIVALENTS]) {
  const groupSet = new Set(group);
  for (const word of group) {
    const existing = HOMOPHONE_INDEX.get(word);
    if (existing) {
      for (const item of groupSet) existing.add(item);
    } else {
      HOMOPHONE_INDEX.set(word, new Set(groupSet));
    }
  }
}

const DEFAULT_THRESHOLDS = {
  beginner: 70,
  intermediate: 75,
  advanced: 80
};

/**
 * Returns default passing accuracy threshold (0-100) for a difficulty tier.
 * @param {string} difficulty
 * @returns {number}
 */
export function getDefaultThreshold(difficulty = 'intermediate') {
  const key = String(difficulty || 'intermediate').toLowerCase();
  return DEFAULT_THRESHOLDS[key] ?? DEFAULT_THRESHOLDS.intermediate;
}

/**
 * Standardize quotes/apostrophes and dashes.
 * @param {string} text
 * @returns {string}
 */
function unifyTypography(text) {
  return String(text || '')
    .replace(/[\u2018\u2019\u201B\u0060]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, ' ');
}

/**
 * Expand a single raw token into normalized comparison tokens.
 * @param {string} rawToken
 * @returns {string[]}
 */
function expandRawToken(rawToken) {
  const lowered = unifyTypography(rawToken)
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');

  if (!lowered) return [];

  if (CONTRACTIONS.has(lowered)) {
    return CONTRACTIONS.get(lowered);
  }

  // Handle hyphenated words like "ice-cream" or "twenty-one"
  if (lowered.includes('-')) {
    return lowered
      .split('-')
      .flatMap((part) => expandRawToken(part))
      .filter(Boolean);
  }

  const stripped = lowered.replace(/'/g, '');
  if (!stripped) return [];

  if (NUMBER_WORDS.has(stripped)) {
    return [NUMBER_WORDS.get(stripped)];
  }

  return [stripped];
}

/**
 * Normalize text into an array of lowercase alphanumeric word tokens.
 * @param {string} text
 * @returns {string[]}
 */
export function normalizeText(text) {
  const cleaned = unifyTypography(text)
    .replace(/--+/g, ' ')
    .replace(/[-/]/g, ' ')
    .trim();

  if (!cleaned) return [];

  const rawParts = cleaned.split(/\s+/);
  const tokens = [];
  for (const part of rawParts) {
    tokens.push(...expandRawToken(part));
  }
  return tokens;
}

/**
 * Tokenize a target sentence while keeping display tokens linked to normalized sub-tokens.
 * @param {string} sentence
 * @returns {{ displayWords: Array<{ index: number, raw: string, clean: string, tokens: string[] }>, normTokens: string[], tokenToDisplay: number[] }}
 */
function tokenizeTargetSentence(sentence) {
  const cleaned = unifyTypography(sentence)
    .replace(/--+/g, ' ')
    .trim();
  if (!cleaned) {
    return { displayWords: [], normTokens: [], tokenToDisplay: [] };
  }

  const rawParts = cleaned.split(/\s+/);
  const displayWords = [];
  const normTokens = [];
  const tokenToDisplay = [];

  for (const part of rawParts) {
    // Split slash/hyphenated chunks into readable display pieces if needed
    const subParts = part.split(/(?<=[-])/);
    for (const piece of subParts) {
      const cleanDisplay = piece.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9'?!.,;:]+$/g, '');
      const expanded = expandRawToken(piece);
      if (expanded.length === 0) continue;
      const displayIdx = displayWords.length;
      displayWords.push({
        index: displayIdx,
        raw: piece,
        clean: cleanDisplay || piece,
        tokens: expanded
      });
      for (const tok of expanded) {
        normTokens.push(tok);
        tokenToDisplay.push(displayIdx);
      }
    }
  }

  return { displayWords, normTokens, tokenToDisplay };
}

/**
 * Compute Levenshtein edit distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }

  return prev[b.length];
}

function areHomophones(a, b) {
  if (a === b) return true;
  const group = HOMOPHONE_INDEX.get(a);
  return Boolean(group && group.has(b));
}

function classifyPair(targetWord, spokenWord) {
  if (targetWord === spokenWord) {
    return { status: 'matched', score: 1.0, reason: 'exact' };
  }
  if (areHomophones(targetWord, spokenWord)) {
    return { status: 'matched', score: 1.0, reason: 'homophone' };
  }
  const dist = levenshtein(targetWord, spokenWord);
  const maxLen = Math.max(targetWord.length, spokenWord.length);
  if ((maxLen >= 4 && dist <= 1) || (maxLen >= 7 && dist <= 2)) {
    return { status: 'close', score: 0.75, reason: 'similar' };
  }
  return { status: 'missed', score: 0, reason: 'mismatch' };
}

function pairAlignmentScore(targetWord, spokenWord) {
  const { status } = classifyPair(targetWord, spokenWord);
  if (status === 'matched') return 3;
  if (status === 'close') return 1.5;
  return -2;
}

/**
 * Align normalized target tokens against normalized spoken tokens using Needleman-Wunsch DP.
 * @param {string[]} targetTokens
 * @param {string[]} spokenTokens
 * @returns {Array<{ targetIndex: number, spokenIndex: number | null, status: 'matched' | 'close' | 'missed', score: number }>}
 */
function alignTokens(targetTokens, spokenTokens) {
  const n = targetTokens.length;
  const m = spokenTokens.length;
  const gapPenalty = -1;

  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const trace = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  // trace codes: 1 = diagonal (pair), 2 = up (target skipped/missed), 3 = left (extra spoken)

  for (let i = 1; i <= n; i += 1) {
    dp[i][0] = i * gapPenalty;
    trace[i][0] = 2;
  }
  for (let j = 1; j <= m; j += 1) {
    dp[0][j] = j * gapPenalty;
    trace[0][j] = 3;
  }

  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const diag = dp[i - 1][j - 1] + pairAlignmentScore(targetTokens[i - 1], spokenTokens[j - 1]);
      const up = dp[i - 1][j] + gapPenalty;
      const left = dp[i][j - 1] + gapPenalty;

      if (diag >= up && diag >= left) {
        dp[i][j] = diag;
        trace[i][j] = 1;
      } else if (up >= left) {
        dp[i][j] = up;
        trace[i][j] = 2;
      } else {
        dp[i][j] = left;
        trace[i][j] = 3;
      }
    }
  }

  const aligned = new Array(n);
  let i = n;
  let j = m;
  let extraSpokenCount = 0;

  while (i > 0 || j > 0) {
    const move = trace[i][j];
    if (i > 0 && j > 0 && move === 1) {
      const pair = classifyPair(targetTokens[i - 1], spokenTokens[j - 1]);
      aligned[i - 1] = {
        targetIndex: i - 1,
        spokenIndex: j - 1,
        spokenWord: spokenTokens[j - 1],
        status: pair.status,
        score: pair.score
      };
      if (pair.status === 'missed') {
        extraSpokenCount += 1;
      }
      i -= 1;
      j -= 1;
    } else if (i > 0 && (j === 0 || move === 2)) {
      aligned[i - 1] = {
        targetIndex: i - 1,
        spokenIndex: null,
        spokenWord: null,
        status: 'missed',
        score: 0
      };
      i -= 1;
    } else {
      extraSpokenCount += 1;
      j -= 1;
    }
  }

  return { aligned, extraSpokenCount };
}

/**
 * Evaluate a student's spoken transcript against a target English sentence.
 *
 * @param {string} targetSentence
 * @param {string} spokenTranscript
 * @param {{ threshold?: number, difficulty?: string }} [options]
 */
export function evaluateReading(targetSentence, spokenTranscript, options = {}) {
  const threshold = Number.isFinite(options.threshold)
    ? Math.max(10, Math.min(100, options.threshold))
    : getDefaultThreshold(options.difficulty);

  const { displayWords, normTokens, tokenToDisplay } = tokenizeTargetSentence(targetSentence);
  const spokenTokens = normalizeText(spokenTranscript);

  if (normTokens.length === 0) {
    return {
      targetSentence,
      spokenTranscript: String(spokenTranscript || ''),
      accuracy: 0,
      threshold,
      passed: false,
      stars: 0,
      wordResults: [],
      missedWords: [],
      closeWords: [],
      feedbackTitle: '句子为空',
      feedbackDetail: '当前没有可评测的英文句子。',
      tips: ['请先选择一条有效的英文句子。']
    };
  }

  if (spokenTokens.length === 0) {
    const wordResults = displayWords.map((dw) => ({
      word: dw.raw,
      cleanWord: dw.clean,
      status: 'missed',
      spokenWord: null
    }));
    return {
      targetSentence,
      spokenTranscript: String(spokenTranscript || '').trim(),
      accuracy: 0,
      threshold,
      passed: false,
      stars: 0,
      wordResults,
      missedWords: displayWords.map((dw) => dw.clean),
      closeWords: [],
      feedbackTitle: '还没有听到声音哦',
      feedbackDetail: '请靠近麦克风，清晰朗读句子后再试一次。',
      tips: [
        '可以先点击“听示范”，跟着标准发音慢慢读。',
        '如果设备没有麦克风，可切换“无麦克风练习”输入练习。'
      ]
    };
  }

  const { aligned, extraSpokenCount } = alignTokens(normTokens, spokenTokens);

  // Aggregate normalized token scores back onto display words
  const displayTokenScores = displayWords.map(() => []);
  for (let tIdx = 0; tIdx < aligned.length; tIdx += 1) {
    const dIdx = tokenToDisplay[tIdx];
    displayTokenScores[dIdx].push(aligned[tIdx]);
  }

  const wordResults = displayWords.map((dw, idx) => {
    const items = displayTokenScores[idx];
    const allMatched = items.every((item) => item.status === 'matched');
    const anyMissed = items.some((item) => item.status === 'missed');
    let status = 'close';
    if (allMatched) status = 'matched';
    else if (anyMissed && items.every((item) => item.status === 'missed')) status = 'missed';
    else if (anyMissed) status = 'close';

    const spokenSample = items.map((x) => x.spokenWord).filter(Boolean).join(' ') || null;
    return {
      word: dw.raw,
      cleanWord: dw.clean,
      status,
      spokenWord: spokenSample
    };
  });

  const rawScoreSum = aligned.reduce((acc, item) => acc + item.score, 0);
  const baseAccuracy = (rawScoreSum / normTokens.length) * 100;

  // Mild penalty only when extra unrelated tokens exceed reasonable noise (> 2 extra words)
  const excessExtras = Math.max(0, extraSpokenCount - 1);
  const extraPenalty = Math.min(20, excessExtras * 4);
  const accuracy = Math.max(0, Math.min(100, Math.round(baseAccuracy - extraPenalty)));

  const passed = accuracy >= threshold;
  const stars = accuracy >= 90 ? 3 : passed ? 2 : 0;

  const missedWords = wordResults.filter((w) => w.status === 'missed').map((w) => w.cleanWord);
  const closeWords = wordResults.filter((w) => w.status === 'close').map((w) => w.cleanWord);

  let feedbackTitle = '';
  let feedbackDetail = '';
  const tips = [];

  if (accuracy >= 95) {
    feedbackTitle = '太棒了！发音非常标准！';
    feedbackDetail = `准确度 ${accuracy}%，已顺利解锁下一句。`;
  } else if (passed) {
    feedbackTitle = '朗读过关！继续加油！';
    feedbackDetail = `准确度 ${accuracy}%（达标线 ${threshold}%），成功解锁下一句。`;
    if (closeWords.length > 0 || missedWords.length > 0) {
      const watchList = [...missedWords, ...closeWords].slice(0, 3).join('、');
      tips.push(`可以再留意一下这些词的发音：${watchList}。`);
    }
  } else {
    feedbackTitle = '还差一点点，再试一次吧！';
    feedbackDetail = `本次准确度 ${accuracy}%，达到 ${threshold}% 就能解锁下一句。`;
    if (missedWords.length > 0) {
      tips.push(`重点练习未识别出的单词：${missedWords.slice(0, 4).join('、')}（点击句中单词可听单个发音）。`);
    }
    if (closeWords.length > 0) {
      tips.push(`发音接近但可更清晰的词：${closeWords.slice(0, 3).join('、')}。`);
    }
    if (tips.length === 0) {
      tips.push('试着放慢语速，把每个单词读完整。');
    }
  }

  return {
    targetSentence,
    spokenTranscript: String(spokenTranscript || '').trim(),
    accuracy,
    threshold,
    passed,
    stars,
    wordResults,
    missedWords,
    closeWords,
    feedbackTitle,
    feedbackDetail,
    tips
  };
}
