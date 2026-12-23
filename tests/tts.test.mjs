import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import {
  resolveVoiceProfile,
  buildExpressiveText,
  formatEdgeRate,
  listVoiceCatalog
} from '../public/js/core/ttsConfig.js';
import {
  resolveElevenLabsModel,
  synthesizeWithElevenLabs,
  testElevenLabsConnection
} from '../server/elevenLabsTts.mjs';
import { createRequestHandler, defaultSynthesizeAudio } from '../server.mjs';

async function invoke(handler, { method = 'GET', url = '/', body = null }) {
  const req = new PassThrough();
  req.method = method;
  req.url = url;

  const chunks = [];
  let statusCode = 200;
  const headers = {};

  const res = {
    writeHead(code, hdrs = {}) {
      statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        headers[k.toLowerCase()] = v;
      }
    },
    end(data) {
      if (data) {
        chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
      }
    }
  };

  const pending = handler(req, res);
  if (body !== null) {
    req.end(typeof body === 'string' ? body : JSON.stringify(body));
  } else {
    req.end();
  }
  await pending;

  const buffer = Buffer.concat(chunks);
  return { statusCode, headers, buffer, text: buffer.toString('utf-8') };
}

test('ttsConfig resolves US and UK voice profiles and formats edge rate safely', () => {
  const usStory = resolveVoiceProfile('en-US', 'story');
  assert.equal(usStory.id, 'en-US-AnaNeural');
  assert.equal(usStory.accent, 'en-US');

  const ukMale = resolveVoiceProfile('en-GB', 'male');
  assert.equal(ukMale.id, 'en-GB-RyanNeural');
  assert.equal(ukMale.accent, 'en-GB');

  // Invalid inputs fall back safely to whitelist defaults
  const fallback = resolveVoiceProfile('fr-FR', 'robotic');
  assert.equal(fallback.id, 'en-US-AnaNeural');

  assert.equal(formatEdgeRate(0.75), '-25%');
  assert.equal(formatEdgeRate(1.0), '+0%');
  assert.equal(formatEdgeRate(2.0), '+25%');
  assert.equal(formatEdgeRate(0.2), '-35%');

  const catalog = listVoiceCatalog();
  assert.equal(catalog['en-US'].length, 3);
  assert.equal(catalog['en-GB'].length, 3);
});

test('server exposes /api/voices, CORS preflight, and /api/tts with caching and validation', async () => {
  const tempCache = await fs.mkdtemp(path.join(os.tmpdir(), 'tts-test-cache-'));
  let synthCalls = 0;

  const handler = createRequestHandler({
    cacheDir: tempCache,
    async synthesizeAudio({ voiceProfile, mp3Path }) {
      synthCalls += 1;
      await fs.writeFile(mp3Path, Buffer.from(`FAKE-MP3-${voiceProfile.id}`));
      return { engine: 'edge-neural', voiceId: voiceProfile.id };
    }
  });

  try {
    const cors = await invoke(handler, { method: 'OPTIONS', url: '/api/tts' });
    assert.equal(cors.statusCode, 204);
    assert.equal(cors.headers['access-control-allow-origin'], '*');

    const voicesRes = await invoke(handler, { url: '/api/voices' });
    assert.equal(voicesRes.statusCode, 200);
    const voicesJson = JSON.parse(voicesRes.text);
    assert.equal(voicesJson.accents.length, 2);
    assert.ok(voicesJson.voices['en-GB'].some((v) => v.id === 'en-GB-MaisieNeural'));

    // Empty text rejected
    const badEmpty = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: { text: '   ', accent: 'en-US' }
    });
    assert.equal(badEmpty.statusCode, 400);

    // Over-length text rejected
    const badLong = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: { text: 'a'.repeat(501), accent: 'en-GB' }
    });
    assert.equal(badLong.statusCode, 400);

    // First UK request invokes synthesizer
    const ukFirst = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: { text: 'Good morning, bird!', accent: 'en-GB', style: 'story', rate: 0.9 }
    });
    assert.equal(ukFirst.statusCode, 200);
    assert.equal(ukFirst.headers['content-type'], 'audio/mpeg');
    assert.equal(ukFirst.headers['x-tts-engine'], 'edge-neural');
    assert.equal(ukFirst.headers['x-tts-voice'], 'en-GB-MaisieNeural');
    assert.equal(synthCalls, 1);

    // Second identical request hits disk cache
    const ukSecond = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: { text: 'Good morning, bird!', accent: 'en-GB', style: 'story', rate: 0.9 }
    });
    assert.equal(ukSecond.statusCode, 200);
    assert.equal(ukSecond.headers['x-tts-engine'], 'cache');
    assert.equal(synthCalls, 1);
  } finally {
    await fs.rm(tempCache, { recursive: true, force: true });
  }
});

