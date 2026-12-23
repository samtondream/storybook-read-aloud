/**
 * Sequential sentence-gating and reading progress state machine.
 * Enforces strict order: students must pass sentence N before unlocking sentence N+1.
 */

/**
 * Flatten all pages and sentences of a book in strict sequential reading order.
 * @param {object} book
 * @returns {Array<{ globalIndex: number, pageIndex: number, sentenceIndex: number, pageNumber: number, sentence: object }>}
 */
export function flattenBookSentences(book) {
  if (!book || !Array.isArray(book.pages)) return [];
  const result = [];
  let globalIndex = 0;

  book.pages.forEach((page, pageIndex) => {
    const sentences = Array.isArray(page.sentences) ? page.sentences : [];
    sentences.forEach((sentence, sentenceIndex) => {
      result.push({
        globalIndex,
        pageIndex,
        sentenceIndex,
        pageNumber: page.pageNumber ?? pageIndex + 1,
        sentence
      });
      globalIndex += 1;
    });
  });

  return result;
}

/**
 * Create a clean initial progress record for a picture book.
 * Only sentence 0 is unlocked at the start.
 * @param {object} book
 */
export function createInitialProgress(book) {
  return {
    bookId: book?.id || 'unknown',
    unlockedIndex: 0,
    currentIndex: 0,
    attempts: {},
    completedAt: null
  };
}

/**
 * Sanitize persisted progress against the current book's sentence count.
 * @param {object|null|undefined} progress
 * @param {object} book
 */
export function normalizeProgress(progress, book) {
  const flat = flattenBookSentences(book);
  const total = flat.length;
  const base = createInitialProgress(book);

  if (!progress || total === 0) {
    return base;
  }

  const maxIndex = total - 1;
  const unlockedIndex = Math.max(0, Math.min(maxIndex, Number(progress.unlockedIndex) || 0));
  const currentIndex = Math.max(0, Math.min(unlockedIndex, Number(progress.currentIndex) || 0));

  return {
    bookId: book.id,
    unlockedIndex,
    currentIndex,
    attempts: progress.attempts && typeof progress.attempts === 'object' ? { ...progress.attempts } : {},
    completedAt: progress.completedAt || null
  };
}

/**
 * Whether a student is allowed to view/practice the sentence at globalIndex.
 * @param {object} progress
 * @param {number} globalIndex
 * @returns {boolean}
 */
export function canAccessSentence(progress, globalIndex) {
  if (!progress || !Number.isInteger(globalIndex)) return false;
  return globalIndex >= 0 && globalIndex <= progress.unlockedIndex;
}

/**
 * Whether a page is unlocked (at least its first sentence is unlocked).
 * @param {object} progress
 * @param {object} book
 * @param {number} pageIndex
 * @returns {boolean}
 */
export function canAccessPage(progress, book, pageIndex) {
  const flat = flattenBookSentences(book);
  const firstOnPage = flat.find((item) => item.pageIndex === pageIndex);
  if (!firstOnPage) return false;
  return canAccessSentence(progress, firstOnPage.globalIndex);
}

/**
 * Whether the student can advance from currentIndex to currentIndex + 1.
 * Requires currentIndex to have been passed AND not be the final sentence.
 * @param {object} progress
 * @param {object} book
 * @returns {boolean}
 */
export function canAdvanceFromCurrent(progress, book) {
  const flat = flattenBookSentences(book);
  if (flat.length === 0 || !progress) return false;
  const currentAttempt = progress.attempts?.[progress.currentIndex];
  return Boolean(currentAttempt?.passed) && progress.currentIndex < flat.length - 1;
}

/**
 * Record an evaluation result for sentence at globalIndex.
 * Unlocks globalIndex + 1 ONLY when evaluation.passed is true.
 * @param {object} progress
 * @param {object} book
 * @param {number} globalIndex
 * @param {object} evaluation
 */
