import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReading, normalizeText, getDefaultThreshold } from '../public/js/core/evaluator.js';

test('normalizeText expands contractions and number words and strips punctuation', () => {
  assert.deepEqual(normalizeText("I'm happy, don't you see 3 stars?"), [
    'i', 'am', 'happy', 'do', 'not', 'you', 'see', 'three', 'stars'
  ]);
});

test('evaluateReading passes exact match ignoring case and punctuation', () => {
  const res = evaluateReading('The warm sun shines in the blue sky!', 'the warm sun shines in the blue sky');
  assert.equal(res.accuracy, 100);
  assert.equal(res.passed, true);
  assert.equal(res.stars, 3);
  assert.equal(res.missedWords.length, 0);
});

test('evaluateReading handles contractions and homophones gracefully', () => {
  const res = evaluateReading("It's sunny to see the sea!", 'it is sunny too sea the see');
  assert.equal(res.accuracy, 100);
  assert.equal(res.passed, true);
});

test('evaluateReading aligns missing word without breaking remaining words', () => {
  const res = evaluateReading('Milo walks into the green garden.', 'Milo walks the green garden');
  assert.equal(res.passed, true);
  assert.ok(res.accuracy >= 80 && res.accuracy < 100);
  assert.deepEqual(res.missedWords, ['into']);
});

test('evaluateReading fails low accuracy and returns retry tips', () => {
  const res = evaluateReading('Luna looks through her silver telescope every night.', 'Luna');
  assert.equal(res.passed, false);
  assert.equal(res.stars, 0);
  assert.ok(res.accuracy < 30);
  assert.ok(res.tips.length > 0);
  assert.ok(res.missedWords.length >= 5);
});

test('evaluateReading handles empty speech gently', () => {
  const res = evaluateReading('Hello bird!', '   ');
  assert.equal(res.passed, false);
  assert.equal(res.accuracy, 0);
  assert.match(res.feedbackTitle, /还没有听到声音/);
});

test('difficulty adjusts default threshold', () => {
  assert.equal(getDefaultThreshold('beginner'), 70);
  assert.equal(getDefaultThreshold('intermediate'), 75);
  assert.equal(getDefaultThreshold('advanced'), 80);

  const borderline = evaluateReading('One two three four five six seven eight nine ten', 'one two three four five six seven', {
    difficulty: 'beginner'
  });
  assert.equal(borderline.accuracy, 70);
  assert.equal(borderline.passed, true);

  const strict = evaluateReading('One two three four five six seven eight nine ten', 'one two three four five six seven', {
    difficulty: 'advanced'
  });
  assert.equal(strict.passed, false);
});

test('evaluateReading accepts British and American spelling equivalents', () => {
  const res = evaluateReading('My favorite color in the center is gray.', 'My favourite colour in the centre is grey');
  assert.equal(res.accuracy, 100);
  assert.equal(res.passed, true);
});
