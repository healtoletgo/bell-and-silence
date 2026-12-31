// Before the first paint (inlined in the head by the build): what was kept under the app's old name
// moves to its own (src/uncaught.ts says if it could not), then day or night, as kept
// (src/theme.ts), else as the device prefers.
const d = document.documentElement;
let t: string | null = null;
try {
  const old = Object.keys(localStorage).filter((k) => k.startsWith('bellsynth.'));
  for (const k of old) {
    const n = `bellsilence.${k.slice('bellsynth.'.length)}`;
    const v = localStorage.getItem(k);
    if (v !== null && localStorage.getItem(n) === null) localStorage.setItem(n, v);
    localStorage.removeItem(k);
  }
  t = localStorage.getItem('bellsilence.theme');
} catch (e) {
  d.dataset['unmoved'] = String(e);
}
d.dataset['theme'] =
  t === 'day' || t === 'night' ? t : matchMedia('(prefers-color-scheme: light)').matches ? 'day' : 'night';
// the look on trial (looks.css): 'line', 'sky' or 'page'; none is today's
try {
  const k = localStorage.getItem('bellsilence.look');
  if (k) d.dataset['look'] = k;
} catch (e) {
  d.dataset['unlooked'] = String(e);
}
