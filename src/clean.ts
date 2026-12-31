// What a failure says of itself, made fit to be read by anyone: an issue on GitHub is public.

/** An error's stack without where it is on this machine: a file's folders (they can hold a person's name), and an address's # (it can hold a token). */
export const withoutPlaces = (stack: string): string =>
  stack
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)]*/gi, (url) => {
      const at = /(:\d+(?::\d+)?)$/.exec(url)?.[1] ?? '';
      const path = url.slice(0, url.length - at.length).replace(/[?#].*$/, '');
      return (path.split('/').pop() || 'page') + at;
    })
    // a phone's folders, spaces and all: the file's name alone stays, and only when it is code
    .replace(/(?<![\w.])\/(?:data|var|private|storage|sdcard)\/[^\n'"“”]*\/([^/\n'"“”():]*)/g, (_, last: string) =>
      /\.(?:m?[jt]s|java|swift|kt)$/.test(last) ? last : '‹file›',
    )
    .replace(/(\/(?:Users|home)\/|[A-Z]:\\Users\\)[^/\\\n]+(?=[/\\])/g, '$1…');

/**
 * An error's own words without the names in them (`names`: what this person has called their things), without what they quote,
 * and without network addresses. What is quoted goes from the first mark to the last, over lines too: a quote can hold quotes.
 */
export function withoutNames(words: string, names: readonly string[]): string {
  let out = words.replace(/"[\s\S]*"/g, '"…"').replace(/“[\s\S]*”/g, '“…”');
  // the longest first, so a name inside another does not leave the rest of it; one letter is in every word
  for (const n of [...new Set(names)].filter((x) => x.trim().length > 1).sort((a, b) => b.length - a.length))
    out = out.replaceAll(n, '‹name›');
  return out
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '‹address›')
    .replace(/(?:\b[0-9a-f]{1,4}|:):(?:[0-9a-f]{0,4}:){1,6}[0-9a-f]{1,4}\b/gi, '‹address›')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '‹email›')
    .replace(/[\w-]+\.local\b/g, '‹address›');
}

/** A failure, as its report says it: every part already without names. */
export interface Failure {
  words: string;
  at: string;
  build: string;
  on: string;
  /** where the person was, the last control used (its fixed label), the kind of app and the viewport's size */
  screen?: string;
  did?: string;
  app?: string;
  view?: string;
  /** the practice that was playing, as score/outline.ts writes it */
  practice?: string;
  /** the error's own account: its stack and causes */
  error?: string;
}
/** How long an issue's body may be, encoded: GitHub refuses an address past about 8,000 characters. */
const ROOM = 6800;
/** Encoded for an address; half of a character cut in two (which would throw) becomes the sign for one unknown. */
const encode = (s: string): string => encodeURIComponent(s.replace(/\p{Surrogate}/gu, '\ufffd'));
const encoded = (s: string): number => encode(s).length;
const CUT = '(cut here to fit: Copy the details has the whole of it)';
/** As many whole lines as fit in `room` characters, encoded; said when some were left out. */
function fit(text: string, room: number): string {
  if (encoded(text) <= room) return text;
  const out: string[] = [];
  let left = room - encoded(CUT);
  for (const line of text.split('\n')) {
    left -= encoded(`${line}\n`);
    if (left < 0) break;
    out.push(line);
  }
  return [...out, CUT].join('\n');
}
/** Fenced as code, so nothing in it (an @, a #) means anything to GitHub. */
const fenced = (s: string): string => `~~~\n${s.replaceAll('~~~', '~ ~ ~')}\n~~~`;
/** The report as text: what Copy takes, whole, and the body of the issue (where `room` cuts what must be). */
export function failureText(f: Failure, room = Number.POSITIVE_INFINITY): string {
  const about = [
    ['Build', f.build],
    ['On', f.on],
    ['App', f.app],
    ['Screen', f.screen],
    ['Last action', f.did],
    ['Viewport', f.view],
    ['At', f.at],
  ]
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  const head = `${fenced(`${fit(f.words, room * 0.3)}\n\n${about}`)}\n`;
  let left = room - encoded(head) - 300;
  const parts = [head];
  // the error and its stack before the practice: it takes what room it needs, and the practice what is left
  if (f.error) {
    const said = fit(f.error, left);
    left -= encoded(said);
    parts.push(`The error:\n\n${fenced(said)}\n`);
  }
  if (f.practice)
    parts.push(`The practice playing, without its words:\n\n${fenced(fit(f.practice, Math.max(left, 0)))}\n`);
  return parts.join('\n');
}
/** The page that opens a new issue, filled in; the person reads it, adds to it and sends it. */
export function issueUrl(f: Failure): string {
  const ask =
    '**What were you doing when this happened?**\n\n\n\n_This page is public: please leave out anything private._\n\n';
  const title = encode([...f.words].slice(0, 120).join(''));
  const body = encode(ask + failureText(f, ROOM - encoded(ask)));
  return `https://github.com/healtoletgo/bell-and-silence/issues/new?title=${title}&body=${body}`;
}
