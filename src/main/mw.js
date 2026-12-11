'use strict';

const API_BASES = {
  learners: 'https://www.dictionaryapi.com/api/v3/references/learners/json/',
  collegiate: 'https://www.dictionaryapi.com/api/v3/references/collegiate/json/'
};

const POS_MAP = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  preposition: 'prep.',
  conjunction: 'conj.',
  pronoun: 'pron.',
  determiner: 'det.',
  interjection: 'interj.',
  'auxiliary verb': 'v.',
  'phrasal verb': 'phr. v.',
  abbreviation: 'abbr.',
  prefix: 'prefix',
  suffix: 'suffix',
  trademark: 'tm.'
};

function extractPos(payload, max = 3) {
  const labels = [];
  if (!Array.isArray(payload)) return '';
  for (const entry of payload) {
    if (!entry || typeof entry.fl !== 'string') continue;
    const raw = entry.fl.trim();
    if (!raw) continue;
    const label = POS_MAP[raw.toLowerCase()] || raw;
    if (!labels.includes(label)) labels.push(label);
  }
  return labels.slice(0, max).join(' / ');
}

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

function createExampleService({ getApiKey, getDictionaryApiKey, loadCache, saveCache, fetchImpl = globalThis.fetch, timeoutMs = 8000 }) {
  const inflight = new Map();

  async function requestWord(word, apiKey, base) {
    const attempts = [word];
    const lower = word.toLowerCase();
    if (lower !== word) attempts.push(lower);
    for (const attempt of attempts) {
      const url = `${base}${encodeURIComponent(attempt)}?key=${encodeURIComponent(apiKey)}`;
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload) || payload.length === 0) continue;
      if (payload.every((item) => typeof item === 'string')) continue;
      const examples = extractExamples(payload);
      const pos = extractPos(payload);
      return { examples, status: examples.length > 0 ? 'ok' : 'none', pos };
    }
    return { examples: [], status: 'none', pos: '' };
  }

  async function lookup(word, learnerKey, collegiateKey) {
    let primary = null;
    if (learnerKey) primary = await requestWord(word, learnerKey, API_BASES.learners);
    let secondary = null;
    if ((!primary || primary.status !== 'ok') && collegiateKey) {
      secondary = await requestWord(word, collegiateKey, API_BASES.collegiate);
    }
    if (primary && primary.status === 'ok') return primary;
    if (secondary && secondary.status === 'ok') {
      return { examples: secondary.examples, status: 'ok', pos: (primary && primary.pos) || secondary.pos };
    }
    if (primary) {
      return { examples: primary.examples, status: primary.status, pos: primary.pos || (secondary ? secondary.pos : '') };
    }
    if (secondary) return secondary;
    return { examples: [], status: 'none', pos: '' };
  }

  async function getExamples(word) {
    const key = String(word || '').toLowerCase();
    if (!key) return { examples: [], status: 'none', cached: false, pos: '' };
    const cache = loadCache();
    const cached = cache[key];
    if (cached && typeof cached.pos === 'string') {
      return { examples: cached.examples, status: cached.status, cached: true, pos: cached.pos };
    }
    const learnerKey = getApiKey();
    const collegiateKey = getDictionaryApiKey ? getDictionaryApiKey() : '';
    if (!learnerKey && !collegiateKey) {
      if (cached) return { examples: cached.examples, status: cached.status, cached: true, pos: '' };
      return { examples: [], status: 'no-key', cached: false, pos: '' };
    }
    if (!inflight.has(key)) {
      inflight.set(key, (async () => {
        try {
          const result = await lookup(word, learnerKey, collegiateKey);
          const latest = loadCache();
          latest[key] = { examples: result.examples, status: result.status, pos: result.pos, fetchedAt: Date.now() };
          saveCache(latest);
          return { examples: result.examples, status: result.status, cached: false, pos: result.pos };
        } catch (err) {
          return { examples: [], status: 'error', error: String((err && err.message) || err), cached: false, pos: '' };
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

module.exports = { API_BASES, cleanMarkup, extractExamples, extractPos, createExampleService };
