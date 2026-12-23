import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { encodeQRMatrix, renderQRSvg } from '../public/js/qr.js';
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

test('QR generator encodes short LAN URLs and long HTTPS share URLs into valid SVG matrices', () => {
  const m1 = encodeQRMatrix('http://192.168.1.8:3456');
  assert.equal(m1.length, m1[0].length);
  assert.ok(m1.length >= 25);

  const svg = renderQRSvg('https://storysprout-read-aloud.onrender.com/?share=Ab12Cd34', { size: 180 });
  assert.match(svg, /^<svg /);
  assert.match(svg, /<path d="/);
  assert.match(svg, /<\/svg>$/);

  // 93-byte URL uses Version 5 (37x37) and 150-byte URL uses Version 7+ (>=45x45)
  const midMatrix = encodeQRMatrix('https://my-very-long-classroom-storybook-domain.example.com/practice/?share=AbCdEf12&theme=space');
  assert.ok(midMatrix.length >= 37);

  const v7Matrix = encodeQRMatrix('https://classroom-storybook-service-production.example.com/reader/shared-edition/?share=AbCdEf12&accent=en-GB&theme=whispering-woods&ref=friend-invite');
  assert.ok(v7Matrix.length >= 45);
});

test('share endpoints save, retrieve, and validate shared books safely', async () => {
  const tempShareDir = await fs.mkdtemp(path.join(os.tmpdir(), 'share-test-'));
  const handler = createRequestHandler({ shareDir: tempShareDir, env: {} });

  try {
    const sampleBook = {
      id: 'b1',
      title: 'Shared Space Trip',
      theme: 'space',
      ageGroup: '6-8',
      difficulty: 'beginner',
      pages: [
        {
          pageNumber: 1,
          sceneTitle: 'Lift Off',
          plotStage: '开端',
          sentences: [{ id: 's1', text: 'The rocket flies to the moon.', chineseHint: '火箭飞向月亮。' }]
        }
      ]
    };

    const createRes = await invoke(handler, {
      method: 'POST',
      url: '/api/share',
      body: { book: sampleBook }
    });
    assert.equal(createRes.statusCode, 200);
    const created = JSON.parse(createRes.text);
    assert.ok(created.code.length >= 6);
    assert.equal(created.sharePath, `/?share=${created.code}`);

    const getRes = await invoke(handler, { url: `/api/share/${created.code}` });
    assert.equal(getRes.statusCode, 200);
    const loaded = JSON.parse(getRes.text);
    assert.equal(loaded.book.title, 'Shared Space Trip');
    assert.equal(loaded.book.pages.length, 1);

    // Invalid share code & path traversal rejected
    const badCode = await invoke(handler, { url: '/api/share/..%2Fsecret' });
    assert.equal(badCode.statusCode, 400);

    const notFound = await invoke(handler, { url: '/api/share/NoSuch99' });
    assert.equal(notFound.statusCode, 404);
  } finally {
    await fs.rm(tempShareDir, { recursive: true, force: true });
  }
});
