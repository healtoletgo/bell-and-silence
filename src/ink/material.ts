// Materials (ink and light, Materials: the palette is a parameter). A material is colours and two numbers for each of Day
// and Night; nothing in the language names a colour. A thing may carry its own material (a leaf's green) as a value.

export type Rgb = readonly [number, number, number];
export interface Palette {
  /** the page's ground, and the horizon far ink fades toward */
  ground: Rgb;
  /** the ink's colour on this ground, in contrast to it: lines, outlines, and the surface of an uncoloured thing */
  ink: Rgb;
  /** what ink warms toward: the brightest drop */
  gold: Rgb;
  /** the colour of light */
  light: Rgb;
  /** the muted grey of a drop that has greyed */
  lost: Rgb;
  /** light with a negative sign: unreachable */
  shade: Rgb;
  /** how strongly a light shows, and shade */
  lightA: number;
  shadeA: number;
  /** light is added (Night) or laid over (Day) */
  add: boolean;
}
export interface Material {
  name: string;
  /** a coloured thing's surface, the same by Day and by Night (docs/ink/core.html, section 12); none for uncoloured ink */
  colour?: Rgb;
  day: Palette;
  night: Palette;
}

const hex = (s: string): Rgb => [
  Number.parseInt(s.slice(1, 3), 16),
  Number.parseInt(s.slice(3, 5), 16),
  Number.parseInt(s.slice(5, 7), 16),
];
type Row = [string, string, string, string, string, string, number, number];
const pal = ([ground, ink, gold, light, lost, shade, lightA, shadeA]: Row, add: boolean): Palette => ({
  ground: hex(ground),
  ink: hex(ink),
  gold: hex(gold),
  light: hex(light),
  lost: hex(lost),
  shade: hex(shade),
  lightA,
  shadeA,
  add,
});
const material = (name: string, day: Row, night: Row): Material => ({
  name,
  day: pal(day, false),
  night: pal(night, true),
});

/** The four materials of ink and light, the same colours as its demos. */
export const materials = {
  gilded: material(
    'Gilded glow',
    ['#fbf9f4', '#2b3527', '#bf861a', '#efc65a', '#6d7364', '#2b3527', 0.55, 0.22],
    ['#1d241b', '#f3eee4', '#f2c45e', '#fbe3a4', '#a9b09d', '#050704', 0.5, 0.8],
  ),
  water: material(
    'Ink in water',
    ['#f4f5f2', '#1d2530', '#1d5596', '#7fb6e6', '#6e7780', '#1d2530', 0.5, 0.22],
    ['#0f151c', '#e2e8ee', '#9ccbfa', '#d0e8ff', '#8b96a1', '#010203', 0.45, 0.8],
  ),
  ember: material(
    'Ember',
    ['#f8f2ec', '#2a2320', '#c0431a', '#f2944f', '#776c66', '#2a2320', 0.5, 0.22],
    ['#17110e', '#f0e5db', '#ff8b4a', '#ffc28c', '#a29286', '#030201', 0.5, 0.8],
  ),
  frost: material(
    'Frost',
    ['#f2f6f7', '#22303a', '#1b76a0', '#86cfe9', '#6a7880', '#22303a', 0.5, 0.22],
    ['#0e181d', '#e4eef2', '#b6ebfd', '#e2f8ff', '#8ea0a8', '#010304', 0.42, 0.8],
  ),
} as const satisfies Record<string, Material>;

export const paletteOf = (m: Material, night: boolean): Palette => (night ? m.night : m.day);

export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A thing's surface on a ground: its material's colour if it has one, else the ink's (which contrasts with the ground). */
export const surfaceOf = (m: Material, night: boolean): Rgb => m.colour ?? paletteOf(m, night).ink;

/** A drop's colour: its surface, warmed toward its gold, greyed toward the muted colour. */
export const dropColour = (surface: Rgb, p: Palette, warmth: number, grey: number): Rgb =>
  mixRgb(mixRgb(surface, p.gold, warmth), p.lost, grey);

/** Sugar: a material with a colour of its own (hex), the same by Day and by Night. */
export const coloured = (m: Material, colour: string): Material => ({ ...m, colour: hex(colour) });
