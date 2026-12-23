import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadDotEnv } from './server/envLoader.mjs';
import {
  getServerProviderStatus,
  testAIConnection,
  generateStoryWithAI,
  coachPronunciationWithAI,
  explainSentenceWithAI,
  adaptStoryWithAI
} from './server/aiClient.mjs';
import { saveSharedBook, loadSharedBook } from './server/shareStore.mjs';
import { readGeneratedAsset } from './server/assetStore.mjs';
import { designCharacterFromPhoto, createPhotoStorybook } from './server/photoStudio.mjs';
import {
  resolveElevenLabsModel,
  synthesizeWithElevenLabs,
  testElevenLabsConnection
} from './server/elevenLabsTts.mjs';
import {
  ACCENTS,
  ELEVENLABS_MODELS,
  EXPRESSIVE_TONES,
  resolveVoiceProfile,
  buildExpressiveText,
  formatEdgeRate,
  listVoiceCatalog
} from './public/js/core/ttsConfig.js';
import { listProviderMetadata } from './public/js/core/aiConfig.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEFAULT_TTS_CACHE_DIR = path.join(__dirname, '.cache', 'tts');
const DEFAULT_SHARE_DIR = path.join(__dirname, '.data', 'shares');
const DEFAULT_ASSET_DIR = path.join(__dirname, '.data', 'assets');
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_PHOTO_BODY_BYTES = 6 * 1024 * 1024;
const MAX_TTS_TEXT_LENGTH = 500;
const MAX_BILINGUAL_TTS_LENGTH = 800;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon'
};

function apiCorsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-AI-Provider, X-AI-Model, X-AI-Key, X-AI-Base-URL, X-Access-Code, X-ElevenLabs-Key, X-TTS-Engine, X-ElevenLabs-Model, X-ElevenLabs-Voice-ID',
    'Access-Control-Expose-Headers': 'X-TTS-Engine, X-TTS-Voice, X-TTS-Model'
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...apiCorsHeaders(),
    ...extraHeaders
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];

    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('请求体不是有效的 JSON 格式'), { statusCode: 400 }));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

/**
 * Default 4-tier authentic speech synthesis:
 * 1) ElevenLabs V4 / V4 Turbo / V3 (when ELEVENLABS_API_KEY or X-ElevenLabs-Key is provided and engine != 'edge')
 * 2) Optional OpenAI TTS (when OPENAI_API_KEY is configured and engine != 'edge')
 * 3) Primary Microsoft Edge Neural voices (`python3 -m edge_tts`, clean untagged text)
 * 4) Offline macOS `say` + `ffmpeg` MP3 fallback (clean untagged text)
 */
