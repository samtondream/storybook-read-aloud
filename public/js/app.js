import { evaluateReading, getDefaultThreshold } from './core/evaluator.js';
import {
  flattenBookSentences,
  createInitialProgress,
  normalizeProgress,
  canAccessSentence,
  canAccessPage,
  canAdvanceFromCurrent,
  recordReadingAttempt,
  goToSentence,
  advanceSentence,
  goToPage,
  getProgressStats
} from './core/progress.js';
import { parseBookContent, IMPORT_TEMPLATES } from './core/parser.js';
import { generatePictureBook } from './core/generator.js';
import { SAMPLE_BOOKS } from './core/sampleBooks.js';
import { resolveVoiceProfile } from './core/ttsConfig.js';
import { AI_PROVIDERS, listProviderMetadata } from './core/aiConfig.js';
import { renderQRSvg } from './qr.js';
import { renderStoryIllustration, renderCartoonAvatarSvg } from './illustrations.js';
import {
  isRecognitionSupported,
  isSynthesisSupported,
  speakText,
  stopSpeaking,
  createRecognizer,
  playFeedbackSound
} from './speech.js';
import {
  loadCustomBooks,
  saveCustomBook,
  deleteCustomBook,
  loadBookProgress,
  saveBookProgress,
  clearBookProgress,
  loadPrefs,
  savePrefs
} from './storage.js';

const AGE_LABELS = {
  '3-5': '3-5 岁',
  '6-8': '6-8 岁',
  '9-12': '9-12 岁'
};

const DIFF_LABELS = {
  beginner: '基础',
  intermediate: '进阶',
  advanced: '挑战'
};

const SOURCE_LABELS = {
  builtin: '内置精选',
  imported: '导入绘本',
  generated: '智能生成'
};

const state = {
  activeTab: 'library',
  customBooks: loadCustomBooks(),
  activeBookId: null,
  progress: null,
  lastEvaluation: null,
  prefs: loadPrefs(),
  isRecording: false,
  recognizer: null,
  parsedImportPreview: null,
  importFileName: '',
  generatedPreview: null,
  manualPracticeOpen: !isRecognitionSupported(),
  lastVoiceEngineLabel: '✨ 神经网络发音',
  serverInfo: null,
  shareTargetBook: null,
  shareMode: 'app',
  createMode: 'photo',
  photoDataUrl: '',
  designedCharacter: null,
  designedAvatarUrl: null
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, variant = 'info') {
  const area = $('toastArea');
  const el = document.createElement('div');
  el.className = `toast ${variant}`;
  el.textContent = message;
  area.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

function getAllBooks() {
  return [...state.customBooks, ...SAMPLE_BOOKS];
}

function getActiveBook() {
  const books = getAllBooks();
  return books.find((b) => b.id === state.activeBookId) || books[0];
}

function buildApiHeaders(includeJson = true) {
  const headers = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (state.prefs.aiProvider) headers['X-AI-Provider'] = state.prefs.aiProvider;
  if (state.prefs.aiModel) headers['X-AI-Model'] = state.prefs.aiModel;
  if (state.prefs.aiApiKey) headers['X-AI-Key'] = state.prefs.aiApiKey;
  if (state.prefs.aiBaseUrl) headers['X-AI-Base-URL'] = state.prefs.aiBaseUrl;
  if (state.prefs.accessCode) headers['X-Access-Code'] = state.prefs.accessCode;
  return headers;
}

async function fetchJsonApi(url, options = {}) {
  const resp = await fetch(url, {
    ...options,
    headers: {
      ...buildApiHeaders(Boolean(options.body)),
      ...(options.headers || {})
    }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    if (resp.status === 401 && data.codeRequired) {
      openAiModal('该服务端开启了好友访问口令，请填写“好友访问口令”后再试。');
    }
    throw new Error(data.error || `请求失败 (${resp.status})`);
  }
  return data;
}

function speakWithCurrentVoice(text, rateOrOptions) {
  const opts = typeof rateOrOptions === 'object' && rateOrOptions !== null
    ? rateOrOptions
    : { rate: rateOrOptions };
  const profile = resolveVoiceProfile(state.prefs.accent, state.prefs.voiceStyle);
  speakText(text, {
    accent: profile.accent,
    voiceStyle: profile.style,
    rate: opts.rate ?? state.prefs.speechRate,
    ttsEngine: state.prefs.ttsEngine || 'auto',
    elevenLabsModel: state.prefs.elevenLabsModel || 'eleven_v4',
    tone: opts.tone ?? state.prefs.elevenLabsTone ?? 'auto',
    plotStage: opts.plotStage || '',
    isSingleWord: Boolean(opts.isSingleWord),
    isBilingual: Boolean(opts.isBilingual),
    customVoiceId: state.prefs.elevenLabsVoiceId || '',
    elevenLabsApiKey: state.prefs.elevenLabsApiKey || '',
    accessCode: state.prefs.accessCode || '',
    onEngine(engine, detail, modelOut) {
      if (engine === 'elevenlabs-v4') {
        state.lastVoiceEngineLabel = `⚡ ElevenLabs ${modelOut || 'V4'} · ${profile.flag}`;
      } else if (engine === 'cache' && String(modelOut || '').startsWith('eleven_')) {
        state.lastVoiceEngineLabel = `⚡ ElevenLabs ${modelOut} (缓存)`;
      } else if (engine === 'edge-neural' || engine === 'openai-tts' || engine === 'cache') {
        state.lastVoiceEngineLabel = `✨ ${profile.flag} ${profile.shortLabel} (${detail || profile.id})`;
      } else if (engine === 'macos-say') {
        state.lastVoiceEngineLabel = `🔊 离线增强 (${detail || profile.macFallbackVoice})`;
      } else {
        state.lastVoiceEngineLabel = `🔈 系统语音 (${detail || profile.accent})`;
      }
      const badge = $('voiceEngineBadge');
      if (badge) badge.textContent = state.lastVoiceEngineLabel;
    }
  });
}

function switchTab(tabName) {
  stopActiveRecording();
  stopSpeaking();
  state.activeTab = tabName;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `view-${tabName}`);
  });

  if (tabName === 'library') renderLibrary();
  if (tabName === 'reader') renderReader();
}

function openBookInReader(bookId) {
  const book = getAllBooks().find((b) => b.id === bookId);
  if (!book) return;
  state.activeBookId = book.id;
  const saved = loadBookProgress(book.id);
  state.progress = normalizeProgress(saved || createInitialProgress(book), book);
  state.lastEvaluation = null;
  $('aiExplainCard').classList.add('hidden');
  $('aiCoachCard').classList.add('hidden');
  switchTab('reader');
}

/* ---------------- LIBRARY ---------------- */

