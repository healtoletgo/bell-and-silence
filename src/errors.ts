// The two kinds of failure a card can tell apart (DESIGN.md, "When something goes wrong"), and how
// deep a stack goes. Imported before anything else (uncaught.ts; the render worker, its own).

// Chrome keeps 10 frames by default: too few to find a failure by
(Error as { stackTraceLimit?: number }).stackTraceLimit = 64;

/** An expected failure, in words written for the person: its card keeps them, wherever it is caught. */
export class Said extends Error {
  override name = 'Said';
}
/** A check the program makes of itself: reaching it is a bug. Its words are for the report, not the card. */
export class Bug extends Error {
  override name = 'Bug';
}
const BROKEN = new Set(['Bug', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError']);
/**
 * Whether an error is something inside the app broken, told by what it is, never by its words: a Bug,
 * a mistake the language itself raises, or one a native shell marks `code: 'internal'`.
 */
export const isInside = (e: unknown): boolean =>
  e instanceof Error && !(e instanceof Said) && (BROKEN.has(e.name) || (e as { code?: unknown }).code === 'internal');
/** What a native shell sends of its own stack (`data.trace` on the error), as it sent it. */
export const nativeTrace = (e: unknown): string => {
  const data = (e as { data?: unknown } | null | undefined)?.data;
  const trace = (data as { trace?: unknown } | null | undefined)?.trace;
  return typeof trace === 'string' ? trace : '';
};
