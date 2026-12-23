import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { handleRequest } from '../server.mjs';

async function invokeHandler({ method = 'GET', url = '/', body = null }) {
  const req = new PassThrough();
  req.method = method;
  req.url = url;

  const chunks = [];
  let statusCode = 200;
  let headers = {};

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

  const pending = handleRequest(req, res);
  if (body !== null) {
    req.end(typeof body === 'string' ? body : JSON.stringify(body));
  } else {
    req.end();
  }
  await pending;

  const text = Buffer.concat(chunks).toString('utf-8');
  return { statusCode, headers, text };
}

test('HTTP handler serves static assets, blocks traversal, and exposes API endpoints', async () => {
  const home = await invokeHandler({ url: '/' });
  assert.equal(home.statusCode, 200);
  assert.match(home.text, /StorySprout/);

  const css = await invokeHandler({ url: '/styles/main.css' });
  assert.equal(css.statusCode, 200);
  assert.match(css.headers['content-type'] || '', /text\/css/);

  const js = await invokeHandler({ url: '/js/app.js' });
  assert.equal(js.statusCode, 200);
  assert.match(js.headers['content-type'] || '', /javascript/);

  const traversal = await invokeHandler({ url: '/../package.json' });
  assert.ok(traversal.statusCode === 403 || traversal.statusCode === 404);

  const health = await invokeHandler({ url: '/api/health' });
  assert.equal(health.statusCode, 200);
  assert.equal(JSON.parse(health.text).ok, true);

  const gen = await invokeHandler({
    method: 'POST',
    url: '/api/generate-book',
    body: {
      topic: '太空探索',
      ageGroup: '6-8',
      difficulty: 'beginner',
      pageCount: 4
    }
  });
  assert.equal(gen.statusCode, 200);
  const genJson = JSON.parse(gen.text);
  assert.equal(genJson.book.pages.length, 4);
  assert.equal(genJson.book.ageGroup, '6-8');

  const badGen = await invokeHandler({
    method: 'POST',
    url: '/api/generate-book',
    body: { topic: '' }
  });
  assert.equal(badGen.statusCode, 400);
});
