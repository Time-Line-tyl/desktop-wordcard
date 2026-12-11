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
