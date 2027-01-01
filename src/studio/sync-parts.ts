// What Sync, Add and the join's screens are all made of: a button of words, a quiet line, a row's
// sign, and this device's name, changed in its own place (DESIGN.md, "Sync").
import { el, fail } from '../dom.ts';
import { ICONS, type IconName } from '../icons.ts';
import { appKind, openSettings } from '../native.ts';
import { deviceName, hereSaid, nameDevice, systemName } from './devices.ts';

/** A button of words, in a pill. `key` keeps the keyboard on it across redraws. */
export function word(text: string, run: () => void, o: { icon?: IconName; key?: string; label?: string } = {}) {
  const b = el('button', 'sword');
  b.type = 'button';
  if (o.icon) b.insertAdjacentHTML('afterbegin', ICONS[o.icon]);
  b.append(el('span', null, text));
  b.dataset['key'] = o.key ?? text;
  if (o.label) b.setAttribute('aria-label', o.label);
  b.addEventListener('click', run);
  return b;
}
/** Buttons side by side. */
export function buttons(...b: HTMLElement[]): HTMLElement {
  const d = el('div', 'btns');
  d.append(...b);
  return d;
}
export const quiet = (text: string, cls = 'plede'): HTMLElement => el('p', cls, text);
/** An icon of the app's family, as a row's sign. */
export function sign(name: IconName): HTMLElement {
  const i = el('span', 'sicon');
  i.innerHTML = ICONS[name];
  return i;
}
/** The sign of a device known only by its name. */
export const leadOf = (name: string): IconName =>
  /Mac|PC/.test(name) ? 'computer' : /iPad|tablet/i.test(name) ? 'tablet' : 'phone';

/** Open Settings, at this app's page; nothing where there is no such page (a computer). */
export function settingsButton(): HTMLElement[] {
  const open = openSettings;
  if (!open) return [];
  const b = word(
    'Open Settings',
    () => {
      open().catch((err: unknown) => fail('open Settings', err));
    },
    { key: 'settings' },
  );
  b.classList.add('go');
  return [buttons(b)];
}

/** How to allow the local network, where the phone refuses it. */
export const howToAllow = (): string =>
  appKind() === 'Android'
    ? 'To allow it: Settings › Apps › Bell & Silence › Permissions › Nearby devices.'
    : 'To allow it: Settings › Privacy & Security › Local Network › Bell & Silence.';

// ---------- this device's name, changed in its own place ----------
/** What is typed while it is being changed; null while it is not. */
export let renaming: { v: string } | null = null;
let redraw: () => void = () => undefined;
export const onRename = (f: () => void): void => {
  redraw = f;
};
export function startRename(): void {
  renaming = { v: deviceName() };
  redraw();
  const field = document.querySelector<HTMLInputElement>('#sync input.ren');
  field?.focus({ preventScroll: true });
  field?.select();
}
/** Keep what is typed (`put`: false puts the name back), and hand the keyboard to the pencil. */
export function endRename(put = true, refocus = false): void {
  const r = renaming;
  if (!r) return;
  renaming = null;
  if (put) {
    try {
      nameDevice(r.v);
      announce(`This ${hereSaid()} is now called ${deviceName()}.`);
    } catch (err) {
      fail('keep this device’s name', err);
    }
  }
  redraw();
  if (refocus) document.querySelector<HTMLElement>('#sync [data-key="pen"]')?.focus({ preventScroll: true });
}
/** Leaving Sync: what was typed is kept, as leaving the field keeps it. */
export const leaveRename = (): void => endRename();

/** Whether a finger or the mouse is down: a redraw then would take the button from under its press. */
let down = false;
window.addEventListener('pointerdown', () => (down = true), true);
for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, () => (down = false), true);
/** Whether the page is being drawn: a field taken out by it has not been left. */
export let drawing = false;
export const whileDrawing = (f: () => void): void => {
  drawing = true;
  try {
    f();
  } finally {
    drawing = false;
  }
};

/** The field, in the name's own place: Enter or leaving keeps it, Escape puts it back; emptied, it is
 * the system's name again. `said`: where the line under it is written. */
export function nameField(said: HTMLElement | null): HTMLInputElement {
  const inp = el('input', 'ren');
  inp.type = 'text';
  inp.maxLength = 64;
  inp.value = renaming?.v ?? '';
  inp.placeholder = systemName();
  inp.autocomplete = 'off';
  inp.autocapitalize = 'words';
  inp.spellcheck = false;
  inp.enterKeyHint = 'done';
  inp.dataset['key'] = 'rename';
  inp.setAttribute('aria-label', `Name of this ${hereSaid()}`);
  inp.addEventListener('input', () => {
    if (!renaming) return;
    renaming.v = inp.value;
    if (said) said.textContent = nameSaid();
  });
  inp.addEventListener('keydown', (e) => {
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    // Escape here puts the name back; it is not Back
    e.stopPropagation();
    endRename(e.key === 'Enter', true);
  });
  inp.addEventListener('focusout', (e) => {
    if (drawing || (e.relatedTarget as HTMLElement | null)?.dataset['key'] === 'keepname') return;
    const keep = (): void => {
      if (down) setTimeout(keep, 40);
      else endRename();
    };
    setTimeout(keep);
  });
  return inp;
}
export const nameSaid = (): string =>
  (renaming?.v.length ?? 0) >= 64 ? '64 characters at most.' : 'Its name in Bell & Silence only.';
/** The act beside a name: the pencil, or while it is being changed, the check. */
export function penButton(): HTMLButtonElement {
  const b = el('button', 'iconbtn');
  b.type = 'button';
  const label = renaming ? 'Keep this name' : `Rename this ${hereSaid()}`;
  b.innerHTML = renaming ? ICONS.check : ICONS.pen;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.dataset['key'] = renaming ? 'keepname' : 'pen';
  b.addEventListener('click', () => (renaming ? endRename(true, true) : startRename()));
  return b;
}

// ---------- said once to a screen reader ----------
let last = '';
/** Say `words` to a screen reader, once: the same again says nothing ('' forgets what was said). */
export function announce(words: string): void {
  if (words === last) return;
  last = words;
  const live = document.getElementById('syncLive');
  if (live) live.textContent = words;
}
