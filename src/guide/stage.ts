// The stage: the real app, put into one named state from the address, for the style guide's frames.
//   #s=home
//   #s=editor&id=score:work-rest[&sel=0.1][&panel=sheet|catalog][&q=kind][&more=1]
//   #s=bell&id=bell:breath
//   #s=player&id=score:sit
import './env.ts';
import { installInstrument, openBell } from '../bells/index.ts';
import * as K from '../score/index.ts';
import { openEditor } from '../studio/edit.ts';
import { installStudio } from '../studio/index.ts';
import { playObject } from '../studio/player.ts';
import { S } from '../studio/store.ts';
import { render, ui } from '../studio/ui.ts';

installInstrument();
installStudio();

const q = new URLSearchParams(location.hash.slice(1));
const id = q.get('id') ?? '';
const s = q.get('s') ?? 'home';
if (s === 'editor' && K.get(S, id)) {
  openEditor(K.instantiate(S, id));
  const sel = q.get('sel');
  if (sel != null) ui.sel = sel === '' ? [] : sel.split('.').map(Number);
  const panel = q.get('panel');
  if (panel === 'sheet' || panel === 'catalog') ui.panel = panel;
  if (q.get('more') === '1') ui.moreOpen = true;
  const find = q.get('q');
  const box = document.getElementById('csearch');
  if (find && box instanceof HTMLInputElement) box.value = find;
  render();
} else if (s === 'bell' && K.get(S, id)) openBell(K.patchOf(S, id));
else if (s === 'player' && K.get(S, id)) playObject(id);
