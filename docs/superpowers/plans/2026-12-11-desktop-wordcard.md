# WordCard 桌面单词卡 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个 Windows 桌面悬浮单词卡应用（Electron）：内置考试词库、自动轮播、翻转看释义与 Merriam-Webster 例句、简化间隔重复复习，可托盘常驻并打包为安装包。

**Architecture:** Electron 三进程结构——主进程负责窗口/托盘/快捷键/全部持久化与 M-W 例句请求；preload 通过 contextBridge 暴露最小 IPC；渲染进程为无框架原生 HTML/CSS/JS，负责卡片 UI 与轮播状态机。SRS 调度、出词选择、词表合并为纯函数模块，用 `node:test` 单测。

**Tech Stack:** Electron（latest）、原生 HTML/CSS/JS、Node.js 内置 `node:test` + `node:assert`、electron-builder（NSIS）。

**Spec:** `docs/superpowers/specs/2026-12-11-desktop-wordcard-design.md`

## Global Constraints

- 平台仅 Windows；项目根目录 `G:\desktop-wordcard`。
- 本机未安装 Node.js：统一使用便携版 `D:\nodejs`（Task 0 安装）。**每个命令块先执行 `export PATH="/d/nodejs:$PATH"`。**
- 不开渲染框架、不引第三方运行时依赖（devDependencies 仅 electron、electron-builder）。
- 安全：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；API Key 只存 `app.getPath('userData')/config.json`，绝不进仓库。
- 词库来源固定为 RealKai42/qwerty-learner（GPL-3.0）的 `_T` 词表，README 必须注明来源与许可。
- M-W 例句端点：`https://www.dictionaryapi.com/api/v3/references/learners/json/{word}?key={key}`；例句在 `dt` 数组的 `vis` 项中，文本含 `{it}…{/it}`、`{bc}` 等标记，需清洗。
- 所有文案使用中文界面。
- **Git 提交前置条件**：本机 `user.name` / `user.email` 未配置。执行者不得修改 git config；若用户未提供身份，跳过所有 commit 步骤并在执行记录中标注「未提交」。

---

## Task 0: 环境准备——Node.js 便携版安装到 D 盘

**Files:** 无仓库文件变更（机器级准备）。

**Interfaces:**
- Produces: `D:\nodejs\node.exe`（v26.15.0 LTS）、`D:\nodejs\npm.cmd`，后续所有任务通过 PATH 前缀使用。

- [ ] **Step 0.1: 下载并解压 Node LTS 便携版**

```bash
curl -L --fail --max-time 300 -o "D:/node-v26.15.0-win-x64.zip" "https://nodejs.org/dist/v26.15.0/node-v26.15.0-win-x64.zip"
powershell -NoProfile -Command "Expand-Archive -Path 'D:\node-v26.15.0-win-x64.zip' -DestinationPath 'D:\' -Force; if (Test-Path 'D:\nodejs') { Remove-Item 'D:\nodejs' -Recurse -Force }; Rename-Item 'D:\node-v26.15.0-win-x64' 'nodejs'; Remove-Item 'D:\node-v26.15.0-win-x64.zip'"
```

- [ ] **Step 0.2: 验证**

Run: `"D:/nodejs/node.exe" -v && "D:/nodejs/npm.cmd" -v`
Expected: 输出 `v26.15.0` 与 `11.x`（或更新）的 npm 版本号。

---

## Task 1: 项目脚手架——可启动的空窗口 + 图标资产

**Files:**
- Create: `G:\desktop-wordcard\package.json`
- Create: `G:\desktop-wordcard\.gitignore`
- Create: `G:\desktop-wordcard\electron-builder.yml`
- Create: `G:\desktop-wordcard\src\main\main.js`（最小版，Task 6 重写）
- Create: `G:\desktop-wordcard\src\preload.js`（占位，Task 6 重写）
- Create: `G:\desktop-wordcard\src\renderer\index.html`（占位，Task 7 重写）
- Create: `G:\desktop-wordcard\scripts\make-icons.ps1`

**Interfaces:**
- Produces: 可运行的 Electron 项目骨架；`assets/icon.png`(256)、`assets/tray.png`(32)；`npm start` / `npm test` / `npm run dist` 脚本。

- [ ] **Step 1.1: 创建目录与 package.json**

```json
{
  "name": "wordcard",
  "productName": "WordCard",
  "version": "0.1.0",
  "description": "Desktop word card widget for English vocabulary",
  "private": true,
  "main": "src/main/main.js",
  "scripts": {
    "start": "electron .",
    "test": "node --test test/",
    "fetch:wordbooks": "node scripts/fetch-wordbooks.mjs",
    "icons": "powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-icons.ps1",
    "dist": "electron-builder --win"
  }
}
```

- [ ] **Step 1.2: 创建 .gitignore**

```
node_modules/
dist/
*.log
```

- [ ] **Step 1.3: 安装依赖**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm install --save-dev electron electron-builder
```

排障：若 electron 二进制下载缓慢/失败，改用镜像重试：`ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/" npm install --save-dev electron electron-builder`。

- [ ] **Step 1.4: 最小主进程 + preload + 占位页面**

`src/main/main.js`:

```js
'use strict';

const { app, BrowserWindow } = require('electron');
const path = require('path');

function createCardWindow() {
  const win = new BrowserWindow({
    width: 340,
    height: 240,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

app.whenReady().then(createCardWindow);
app.on('window-all-closed', () => app.quit());
```

`src/preload.js`（占位，Task 6 替换）:

```js
'use strict';
```

`src/renderer/index.html`（占位，Task 7 替换）:

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>WordCard</title>
</head>
<body style="background:rgba(24,27,38,.92);color:#eef1f8;font-family:'Segoe UI','Microsoft YaHei',sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;border-radius:16px;">
  <p>WordCard 脚手架就绪</p>
