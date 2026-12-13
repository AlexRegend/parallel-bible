'use strict';

window.References = (() => {
  // The first alias is the compact label for the reader. Full names come from catalog.js.
  const names = {
    GEN: ['Быт', 'Бт'], EXO: ['Исх'], LEV: ['Лев'], NUM: ['Чис', 'Чсл'],
    DEU: ['Втор', 'Второзак', 'Вт'], JOS: ['Нав', 'Иис Нав', 'Ис Нав'],
    JDG: ['Суд', 'Судей'], RUT: ['Руф'],
    '1SA': ['1 Цар', '1 Царст', '1 Сам'], '2SA': ['2 Цар', '2 Царст', '2 Сам'],
    '1KI': ['3 Цар', '3 Царст'], '2KI': ['4 Цар', '4 Царст'],
    '1CH': ['1 Пар', '1 Парал'], '2CH': ['2 Пар', '2 Парал'],
    EZR: ['Езд', 'Ездр', '1 Езд', '1 Ездра'], NEH: ['Неем', 'Не'],
    EST: ['Есф', 'Эсфирь'], JOB: ['Иов'], PSA: ['Пс', 'Псал', 'Псалом', 'Псалмы'],
    PRO: ['Притч', 'Пр', 'Прит', 'Притчи Соломона'], ECC: ['Еккл', 'Ек', 'Экклесиаст'],
    SNG: ['Песн', 'Пес', 'Песн П', 'Песни Песней'], ISA: ['Ис', 'Иса', 'Исаии'],
    JER: ['Иер', 'Иеремии'], LAM: ['Плач', 'Пл', 'Плач Иер'],
    EZK: ['Иез', 'Иезек', 'Иезекииля'], DAN: ['Дан', 'Даниила'], HOS: ['Ос'],
    JOL: ['Иоил', 'Иоиля'], AMO: ['Ам'], OBA: ['Авд'], JON: ['Ион', 'Ионы'],
    MIC: ['Мих'], NAM: ['Наум', 'На'], HAB: ['Авв'], ZEP: ['Соф'],
    HAG: ['Агг', 'Аг'], ZEC: ['Зах'], MAL: ['Мал'],
    MAT: ['Мф', 'Мт', 'Мат', 'Матф', 'Матфей'], MRK: ['Мк', 'Мр', 'Марк'],
    LUK: ['Лк', 'Лук', 'Лука'], JHN: ['Ин', 'Иоан', 'Иоанн'],
    ACT: ['Деян', 'Де', 'Деяния апостолов'], ROM: ['Рим'],
    '1CO': ['1 Кор', '1 Коринф'], '2CO': ['2 Кор', '2 Коринф'],
    GAL: ['Гал'], EPH: ['Еф', 'Ефес'], PHP: ['Флп', 'Филип', 'Фил'],
    COL: ['Кол'], '1TH': ['1 Фес', '1 Фесс', '1 Сол', '1 Солунянам'],
    '2TH': ['2 Фес', '2 Фесс', '2 Сол', '2 Солунянам'],
    '1TI': ['1 Тим'], '2TI': ['2 Тим'], TIT: ['Тит'], PHM: ['Флм', 'Филим'],
    HEB: ['Евр'], JAS: ['Иак', 'Иаков'], '1PE': ['1 Пет', '1 Петр'],
    '2PE': ['2 Пет', '2 Петр'], '1JN': ['1 Ин', '1 Иоан', '1 Иоанн'],
    '2JN': ['2 Ин', '2 Иоан', '2 Иоанн'], '3JN': ['3 Ин', '3 Иоан', '3 Иоанн'],
    JUD: ['Иуд', 'Иуда'], REV: ['Откр', 'Отк', 'Апок', 'Апокалипсис', 'Откровение Иоанна']
  };

  const key = text => text.trim().toLowerCase().replace(/ё/g, 'е')
    .replace(/^([1-4])\s*[-‑–—](?:я|е|ое|ая)?/u, '$1')
    .replace(/[.\s]/gu, '');
  const exact = new Map();
  const books = catalog.map(([id, name]) => {
    const plain = name.replace(/^(От|К) /u, '');
    const aliases = [id, name, plain, ...names[id]];
    if (name.startsWith('От ')) aliases.push('Евангелие ' + name.toLowerCase());
    const keys = [...new Set(aliases.map(key))];
    for (const alias of keys) exact.set(alias, id);
    return {id, keys};
  });

  function parse(query) {
    // An initial digit belongs to the book (1 Кор), then chapter and optional verse.
    const match = query.trim().match(/^([1-4]?[a-zа-яё.\s‑–—-]+)(\d+)(?:(?:\s*[:.,/]\s*|\s+)(\d+))?\.?$/iu);
    if (!match) return null;
    const book = exact.get(key(match[1]));
    if (!book) return null;
    return {book, c: Number(match[2]), v: match[3] === undefined ? null : Number(match[3])};
  }

  function matchBooks(query) {
    const value = key(query);
    const first = exact.get(value);
    const ids = first ? [first] : [];
    for (const {id, keys} of books) {
      if (id !== first && keys.some(alias => alias.includes(value))) ids.push(id);
    }
    return ids;
  }

  return {parse, matchBooks, short: book => names[book]?.[0] ?? book};
})();
