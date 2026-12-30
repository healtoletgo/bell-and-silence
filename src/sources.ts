// Words the app shows that others wrote: where each came from and by what right it is here. The app's
// lines (passages.ts, quotes.ts) and the About page (scripts/build.ts) are both made from these.

export interface TextSource {
  /** the text the lines are from */
  work: string;
  /** who wrote it, when the work's own name or its lines do not say */
  author?: string;
  /** who put it into English, when it was in another language */
  translator?: string;
  /** when the edition used was published */
  year: string;
  /** by what right it is here */
  licence: 'CC0 1.0' | 'public domain';
  /** where the edition, or its licence, can be read */
  url: string;
  /** the lines, word for word, each with where it is from: “line — source” */
  lines: readonly string[];
}

export const linesOf = (sources: readonly TextSource[]): string[] => sources.flatMap((s) => [...s.lines]);
