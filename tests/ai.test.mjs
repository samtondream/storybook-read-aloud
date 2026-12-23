import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { parseEnvText } from '../server/envLoader.mjs';
import {
  getServerProviderStatus,
  resolveEffectiveAIConfig,
  extractJsonObject,
  testAIConnection,
  generateStoryWithAI,
  coachPronunciationWithAI,
  explainSentenceWithAI,
  adaptStoryWithAI
} from '../server/aiClient.mjs';
import { createRequestHandler } from '../server.mjs';

async function invoke(handler, { method = 'GET', url = '/', headers = {}, body = null }) {
  const req = new PassThrough();
  req.method = method;
  req.url = url;
  req.headers = headers;

  const chunks = [];
  let statusCode = 200;
  const resHeaders = {};

  const res = {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
    },
    end(data) {
      if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
    }
  };

  const pending = handler(req, res);
  if (body !== null) req.end(typeof body === 'string' ? body : JSON.stringify(body));
  else req.end();
  await pending;

  return { statusCode, headers: resHeaders, text: Buffer.concat(chunks).toString('utf-8') };
}

test('parseEnvText parses quoted values, ignores comments, and preserves keys', () => {
  const parsed = parseEnvText(`
    # comment
    GEMINI_API_KEY="gem-123"
    export DEEPSEEK_API_KEY='ds-456'
    PORT=4000
  `);
  assert.equal(parsed.GEMINI_API_KEY, 'gem-123');
  assert.equal(parsed.DEEPSEEK_API_KEY, 'ds-456');
  assert.equal(parsed.PORT, '4000');
});

test('resolveEffectiveAIConfig supports auto priority and BYOK override without leaking keys', () => {
  const env = { OPENAI_API_KEY: 'sk-server', DEEPSEEK_API_KEY: 'ds-server' };
  const status = getServerProviderStatus(env);
  assert.equal(status.openai.configured, true);
  assert.equal(status.gemini.configured, false);

  const autoCfg = resolveEffectiveAIConfig({ provider: 'auto' }, env);
  assert.equal(autoCfg.provider, 'openai');
  assert.equal(autoCfg.source, 'server');

  const byokCfg = resolveEffectiveAIConfig(
    { provider: 'anthropic', model: 'claude-sonnet-4-20250514', apiKey: 'ant-user' },
    env
  );
  assert.equal(byokCfg.provider, 'anthropic');
  assert.equal(byokCfg.apiKey, 'ant-user');
  assert.equal(byokCfg.source, 'byok');
});

test('extractJsonObject handles fenced JSON and surrounding prose', () => {
  const obj = extractJsonObject('Here is your story:\n```json\n{"title":"Moon","pages":[]}\n```');
  assert.equal(obj.title, 'Moon');
});

