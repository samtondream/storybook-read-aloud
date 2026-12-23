/**
 * AI Photo-to-Cartoon Personalized Picture Book Studio
 * 1) Analyze child's photo -> Cartoon Character Profile (in-memory only, never saved to disk)
 * 2) Generate consistent cartoon avatar portrait (Gemini Image / OpenAI Image / SVG cartoon fallback)
 * 3) Write personalized story starring the child's character
 * 4) Illustrate every page consistently
 */

import { resolveEffectiveAIConfig, extractJsonObject, generateStoryWithAI } from './aiClient.mjs';
import { saveGeneratedAsset } from './assetStore.mjs';

export const ART_STYLES = {
  watercolor: {
    id: 'watercolor',
    label: '温暖水彩绘本风',
    prompt: "warm children's picture book watercolor illustration, soft pastel textures, gentle lighting, cozy storytelling style"
  },
  pixar3d: {
    id: 'pixar3d',
    label: '3D 萌系动画风',
    prompt: "adorable 3D animated storybook movie style, soft global illumination, expressive big eyes, Pixar-inspired children's book art"
  },
  crayon: {
    id: 'crayon',
    label: '童趣蜡笔手绘风',
    prompt: "charming hand-drawn colored pencil and pastel crayon children's book illustration on textured cream paper"
  },
  anime: {
    id: 'anime',
    label: '治愈手绘动画风',
    prompt: 'warm hand-painted Studio Ghibli inspired storybook illustration, lush colors, whimsical atmosphere'
  }
};

const VALID_HAIR_STYLES = ['short', 'bob', 'twintails', 'curly', 'spiky'];
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/**
 * Parse and validate an incoming base64 data URL image.
 * @param {string} dataUrl
 */
export function parseDataUrlImage(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const match = raw.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw Object.assign(new Error('请上传 PNG、JPG 或 WebP 格式的照片。'), { statusCode: 400 });
  }
  const mimeType = match[1].toLowerCase();
  const base64 = match[2];
  const byteLength = Buffer.from(base64, 'base64').length;
  if (byteLength === 0 || byteLength > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error('照片大小需在 4 MB 以内，请压缩或换一张照片。'), { statusCode: 400 });
  }
  return { mimeType, base64 };
}

