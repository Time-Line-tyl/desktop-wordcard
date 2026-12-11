'use strict';

const els = {
  card: document.getElementById('card'),
  word: document.getElementById('word'),
  phonetic: document.getElementById('phonetic'),
  bookTag: document.getElementById('book-tag'),
  backWord: document.getElementById('back-word'),
  backPhonetic: document.getElementById('back-phonetic'),
  posTag: document.getElementById('pos-tag'),
  translations: document.getElementById('translations'),
  examples: document.getElementById('examples'),
  errorCard: document.getElementById('error-card')
};

const state = {
  config: null,
  word: null,
  side: 'front',
  timer: null,
  deadline: 0,
  remaining: 0,
  hovered: false
};

function intervalMs() {
  const seconds = Math.max(5, Math.min(60, Number(state.config && state.config.rotateIntervalSec) || 5));
  return seconds * 1000;
}

function clearTimer() {
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

function schedule(ms) {
  clearTimer();
  state.remaining = ms;
  state.deadline = Date.now() + ms;
  if (!state.config || !state.config.autoRotate || state.hovered) return;
  state.timer = setTimeout(handleTimeout, ms);
}

function handleTimeout() {
  state.timer = null;
  if (state.side === 'front') flipToBack();
  else advance();
}

function pauseForHover() {
  if (!state.timer) return;
  clearTimer();
  state.remaining = Math.max(0, state.deadline - Date.now());
}

function resumeFromHover() {
  if (state.hovered || !state.config || !state.config.autoRotate) return;
  if (state.remaining > 0) {
    state.deadline = Date.now() + state.remaining;
    state.timer = setTimeout(handleTimeout, state.remaining);
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function highlight(text, word) {
  const escapedWord = escapeHtml(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escapeHtml(text).replace(new RegExp(`(${escapedWord})`, 'gi'), '<strong>$1</strong>');
}

function renderExamples(result) {
  if (!state.word) return;
  const pos = result && typeof result.pos === 'string' ? result.pos : '';
  els.posTag.textContent = pos;
  els.posTag.classList.toggle('hidden', !pos);
  const examples = result && Array.isArray(result.examples) ? result.examples : [];
  if (examples.length > 0) {
    els.examples.innerHTML = examples
      .map((sentence) => `<p>${highlight(sentence, state.word.w)}</p>`)
      .join('');
    return;
  }
  if (result && result.status === 'no-key') {
    els.examples.textContent = '暂无例句（在设置中填写 Merriam-Webster API Key）';
  } else if (result && result.status === 'error') {
    els.examples.textContent = '例句获取失败，稍后再试';
  } else {
    els.examples.textContent = '暂无例句';
  }
}

async function loadExamples(wordText) {
  let result;
  try {
    result = await window.api.getExamples(wordText);
  } catch (_) {
    result = { status: 'error', examples: [] };
  }
  if (!state.word || state.word.w !== wordText) return;
  renderExamples(result);
}

function applyWord(payload) {
  if (!payload || !payload.word) return;
  state.word = payload.word;
  els.word.textContent = payload.word.w;
  els.phonetic.textContent = payload.word.ph ? `/ ${payload.word.ph} /` : '';
  els.bookTag.textContent = payload.word.book || '';
  els.backWord.textContent = payload.word.w;
  els.backPhonetic.textContent = payload.word.ph ? `/ ${payload.word.ph} /` : '';
  els.posTag.textContent = '';
  els.posTag.classList.add('hidden');
  els.translations.innerHTML = '';
  for (const line of payload.word.tr) {
    const item = document.createElement('li');
    item.textContent = line;
    els.translations.appendChild(item);
  }
  els.examples.textContent = '加载中…';
  loadExamples(payload.word.w);
}

function showFrontImmediately() {
  els.card.classList.add('no-anim');
  els.card.classList.remove('flipped');
  state.side = 'front';
  requestAnimationFrame(() => els.card.classList.remove('no-anim'));
}

function flipToBack() {
  if (!state.word) return;
  state.side = 'back';
  els.card.classList.add('flipped');
  schedule(intervalMs());
}

function flipToFront() {
  state.side = 'front';
  els.card.classList.remove('flipped');
  schedule(intervalMs());
}

function toggleSide() {
  if (!state.word) return;
  if (state.side === 'front') flipToBack();
  else flipToFront();
}

async function advance() {
  let payload;
  try {
    payload = await window.api.nextWord();
  } catch (_) {
    return;
  }
  if (!payload || !payload.word) return;
  showFrontImmediately();
  applyWord(payload);
  schedule(intervalMs());
}

async function submitRating(rating) {
  if (!state.word) return;
  try {
    await window.api.rate(state.word.w, rating);
  } catch (_) { /* 评分失败不阻塞继续浏览 */ }
  advance();
}

function applyConfig(config) {
  document.documentElement.style.setProperty('--alpha', String(config.opacity ?? 0.9));
}

els.card.addEventListener('click', (event) => {
  if (event.target.closest('button')) return;
  toggleSide();
});

document.getElementById('rate-bar').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-rating]');
  if (!button) return;
  submitRating(button.dataset.rating);
});

els.card.addEventListener('mouseenter', () => {
  state.hovered = true;
  pauseForHover();
});

els.card.addEventListener('mouseleave', () => {
  state.hovered = false;
  resumeFromHover();
});

document.getElementById('open-settings').addEventListener('click', () => window.api.openSettings());
document.getElementById('hide-card').addEventListener('click', () => window.api.hideCard());

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space') {
    event.preventDefault();
    toggleSide();
  }
});

window.api.onWordPush((payload) => {
  if (!payload || !payload.word) return;
  showFrontImmediately();
  applyWord(payload);
  schedule(intervalMs());
});

window.api.onConfigChanged((config) => {
  state.config = config;
  applyConfig(config);
  if (state.word) schedule(intervalMs());
});

async function init() {
  let snapshot;
  try {
    snapshot = await window.api.getState();
  } catch (_) {
    snapshot = null;
  }
  if (!snapshot || !snapshot.hasBooks || !snapshot.word || !snapshot.word.word) {
    els.errorCard.classList.remove('hidden');
    return;
  }
  state.config = snapshot.config;
  applyConfig(snapshot.config);
  applyWord(snapshot.word);
  schedule(intervalMs());
}

init();