function renderLibrary() {
  const books = getAllBooks();
  $('libraryCountHint').textContent = `共 ${books.length} 本绘本（含 ${state.customBooks.length} 本自建绘本）`;

  const grid = $('libraryGrid');
  grid.innerHTML = books
    .map((book) => {
      const saved = loadBookProgress(book.id);
      const progress = normalizeProgress(saved || createInitialProgress(book), book);
      const stats = getProgressStats(progress, book);
      const firstPage = book.pages[0] || { illustration: { theme: book.theme, pageNumber: 1 } };
      const coverSvg = renderStoryIllustration(firstPage.illustration || { theme: book.theme, pageNumber: 1 }, { compact: true });
      const canDelete = book.source !== 'builtin';

      return `
        <article class="book-card">
          <div class="book-cover">${coverSvg}</div>
          <div class="book-card-body">
            <h3 class="book-card-title">${escapeHtml(book.title)}</h3>
            <div class="book-badges">
              <span class="badge badge-age">${escapeHtml(AGE_LABELS[book.ageGroup] || book.ageGroup)}</span>
              <span class="badge badge-diff">${escapeHtml(DIFF_LABELS[book.difficulty] || book.difficulty)}</span>
              <span class="badge badge-vocab">${escapeHtml(book.vocabLevel || 'A1')}</span>
              <span class="badge badge-source">${escapeHtml(SOURCE_LABELS[book.source] || '绘本')}</span>
            </div>
            <div class="book-card-meta">
              共 ${stats.totalPages} 页 · ${stats.totalSentences} 句 · ⭐ ${stats.totalStars} / ${stats.maxStars}
            </div>
            <div class="book-card-progress">
              <div class="progress-row-small">
                <span>跟读进度</span>
                <span>${stats.passedCount}/${stats.totalSentences} 句 (${stats.percent}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width: ${stats.percent}%"></div>
              </div>
            </div>
            <div class="book-card-actions">
              <button class="btn btn-primary btn-sm" data-open-book="${escapeHtml(book.id)}">
                ${stats.passedCount > 0 && !stats.isCompleted ? '继续跟读' : stats.isCompleted ? '再读一遍' : '开始跟读'}
              </button>
              <button class="btn btn-secondary btn-sm" data-share-book="${escapeHtml(book.id)}" title="生成链接或二维码分享这本绘本">📤</button>
              ${canDelete ? `<button class="btn btn-ghost btn-sm" data-delete-book="${escapeHtml(book.id)}" title="删除这本绘本">🗑️</button>` : ''}
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-open-book]').forEach((btn) => {
    btn.addEventListener('click', () => openBookInReader(btn.dataset.openBook));
  });
  grid.querySelectorAll('[data-share-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = getAllBooks().find((b) => b.id === btn.dataset.shareBook);
      if (target) openShareModal(target, 'book');
    });
  });
  grid.querySelectorAll('[data-delete-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.deleteBook;
      state.customBooks = deleteCustomBook(id);
      if (state.activeBookId === id) {
        state.activeBookId = null;
        state.progress = null;
      }
      renderLibrary();
      showToast('已从书架移除该绘本');
    });
  });
}

/* ---------------- READER ---------------- */

function getEffectiveThreshold(book) {
  if (Number.isFinite(state.prefs.customThreshold)) {
    return state.prefs.customThreshold;
  }
  return getDefaultThreshold(book.difficulty);
}

function renderPronunciationControls() {
  const accent = state.prefs.accent === 'en-GB' ? 'en-GB' : 'en-US';
  $('accentUsBtn').classList.toggle('active', accent === 'en-US');
  $('accentUkBtn').classList.toggle('active', accent === 'en-GB');
  $('voiceStyleSelect').value = state.prefs.voiceStyle || 'story';
  const toneEl = $('voiceToneSelect');
  if (toneEl) toneEl.value = state.prefs.elevenLabsTone || 'auto';
  $('voiceEngineBadge').textContent = state.lastVoiceEngineLabel;
}

function renderReader() {
  const book = getActiveBook();
  if (!book) return;
  state.activeBookId = book.id;

  if (!state.progress || state.progress.bookId !== book.id) {
    const saved = loadBookProgress(book.id);
    state.progress = normalizeProgress(saved || createInitialProgress(book), book);
  }

  const flat = flattenBookSentences(book);
  const stats = getProgressStats(state.progress, book);
  const currentFlat = flat[state.progress.currentIndex] || flat[0];
  const currentPage = book.pages[currentFlat.pageIndex];
  const currentAttempt = state.progress.attempts[currentFlat.globalIndex] || null;
  const pageSentences = flat.filter((item) => item.pageIndex === currentFlat.pageIndex);

  $('readerBookTitle').textContent = book.title;
  $('readerAgeBadge').textContent = AGE_LABELS[book.ageGroup] || book.ageGroup;
  $('readerDiffBadge').textContent = DIFF_LABELS[book.difficulty] || book.difficulty;
  $('readerVocabBadge').textContent = book.vocabLevel || currentPage.vocabDifficulty?.level || 'A1';

  $('readerProgressText').textContent = `已完成 ${stats.passedCount} / ${stats.totalSentences} 句 (${stats.percent}%)`;
  $('readerStarsText').textContent = `⭐ ${stats.totalStars} / ${stats.maxStars}`;
  $('readerProgressFill').style.width = `${stats.percent}%`;

  $('toggleSoundBtn').textContent = state.prefs.soundEnabled ? '🔔 音效开' : '🔕 静音';
  $('toggleSpeedBtn').textContent = `语速: ${state.prefs.speechRate}x`;
  $('thresholdSelect').value = Number.isFinite(state.prefs.customThreshold)
    ? String(state.prefs.customThreshold)
    : 'auto';

  renderPronunciationControls();

  $('readerPagePill').textContent = `第 ${currentPage.pageNumber} / ${book.pages.length} 页`;
  $('readerPlotPill').textContent = `情节：${currentPage.plotStage || '故事推进'}`;
  $('readerSceneTitle').textContent = currentPage.sceneTitle || `Page ${currentPage.pageNumber}`;
  $('readerIllustration').innerHTML = renderStoryIllustration(
    currentPage.illustration || { theme: book.theme, pageNumber: currentPage.pageNumber }
  );

  const vocabInfo = currentPage.vocabDifficulty || {};
  $('readerPageVocabLevel').textContent = `${vocabInfo.level || 'A1'}（平均 ${vocabInfo.avgWordsPerSentence || '-'} 词/句）`;
  const keyWords = Array.isArray(vocabInfo.keyWords) ? vocabInfo.keyWords : [];
  $('readerKeyWords').innerHTML = keyWords.length
    ? keyWords
        .map(
          (kw) => `
          <button type="button" class="vocab-chip" data-speak-word="${escapeHtml(kw.word)}">
            <span>🔊 ${escapeHtml(kw.word)}</span>
            <small>${escapeHtml(kw.tier || '')}</small>
          </button>`
        )
        .join('')
    : '<span class="vocab-tip">本页均为常见基础词</span>';

  $('readerKeyWords').querySelectorAll('[data-speak-word]').forEach((chip) => {
    chip.addEventListener('click', () => {
      speakWithCurrentVoice(chip.dataset.speakWord, { rate: 0.85, isSingleWord: true, tone: 'neutral' });
    });
  });

  $('sentencePills').innerHTML = pageSentences
    .map((item, localIdx) => {
      const att = state.progress.attempts[item.globalIndex];
      const unlocked = canAccessSentence(state.progress, item.globalIndex);
      const isCurrent = item.globalIndex === state.progress.currentIndex;
      const cls = isCurrent ? 'current' : att?.passed ? 'passed' : !unlocked ? 'locked' : '';
      const icon = att?.passed ? '✓ ' : !unlocked ? '🔒 ' : '';
      return `
        <button type="button" class="sentence-pill ${cls}" data-jump-sentence="${item.globalIndex}">
          ${icon}第 ${localIdx + 1} 句
        </button>
      `;
    })
    .join('');

  $('sentencePills').querySelectorAll('[data-jump-sentence]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetIdx = Number(btn.dataset.jumpSentence);
      const res = goToSentence(state.progress, book, targetIdx);
      if (res.blocked) {
        showToast(res.reason, 'warn');
        playFeedbackSound('retry', state.prefs.soundEnabled);
        return;
      }
      state.progress = res.progress;
      state.lastEvaluation = null;
      $('aiExplainCard').classList.add('hidden');
      $('aiCoachCard').classList.add('hidden');
      saveBookProgress(book.id, state.progress);
      renderReader();
    });
  });

  $('sentenceIndexTag').textContent = `总进度 第 ${currentFlat.globalIndex + 1} / ${flat.length} 句`;
  const passTag = $('sentencePassTag');
  if (currentAttempt?.passed) {
    passTag.textContent = `✓ 已通过 (最高 ${currentAttempt.bestAccuracy}%)`;
    passTag.className = 'sentence-pass-tag passed';
  } else {
    passTag.textContent = currentAttempt?.count ? `已试 ${currentAttempt.count} 次 · 待通过` : '待跟读解锁下一句';
    passTag.className = 'sentence-pass-tag';
  }

  const activeWordResults =
    state.lastEvaluation && state.lastEvaluation.targetSentence === currentFlat.sentence.text
      ? state.lastEvaluation.wordResults
      : currentAttempt?.lastWordResults?.length
        ? currentAttempt.lastWordResults
        : null;

  const targetBox = $('targetSentenceBox');
  if (activeWordResults && activeWordResults.length > 0) {
    targetBox.innerHTML = activeWordResults
      .map(
        (wr) => `
        <button type="button" class="word-token ${escapeHtml(wr.status)}" data-word="${escapeHtml(wr.cleanWord)}" title="点击听单词发音">
          ${escapeHtml(wr.word)}
        </button>`
      )
      .join('');
  } else {
    const words = currentFlat.sentence.text.split(/\s+/).filter(Boolean);
    targetBox.innerHTML = words
      .map((w) => {
        const clean = w.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
        return `
          <button type="button" class="word-token" data-word="${escapeHtml(clean || w)}" title="点击听单词发音">
            ${escapeHtml(w)}
          </button>`;
      })
      .join('');
  }

  targetBox.querySelectorAll('[data-word]').forEach((btn) => {
    btn.addEventListener('click', () => speakWithCurrentVoice(btn.dataset.word, { rate: 0.85, isSingleWord: true, tone: 'neutral' }));
  });

  const hintText = $('chineseHintText');
  if (state.prefs.showChineseHint) {
    hintText.textContent = currentFlat.sentence.chineseHint || '（本句暂无中文提示，试试点“AI 讲讲这句”）';
    $('toggleHintBtn').textContent = '隐藏中文提示';
  } else {
    hintText.textContent = '中文提示已隐藏';
    $('toggleHintBtn').textContent = '显示中文提示';
  }

  $('manualPracticeBox').classList.toggle('hidden', !state.manualPracticeOpen);
  if (!isRecognitionSupported()) {
    $('recordBtn').disabled = true;
    $('recordBtnLabel').textContent = '当前浏览器不支持麦克风识别';
  } else {
    $('recordBtn').disabled = false;
    $('recordBtn').classList.toggle('recording', state.isRecording);
    $('recordBtnLabel').textContent = state.isRecording ? '⏹ 点击结束并评测' : '🎤 开始跟读';
  }

  renderFeedbackCard(currentFlat, book);

  $('prevSentenceBtn').disabled = currentFlat.globalIndex === 0;
  const canAdvance = canAdvanceFromCurrent(state.progress, book);
  const isFinalSentence = currentFlat.globalIndex === flat.length - 1;
  const nextBtn = $('nextSentenceBtn');

  if (isFinalSentence) {
    nextBtn.disabled = !currentAttempt?.passed;
    nextBtn.textContent = currentAttempt?.passed ? '🎉 完成全书' : '🔒 通过后完成全书';
  } else {
    nextBtn.disabled = !canAdvance;
    nextBtn.textContent = canAdvance ? '下一句 →' : '🔒 先通过当前句';
  }

  $('readerPageStrip').innerHTML = book.pages
    .map((p, pIdx) => {
      const pageItems = flat.filter((item) => item.pageIndex === pIdx);
      const pageUnlocked = canAccessPage(state.progress, book, pIdx);
      const pageDone = pageItems.length > 0 && pageItems.every((item) => state.progress.attempts[item.globalIndex]?.passed);
      const isCurrentPage = pIdx === currentFlat.pageIndex;
      const cls = isCurrentPage ? 'current' : pageDone ? 'done' : !pageUnlocked ? 'locked' : '';
      const prefix = pageDone ? '✓ ' : !pageUnlocked ? '🔒 ' : '';
      return `
        <button type="button" class="page-strip-btn ${cls}" data-jump-page="${pIdx}">
          ${prefix}P${p.pageNumber} · ${escapeHtml(p.plotStage || p.sceneTitle || '')}
        </button>
      `;
    })
    .join('');

  $('readerPageStrip').querySelectorAll('[data-jump-page]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pIdx = Number(btn.dataset.jumpPage);
      const res = goToPage(state.progress, book, pIdx);
      if (res.blocked) {
        showToast(res.reason, 'warn');
        playFeedbackSound('retry', state.prefs.soundEnabled);
        return;
      }
      state.progress = res.progress;
      state.lastEvaluation = null;
      $('aiExplainCard').classList.add('hidden');
      $('aiCoachCard').classList.add('hidden');
      saveBookProgress(book.id, state.progress);
      renderReader();
    });
  });
}

function renderFeedbackCard(currentFlat, book) {
  const card = $('feedbackCard');
  const evaluation = state.lastEvaluation;
  if (!evaluation || evaluation.targetSentence !== currentFlat.sentence.text) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden', 'passed', 'failed');
  card.classList.add(evaluation.passed ? 'passed' : 'failed');

  const starsStr = evaluation.stars > 0 ? ' ' + '⭐'.repeat(evaluation.stars) : '';
  $('feedbackTitle').textContent = `${evaluation.feedbackTitle}${starsStr}`;
  $('feedbackDetail').textContent = evaluation.feedbackDetail;
  $('feedbackScoreBadge').textContent = `${evaluation.accuracy}%`;
  $('accuracyMeterFill').style.width = `${evaluation.accuracy}%`;
  $('accuracyThresholdMarker').style.left = `${evaluation.threshold}%`;
  $('recognizedTranscriptText').textContent = evaluation.spokenTranscript || '（未识别到有效英文语音）';

  const tipsEl = $('feedbackTipsList');
  tipsEl.innerHTML = evaluation.tips.map((t) => `<li>${escapeHtml(t)}</li>`).join('');

  const flat = flattenBookSentences(book);
  const canGoNext = evaluation.passed && currentFlat.globalIndex < flat.length - 1;
  $('quickNextAfterPassBtn').classList.toggle('hidden', !canGoNext);
}

async function handleAiExplainSentence() {
  const book = getActiveBook();
  const flat = flattenBookSentences(book);
  const currentFlat = flat[state.progress.currentIndex];
  if (!currentFlat) return;

  const box = $('aiExplainCard');
  box.classList.remove('hidden');
  box.innerHTML = '⏳ 正在请 AI 老师讲解这句的词义与句型...';

  try {
    const data = await fetchJsonApi('/api/ai/explain', {
      method: 'POST',
      body: JSON.stringify({
        sentence: currentFlat.sentence.text,
        ageGroup: book.ageGroup,
        accent: state.prefs.accent
      })
    });

    const kwHtml = (data.keyWords || [])
      .map(
        (kw) => `
        <li>
          <strong>${escapeHtml(kw.word)}</strong> ${kw.ipa ? `<code>${escapeHtml(kw.ipa)}</code>` : ''} — ${escapeHtml(kw.meaning)}
          ${kw.example ? `<br/><small>例句：${escapeHtml(kw.example)}</small>` : ''}
        </li>`
      )
      .join('');

    box.innerHTML = `
      <div class="ai-card-head-row">
        <h4>💡 AI 句子讲解 <small>(${escapeHtml(data.engine === 'llm' ? `${data.provider} · ${data.model}` : '离线词汇分析')})</small></h4>
        <button type="button" class="btn btn-secondary btn-sm" id="speakAiExplainBtn">🔊 听双语讲解</button>
      </div>
      <p><strong>句意：</strong>${escapeHtml(data.translation)}</p>
      ${kwHtml ? `<ul class="ai-kw-list">${kwHtml}</ul>` : ''}
      ${data.grammarTip ? `<p><strong>小贴士：</strong>${escapeHtml(data.grammarTip)}</p>` : ''}
    `;

    const speakBtn = $('speakAiExplainBtn');
    if (speakBtn) {
      speakBtn.addEventListener('click', () => {
        const kwText = (data.keyWords || [])
          .slice(0, 3)
          .map((kw) => `${kw.word}，${kw.meaning}`)
          .join('；');
        const bilingualScript = [
          `这句英文的意思是：${data.translation || ''}`,
          currentFlat.sentence.text,
          kwText ? `重点单词有：${kwText}。` : '',
          data.grammarTip ? `小贴士：${data.grammarTip}` : ''
        ]
          .filter(Boolean)
          .join(' ');
        speakWithCurrentVoice(bilingualScript.slice(0, 780), {
          rate: 0.95,
          isBilingual: true,
          tone: 'cheerful'
        });
      });
    }
  } catch (err) {
    box.innerHTML = `<p>讲解加载失败：${escapeHtml(err.message)}</p>`;
  }
}

async function handleAiCoach() {
  const book = getActiveBook();
  const evaluation = state.lastEvaluation;
  if (!evaluation) return;

  const box = $('aiCoachCard');
  box.classList.remove('hidden');
  box.innerHTML = '⏳ 正在生成专属 AI 读音教练点评...';

  try {
    const data = await fetchJsonApi('/api/ai/coach', {
      method: 'POST',
      body: JSON.stringify({
        targetSentence: evaluation.targetSentence,
        spokenTranscript: evaluation.spokenTranscript,
        missedWords: evaluation.missedWords,
        closeWords: evaluation.closeWords,
        accuracy: evaluation.accuracy,
        accent: state.prefs.accent,
        ageGroup: book.ageGroup
      })
    });

    const tipsHtml = (data.wordTips || [])
      .map(
        (wt) => `
        <li>
          <strong>${escapeHtml(wt.word)}</strong>：${escapeHtml(wt.phoneticTip)}
          ${wt.practiceTip ? `<br/><small>练习：${escapeHtml(wt.practiceTip)}</small>` : ''}
        </li>`
      )
      .join('');

    box.innerHTML = `
      <div class="ai-card-head-row">
        <h4>🤖 AI 读音教练 <small>(${escapeHtml(data.engine === 'llm' ? `${data.provider} · ${data.model}` : '离线发音规则')})</small></h4>
        <button type="button" class="btn btn-secondary btn-sm" id="speakAiCoachBtn">🔊 听双语点评</button>
      </div>
      <p><strong>鼓励：</strong>${escapeHtml(data.praise)}</p>
      ${data.summary ? `<p>${escapeHtml(data.summary)}</p>` : ''}
      ${tipsHtml ? `<ul class="ai-kw-list">${tipsHtml}</ul>` : ''}
      ${data.nextStep ? `<p><strong>下一步：</strong>${escapeHtml(data.nextStep)}</p>` : ''}
    `;

    const coachSpeakBtn = $('speakAiCoachBtn');
    if (coachSpeakBtn) {
      coachSpeakBtn.addEventListener('click', () => {
        const wordPart = (data.wordTips || [])
          .slice(0, 3)
          .map((wt) => `${wt.word}：${wt.phoneticTip}`)
          .join('。');
        const bilingualScript = [
          data.praise || '',
          data.summary || '',
          wordPart,
          data.nextStep || ''
        ]
          .filter(Boolean)
          .join(' ');
        speakWithCurrentVoice(bilingualScript.slice(0, 780), {
          rate: 0.95,
          isBilingual: true,
          tone: 'cheerful'
        });
      });
    }
  } catch (err) {
    box.innerHTML = `<p>AI 教练暂不可用：${escapeHtml(err.message)}</p>`;
  }
}

function submitSpokenTranscript(transcript) {
  const book = getActiveBook();
  if (!book || !state.progress) return;
  const flat = flattenBookSentences(book);
  const currentFlat = flat[state.progress.currentIndex];
  if (!currentFlat) return;

  const threshold = getEffectiveThreshold(book);
  const evaluation = evaluateReading(currentFlat.sentence.text, transcript, {
    difficulty: book.difficulty,
    threshold
  });

  const result = recordReadingAttempt(state.progress, book, currentFlat.globalIndex, evaluation);
  state.progress = result.progress;
  state.lastEvaluation = evaluation;
  $('aiCoachCard').classList.add('hidden');
  saveBookProgress(book.id, state.progress);

  if (result.bookJustCompleted) {
    playFeedbackSound('complete', state.prefs.soundEnabled);
    showCompletionModal(book);
  } else if (evaluation.passed) {
    playFeedbackSound('pass', state.prefs.soundEnabled);
    if (result.newlyUnlocked) {
      showToast('朗读通过！已解锁下一句 🎉', 'success');
    }
  } else {
    playFeedbackSound('retry', state.prefs.soundEnabled);
  }

  renderReader();
}

function showCompletionModal(book) {
  const stats = getProgressStats(state.progress, book);
  $('completionSummary').textContent = `你已完成《${book.title}》全部 ${stats.totalSentences} 句英文跟读，共获得 ${stats.totalStars} / ${stats.maxStars} 颗星星！`;
  $('completionModal').classList.remove('hidden');
}

function stopActiveRecording() {
  if (state.recognizer && state.isRecording) {
    try {
      state.recognizer.stop();
    } catch {
      // ignore
    }
  }
  state.isRecording = false;
  $('liveInterimBox').classList.add('hidden');
}

function toggleRecording() {
  if (state.isRecording) {
    stopActiveRecording();
    renderReader();
    return;
  }

  if (!isRecognitionSupported()) {
    state.manualPracticeOpen = true;
    showToast('当前浏览器不支持语音识别，已为你打开无麦克风练习输入框', 'warn');
    renderReader();
    return;
  }

  stopSpeaking();
  let gotFinal = false;

  const recognizer = createRecognizer({
    accent: state.prefs.accent,
    onInterim(text) {
      $('liveInterimBox').classList.remove('hidden');
      $('liveInterimText').textContent = `正在识别：${text}`;
    },
    onFinal(text) {
      gotFinal = true;
      state.isRecording = false;
      $('liveInterimBox').classList.add('hidden');
      submitSpokenTranscript(text);
    },
    onError(message) {
      state.isRecording = false;
      $('liveInterimBox').classList.add('hidden');
      showToast(message, 'warn');
      renderReader();
    },
    onEnd() {
      state.isRecording = false;
      $('liveInterimBox').classList.add('hidden');
      if (!gotFinal) {
        renderReader();
      }
    }
  });

  if (!recognizer) return;
  state.recognizer = recognizer;
  state.isRecording = true;
  $('liveInterimBox').classList.remove('hidden');
  $('liveInterimText').textContent = '请靠近麦克风，大声读出当前英文句子...';
  renderReader();

  try {
    recognizer.start();
  } catch {
    state.isRecording = false;
    $('liveInterimBox').classList.add('hidden');
    showToast('无法启动麦克风识别，请检查浏览器权限或使用无麦克风练习。', 'warn');
    renderReader();
  }
}

/* ---------------- IMPORT & AI ADAPT ---------------- */

function renderBookPreviewHtml(book, extraBadge = '') {
  const totalSentences = book.pages.reduce((sum, p) => sum + p.sentences.length, 0);
  const pagesHtml = book.pages
    .map(
      (p) => `
      <div class="preview-page-item">
        <div class="preview-page-head">
          <strong>第 ${p.pageNumber} 页 · ${escapeHtml(p.sceneTitle || '')} (${escapeHtml(p.plotStage || '')})</strong>
          <span class="badge badge-vocab">${escapeHtml(p.vocabDifficulty?.level || '')}</span>
        </div>
        <div class="preview-page-thumb">
          ${renderStoryIllustration(p.illustration || { theme: book.theme, pageNumber: p.pageNumber }, { compact: true })}
        </div>
        <ol class="preview-page-sentences">
          ${p.sentences
            .map(
              (s) => `
              <li>
                ${escapeHtml(s.text)}
                ${s.chineseHint ? `<span class="preview-zh-sub">${escapeHtml(s.chineseHint)}</span>` : ''}
              </li>`
            )
            .join('')}
        </ol>
      </div>
    `
    )
    .join('');

  return `
    <div class="preview-summary">
      <h3>${escapeHtml(book.title)}</h3>
      <div class="book-badges">
        <span class="badge badge-age">${escapeHtml(AGE_LABELS[book.ageGroup] || book.ageGroup)}</span>
        <span class="badge badge-diff">${escapeHtml(DIFF_LABELS[book.difficulty] || book.difficulty)}</span>
        <span class="badge badge-vocab">${escapeHtml(book.vocabLevel || 'A1')}</span>
        <span class="badge badge-source">${book.pages.length} 页 · ${totalSentences} 句</span>
        ${extraBadge ? `<span class="badge badge-source">${escapeHtml(extraBadge)}</span>` : ''}
      </div>
    </div>
    <div class="preview-pages-list">${pagesHtml}</div>
  `;
}

function handlePreviewImport() {
  const errEl = $('importErrorMsg');
  errEl.classList.add('hidden');

  try {
    const book = parseBookContent($('importRawText').value, {
      filename: state.importFileName,
      title: $('importTitle').value,
      ageGroup: $('importAge').value,
      difficulty: $('importDifficulty').value
    });
    state.parsedImportPreview = book;
    $('importPreviewContainer').className = '';
    $('importPreviewContainer').innerHTML = renderBookPreviewHtml(book);
    $('confirmImportBtn').disabled = false;
  } catch (err) {
    state.parsedImportPreview = null;
    $('confirmImportBtn').disabled = true;
    errEl.textContent = err.message || '解析失败，请检查格式。';
    errEl.classList.remove('hidden');
  }
}

async function handleAiAdaptImport() {
  const errEl = $('importErrorMsg');
  errEl.classList.add('hidden');
  const rawText = $('importRawText').value.trim();
  if (!rawText) {
    errEl.textContent = '请先粘贴需要 AI 改编的英文内容。';
    errEl.classList.remove('hidden');
    return;
  }

  const btn = $('aiAdaptImportBtn');
  btn.disabled = true;
  btn.textContent = '⏳ AI 正在改编难度与配对中文...';

  try {
    const data = await fetchJsonApi('/api/ai/adapt', {
      method: 'POST',
      body: JSON.stringify({
        rawText,
        title: $('importTitle').value.trim(),
        ageGroup: $('importAge').value || '6-8',
        difficulty: $('importDifficulty').value || 'intermediate'
      })
    });
    state.parsedImportPreview = data.book;
    $('importPreviewContainer').className = '';
    const badge = data.engine === 'llm' ? `${data.provider} · ${data.model}` : '规则解析（未配 AI Key）';
    $('importPreviewContainer').innerHTML = renderBookPreviewHtml(data.book, badge);
    $('confirmImportBtn').disabled = false;
  } catch (err) {
    errEl.textContent = err.message || 'AI 改编失败';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ AI 智能改编适龄绘本';
  }
}

function handleConfirmImport() {
  if (!state.parsedImportPreview) handlePreviewImport();
  if (!state.parsedImportPreview) return;

  const book = state.parsedImportPreview;
  state.customBooks = saveCustomBook(book);
  state.parsedImportPreview = null;
  $('confirmImportBtn').disabled = true;
  showToast(`已导入《${book.title}》！`, 'success');
  openBookInReader(book.id);
}

/* ---------------- AUTO CREATE ---------------- */

async function handleGenerateBook() {
  const errEl = $('createErrorMsg');
  errEl.classList.add('hidden');

  const payload = {
    topic: $('createTopic').value.trim(),
    ageGroup: $('createAgeGroup').value,
    difficulty: $('createDifficulty').value,
    heroName: $('createHero').value.trim(),
    pageCount: Number($('createPageCount').value)
  };

  if (!payload.topic) {
    errEl.textContent = '请先输入绘本主题，或点击上方推荐主题标签。';
    errEl.classList.remove('hidden');
    return;
  }

  const btn = $('generateBookBtn');
  btn.disabled = true;
  btn.textContent = '⏳ 正在生成绘本...';

  try {
    let book;
    let engineLabel = '智能模板引擎';

    try {
      const data = await fetchJsonApi('/api/generate-book', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      book = data.book;
      engineLabel = data.engine === 'llm' ? `${data.provider} (${data.model})` : '智能适配引擎';
    } catch {
      book = generatePictureBook(payload);
    }

    state.generatedPreview = book;
    $('createPreviewContainer').className = '';
    $('createPreviewContainer').innerHTML = renderBookPreviewHtml(book, engineLabel);
    $('saveGeneratedBookBtn').classList.remove('hidden');
  } catch (err) {
    errEl.textContent = err.message || '生成绘本失败，请稍后重试。';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ 立即生成绘本';
  }
}

function handleSaveGeneratedBook() {
  if (!state.generatedPreview) return;
  const book = state.generatedPreview;
  state.customBooks = saveCustomBook(book);
  showToast(`绘本《${book.title}》已加入书架！`, 'success');
  openBookInReader(book.id);
}

/* ---------------- PHOTO STORYBOOK STUDIO ---------------- */

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
      .join('')
  );
}

async function processChildPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取照片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('不支持的图片格式'));
      img.onload = () => {
        const maxSide = 768;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        // Sample average top/bottom colors to prefill offline cartoon traits
        try {
          const topData = ctx.getImageData(Math.floor(w * 0.35), Math.floor(h * 0.12), Math.max(1, Math.floor(w * 0.3)), Math.max(1, Math.floor(h * 0.14))).data;
          const botData = ctx.getImageData(Math.floor(w * 0.3), Math.floor(h * 0.72), Math.max(1, Math.floor(w * 0.4)), Math.max(1, Math.floor(h * 0.18))).data;
          const avg = (arr) => {
            let r = 0; let g = 0; let b = 0; let count = 0;
            for (let i = 0; i < arr.length; i += 16) {
              r += arr[i]; g += arr[i + 1]; b += arr[i + 2]; count += 1;
            }
            return count ? rgbToHex(r / count, g / count, b / count) : null;
          };
          const hairHex = avg(topData);
          const outfitHex = avg(botData);
          if (hairHex) $('traitHairColor').value = hairHex;
          if (outfitHex) $('traitOutfitColor').value = outfitHex;
        } catch {
          // ignore canvas sampling issues
        }

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function readPhotoTraits() {
  return {
    hairStyle: $('traitHairStyle').value,
    hairColor: $('traitHairColor').value,
    outfitColor: $('traitOutfitColor').value,
    hasGlasses: $('traitHasGlasses').checked
  };
}

function renderCharacterCard(character, avatarUrl, engineText = '') {
  const card = $('characterCardPreview');
  card.classList.remove('hidden');
  const avatarHtml = avatarUrl
    ? `<img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(character.name)}" />`
    : renderCartoonAvatarSvg(character);

  card.innerHTML = `
    <div class="character-avatar-frame">${avatarHtml}</div>
    <div>
      <div style="font-weight:800;font-size:15px;">主角设定：${escapeHtml(character.name)}</div>
      <div style="font-size:12px;color:#5f554c;margin:4px 0;">性格：${escapeHtml(character.personality || 'curious, kind')}</div>
      <div style="font-size:12px;color:#5f554c;">穿搭：${escapeHtml(character.outfitDescription || '')}</div>
      ${engineText ? `<span class="badge badge-source" style="margin-top:6px;">${escapeHtml(engineText)}</span>` : ''}
    </div>
  `;
}

function setPipelineStep(activeIdx) {
  const bar = $('photoProgressBar');
  if (activeIdx <= 0) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  bar.querySelectorAll('[data-step]').forEach((el) => {
    const step = Number(el.dataset.step);
    el.classList.remove('active', 'done');
    if (step < activeIdx) el.classList.add('done');
    else if (step === activeIdx) el.classList.add('active');
  });
}

async function handleDesignCharacter() {
  const errEl = $('photoErrorMsg');
  errEl.classList.add('hidden');
  const childName = $('photoChildName').value.trim() || 'Sunny';
  const artStyle = $('photoArtStyle').value;
  const ageGroup = $('photoAgeGroup').value;
  const traits = readPhotoTraits();

  const btn = $('designCharacterBtn');
  btn.disabled = true;
  btn.textContent = '🎨 正在设计卡通形象...';

  try {
    let result;
    try {
      result = await fetchJsonApi('/api/ai/design-character', {
        method: 'POST',
        body: JSON.stringify({
          photoDataUrl: state.photoDataUrl,
          childName,
          artStyle,
          ageGroup,
          traits
        })
      });
    } catch {
      result = {
        characterProfile: {
          name: childName,
          artStyle,
          ...traits,
          skinTone: '#ffd7ba',
          personality: 'curious, kind, and brave',
          outfitDescription: 'a cozy colorful storybook sweater'
        },
        avatarUrl: null,
        imageEngine: 'svg-cartoon'
      };
    }

    state.designedCharacter = result.characterProfile;
    state.designedAvatarUrl = result.avatarUrl || null;
    const engineBadge = result.avatarUrl ? `AI 绘本画师 (${result.imageEngine})` : '本地矢量卡通造型';
    renderCharacterCard(state.designedCharacter, state.designedAvatarUrl, engineBadge);
    showToast(`已为 ${state.designedCharacter.name} 设计专属卡通形象！`, 'success');
  } catch (err) {
    errEl.textContent = err.message || '卡通形象设计失败';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '🎨 1. 先设计卡通形象';
  }
}

async function handleGeneratePhotoBook() {
  const errEl = $('photoErrorMsg');
  errEl.classList.add('hidden');

  const childName = $('photoChildName').value.trim() || 'Sunny';
  const topic = $('photoTopic').value.trim() || '神奇森林冒险';
  const artStyle = $('photoArtStyle').value;
  const ageGroup = $('photoAgeGroup').value;
  const difficulty = $('photoDifficulty').value;
  const pageCount = Number($('photoPageCount').value);
  const traits = readPhotoTraits();

  const btn = $('generatePhotoBookBtn');
  btn.disabled = true;
  btn.textContent = '⏳ 正在创作图文绘本...';
  setPipelineStep(1);
  const stepTimer = setTimeout(() => setPipelineStep(2), 1400);
  const stepTimer2 = setTimeout(() => setPipelineStep(3), 3200);

  try {
    let data;
    try {
      data = await fetchJsonApi('/api/ai/photo-storybook', {
        method: 'POST',
        body: JSON.stringify({
          photoDataUrl: state.photoDataUrl,
          childName,
          topic,
          ageGroup,
          difficulty,
          artStyle,
          pageCount,
          traits,
          existingCharacter: state.designedCharacter,
          existingAvatarUrl: state.designedAvatarUrl
        })
      });
    } catch {
      const fallbackChar = state.designedCharacter || {
        name: childName,
        artStyle,
        ...traits,
        skinTone: '#ffd7ba',
        personality: 'curious, kind, and brave',
        outfitDescription: 'a cozy colorful storybook sweater'
      };
      const localBook = generatePictureBook({
        topic,
        ageGroup,
        difficulty,
        heroName: fallbackChar.name,
        pageCount
      });
      localBook.characterProfile = fallbackChar;
      localBook.pages.forEach((p) => {
        p.illustration = { ...p.illustration, artStyle, character: fallbackChar };
      });
      data = {
        book: localBook,
        characterProfile: fallbackChar,
        avatarUrl: null,
        storyEngine: 'local',
        imageEngine: 'svg-cartoon'
      };
    }

    setPipelineStep(4);
    state.designedCharacter = data.characterProfile;
    state.designedAvatarUrl = data.avatarUrl || null;
    state.generatedPreview = data.book;

    const imgBadge = data.imageEngine && data.imageEngine !== 'svg-cartoon' ? `AI 插画 (${data.imageEngine})` : '专属卡通 SVG';
    renderCharacterCard(data.characterProfile, data.avatarUrl, imgBadge);
    $('createPreviewContainer').className = '';
    $('createPreviewContainer').innerHTML = renderBookPreviewHtml(
      data.book,
      `${data.storyEngine === 'llm' ? `${data.provider} 故事` : '智能故事'} · ${imgBadge}`
    );
    $('savePhotoBookBtn').classList.remove('hidden');
    showToast(`专属绘本《${data.book.title}》生成完毕！`, 'success');
  } catch (err) {
    setPipelineStep(0);
    errEl.textContent = err.message || '定制绘本生成失败';
    errEl.classList.remove('hidden');
  } finally {
    clearTimeout(stepTimer);
    clearTimeout(stepTimer2);
    btn.disabled = false;
    btn.textContent = '✨ 2. 一键生成专属图文绘本';
  }
}

/* ---------------- AI SETTINGS MODAL ---------------- */

async function refreshServerInfo() {
  try {
    const resp = await fetch('/api/server-info');
    if (resp.ok) {
      state.serverInfo = await resp.json();
    }
  } catch {
    state.serverInfo = null;
  }
}

function populateAiModelDropdown(providerId, currentModel = '') {
  const meta = AI_PROVIDERS[providerId] || AI_PROVIDERS.auto;
  const select = $('aiModelSelect');
  if (meta.models.length === 0) {
    select.innerHTML = `<option value="">由服务端默认模型或右侧自定义决定</option>`;
  } else {
    select.innerHTML = meta.models
      .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
      .join('');
    if (currentModel && meta.models.includes(currentModel)) {
      select.value = currentModel;
    }
  }
}

async function openAiModal(notice = '') {
  await refreshServerInfo();

  const providers = listProviderMetadata();
  $('aiProviderSelect').innerHTML = providers
    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.label)}</option>`)
    .join('');

  $('aiProviderSelect').value = state.prefs.aiProvider || 'auto';
  populateAiModelDropdown($('aiProviderSelect').value, state.prefs.aiModel);

  const meta = AI_PROVIDERS[$('aiProviderSelect').value];
  $('aiCustomModelInput').value =
    state.prefs.aiModel && !(meta?.models || []).includes(state.prefs.aiModel) ? state.prefs.aiModel : '';
  $('aiBaseUrlInput').value = state.prefs.aiBaseUrl || '';
  $('aiApiKeyInput').value = state.prefs.aiApiKey || '';
  $('accessCodeInput').value = state.prefs.accessCode || '';
  $('ttsEngineSelect').value = state.prefs.ttsEngine || 'auto';
  $('elevenLabsModelSelect').value = state.prefs.elevenLabsModel || 'eleven_v4';
  $('elevenLabsKeyInput').value = state.prefs.elevenLabsApiKey || '';
  $('elevenLabsVoiceIdInput').value = state.prefs.elevenLabsVoiceId || '';
  $('elevenLabsTestResultBox').classList.add('hidden');

  const pillsEl = $('serverProviderPills');
  if (state.serverInfo?.providers) {
    const llmPills = state.serverInfo.providers
      .filter((p) => p.id !== 'auto')
      .map(
        (p) => `<span class="provider-pill ${p.configured ? 'ready' : ''}">
          ${p.configured ? '✓ ' : ''}${escapeHtml(p.shortLabel)}
        </span>`
      )
      .join('');
    const elReady = Boolean(state.serverInfo.elevenLabsConfigured);
    const elPill = `<span class="provider-pill ${elReady ? 'ready' : ''}">${elReady ? '✓ ' : ''}ElevenLabs V4</span>`;
    pillsEl.innerHTML = elPill + llmPills;
  } else {
    pillsEl.innerHTML = '<span class="provider-pill">未连接服务端，可在下方填写个人 Key</span>';
  }

  const testBox = $('aiTestResultBox');
  if (notice) {
    testBox.textContent = notice;
    testBox.className = 'ai-test-result err';
  } else {
    testBox.classList.add('hidden');
  }

  $('aiModal').classList.remove('hidden');
}

function readAiFormIntoPrefs() {
  const provider = $('aiProviderSelect').value;
  const customModel = $('aiCustomModelInput').value.trim();
  const presetModel = $('aiModelSelect').value;
  state.prefs.aiProvider = provider;
  state.prefs.aiModel = customModel || presetModel;
  state.prefs.aiBaseUrl = $('aiBaseUrlInput').value.trim();
  state.prefs.aiApiKey = $('aiApiKeyInput').value.trim();
  state.prefs.accessCode = $('accessCodeInput').value.trim();
  state.prefs.ttsEngine = $('ttsEngineSelect').value || 'auto';
  state.prefs.elevenLabsModel = $('elevenLabsModelSelect').value || 'eleven_v4';
  state.prefs.elevenLabsApiKey = $('elevenLabsKeyInput').value.trim();
  state.prefs.elevenLabsVoiceId = $('elevenLabsVoiceIdInput').value.trim();
  savePrefs(state.prefs);
}

async function handleTestElevenLabsConnection() {
  readAiFormIntoPrefs();
  const box = $('elevenLabsTestResultBox');
  box.textContent = '⏳ 正在测试 ElevenLabs V4 连通性...';
  box.className = 'ai-test-result';

  try {
    const resp = await fetch('/api/tts/test-elevenlabs', {
      method: 'POST',
      headers: {
        ...buildApiHeaders(true),
        ...(state.prefs.elevenLabsApiKey ? { 'X-ElevenLabs-Key': state.prefs.elevenLabsApiKey } : {})
      },
      body: JSON.stringify({})
    });
    const data = await resp.json().catch(() => ({}));
    box.textContent = data.message || (data.ok ? 'ElevenLabs V4 连接成功！' : '连接失败');
    box.className = `ai-test-result ${data.ok ? 'ok' : 'err'}`;
  } catch (err) {
    box.textContent = err.message || '测试失败';
    box.className = 'ai-test-result err';
  }
}

async function handleTestAiConnection() {
  readAiFormIntoPrefs();
  const box = $('aiTestResultBox');
  box.textContent = '⏳ 正在测试大模型连通性...';
  box.className = 'ai-test-result';

  try {
    const data = await fetchJsonApi('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify({})
    });
    box.textContent = data.message || (data.ok ? '连接成功！' : '连接失败');
    box.className = `ai-test-result ${data.ok ? 'ok' : 'err'}`;
  } catch (err) {
    box.textContent = err.message || '测试失败';
    box.className = 'ai-test-result err';
  }
}

/* ---------------- FRIEND SHARE MODAL ---------------- */

function getShareBaseCandidates() {
  const candidates = [];
  if (state.serverInfo?.publicUrl) {
    candidates.push({ label: `🌐 公网地址 (${state.serverInfo.publicUrl})`, url: state.serverInfo.publicUrl.replace(/\/+$/, '') });
  }
  const currentOrigin = window.location.origin;
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(currentOrigin);
  if (!isLocalhost) {
    candidates.push({ label: `🌍 当前访问地址 (${currentOrigin})`, url: currentOrigin });
  }
  for (const lan of state.serverInfo?.lanUrls || []) {
    candidates.push({ label: `📶 局域网 Wi-Fi 地址 (${lan})`, url: lan });
  }
  if (isLocalhost) {
    candidates.push({ label: `💻 本机地址 (${currentOrigin})`, url: currentOrigin });
  }
  return candidates;
}

async function refreshShareLinkAndQr() {
  const baseUrl = $('shareBaseUrlSelect').value || window.location.origin;
  let finalUrl = baseUrl;
  let note = '手机连接同一 Wi-Fi 后用相机扫码即可打开跟读；部署到云端后可直接微信发给异地好友。';

  if (state.shareMode === 'book') {
    const book = state.shareTargetBook || getActiveBook();
    try {
      const data = await fetchJsonApi('/api/share', {
        method: 'POST',
        body: JSON.stringify({ book })
      });
      finalUrl = `${baseUrl}${data.sharePath}`;
      note = `已生成《${book.title}》专属短链接，朋友打开后会自动导入到书架并直接开始跟读。`;
    } catch {
      const compact = btoa(unescape(encodeURIComponent(JSON.stringify(book))));
      finalUrl = `${baseUrl}/#book=${compact}`;
      note = `已生成免服务端书本链接（包含《${book.title}》完整内容）。`;
    }
  }

  $('shareLinkOutput').value = finalUrl;
  $('shareHintNote').textContent = note;

  try {
    $('shareQrBox').innerHTML = renderQRSvg(finalUrl, { size: 176, margin: 3 });
  } catch {
    $('shareQrBox').innerHTML = '<div style="padding:20px;font-size:12px;color:#777;">链接较长，请点击右侧“复制链接”分享</div>';
  }
}

