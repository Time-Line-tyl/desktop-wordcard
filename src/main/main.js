'use strict';

const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStore } = require('./store');
const { rate, pickNextWord, buildMergedList } = require('./srs');
const { createExampleService } = require('./mw');

const BOOK_IDS = ['cet4', 'cet6', 'kaoyan', 'ielts', 'toefl'];
const SIZES = {
  compact: { width: 300, height: 200 },
  standard: { width: 340, height: 240 },
  large: { width: 400, height: 300 }
};
const DEFAULT_CONFIG = {
  books: ['cet4'],
  autoRotate: true,
  rotateIntervalSec: 5,
  alwaysOnTop: true,
  opacity: 0.9,
  size: 'standard',
  mwApiKey: '',
  mwCollegiateKey: '',
  openAtLogin: false,
  windowBounds: null
};

let store;
let config;
let progress;
let books = {};
let mergedCache = { key: '', words: [] };
let exampleService;
let cardWindow = null;
let settingsWindow = null;
let tray = null;
let quitting = false;
let lastShownDueWord = null;
let progressSaveTimer = null;

function applyLoginItem() {
  const settings = { openAtLogin: !!config.openAtLogin, path: app.getPath('exe') };
  if (!app.isPackaged) settings.args = [app.getAppPath()];
  app.setLoginItemSettings(settings);
}

function booksKey() {
  return [...config.books].sort().join(',');
}

function getMergedWords() {
  const key = booksKey();
  if (mergedCache.key !== key) {
    mergedCache = { key, words: buildMergedList(config.books, books) };
  }
  return mergedCache.words;
}

function dueCount() {
  const now = Date.now();
  return getMergedWords().reduce((count, word) => {
    const entry = progress.words[word.w.toLowerCase()];
    return entry && entry.due <= now ? count + 1 : count;
  }, 0);
}

function loadBooks() {
  const dir = path.join(app.getAppPath(), 'assets', 'wordbooks');
  const result = {};
  for (const id of BOOK_IDS) {
    try {
      const raw = fs.readFileSync(path.join(dir, `${id}.json`), 'utf8');
      const book = JSON.parse(raw);
      if (book && Array.isArray(book.words) && book.words.length > 0) result[id] = book;
    } catch (err) {
      console.error(`[wordcard] 词库加载失败 ${id}: ${err.message}`);
    }
  }
  books = result;
}

function saveProgressSoon() {
  clearTimeout(progressSaveTimer);
  progressSaveTimer = setTimeout(() => {
    try {
      store.save('progress', progress);
    } catch (err) {
      console.error('[wordcard] 进度保存失败:', err.message);
    }
  }, 300);
}

function nextWordPayload() {
  const words = getMergedWords();
  if (words.length === 0) return { error: 'no-books' };
  const key = booksKey();
  if (progress.cursor.booksKey !== key) {
    progress.cursor = { booksKey: key, nextWord: null };
    lastShownDueWord = null;
  }
  const picked = pickNextWord({
    words,
    progress: progress.words,
    cursor: progress.cursor.nextWord,
    lastShownDueWord,
    now: Date.now()
  });
  if (!picked.word) return { error: 'no-books' };
  progress.cursor.nextWord = picked.nextCursor;
  lastShownDueWord = picked.nextShownDueWord;
  saveProgressSoon();
  return { word: picked.word };
}

function resolveStartPosition(width, height) {
  const saved = config.windowBounds;
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return saved.x < area.x + area.width && saved.x + width > area.x &&
             saved.y < area.y + area.height && saved.y + height > area.y;
    });
    if (visible) return { x: saved.x, y: saved.y };
  }
  const area = screen.getPrimaryDisplay().workArea;
  return { x: area.x + area.width - width - 24, y: area.y + area.height - height - 24 };
}

function applyWindowConfig(win) {
  if (!win || win.isDestroyed()) return;
  const size = SIZES[config.size] || SIZES.standard;
  const bounds = win.getBounds();
  if (bounds.width !== size.width || bounds.height !== size.height) {
    // Windows 上 resizable:false 的窗口重复 setSize 会静默失效，需临时放开
    win.setResizable(true);
    win.setSize(size.width, size.height, false);
    win.setResizable(false);
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    const next = win.getBounds();
    const x = Math.min(Math.max(next.x, area.x), area.x + area.width - size.width);
    const y = Math.min(Math.max(next.y, area.y), area.y + area.height - size.height);
    if (x !== next.x || y !== next.y) win.setPosition(x, y, false);
  }
  win.setAlwaysOnTop(!!config.alwaysOnTop, 'screen-saver');
  win.webContents.send('config-changed', config);
}

function createCardWindow() {
  const size = SIZES[config.size] || SIZES.standard;
  const position = resolveStartPosition(size.width, size.height);
  cardWindow = new BrowserWindow({
    width: size.width,
    height: size.height,
    x: position.x,
    y: position.y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: !!config.alwaysOnTop,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  cardWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  cardWindow.on('moved', () => {
    if (!cardWindow || cardWindow.isDestroyed()) return;
    const bounds = cardWindow.getBounds();
    config.windowBounds = { x: bounds.x, y: bounds.y };
    try {
      store.save('config', config);
    } catch (err) {
      console.error('[wordcard] 窗口位置保存失败:', err.message);
    }
  });

  cardWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      cardWindow.hide();
    }
  });
}

