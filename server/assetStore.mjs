/**
 * Safe file-backed store for AI-generated cartoon avatars & storybook page illustrations.
 * Raw uploaded child photos are NEVER persisted here — only AI-generated cartoon artwork.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
};

const EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp'
};

const SAFE_ASSET_NAME = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/;

/**
 * Save a generated image buffer into assetDir and return its safe public URL.
 * @param {Buffer} buffer
 * @param {string} mimeType
 * @param {string} assetDir
 */
export async function saveGeneratedAsset(buffer, mimeType, assetDir) {
  const cleanMime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = MIME_TO_EXT[cleanMime];
  if (!ext) {
    throw Object.assign(new Error(`不支持的图片格式：${cleanMime}`), { statusCode: 400 });
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw Object.assign(new Error('生成的图片数据为空'), { statusCode: 400 });
  }

  await fs.mkdir(assetDir, { recursive: true });
  const randomPart = crypto.randomBytes(5).toString('hex');
  const filename = `img-${Date.now()}-${randomPart}.${ext}`;
  const targetPath = path.join(assetDir, filename);
  await fs.writeFile(targetPath, buffer);

  return {
    filename,
    url: `/assets/${filename}`,
    mimeType: cleanMime
  };
}

/**
 * Safely read a generated asset by filename with path-traversal protection.
 * @param {string} filename
 * @param {string} assetDir
 */
export async function readGeneratedAsset(filename, assetDir) {
  const cleanName = String(filename || '').trim();
  if (!SAFE_ASSET_NAME.test(cleanName)) {
    throw Object.assign(new Error('无效的资源文件名'), { statusCode: 400 });
  }

  const resolvedDir = path.resolve(assetDir);
  const resolvedFile = path.resolve(resolvedDir, cleanName);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
  }

  try {
    const buffer = await fs.readFile(resolvedFile);
    const ext = path.extname(cleanName).slice(1).toLowerCase();
    return {
      buffer,
      contentType: EXT_TO_MIME[ext] || 'application/octet-stream'
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}
