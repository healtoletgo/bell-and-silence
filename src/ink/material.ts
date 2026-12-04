// Palettes and materials. A palette is the scene's: colours and two numbers for each of Day and Night; nothing in the
// language names a colour. A material is a thing's: its colour, if any, and how it is drawn (docs/ink/core.html, 12-13).

export type Rgb = readonly [number, number, number];
export interface Colours {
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
/** The scene's colours, one set for each ground (ink and light, Materials: the palette is a parameter). */
export interface Palette {
  name: string;
  day: Colours;
  night: Colours;
}
/**
 * A thing's material: how it is drawn, whatever the thing is (docs/ink/core.html, sections 12 and 13). Each axis has a
 * default, so the empty material {} is plain ink.
 */
export interface Material {
  /** its surface, the same by Day and by Night; none (uncoloured) is the contrast ink of the ground */
  colour?: Rgb;
  /** how much of what is behind its fill it hides: 1 opaque, below 1 transparent (default 1) */
  opacity?: number;
  /** how much its outline is drawn, in ink, beyond what the colour rule draws (default 0) */
  outline?: number;
  /** how much light passes through it, filtered by its tint: up to ink's own (the default) only its thin parts, past it
   * its whole body, as a leaf or a petal (1) */
  translucency?: number;
  /** how much light it gives, in its own hue, or the palette's light if uncoloured (default 0) */
  glow?: number;
  /** how much light models its form: the side toward a light and the dark edge (default 1; 0 is a silhouette) */
  lit?: number;
}

/** A colour from its hex, for a material: { colour: hex('#3f7a34') }. */
export const hex = (s: string): Rgb => [
  Number.parseInt(s.slice(1, 3), 16),
  Number.parseInt(s.slice(3, 5), 16),
  Number.parseInt(s.slice(5, 7), 16),
];
type Row = [string, string, string, string, string, string, number, number];
const pal = ([ground, ink, gold, light, lost, shade, lightA, shadeA]: Row, add: boolean): Colours => ({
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
const palette = (name: string, day: Row, night: Row): Palette => ({
  name,
  day: pal(day, false),
  night: pal(night, true),
});

/** The four palettes of ink and light, the same colours as its demos. */
export const palettes = {
  gilded: palette(
    'Gilded glow',
    ['#fbf9f4', '#2b3527', '#bf861a', '#efc65a', '#6d7364', '#2b3527', 0.55, 0.22],
    ['#1d241b', '#f3eee4', '#f2c45e', '#fbe3a4', '#a9b09d', '#050704', 0.5, 0.8],
  ),
  water: palette(
    'Ink in water',
    ['#f4f5f2', '#1d2530', '#1d5596', '#7fb6e6', '#6e7780', '#1d2530', 0.5, 0.22],
    ['#0f151c', '#e2e8ee', '#9ccbfa', '#d0e8ff', '#8b96a1', '#010203', 0.45, 0.8],
  ),
  ember: palette(
    'Ember',
    ['#f8f2ec', '#2a2320', '#c0431a', '#f2944f', '#776c66', '#2a2320', 0.5, 0.22],
    ['#17110e', '#f0e5db', '#ff8b4a', '#ffc28c', '#a29286', '#030201', 0.5, 0.8],
  ),
  frost: palette(
    'Frost',
    ['#f2f6f7', '#22303a', '#1b76a0', '#86cfe9', '#6a7880', '#22303a', 0.5, 0.22],
    ['#0e181d', '#e4eef2', '#b6ebfd', '#e2f8ff', '#8ea0a8', '#010304', 0.42, 0.8],
  ),
} as const satisfies Record<string, Palette>;

export const coloursOf = (p: Palette, night: boolean): Colours => (night ? p.night : p.day);

export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A thing's surface on a ground: its material's colour if it has one, else the ink's (which contrasts with the ground). */
export const surfaceOf = (m: Material, c: Colours): Rgb => m.colour ?? c.ink;

/** A drop's colour: its surface, warmed toward its gold, greyed toward the muted colour. */
export const dropColour = (surface: Rgb, c: Colours, warmth: number, grey: number): Rgb =>
  mixRgb(mixRgb(surface, c.gold, warmth), c.lost, grey);

/** How a thing is drawn: a material's drawing axes, with their defaults (docs/ink/core.html, section 13). */
/** Ink's own translucency: light comes through where it is thin, not through its body. */
export const INK_TRANSLUCENCY = 0.35;

export type Drawn = Required<Omit<Material, 'colour'>>;
export const drawnOf = (m: Material): Drawn => ({
  opacity: m.opacity ?? 1,
  outline: m.outline ?? 0,
  translucency: m.translucency ?? INK_TRANSLUCENCY,
  glow: m.glow ?? 0,
  lit: m.lit ?? 1,
});
/** Whether a material says anything about how it is drawn (a grown part may only carry a colour). */
export const saysDrawn = (m: Material): boolean =>
  m.opacity !== undefined ||
  m.outline !== undefined ||
  m.translucency !== undefined ||
  m.glow !== undefined ||
  m.lit !== undefined;

/** The ordinary styles, each a sentence over the drawing axes, spread into a material: { colour, ...styles.glow }. */
export const styles = {
  ink: {},
  silhouette: { lit: 0 },
  outline: { opacity: 0, outline: 1 },
  transparent: { opacity: 0.35, outline: 1 },
  glow: { glow: 1 },
} as const satisfies Record<string, Material>;