test('ElevenLabs V4 expressive tags, model resolution, speed clamp, synthesis, and test endpoint work', async () => {
  assert.equal(buildExpressiveText('Hello world!', { tone: 'neutral' }), 'Hello world!');
  assert.equal(buildExpressiveText('rocket', { tone: 'auto', plotStage: '挑战', isSingleWord: true }), 'rocket');
  assert.equal(buildExpressiveText('Watch out!', { tone: 'auto', plotStage: '挑战' }), '[whispers] Watch out!');
  assert.equal(buildExpressiveText('Hooray!', { tone: 'auto', plotStage: '高潮' }), '[excited] Hooray!');
  assert.equal(buildExpressiveText('Good night.', { tone: 'story' }), '[warmly] Good night.');

  assert.equal(resolveElevenLabsModel('', true), 'eleven_v4_turbo');
  assert.equal(resolveElevenLabsModel('', false), 'eleven_v4');
  assert.equal(resolveElevenLabsModel('eleven_v3', false), 'eleven_v3');

  const tempCache = await fs.mkdtemp(path.join(os.tmpdir(), 'el-tts-test-'));
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/v1/user')) {
      assert.equal(init.headers['xi-api-key'], 'el-secret');
      return new Response(
        JSON.stringify({ subscription: { tier: 'creator', character_count: 120, character_limit: 100000 } }),
        { status: 200 }
      );
    }
    if (url.includes('/v1/text-to-speech/')) {
      assert.equal(init.headers['xi-api-key'], 'el-secret');
      const body = JSON.parse(init.body);
      assert.equal(body.model_id, 'eleven_v4');
      assert.equal(body.text, '[whispers] Be quiet near the forest!');
      assert.equal(body.voice_settings.speed, 0.7); // clamped from 0.4
      return new Response(Buffer.from('FAKE-ELEVENLABS-MP3'), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  try {
    const profile = resolveVoiceProfile('en-GB', 'story');
    const mp3Path = path.join(tempCache, 'sample.mp3');
    const synth = await synthesizeWithElevenLabs(
      {
        text: 'Be quiet near the forest!',
        expressiveText: buildExpressiveText('Be quiet near the forest!', { tone: 'auto', plotStage: '挑战' }),
        voiceProfile: profile,
        numericRate: 0.4,
        apiKey: 'el-secret',
        mp3Path
      },
      mockFetch
    );
    assert.equal(synth.engine, 'elevenlabs-v4');
    assert.equal(synth.voiceId, profile.elevenLabsVoiceId);
    assert.equal(synth.modelId, 'eleven_v4');

    const check = await testElevenLabsConnection({ apiKey: 'el-secret' }, mockFetch);
    assert.equal(check.ok, true);
    assert.match(check.message, /120\/100000/);

    // Server endpoints never leak ELEVENLABS_API_KEY and cache V4 audio
    const handler = createRequestHandler({
      cacheDir: tempCache,
      env: { ELEVENLABS_API_KEY: 'el-secret', ELEVENLABS_MODEL: 'eleven_v4' },
      fetchImpl: mockFetch,
      synthesizeAudio: defaultSynthesizeAudio
    });

    const infoRes = await invoke(handler, { url: '/api/server-info' });
    assert.equal(infoRes.statusCode, 200);
    assert.ok(!infoRes.text.includes('el-secret'));
    const info = JSON.parse(infoRes.text);
    assert.equal(info.elevenLabsConfigured, true);

    const tts1 = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: {
        text: 'Be quiet near the forest!',
        accent: 'en-GB',
        style: 'story',
        rate: 0.4,
        tone: 'auto',
        plotStage: '挑战'
      }
    });
    assert.equal(tts1.statusCode, 200);
    assert.equal(tts1.headers['x-tts-engine'], 'elevenlabs-v4');
    assert.equal(tts1.headers['x-tts-model'], 'eleven_v4');

    const tts2 = await invoke(handler, {
      method: 'POST',
      url: '/api/tts',
      body: {
        text: 'Be quiet near the forest!',
        accent: 'en-GB',
        style: 'story',
        rate: 0.4,
        tone: 'auto',
        plotStage: '挑战'
      }
    });
    assert.equal(tts2.statusCode, 200);
    assert.equal(tts2.headers['x-tts-engine'], 'cache');

    const testEp = await invoke(handler, { method: 'POST', url: '/api/tts/test-elevenlabs', body: {} });
    assert.equal(testEp.statusCode, 200);
    assert.equal(JSON.parse(testEp.text).ok, true);
  } finally {
    await fs.rm(tempCache, { recursive: true, force: true });
  }
});
