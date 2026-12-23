import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { saveGeneratedAsset, readGeneratedAsset } from '../server/assetStore.mjs';
import { parseDataUrlImage, designCharacterFromPhoto, createPhotoStorybook } from '../server/photoStudio.mjs';
import { renderCartoonAvatarSvg, renderStoryIllustration } from '../public/js/illustrations.js';
import { createRequestHandler } from '../server.mjs';

const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lmWkAAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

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

  const buf = Buffer.concat(chunks);
  return { statusCode, headers: resHeaders, buffer: buf, text: buf.toString('utf-8') };
}

test('parseDataUrlImage and assetStore validate inputs and block traversal', async () => {
  const parsed = parseDataUrlImage(TINY_PNG_DATA_URL);
  assert.equal(parsed.mimeType, 'image/png');
  assert.ok(parsed.base64.length > 0);

  assert.throws(() => parseDataUrlImage('data:text/plain;base64,SGVsbG8='), /PNG、JPG 或 WebP/);

  const tempAssets = await fs.mkdtemp(path.join(os.tmpdir(), 'assets-test-'));
  try {
    const saved = await saveGeneratedAsset(Buffer.from(TINY_PNG_B64, 'base64'), 'image/png', tempAssets);
    assert.match(saved.url, /^\/assets\/img-.*\.png$/);

    const readBack = await readGeneratedAsset(saved.filename, tempAssets);
    assert.equal(readBack.contentType, 'image/png');
    assert.ok(readBack.buffer.length > 0);

    await assert.rejects(() => readGeneratedAsset('../secret.png', tempAssets), /无效的资源文件名/);
    assert.equal(await readGeneratedAsset('img-missing-000.png', tempAssets), null);
  } finally {
    await fs.rm(tempAssets, { recursive: true, force: true });
  }
});

test('designCharacterFromPhoto and createPhotoStorybook generate AI character, story, and illustrations via Gemini mocks', async () => {
  const tempAssets = await fs.mkdtemp(path.join(os.tmpdir(), 'photo-gemini-'));
  const mockFetch = async (url, init) => {
    assert.equal(init.headers['x-goog-api-key'], 'gem-test');
    if (url.includes('gemini-3.1-flash-image')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: 'image/png', data: TINY_PNG_B64 } }]
              }
            }
          ]
        }),
        { status: 200 }
      );
    }

    const reqBody = JSON.parse(init.body);
    const promptText = reqBody.contents?.[0]?.parts?.[0]?.text || '';
    if (promptText.includes("Look at this child's photo")) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: 'Leo',
                      hairStyle: 'short',
                      hairColor: '#2a1f1b',
                      skinTone: '#ffd7ba',
                      outfitColor: '#2e8b8b',
                      outfitDescription: 'a teal explorer jacket',
                      hasGlasses: true,
                      accessory: 'a yellow star badge',
                      personality: 'curious, kind, and brave',
                      visualPrompt: 'a cheerful cartoon boy Leo with short dark hair, glasses, and a teal jacket'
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

    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: 'Leo and the Star Garden',
                    pages: [
                      {
                        pageNumber: 1,
                        sceneTitle: 'Garden Gate',
                        plotStage: '开端',
                        sentences: [{ text: 'Leo opens the shiny garden gate.', chineseHint: 'Leo 打开了闪亮的花园大门。' }]
                      },
                      {
                        pageNumber: 2,
                        sceneTitle: 'Golden Flower',
                        plotStage: '结局',
                        sentences: [{ text: 'He finds a singing golden flower!', chineseHint: '他发现了一朵会唱歌的金色花朵！' }]
                      }
                    ]
                  })
                }
              ]
            }
          }
        ]
      }),
      { status: 200 }
    );
  };

  try {
    const handler = createRequestHandler({
      assetDir: tempAssets,
      env: { GEMINI_API_KEY: 'gem-test', GEMINI_MODEL: 'gemini-3.8-flash' },
      fetchImpl: mockFetch
    });

    // Step 1: Design character endpoint (must not leak internal base64)
    const charRes = await invoke(handler, {
      method: 'POST',
      url: '/api/ai/design-character',
      body: {
        photoDataUrl: TINY_PNG_DATA_URL,
        childName: 'Leo',
        artStyle: 'watercolor',
        ageGroup: '6-8'
      }
    });
    assert.equal(charRes.statusCode, 200);
    const charJson = JSON.parse(charRes.text);
    assert.equal(charJson.characterProfile.name, 'Leo');
    assert.equal(charJson.characterProfile.hasGlasses, true);
    assert.match(charJson.avatarUrl, /^\/assets\/img-.*\.png$/);
    assert.equal(charJson.avatarImageData, undefined);

    // Step 2: Full photo storybook endpoint
    const bookRes = await invoke(handler, {
      method: 'POST',
      url: '/api/ai/photo-storybook',
      body: {
        photoDataUrl: TINY_PNG_DATA_URL,
        childName: 'Leo',
        topic: 'star garden',
        artStyle: 'watercolor',
        ageGroup: '6-8',
        difficulty: 'beginner',
        pageCount: 2
      }
    });
    assert.equal(bookRes.statusCode, 200);
    const bookJson = JSON.parse(bookRes.text);
    assert.equal(bookJson.book.title, 'Leo and the Star Garden');
    assert.equal(bookJson.book.pages.length, 2);
    assert.match(bookJson.book.pages[0].illustration.imageUrl, /^\/assets\/img-.*\.png$/);
    assert.equal(bookJson.book.characterProfile.name, 'Leo');

    // Step 3: Generated asset URL serves image bytes
    const imgRes = await invoke(handler, { url: bookJson.book.pages[0].illustration.imageUrl });
    assert.equal(imgRes.statusCode, 200);
    assert.equal(imgRes.headers['content-type'], 'image/png');
    assert.ok(imgRes.buffer.length > 0);
  } finally {
    await fs.rm(tempAssets, { recursive: true, force: true });
  }
});

test('offline photo storybook fallback and SVG cartoon illustration rendering work cleanly', async () => {
  const result = await createPhotoStorybook(
    {
      photoDataUrl: TINY_PNG_DATA_URL,
      childName: 'Mia',
      topic: '太空探索',
      ageGroup: '3-5',
      difficulty: 'beginner',
      artStyle: 'pixar3d',
      pageCount: 4,
      traits: { hairStyle: 'twintails', hairColor: '#221814', outfitColor: '#ff7b9c', hasGlasses: true }
    },
    {},
    { env: {} }
  );

  assert.equal(result.storyEngine, 'local');
  assert.equal(result.imageEngine, 'svg-cartoon');
  assert.equal(result.book.pages.length, 4);
  assert.equal(result.book.characterProfile.name, 'Mia');
  assert.equal(result.book.pages[0].illustration.character.hairStyle, 'twintails');

  const avatarSvg = renderCartoonAvatarSvg(result.characterProfile);
  assert.match(avatarSvg, /<svg /);
  assert.match(avatarSvg, /Mia/);

  const pageSvg = renderStoryIllustration(result.book.pages[0].illustration);
  assert.match(pageSvg, /<svg /);

  const aiImgHtml = renderStoryIllustration({ imageUrl: '/assets/img-123.png', pageNumber: 1 });
  assert.match(aiImgHtml, /<img class="story-ai-img" src="\/assets\/img-123\.png"/);

  // Reject unsafe javascript: URLs
  const unsafeFallback = renderStoryIllustration({ imageUrl: 'javascript:alert(1)', theme: 'space', pageNumber: 1 });
  assert.match(unsafeFallback, /<svg /);
  assert.ok(!unsafeFallback.includes('javascript:'));
});