export function recordReadingAttempt(progress, book, globalIndex, evaluation) {
  const safe = normalizeProgress(progress, book);
  const flat = flattenBookSentences(book);
  const total = flat.length;

  if (total === 0 || !canAccessSentence(safe, globalIndex)) {
    return {
      progress: safe,
      blocked: true,
      newlyUnlocked: false,
      bookJustCompleted: false,
      reason: '该句子尚未解锁，请先完成前面的句子朗读。'
    };
  }

  const prevAttempt = safe.attempts[globalIndex] || {
    count: 0,
    passed: false,
    bestAccuracy: 0,
    bestStars: 0,
    lastAccuracy: 0,
    lastTranscript: '',
    lastWordResults: []
  };

  const passedNow = Boolean(evaluation?.passed);
  const accuracy = Number(evaluation?.accuracy) || 0;
  const stars = Number(evaluation?.stars) || 0;

  const updatedAttempt = {
    count: prevAttempt.count + 1,
    passed: prevAttempt.passed || passedNow,
    bestAccuracy: Math.max(prevAttempt.bestAccuracy, accuracy),
    bestStars: Math.max(prevAttempt.bestStars, stars),
    lastAccuracy: accuracy,
    lastPassed: passedNow,
    lastTranscript: evaluation?.spokenTranscript || '',
    lastWordResults: Array.isArray(evaluation?.wordResults) ? evaluation.wordResults : []
  };

  const nextAttempts = {
    ...safe.attempts,
    [globalIndex]: updatedAttempt
  };

  let nextUnlocked = safe.unlockedIndex;
  let newlyUnlocked = false;
  if (passedNow && globalIndex + 1 < total && globalIndex + 1 > safe.unlockedIndex) {
    nextUnlocked = globalIndex + 1;
    newlyUnlocked = true;
  }

  const allPassed = flat.every((item) => Boolean(nextAttempts[item.globalIndex]?.passed));
  const bookJustCompleted = allPassed && !safe.completedAt;
  const completedAt = allPassed ? (safe.completedAt || new Date().toISOString()) : null;

  return {
    progress: {
      ...safe,
      unlockedIndex: nextUnlocked,
      attempts: nextAttempts,
      completedAt
    },
    blocked: false,
    newlyUnlocked,
    bookJustCompleted,
    reason: null
  };
}

/**
 * Navigate to targetIndex if unlocked; otherwise refuse cleanly.
 * @param {object} progress
 * @param {object} book
 * @param {number} targetIndex
 */
export function goToSentence(progress, book, targetIndex) {
  const safe = normalizeProgress(progress, book);
  const flat = flattenBookSentences(book);
  if (targetIndex < 0 || targetIndex >= flat.length) {
    return {
      progress: safe,
      blocked: true,
      reason: '目标句子超出范围。'
    };
  }

  if (!canAccessSentence(safe, targetIndex)) {
    return {
      progress: safe,
      blocked: true,
      reason: `请先完成第 ${safe.unlockedIndex + 1} 句的朗读校验，再解锁后续句子。`
    };
  }

  return {
    progress: {
      ...safe,
      currentIndex: targetIndex
    },
    blocked: false,
    reason: null
  };
}

/**
 * Move to the next sentence if current sentence is passed and unlocked.
 * @param {object} progress
 * @param {object} book
 */
export function advanceSentence(progress, book) {
  const safe = normalizeProgress(progress, book);
  if (!canAdvanceFromCurrent(safe, book)) {
    return {
      progress: safe,
      blocked: true,
      reason: '请先朗读并通过当前句子的校验，才能进入下一句。'
    };
  }
  return goToSentence(safe, book, safe.currentIndex + 1);
}

/**
 * Jump to the first sentence of a page if that page is unlocked.
 * @param {object} progress
 * @param {object} book
 * @param {number} pageIndex
 */
export function goToPage(progress, book, pageIndex) {
  const safe = normalizeProgress(progress, book);
  const flat = flattenBookSentences(book);
  const firstOnPage = flat.find((item) => item.pageIndex === pageIndex);
  if (!firstOnPage) {
    return {
      progress: safe,
      blocked: true,
      reason: '目标页面不存在。'
    };
  }
  return goToSentence(safe, book, firstOnPage.globalIndex);
}

/**
 * Compute summary statistics for progress bars and library cards.
 * @param {object} progress
 * @param {object} book
 */
export function getProgressStats(progress, book) {
  const safe = normalizeProgress(progress, book);
  const flat = flattenBookSentences(book);
  const totalSentences = flat.length;
  const totalPages = Array.isArray(book?.pages) ? book.pages.length : 0;

  let passedCount = 0;
  let totalStars = 0;
  for (const item of flat) {
    const att = safe.attempts[item.globalIndex];
    if (att?.passed) {
      passedCount += 1;
      totalStars += att.bestStars || 0;
    }
  }

  const currentItem = flat[safe.currentIndex] || { pageIndex: 0, pageNumber: 1, sentenceIndex: 0 };
  const percent = totalSentences > 0 ? Math.round((passedCount / totalSentences) * 100) : 0;
  const isCompleted = totalSentences > 0 && passedCount === totalSentences;

  return {
    passedCount,
    totalSentences,
    percent,
    totalStars,
    maxStars: totalSentences * 3,
    currentIndex: safe.currentIndex,
    unlockedIndex: safe.unlockedIndex,
    currentPageIndex: currentItem.pageIndex,
    currentPageNumber: currentItem.pageNumber,
    currentSentenceInPage: currentItem.sentenceIndex + 1,
    totalPages,
    isCompleted
  };
}
