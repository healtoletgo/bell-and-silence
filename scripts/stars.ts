// The bright stars, from the Yale Bright Star Catalogue (5th ed., Hoffleit & Warren; CDS V/50):
// every star to magnitude 4.5, as src/studio/scenes/bright-stars.ts. Run with the catalogue's
// VizieR TSV (columns _RAJ2000, _DEJ2000, HR, Name, Vmag, B-V, Parallax):
//   node scripts/stars.ts bsc.tsv
// The download is not kept; the data file is.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
if (!file) throw new Error('stars: give the catalogue TSV');

/** Light years from a parallax in arcseconds; none (or none to trust) is far. */
const lightYears = (p: number): number => (p > 0.002 ? Math.round(3.2616 / p) : 5000);
const rows: string[] = [];
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const f = line.split('\t');
  if (f.length < 7 || !/^\d/.test(f[0] ?? '')) continue;
  const [ra, dec, hr, , vmag, bv, plx] = f.map((x) => x.trim());
  const mag = Number(vmag);
  if (!Number.isFinite(mag) || mag > 4.5) continue;
  const b = bv === '' || bv === undefined ? 0 : Number(bv);
  rows.push(
    `[${Number(hr)},${Number(ra).toFixed(3)},${Number(dec).toFixed(3)},${mag},${b},${lightYears(Number(plx || 0))}]`,
  );
}
writeFileSync(
  join(ROOT, 'src/studio/scenes/bright-stars.ts'),
  '// Made by scripts/stars.ts from the Yale Bright Star Catalogue (Hoffleit & Warren, 5th ed.; CDS V/50):\n' +
    '// every star to magnitude 4.5. Do not edit; make it again.\n' +
    '/** [HR number, right ascension (degrees, J2000), declination (degrees), magnitude, colour (B−V), light years] */\n' +
    `export const BRIGHT_STARS: readonly (readonly [number, number, number, number, number, number])[] = [\n${rows.join(',\n')},\n];\n`,
);
process.stdout.write(`stars: ${rows.length} stars\n`);
