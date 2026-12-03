// A QR code drawn in the brand: rounded square modules and rounded eyes in the dark leaf's green on
// Day's surface, and the mark, in full colour, at its heart, in a
// round clearing that follows the theme (at night, the night sheet and the night mark). The code is made at the highest correction
// (H, 30%), so the mark may cover its centre; the round clearing is kept to about a fifteenth of its area.
import { encode } from 'uqr';
import { LEAVES, MARK, SUN } from '../mark.ts';

/** the ground: Day's surface (styles.css --surface), the sheet the code is shown on, in either theme */
const GROUND = '#f3eee4';
/** the modules' ink: the dark leaf, deep enough on the cloud for a camera */
const INK = '#3f533a';
/** the eyes: the three 7 × 7 squares in the corners a camera finds the code by */
const EYE = 7;
/** the clearing's radius, as a share of the code's width: about a fifteenth of its area */
const RING = 0.145;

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
  // the mark's clearing: a circle at the centre, its radius RING of the code across
  const mid = size / 2;
  const radius = (size - 2 * border) * RING;
  const inClearing = (x: number, y: number): boolean => Math.hypot(x + 0.5 - mid, y + 0.5 - mid) < radius + 0.35;

  // each module a rounded square, a little apart from its neighbours
  const i = 0.06,
    r = 0.28,
    b = 1 - 2 * i - 2 * r;
  let dots = '';
  for (const [y, row] of data.entries())
    for (const [x, on] of row.entries())
      if (on && !inEye(x, y) && !inClearing(x, y))
        dots += `M${x + i + r} ${y + i}h${b}a${r} ${r} 0 0 1 ${r} ${r}v${b}a${r} ${r} 0 0 1-${r} ${r}h-${b}a${r} ${r} 0 0 1-${r}-${r}v-${b}a${r} ${r} 0 0 1 ${r}-${r}z`;
  const eyeMarks = eyes
    .map(
      ([x, y]) =>
        `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.9" fill="none" stroke="${INK}"/>` +
        `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx=".9" fill="${INK}"/>`,
    )
    .join('');
  // the mark, its corners most of a module inside the circle
  const w = (radius - 0.7) / Math.hypot(0.5, MARK.height / MARK.width / 2);
  const s = w / MARK.width;
  const mx = mid - w / 2;
  const my = mid - (MARK.height * s) / 2;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${border}" fill="${GROUND}"/>` +
    `<path fill="${INK}" d="${dots}"/>${eyeMarks}` +
    // the clearing and the mark take the page's theme (its surface and leaves), as the header's mark does
    `<circle cx="${mid}" cy="${mid}" r="${radius - 0.15}" fill="var(--surface, ${GROUND})"/>` +
    `<g transform="translate(${mx} ${my}) scale(${s})">` +
    `<circle cx="${SUN.cx}" cy="${SUN.cy}" r="${SUN.r}" fill="#d6a64b"/>` +
    `<path d="${LEAVES[0]}" fill="var(--leafL, #3f533a)"/><path d="${LEAVES[1]}" fill="var(--leafR, #7a8f63)"/></g></svg>`
  );
}
