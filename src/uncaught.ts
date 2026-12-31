// The last resort: whatever goes wrong and is not caught on its way still reaches the person, with
// its reason (DESIGN.md, "When something goes wrong"). Imported first, so it hears every module.
import './errors.ts';
import './failure.ts';
import { broke, fail } from './dom.ts';
import { Said } from './errors.ts';

/** quiet: the browser's notice that a ResizeObserver deferred some of its work to the next frame; nothing failed. */
const BENIGN = /^ResizeObserver loop/;

window.addEventListener('error', (e) => {
  if (!e.error && BENIGN.test(e.message)) return;
  // with no error object, where it was raised is all there is of a stack
  broke('finish that', e.error ?? new Error(e.message, { cause: `at ${e.filename}:${e.lineno}:${e.colno}` }));
});
window.addEventListener('unhandledrejection', (e) => broke('finish that', e.reason));

// what was kept under the app's old name could not be moved to its own (head.html tried, before the first paint)
const unmoved = document.documentElement.dataset['unmoved'];
if (unmoved)
  fail(
    'bring over what you saved before the app was renamed',
    new Said("it is still stored. Report this before clearing this app's or browser's data", { cause: unmoved }),
  );
