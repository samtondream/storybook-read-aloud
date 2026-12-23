/**
 * ElevenLabs V4 Expressive Voice REST API Client
 * Supports eleven_v4 (storytelling & bilingual switching), eleven_v4_turbo (low-latency words), and eleven_v3.
 */

import fs from 'node:fs/promises';
import { ELEVENLABS_MODELS } from '../public/js/core/ttsConfig.js';

const VOICE_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;

/**
 * Validate requested ElevenLabs model ID or pick best default.
 * Uses eleven_v4_turbo for single-word lookups when model is unset/auto.
 * @param {string} [requestedModel]
 * @param {boolean} [isSingleWord]
 * @returns {string}
 */
export function resolveElevenLabsModel(requestedModel = '', isSingleWord = false) {
  const clean = String(requestedModel || '').trim();
  if (ELEVENLABS_MODELS[clean]) return clean;
  return isSingleWord ? 'eleven_v4_turbo' : 'eleven_v4';
}

/**
 * Synthesize audio via ElevenLabs REST API and write MP3 bytes to mp3Path.
 */
export async function synthesizeWithElevenLabs(
  {
    text,
    expressiveText = '',
    voiceProfile,
    customVoiceId = '',
    modelId = '',
    numericRate = 1.0,
    apiKey = '',
    mp3Path
  },
  fetchImpl = fetch
) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw Object.assign(new Error('未配置 ELEVENLABS_API_KEY'), { code: 'NO_ELEVENLABS_KEY', statusCode: 400 });
  }

  const trimmedCustom = String(customVoiceId || '').trim();
  const voiceId = VOICE_ID_REGEX.test(trimmedCustom)
    ? trimmedCustom
    : voiceProfile?.elevenLabsVoiceId || 'EXAVITQu4vr4xnSDxMaL';

  const resolvedModel = resolveElevenLabsModel(modelId);
  const speed = Number.isFinite(Number(numericRate))
    ? Math.max(0.7, Math.min(1.2, Number(numericRate)))
    : 1.0;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`;
    const resp = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg'
      },
      signal: controller.signal,
      body: JSON.stringify({
        text: expressiveText || text,
        model_id: resolvedModel,
        output_format: 'mp3_44100_128',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.78,
          speed
        }
      })
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw Object.assign(
        new Error(`ElevenLabs HTTP ${resp.status}: ${errText.slice(0, 160)}`),
        { statusCode: resp.status }
      );
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length === 0) {
      throw new Error('ElevenLabs 返回了空音频数据');
    }

    await fs.writeFile(mp3Path, buf);
    return {
      engine: 'elevenlabs-v4',
      voiceId,
      modelId: resolvedModel
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lightweight zero-credit connectivity check against GET /v1/user.
 */
export async function testElevenLabsConnection({ apiKey = '' }, fetchImpl = fetch) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return {
      ok: false,
      message: '未检测到 ElevenLabs API Key，请在环境变量或弹窗中输入后再测试。'
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const resp = await fetchImpl('https://api.elevenlabs.io/v1/user', {
      method: 'GET',
      headers: { 'xi-api-key': key },
      signal: controller.signal
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return {
        ok: false,
        message: `ElevenLabs 连接失败 (HTTP ${resp.status})：${errText.slice(0, 120) || '请检查 API Key 是否有效'}`
      };
    }

    const data = await resp.json().catch(() => ({}));
    const sub = data?.subscription || {};
    const tier = sub.tier || 'standard';
    const used = Number(sub.character_count) || 0;
    const limit = Number(sub.character_limit) || 0;

    return {
      ok: true,
      tier,
      characterCount: used,
      characterLimit: limit,
      message:
        limit > 0
          ? `连接成功！ElevenLabs V4 已就绪（套餐 ${tier}，已用 ${used}/${limit} 字符）`
          : `连接成功！ElevenLabs V4 已就绪（套餐 ${tier}）`
    };
  } catch (err) {
    return {
      ok: false,
      message: `ElevenLabs 连接异常：${err.message}`
    };
  } finally {
    clearTimeout(timer);
  }
}
