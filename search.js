'use strict';

window.BibleSearch = (() => {
  // Keep Russian й distinct from и when removing accents and Hebrew points.
  function normalize(text) {
    return text.toLowerCase().normalize('NFD')
      .replace(/и\u0306/g, 'й')
      .replace(/\p{M}+/gu, '')
      .replace(/ς/g, 'σ')
      .replace(/ß/g, 'ss')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/ſ/g, 's')
      .replace(/[\s\p{P}\p{S}ʼ]+/gu, ' ');
  }

  function fold(text) {
    return normalize(text).trim();
  }

  // Only build an offset map for displayed hits. Map UTF-16 indices back
  // to whole letters including their combining marks, even for ß → ss.
  function ranges(text, query) {
    const needle = fold(query);
    if (!needle) return [];
    const offsets = [];
    let key = '';
    for (const match of text.matchAll(/\P{M}\p{M}*/gu)) {
      const part = normalize(match[0]);
      if (part === ' ' && key.endsWith(' ')) continue;
      const span = [match.index, match.index + match[0].length];
      for (let i = 0; i < part.length; i++) offsets.push(span);
      key += part;
    }
    const hits = [];
    for (let pos = key.indexOf(needle); pos >= 0; pos = key.indexOf(needle, pos + needle.length)) {
      const start = offsets[pos][0];
      const end = offsets[pos + needle.length - 1][1];
      const last = hits.at(-1);
      if (last && start < last[1]) last[1] = end;
      else hits.push([start, end]);
    }
    return hits;
  }

  async function run({query, edition, books, loadBook, signal, onProgress, limit = 100}) {
    function checkAbort() {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Поиск отменён', 'AbortError');
    }
    checkAbort();
    const needle = fold(query);
    const results = [];
    let total = 0;
    if (!needle) return {results, total};
    if (!Number.isInteger(edition) || edition < 0 || edition > 9) {
      throw new RangeError('Неизвестное издание');
    }

    // Read one book at a time. Yield even for a fully cached corpus so
    // that typing, cancellation and progress updates remain responsive.
    let deadline = performance.now() + 8;
    let done = 0;
    for (const book of books) {
      checkAbort();
      const data = await loadBook(book);
      checkAbort();
      for (const [chapterKey, rows] of Object.entries(data)) {
        for (const [v, columns] of rows) {
          for (const [chapter, verse, text] of columns[edition]) {
            if (!fold(text).includes(needle)) continue;
            total++;
            if (results.length < limit) results.push({book, c: Number(chapterKey), v, chapter, verse, text});
          }
        }
        if (performance.now() >= deadline) {
          await new Promise(resolve => setTimeout(resolve, 0));
          checkAbort();
          deadline = performance.now() + 8;
        }
      }
      done++;
      onProgress?.(done, books.length);
    }
    checkAbort();
    return {results, total};
  }

  return {fold, ranges, run};
})();