export async function defaultSynthesizeAudio({
  text,
  expressiveText = '',
  voiceProfile,
  customVoiceId = '',
  ttsEngine = 'auto',
  modelId = '',
  elevenLabsApiKey = '',
  edgeRate,
  numericRate,
  mp3Path,
  env = process.env,
  fetchImpl = fetch
}) {
  const safeText = text.startsWith('-') ? ` ${text}` : text;
  const preferredEngine = String(ttsEngine || 'auto').toLowerCase();

  // Tier 1: ElevenLabs V4 expressive TTS
  const elKey = String(elevenLabsApiKey || env.ELEVENLABS_API_KEY || '').trim();
  if (elKey && preferredEngine !== 'edge') {
    try {
      return await synthesizeWithElevenLabs(
        {
          text,
          expressiveText: expressiveText || text,
          voiceProfile,
          customVoiceId,
          modelId: modelId || env.ELEVENLABS_MODEL,
          numericRate,
          apiKey: elKey,
          mp3Path
        },
        fetchImpl
      );
    } catch {
      // fall through gracefully to next tier
    }
  }

  // Tier 2: Optional OpenAI TTS
  const openaiKey = env.OPENAI_API_KEY;
  if (openaiKey && preferredEngine !== 'edge') {
    try {
      const openaiVoice = voiceProfile.style === 'male' ? 'onyx' : voiceProfile.accent === 'en-GB' ? 'fable' : 'nova';
      const resp = await fetchImpl('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model: env.OPENAI_TTS_MODEL || 'tts-1',
          voice: openaiVoice,
          input: text,
          speed: numericRate
        })
      });
      if (resp.ok) {
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 0) {
          await fs.writeFile(mp3Path, buf);
          return { engine: 'openai-tts', voiceId: openaiVoice, modelId: env.OPENAI_TTS_MODEL || 'tts-1' };
        }
      }
    } catch {
      // fall through to Edge Neural
    }
  }

  // Tier 3: Edge Neural TTS (always uses clean untagged text)
  try {
    await execFileAsync(
      'python3',
      [
        '-m',
        'edge_tts',
        '--voice',
        voiceProfile.id,
        `--rate=${edgeRate}`,
        `--text=${safeText}`,
        '--write-media',
        mp3Path
      ],
      { timeout: 12000 }
    );
    const stat = await fs.stat(mp3Path);
    if (stat.size > 0) {
      return { engine: 'edge-neural', voiceId: voiceProfile.id, modelId: 'edge-neural' };
    }
  } catch {
    // fall through to offline macOS fallback
  }

  // Tier 4: Offline macOS `say` + `ffmpeg` fallback
  if (process.platform === 'darwin') {
    const aiffPath = `${mp3Path}.aiff`;
    const wpm = Math.max(115, Math.min(230, Math.round(175 * numericRate)));
    try {
      await execFileAsync(
        'say',
        ['-v', voiceProfile.macFallbackVoice, '-r', String(wpm), '-o', aiffPath, '--', text],
        { timeout: 10000 }
      );
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', aiffPath, '-codec:a', 'libmp3lame', '-qscale:a', '4', mp3Path],
        { timeout: 10000 }
      );
      const stat = await fs.stat(mp3Path);
      if (stat.size > 0) {
        return { engine: 'macos-say', voiceId: voiceProfile.macFallbackVoice, modelId: 'macos-say' };
      }
    } finally {
      await fs.unlink(aiffPath).catch(() => {});
    }
  }

  throw Object.assign(new Error('语音合成服务暂不可用，请使用本地系统语音。'), { statusCode: 503 });
}

function getLanIPv4Addresses() {
  try {
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const items of Object.values(interfaces)) {
      for (const item of items || []) {
        if (item.family === 'IPv4' && !item.internal) {
          addresses.push(item.address);
        }
      }
    }
    return [...new Set(addresses)];
  } catch {
    return [];
  }
}

async function serveStatic(reqPath, res) {
  const cleanUrlPath = decodeURIComponent(reqPath.split('?')[0]);
  const relativePath = cleanUrlPath === '/' ? 'index.html' : cleanUrlPath.replace(/^\/+/, '');
  const resolved = path.resolve(PUBLIC_DIR, relativePath);

  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not Found' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(resolved);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendJson(res, 404, { error: 'Not Found' });
      return;
    }
    sendJson(res, 500, { error: 'Internal Server Error' });
  }
}

function readAIOptionsFromHeaders(req, body = {}) {
  const hdrs = req.headers || {};
  return {
    provider: hdrs['x-ai-provider'] || body.aiProvider || 'auto',
    model: hdrs['x-ai-model'] || body.aiModel || '',
    apiKey: hdrs['x-ai-key'] || '',
    baseUrl: hdrs['x-ai-base-url'] || ''
  };
}

function createRateLimiter(limitPerMin) {
  const hits = new Map();
  return function checkLimit(ip) {
    const now = Date.now();
    const windowStart = now - 60_000;
    const recent = (hits.get(ip) || []).filter((ts) => ts > windowStart);
    if (recent.length >= limitPerMin) {
      hits.set(ip, recent);
      return false;
    }
    recent.push(now);
    hits.set(ip, recent);
    return true;
  };
}

/**
 * Create a request handler with optional injected dependencies for testing.
 */
