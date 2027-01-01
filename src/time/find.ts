// Find in Time (DESIGN.md, "Time"): the words of a session, and one test over them, so that what a
// list counts is always what pressing it finds. Pure.
import type { Sit } from './days.ts';
import { lengthSaid, MONTHS, starsSaid, WEEKDAYS } from './words.ts';

const DAY = 86_400_000;
/** What yours are found by, beside their own names: this app's. */
const APP = 'Bell & Silence';
/** The parts of a day, by the hour it was sat at. */
export const partOf = (h: number): string =>
  h < 4 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';

/** Plain words: no case, accents or punctuation. A number of stars is one word (★3), never also "3". */
const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/’/g, "'")
    // "3 stars", and as far as it has been typed: "3 st"
    .replace(/(?<![\p{L}\p{N}])(\d+)(?:\s*stars?|\s+st(?:a(?:rs?)?)?)(?![\p{L}\p{N}])/gu, ' ★$1 ')
    .replace(/[^\p{L}\p{N}&'★]+/gu, ' ')
    .trim();

/** All a session is found by, each word after a space. */
export function wordsOf(s: Sit): string {
  const d = new Date(s.day * DAY);
  const said = [
    s.name,
    s.notes ?? '',
    s.notes ? 'with notes' : '',
    s.rating ? starsSaid(s.rating) : '',
    ...s.also.map((x) => x.source.name),
    s.mine ? APP : '',
    MONTHS[d.getUTCMonth()],
    d.getUTCDate(),
    d.getUTCFullYear(),
    WEEKDAYS[d.getUTCDay()],
    partOf(s.h),
    lengthSaid(s.secs),
  ];
  // each made plain apart, so that a number in one is never joined to a word of the next
  const all = said.map((x) => plain(String(x))).filter(Boolean);
  // "stars" alone finds the rated
  if (s.rating) all.push('stars');
  return ` ${all.join(' ')}`;
}
/** What was typed, as the words to find: none for nothing but space or punctuation. */
export const termsOf = (query: string): string[] => plain(query).split(' ').filter(Boolean);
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
    list(
      'Time of day',
      sits.map((s) => partOf(s.h)),
    ),
    list(
      'Other apps',
      sits.flatMap((s) => [...(s.mine ? [] : [s.name]), ...s.also.map((x) => x.source.name)]),
    ),
  ].filter((x) => x.items.length);
}
