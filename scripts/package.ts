// Every distributable: today the desktop installers in dist/desktop, for macOS (.dmg and .zip, Apple
// silicon) and Windows (x64, an installer and a .zip), made on a Mac. The iOS and Android archives
// are holes (DESIGN.md: The npm commands).
import { electronBuild } from './electron.ts';

await electronBuild(['--mac', '--win']);
