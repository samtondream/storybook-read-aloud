/**
 * Browser authentic US/UK Speech Engine:
 * - Primary: /api/tts neural audio (Microsoft Edge Neural / OpenAI / macOS fallback) with client blob caching
 * - Fallback: Web Speech Synthesis with ranked US/UK voice selection
 * - Speech Recognition aligned to chosen accent ('en-US' or 'en-GB')
 * - Gentle Web Audio feedback chimes
 */

import { resolveVoiceProfile } from './core/ttsConfig.js';

const audioBlobUrlCache = new Map();
const MAX_CACHE_ENTRIES = 60;
let activeAudioEl = null;
let activePlaybackToken = 0;

export function isSynthesisSupported() {
  return (
    typeof window !== 'undefined' &&
    (('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') ||
      Boolean(window.AndroidTTS) ||
      typeof Audio !== 'undefined')
  );
}

export function isRecognitionSupported() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.AndroidSpeech || window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

function getBrowserVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices() || [];
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      // Warm up voice list lazily
      getBrowserVoices();
    });
  } catch {
    // ignore older browser quirks
  }
}

function pickBestBrowserVoice(accent, voiceStyle) {
  const voices = getBrowserVoices();
  if (voices.length === 0) return null;

  const profile = resolveVoiceProfile(accent, voiceStyle);
  const langLower = profile.accent.toLowerCase();
  const langPrefix = langLower.split('-')[0];

  // Try preferred natural/enhanced voice names first within target accent
  const accentVoices = voices.filter((v) => (v.lang || '').toLowerCase().replace('_', '-') === langLower);
  const pool = accentVoices.length > 0
    ? accentVoices
    : voices.filter((v) => (v.lang || '').toLowerCase().startsWith(langPrefix));

  for (const pref of profile.browserPrefs) {
    const match = pool.find((v) => v.name.toLowerCase().includes(pref.toLowerCase()));
    if (match) return match;
  }

  // Prefer natural/enhanced/premium/google voices in target accent
  const qualityMatch = pool.find((v) => /natural|neural|enhanced|premium|google|siri/i.test(v.name));
  if (qualityMatch) return qualityMatch;

  return pool[0] || null;
}

export function stopSpeaking() {
  activePlaybackToken += 1;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && window.AndroidTTS?.stop) {
    try {
      window.AndroidTTS.stop();
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function rememberBlobUrl(cacheKey, blobUrl) {
  if (audioBlobUrlCache.has(cacheKey)) return;
  if (audioBlobUrlCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioBlobUrlCache.keys().next().value;
    const oldestUrl = audioBlobUrlCache.get(oldestKey);
    audioBlobUrlCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
  audioBlobUrlCache.set(cacheKey, blobUrl);
}

function speakWithBrowserFallback(text, { accent, voiceStyle, rate, isBilingual, onStart, onEnd, onEngine, token }) {
  if (token !== activePlaybackToken) return false;
  const hasChinese = /[\u4e00-\u9fff]/.test(text);
  const profile = resolveVoiceProfile(accent, voiceStyle);
  const targetLang = isBilingual && hasChinese ? 'zh-CN' : profile.accent;

  // Use native Android TTS bridge inside Android APK when Web Speech voices are unavailable
  const browserVoices = typeof window !== 'undefined' && 'speechSynthesis' in window ? (window.speechSynthesis.getVoices() || []) : [];
  if (typeof window !== 'undefined' && window.AndroidTTS?.speak && browserVoices.length === 0) {
    try {
      onEngine && onEngine('android-tts', targetLang, 'android-tts');
      onStart && onStart();
      window.AndroidTTS.speak(text, targetLang, Number(rate) || 0.9);
      return true;
    } catch {
      // fall through to Web Speech API
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    onEnd && onEnd();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLang;
    utterance.rate = Number(rate) || 0.9;
    utterance.pitch = 1.02;

    if (!(isBilingual && hasChinese)) {
      const voice = pickBestBrowserVoice(profile.accent, profile.style);
      if (voice) utterance.voice = voice;
      onEngine && onEngine('browser-tts', voice ? voice.name : profile.accent, 'browser');
    } else {
      onEngine && onEngine('browser-tts', 'zh-CN', 'browser');
    }

    utterance.onstart = () => onStart && onStart();
    utterance.onend = () => onEnd && onEnd();
    utterance.onerror = () => onEnd && onEnd();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onEnd && onEnd();
    return false;
  }
}

/**
 * Pronounce text using ElevenLabs V4 / Edge Neural TTS with browser fallback.
 * @param {string} text
 * @param {object} [options]
 */
export async function speakText(text, options = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    options.onEnd && options.onEnd();
    return false;
  }

  stopSpeaking();
  const token = activePlaybackToken;

  const profile = resolveVoiceProfile(options.accent || 'en-US', options.voiceStyle || 'story');
  const rate = Number(options.rate) || 0.9;
  const ttsEngine = options.ttsEngine || 'auto';
  const modelId = options.elevenLabsModel || '';
  const tone = options.tone || 'auto';
  const plotStage = options.plotStage || '';
  const isSingleWord = Boolean(options.isSingleWord);
  const isBilingual = Boolean(options.isBilingual);
  const customVoiceId = options.customVoiceId || '';
  const cacheKey = `${ttsEngine}|${customVoiceId || profile.id}|${modelId}|${tone}|${plotStage}|${isSingleWord ? 1 : 0}|${rate.toFixed(2)}|${cleanText}`;

  try {
    let blobUrl = audioBlobUrlCache.get(cacheKey);
    let engineName = 'cache';
    let voiceId = customVoiceId || profile.id;
    let modelOut = modelId || 'eleven_v4';

    if (!blobUrl) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (options.accessCode) headers['X-Access-Code'] = options.accessCode;
        if (options.elevenLabsApiKey) headers['X-ElevenLabs-Key'] = options.elevenLabsApiKey;
        if (ttsEngine) headers['X-TTS-Engine'] = ttsEngine;
        if (modelId) headers['X-ElevenLabs-Model'] = modelId;
        if (customVoiceId) headers['X-ElevenLabs-Voice-ID'] = customVoiceId;

        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            text: cleanText,
            accent: profile.accent,
            style: profile.style,
            rate,
            ttsEngine,
            modelId,
            tone,
            plotStage,
            isSingleWord,
            isBilingual,
            customVoiceId
          })
        });
        if (!resp.ok) {
          throw new Error(`TTS HTTP ${resp.status}`);
        }
        engineName = resp.headers.get('x-tts-engine') || 'edge-neural';
        voiceId = resp.headers.get('x-tts-voice') || profile.id;
        modelOut = resp.headers.get('x-tts-model') || modelOut;
        const blob = await resp.blob();
        if (!blob || blob.size === 0) {
          throw new Error('Empty audio');
        }
        blobUrl = URL.createObjectURL(blob);
        rememberBlobUrl(cacheKey, blobUrl);
      } finally {
        clearTimeout(timeout);
      }
    }

    if (token !== activePlaybackToken) return false;

    const audio = new Audio(blobUrl);
    activeAudioEl = audio;
    options.onEngine && options.onEngine(engineName, voiceId, modelOut);
    options.onStart && options.onStart();

    audio.onended = () => {
      if (activeAudioEl === audio) activeAudioEl = null;
      options.onEnd && options.onEnd();
    };
    audio.onerror = () => {
      if (activeAudioEl === audio) activeAudioEl = null;
      speakWithBrowserFallback(cleanText, {
        accent: profile.accent,
        voiceStyle: profile.style,
        rate,
        isBilingual,
        onStart: options.onStart,
        onEnd: options.onEnd,
        onEngine: options.onEngine,
        token
      });
    };

    await audio.play();
    return true;
  } catch {
    return speakWithBrowserFallback(cleanText, {
      accent: profile.accent,
      voiceStyle: profile.style,
      rate,
      isBilingual,
      onStart: options.onStart,
      onEnd: options.onEnd,
      onEngine: options.onEngine,
      token
    });
  }
}

