// Renaming a thing where its name stands: one behaviour, for every name that can be changed.

/** What a field renames. */
export interface Naming {
  /** the name it has of its own; empty when it goes by its default */
  kept: string;
  /** what it is called with no name of its own */
  byDefault: string;
  /** keep this name; empty: the default is back */
  keep: (name: string) => void;
}

/** A name as it is kept: one line, no space round it. */
export const asName = (typed: string): string => typed.replace(/\s+/g, ' ').trim();

/**
 * Make a field (an input, or words that can be typed in) rename a thing: Enter, or leaving it, keeps what is
 * typed; Escape puts back what was there; left empty, the thing has its default name again.
 */
export function renames(field: HTMLElement, o: Naming): void {
  const input = field instanceof HTMLInputElement ? field : null;
  let kept = asName(o.kept);
  const read = (): string => asName(input ? input.value : (field.textContent ?? ''));
  const show = (): void => {
    if (input) input.value = kept;
    else field.textContent = kept || o.byDefault;
  };
  if (input) input.placeholder = o.byDefault;
  show();
  field.addEventListener('keydown', (e) => {
    // an input method's own Enter and Escape are its
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') show();
    field.blur();
  });
  field.addEventListener('blur', () => {
    const now = read();
    const own = now === o.byDefault && !kept ? '' : now;
    if (own !== kept) {
      // recorded first: keeping it draws the page again, which takes this field away and so leaves it once more
      kept = own;
      o.keep(own);
    }
    show();
    field.scrollLeft = 0;
  });
}