function sanitizeHexColor(val, fallback) {
  const s = String(val || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function normalizeCharacterProfile(raw = {}, defaults = {}) {
  const hairStyle = VALID_HAIR_STYLES.includes(raw.hairStyle)
    ? raw.hairStyle
    : VALID_HAIR_STYLES.includes(defaults.hairStyle)
      ? defaults.hairStyle
      : 'bob';

  const artStyle = ART_STYLES[raw.artStyle]
    ? raw.artStyle
    : ART_STYLES[defaults.artStyle]
      ? defaults.artStyle
      : 'watercolor';

  const name = String(raw.name || defaults.name || 'Sunny')
    .trim()
    .replace(/[^a-zA-Z0-9\s'-]/g, '')
    .slice(0, 18) || 'Sunny';

  const hairColor = sanitizeHexColor(raw.hairColor || defaults.hairColor, '#3b2820');
  const skinTone = sanitizeHexColor(raw.skinTone || defaults.skinTone, '#ffd7ba');
  const outfitColor = sanitizeHexColor(raw.outfitColor || defaults.outfitColor, '#ff7a45');
  const hasGlasses = typeof raw.hasGlasses === 'boolean' ? raw.hasGlasses : Boolean(defaults.hasGlasses);
  const outfitDescription = String(
    raw.outfitDescription || defaults.outfitDescription || 'a cozy colorful storybook sweater'
  ).trim();
  const accessory = String(raw.accessory || defaults.accessory || 'a tiny star backpack').trim();
  const personality = String(raw.personality || defaults.personality || 'curious, kind, and brave').trim();
  const visualPrompt = String(
    raw.visualPrompt ||
      `an adorable young child named ${name} with ${hairStyle} hair, wearing ${outfitDescription} and ${accessory}, warm friendly smile`
  ).trim();

  return {
    name,
    artStyle,
    hairStyle,
    hairColor,
    skinTone,
    outfitColor,
    outfitDescription,
    hasGlasses,
    accessory,
    personality,
    visualPrompt
  };
}

async function analyzePhotoWithVision({ photo, childName, artStyle, ageGroup, traits }, aiConfig, fetchImpl) {
  if (!photo || !aiConfig?.apiKey) return null;

  const instruction = [
    `Look at this child's photo and design a charming, safe, kid-friendly storybook cartoon character profile.`,
    `Child's preferred name: "${childName || 'Sunny'}". Target age group: ${ageGroup}. Art style: ${artStyle}.`,
    `Return strict JSON only (no markdown):`,
    `{`,
    `  "name": "${childName || 'Sunny'}",`,
    `  "hairStyle": "short | bob | twintails | curly | spiky",`,
    `  "hairColor": "#hexcolor",`,
    `  "skinTone": "#hexcolor",`,
    `  "outfitColor": "#hexcolor",`,
    `  "outfitDescription": "short English description of cute storybook outfit",`,
    `  "hasGlasses": false,`,
    `  "accessory": "cute prop like star backpack or red scarf",`,
    `  "personality": "3 warm English adjectives",`,
    `  "visualPrompt": "detailed English character sheet prompt capturing hair, smile, glasses if any, and outfit in cartoon form (no real photo artifacts)"`,
    `}`
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 16000);

  try {
    if (aiConfig.provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(aiConfig.model)}:generateContent`;
      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': aiConfig.apiKey
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: instruction },
                { inlineData: { mimeType: photo.mimeType, data: photo.base64 } }
              ]
            }
          ],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.4 }
        })
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) return null;
      return normalizeCharacterProfile(extractJsonObject(text), { ...traits, name: childName, artStyle });
    }

    if (aiConfig.provider === 'anthropic') {
      const resp = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': aiConfig.apiKey,
          'anthropic-version': '2023-06-01'
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: aiConfig.model,
          max_tokens: 700,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: photo.mimeType, data: photo.base64 }
                },
                { type: 'text', text: instruction }
              ]
            }
          ]
        })
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      if (!text) return null;
      return normalizeCharacterProfile(extractJsonObject(text), { ...traits, name: childName, artStyle });
    }

    if (aiConfig.baseUrl && (aiConfig.provider === 'openai' || aiConfig.provider === 'openrouter' || aiConfig.provider === 'custom')) {
      const resp = await fetchImpl(`${aiConfig.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: aiConfig.model,
          max_tokens: 700,
          response_format: aiConfig.provider === 'custom' ? undefined : { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: instruction },
                { type: 'image_url', image_url: { url: `data:${photo.mimeType};base64,${photo.base64}` } }
              ]
            }
          ]
        })
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content || '';
      if (!text) return null;
      return normalizeCharacterProfile(extractJsonObject(text), { ...traits, name: childName, artStyle });
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generateImageWithProvider({ prompt, referenceImage, aspectRatio = '1:1' }, aiConfig, deps) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const assetDir = deps.assetDir;

  if (!aiConfig?.apiKey || !assetDir) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    if (aiConfig.provider === 'gemini') {
      const imageModel = String(env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image').trim();
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imageModel)}:generateContent`;
      const parts = [{ text: prompt }];
      if (referenceImage?.base64 && referenceImage?.mimeType) {
        parts.push({ inlineData: { mimeType: referenceImage.mimeType, data: referenceImage.base64 } });
      }

      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': aiConfig.apiKey
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: {
            responseModalities: ['IMAGE', 'TEXT'],
            imageConfig: { aspectRatio }
          }
        })
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const respParts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = respParts.find((p) => p.inlineData?.data);
      if (!imgPart) return null;

      const mimeType = imgPart.inlineData.mimeType || 'image/png';
      const base64 = imgPart.inlineData.data;
      const saved = await saveGeneratedAsset(Buffer.from(base64, 'base64'), mimeType, assetDir);
      return {
        url: saved.url,
        imageData: { mimeType, base64 },
        engine: 'gemini-image',
        model: imageModel
      };
    }

    if (aiConfig.provider === 'openai' && aiConfig.baseUrl) {
      const imageModel = String(env.OPENAI_IMAGE_MODEL || 'gpt-image-1').trim();
      const resp = await fetchImpl(`${aiConfig.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${aiConfig.apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: imageModel,
          prompt,
          size: aspectRatio === '4:3' ? '1536x1024' : '1024x1024'
        })
      });
      if (!resp.ok) return null;
      const data = await resp.json();
      const b64 = data?.data?.[0]?.b64_json;
      if (!b64) return null;

      const saved = await saveGeneratedAsset(Buffer.from(b64, 'base64'), 'image/png', assetDir);
      return {
        url: saved.url,
        imageData: { mimeType: 'image/png', base64: b64 },
        engine: 'openai-image',
        model: imageModel
      };
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Step 1: Design a cartoon character profile + portrait from a child's photo (or traits fallback).
 */
export async function designCharacterFromPhoto(
  { photoDataUrl = '', childName = 'Sunny', artStyle = 'watercolor', ageGroup = '6-8', traits = {} },
  aiOptions = {},
  deps = {}
) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const styleMeta = ART_STYLES[artStyle] || ART_STYLES.watercolor;
  const photo = photoDataUrl ? parseDataUrlImage(photoDataUrl) : null;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  const visionProfile = await analyzePhotoWithVision(
    { photo, childName, artStyle: styleMeta.id, ageGroup, traits },
    aiConfig,
    fetchImpl
  );

  const characterProfile = visionProfile
    ? visionProfile
    : normalizeCharacterProfile({}, { ...traits, name: childName, artStyle: styleMeta.id });

  const portraitPrompt = [
    `Create a warm, adorable cartoon character portrait on a soft pastel cream background.`,
    `Style: ${styleMeta.prompt}.`,
    `Character: ${characterProfile.visualPrompt}.`,
    `Clean character design suitable for a children's English picture book, no text or letters.`
  ].join(' ');

  const portraitResult = await generateImageWithProvider(
    { prompt: portraitPrompt, referenceImage: photo, aspectRatio: '1:1' },
    aiConfig,
    deps
  );

  if (portraitResult?.url) {
    characterProfile.avatarUrl = portraitResult.url;
  }

  return {
    characterProfile,
    avatarUrl: portraitResult?.url || null,
    avatarImageData: portraitResult?.imageData || null,
    visionEngine: visionProfile ? `${aiConfig.provider}-vision` : 'local-traits',
    imageEngine: portraitResult?.engine || 'svg-cartoon',
    provider: aiConfig.apiKey ? aiConfig.provider : 'local',
    model: portraitResult?.model || aiConfig.model
  };
}