function mapRecognitionError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return '浏览器未获得麦克风权限，请在地址栏允许麦克风访问，或点击下方“无麦克风练习”。';
    case 'no-speech':
      return '没有检测到语音输入，请靠近麦克风大声清晰地再读一次。';
    case 'audio-capture':
      return '未找到可用麦克风设备，可使用“无麦克风练习”模式继续训练。';
    case 'network':
      return '语音识别服务需要网络连接，请检查网络或切换“无麦克风练习”。';
    case 'aborted':
      return '';
    default:
      return `语音识别出现提示（${code || 'unknown'}），请再试一次。`;
  }
}

/**
 * Create a single-utterance English speech recognition controller aligned to en-US or en-GB.
 */
export function createRecognizer({ accent = 'en-US', onInterim, onFinal, onError, onEnd }) {
  const targetLang = accent === 'en-GB' ? 'en-GB' : 'en-US';

  // Prefer native Android SpeechRecognizer bridge when running inside the StorySprout Android APK
  if (typeof window !== 'undefined' && window.AndroidSpeech?.startListening) {
    return {
      start() {
        window.__androidSpeechCallbacks = {
          onInterim(text) {
            onInterim && onInterim(String(text || ''));
          },
          onFinal(text) {
            onFinal && onFinal(String(text || ''));
          },
          onError(message) {
            onError && onError(String(message || '语音识别出错，请重试。'));
          },
          onEnd() {
            onEnd && onEnd();
          }
        };
        window.AndroidSpeech.startListening(targetLang);
      },
      stop() {
        window.AndroidSpeech.stopListening?.();
      },
      abort() {
        window.AndroidSpeech.stopListening?.();
      }
    };
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    return null;
  }

  const recognition = new SpeechRec();
  recognition.lang = targetLang;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 3;

  let finalized = false;
  let latestTranscript = '';

  recognition.onresult = (event) => {
    let interim = '';
    let finalChunk = '';

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      const text = res[0]?.transcript || '';
      if (res.isFinal) {
        finalChunk += `${text} `;
      } else {
        interim += text;
      }
    }

    if (finalChunk.trim()) {
      latestTranscript = `${latestTranscript} ${finalChunk}`.trim();
      finalized = true;
      onFinal && onFinal(latestTranscript);
    } else if (interim.trim()) {
      latestTranscript = interim.trim();
      onInterim && onInterim(latestTranscript);
    }
  };

  recognition.onerror = (event) => {
    const message = mapRecognitionError(event.error);
    if (message && onError) {
      onError(message, event.error);
    }
  };

  recognition.onend = () => {
    if (!finalized && latestTranscript.trim() && onFinal) {
      finalized = true;
      onFinal(latestTranscript.trim());
    }
    onEnd && onEnd();
  };

  return {
    start() {
      finalized = false;
      latestTranscript = '';
      recognition.start();
    },
    stop() {
      recognition.stop();
    },
    abort() {
      recognition.abort();
    }
  };
}

/**
 * Play a gentle synthesized audio chime for feedback ('pass' | 'retry' | 'complete').
 * @param {'pass' | 'retry' | 'complete'} type
 * @param {boolean} enabled
 */
export function playFeedbackSound(type, enabled = true) {
  if (!enabled || typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      type === 'complete'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'pass'
          ? [523.25, 659.25, 783.99]
          : [349.23, 311.13];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'retry' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.24);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // ignore audio context restrictions
  }
}
