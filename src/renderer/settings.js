'use strict';

const BOOKS = [
  { id: 'cet4', label: 'CET-4' },
  { id: 'cet6', label: 'CET-6' },
  { id: 'kaoyan', label: '考研' },
  { id: 'ielts', label: '雅思' },
  { id: 'toefl', label: '托福' }
];

const els = {
  books: document.getElementById('books'),
  autoRotate: document.getElementById('autoRotate'),
  rotateIntervalSec: document.getElementById('rotateIntervalSec'),
  rotateOut: document.getElementById('rotateOut'),
  alwaysOnTop: document.getElementById('alwaysOnTop'),
  opacity: document.getElementById('opacity'),
  opacityOut: document.getElementById('opacityOut'),
  size: document.getElementById('size'),
  openAtLogin: document.getElementById('openAtLogin'),
  mwApiKey: document.getElementById('mwApiKey'),
  mwCollegiateKey: document.getElementById('mwCollegiateKey'),
  save: document.getElementById('save'),
  reset: document.getElementById('reset'),
  status: document.getElementById('status')
};

function buildBooks(selected) {
  els.books.innerHTML = '';
  for (const book of BOOKS) {
    const label = document.createElement('label');
    label.className = 'book';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = book.id;
    input.checked = selected.includes(book.id);
    label.appendChild(input);
    label.appendChild(document.createTextNode(book.label));
    els.books.appendChild(label);
  }
}

function syncOutputs() {
  els.rotateOut.textContent = `${els.rotateIntervalSec.value}s`;
  els.opacityOut.textContent = `${els.opacity.value}%`;
}

function fill(config) {
  buildBooks(config.books || []);
  els.autoRotate.checked = !!config.autoRotate;
  els.rotateIntervalSec.value = String(config.rotateIntervalSec || 5);
  els.alwaysOnTop.checked = !!config.alwaysOnTop;
  els.opacity.value = String(Math.round((config.opacity ?? 0.9) * 100));
  els.size.value = config.size || 'standard';
  els.openAtLogin.checked = !!config.openAtLogin;
  els.mwApiKey.value = config.mwApiKey || '';
  els.mwCollegiateKey.value = config.mwCollegiateKey || '';
  syncOutputs();
}

function flash(message) {
  els.status.textContent = message;
  setTimeout(() => {
    els.status.textContent = '';
  }, 2000);
}

els.rotateIntervalSec.addEventListener('input', syncOutputs);
els.opacity.addEventListener('input', syncOutputs);

els.size.addEventListener('change', async () => {
  const result = await window.api.updateConfig({ size: els.size.value });
  if (result && result.ok) {
    flash('尺寸已应用');
  } else {
    flash('应用失败');
  }
});

els.save.addEventListener('click', async () => {
  const books = Array.from(els.books.querySelectorAll('input:checked')).map((input) => input.value);
  if (books.length === 0) {
    flash('至少保留一个词库');
    return;
  }
  const result = await window.api.updateConfig({
    books,
    autoRotate: els.autoRotate.checked,
    rotateIntervalSec: Number(els.rotateIntervalSec.value),
    alwaysOnTop: els.alwaysOnTop.checked,
    opacity: Number(els.opacity.value) / 100,
    size: els.size.value,
    openAtLogin: els.openAtLogin.checked,
    mwApiKey: els.mwApiKey.value.trim(),
    mwCollegiateKey: els.mwCollegiateKey.value.trim()
  });
  if (result && result.ok) {
    fill(result.config);
    flash('已保存');
  } else {
    flash('保存失败');
  }
});

els.reset.addEventListener('click', async () => {
  if (!window.confirm('确定清空所有学习进度？此操作不可恢复。')) return;
  await window.api.resetProgress();
  flash('进度已清空');
});

(async () => {
  const config = await window.api.getConfig();
  if (config) fill(config);
})();
