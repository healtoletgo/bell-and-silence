// A QR code drawn in the brand: round modules and rounded eyes in the dark leaf's green on the
// cloud, and the mark, in full colour, at its heart. The code is made at the highest correction
// (H, 30%), so the mark may cover its centre; the cover is kept to about a twentieth of its area.
import { encode } from 'uqr';
import { CLOUD, MARK } from '../mark.ts';

/** the modules' ink: the dark leaf, deep enough on the cloud for a camera */
const INK = '#3f533a';
/** the eyes: the three 7 × 7 squares in the corners a camera finds the code by */
const EYE = 7;

/** The QR code of `text` as an SVG document's markup, `size` modules across with its quiet border. */
export function qrSvg(text: string): string {
  const border = 2;
  const { data, size } = encode(text, { ecc: 'H', border });
  const eyes = [
    [border, border],
    [size - border - EYE, border],
    [border, size - border - EYE],
  ] as const;
  const inEye = (x: number, y: number): boolean =>
    eyes.some(([ex, ey]) => x >= ex && x < ex + EYE && y >= ey && y < ey + EYE);
  // the mark's clearing: an odd number of modules, about a quarter of the code across, centred
  let k = Math.round((size - 2 * border) * 0.24);
  if (k % 2 === 0) k += 1;
  const c0 = (size - k) / 2;
  const inClearing = (x: number, y: number): boolean => x >= c0 && x < c0 + k && y >= c0 && y < c0 + k;

  let dots = '';
  for (const [y, row] of data.entries())
    for (const [x, on] of row.entries())
      if (on && !inEye(x, y) && !inClearing(x, y))
        dots += `M${x + 0.5} ${y + 0.04}a.46 .46 0 1 1 0 .92a.46 .46 0 1 1 0-.92z`;
  const eyeMarks = eyes
    .map(
      ([x, y]) =>
        `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${INK}"/>` +
        `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".9" fill="${INK}"/>`,
    )
    .join('');
  // the mark, a module in from the clearing's edge
  const w = k - 1.6;
  const s = w / MARK.width;
  const mx = c0 + 0.8;
  const my = c0 + (k - MARK.height * s) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${border}" fill="${CLOUD}"/>` +
    `<path fill="${INK}" d="${dots}"/>${eyeMarks}` +
    `<g transform="translate(${mx} ${my}) scale(${s})">${MARK.shapes.replaceAll("'", '"')}</g></svg>`
  );
}
