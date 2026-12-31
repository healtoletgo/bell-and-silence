// What a failure's Copy and Report give: the error, the build, what it runs on, and the practice that was playing without
// its words. A report is a public issue on GitHub, so nothing a person wrote is in it (clean.ts, score/outline.ts). It is made
// as the failure happens: a thing renamed before Report is pressed still had its old name in the error. Set up before
// anything else (uncaught.ts), so a failure while starting can be reported too; the studio adds what it knows.
import build from 'virtual:build';
import { failureText, issueUrl, withoutNames, withoutPlaces } from './clean.ts';
import { reason, setReporter } from './dom.ts';

/** What the studio knows: the practice playing, as lines, and every name a person has given. */
interface Known {
  practice: () => string | undefined;
  names: () => string[];
}
let known: Known = { practice: () => undefined, names: () => [] };
export const setKnown = (k: Known): void => {
  known = k;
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
      error: account(clean),
      ...(practice === undefined ? {} : { practice }),
    };
  },
  text: failureText,
  url: issueUrl,
});