test('multi-provider callLLM works for Gemini, Anthropic, and DeepSeek/OpenAI mocks', async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    if (url.includes('generativelanguage.googleapis.com')) {
      assert.equal(init.headers['x-goog-api-key'], 'gem-key');
      assert.ok(!url.includes('gem-key'));
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: 'Starry Night',
                      pages: [{ pageNumber: 1, sceneTitle: 'Sky', plotStage: '开端', sentences: [{ text: 'Look at the bright moon.', chineseHint: '看那轮明月。' }] }]
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (url.includes('api.anthropic.com')) {
      assert.equal(init.headers['x-api-key'], 'ant-key');
      return new Response(
        JSON.stringify({
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                translation: '看那轮明月。',
                keyWords: [{ word: 'bright', ipa: '/braɪt/', meaning: '明亮的', example: 'The sun is bright.' }],
                grammarTip: 'Look at 表示看某物。'
              })
            }
          ]
        }),
        { status: 200 }
      );
    }
    if (url.includes('api.deepseek.com')) {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  praise: '读得很棒！',
                  summary: '注意 bright 中的 r 发音。',
                  wordTips: [{ word: 'bright', phoneticTip: '注意 br 连读', practiceTip: '慢读两遍' }],
                  nextStep: '再试一遍整句'
                })
              }
            }
          ]
        }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const genRes = await generateStoryWithAI(
    { topic: 'moon', ageGroup: '6-8', difficulty: 'beginner', pageCount: 1 },
    { provider: 'gemini', apiKey: 'gem-key' },
    { fetchImpl: mockFetch, env: {} }
  );
  assert.equal(genRes.engine, 'llm');
  assert.equal(genRes.provider, 'gemini');
  assert.equal(genRes.book.title, 'Starry Night');

  const explainRes = await explainSentenceWithAI(
    { sentence: 'Look at the bright moon.', ageGroup: '6-8', accent: 'en-US' },
    { provider: 'anthropic', apiKey: 'ant-key' },
    { fetchImpl: mockFetch, env: {} }
  );
  assert.equal(explainRes.engine, 'llm');
  assert.equal(explainRes.provider, 'anthropic');
  assert.equal(explainRes.keyWords[0].word, 'bright');

  const coachRes = await coachPronunciationWithAI(
    { targetSentence: 'Look at the bright moon.', spokenTranscript: 'Look at the bite moon', missedWords: ['bright'], accuracy: 80 },
    { provider: 'deepseek', apiKey: 'ds-key' },
    { fetchImpl: mockFetch, env: {} }
  );
  assert.equal(coachRes.engine, 'llm');
  assert.equal(coachRes.provider, 'deepseek');
  assert.equal(coachRes.wordTips[0].word, 'bright');
  assert.equal(calls.length, 3);
});

test('AI workflows fall back cleanly offline and server routes enforce passcode and rate limit', async () => {
  // Offline fallbacks without API key
  const offlineCoach = await coachPronunciationWithAI(
    { targetSentence: 'They see three flowers.', missedWords: ['three'], accuracy: 65, accent: 'en-US' },
    {},
    { env: {} }
  );
  assert.equal(offlineCoach.engine, 'local');
  assert.equal(offlineCoach.wordTips[0].word, 'three');

  const offlineExplain = await explainSentenceWithAI({ sentence: 'Milo walks into the green garden.' }, {}, { env: {} });
  assert.equal(offlineExplain.engine, 'local');

  const offlineAdapt = await adaptStoryWithAI({ rawText: 'Page 1\nMilo sees a bird.' }, {}, { env: {} });
  assert.equal(offlineAdapt.engine, 'local');
  assert.equal(offlineAdapt.book.pages.length, 1);

  const testNoKey = await testAIConnection({}, { env: {} });
  assert.equal(testNoKey.ok, false);

  // Server passcode & rate limit
  const handler = createRequestHandler({
    env: { APP_ACCESS_CODE: 'friend2026', GEMINI_API_KEY: 'secret-key' },
    rateLimitPerMin: 2,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }]
        }),
        { status: 200 }
      )
  });

  const unauth = await invoke(handler, { method: 'POST', url: '/api/ai/test', body: {} });
  assert.equal(unauth.statusCode, 401);

  const auth1 = await invoke(handler, {
    method: 'POST',
    url: '/api/ai/test',
    headers: { 'x-access-code': 'friend2026' },
    body: {}
  });
  assert.equal(auth1.statusCode, 200);
  assert.equal(JSON.parse(auth1.text).ok, true);

  const auth2 = await invoke(handler, {
    method: 'POST',
    url: '/api/ai/explain',
    headers: { 'x-access-code': 'friend2026' },
    body: { sentence: 'Hello world.' }
  });
  assert.equal(auth2.statusCode, 200);

  // 3rd AI call within 1 minute hits rate limit
  const rateLimited = await invoke(handler, {
    method: 'POST',
    url: '/api/ai/test',
    headers: { 'x-access-code': 'friend2026' },
    body: {}
  });
  assert.equal(rateLimited.statusCode, 429);

  // /api/server-info never leaks secret API keys
  const infoRes = await invoke(handler, { url: '/api/server-info' });
  assert.equal(infoRes.statusCode, 200);
  assert.ok(!infoRes.text.includes('secret-key'));
  const info = JSON.parse(infoRes.text);
  assert.equal(info.passcodeRequired, true);
  assert.equal(info.providers.find((p) => p.id === 'gemini').configured, true);
});