function toggleCard() {
  if (!cardWindow) return;
  if (cardWindow.isVisible()) {
    cardWindow.hide();
  } else {
    cardWindow.show();
    cardWindow.focus();
  }
}

function pushNextWord() {
  if (!cardWindow) return;
  const payload = nextWordPayload();
  cardWindow.webContents.send('word-push', payload);
  if (payload.word) exampleService.prefetch(payload.word.w);
}

function openSettings() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 440,
    height: 560,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'WordCard 设置',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.loadFile(path.join(__dirname, '..', 'renderer', 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function registerShortcuts() {
  const bind = (accelerator, handler) => {
    let ok = false;
    try {
      ok = globalShortcut.register(accelerator, handler);
    } catch (_) {
      ok = false;
    }
    if (!ok && tray) {
      tray.displayBalloon({ title: 'WordCard', content: `快捷键 ${accelerator} 注册失败（可能被占用）` });
    }
  };
  bind('Alt+W', toggleCard);
  bind('Alt+N', pushNextWord);
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(app.getAppPath(), 'assets', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('WordCard');
  const menu = Menu.buildFromTemplate([
    { label: '显示 / 隐藏', click: toggleCard },
    { label: '下一词', click: pushNextWord },
    { label: '设置', click: openSettings },
    { type: 'separator' },
    { label: '退出', click: () => { quitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', toggleCard);
}

function registerIpc() {
  ipcMain.handle('get-state', () => ({
    config,
    word: nextWordPayload(),
    dueCount: dueCount(),
    hasBooks: getMergedWords().length > 0
  }));

  ipcMain.handle('next-word', () => {
    const payload = nextWordPayload();
    if (payload.word) exampleService.prefetch(payload.word.w);
    return payload;
  });

  ipcMain.handle('rate', (_event, word, rating) => {
    const key = String(word || '').toLowerCase();
    if (!key) return { ok: false, dueCount: dueCount() };
    progress.words[key] = rate(progress.words[key], rating, Date.now());
    saveProgressSoon();
    return { ok: true, dueCount: dueCount() };
  });

  ipcMain.handle('get-examples', (_event, word) => exampleService.getExamples(String(word || '')));

  ipcMain.handle('get-config', () => config);

  ipcMain.handle('update-config', (_event, patch) => {
    const next = { ...config, ...(patch || {}) };
    next.books = Array.isArray(next.books) ? next.books.filter((id) => BOOK_IDS.includes(id)) : [];
    if (next.books.length === 0) return { ok: false, config };
    next.rotateIntervalSec = Math.min(60, Math.max(5, Number(next.rotateIntervalSec) || 5));
    next.opacity = Math.min(1, Math.max(0.4, Number(next.opacity) || 0.9));
    next.openAtLogin = !!next.openAtLogin;
    if (!SIZES[next.size]) next.size = 'standard';
    config = next;
    store.save('config', config);
    applyLoginItem();
    if (cardWindow && !cardWindow.isDestroyed()) applyWindowConfig(cardWindow);
    return { ok: true, config };
  });

  ipcMain.handle('reset-progress', () => {
    progress = { words: {}, cursor: { booksKey: null, nextWord: null } };
    lastShownDueWord = null;
    store.save('progress', progress);
    return { ok: true };
  });

  ipcMain.handle('open-settings', () => openSettings());
  ipcMain.handle('hide-card', () => {
    if (cardWindow) cardWindow.hide();
  });
}

function start() {
  app.setAppUserModelId('local.wordcard');

  store = createStore(app.getPath('userData'));
  config = { ...DEFAULT_CONFIG, ...store.load('config', {}) };
  config.books = Array.isArray(config.books) ? config.books.filter((id) => BOOK_IDS.includes(id)) : [];
  if (config.books.length === 0) config.books = ['cet4'];

  progress = store.load('progress', { words: {}, cursor: { booksKey: null, nextWord: null } });
  if (!progress.words || typeof progress.words !== 'object') progress.words = {};
  if (!progress.cursor || typeof progress.cursor !== 'object') {
    progress.cursor = { booksKey: null, nextWord: null };
  }

  loadBooks();
  applyLoginItem();
  exampleService = createExampleService({
    getApiKey: () => config.mwApiKey || '',
    getDictionaryApiKey: () => config.mwCollegiateKey || '',
    loadCache: () => store.load('example-cache', {}),
    saveCache: (data) => store.save('example-cache', data)
  });

  registerIpc();
  createCardWindow();
  createTray();
  registerShortcuts();

  app.on('activate', () => {
    if (cardWindow) cardWindow.show();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (cardWindow) {
      cardWindow.show();
      cardWindow.focus();
    }
  });
  app.whenReady().then(start);
  app.on('window-all-closed', () => { /* 托盘常驻，不退出 */ });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
