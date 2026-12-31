// The last resort: whatever goes wrong and is not caught on its way still reaches the person, with
// its reason (DESIGN.md, "When something goes wrong"). Imported first, so it hears every module.
import './failure.ts';
import { fail } from './dom.ts';

/** quiet: the browser's notice that a ResizeObserver deferred some of its work to the next frame; nothing failed. */
const BENIGN = /^ResizeObserver loop/;

window.addEventListener('error', (e) => {
  if (!e.error && BENIGN.test(e.message)) return;
  fail('finish that', e.error ?? e.message);
});
window.addEventListener('unhandledrejection', (e) => fail('finish that', e.reason));

// what was kept under the app's old name could not be moved to its own (head.html tried, before the first paint)
const unmoved = document.documentElement.dataset['unmoved'];
if (unmoved) fail("move what this browser kept under the app's old name", unmoved);
