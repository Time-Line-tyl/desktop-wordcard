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
    const trans = Array.isArray(entry.trans)
      ? entry.trans.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
      : [];
    if (trans.length === 0) continue;
    seen.add(key);
    const phone = [entry.usphone, entry.ukphone].find((p) => typeof p === 'string' && p.trim()) || '';
    words.push({ w: name, ph: phone.trim(), tr: trans });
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
