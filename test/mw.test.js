'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { cleanMarkup, extractExamples, extractPos, createExampleService } = require('../src/main/mw');

const SAMPLE_PAYLOAD = [
  {
    fl: 'noun',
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

test('extractPos 提取并映射词性，去重限量', () => {
  assert.strictEqual(extractPos([{ fl: 'noun' }, { fl: 'verb' }, { fl: 'noun' }]), 'n. / v.');
  assert.strictEqual(extractPos([{ fl: 'adjective' }]), 'adj.');
  assert.strictEqual(extractPos([{ fl: 'auxiliary verb' }]), 'v.');
  assert.strictEqual(extractPos([{ notFl: true }, { fl: '' }]), '');
  assert.strictEqual(extractPos([{ fl: 'noun' }, { fl: 'verb' }, { fl: 'adjective' }, { fl: 'adverb' }]), 'n. / v. / adj.');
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
  const cache = { apple: { examples: ['an apple a day'], status: 'ok', pos: 'n.', fetchedAt: 1 } };
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => cache,
    saveCache: () => {},
    fetchImpl: async () => { throw new Error('should not fetch'); }
  });
  const result = await service.getExamples('Apple');
  assert.strictEqual(result.cached, true);
  assert.strictEqual(result.pos, 'n.');
  assert.deepStrictEqual(result.examples, ['an apple a day']);
});

test('请求成功缓存并返回（含词性）', async () => {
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
  assert.strictEqual(result.pos, 'n.');
  assert.strictEqual(saved.length, 1);
  assert.ok(saved[0].apple && saved[0].apple.status === 'ok');
  assert.strictEqual(saved[0].apple.pos, 'n.');
});

test('旧缓存缺少词性字段时重新请求并补全', async () => {
  const saved = [];
  let calls = 0;
  const service = createExampleService({
    getApiKey: () => 'KEY',
    loadCache: () => ({ apple: { examples: ['legacy'], status: 'ok', fetchedAt: 1 } }),
    saveCache: (data) => saved.push(data),
    fetchImpl: async () => { calls += 1; return { ok: true, json: async () => SAMPLE_PAYLOAD }; }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(calls, 1);
  assert.strictEqual(result.cached, false);
  assert.strictEqual(result.pos, 'n.');
  assert.strictEqual(saved[0].apple.pos, 'n.');
});

test('无 key 但存在旧缓存时返回缓存例句、词性为空', async () => {
  const service = createExampleService({
    getApiKey: () => '',
    loadCache: () => ({ apple: { examples: ['legacy'], status: 'ok', fetchedAt: 1 } }),
    saveCache: () => {},
    fetchImpl: async () => { throw new Error('should not fetch'); }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.cached, true);
  assert.deepStrictEqual(result.examples, ['legacy']);
  assert.strictEqual(result.pos, '');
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

test("Learner's 未命中时回退 Collegiate", async () => {
  const urls = [];
  const service = createExampleService({
    getApiKey: () => 'LK',
    getDictionaryApiKey: () => 'CK',
    loadCache: () => ({}),
    saveCache: () => {},
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.includes('/learners/')) return { ok: true, json: async () => ['suggestion'] };
      return { ok: true, json: async () => SAMPLE_PAYLOAD };
    }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'ok');
  assert.strictEqual(result.examples.length, 2);
  assert.strictEqual(urls.length, 2);
  assert.ok(urls[0].includes('/learners/'));
  assert.ok(urls[1].includes('/collegiate/'));
});

test("Learner's 命中时不请求 Collegiate", async () => {
  const urls = [];
  const service = createExampleService({
    getApiKey: () => 'LK',
    getDictionaryApiKey: () => 'CK',
    loadCache: () => ({}),
    saveCache: () => {},
    fetchImpl: async (url) => {
      urls.push(url);
      return { ok: true, json: async () => SAMPLE_PAYLOAD };
    }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'ok');
  assert.strictEqual(urls.length, 1);
  assert.ok(urls[0].includes('/learners/'));
});

test('仅配置 Collegiate Key 时也能查询', async () => {
  const urls = [];
  const service = createExampleService({
    getApiKey: () => '',
    getDictionaryApiKey: () => 'CK',
    loadCache: () => ({}),
    saveCache: () => {},
    fetchImpl: async (url) => {
      urls.push(url);
      return { ok: true, json: async () => SAMPLE_PAYLOAD };
    }
  });
  const result = await service.getExamples('apple');
  assert.strictEqual(result.status, 'ok');
  assert.strictEqual(urls.length, 1);
  assert.ok(urls[0].includes('/collegiate/'));
});
