// The page: what goes wrong is said first, then the bell instrument (the studio strikes its bells),
// then the studio.
import './uncaught.ts';
import { installInstrument } from './bells/index.ts';
import { installNative } from './native.ts';
import { installPages } from './pages.ts';
import { installStudio } from './studio/index.ts';
import { press } from './studio/player.ts';

installInstrument();
installStudio();
installPages();
installNative({ press });