async function openShareModal(targetBook = null, mode = 'app') {
  await refreshServerInfo();
  state.shareTargetBook = targetBook || getActiveBook();
  state.shareMode = mode;

  $('shareModeAppBtn').className = `btn btn-sm ${mode === 'app' ? 'btn-primary' : 'btn-ghost'}`;
  $('shareModeBookBtn').className = `btn btn-sm ${mode === 'book' ? 'btn-primary' : 'btn-ghost'}`;

  const candidates = getShareBaseCandidates();
  $('shareBaseUrlSelect').innerHTML = candidates
    .map((c) => `<option value="${escapeHtml(c.url)}">${escapeHtml(c.label)}</option>`)
    .join('');

  $('shareModal').classList.remove('hidden');
  await refreshShareLinkAndQr();
}

async function checkIncomingSharedBook() {
  const params = new URLSearchParams(window.location.search);
  const shareCode = params.get('share');
  const hash = window.location.hash || '';

  let importedBook = null;
  if (shareCode) {
    try {
      const data = await fetchJsonApi(`/api/share/${encodeURIComponent(shareCode)}`);
      importedBook = data.book;
    } catch (err) {
      showToast(err.message || '读取分享绘本失败', 'warn');
    }
  } else if (hash.startsWith('#book=')) {
    try {
      const raw = decodeURIComponent(escape(atob(hash.slice(6))));
      importedBook = JSON.parse(raw);
    } catch {
      showToast('分享链接数据解析失败', 'warn');
    }
  }

  if (importedBook && Array.isArray(importedBook.pages) && importedBook.pages.length > 0) {
    importedBook.id = `shared-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    state.customBooks = saveCustomBook(importedBook);
    window.history.replaceState({}, '', '/');
    showToast(`已收到朋友分享的绘本《${importedBook.title}》！`, 'success');
    openBookInReader(importedBook.id);
    return true;
  }
  return false;
}

/* ---------------- WIRE EVENTS ---------------- */

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('brandHomeBtn').addEventListener('click', () => switchTab('library'));
  $('quickGoImportBtn').addEventListener('click', () => switchTab('import'));
  $('quickGoCreateBtn').addEventListener('click', () => switchTab('create'));
  $('backToLibraryBtn').addEventListener('click', () => switchTab('library'));

  // Topbar AI & Share
  $('openAiModalBtn').addEventListener('click', () => openAiModal());
  $('closeAiModalBtn').addEventListener('click', () => $('aiModal').classList.add('hidden'));
  $('aiProviderSelect').addEventListener('change', (e) => {
    populateAiModelDropdown(e.target.value);
    const meta = AI_PROVIDERS[e.target.value];
    $('aiBaseUrlInput').placeholder = meta?.defaultBaseUrl || 'https://api.openai.com/v1';
  });
  $('testAiConnBtn').addEventListener('click', handleTestAiConnection);
  $('testElevenLabsBtn').addEventListener('click', handleTestElevenLabsConnection);
  $('previewBilingualV4Btn').addEventListener('click', () => {
    readAiFormIntoPrefs();
    speakWithCurrentVoice(
      '你好！欢迎来到 StorySprout。Today we are going to read a wonderful story together! 안녕하세요, 一起开心学英语吧！',
      { rate: state.prefs.speechRate, isBilingual: true, tone: 'cheerful' }
    );
  });
  $('saveAiConfigBtn').addEventListener('click', () => {
    readAiFormIntoPrefs();
    $('aiModal').classList.add('hidden');
    showToast('AI 与口令配置已保存', 'success');
  });

  $('openShareModalBtn').addEventListener('click', () => openShareModal(getActiveBook(), 'app'));
  $('closeShareModalBtn').addEventListener('click', () => $('shareModal').classList.add('hidden'));
  $('shareModeAppBtn').addEventListener('click', () => {
    state.shareMode = 'app';
    $('shareModeAppBtn').className = 'btn btn-sm btn-primary';
    $('shareModeBookBtn').className = 'btn btn-sm btn-ghost';
    refreshShareLinkAndQr();
  });
  $('shareModeBookBtn').addEventListener('click', () => {
    state.shareMode = 'book';
    $('shareModeAppBtn').className = 'btn btn-sm btn-ghost';
    $('shareModeBookBtn').className = 'btn btn-sm btn-primary';
    refreshShareLinkAndQr();
  });
  $('shareBaseUrlSelect').addEventListener('change', refreshShareLinkAndQr);

  $('copyShareLinkBtn').addEventListener('click', async () => {
    const val = $('shareLinkOutput').value;
    try {
      await navigator.clipboard.writeText(val);
      showToast('分享链接已复制到剪贴板！', 'success');
    } catch {
      $('shareLinkOutput').select();
      document.execCommand('copy');
      showToast('分享链接已复制！', 'success');
    }
  });

  $('nativeShareBtn').addEventListener('click', async () => {
    const url = $('shareLinkOutput').value;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'StorySprout 英文绘本跟读',
          text: '推荐你试试这个逐句跟读英文绘本的小应用！',
          url
        });
      } catch {
        // user cancelled
      }
    } else {
      showToast('当前浏览器不支持系统分享面板，请点击“复制链接”发送给朋友。');
    }
  });

  // US / UK Pronunciation selectors
  const setAccent = (nextAccent) => {
    state.prefs.accent = nextAccent;
    savePrefs(state.prefs);
    const profile = resolveVoiceProfile(nextAccent, state.prefs.voiceStyle);
    state.lastVoiceEngineLabel = `✨ ${profile.flag} ${profile.shortLabel}`;
    renderPronunciationControls();
    showToast(`已切换为${profile.accentLabel} · ${profile.label}`);
  };

  $('accentUsBtn').addEventListener('click', () => setAccent('en-US'));
  $('accentUkBtn').addEventListener('click', () => setAccent('en-GB'));

  $('voiceStyleSelect').addEventListener('change', (e) => {
    state.prefs.voiceStyle = e.target.value;
    savePrefs(state.prefs);
    const profile = resolveVoiceProfile(state.prefs.accent, state.prefs.voiceStyle);
    state.lastVoiceEngineLabel = `✨ ${profile.flag} ${profile.shortLabel}`;
    renderPronunciationControls();
  });

  $('voiceToneSelect').addEventListener('change', (e) => {
    state.prefs.elevenLabsTone = e.target.value;
    savePrefs(state.prefs);
  });

  $('testAccentBtn').addEventListener('click', () => {
    const sampleLine =
      state.prefs.accent === 'en-GB'
        ? "Hello! Today we're going to read a lovely British English story together."
        : "Hi there! Let's read this fun American English storybook together.";
    speakWithCurrentVoice(sampleLine, { rate: state.prefs.speechRate, tone: state.prefs.elevenLabsTone });
  });

  // Reader controls & AI coach/explain
  $('aiExplainBtn').addEventListener('click', handleAiExplainSentence);
  $('aiCoachBtn').addEventListener('click', handleAiCoach);

  $('listenDemoBtn').addEventListener('click', () => {
    const book = getActiveBook();
    const flat = flattenBookSentences(book);
    const current = flat[state.progress.currentIndex];
    if (!current) return;
    if (!isSynthesisSupported()) {
      showToast('当前浏览器不支持语音合成朗读', 'warn');
      return;
    }
    const page = book.pages[current.pageIndex];
    speakWithCurrentVoice(current.sentence.text, {
      rate: state.prefs.speechRate,
      plotStage: page?.plotStage || '',
      tone: state.prefs.elevenLabsTone
    });
  });

  $('toggleSpeedBtn').addEventListener('click', () => {
    state.prefs.speechRate = state.prefs.speechRate === 0.9 ? 0.75 : 0.9;
    savePrefs(state.prefs);
    renderReader();
  });

  $('toggleSoundBtn').addEventListener('click', () => {
    state.prefs.soundEnabled = !state.prefs.soundEnabled;
    savePrefs(state.prefs);
    renderReader();
  });

  $('toggleHintBtn').addEventListener('click', () => {
    state.prefs.showChineseHint = !state.prefs.showChineseHint;
    savePrefs(state.prefs);
    renderReader();
  });

  $('resetProgressBtn').addEventListener('click', () => {
    const book = getActiveBook();
    clearBookProgress(book.id);
    state.progress = createInitialProgress(book);
    state.lastEvaluation = null;
    $('aiExplainCard').classList.add('hidden');
    $('aiCoachCard').classList.add('hidden');
    saveBookProgress(book.id, state.progress);
    showToast('已重置本书进度，回到第 1 句');
    renderReader();
  });

  $('recordBtn').addEventListener('click', toggleRecording);

  $('toggleManualInputBtn').addEventListener('click', () => {
    state.manualPracticeOpen = !state.manualPracticeOpen;
    renderReader();
    if (state.manualPracticeOpen) {
      $('manualTranscriptInput').focus();
    }
  });

  $('submitManualBtn').addEventListener('click', () => {
    submitSpokenTranscript($('manualTranscriptInput').value);
  });

  $('manualTranscriptInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitSpokenTranscript($('manualTranscriptInput').value);
    }
  });

  $('retrySentenceBtn').addEventListener('click', () => {
    state.lastEvaluation = null;
    $('aiCoachCard').classList.add('hidden');
    $('manualTranscriptInput').value = '';
    renderReader();
  });

  const handleGoNext = () => {
    const book = getActiveBook();
    const flat = flattenBookSentences(book);
    if (state.progress.currentIndex === flat.length - 1) {
      if (state.progress.attempts[state.progress.currentIndex]?.passed) {
        showCompletionModal(book);
      } else {
        showToast('请先通过最后一句的朗读校验。', 'warn');
      }
      return;
    }
    const res = advanceSentence(state.progress, book);
    if (res.blocked) {
      showToast(res.reason, 'warn');
      playFeedbackSound('retry', state.prefs.soundEnabled);
      return;
    }
    state.progress = res.progress;
    state.lastEvaluation = null;
    $('aiExplainCard').classList.add('hidden');
    $('aiCoachCard').classList.add('hidden');
    $('manualTranscriptInput').value = '';
    saveBookProgress(book.id, state.progress);
    renderReader();
  };

  $('nextSentenceBtn').addEventListener('click', handleGoNext);
  $('quickNextAfterPassBtn').addEventListener('click', handleGoNext);

  $('prevSentenceBtn').addEventListener('click', () => {
    const book = getActiveBook();
    const res = goToSentence(state.progress, book, state.progress.currentIndex - 1);
    if (!res.blocked) {
      state.progress = res.progress;
      state.lastEvaluation = null;
      $('aiExplainCard').classList.add('hidden');
      $('aiCoachCard').classList.add('hidden');
      saveBookProgress(book.id, state.progress);
      renderReader();
    }
  });

  $('thresholdSelect').addEventListener('change', (e) => {
    state.prefs.customThreshold = e.target.value === 'auto' ? null : Number(e.target.value);
    savePrefs(state.prefs);
    renderReader();
  });

  // Import panel
  document.querySelectorAll('[data-template]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tplKey = btn.dataset.template;
      state.importFileName =
        tplKey === 'json' ? 'sample.json' : tplKey === 'csv' ? 'sample.csv' : tplKey === 'markdown' ? 'sample.md' : 'sample.txt';
      $('importRawText').value = IMPORT_TEMPLATES[tplKey] || '';
      $('importFileName').textContent = `已加载示例模板：${state.importFileName}`;
      handlePreviewImport();
    });
  });

  $('pickImportFileBtn').addEventListener('click', () => $('importFileInput').click());
  $('importFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    state.importFileName = file.name;
    $('importFileName').textContent = `已选择文件：${file.name}`;
    $('importRawText').value = await file.text();
    handlePreviewImport();
  });

  const dropZone = $('importDropZone');
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    state.importFileName = file.name;
    $('importFileName').textContent = `已导入文件：${file.name}`;
    $('importRawText').value = await file.text();
    handlePreviewImport();
  });

  $('previewImportBtn').addEventListener('click', handlePreviewImport);
  $('aiAdaptImportBtn').addEventListener('click', handleAiAdaptImport);
  $('confirmImportBtn').addEventListener('click', handleConfirmImport);

  // Create panel mode toggle & Photo Studio
  $('createModePhotoBtn').addEventListener('click', () => {
    state.createMode = 'photo';
    $('createModePhotoBtn').className = 'btn btn-primary btn-sm';
    $('createModeTopicBtn').className = 'btn btn-ghost btn-sm';
    $('photoStudioFormPanel').classList.remove('hidden');
    $('topicGeneratorFormPanel').classList.add('hidden');
  });
  $('createModeTopicBtn').addEventListener('click', () => {
    state.createMode = 'topic';
    $('createModePhotoBtn').className = 'btn btn-ghost btn-sm';
    $('createModeTopicBtn').className = 'btn btn-primary btn-sm';
    $('photoStudioFormPanel').classList.add('hidden');
    $('topicGeneratorFormPanel').classList.remove('hidden');
  });

  $('pickChildPhotoBtn').addEventListener('click', () => $('childPhotoInput').click());
  $('childPhotoInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await processChildPhotoFile(file);
      state.photoDataUrl = dataUrl;
      state.designedCharacter = null;
      state.designedAvatarUrl = null;
      $('photoThumbPreview').innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Child photo preview" />`;
      showToast('照片已载入，点击“先设计卡通形象”或直接一键生成绘本');
    } catch (err) {
      showToast(err.message || '照片读取失败', 'warn');
    }
  });

  document.querySelectorAll('.photo-chip[data-photo-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('photoTopic').value = btn.dataset.photoTopic;
    });
  });

  $('designCharacterBtn').addEventListener('click', handleDesignCharacter);
  $('generatePhotoBookBtn').addEventListener('click', handleGeneratePhotoBook);
  $('savePhotoBookBtn').addEventListener('click', handleSaveGeneratedBook);

  // Quick Topic panel
  document.querySelectorAll('.chip-btn[data-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('createTopic').value = btn.dataset.topic;
    });
  });
  $('generateBookBtn').addEventListener('click', handleGenerateBook);
  $('saveGeneratedBookBtn').addEventListener('click', handleSaveGeneratedBook);

  // Completion modal
  $('modalStayBtn').addEventListener('click', () => $('completionModal').classList.add('hidden'));
  $('modalLibraryBtn').addEventListener('click', () => {
    $('completionModal').classList.add('hidden');
    switchTab('library');
  });
}

async function init() {
  bindEvents();
  const books = getAllBooks();
  if (books.length > 0) {
    state.activeBookId = books[0].id;
    const saved = loadBookProgress(books[0].id);
    state.progress = normalizeProgress(saved || createInitialProgress(books[0]), books[0]);
  }
  const profile = resolveVoiceProfile(state.prefs.accent, state.prefs.voiceStyle);
  state.lastVoiceEngineLabel = `✨ ${profile.flag} ${profile.shortLabel}`;
  const openedShared = await checkIncomingSharedBook();
  if (!openedShared) {
    renderLibrary();
  }
}

init();
