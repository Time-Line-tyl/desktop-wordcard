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

test('合并词表：词库交错混合、按小写去重、跳过缺失词库', () => {
  const bookMap = {
    cet4: { name: 'CET-4', words: [{ w: 'apple', ph: 'a', tr: ['苹果'] }, { w: 'Word', ph: 'w', tr: ['单词'] }] },
    cet6: { name: 'CET-6', words: [{ w: 'word', ph: 'w2', tr: ['重复'] }, { w: 'banana', ph: 'b', tr: ['香蕉'] }] }
  };
  const merged = buildMergedList(['cet6', 'cet4', 'ielts'], bookMap);
  assert.deepStrictEqual(merged.map((w) => w.w), ['apple', 'word', 'banana']);
  assert.strictEqual(merged[0].book, 'CET-4');
  assert.strictEqual(merged[1].book, 'CET-6');
  assert.strictEqual(merged[2].book, 'CET-6');
});

test('合并词表：多词库逐词轮转交替', () => {
  const bookMap = {
    cet4: { name: 'CET-4', words: [{ w: 'a1' }, { w: 'a2' }] },
    cet6: { name: 'CET-6', words: [{ w: 'b1' }, { w: 'b2' }] },
    kaoyan: { name: '考研', words: [{ w: 'c1' }] }
  };
  const merged = buildMergedList(['cet4', 'cet6', 'kaoyan'], bookMap);
  assert.deepStrictEqual(merged.map((w) => w.w), ['a1', 'b1', 'c1', 'a2', 'b2']);
  assert.deepStrictEqual(merged.map((w) => w.book), ['CET-4', 'CET-6', '考研', 'CET-4', 'CET-6']);
});
