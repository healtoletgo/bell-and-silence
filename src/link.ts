// The one link every way in uses (docs/design/ways-in.md): a tag, a widget, a shortcut, a tile, a
// voice. The shells pass it here unread; this is its one parser, and the one decision of what it does
// while something is open. No imports: it is tested in Node.

/** A practice's link: this, then its id. The id is in the fragment, so no server sees it. */
export const PLAY_LINK = 'https://bell.healtoletgo.com/play/#';

/** The id a link names; null when it is not a practice's link, or names none that can be read. */
export function linkedId(url: string): string | null {
  if (!url.startsWith(PLAY_LINK)) return null;
  return idOf(url.slice(PLAY_LINK.length));
}

/** An id as a fragment writes it (`:` may arrive as %3A); null when there is none. */
function idOf(written: string): string | null {
  // a % not followed by two hex digits makes decodeURIComponent throw: such text names nothing
  if (/%(?![0-9a-fA-F]{2})/.test(written)) return null;
  const id = written.replaceAll('%3A', ':').replaceAll('%3a', ':');
  return /^[\w.:~-]+$/.test(id) ? id : null;
}

/** The web app's address for a link (`/play/` leads to it): `#play=<id>`, the link again; null when the hash is another's. */
export const linkOfHash = (hash: string): string | null =>
  hash === '#play' || hash.startsWith('#play=') ? `${PLAY_LINK}${hash.slice('#play='.length)}` : null;

/** What is open in the player, as a link finds it: `ended` has played through and waits for Done. */
export interface Open {
  id: string;
  state: 'preparing' | 'playing' | 'paused' | 'ended';
}
/** What a link to `id` does with what is open: it never replaces another that is playing or paused. */
export function whileOpen(open: Open | null, id: string): 'play' | 'resume' | 'nothing' | 'blocked' {
  if (!open || open.state === 'ended') return 'play';
  if (open.id !== id) return 'blocked';
  return open.state === 'paused' ? 'resume' : 'nothing';
}

/** A practice as the phones are told of it: what a widget, shortcut, tile or voice shows and names. */
export interface Listed {
  id: string;
  name: string;
  /** as the app writes it (20–30m) */
  duration: string;
  /** when it was last played (ms); omitted if never */
  played?: number;
}
/** Latest played first; those never played keep the order they are listed in. */
export const byPlayed = (list: readonly Listed[]): Listed[] =>
  [...list].sort((a, b) => (b.played ?? 0) - (a.played ?? 0));
