import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePictureBook } from '../public/js/core/generator.js';

test('generatePictureBook validates empty topic', () => {
  assert.throws(() => generatePictureBook({ topic: '   ' }), /请输入绘本主题/);
});

test('generatePictureBook generates calibrated stories across all age groups and difficulties', () => {
  const young = generatePictureBook({ topic: '花园蝴蝶', ageGroup: '3-5', difficulty: 'beginner' });
  const middle = generatePictureBook({ topic: '太空探索', ageGroup: '6-8', difficulty: 'intermediate', heroName: 'Sam' });
  const older = generatePictureBook({ topic: 'forest mystery', ageGroup: '9-12', difficulty: 'advanced' });

  assert.equal(young.ageGroup, '3-5');
  assert.equal(young.pages.length, 5);
  assert.equal(young.theme, 'garden');

  assert.equal(middle.ageGroup, '6-8');
  assert.equal(middle.theme, 'space');
  assert.ok(middle.title.includes('Sam'));
  assert.equal(middle.pages.length, 6);

  assert.equal(older.ageGroup, '9-12');
  assert.equal(older.difficulty, 'advanced');
  assert.equal(older.theme, 'forest');

  // Verify older/advanced sentences are noticeably richer/longer on average than 3-5 beginner
  const avgWords = (book) => {
    const all = book.pages.flatMap((p) => p.sentences.map((s) => s.text.split(/\s+/).length));
    return all.reduce((a, b) => a + b, 0) / all.length;
  };
  assert.ok(avgWords(older) > avgWords(young));

  // Verify every page has pageNumber, plotStage, vocabDifficulty, and non-empty sentences
  for (const book of [young, middle, older]) {
    book.pages.forEach((p, idx) => {
      assert.equal(p.pageNumber, idx + 1);
      assert.ok(p.plotStage);
      assert.ok(p.vocabDifficulty?.level);
      assert.ok(Array.isArray(p.sentences) && p.sentences.length > 0);
    });
  }
});

test('generatePictureBook handles arbitrary custom topics cleanly', () => {
  const custom = generatePictureBook({
    topic: 'Paper Airplane',
    ageGroup: '6-8',
    difficulty: 'intermediate',
    pageCount: 4
  });

  assert.equal(custom.pages.length, 4);
  assert.ok(custom.title.toLowerCase().includes('paper airplane'));
  assert.ok(custom.pages.some((p) => p.sentences.some((s) => s.text.toLowerCase().includes('paper airplane'))));
});
