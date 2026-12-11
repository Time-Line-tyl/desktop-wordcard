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

test('请求成功缓存并返回', async () => {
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
