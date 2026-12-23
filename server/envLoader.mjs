/**
 * Zero-dependency .env parser & loader.
 */

import fs from 'node:fs';

/**
 * Parse .env formatted text into a key/value record.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseEnvText(text) {
  const result = {};
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }

  return result;
}

/**
 * Load variables from a .env file into targetEnv without overwriting existing keys.
 * @param {string} filePath
 * @param {Record<string, string | undefined>} [targetEnv]
 * @returns {boolean}
 */
export function loadDotEnv(filePath, targetEnv = process.env) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = parseEnvText(raw);
    for (const [k, v] of Object.entries(parsed)) {
      if (targetEnv[k] === undefined) {
        targetEnv[k] = v;
      }
    }
    return true;
  } catch {
    return false;
  }
}
