/**
 * Browser localStorage persistence for custom picture books, per-book progress, and student preferences.
 */

const KEYS = {
  CUSTOM_BOOKS: 'storybook_ra_custom_books_v1',
  PROGRESS_MAP: 'storybook_ra_progress_v1',
  PREFS: 'storybook_ra_prefs_v1'
};

const DEFAULT_PREFS = {
  speechRate: 0.9,
  accent: 'en-US',
  voiceStyle: 'story',
  ttsEngine: 'auto',
  elevenLabsModel: 'eleven_v4',
  elevenLabsTone: 'auto',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: '',
  showChineseHint: true,
  soundEnabled: true,
  customThreshold: null,
  aiProvider: 'auto',
  aiModel: '',
  aiApiKey: '',
  aiBaseUrl: '',
  accessCode: ''
};

function safeReadJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCustomBooks() {
  const list = safeReadJson(KEYS.CUSTOM_BOOKS, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomBook(book) {
  const books = loadCustomBooks().filter((b) => b.id !== book.id);
  books.unshift(book);
  safeWriteJson(KEYS.CUSTOM_BOOKS, books);
  return books;
}

export function deleteCustomBook(bookId) {
  const books = loadCustomBooks().filter((b) => b.id !== bookId);
  safeWriteJson(KEYS.CUSTOM_BOOKS, books);

  const progressMap = safeReadJson(KEYS.PROGRESS_MAP, {});
  if (progressMap && progressMap[bookId]) {
    delete progressMap[bookId];
    safeWriteJson(KEYS.PROGRESS_MAP, progressMap);
  }
  return books;
}

export function loadBookProgress(bookId) {
  const progressMap = safeReadJson(KEYS.PROGRESS_MAP, {});
  return progressMap?.[bookId] || null;
}

export function saveBookProgress(bookId, progress) {
  const progressMap = safeReadJson(KEYS.PROGRESS_MAP, {});
  progressMap[bookId] = progress;
  safeWriteJson(KEYS.PROGRESS_MAP, progressMap);
}

export function clearBookProgress(bookId) {
  const progressMap = safeReadJson(KEYS.PROGRESS_MAP, {});
  if (progressMap && progressMap[bookId]) {
    delete progressMap[bookId];
    safeWriteJson(KEYS.PROGRESS_MAP, progressMap);
  }
}

export function loadPrefs() {
  const stored = safeReadJson(KEYS.PREFS, {});
  return { ...DEFAULT_PREFS, ...(stored && typeof stored === 'object' ? stored : {}) };
}

export function savePrefs(prefs) {
  safeWriteJson(KEYS.PREFS, { ...DEFAULT_PREFS, ...prefs });
}