export function createRequestHandler(deps = {}) {
  const synthesizeAudio = deps.synthesizeAudio || defaultSynthesizeAudio;
  const cacheDir = deps.cacheDir || DEFAULT_TTS_CACHE_DIR;
  const shareDir = deps.shareDir || DEFAULT_SHARE_DIR;
  const assetDir = deps.assetDir || DEFAULT_ASSET_DIR;
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const rateLimitPerMin = Number(deps.rateLimitPerMin ?? env.AI_RATE_LIMIT_PER_MIN) || 30;
  const checkAiRateLimit = createRateLimiter(rateLimitPerMin);

  function verifyAccessCode(req, parsedUrl) {
    const required = String(env.APP_ACCESS_CODE || '').trim();
    if (!required) return true;
    const hdrs = req.headers || {};
    const provided = String(
      hdrs['x-access-code'] || parsedUrl.searchParams.get('code') || ''
    ).trim();
    return provided === required;
  }

  return async function requestHandler(req, res) {
    const method = req.method || 'GET';
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const pathname = parsedUrl.pathname;
    const reqHeaders = req.headers || {};
    const clientIp = String(reqHeaders['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();

    if (method === 'OPTIONS' && pathname.startsWith('/api/')) {
      res.writeHead(204, apiCorsHeaders());
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/api/health') {
      const providers = getServerProviderStatus(env);
      const llmEnabled = Object.values(providers).some((p) => p.configured);
      sendJson(res, 200, { ok: true, llmEnabled, ttsSupported: true });
      return;
    }

    if (method === 'GET' && pathname === '/api/server-info') {
      const port = Number(env.PORT) || 3456;
      const lanUrls = getLanIPv4Addresses().map((ip) => `http://${ip}:${port}`);
      const providers = getServerProviderStatus(env);
      sendJson(res, 200, {
        port,
        lanUrls,
        publicUrl: String(env.PUBLIC_BASE_URL || '').trim() || null,
        passcodeRequired: Boolean(String(env.APP_ACCESS_CODE || '').trim()),
        defaultProvider: String(env.DEFAULT_AI_PROVIDER || 'auto'),
        elevenLabsConfigured: Boolean(String(env.ELEVENLABS_API_KEY || '').trim()),
        elevenLabsDefaultModel: String(env.ELEVENLABS_MODEL || 'eleven_v4'),
        elevenLabsModels: Object.values(ELEVENLABS_MODELS),
        expressiveTones: Object.values(EXPRESSIVE_TONES),
        providers: listProviderMetadata().map((meta) => ({
          ...meta,
          configured: Boolean(providers[meta.id]?.configured)
        }))
      });
      return;
    }

    if (method === 'GET' && pathname === '/api/voices') {
      sendJson(res, 200, {
        accents: Object.values(ACCENTS),
        voices: listVoiceCatalog(),
        elevenLabsConfigured: Boolean(String(env.ELEVENLABS_API_KEY || '').trim()),
        elevenLabsModels: Object.values(ELEVENLABS_MODELS),
        expressiveTones: Object.values(EXPRESSIVE_TONES),
        neuralAvailable: true
      });
      return;
    }

    // Generated cartoon avatar & storybook illustration assets
    if (method === 'GET' && pathname.startsWith('/assets/')) {
      const filename = pathname.slice('/assets/'.length);
      try {
        const asset = await readGeneratedAsset(filename, assetDir);
        if (!asset) {
          sendJson(res, 404, { error: 'Not Found' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': asset.contentType,
          'Content-Length': String(asset.buffer.length),
          'Cache-Control': 'public, max-age=604800',
          ...apiCorsHeaders()
        });
        res.end(asset.buffer);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
      }
      return;
    }

    // Shared books retrieval (public by short code)
    if (method === 'GET' && pathname.startsWith('/api/share/')) {
      const code = pathname.slice('/api/share/'.length);
      try {
        const book = await loadSharedBook(code, shareDir);
        if (!book) {
          sendJson(res, 404, { error: '未找到该分享绘本或链接已失效' });
          return;
        }
        sendJson(res, 200, { book });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message });
      }
      return;
    }

    // Protected write/AI/TTS routes when APP_ACCESS_CODE is set
    const isProtected =
      pathname === '/api/share' ||
      pathname === '/api/tts' ||
      pathname === '/api/tts/test-elevenlabs' ||
      pathname === '/api/generate-book' ||
      pathname.startsWith('/api/ai/');

    if (isProtected && !verifyAccessCode(req, parsedUrl)) {
      sendJson(res, 401, {
        error: '该应用已开启好友口令保护，请在 AI/口令设置中填写正确的访问口令。',
        codeRequired: true
      });
      return;
    }

    if (method === 'POST' && pathname === '/api/tts/test-elevenlabs') {
      try {
        const body = await readJsonBody(req);
        const key = String(reqHeaders['x-elevenlabs-key'] || body.apiKey || env.ELEVENLABS_API_KEY || '').trim();
        const result = await testElevenLabsConnection({ apiKey: key }, fetchImpl);
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, message: err.message });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/share') {
      try {
        const body = await readJsonBody(req);
        const saved = await saveSharedBook(body.book || body, shareDir);
        sendJson(res, 200, {
          ...saved,
          sharePath: `/?share=${saved.code}`
        });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || '分享失败' });
      }
      return;
    }

    if ((method === 'POST' || method === 'GET') && pathname === '/api/tts') {
      try {
        const params =
          method === 'POST'
            ? await readJsonBody(req)
            : {
                text: parsedUrl.searchParams.get('text') || '',
                accent: parsedUrl.searchParams.get('accent') || 'en-US',
                style: parsedUrl.searchParams.get('style') || 'story',
                rate: parsedUrl.searchParams.get('rate') || '1.0',
                ttsEngine: parsedUrl.searchParams.get('ttsEngine') || 'auto',
                modelId: parsedUrl.searchParams.get('modelId') || '',
                tone: parsedUrl.searchParams.get('tone') || 'neutral',
                plotStage: parsedUrl.searchParams.get('plotStage') || '',
                isSingleWord: parsedUrl.searchParams.get('isSingleWord') === '1',
                isBilingual: parsedUrl.searchParams.get('isBilingual') === '1',
                customVoiceId: parsedUrl.searchParams.get('customVoiceId') || ''
              };

        const text = String(params.text || '').replace(/\s+/g, ' ').trim();
        const isBilingual = Boolean(params.isBilingual);
        const maxLen = isBilingual ? MAX_BILINGUAL_TTS_LENGTH : MAX_TTS_TEXT_LENGTH;
        if (!text) {
          sendJson(res, 400, { error: '请输入需要朗读的英文文本 (text)。' });
          return;
        }
        if (text.length > maxLen) {
          sendJson(res, 400, { error: `朗读文本长度不能超过 ${maxLen} 个字符。` });
          return;
        }

        const voiceProfile = resolveVoiceProfile(params.accent, params.style);
        const rawRate = Number(params.rate);
        const numericRate = Number.isFinite(rawRate) ? Math.max(0.65, Math.min(1.25, rawRate)) : 1.0;
        const edgeRate = formatEdgeRate(numericRate);

        const ttsEngine = String(reqHeaders['x-tts-engine'] || params.ttsEngine || 'auto').toLowerCase();
        const elevenLabsApiKey = String(reqHeaders['x-elevenlabs-key'] || env.ELEVENLABS_API_KEY || '').trim();
        const customVoiceId = String(reqHeaders['x-elevenlabs-voice-id'] || params.customVoiceId || '').trim();
        const requestedModel = String(reqHeaders['x-elevenlabs-model'] || params.modelId || env.ELEVENLABS_MODEL || '').trim();
        const isSingleWord = Boolean(params.isSingleWord);
        const resolvedModel = resolveElevenLabsModel(requestedModel, isSingleWord);
        const tone = String(params.tone || 'auto');
        const plotStage = String(params.plotStage || '');
        const willTryElevenLabs = Boolean(elevenLabsApiKey && ttsEngine !== 'edge');
        const expressiveText = willTryElevenLabs
          ? buildExpressiveText(text, { tone, plotStage, isSingleWord })
          : text;

        const cacheKeyParts = [
          willTryElevenLabs ? 'el' : 'std',
          willTryElevenLabs ? (customVoiceId || voiceProfile.elevenLabsVoiceId) : voiceProfile.id,
          willTryElevenLabs ? resolvedModel : 'default',
          edgeRate,
          willTryElevenLabs ? expressiveText : text
        ];

        const hash = crypto
          .createHash('sha256')
          .update(cacheKeyParts.join('|'))
          .digest('hex');

        await fs.mkdir(cacheDir, { recursive: true });
        const mp3Path = path.join(cacheDir, `${hash}.mp3`);

        let engine = 'cache';
        let voiceId = willTryElevenLabs ? (customVoiceId || voiceProfile.elevenLabsVoiceId) : voiceProfile.id;
        let modelOut = willTryElevenLabs ? resolvedModel : 'default';

        try {
          const existing = await fs.stat(mp3Path);
          if (existing.size === 0) throw new Error('empty');
        } catch {
          const synthResult = await synthesizeAudio({
            text,
            expressiveText,
            voiceProfile,
            customVoiceId,
            ttsEngine,
            modelId: resolvedModel,
            elevenLabsApiKey,
            edgeRate,
            numericRate,
            mp3Path,
            env,
            fetchImpl
          });
          engine = synthResult?.engine || 'edge-neural';
          voiceId = synthResult?.voiceId || voiceId;
          modelOut = synthResult?.modelId || modelOut;
        }

        const audioBuf = await fs.readFile(mp3Path);
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(audioBuf.length),
          'Cache-Control': 'public, max-age=86400',
          'X-TTS-Engine': engine,
          'X-TTS-Voice': voiceId,
          'X-TTS-Model': modelOut,
          ...apiCorsHeaders()
        });
        res.end(audioBuf);
      } catch (err) {
        sendJson(res, err.statusCode || 500, { error: err.message || '语音合成失败' });
      }
      return;
    }

    // Rate-limit AI routes
    if ((pathname === '/api/generate-book' || pathname.startsWith('/api/ai/')) && !checkAiRateLimit(clientIp)) {
      sendJson(res, 429, { error: 'AI 请求过于频繁，请稍候 1 分钟后再试。' });
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/test') {
      try {
        const body = await readJsonBody(req);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await testAIConnection(aiOptions, { env, fetchImpl });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { ok: false, message: err.message });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/coach') {
      try {
        const body = await readJsonBody(req);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await coachPronunciationWithAI(body, aiOptions, { env, fetchImpl });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'AI 教练点评失败' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/explain') {
      try {
        const body = await readJsonBody(req);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await explainSentenceWithAI(body, aiOptions, { env, fetchImpl });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'AI 句子讲解失败' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/adapt') {
      try {
        const body = await readJsonBody(req);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await adaptStoryWithAI(body, aiOptions, { env, fetchImpl });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'AI 绘本改编失败' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/design-character') {
      try {
        const body = await readJsonBody(req, MAX_PHOTO_BODY_BYTES);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await designCharacterFromPhoto(body, aiOptions, { env, fetchImpl, assetDir });
        const { avatarImageData: _internal, ...publicResult } = result;
        sendJson(res, 200, publicResult);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || '卡通形象设计失败' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/ai/photo-storybook') {
      try {
        const body = await readJsonBody(req, MAX_PHOTO_BODY_BYTES);
        const aiOptions = readAIOptionsFromHeaders(req, body);
        const result = await createPhotoStorybook(body, aiOptions, { env, fetchImpl, assetDir });
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || '照片定制绘本生成失败' });
      }
      return;
    }

    if (method === 'POST' && pathname === '/api/generate-book') {
      try {
        const body = await readJsonBody(req);
        const topic = String(body.topic || '').trim();
        if (!topic) {
          sendJson(res, 400, { error: '请输入绘本主题 (topic)。' });
          return;
        }

        const ageGroup = ['3-5', '6-8', '9-12'].includes(body.ageGroup) ? body.ageGroup : '6-8';
        const difficulty = ['beginner', 'intermediate', 'advanced'].includes(body.difficulty)
          ? body.difficulty
          : 'intermediate';
        const heroName = typeof body.heroName === 'string' ? body.heroName : '';
        const pageCount = Number(body.pageCount) || 5;
        const aiOptions = readAIOptionsFromHeaders(req, body);

        const result = await generateStoryWithAI(
          { topic, ageGroup, difficulty, heroName, pageCount },
          aiOptions,
          { env, fetchImpl }
        );
        sendJson(res, 200, result);
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || '生成绘本失败' });
      }
      return;
    }

    if (method === 'GET' || method === 'HEAD') {
      await serveStatic(rawUrl, res);
      return;
    }

    sendJson(res, 405, { error: 'Method Not Allowed' });
  };
}

export const handleRequest = createRequestHandler();

export function createServer(deps = {}) {
  return http.createServer(createRequestHandler(deps));
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  loadDotEnv(path.join(__dirname, '.env'));
  const port = Number(process.env.PORT) || 3456;
  const host = process.env.HOST || '0.0.0.0';
  const server = createServer();
  server.listen(port, host, () => {
    console.log(`StorySprout server running:`);
    console.log(`  - Local:   http://localhost:${port}`);
    for (const ip of getLanIPv4Addresses()) {
      console.log(`  - Network: http://${ip}:${port}`);
    }
    if (process.env.PUBLIC_BASE_URL) {
      console.log(`  - Public:  ${process.env.PUBLIC_BASE_URL}`);
    }
  });
}
