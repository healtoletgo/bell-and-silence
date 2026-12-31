// The stage: the real app, put into one named state from the address, for the style guide's frames.
//   #s=home
//   #s=editor&id=score:work-rest[&sel=0.1][&panel=sheet|catalog][&q=kind]
//   #s=player&id=score:sit
//   #s=about
import './env.ts';
import '../uncaught.ts';
import { installInstrument } from '../bells/index.ts';
import * as K from '../score/index.ts';
import { showAbout } from '../studio/about.ts';
import { openEditor } from '../studio/edit.ts';
import { installStudio } from '../studio/index.ts';
import { preview } from '../studio/player.ts';
import { drawScene, QUIET } from '../studio/scene.ts';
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
  const find = q.get('q');
  const box = document.getElementById('csearch');
  if (find && box instanceof HTMLInputElement) box.value = find;
  render();
} else if (s === 'about') showAbout();
else if (s === 'player' && K.get(S, id)) preview(id);
else if (s === 'scene') {
  // one drawn scene, the whole frame, as the player draws it a few seconds in (for looking at a sky)
  //   #s=scene&name=space&seed=3[&progress=0.5]
  const name = q.get('name') ?? 'space';
  const c = document.createElement('canvas');
  c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99';
  document.body.appendChild(c);
  const W = innerWidth;
  const H = innerHeight;
  c.width = W * devicePixelRatio;
  c.height = H * devicePixelRatio;
  const g = c.getContext('2d');
  if (g) {
    g.scale(devicePixelRatio, devicePixelRatio);
    drawScene(
      g,
      { draw: 'drawn', name: name as never },
      {
        ...QUIET,
        seed: Number(q.get('seed') ?? 0),
        progress: Number(q.get('progress') ?? 0.3),
        at: 5,
        now: 5000,
        W,
        H,
        still: false,
      },
    );
  }
}
