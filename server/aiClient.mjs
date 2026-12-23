/**
 * Unified Multi-Provider World LLM Client & Educational AI Workflows
 * Supports Google Gemini, OpenAI, Anthropic Claude, DeepSeek, OpenRouter, and Custom OpenAI-compatible endpoints.
 */

import { AI_PROVIDERS, AUTO_PROVIDER_PRIORITY, resolveProviderSelection } from '../public/js/core/aiConfig.js';
import { generatePictureBook } from '../public/js/core/generator.js';
import { analyzePageVocabulary, inferTheme, parseBookContent } from '../public/js/core/parser.js';
import { getDefaultThreshold } from '../public/js/core/evaluator.js';

/**
 * Report which providers have server-side API keys configured (never returns key values).
 * @param {Record<string, string|undefined>} [env]
 */
export function getServerProviderStatus(env = process.env) {
  const status = {};
  for (const id of AUTO_PROVIDER_PRIORITY) {
    const meta = AI_PROVIDERS[id];
    status[id] = {
      id: meta.id,
      label: meta.label,
      configured: Boolean(meta.envKey && String(env[meta.envKey] || '').trim()),
      defaultModel: meta.defaultModel,
      models: [...meta.models]
    };
  }
  return status;
}

/**
 * Resolve effective provider, model, apiKey, and baseUrl from request BYOK headers/options or server env.
 * @param {{ provider?: string, model?: string, apiKey?: string, baseUrl?: string }} [requestOptions]
 * @param {Record<string, string|undefined>} [env]
 */
export function resolveEffectiveAIConfig(requestOptions = {}, env = process.env) {
  const requested = resolveProviderSelection(requestOptions.provider || 'auto', requestOptions.model || '');
  const reqKey = String(requestOptions.apiKey || '').trim();
  const reqBaseUrl = String(requestOptions.baseUrl || '').trim();

  let chosenProvider = requested.provider;

  if (chosenProvider === 'auto') {
    const preferred = String(env.DEFAULT_AI_PROVIDER || '').trim();
    if (preferred && AI_PROVIDERS[preferred] && env[AI_PROVIDERS[preferred].envKey]) {
      chosenProvider = preferred;
    } else {
      chosenProvider =
        AUTO_PROVIDER_PRIORITY.find((p) => Boolean(String(env[AI_PROVIDERS[p].envKey] || '').trim())) ||
        'gemini';
    }
  }

  const meta = AI_PROVIDERS[chosenProvider] || AI_PROVIDERS.gemini;
  const apiKey = reqKey || String(env[meta.envKey] || '').trim();

  const envModelKey = `${chosenProvider.toUpperCase()}_MODEL`;
  const model =
    String(requestOptions.model || '').trim() ||
    String(env[envModelKey] || '').trim() ||
    meta.defaultModel;

  let baseUrl = reqBaseUrl;
  if (!baseUrl) {
    if (chosenProvider === 'openai') baseUrl = env.OPENAI_BASE_URL || meta.defaultBaseUrl;
    else if (chosenProvider === 'deepseek') baseUrl = env.DEEPSEEK_BASE_URL || meta.defaultBaseUrl;
    else if (chosenProvider === 'openrouter') baseUrl = env.OPENROUTER_BASE_URL || meta.defaultBaseUrl;
    else if (chosenProvider === 'custom') baseUrl = env.CUSTOM_AI_BASE_URL || '';
  }

  return {
    provider: chosenProvider,
    model,
    apiKey,
    baseUrl: String(baseUrl || '').replace(/\/+$/, ''),
    source: reqKey ? 'byok' : apiKey ? 'server' : 'none'
  };
}

/**
 * Extract a JSON object from raw LLM output (handles markdown fences or surrounding prose).
 * @param {string} rawText
 */
export function extractJsonObject(rawText) {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) throw new Error('Empty LLM response');

  try {
    return JSON.parse(cleaned);
  } catch {
    // Strip markdown code blocks
    const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    // Extract outermost {...}
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Could not parse JSON from LLM response');
  }
}

/**
 * Low-level unified LLM invocation across Gemini, Anthropic, and OpenAI-compatible providers.
 */
