// The mark: two leaves and the gilded sun above them (the brand's stacked logo, without its words).
// One drawing for every icon the app has: the page's favicon (scripts/build.ts) and the app icons
// on phones, the watch and the desktop (scripts/icons.ts).

/** The mark's geometry, in its own 100 × 72 box: the sun, and the left and right leaves. */
export const SUN = { cx: 50, cy: 11, r: 9.5 } as const;
export const LEAVES = [
  'M47 68C22 68 5 50 6 22c24 1 41 18 41 46z',
  'M53 68c25 0 42-18 41-46-24 1-41 18-41 46z',
] as const;

/** The mark's own box, and its shapes in it, in the brand's colours. */
export const MARK = {
  width: 100,
  height: 72,
  shapes:
    `<circle cx='${SUN.cx}' cy='${SUN.cy}' r='${SUN.r}' fill='#d6a64b'/>` +
    `<path d='${LEAVES[0]}' fill='#3f533a'/>` +
    `<path d='${LEAVES[1]}' fill='#7a8f63'/>`,
} as const;

/**
 * The mark as a glyph on the icons' 24 grid: the same leaves, drawn in line as every glyph is, and the
 * sun as a dot. Its strokes are the icons' 1.75, given in the mark's units (it is scaled to fit).
 */
const K = 20 / MARK.width;
export const MARK_GLYPH =
  `<g transform="translate(${(24 - MARK.width * K) / 2} ${(24 - MARK.height * K) / 2}) scale(${K})" stroke-width="${1.75 / K}">` +
  `<path d="${LEAVES[0]}${LEAVES[1]}"/>` +
  `<circle cx="${SUN.cx}" cy="${SUN.cy}" r="${SUN.r}" fill="currentColor" stroke="none"/></g>`;

/** The brand's cloud (styles.css --cloud): Day's page, and the ground an app icon stands on. */
export const CLOUD = '#fbf9f4';

/** The mark alone, as an SVG document. */
export const markSvg = (): string =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${MARK.width} ${MARK.height}'>${MARK.shapes}</svg>`;

/** The mark on a dark ground, as Night draws it (styles.css --leafL, --leafR at night). */
export const markNightSvg = (): string =>
  markSvg().replace("fill='#3f533a'", "fill='#f3eee4'").replace("fill='#7a8f63'", "fill='#b5c391'");

/** How an icon's ground is cut: a full square (the platform rounds it), a circle, or macOS's rounded square inset in its frame. */
export type IconShape = 'square' | 'circle' | 'rounded';

/**
 * An icon `size` square: the mark centred, `share` of the width across, on `ground` cut to `shape`
 * (no ground: a layer drawn over another, as Android's foreground is).
 */
export function iconSvg(size: number, share: number, ground: string | null, shape: IconShape = 'square'): string {
  const scale = (size * share) / MARK.width;
  const x = (size - MARK.width * scale) / 2;
  const y = (size - MARK.height * scale) / 2;
  // macOS: the rounded square is 824 of 1024, its corners 185 (Apple's grid)
  const inset = (size * 100) / 1024;
  const cut =
    shape === 'circle'
      ? `<circle cx='${size / 2}' cy='${size / 2}' r='${size / 2}' fill='${ground}'/>`
      : shape === 'rounded'
        ? `<rect x='${inset}' y='${inset}' width='${size - 2 * inset}' height='${size - 2 * inset}' rx='${(size * 185) / 1024}' fill='${ground}'/>`
        : `<rect width='${size}' height='${size}' fill='${ground}'/>`;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>${ground ? cut : ''}<g transform='translate(${x} ${y}) scale(${scale})'>${MARK.shapes}</g></svg>`;
}
