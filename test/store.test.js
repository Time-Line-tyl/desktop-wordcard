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