</body>
</html>
```

- [ ] **Step 1.5: 图标生成脚本**

`scripts/make-icons.ps1`:

```powershell
Add-Type -AssemblyName System.Drawing

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Icon([int]$size, [string]$out) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 74, 130, 255))
  $margin = [Math]::Max(1, $size * 0.02)
  $path = New-RoundedRect $margin $margin ($size - 2 * $margin) ($size - 2 * $margin) ($size * 0.22)
  $g.FillPath($brush, $path)
  $font = New-Object System.Drawing.Font('Segoe UI', ($size * 0.44), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = [System.Drawing.StringAlignment]::Center
  $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
  $rect = New-Object System.Drawing.RectangleF(0, 0, $size, $size)
  $g.DrawString('W', $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root 'assets'
New-Item -ItemType Directory -Force -Path $assets | Out-Null
New-Icon 256 (Join-Path $assets 'icon.png')
New-Icon 32 (Join-Path $assets 'tray.png')
Write-Output 'icons generated'
```

- [ ] **Step 1.6: 生成图标并验证**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm run icons && ls -la assets/
```

Expected: `icon.png`、`tray.png` 存在且字节数 > 1000。

- [ ] **Step 1.7: 填写 electron-builder 配置**

`electron-builder.yml`:

```yaml
appId: local.wordcard
productName: WordCard
directories:
  output: dist
files:
  - src/**/*
  - assets/**/*
  - package.json
  - "!**/*.map"
win:
  target:
    - nsis
  icon: assets/icon.png
nsis:
  oneClick: false
  perMachine: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  shortcutName: WordCard
```

- [ ] **Step 1.8: 启动冒烟**

Run: `cd "G:/desktop-wordcard" && npm start`
Expected: 出现一个无边框深色小窗口，显示「WordCard 脚手架就绪」。关闭窗口后进程退出。

- [ ] **Step 1.9: 提交**

```bash
cd "G:/desktop-wordcard" && git add -A && git commit -m "chore: scaffold Electron wordcard project with icons"
```

（若 git 身份未配置则跳过，以下所有 Task 同此规则。）

---

## Task 2: SRS 纯函数（TDD）

**Files:**
- Create: `G:\desktop-wordcard\src\main\srs.js`
- Test: `G:\desktop-wordcard\test\srs.test.js`

**Interfaces:**
- Produces:
  - `DAY_MS, UNKNOWN_DELAY_MS, FUZZY_DELAY_MS, BOX_INTERVALS_DAYS, MAX_BOX`（常量）
  - `rate(entry, rating, now) → { box, due, lastRating, lastAt }`，`rating ∈ 'know'|'fuzzy'|'unknown'`
  - `pickNextWord({ words, progress, cursor, lastShownDueWord, now }) → { word, nextCursor, nextShownDueWord }`（`word` 为词表项或 `null`；`cursor` 为上次词的小写；`nextShownDueWord` 为刚出过的到期词小写或 `null`）
  - `buildMergedList(selectedIds, bookMap) → [{ w, ph, tr, book }]`，`bookMap[id] = { name, words: [{w,ph,tr}] }`

- [ ] **Step 2.1: 写失败测试**

`test/srs.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { rate, pickNextWord, buildMergedList, DAY_MS, UNKNOWN_DELAY_MS, FUZZY_DELAY_MS } = require('../src/main/srs');

const NOW = 1_800_000_000_000;

test('认识：首次评分间隔 1 天，box 升到 1', () => {
  const entry = rate(undefined, 'know', NOW);
  assert.strictEqual(entry.box, 1);
  assert.strictEqual(entry.due, NOW + DAY_MS);
  assert.strictEqual(entry.lastRating, 'know');
  assert.strictEqual(entry.lastAt, NOW);
});

test('认识：连续评分间隔阶梯 1/2/4/7/15 天，box 封顶 4', () => {
  let entry;
  let cursor = NOW;
  const intervals = [];
  for (let i = 0; i < 6; i += 1) {
    const next = rate(entry, 'know', cursor);
    intervals.push(next.due - cursor);
    cursor = next.due;
    entry = next;
  }
  assert.deepStrictEqual(intervals, [1, 2, 4, 7, 15, 15].map((d) => d * DAY_MS));
  assert.strictEqual(entry.box, 4);
});

test('模糊：box 不变，1 天后再见', () => {
  const entry = rate({ box: 2, due: NOW - 1000 }, 'fuzzy', NOW);
  assert.strictEqual(entry.box, 2);
  assert.strictEqual(entry.due, NOW + FUZZY_DELAY_MS);
  assert.strictEqual(entry.lastRating, 'fuzzy');
});

test('不认识：box 归零，10 分钟后到期', () => {
  const entry = rate({ box: 3, due: NOW - 1000 }, 'unknown', NOW);
  assert.strictEqual(entry.box, 0);
  assert.strictEqual(entry.due, NOW + UNKNOWN_DELAY_MS);
  assert.strictEqual(entry.lastRating, 'unknown');
});

test('非法评分抛错', () => {
  assert.throws(() => rate(undefined, 'maybe', NOW), /invalid rating/);
});

const WORDS = [
  { w: 'alpha', ph: '', tr: ['阿尔法'], book: 'CET-4' },
  { w: 'bravo', ph: '', tr: ['喝彩'], book: 'CET-4' },
  { w: 'charlie', ph: '', tr: ['查理'], book: 'CET-4' }
];

test('到期词优先：按 due 升序，且轮转出词', () => {
  const progress = {
    bravo: { box: 1, due: NOW - 1000 },
    charlie: { box: 1, due: NOW - 2000 }
  };
  const first = pickNextWord({ words: WORDS, progress, cursor: null, lastShownDueWord: null, now: NOW });
  assert.strictEqual(first.word.w, 'charlie');
  assert.strictEqual(first.nextShownDueWord, 'charlie');
  const second = pickNextWord({ words: WORDS, progress, cursor: first.nextCursor, lastShownDueWord: first.nextShownDueWord, now: NOW });
  assert.strictEqual(second.word.w, 'bravo');
  const third = pickNextWord({ words: WORDS, progress, cursor: second.nextCursor, lastShownDueWord: second.nextShownDueWord, now: NOW });
  assert.strictEqual(third.word.w, 'charlie');
});

test('无到期词时按词表顺序循环并回绕', () => {
  const progress = {};
  const first = pickNextWord({ words: WORDS, progress, cursor: null, lastShownDueWord: null, now: NOW });
  assert.strictEqual(first.word.w, 'alpha');
  assert.strictEqual(first.nextCursor, 'alpha');
  const second = pickNextWord({ words: WORDS, progress, cursor: 'alpha', lastShownDueWord: null, now: NOW });
  assert.strictEqual(second.word.w, 'bravo');
  const wrapped = pickNextWord({ words: WORDS, progress, cursor: 'charlie', lastShownDueWord: null, now: NOW });
  assert.strictEqual(wrapped.word.w, 'alpha');
});

test('cursor 不在词表中（词库变更）时从头开始', () => {
  const result = pickNextWord({ words: WORDS, progress: {}, cursor: 'deleted-word', lastShownDueWord: null, now: NOW });
  assert.strictEqual(result.word.w, 'alpha');
});

test('空词表返回 null', () => {
  const result = pickNextWord({ words: [], progress: {}, cursor: null, lastShownDueWord: null, now: NOW });
  assert.strictEqual(result.word, null);
});

test('合并词表：固定顺序、按小写去重、跳过缺失词库', () => {
  const bookMap = {
    cet4: { name: 'CET-4', words: [{ w: 'apple', ph: 'a', tr: ['苹果'] }, { w: 'Word', ph: 'w', tr: ['单词'] }] },
    cet6: { name: 'CET-6', words: [{ w: 'word', ph: 'w2', tr: ['重复'] }, { w: 'banana', ph: 'b', tr: ['香蕉'] }] }
  };
  const merged = buildMergedList(['cet6', 'cet4', 'ielts'], bookMap);
  assert.deepStrictEqual(merged.map((w) => w.w), ['apple', 'Word', 'banana']);
  assert.strictEqual(merged[0].book, 'CET-4');
  assert.strictEqual(merged[2].book, 'CET-6');
});
```

- [ ] **Step 2.2: 运行确认失败**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm test
```

Expected: FAIL，`Cannot find module '../src/main/srs'`。

- [ ] **Step 2.3: 实现 srs.js**

`src/main/srs.js`:

```js
'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_DELAY_MS = 10 * 60 * 1000;
const FUZZY_DELAY_MS = DAY_MS;
const BOX_INTERVALS_DAYS = [1, 2, 4, 7, 15];
const MAX_BOX = 4;
const BOOK_ORDER = ['cet4', 'cet6', 'kaoyan', 'ielts', 'toefl'];
const RATINGS = new Set(['know', 'fuzzy', 'unknown']);

function rate(entry, rating, now) {
  if (!RATINGS.has(rating)) throw new Error(`invalid rating: ${rating}`);
  const box = Math.min(Math.max((entry && entry.box) || 0, 0), MAX_BOX);
  if (rating === 'know') {
    const intervalDays = BOX_INTERVALS_DAYS[box];
    return { box: Math.min(box + 1, MAX_BOX), due: now + intervalDays * DAY_MS, lastRating: rating, lastAt: now };
  }
  if (rating === 'fuzzy') {
    return { box, due: now + FUZZY_DELAY_MS, lastRating: rating, lastAt: now };
  }
  return { box: 0, due: now + UNKNOWN_DELAY_MS, lastRating: rating, lastAt: now };
}

function pickNextWord({ words, progress, cursor, lastShownDueWord, now }) {
  const due = [];
  for (const word of words) {
    const entry = progress[word.w.toLowerCase()];
    if (entry && typeof entry.due === 'number' && entry.due <= now) {
      due.push({ word, due: entry.due, key: word.w.toLowerCase() });
    }
  }
  if (due.length > 0) {
    due.sort((a, b) => (a.due - b.due) || a.key.localeCompare(b.key));
    let picked = due[0];
    if (lastShownDueWord) {
      const index = due.findIndex((item) => item.key === lastShownDueWord);
      if (index !== -1 && due.length > 1) picked = due[(index + 1) % due.length];
    }
    return { word: picked.word, nextCursor: cursor, nextShownDueWord: picked.key };
  }
  if (words.length === 0) return { word: null, nextCursor: cursor, nextShownDueWord: null };
  let index = 0;
  if (cursor) {
    const found = words.findIndex((word) => word.w.toLowerCase() === cursor);
    if (found !== -1) index = (found + 1) % words.length;
  }
  const word = words[index];
  return { word, nextCursor: word.w.toLowerCase(), nextShownDueWord: null };
}

function buildMergedList(selectedIds, bookMap) {
  const known = BOOK_ORDER.filter((id) => selectedIds.includes(id));
  const extra = selectedIds.filter((id) => !BOOK_ORDER.includes(id)).sort();
  const seen = new Set();
  const result = [];
  for (const id of known.concat(extra)) {
    const book = bookMap[id];
    if (!book || !Array.isArray(book.words)) continue;
    for (const word of book.words) {
      const key = String(word.w || '').toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push({
        w: word.w,
        ph: word.ph || '',
        tr: Array.isArray(word.tr) ? word.tr : [],
        book: book.name || id
      });
    }
  }
  return result;
}

module.exports = {
  DAY_MS,
  UNKNOWN_DELAY_MS,
  FUZZY_DELAY_MS,
  BOX_INTERVALS_DAYS,
  MAX_BOX,
  rate,
  pickNextWord,
  buildMergedList
};
```

- [ ] **Step 2.4: 运行确认通过**

Run: `npm test`（同上 PATH 前缀）
Expected: 全部 PASS（10 个测试）。

- [ ] **Step 2.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/main/srs.js test/srs.test.js && git commit -m "feat: add SRS scheduling and word picking pure functions"
```

---

## Task 3: 存储模块 store.js（TDD）

**Files:**
- Create: `G:\desktop-wordcard\src\main\store.js`
- Test: `G:\desktop-wordcard\test\store.test.js`

**Interfaces:**
- Produces: `createStore(dir) → { load(name, fallback), save(name, data) }`。`name` 映射到 `<dir>/<name>.json`；`load` 在文件缺失时返回 `fallback`，JSON 损坏时备份为 `<file>.corrupt-<ts>` 并返回 `fallback`；`save` 通过临时文件 + rename 原子写入。

- [ ] **Step 3.1: 写失败测试**

`test/store.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../src/main/store');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wordcard-store-'));
}

test('保存后可读取', () => {
  const dir = tempDir();
  const store = createStore(dir);
  store.save('progress', { words: { apple: { box: 1 } } });
  assert.deepStrictEqual(store.load('progress', {}), { words: { apple: { box: 1 } } });
});

test('文件缺失返回默认值', () => {
  const store = createStore(tempDir());
  assert.deepStrictEqual(store.load('config', { a: 1 }), { a: 1 });
});

test('JSON 损坏时备份并回退默认值', () => {
  const dir = tempDir();
  const file = path.join(dir, 'progress.json');
  fs.writeFileSync(file, '{broken json');
  const store = createStore(dir);
  assert.deepStrictEqual(store.load('progress', { ok: true }), { ok: true });
  const backups = fs.readdirSync(dir).filter((name) => name.startsWith('progress.json.corrupt-'));
  assert.strictEqual(backups.length, 1);
});

test('目录不存在时自动创建', () => {
  const dir = path.join(tempDir(), 'nested', 'dir');
  const store = createStore(dir);
  store.save('x', { v: 1 });
  assert.ok(fs.existsSync(path.join(dir, 'x.json')));
});
```

- [ ] **Step 3.2: 运行确认失败**

Run: `npm test`
Expected: store 测试 FAIL（模块不存在）。

- [ ] **Step 3.3: 实现 store.js**

`src/main/store.js`:

```js
'use strict';

const fs = require('fs');
const path = require('path');

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });

  function filePath(name) {
    return path.join(dir, `${name}.json`);
  }

  function load(name, fallback) {
    const file = filePath(name);
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        try {
          fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
        } catch (_) { /* 备份失败不阻塞启动 */ }
      }
      return fallback;
    }
  }

  function save(name, data) {
    const file = filePath(name);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  return { load, save };
}

module.exports = { createStore };
```

- [ ] **Step 3.4: 运行确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 3.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/main/store.js test/store.test.js && git commit -m "feat: add atomic JSON store with corruption recovery"
```

---

## Task 4: 词库抓取脚本与内置词库数据

**Files:**
- Create: `G:\desktop-wordcard\scripts\fetch-wordbooks.mjs`
- Create（脚本产物，提交进仓库）: `G:\desktop-wordcard\assets\wordbooks\cet4.json` / `cet6.json` / `kaoyan.json` / `ielts.json` / `toefl.json`
- Test: `G:\desktop-wordcard\test\wordbooks.test.js`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `convertEntries(entries) → [{ w, ph, tr }]`（ESM 导出，供测试）
  - 词库 JSON：`{ id, name, source, words: [{ w, ph, tr }] }`
  - 数据源：`https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/`（镜像备选 jsdelivr），文件 `CET4_T.json`、`CET6_T.json`、`KaoYan_3_T.json`、`IELTS_3_T.json`、`TOEFL_3_T.json`。

- [ ] **Step 4.1: 写失败测试**

`test/wordbooks.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const BOOKS = ['cet4', 'cet6', 'kaoyan', 'ielts', 'toefl'];
const DIR = path.join(__dirname, '..', 'assets', 'wordbooks');

test('convertEntries 映射字段并去重', async () => {
  const { convertEntries } = await import('../scripts/fetch-wordbooks.mjs');
  const words = convertEntries([
    { name: 'apple', trans: ['n. 苹果'], usphone: "'æpl", ukphone: "'æpl" },
    { name: 'Apple ', trans: ['重复项'], usphone: '' },
    { name: '', trans: ['无效'] },
    { name: 'pear', trans: [] },
    { name: 'banana', trans: ['n. 香蕉'], ukphone: 'bə nɑːnə' }
  ]);
  assert.deepStrictEqual(words.map((w) => w.w), ['apple', 'banana']);
  assert.deepStrictEqual(words[0], { w: 'apple', ph: "'æpl", tr: ['n. 苹果'] });
  assert.deepStrictEqual(words[1], { w: 'banana', ph: 'bə nɑːnə', tr: ['n. 香蕉'] });
});

test('内置词库文件完整可解析', () => {
  for (const id of BOOKS) {
    const file = path.join(DIR, `${id}.json`);
    assert.ok(fs.existsSync(file), `缺少 ${id}.json，先运行 npm run fetch:wordbooks`);
    const book = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.strictEqual(book.id, id);
    assert.ok(Array.isArray(book.words) && book.words.length >= 500, `${id} 词数不足 500`);
    const withPh = book.words.filter((w) => typeof w.ph === 'string' && w.ph.length > 0).length;
    assert.ok(withPh / book.words.length >= 0.5, `${id} 音标覆盖率低于 50%`);
    for (const word of book.words.slice(0, 100)) {
      assert.ok(typeof word.w === 'string' && word.w.length > 0);
      assert.ok(Array.isArray(word.tr) && word.tr.length > 0);
    }
  }
});
```

- [ ] **Step 4.2: 运行确认失败**

Run: `npm test`
Expected: `convertEntries` 导入失败 / 词库文件缺失导致 FAIL。

- [ ] **Step 4.3: 实现抓取脚本**

`scripts/fetch-wordbooks.mjs`:

```js
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const SOURCES = [
  { id: 'cet4', name: 'CET-4', file: 'CET4_T.json' },
  { id: 'cet6', name: 'CET-6', file: 'CET6_T.json' },
  { id: 'kaoyan', name: '考研', file: 'KaoYan_3_T.json' },
  { id: 'ielts', name: '雅思', file: 'IELTS_3_T.json' },
  { id: 'toefl', name: '托福', file: 'TOEFL_3_T.json' }
];

const MIRRORS = [
  (file) => `https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/${file}`,
  (file) => `https://cdn.jsdelivr.net/gh/RealKai42/qwerty-learner@master/public/dicts/${file}`
];

const SOURCE_NOTE = 'https://github.com/RealKai42/qwerty-learner (GPL-3.0)';

export function convertEntries(entries) {
  const seen = new Set();
  const words = [];
  for (const entry of Array.isArray(entries) ? entries : []) {
    const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    const tr = Array.isArray(entry.trans)
      ? entry.trans.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
      : [];
    if (tr.length === 0) continue;
    seen.add(key);
    const ph = [entry.usphone, entry.ukphone].find((p) => typeof p === 'string' && p.trim()) || '';
    words.push({ w: name, ph: ph.trim(), tr });
  }
  return words;
}

async function download(file) {
  let lastError;
  for (const mirror of MIRRORS) {
    try {
      const response = await fetch(mirror(file), { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function main() {
  mkdirSync(join(ROOT, 'assets', 'wordbooks'), { recursive: true });
  let succeeded = 0;
  for (const source of SOURCES) {
    try {
      const entries = await download(source.file);
      const words = convertEntries(entries);
      if (words.length === 0) throw new Error('转换后为空');
      const book = { id: source.id, name: source.name, source: SOURCE_NOTE, words };
      writeFileSync(join(ROOT, 'assets', 'wordbooks', `${source.id}.json`), JSON.stringify(book));
      console.log(`${source.id}: ${words.length} words`);
      succeeded += 1;
    } catch (err) {
      console.error(`${source.id}: 失败 - ${err.message}`);
    }
  }
  if (succeeded === 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
```

- [ ] **Step 4.4: 运行抓取脚本**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm run fetch:wordbooks && ls -la assets/wordbooks/
```

Expected: 输出 5 行 `<id>: <N> words`（每库 ≥500，实际应为数千），目录下 5 个 json 文件。

- [ ] **Step 4.5: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS。（若音标覆盖率断言失败，先打印实际比例再决定是否放宽阈值并记录原因。）

- [ ] **Step 4.6: 提交**

```bash
cd "G:/desktop-wordcard" && git add scripts/fetch-wordbooks.mjs assets/wordbooks test/wordbooks.test.js && git commit -m "feat: fetch and bundle open exam wordbooks with validation"
```

---

## Task 5: M-W 例句模块 mw.js（TDD）

**Files:**
- Create: `G:\desktop-wordcard\src\main\mw.js`
- Test: `G:\desktop-wordcard\test\mw.test.js`

**Interfaces:**
- Produces:
  - `cleanMarkup(text) → string`：清洗 `{it}…{/it}`、`{bc}`、`{dxt|word||}` 等 M-W 标记。
  - `extractExamples(payload, max = 2) → string[]`：递归收集所有 `["vis", [{t}]]` 中的例句。
  - `createExampleService({ getApiKey, loadCache, saveCache, fetchImpl?, timeoutMs? }) → { getExamples(word), prefetch(word) }`；`getExamples` 返回 `{ examples, status: 'ok'|'none'|'no-key'|'error', cached }`。缓存键为小写单词；成功与查无结果都缓存；网络失败/未配置 key 不缓存；同词并发请求合并。

- [ ] **Step 5.1: 写失败测试**

`test/mw.test.js`:

```js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { cleanMarkup, extractExamples, createExampleService } = require('../src/main/mw');

const SAMPLE_PAYLOAD = [
  {
    def: [
      {
        sseq: [[['sense', {
          dt: [
            ['text', '{bc}a round fruit with red skin'],
            ['vis', [
              { t: 'crisp juicy {it}apples{/it}' },
              { t: 'a bad/rotten {it}apple{/it} {dx}see {dxt|fruit||}{/dx}' },
              { t: 'crisp juicy {it}apples{/it}' }
            ]]
          ]
        }]]]
      }
    ]
  }
];

test('cleanMarkup 清洗词典标记', () => {
  assert.strictEqual(cleanMarkup('a {it}word{/it} {bc}and more'), 'a word and more');
  assert.strictEqual(cleanMarkup('see {dxt|crab apple||}{/dx}'), 'see crab apple');
});

test('extractExamples 提取并清洗、去重、限量 2 条', () => {
  const examples = extractExamples(SAMPLE_PAYLOAD);
  assert.deepStrictEqual(examples, [
    'crisp juicy apples',
    'a bad/rotten apple see fruit'
  ]);
});

test('无 key 时返回 no-key 且不发请求', async () => {
  let calls = 0;
  const service = createExampleService({
    getApiKey: () => '',
    loadCache: () => ({}),
    saveCache: () => {},
    fetchImpl: async () => { calls += 1; throw new Error('should not fetch'); }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'no-key');
  assert.strictEqual(calls, 0);
});

test('缓存命中直接返回', async () => {
  const cache = { apple: { examples: ['an apple a day'], status: 'ok', fetchedAt: 1 } };
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => cache,
    saveCache: () => {},
    fetchImpl: async () => { throw new Error('should not fetch'); }
  });
  const result = await service.getExamples('Apple');
  assert.strictEqual(result.cached, true);
  assert.deepStrictEqual(result.examples, ['an apple a day']);
});

test('请求成功缓存并返回，查无结果也缓存', async () => {
  const saved = [];
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => ({}),
    saveCache: (data) => saved.push(data),
    fetchImpl: async () => ({ ok: true, json: async () => SAMPLE_PAYLOAD })
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'ok');
  assert.strictEqual(result.examples.length, 2);
  assert.strictEqual(saved.length, 1);
  assert.ok(saved[0].apple && saved[0].apple.status === 'ok');
});

test('返回字符串数组视为查无结果并缓存 none', async () => {
  const saved = [];
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => ({}),
    saveCache: (data) => saved.push(data),
    fetchImpl: async () => ({ ok: true, json: async () => ['applesauce', 'applejack'] })
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'none');
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0].apple.status, 'none');
});

test('网络错误不缓存', async () => {
  const saved = [];
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => ({}),
    saveCache: (data) => saved.push(data),
    fetchImpl: async () => { throw new Error('offline'); }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'error');
  assert.strictEqual(saved.length, 0);
});

test('并发同词请求合并为一次', async () => {
  let calls = 0;
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => ({}),
    saveCache: () => {},
    fetchImpl: async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { ok: true, json: async () => SAMPLE_PAYLOAD };
    }
  });
  const [a, b] = await Promise.all([service.getExamples('apple'), service.getExamples('Apple')]);
  assert.strictEqual(calls, 1);
  assert.deepStrictEqual(a.examples, b.examples);
});
```

- [ ] **Step 5.2: 运行确认失败**

Run: `npm test`
Expected: mw 测试 FAIL（模块不存在）。

- [ ] **Step 5.3: 实现 mw.js**

`src/main/mw.js`:

```js
'use strict';

const API_BASE = 'https://www.dictionaryapi.com/api/v3/references/learners/json/';

function cleanMarkup(text) {
  return String(text)
    .replace(/\{(?:dxt|sx|a_link|i_link|d_link)\|([^|}]*)[^}]*\}/g, '$1')
    .replace(/\{bc\}/g, ' ')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractExamples(payload, max = 2) {
  const found = [];
  const walk = (node) => {
    if (Array.isArray(node)) {
      if (node.length === 2 && node[0] === 'vis' && Array.isArray(node[1])) {
        for (const item of node[1]) {
          if (item && typeof item.t === 'string') {
            const text = cleanMarkup(item.t);
            if (text && !found.includes(text)) found.push(text);
          }
        }
      }
      for (const child of node) walk(child);
    } else if (node && typeof node === 'object') {
      for (const value of Object.values(node)) walk(value);
    }
  };
  walk(payload);
  return found.slice(0, max);
}

function createExampleService({ getApiKey, loadCache, saveCache, fetchImpl = globalThis.fetch, timeoutMs = 8000 }) {
  const inflight = new Map();

  async function requestWord(word, apiKey) {
    const attempts = [word];
    const lower = word.toLowerCase();
    if (lower !== word) attempts.push(lower);
    for (const attempt of attempts) {
      const url = `${API_BASE}${encodeURIComponent(attempt)}?key=${encodeURIComponent(apiKey)}`;
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload) || payload.length === 0) continue;
      if (payload.every((item) => typeof item === 'string')) continue;
      const examples = extractExamples(payload);
      return { examples, status: examples.length > 0 ? 'ok' : 'none' };
    }
    return { examples: [], status: 'none' };
  }

  async function getExamples(word) {
    const key = String(word || '').toLowerCase();
    if (!key) return { examples: [], status: 'none', cached: false };
    const cache = loadCache();
    if (cache[key]) {
      return { examples: cache[key].examples, status: cache[key].status, cached: true };
    }
    if (!getApiKey()) return { examples: [], status: 'no-key', cached: false };
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        try {
          const result = await requestWord(word, getApiKey());
          const latest = loadCache();
          latest[key] = { examples: result.examples, status: result.status, fetchedAt: Date.now() };
          saveCache(latest);
          return { examples: result.examples, status: result.status, cached: false };
        } catch (err) {
          return { examples: [], status: 'error', error: String((err && err.message) || err), cached: false };
        } finally {
          inflight.delete(key);
        }
      })());
    }
    return inflight.get(key);
  }

  function prefetch(word) {
    getExamples(word).catch(() => {});
  }

  return { getExamples, prefetch };
}

module.exports = { API_BASE, cleanMarkup, extractExamples, createExampleService };
```

注意：缓存「查无结果」的 `none` 是刻意行为（spec §5.5），但 `no-key` 与网络失败不写缓存。

- [ ] **Step 5.4: 运行确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 5.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/main/mw.js test/mw.test.js && git commit -m "feat: add Merriam-Webster example lookup with cache and fallbacks"
```

---

## Task 6: 主进程完整接线 + preload API + IPC 探针验证

**Files:**
- Modify（重写）: `G:\desktop-wordcard\src\main\main.js`
- Modify（重写）: `G:\desktop-wordcard\src\preload.js`
- Create: `G:\desktop-wordcard\src\renderer\probe.js`
- Modify: `G:\desktop-wordcard\src\renderer\index.html`（临时探针页，Task 7 替换）

**Interfaces:**
- Consumes: `srs.js`（`rate/pickNextWord/buildMergedList`）、`store.js`（`createStore`）、`mw.js`（`createExampleService`）、`assets/wordbooks/*.json`、`assets/tray.png`。
- Produces（IPC channels，Task 7/8 与设置页依赖）:
  - `get-state` → `{ config, word, dueCount, hasBooks }`（`word` 为 `{ word: {w,ph,tr,book} }` 或 `{ error: 'no-books' }`）
  - `next-word` → 同上 `word` 形状；`rate(word, rating)` → `{ ok, dueCount }`；`get-examples(word)` → `{ examples, status, cached }`
  - `update-config(patch)` → `{ ok, config }`；`get-config` → `config`；`reset-progress` → `{ ok }`；`open-settings`；`hide-card`
  - 推送：`word-push`（`{ word }`）、`config-changed`（`config`）
- Produces（preload `window.api`）: `getState, nextWord, rate, getExamples, getConfig, updateConfig, openSettings, resetProgress, hideCard, onWordPush(cb), onConfigChanged(cb)`

- [ ] **Step 6.1: 重写 preload.js**

`src/preload.js`:

```js
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('get-state'),
  nextWord: () => ipcRenderer.invoke('next-word'),
  rate: (word, rating) => ipcRenderer.invoke('rate', word, rating),
  getExamples: (word) => ipcRenderer.invoke('get-examples', word),
  getConfig: () => ipcRenderer.invoke('get-config'),
  updateConfig: (patch) => ipcRenderer.invoke('update-config', patch),
  openSettings: () => ipcRenderer.invoke('open-settings'),
  resetProgress: () => ipcRenderer.invoke('reset-progress'),
  hideCard: () => ipcRenderer.invoke('hide-card'),
  onWordPush: (callback) => ipcRenderer.on('word-push', (_event, payload) => callback(payload)),
  onConfigChanged: (callback) => ipcRenderer.on('config-changed', (_event, config) => callback(config))
});
```

- [ ] **Step 6.2: 重写 main.js**

`src/main/main.js`（完整最终版；托盘/快捷键/设置窗代码就位，设置页 Task 8 提供）:

```js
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
    win.setSize(size.width, size.height, false);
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
    if (!SIZES[next.size]) next.size = 'standard';
    config = next;
    store.save('config', config);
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
  exampleService = createExampleService({
    getApiKey: () => config.mwApiKey || '',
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
```

- [ ] **Step 6.3: 临时探针页**

`src/renderer/index.html`（Task 7 会整体替换）:

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'" />
  <title>WordCard Probe</title>
</head>
<body style="margin:0;padding:10px;background:#181b26;color:#d6dcea;font:12px Consolas,monospace;height:100vh;box-sizing:border-box;border-radius:16px;">
  <pre id="out" style="white-space:pre-wrap;word-break:break-all;">loading…</pre>
  <button id="next">next</button>
  <button id="rate">rate know</button>
  <button id="ex">examples</button>
  <script src="probe.js"></script>
</body>
</html>
```

`src/renderer/probe.js`:

```js
'use strict';

const out = document.getElementById('out');
let current = null;

function show(label, data) {
  out.textContent = `${label}\n${JSON.stringify(data, null, 2)}`;
}

document.getElementById('next').addEventListener('click', async () => {
  const result = await window.api.nextWord();
  current = result.word;
  show('nextWord', result);
});

document.getElementById('rate').addEventListener('click', async () => {
  show('rate', await window.api.rate(current.w, 'know'));
});

document.getElementById('ex').addEventListener('click', async () => {
  show('examples', await window.api.getExamples(current.w));
});

(async () => {
  const state = await window.api.getState();
  current = state.word && state.word.word;
  show('getState', { config: state.config, word: state.word, dueCount: state.dueCount, hasBooks: state.hasBooks });
})();
```

- [ ] **Step 6.4: 启动并验证 IPC**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm start
```

逐项检查（探针窗口内）：
1. 初始 JSON：`hasBooks: true`，`word.word.w` 为真实单词（如 cancel/explosive 等），`config.books` 为 `["cet4"]`；
2. 点 `next` → 单词变化；
3. 点 `rate know` → 返回 `{"ok": true, ...}`；
4. 点 `examples` → `status: "no-key"`（尚未配置 Key 或配置后未通过设置页保存时）；
5. 点窗口 ×（暂无按钮时按 Alt+F4 不可用——直接点托盘图标可验证托盘存在）。

Expected: 以上 4 项全部符合。退出：托盘右键 → 退出。

- [ ] **Step 6.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/main/main.js src/preload.js src/renderer/index.html src/renderer/probe.js && git commit -m "feat: wire main process state, IPC, tray, shortcuts and preload API"
```

---

## Task 7: 卡片渲染 UI——翻面、轮播状态机、例句、评分

**Files:**
- Modify（重写）: `G:\desktop-wordcard\src\renderer\index.html`
- Create: `G:\desktop-wordcard\src\renderer\style.css`
- Create: `G:\desktop-wordcard\src\renderer\app.js`
- Delete: `G:\desktop-wordcard\src\renderer\probe.js`

**Interfaces:**
- Consumes: `window.api`（Task 6 全部方法）、`word-push` / `config-changed` 推送。
- Produces: 完整卡片界面；DOM id：`card, card-inner, word, phonetic, book-tag, back-word, translations, examples, rate-bar, open-settings, hide-card, error-card`。

- [ ] **Step 7.1: 写 index.html**

`src/renderer/index.html`:

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'" />
  <link rel="stylesheet" href="style.css" />
  <title>WordCard</title>
</head>
<body>
  <div id="card" class="card">
    <header class="topbar drag-region">
      <span class="book-tag" id="book-tag"></span>
      <div class="actions no-drag">
        <button id="open-settings" title="设置">⚙</button>
        <button id="hide-card" title="隐藏">×</button>
      </div>
    </header>
    <div class="flip-area">
      <div class="card-inner" id="card-inner">
        <section class="face front">
          <h1 id="word">加载中…</h1>
          <p class="phonetic" id="phonetic"></p>
          <p class="hint">点击卡片看释义</p>
        </section>
        <section class="face back">
          <h2 id="back-word"></h2>
          <ul class="translations" id="translations"></ul>
          <div class="divider"></div>
          <div class="examples" id="examples">暂无例句</div>
        </section>
      </div>
    </div>
    <footer class="rate-bar no-drag" id="rate-bar">
      <button class="rate unknown" data-rating="unknown">不认识</button>
      <button class="rate fuzzy" data-rating="fuzzy">模糊</button>
      <button class="rate know" data-rating="know">认识</button>
    </footer>
  </div>
  <div id="error-card" class="error-card hidden">词库文件缺失，请重新安装或运行 npm run fetch:wordbooks。</div>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 7.2: 写 style.css**

`src/renderer/style.css`:

```css
:root {
  --alpha: 0.9;
}

* { box-sizing: border-box; }

html, body {
  margin: 0;
  height: 100%;
  background: transparent;
  overflow: hidden;
  font-family: "Segoe UI", "Microsoft YaHei", sans-serif;
  user-select: none;
}

.card {
  position: relative;
  height: 100vh;
  border-radius: 16px;
  background: rgba(24, 27, 38, var(--alpha));
  color: #eef1f8;
  display: flex;
  flex-direction: column;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}

.drag-region { -webkit-app-region: drag; }
.no-drag, button { -webkit-app-region: no-drag; }

.topbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 10px 0 14px;
  height: 32px;
}

.book-tag {
  font-size: 11px;
  color: #8f9bb3;
  letter-spacing: 0.5px;
}

.actions button {
  background: none;
  border: none;
  color: #8f9bb3;
  font-size: 15px;
  cursor: pointer;
  padding: 0 5px;
  line-height: 1;
}

.actions button:hover { color: #ffffff; }

.flip-area {
  flex: 1 1 auto;
  perspective: 900px;
  cursor: pointer;
  min-height: 0;
}

.card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.3s ease;
}

.card.no-anim .card-inner { transition: none; }
.card.flipped .card-inner { transform: rotateY(180deg); }

.face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  display: flex;
  flex-direction: column;
  padding: 0 16px;
  overflow: hidden;
}

.front {
  align-items: center;
  justify-content: center;
}

.back {
  transform: rotateY(180deg);
}

#word {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-align: center;
  word-break: break-word;
}

.phonetic {
  margin: 8px 0 0;
  color: #8f9bb3;
  font-size: 13px;
}

.hint {
  position: absolute;
  bottom: 4px;
  margin: 0;
  font-size: 11px;
  color: #5d6a82;
}

#back-word {
  margin: 2px 0 0;
  font-size: 18px;
  font-weight: 600;
}

.translations {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  overflow-y: auto;
  flex: 0 1 auto;
  font-size: 13px;
  line-height: 1.5;
  color: #d6dcea;
}

.translations li { margin: 2px 0; }

.divider {
  flex: 0 0 auto;
  height: 1px;
  background: rgba(255, 255, 255, 0.08);
  margin: 8px 0;
}

.examples {
  flex: 1 1 auto;
  overflow-y: auto;
  font-size: 12px;
  line-height: 1.6;
  color: #aab4c8;
}

.examples p { margin: 0 0 6px; }
.examples strong { color: #eef1f8; font-weight: 600; }

.rate-bar {
  flex: 0 0 auto;
  display: none;
  gap: 6px;
  padding: 0 10px 10px;
}

.card.flipped .rate-bar { display: flex; }

.rate {
  flex: 1;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.06);
  color: #d6dcea;
  border-radius: 8px;
  padding: 6px 0;
  font-size: 12px;
  cursor: pointer;
}

.rate:hover { background: rgba(255, 255, 255, 0.12); }
.rate.unknown:hover { border-color: #d97b7b; color: #f3b0b0; }
.rate.fuzzy:hover { border-color: #d9b26a; color: #f0d9a8; }
.rate.know:hover { border-color: #7bb98a; color: #b6e3c1; }

.error-card {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  text-align: center;
  font-size: 13px;
  color: #f3b0b0;
  background: rgba(24, 27, 38, 0.95);
  border-radius: 16px;
}

.hidden { display: none; }
```

- [ ] **Step 7.3: 写 app.js（轮播状态机）**

`src/renderer/app.js`:

```js
'use strict';

const els = {
  card: document.getElementById('card'),
  word: document.getElementById('word'),
  phonetic: document.getElementById('phonetic'),
  bookTag: document.getElementById('book-tag'),
  backWord: document.getElementById('back-word'),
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
```

- [ ] **Step 7.4: 删除探针脚本并启动验证**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && rm src/renderer/probe.js && npm start
```

手动冒烟（逐项打勾）：
1. 卡片正面显示单词 + 音标 + 词库标签（CET-4）；背景半透明、圆角、置顶。
2. 单击卡片 → 3D 翻转出现释义；例句区先「加载中…」后「暂无例句（在设置中填写 Merriam-Webster API Key）」（未配置 key 时）。
3. 背面三个评分按钮出现在底部；点「认识」→ 立即切到下一词正面。
4. 等待 5 秒（不悬停）→ 自动翻到背面 → 再 5 秒自动切下一词。
5. 鼠标悬停时计时暂停（观察超过 5 秒不翻面）；移出后继续。
6. 空格键翻面；顶部条可拖动窗口；× 按钮隐藏到托盘；托盘图标点击重新显示。
7. Alt+W 显隐、Alt+N 下一词生效。
8. 双击托盘图标无异常（单击为切换显示）。

- [ ] **Step 7.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/renderer/index.html src/renderer/style.css src/renderer/app.js src/renderer/probe.js && git commit -m "feat: add card UI with flip animation, auto rotation and rating"
```

（`probe.js` 的删除会随 `git add` 一并记录。）

---

## Task 8: 设置窗口页面——词库/轮播/透明度/尺寸/API Key/重置

**Files:**
- Create: `G:\desktop-wordcard\src\renderer\settings.html`
- Create: `G:\desktop-wordcard\src\renderer\settings.css`
- Create: `G:\desktop-wordcard\src\renderer\settings.js`

**Interfaces:**
- Consumes: `window.api.getConfig()`、`updateConfig(patch)`、`resetProgress()`；`config-changed` 不依赖（保存后用返回值回填）。
- Produces: 设置页 DOM id：`books, autoRotate, rotateIntervalSec, rotateOut, alwaysOnTop, opacity, opacityOut, size, mwApiKey, save, reset, status`。

- [ ] **Step 8.1: 写 settings.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'" />
  <link rel="stylesheet" href="settings.css" />
  <title>WordCard 设置</title>
</head>
<body>
  <h1>WordCard 设置</h1>
  <section>
    <h2>词库</h2>
    <div id="books"></div>
  </section>
  <section>
    <h2>显示与轮播</h2>
    <label class="row"><span>自动轮播</span><input type="checkbox" id="autoRotate" /></label>
    <label class="row"><span>轮播间隔</span><input type="range" id="rotateIntervalSec" min="5" max="60" step="1" /><output id="rotateOut"></output></label>
    <label class="row"><span>窗口置顶</span><input type="checkbox" id="alwaysOnTop" /></label>
    <label class="row"><span>不透明度</span><input type="range" id="opacity" min="40" max="100" step="5" /><output id="opacityOut"></output></label>
    <label class="row"><span>卡片尺寸</span>
      <select id="size">
        <option value="compact">紧凑 300×200</option>
        <option value="standard">标准 340×240</option>
        <option value="large">大 400×300</option>
      </select>
    </label>
  </section>
  <section>
    <h2>例句（Merriam-Webster）</h2>
    <input type="text" id="mwApiKey" placeholder="粘贴 API Key，免费注册：dictionaryapi.com" />
  </section>
  <div class="footer">
    <button id="save" class="primary">保存</button>
    <button id="reset">重置学习进度</button>
    <span id="status"></span>
  </div>
  <script src="settings.js"></script>
</body>
</html>
```

- [ ] **Step 8.2: 写 settings.css**

`src/renderer/settings.css`:

```css
* { box-sizing: border-box; }

body {
  margin: 0;
  padding: 18px 20px;
  font-family: "Segoe UI", "Microsoft YaHei", sans-serif;
  background: #f6f7fb;
  color: #23262f;
  font-size: 13px;
}

h1 { font-size: 16px; margin: 0 0 14px; }
h2 { font-size: 13px; color: #6b7280; margin: 16px 0 8px; font-weight: 600; }
section { margin-bottom: 4px; }

#books { display: flex; flex-wrap: wrap; gap: 8px 14px; }
.book { display: flex; align-items: center; gap: 4px; }

.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 8px 0; }
.row input[type="range"] { flex: 1; }
.row output { width: 44px; text-align: right; color: #6b7280; }

input[type="text"] {
  width: 100%;
  padding: 7px 9px;
  border: 1px solid #d5d9e2;
  border-radius: 6px;
  font-size: 12px;
}

select { padding: 5px 8px; border: 1px solid #d5d9e2; border-radius: 6px; background: #fff; }

.footer { margin-top: 18px; display: flex; align-items: center; gap: 10px; }

button {
  padding: 7px 14px;
  border: 1px solid #d5d9e2;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  font-size: 12px;
}

button.primary { background: #4a82ff; border-color: #4a82ff; color: #fff; }
#status { color: #2e7d32; font-size: 12px; }
```

- [ ] **Step 8.3: 写 settings.js**

`src/renderer/settings.js`:

```js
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
  mwApiKey: document.getElementById('mwApiKey'),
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
  els.mwApiKey.value = config.mwApiKey || '';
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
    mwApiKey: els.mwApiKey.value.trim()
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
```

- [ ] **Step 8.4: 启动验证**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm start
```

手动冒烟（逐项打勾）：
1. 卡片齿轮 / 托盘菜单「设置」→ 打开设置窗，表单回填当前配置；卡片单词不因打开设置而跳词（设置页用 `get-config`，不触发出词）。
2. 勾选 CET-6，取消 CET-4，保存 → 卡片 `book-tag` 变 `CET-6`，出词来自 CET-6；重启应用后组合保持。
3. 取消所有词库后点保存 → 提示「至少保留一个词库」且不保存。
4. 轮播间隔调 10s 保存 → 卡片计时变为 10 秒。
5. 不透明度调 60% → 卡片背景变透明（文字不受影响）。
6. 尺寸切「大」→ 窗口即时变为 400×300。
7. 置顶关闭 → 卡片被其它窗口遮挡；重新打开后恢复。
8. 填入你的 M-W API Key 保存 → 回卡片翻面，例句正常显示（单词加粗）。
9. 重置进度 → 二次确认后清空；卡片下次评分从新词开始。

- [ ] **Step 8.5: 提交**

```bash
cd "G:/desktop-wordcard" && git add src/renderer/settings.html src/renderer/settings.css src/renderer/settings.js && git commit -m "feat: add settings window for books, rotation, appearance and API key"
```

---

## Task 9: 打包、README 与安装冒烟

**Files:**
- Create: `G:\desktop-wordcard\README.md`
- 产物: `G:\desktop-wordcard\dist\WordCard Setup 0.1.0.exe`

**Interfaces:**
- Consumes: 前 8 个任务全部成果；`electron-builder.yml`（Task 1）。
- Produces: 可安装的 NSIS 安装包；README 使用文档。

- [ ] **Step 9.1: 写 README.md**

````markdown
# WordCard 桌面单词卡

Windows 桌面悬浮单词卡：内置考试词库、自动轮播、翻转看释义与权威词典例句、简化的间隔重复复习。

## 功能

- 无边框半透明卡片，置顶、可拖动，位置/尺寸/不透明度持久化
- 内置词库：CET-4 / CET-6 / 考研 / 雅思 / 托福（可多选组合）
- 点击翻面；自动轮播（正面 N 秒 → 背面 N 秒 → 下一词，可调 5–60 秒，悬停暂停）
- 评分「认识 / 模糊 / 不认识」→ 简化 Leitner 间隔重复（1/2/4/7/15 天、1 天、10 分钟）
- Merriam-Webster Learner's 词典例句（本地缓存，断网/无 Key 时自动降级）
- 托盘常驻；全局快捷键 Alt+W 显隐、Alt+N 下一词
- 学习进度与例句缓存存于 `%APPDATA%\wordcard\`

## 例句 API Key（免费）

1. 打开 <https://dictionaryapi.com/register/index> 注册账号（选 Learner's Dictionary）。
2. 注册后在账户页获取 API Key。
3. 卡片齿轮 → 设置 → 粘贴 Key → 保存。

## 开发

```bash
# 本机 Node 便携版位于 D:\nodejs（见实施计划 Task 0）
export PATH="/d/nodejs:$PATH"
npm install
npm start        # 开发运行
npm test         # 单元测试（SRS / 存储 / 例句解析 / 词库校验）
npm run icons    # 重新生成图标
npm run fetch:wordbooks   # 重新下载内置词库
npm run dist     # 打包 NSIS 安装包（dist/）
```

## 数据来源与许可

- 词库数据来自开源项目 [qwerty-learner](https://github.com/RealKai42/qwerty-learner)（GPL-3.0），经 `scripts/fetch-wordbooks.mjs` 转换后打包。
- 例句来自 Merriam-Webster Learner's Dictionary API（免费账号，非商业用途）。
- 本项目仅个人使用。

## 手动冒烟清单

1. 启动 → 卡片出现，置顶，可拖动，位置重启还原。
2. 点击翻面 → 释义/例句正确显示；无 Key 时显示降级提示。
3. 标记三个按钮 → 跳到下一词；重启后到期逻辑生效（不认识 10 分钟后优先出现）。
4. 托盘：隐藏/显示、下一词、设置、退出。
5. 快捷键：Alt+W、Alt+N（含被占用时托盘气泡提示）。
6. 设置：换词库、调间隔/不透明度/尺寸即时生效；重置进度。
7. 断网启动 → 背词正常，例句区降级提示。
8. 安装包安装到 D 盘后重复 1–5。
````

- [ ] **Step 9.2: 打包**

```bash
export PATH="/d/nodejs:$PATH"
cd "G:/desktop-wordcard" && npm run dist
```

Expected: `dist/` 下生成 `WordCard Setup 0.1.0.exe` 等产物，无构建错误。

- [ ] **Step 9.3: 安装冒烟**

手动：运行安装包，选择安装目录 `D:\WordCard`，完成后从桌面快捷方式启动。检查：
1. 卡片正常显示中文词库、翻面、轮播；
2. 托盘图标存在、菜单可用；Alt+W / Alt+N 生效；
3. 设置可打开、可保存；进度在重启后保留（`%APPDATA%\wordcard\progress.json`）。

- [ ] **Step 9.4: 提交**

```bash
cd "G:/desktop-wordcard" && git add README.md && git commit -m "docs: add usage, data attribution and smoke checklist"
```

---

## 执行验证记录（2026-12-11）

- **环境**：Node v26.15.0 / npm 11.21.3 便携版安装于 `D:\nodejs`；electron 45.7.0、electron-builder 26.18.0（经 npmmirror 镜像安装）。
- **单测**：`node --test test/` 共 24 项全部通过（SRS 10、存储 4、词库 2、例句 8）。
- **词库抓取**：cet4 2607 / cet6 2345 / kaoyan 3727 / ielts 3575 / toefl 4264 词，音标覆盖率均达标。
- **IPC 验证（CDP 自动化，Task 6）**：getState 返回真实词库数据；next 出词 cancel→explosive；rate know 返回 ok；无 Key 时 examples 返回 `no-key` 降级。
- **卡片 UI（CDP 自动化，Task 7）**：正面单词/音标/词库标签渲染正常；点击翻面 flipped=true、释义/降级提示/评分按钮显示；评分后跳到下一词并回到正面；自动轮播 5 秒后正面→背面翻转生效；控制台无报错。
- **设置页（CDP 自动化，Task 8）**：表单回填正确；打开设置不触发出词（单词保持 analyse）；保存后卡片即时生效（--alpha=0.7、窗口 400×300）；保存提示「已保存」。
- **打包（Task 9）**：`npm run dist` 成功，产物 `dist\WordCard Setup 0.1.0.exe`（约 121.7MB）；win-unpacked 打包态冒烟通过（asar 内词库加载、翻面、no-key 降级均正常）。
- **清理**：自动化测试产生的 `%APPDATA%\wordcard`、`%APPDATA%\WordCard` 已删除，用户首次启动为干净状态；临时验证脚本已删除。
- **需用户手动确认**：托盘菜单各操作、Alt+W / Alt+N 实际按键、悬停暂停轮播、重置进度确认弹窗、安装包安装到 D 盘后的运行。

## 计划自查记录

- **Spec 覆盖**：§3 交互 → Task 6/7；§4 SRS → Task 2/6；§5.3 词库 → Task 4；§5.5 例句 → Task 5/6；§5.6 配置 → Task 6/8；§5.7 存储 → Task 3；§6 边界 → Task 6（回正/单实例/托盘提示）、Task 7（降级）、Task 8（词库至少一个）；§7 测试 → Task 2/3/4/5 单测 + 各任务手动冒烟；§8 结构 → 各任务 Files；§9 交付 → Task 9。无遗漏。
- **偏差说明**：拖动区收敛为顶部条（spec §3.1 已同步修改），原因是 drag region 会吞掉点击事件、与「点击翻面」冲突。
- **类型一致性**：`rate/pickNextWord/buildMergedList` 签名在 Task 2 定义，Task 6 按同签名调用；IPC 通道名与 preload 方法名在 Task 6 一次定义，Task 7/8 严格按此消费；`window.api` 方法清单一致。
