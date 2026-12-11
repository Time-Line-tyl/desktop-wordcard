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
