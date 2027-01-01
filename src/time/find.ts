// Find in Time (DESIGN.md, "Time"): the words of a session, and one test over them, so that what a
// list counts is always what pressing it finds. Pure.

import { MONTHS } from '../score/names.ts';
import type { Sit } from './days.ts';
import { lengthSaid, starsSaid, WEEKDAYS } from './words.ts';

const DAY = 86_400_000;
/** What yours are found by, beside their own names: this app's. */
const APP = 'Bell & Silence';
/** The parts of a day, by the hour it was sat at. */
export const partOf = (h: number): string =>
  h < 4 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';

/** What a rating is found by: a word no text can have (★ itself may be written in a note). */
const STARS = '\uE000';
/** Plain words: no case, accents or apostrophes, and other punctuation is space. An emoji is a word. */
const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02BC\u2032\u00B4\uFF07`]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, ' $& ')
    .replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]+/gu, ' ')
    .trim();
/** Lengths as one word each, however said: "1 hour 10 min" and "1h 10m" are 1h10m. */
const joined = (s: string): string =>
  s
    .replace(/(?<![\p{L}\p{N}])(\d{1,5}) ?(?:h|hr|hrs|hours?)(?![\p{L}])/gu, '$1h')
    .replace(/(?<![\p{L}\p{N}])(\d{1,3}) ?(?:m|mi|min|mins|minu|minut|minutes?)(?![\p{L}\p{N}])/gu, '$1m')
    .replace(/(?<![\p{L}\p{N}])(\d{1,2}) ?(?:s|sec|secs|seconds?)(?![\p{L}\p{N}])/gu, '$1s')
    .replace(/(?<![\p{L}\p{N}])(\d+h) (\d{1,2}m)(?![\p{L}\p{N}])/gu, '$1$2');
/** A text's words, and again with its lengths joined where that differs. */
const textWords = (s: string): string => {
  const p = plain(s);
  const j = joined(p);
  return j === p ? p : `${p} ${j}`;
};

/** All a session is found by, each word after a space. */
export function wordsOf(s: Sit): string {
  const d = new Date(s.day * DAY);
  const said = [
    s.name,
    s.notes ?? '',
    s.notes ? 'with notes' : '',
    ...s.also.map((x) => x.source.name),
    s.mine ? APP : '',
    MONTHS[d.getUTCMonth()],
    d.getUTCDate(),
    d.getUTCFullYear(),
    WEEKDAYS[d.getUTCDay()],
    partOf(s.h),
  ];
  // each made plain apart, so that a number in one is never joined to a word of the next
  const all = said.map((x) => textWords(String(x))).filter(Boolean);
  // its length one word, so that "10m" is not also "1h 10m"
  all.push(joined(plain(lengthSaid(s.secs))));
  // "stars" alone finds the rated
  if (s.rating) all.push(`${STARS}${s.rating}`, 'stars');
  return ` ${all.join(' ')}`;
}
/** What was typed, as the words to find: none for nothing but space or punctuation. "3 stars", and as
 * far as it is typed at the end ("3 st"), is the rating, never "3". */
export const termsOf = (query: string): string[] =>
  joined(plain(query))
    .replace(/(?<![\p{L}\p{N}])([1-5])(?: ?stars?(?![\p{L}\p{N}])| st(?:a(?:rs?)?)?$)/gu, `${STARS}$1`)
    .split(' ')
    .filter(Boolean);
/** The one test: every term begins some word of the session. */
export const matches = (words: string, terms: readonly string[]): boolean =>
  terms.every((t) => words.includes(` ${t}`));

export interface List {
  head: string;
  items: { said: string; n: number }[];
}
/** What there is to find, before anything is typed: each line's words, and how many they find. */
export function listsOf(sits: readonly Sit[], words: readonly string[]): List[] {
  const count = (said: string): number => {
    const terms = termsOf(said);
    let n = 0;
    for (const w of words) if (matches(w, terms)) n++;
    return n;
  };
  const list = (head: string, said: Iterable<string>, byCount = true): List => {
    const items = [...new Set(said)]
      .filter((x) => termsOf(x).length > 0)
      .map((x) => ({ said: x, n: count(x) }))
      .filter((x) => x.n > 0);
    if (byCount) items.sort((a, b) => b.n - a.n || a.said.localeCompare(b.said));
    return { head, items };
  };
  const stars = [...new Set(sits.flatMap((s) => (s.rating ? [s.rating] : [])))].sort((a, b) => b - a);
  return [
    list(
      'Practices',
      sits.filter((s) => s.mine).map((s) => s.name),
    ),
    list('Notes and rating', [...(sits.some((s) => s.notes) ? ['With notes'] : []), ...stars.map(starsSaid)], false),
    // in the day's order
    list('Time of day', ['Morning', 'Afternoon', 'Evening', 'Night'], false),
    list(
      'Other apps',
      sits.flatMap((s) => [...(s.mine ? [] : [s.name]), ...s.also.map((x) => x.source.name)]),
    ),
  ].filter((x) => x.items.length);
}
