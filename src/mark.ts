// The mark: two leaves and the gilded sun above them (the brand's stacked logo, without its words).
// One drawing for every icon the app has: the page's favicon (scripts/build.ts) and the app icons
// on phones, the watch and the desktop (scripts/icons.ts).

/** The mark's own box, and its shapes in it. */
export const MARK = {
  width: 100,
  height: 72,
  shapes:
    "<circle cx='50' cy='11' r='9.5' fill='#d6a64b'/>" +
    "<path d='M47 68C22 68 5 50 6 22c24 1 41 18 41 46z' fill='#3f533a'/>" +
    "<path d='M53 68c25 0 42-18 41-46-24 1-41 18-41 46z' fill='#7a8f63'/>",
} as const;

/** The brand's cloud (styles.css --cloud): Day's page, and the ground an app icon stands on. */
export const CLOUD = '#fbf9f4';

/** The mark alone, as an SVG document. */
export const markSvg = (): string =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${MARK.width} ${MARK.height}'>${MARK.shapes}</svg>`;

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
