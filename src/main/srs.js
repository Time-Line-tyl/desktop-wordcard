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
  const ordered = [];
  for (const id of known.concat(extra)) {
    const book = bookMap[id];
    if (book && Array.isArray(book.words) && book.words.length > 0) ordered.push({ id, book });
  }
  const cursors = ordered.map(() => 0);
  const seen = new Set();
  const result = [];
  let active = ordered.length > 0;
  while (active) {
    active = false;
    for (let i = 0; i < ordered.length; i += 1) {
      const book = ordered[i].book;
      while (cursors[i] < book.words.length) {
        const word = book.words[cursors[i]];
        cursors[i] += 1;
        const key = String(word.w || '').toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        result.push({
          w: word.w,
          ph: word.ph || '',
          tr: Array.isArray(word.tr) ? word.tr : [],
          book: book.name || ordered[i].id
        });
        break;
      }
      if (cursors[i] < book.words.length) active = true;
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
