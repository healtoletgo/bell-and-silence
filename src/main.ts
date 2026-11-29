// The page: the bell instrument first (the studio strikes its bells), then the studio.
import { installInstrument } from './bells/index.ts';
import { installPages } from './pages.ts';
import { installStudio } from './studio/index.ts';

installInstrument();
installStudio();
installPages();
