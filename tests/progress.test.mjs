import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenBookSentences,
  createInitialProgress,
  canAccessSentence,
  canAccessPage,
  canAdvanceFromCurrent,
  recordReadingAttempt,
  goToSentence,
  advanceSentence,
  getProgressStats
} from '../public/js/core/progress.js';

const mockBook = {
  id: 'book-1',
  pages: [
    {
      pageNumber: 1,
      sentences: [
        { id: 's1', text: 'One.' },
        { id: 's2', text: 'Two.' }
      ]
    },
    {
      pageNumber: 2,
      sentences: [
        { id: 's3', text: 'Three.' }
      ]
    }
  ]
};

test('initial progress locks all sentences after index 0', () => {
  const flat = flattenBookSentences(mockBook);
  assert.equal(flat.length, 3);

  const progress = createInitialProgress(mockBook);
  assert.equal(canAccessSentence(progress, 0), true);
  assert.equal(canAccessSentence(progress, 1), false);
  assert.equal(canAccessPage(progress, mockBook, 0), true);
  assert.equal(canAccessPage(progress, mockBook, 1), false);
  assert.equal(canAdvanceFromCurrent(progress, mockBook), false);

  const jumpRes = goToSentence(progress, mockBook, 1);
  assert.equal(jumpRes.blocked, true);

  const advRes = advanceSentence(progress, mockBook);
  assert.equal(advRes.blocked, true);
});

test('failed reading attempt keeps next sentence locked and tracks retries', () => {
  let progress = createInitialProgress(mockBook);
  const failRes = recordReadingAttempt(progress, mockBook, 0, {
    passed: false,
    accuracy: 40,
    stars: 0,
    spokenTranscript: 'wrong',
    wordResults: []
  });

  progress = failRes.progress;
  assert.equal(failRes.newlyUnlocked, false);
  assert.equal(progress.unlockedIndex, 0);
  assert.equal(progress.attempts[0].count, 1);
  assert.equal(progress.attempts[0].passed, false);
  assert.equal(canAdvanceFromCurrent(progress, mockBook), false);
});

test('passing sentences sequentially unlocks next sentence, next page, and completes book', () => {
  let progress = createInitialProgress(mockBook);

  // Pass sentence 0 -> unlocks sentence 1
  const r0 = recordReadingAttempt(progress, mockBook, 0, {
    passed: true,
    accuracy: 95,
    stars: 3,
    spokenTranscript: 'one',
    wordResults: []
  });
  progress = r0.progress;
  assert.equal(r0.newlyUnlocked, true);
  assert.equal(progress.unlockedIndex, 1);
  assert.equal(canAdvanceFromCurrent(progress, mockBook), true);

  // Advance to sentence 1
  progress = advanceSentence(progress, mockBook).progress;
  assert.equal(progress.currentIndex, 1);

  // Pass sentence 1 -> unlocks sentence 2 on page 2
  const r1 = recordReadingAttempt(progress, mockBook, 1, {
    passed: true,
    accuracy: 80,
    stars: 2,
    spokenTranscript: 'two',
    wordResults: []
  });
  progress = r1.progress;
  assert.equal(canAccessPage(progress, mockBook, 1), true);

  progress = advanceSentence(progress, mockBook).progress;
  assert.equal(progress.currentIndex, 2);

  // Pass final sentence 2 -> completes book
  const r2 = recordReadingAttempt(progress, mockBook, 2, {
    passed: true,
    accuracy: 100,
    stars: 3,
    spokenTranscript: 'three',
    wordResults: []
  });
  progress = r2.progress;
  assert.equal(r2.bookJustCompleted, true);
  assert.ok(progress.completedAt);

  const stats = getProgressStats(progress, mockBook);
  assert.equal(stats.passedCount, 3);
  assert.equal(stats.totalSentences, 3);
  assert.equal(stats.percent, 100);
  assert.equal(stats.totalStars, 8);
  assert.equal(stats.isCompleted, true);
});