/**
 * Generate a consistent illustration for one picture book page.
 */
export async function generatePageIllustration(
  { page, characterProfile, avatarImageData, artStyle = 'watercolor', theme = 'adventure' },
  aiOptions = {},
  deps = {}
) {
  const env = deps.env || process.env;
  const styleMeta = ART_STYLES[artStyle] || ART_STYLES.watercolor;
  const aiConfig = resolveEffectiveAIConfig(aiOptions, env);

  const sceneLines = (page.sentences || []).map((s) => s.text).join(' ');
  const prompt = [
    `Illustrate a children's picture book page (4:3 landscape, no text, no words, no speech bubbles).`,
    `Style: ${styleMeta.prompt}.`,
    `Main character (keep exact same appearance, hairstyle, and outfit): ${characterProfile.visualPrompt}.`,
    `Scene setting (${theme}, ${page.sceneTitle}): ${sceneLines}`
  ].join(' ');

  const imgResult = await generateImageWithProvider(
    { prompt, referenceImage: avatarImageData, aspectRatio: '4:3' },
    aiConfig,
    deps
  );

  return {
    imageUrl: imgResult?.url || null,
    imageEngine: imgResult?.engine || 'svg-cartoon'
  };
}

/**
 * Full pipeline: Photo -> Cartoon Character -> Personalized Story -> Per-Page Illustrations.
 */
export async function createPhotoStorybook(
  {
    photoDataUrl = '',
    childName = 'Sunny',
    topic = '神奇森林冒险',
    ageGroup = '6-8',
    difficulty = 'intermediate',
    artStyle = 'watercolor',
    pageCount = 5,
    traits = {},
    existingCharacter = null,
    existingAvatarUrl = null
  },
  aiOptions = {},
  deps = {}
) {
  const started = Date.now();
  const cleanTopic = String(topic || '').trim() || '神奇冒险';

  let designResult;
  if (existingCharacter && typeof existingCharacter === 'object') {
    const normalized = normalizeCharacterProfile(existingCharacter, { ...traits, name: childName, artStyle });
    if (existingAvatarUrl) normalized.avatarUrl = existingAvatarUrl;
    designResult = {
      characterProfile: normalized,
      avatarUrl: existingAvatarUrl || normalized.avatarUrl || null,
      avatarImageData: null,
      visionEngine: 'reused',
      imageEngine: existingAvatarUrl ? 'cached-avatar' : 'svg-cartoon'
    };
  } else {
    designResult = await designCharacterFromPhoto(
      { photoDataUrl, childName, artStyle, ageGroup, traits },
      aiOptions,
      deps
    );
  }

  const { characterProfile, avatarUrl } = designResult;
  const storyResult = await generateStoryWithAI(
    {
      topic: `${cleanTopic} (featuring ${characterProfile.name}, who is ${characterProfile.personality} and wears ${characterProfile.outfitDescription})`,
      ageGroup,
      difficulty,
      heroName: characterProfile.name,
      pageCount
    },
    aiOptions,
    deps
  );

  const book = storyResult.book;
  book.topic = cleanTopic;
  book.characterProfile = characterProfile;
  book.avatarUrl = avatarUrl;
  book.artStyle = artStyle;

  // Illustrate pages in small batches of 2
  let finalImageEngine = designResult.imageEngine;
  for (let i = 0; i < book.pages.length; i += 2) {
    const batch = book.pages.slice(i, i + 2);
    const results = await Promise.all(
      batch.map((page) =>
        generatePageIllustration(
          {
            page,
            characterProfile,
            avatarImageData: designResult.avatarImageData,
            artStyle,
            theme: book.theme
          },
          aiOptions,
          deps
        )
      )
    );
    results.forEach((res, offset) => {
      const targetPage = book.pages[i + offset];
      targetPage.illustration = {
        ...targetPage.illustration,
        artStyle,
        character: characterProfile,
        ...(res.imageUrl ? { imageUrl: res.imageUrl } : {})
      };
      if (res.imageUrl) {
        finalImageEngine = res.imageEngine;
      }
    });
  }

  return {
    book,
    characterProfile,
    avatarUrl,
    storyEngine: storyResult.engine,
    imageEngine: finalImageEngine,
    provider: storyResult.provider,
    model: storyResult.model,
    durationMs: Date.now() - started
  };
}