export async function callLLM(
  { systemPrompt, userPrompt, expectJson = true, maxTokens = 1800, timeoutMs = 15000 },
  aiConfig,
  fetchImpl = fetch
) {
  if (!aiConfig?.apiKey) {
    throw Object.assign(new Error('未配置可用的大模型 API Key'), { code: 'NO_API_KEY' });
  }

  const { provider, model, apiKey, baseUrl } = aiConfig;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body = {
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature: 0.7
        }
      };
      if (systemPrompt) {
        body.systemInstruction = { parts: [{ text: systemPrompt }] };
      }
      if (expectJson) {
        body.generationConfig.responseMimeType = 'application/json';
      }

      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        signal: controller.signal,
        body: JSON.stringify(body)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Gemini HTTP ${resp.status}: ${errText.slice(0, 180)}`);
      }
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) throw new Error('Gemini returned empty text');
      return { text, provider, model };
    }

    if (provider === 'anthropic') {
      const resp = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01'
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          system: systemPrompt || undefined,
          messages: [{ role: 'user', content: userPrompt }]
        })
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Anthropic HTTP ${resp.status}: ${errText.slice(0, 180)}`);
      }
      const data = await resp.json();
      const text = (Array.isArray(data?.content) ? data.content : [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      if (!text) throw new Error('Anthropic returned empty text');
      return { text, provider, model };
    }

    // OpenAI / DeepSeek / OpenRouter / Custom OpenAI-compatible
    if (!baseUrl) {
      throw new Error(`Provider ${provider} requires a valid Base URL`);
    }
    const endpoint = `${baseUrl}/chat/completions`;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://storysprout.local';
      headers['X-Title'] = 'StorySprout Read-Aloud';
    }

    const payload = {
      model,
      max_tokens: maxTokens,
      temperature: 0.7,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt }
      ]
    };
    if (expectJson && provider !== 'custom') {
      payload.response_format = { type: 'json_object' };
    }

    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(payload)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`${provider} HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    }
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content || '';
    if (!text) throw new Error(`${provider} returned empty text`);
    return { text, provider, model };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 1. Test AI provider connectivity & model response.
 */
export async function testAIConnection(aiOptions = {}, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  if (!aiConfig.apiKey) {
    return {
      ok: false,
      provider: aiConfig.provider,
      model: aiConfig.model,
      latencyMs: 0,
      message: '未检测到 API Key，请在环境变量或弹窗中输入 API Key 后再测试。'
    };
  }

  const started = Date.now();
  try {
    const res = await callLLM(
      {
        systemPrompt: 'Reply strictly in JSON: {"ok": true, "greeting": "Hello!"}',
        userPrompt: 'Ping',
        expectJson: true,
        maxTokens: 60,
        timeoutMs: 10000
      },
      aiConfig,
      fetchImpl
    );
    const parsed = extractJsonObject(res.text);
    return {
      ok: Boolean(parsed),
      provider: res.provider,
      model: res.model,
      latencyMs: Date.now() - started,
      message: `连接成功！已接入 ${res.provider} (${res.model})`
    };
  } catch (err) {
    return {
      ok: false,
      provider: aiConfig.provider,
      model: aiConfig.model,
      latencyMs: Date.now() - started,
      message: `连接失败：${err.message}`
    };
  }
}

/**
 * 2. AI Picture Book Generation (with automatic local generator fallback).
 */
export async function generateStoryWithAI(
  { topic, ageGroup = '6-8', difficulty = 'intermediate', heroName = '', pageCount = 5 },
  aiOptions = {},
  deps = {}
) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  if (aiConfig.apiKey) {
    const systemPrompt =
      'You are an award-winning children\'s English picture book author. Always output valid JSON only (no markdown).';
    const userPrompt = [
      `Write an engaging English picture book for a student aged ${ageGroup}, difficulty "${difficulty}".`,
      `Topic: "${topic}".`,
      heroName ? `Main character name: "${heroName}".` : '',
      `Exactly ${pageCount} pages with a clear beginning, challenge, and warm ending.`,
      `Keep sentences natural, rhythmic, and suitable for read-aloud practice.`,
      `Return JSON with schema:`,
      `{"title":"English Title","pages":[{"pageNumber":1,"sceneTitle":"Short Scene","plotStage":"开端","sentences":[{"text":"English sentence.","chineseHint":"简明中文翻译。"}]}]}`
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const llmRes = await callLLM(
        { systemPrompt, userPrompt, expectJson: true, maxTokens: 2000, timeoutMs: 16000 },
        aiConfig,
        fetchImpl
      );
      const parsed = extractJsonObject(llmRes.text);
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        const theme = inferTheme(`${topic} ${parsed.title || ''}`);
        const moods = ['morning', 'curious', 'wonder', 'challenge', 'warm', 'joyful'];
        const times = ['morning', 'day', 'day', 'dusk', 'sunset', 'evening'];
        const pages = parsed.pages
          .map((p, idx) => {
            const sentences = (Array.isArray(p.sentences) ? p.sentences : [])
              .filter((s) => s && typeof s.text === 'string' && s.text.trim())
              .map((s, sIdx) => ({
                id: `llm-p${idx + 1}-s${sIdx + 1}`,
                text: s.text.trim(),
                chineseHint: String(s.chineseHint || '').trim()
              }));
            if (sentences.length === 0) return null;
            return {
              pageNumber: idx + 1,
              sceneTitle: String(p.sceneTitle || `Page ${idx + 1}`),
              plotStage: String(p.plotStage || '情节'),
              illustration: {
                theme,
                mood: moods[idx % moods.length],
                timeOfDay: times[idx % times.length],
                pageNumber: idx + 1
              },
              vocabDifficulty: analyzePageVocabulary(sentences),
              sentences
            };
          })
          .filter(Boolean);

        if (pages.length > 0) {
          const allSentences = pages.flatMap((p) => p.sentences);
          const book = {
            id: `generated-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: String(parsed.title || `${topic} Storybook`).trim(),
            topic,
            theme,
            ageGroup,
            difficulty,
            vocabLevel: analyzePageVocabulary(allSentences).level,
            targetThreshold: getDefaultThreshold(difficulty),
            source: 'generated',
            createdAt: new Date().toISOString(),
            pages
          };
          return {
            book,
            engine: 'llm',
            provider: llmRes.provider,
            model: llmRes.model
          };
        }
      }
    } catch {
      // Fall through cleanly to local calibrated generator
    }
  }

  const localBook = generatePictureBook({ topic, ageGroup, difficulty, heroName, pageCount });
  return {
    book: localBook,
    engine: 'local',
    provider: 'local',
    model: 'calibrated-template'
  };
}

