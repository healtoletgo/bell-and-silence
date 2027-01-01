// The page: what goes wrong is said first, then the bell instrument (the studio strikes its bells),
// then the studio.
import './uncaught.ts';
import { installInstrument } from './bells/index.ts';
import { fail } from './dom.ts';
import { barsFollowPage, installNative } from './native.ts';
import { installWays } from './native-ways.ts';
import { installPages } from './pages.ts';
import { installStudio } from './studio/index.ts';
import { back } from './studio/nav.ts';
import { press } from './studio/player.ts';
import { openFromAddress, openLink, practicesNow } from './studio/ways.ts';
import { themeColor } from './theme.ts';
import { interruptStale, mergeIn } from './time/db.ts';

installInstrument();
installStudio();
installPages(back);
installNative({ press, keep: mergeIn });
installWays({ open: openLink, practices: practicesNow });
openFromAddress();
// the colour at the top of the window, now the theme is known (the build writes Day's)
themeColor();
barsFollowPage();
// a session left open by a page that went away ends where it was last written
interruptStale(Date.now()).catch((err: unknown) => fail('look over the sessions kept here', err));
