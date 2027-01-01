// What a failure's Copy and Report give: the error, the build, what it runs on, and the practice that was playing without
// its words. A report is a public issue on GitHub, so nothing a person wrote is in it (clean.ts, score/outline.ts). It is made
// as the failure happens: a thing renamed before Report is pressed still had its old name in the error. Set up before
// anything else (uncaught.ts), so a failure while starting can be reported too; the studio adds what it knows.
import build from 'virtual:build';
import { failureText, issueUrl, withoutNames, withoutPlaces } from './clean.ts';
import { IDS, reason, setReporter } from './dom.ts';

/** What the studio knows: the practice playing, as lines, and every name a person has given. */
interface Known {
  /** where the person is: a view's or a page's own name */
  screen: () => string;
  /** web, iPhone, Android or desktop */
  app: () => string;
  practice: () => string | undefined;
  names: () => string[];
}
let known: Known = {
  screen: () => 'starting',
  app: () => 'starting',
  practice: () => undefined,
  names: () => [],
};
export const setKnown = (k: Known): void => {
  known = k;
};

/**
 * Labels the app itself gives its controls. A report says the last one used only when it is one of
 * these, else the control's id or class: a label can hold a name a person gave.
 */
const FIXED = new Set(
  (
    'About|Add|Add mode|Join a device|Sync now|Open Sync|Scan its code instead|Allow Apple Health|Allow Health Connect|Install or update Health Connect|Another seed|Apple Health|Back|Back to how it came|Back to the group|Brightness|Close|' +
    'Copy the details|Delete|Discard|Done|Drag to move|Duplicate|Duration|Edit|Export this practice|Export this piece|Export this session|Export this bell|Export this silence|Export this text|Export this image|Export this sound|Export this breath|Export this heart|' +
    'Export everything|Export sound|Go to Now|Group|Health Connect|Home|Import|Make a related bell|Name|Notes|Pause|Play|Privacy|' +
    'Rating|Report|Restore|Resume|Save|Save as your own|Save as your own…|Save it under this name|Scan|Show everything|' +
    'Open Health Connect|Sync|Time|Times it plays|Undo|Volumes|Fewer times|More times|As many as fit'
  ).split('|'),
);
let did = 'none';
function used(e: Event): void {
  const c = e.target instanceof Element ? e.target.closest('button, input, select, textarea, summary, a') : null;
  if (!c) return;
  // the card's own buttons come after the failure
  const label = (c.getAttribute('aria-label') ?? c.getAttribute('title') ?? c.textContent ?? '').trim();
  if (FIXED.has(label)) did = label;
  else if (c.id && c.id in IDS) did = `#${c.id}`;
  else did = `${c.tagName.toLowerCase()}${c.classList[0] ? `.${c.classList[0]}` : ''}`;
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', used, true);
  document.addEventListener('change', used, true);
}
/** One thing the studio knows, or why it could not be read: the failure being reported matters more. */
const ask = (read: () => string, clean: (s: string) => string): string => {
  try {
    return read();
  } catch (err) {
    return `it could not be read: ${clean(reason(err))}`;
  }
};

setReporter({
  failure: (words, account, name) => {
    let clean: (s: string) => string;
    let practice: string | undefined;
    try {
      const names = [...known.names(), ...(name === undefined ? [] : [name])];
      clean = (s) => withoutNames(withoutPlaces(s), names);
    } catch (err) {
      // without the names there is no telling what may be shown: the words are kept back, and why is said
      const why = `kept back: the names in it could not be read (${err instanceof Error ? err.name : 'unknown'})`;
      clean = () => why;
    }
    try {
      practice = known.practice();
    } catch (err) {
      // the failure being reported matters more: its report says why the practice is missing
      practice = `it could not be read: ${clean(reason(err))}`;
    }
    return {
      words: clean(words),
      at: new Date().toISOString(),
      build: build.full,
      on: navigator.userAgent,
      app: ask(known.app, clean),
      screen: ask(known.screen, clean),
      did,
      view: typeof window === 'undefined' ? 'none' : `${window.innerWidth}×${window.innerHeight}`,
      error: account(clean),
      ...(practice === undefined ? {} : { practice }),
    };
  },
  text: failureText,
  url: issueUrl,
});