function offlineCoachFallback({ targetSentence, missedWords = [], closeWords = [], accuracy = 0, accent = 'en-US' }) {
  const focusWords = [...missedWords, ...closeWords].slice(0, 3);
  const accentName = accent === 'en-GB' ? '英式发音 (UK)' : '美式发音 (US)';

  const wordTips = focusWords.map((w) => {
    const lower = String(w).toLowerCase();
    let phoneticTip = '注意把词尾辅音发清晰，不要吞音。';
    if (lower.includes('th')) phoneticTip = '包含 th 咬舌音，舌尖轻触上下齿之间轻轻送气。';
    else if (lower.startsWith('v') || lower.includes('v')) phoneticTip = '注意区分 /v/（上齿轻咬下唇振动声带）和 /w/。';
    else if (lower.includes('r') && accent === 'en-US') phoneticTip = '美式发音中 r 音需要卷舌，声音饱满连贯。';
    else if (lower.endsWith('e') && lower.length >= 4) phoneticTip = '词尾不发音的 e 常让前面的元音发字母本音。';
    return {
      word: w,
      phoneticTip,
      practiceTip: `先点击句中 "${w}" 单词跟读 2 遍，再放慢语速连读整句。`
    };
  });

  return {
    praise: accuracy >= 80 ? '节奏很棒，发音越来越自然了！' : '勇敢开口就是进步的开始，再试一次会更好！',
    summary:
      focusWords.length > 0
        ? `当前使用${accentName}规则辅导：建议重点打磨 ${focusWords.join('、')} 这几个单词的清晰度。`
        : `整句「${targetSentence}」已基本读准，注意保持句尾语调自然！`,
    wordTips,
    nextStep: '可以切换 0.75x 慢速听一遍示范，再跟着节奏朗读一遍。',
    engine: 'local',
    provider: 'local',
    model: 'phonics-rule'
  };
}

/**
 * 3. AI Pronunciation Coach.
 */
export async function coachPronunciationWithAI(
  { targetSentence, spokenTranscript = '', missedWords = [], closeWords = [], accuracy = 0, accent = 'en-US', ageGroup = '6-8' },
  aiOptions = {},
  deps = {}
) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  if (!aiConfig.apiKey) {
    return offlineCoachFallback({ targetSentence, missedWords, closeWords, accuracy, accent });
  }

  const systemPrompt =
    'You are a warm, encouraging English pronunciation coach for Chinese children. Output valid JSON only.';
  const userPrompt = [
    `Student age group: ${ageGroup}. Target accent: ${accent}.`,
    `Target sentence: "${targetSentence}"`,
    `Recognized speech: "${spokenTranscript}" (Accuracy: ${accuracy}%).`,
    `Missed words: ${JSON.stringify(missedWords)}. Close words: ${JSON.stringify(closeWords)}.`,
    `Give encouraging, kid-friendly Chinese coaching in JSON:`,
    `{"praise":"1 short encouraging sentence in Chinese","summary":"1-2 sentences analyzing what went well and what to improve","wordTips":[{"word":"word","phoneticTip":"mouth/tongue tip in Chinese","practiceTip":"short practice trick"}],"nextStep":"1 actionable tip"}`
  ].join('\n');

  try {
    const llmRes = await callLLM(
      { systemPrompt, userPrompt, expectJson: true, maxTokens: 700, timeoutMs: 12000 },
      aiConfig,
      fetchImpl
    );
    const parsed = extractJsonObject(llmRes.text);
    return {
      praise: String(parsed.praise || '读得很认真，继续保持！'),
      summary: String(parsed.summary || ''),
      wordTips: Array.isArray(parsed.wordTips) ? parsed.wordTips.slice(0, 4) : [],
      nextStep: String(parsed.nextStep || '听一遍示范后再跟着慢读一遍。'),
      engine: 'llm',
      provider: llmRes.provider,
      model: llmRes.model
    };
  } catch {
    return offlineCoachFallback({ targetSentence, missedWords, closeWords, accuracy, accent });
  }
}

