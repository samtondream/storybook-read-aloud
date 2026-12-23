/**
 * File-backed shared picture book storage for one-click friend sharing.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const CODE_REGEX = /^[a-zA-Z0-9_-]{4,16}$/;

/**
 * Save a picture book and return a short share code.
 * @param {object} book
 * @param {string} shareDir
 */
export async function saveSharedBook(book, shareDir) {
  if (!book || typeof book !== 'object' || !String(book.title || '').trim()) {
    throw Object.assign(new Error('分享失败：绘本缺少有效标题。'), { statusCode: 400 });
  }
  if (!Array.isArray(book.pages) || book.pages.length === 0) {
    throw Object.assign(new Error('分享失败：绘本至少需要包含 1 页内容。'), { statusCode: 400 });
  }

  await fs.mkdir(shareDir, { recursive: true });
  const code = crypto.randomBytes(6).toString('base64url').slice(0, 8);

  const sanitized = {
    id: String(book.id || `shared-${code}`),
    title: String(book.title).trim().slice(0, 120),
    theme: String(book.theme || 'adventure'),
    ageGroup: String(book.ageGroup || '6-8'),
    difficulty: String(book.difficulty || 'intermediate'),
    vocabLevel: String(book.vocabLevel || 'A1'),
    ...(book.artStyle ? { artStyle: String(book.artStyle) } : {}),
    ...(book.avatarUrl ? { avatarUrl: String(book.avatarUrl) } : {}),
    ...(book.characterProfile ? { characterProfile: book.characterProfile } : {}),
    source: 'imported',
    sharedAt: new Date().toISOString(),
    pages: book.pages
  };

  const targetPath = path.join(shareDir, `${code}.json`);
  await fs.writeFile(targetPath, JSON.stringify(sanitized, null, 2), 'utf-8');

  return {
    code,
    title: sanitized.title,
    pageCount: sanitized.pages.length
  };
}

/**
 * Load a shared picture book by short code (with strict code validation).
 * @param {string} code
 * @param {string} shareDir
 */
export async function loadSharedBook(code, shareDir) {
  const cleanCode = String(code || '').trim();
  if (!CODE_REGEX.test(cleanCode)) {
    throw Object.assign(new Error('分享码格式无效'), { statusCode: 400 });
  }

  const resolvedDir = path.resolve(shareDir);
  const targetPath = path.resolve(resolvedDir, `${cleanCode}.json`);
  if (!targetPath.startsWith(resolvedDir + path.sep)) {
    throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
  }

  try {
    const raw = await fs.readFile(targetPath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}
