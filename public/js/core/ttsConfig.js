/**
 * Shared US / UK authentic pronunciation voice configuration
 * used by Node.js ElevenLabs V4 / Edge Neural TTS server and browser speech synthesis fallback.
 */

export const ACCENTS = {
  'en-US': {
    id: 'en-US',
    label: '美式发音 (US)',
    shortLabel: '美式 US',
    flag: '🇺🇸',
    macFallbackVoice: 'Samantha'
  },
  'en-GB': {
    id: 'en-GB',
    label: '英式发音 (UK)',
    shortLabel: '英式 UK',
    flag: '🇬🇧',
    macFallbackVoice: 'Daniel'
  }
};

export const ELEVENLABS_MODELS = {
  eleven_v4: {
    id: 'eleven_v4',
    label: 'ElevenLabs V4（电影级绘本情感）',
    shortLabel: 'V4 情感'
  },
  eleven_v4_turbo: {
    id: 'eleven_v4_turbo',
    label: 'ElevenLabs V4 Turbo（低延迟实时）',
    shortLabel: 'V4 Turbo'
  },
  eleven_v3: {
    id: 'eleven_v3',
    label: 'ElevenLabs V3（高表现力兼容）',
    shortLabel: 'V3 兼容'
  }
};

export const EXPRESSIVE_TONES = {
  auto: { id: 'auto', label: '自动匹配情节语气', tag: '' },
  story: { id: 'story', label: '温暖讲故事', tag: '[warmly]' },
  cheerful: { id: 'cheerful', label: '欢快鼓励', tag: '[cheerfully]' },
  whisper: { id: 'whisper', label: '神秘悄悄话', tag: '[whispers]' },
  excited: { id: 'excited', label: '惊喜兴奋', tag: '[excited]' },
  neutral: { id: 'neutral', label: '标准清晰（无标签）', tag: '' }
};

export const VOICE_PROFILES = {
  'en-US': {
    story: {
      style: 'story',
      id: 'en-US-AnaNeural',
      elevenLabsVoiceId: 'EXAVITQu4vr4xnSDxMaL',
      label: '美式童声绘本 (Ana / Sarah)',
      shortLabel: '绘本童声',
      browserPrefs: ['Ana', 'Ava (Premium)', 'Samantha (Enhanced)', 'Nicky', 'Google US English', 'Samantha']
    },
    clear: {
      style: 'clear',
      id: 'en-US-AriaNeural',
      elevenLabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
      label: '美式清晰女声 (Aria / Rachel)',
      shortLabel: '清晰女声',
      browserPrefs: ['Aria', 'Jenny', 'Zoe (Premium)', 'Google US English', 'Samantha']
    },
    male: {
      style: 'male',
      id: 'en-US-GuyNeural',
      elevenLabsVoiceId: 'pNInz6obpgDQGcFmaJgB',
      label: '美式温暖男声 (Guy / Adam)',
      shortLabel: '温暖男声',
      browserPrefs: ['Guy', 'Aaron', 'Alex', 'Daniel', 'Fred']
    }
  },
  'en-GB': {
    story: {
      style: 'story',
      id: 'en-GB-MaisieNeural',
      elevenLabsVoiceId: 'ThT5KcBeYPX3keUQqHPh',
      label: '英式童声绘本 (Maisie / Dorothy)',
      shortLabel: '绘本童声',
      browserPrefs: ['Maisie', 'Serena (Enhanced)', 'Martha', 'Google UK English Female', 'Kate']
    },
    clear: {
      style: 'clear',
      id: 'en-GB-SoniaNeural',
      elevenLabsVoiceId: 'Xb7hH8MSUJpSbSDYk0k2',
      label: '英式标准女声 (Sonia / Alice)',
      shortLabel: '清晰女声',
      browserPrefs: ['Sonia', 'Libby', 'Stephanie', 'Serena', 'Google UK English Female']
    },
    male: {
      style: 'male',
      id: 'en-GB-RyanNeural',
      elevenLabsVoiceId: 'JBFqnCBsd6RMkjVDRZzb',
      label: '英式标准男声 (Ryan / George)',
      shortLabel: '温暖男声',
      browserPrefs: ['Ryan', 'Arthur', 'Daniel (Enhanced)', 'Google UK English Male', 'Daniel']
    }
  }
};

/**
 * Resolve and validate an accent + style pair against whitelist.
 * Defaults safely to en-US + story.
 * @param {string} [accent]
 * @param {string} [style]
 */
export function resolveVoiceProfile(accent = 'en-US', style = 'story') {
  const safeAccent = ACCENTS[accent] ? accent : 'en-US';
  const accentStyles = VOICE_PROFILES[safeAccent];
  const safeStyle = accentStyles[style] ? style : 'story';
  const profile = accentStyles[safeStyle];
  const accentMeta = ACCENTS[safeAccent];

  return {
    accent: safeAccent,
    accentLabel: accentMeta.label,
    accentShortLabel: accentMeta.shortLabel,
    flag: accentMeta.flag,
    macFallbackVoice: accentMeta.macFallbackVoice,
    style: safeStyle,
    id: profile.id,
    elevenLabsVoiceId: profile.elevenLabsVoiceId,
    label: profile.label,
    shortLabel: profile.shortLabel,
    browserPrefs: [...profile.browserPrefs]
  };
}

/**
 * Prepend an ElevenLabs V4/V3 expressive audio tag strictly for ElevenLabs requests.
 * Returns plain untagged text for single-word lookups or neutral tone.
 * @param {string} text
 * @param {{ tone?: string, plotStage?: string, isSingleWord?: boolean }} [options]
 * @returns {string}
 */
export function buildExpressiveText(text, options = {}) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (options.isSingleWord) return clean;

  const tone = String(options.tone || 'neutral').toLowerCase();
  if (tone === 'neutral') return clean;

  let tag = '';
  if (tone === 'auto') {
    const stage = String(options.plotStage || '');
    if (stage.includes('开端')) tag = '[cheerfully]';
    else if (stage.includes('探索') || stage.includes('相遇')) tag = '[curiously]';
    else if (stage.includes('挑战')) tag = '[whispers]';
    else if (stage.includes('高潮') || stage.includes('转折')) tag = '[excited]';
    else tag = '[warmly]';
  } else if (EXPRESSIVE_TONES[tone]?.tag) {
    tag = EXPRESSIVE_TONES[tone].tag;
  }

  return tag ? `${tag} ${clean}` : clean;
}

/**
 * Clamp numeric playback rate (0.65..1.25) and format as Edge TTS rate string (e.g. '-10%', '+0%').
 * @param {number|string} [rate]
 * @returns {string}
 */
export function formatEdgeRate(rate = 1.0) {
  const num = Number(rate);
  const clamped = Number.isFinite(num) ? Math.max(0.65, Math.min(1.25, num)) : 1.0;
  const pct = Math.round((clamped - 1.0) * 100);
  return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

/**
 * Return structured catalog of all supported accents and voice styles.
 */
export function listVoiceCatalog() {
  const catalog = {};
  for (const accentKey of Object.keys(VOICE_PROFILES)) {
    catalog[accentKey] = Object.values(VOICE_PROFILES[accentKey]).map((entry) => ({
      style: entry.style,
      id: entry.id,
      elevenLabsVoiceId: entry.elevenLabsVoiceId,
      label: entry.label,
      shortLabel: entry.shortLabel,
      browserPrefs: [...entry.browserPrefs]
    }));
  }
  return catalog;
}