function offlineExplainFallback({ sentence }) {
  const vocab = analyzePageVocabulary([{ text: sentence }]);
  return {
    translation: '（离线词汇模式）可结合绘本画面和句子中文提示理解整句含义。',
    keyWords: vocab.keyWords.map((kw) => ({
      word: kw.word,
      ipa: '',
      meaning: `${kw.tier} · 点击单词可听发音`,
      example: sentence
    })),
    grammarTip: `本句词汇难度为 ${vocab.level}，包含 ${vocab.uniqueWordCount} 个不同单词，注意连读与句末语气。`,
    engine: 'local',
    provider: 'local',
    model: 'vocab-analyzer'
  };
}

/**
 * 4. AI Sentence & Vocabulary Explainer.
 */
export async function explainSentenceWithAI(
  { sentence, ageGroup = '6-8', accent = 'en-US' },
  aiOptions = {},
  deps = {}
) {
  const cleanSentence = String(sentence || '').trim();
  if (!cleanSentence) {
    throw new Error('缺少需要讲解的英文句子。');
  }

  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  if (!aiConfig.apiKey) {
    return offlineExplainFallback({ sentence: cleanSentence });
  }

  const systemPrompt =
    'You are a friendly bilingual English picture book teacher for Chinese students. Return strict JSON only.';
  const userPrompt = [
    `Explain this English sentence for a ${ageGroup} year old student learning ${accent === 'en-GB' ? 'British' : 'American'} English:`,
    `"${cleanSentence}"`,
    `Return JSON:`,
    `{"translation":"自然准确的中文翻译","keyWords":[{"word":"word","ipa":"/ipa/","meaning":"中文释义","example":"Short kid-friendly example sentence."}],"grammarTip":"一句通俗易懂的句型/语法小贴士"}`
  ].join('\n');

  try {
    const llmRes = await callLLM(
      { systemPrompt, userPrompt, expectJson: true, maxTokens: 700, timeoutMs: 12000 },
      aiConfig,
      fetchImpl
    );
    const parsed = extractJsonObject(llmRes.text);
    return {
      translation: String(parsed.translation || ''),
      keyWords: Array.isArray(parsed.keyWords) ? parsed.keyWords.slice(0, 5) : [],
      grammarTip: String(parsed.grammarTip || ''),
      engine: 'llm',
      provider: llmRes.provider,
      model: llmRes.model
    };
  } catch {
    return offlineExplainFallback({ sentence: cleanSentence });
  }
}

/**
 * 5. AI Difficulty Adaptation & Bilingual Hint Enrichment for imported stories.
 */
export async function adaptStoryWithAI(
  { rawText, ageGroup = '6-8', difficulty = 'intermediate', title = '' },
  aiOptions = {},
  deps = {}
) {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('请先输入需要改编或解析的英文文本。');
  }

  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  if (aiConfig.apiKey) {
    const systemPrompt =
      'You adapt English stories into graded picture book pages for Chinese students. Output valid JSON only.';
    const userPrompt = [
      `Adapt the following story into 3-6 picture book pages suitable for age ${ageGroup}, difficulty "${difficulty}".`,
      title ? `Preferred title: "${title}".` : '',
      `Keep the original plot while adjusting sentence length and vocabulary to fit ${difficulty}, and provide natural Chinese hints for each sentence.`,
      `Source text:\n${text.slice(0, 4000)}`,
      `Return JSON schema:`,
      `{"title":"Title","pages":[{"pageNumber":1,"sceneTitle":"Scene","plotStage":"开端","sentences":[{"text":"Adapted sentence.","chineseHint":"中文提示。"}]}]}`
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const llmRes = await callLLM(
        { systemPrompt, userPrompt, expectJson: true, maxTokens: 2000, timeoutMs: 16000 },
        aiConfig,
        fetchImpl
      );
      const parsed = extractJsonObject(llmRes.text);
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        const book = parseBookContent(JSON.stringify(parsed), {
          format: 'json',
          title: title || parsed.title,
          ageGroup,
          difficulty
        });
        return { book, engine: 'llm', provider: llmRes.provider, model: llmRes.model };
      }
    } catch {
      // Fall back to deterministic parser
    }
  }

  const book = parseBookContent(text, { title, ageGroup, difficulty });
  return { book, engine: 'local', provider: 'local', model: 'rule-parser' };
}
