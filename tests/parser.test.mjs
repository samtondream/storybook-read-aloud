import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBookContent, splitIntoSentences, IMPORT_TEMPLATES } from '../public/js/core/parser.js';

test('splitIntoSentences preserves abbreviations and decimals', () => {
  const sents = splitIntoSentences('Mr. Fox ran 3.5 miles! Did Dr. Owl see him? Yes, at 8 a.m. he waved.');
  assert.deepEqual(sents, [
    'Mr. Fox ran 3.5 miles!',
    'Did Dr. Owl see him?',
    'Yes, at 8 a.m. he waved.'
  ]);
});

test('parseBookContent parses structured TXT with Chinese hints and metadata', () => {
  const book = parseBookContent(IMPORT_TEMPLATES.text);
  assert.equal(book.title, 'The Little Blue Boat');
  assert.equal(book.ageGroup, '6-8');
  assert.equal(book.difficulty, 'beginner');
  assert.equal(book.theme, 'ocean');
  assert.equal(book.pages.length, 3);
  assert.equal(book.pages[0].sentences.length, 2);
  assert.equal(book.pages[0].sentences[0].chineseHint, 'Sam 有一艘蓝色的小船。');
  assert.ok(book.pages[0].vocabDifficulty.level);
});

test('parseBookContent parses Markdown, JSON, and CSV templates', () => {
  const mdBook = parseBookContent(IMPORT_TEMPLATES.markdown, { filename: 'garden.md' });
  assert.equal(mdBook.title, "Lily's Garden Surprise");
  assert.equal(mdBook.ageGroup, '3-5');
  assert.equal(mdBook.pages.length, 2);

  const jsonBook = parseBookContent(IMPORT_TEMPLATES.json, { filename: 'fox.json' });
  assert.equal(jsonBook.title, 'Pip the Curious Fox');
  assert.equal(jsonBook.pages.length, 2);

  const csvBook = parseBookContent(IMPORT_TEMPLATES.csv, { filename: 'school.csv' });
  assert.equal(csvBook.pages.length, 2);
  assert.equal(csvBook.pages[0].sentences[0].text, "The school bell rings at eight o'clock.");
  assert.equal(csvBook.pages[0].sentences[0].chineseHint, '学校的铃声在八点响起。');
});

test('parseBookContent auto-paginates plain English prose and supports Chinese page markers', () => {
  const plain = 'A little duck swims in the pond. She finds a shiny pebble. Then she shares it with a frog. They dance under the warm sun.';
  const plainBook = parseBookContent(plain, { title: 'Pond Friends' });
  assert.equal(plainBook.title, 'Pond Friends');
  assert.equal(plainBook.pages.length, 2);
  assert.equal(plainBook.pages[0].sentences.length, 2);

  const zhMarked = `第1页\nLook at the red kite.\n第2页\nIt flies high in the sky.`;
  const zhBook = parseBookContent(zhMarked);
  assert.equal(zhBook.pages.length, 2);
  assert.equal(zhBook.pages[1].pageNumber, 2);
});

test('parseBookContent rejects empty or invalid JSON with helpful error', () => {
  assert.throws(() => parseBookContent('   '), /请先粘贴或上传绘本内容/);
  assert.throws(() => parseBookContent('{bad json', { format: 'json' }), /JSON 格式解析失败/);
});
