// The ways in (docs/design/ways-in.md): a link opens a practice and plays it, and the phones are
// told what there is to name. Every way in ends in openLink.
import { toast } from '../dom.ts';
import { JOIN_LINK } from '../join.ts';
import { byPlayed, type Listed, linkedId, linkOfHash, whileOpen } from '../link.ts';
import * as K from '../score/index.ts';
import { sessions } from '../time/db.ts';
import { changedDraft, lenText, practiceIds } from './catalog.ts';
import { joinLinkOpened } from './devices.ts';
import { open as openPage } from './edit.ts';
import { go } from './nav.ts';
import { keepAsDone, openSession, playable, playWhole, press } from './player.ts';
import { baseOf, currentId, needsText, S, tryLayout, wasDeleted } from './store.ts';
import { ui } from './ui.ts';

/** A way in that names nothing: Home (unless something is open over the page), and why. */
function refuse(words: string): void {
  if (!openSession() && ui.view !== 'home') go({ view: 'home' });
  toast(words);
}

/** Play a practice as its row on Home does; one that cannot be played shows its page, which says why. */
function start(id: string): void {
  const played = changedDraft(id) ?? id;
  const { L } = tryLayout(played);
  if (playable(played, L)) {
    keepAsDone();
    playWhole(played);
  } else if (!openSession()) openPage(id);
  else if (L && !L.fits) toast(`Too short to play: this ${needsText(L.required)}.`);
  else toast(`“${K.displayName(S, id)}” cannot be played.`);
}

/** A link arrived, from anywhere. */
export function openLink(url: string): void {
  // another device's code, opened by the phone's own camera
  if (url.startsWith(JOIN_LINK)) {
    if (!joinLinkOpened(url)) toast('That link isn’t another device’s code.');
    return;
  }
  const linked = linkedId(url);
  if (linked === null) {
    refuse('That link doesn’t name a practice.');
    return;
  }
  // a built-in taken out names the one in its place: a tag already written still works
  const id = currentId(linked);
  if (K.kindOf(S, id) === 'score' && K.isPiece(S, id)) {
    if (!openSession()) openPage(id);
    toast(`“${K.displayName(S, id)}” is a piece, not a practice.`);
    return;
  }
  if (!practiceIds().includes(id)) {
    refuse(wasDeleted(id) ? 'That practice was deleted.' : 'That practice isn’t on this device.');
    return;
  }
  const now = openSession();
  switch (whileOpen(now && { id: baseOf(now.id), state: now.state }, id)) {
    case 'nothing':
      break;
    case 'resume':
      press('playing');
      break;
    case 'blocked':
      toast(`“${now?.name}” is ${now?.state === 'paused' ? 'paused' : 'still playing'}.`, {
        label: `Play “${K.displayName(S, id)}”`,
        run: () => start(id),
      });
      break;
    case 'play':
      start(id);
  }
}

/** In a browser, the link arrives as `#play=<id>`: taken from the address, so a reload does not play again. */
export function openFromAddress(): void {
  const url = linkOfHash(location.hash);
  if (url === null) return;
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  openLink(url);
}

/** Every practice on Home, as the phones are told of them: latest played first. */
export async function practicesNow(): Promise<Listed[]> {
  const last = new Map<string, number>();
  for (const s of await sessions()) {
    const at = Math.max(0, ...s.stretches.map((x) => x.wall));
    if (at > (last.get(s.of) ?? 0)) last.set(s.of, at);
  }
  return byPlayed(
    practiceIds().map((id) => {
      const played = last.get(id);
      return {
        id,
        name: K.displayName(S, id),
        duration: lenText(changedDraft(id) ?? id),
        ...(played ? { played } : {}),
      };
    }),
  );
}
