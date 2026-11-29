// The breath, shown on its own: a small picture drawn over a scene that does not breathe (a
// picture, a video, a colour), above the scene and below the words. Five of them, each a pure
// function of the frame's Signals: the form follows breath.expansion, which is already continuous
// and rests during a hold, so nothing here keeps state and nothing can jump. A slow shimmer rides
// on the clock (never on the breath) and stops when motion is reduced. Low and central (0.58 H),
// faint enough for the edge of the eye.

import { cosEase } from '../ease.ts';
import type { Signals } from './scene.ts';
import { css, mix, type RGB, rgb } from './sky.ts';

export type BreathViz = 'light' | 'pond' | 'blossom' | 'wave' | 'orb';
export const BREATH_VIZ: readonly { id: BreathViz; name: string }[] = [
  { id: 'light', name: 'Atmospheric light' },
  { id: 'pond', name: 'Pond' },
  { id: 'blossom', name: 'Blossom' },
  { id: 'wave', name: 'Wave' },
  { id: 'orb', name: 'Orb' },
];

/** The tone when the scene has no light of its own. */
const SILVER = rgb('#c4cfdf');
const WHITE: RGB = [255, 255, 255];
/** Where it sits: under the middle of the words, clear of their centre. */
const CENTRE_Y = 0.58;
const TAU = Math.PI * 2;

/** What every picture is drawn from. */
interface Frame {
  g: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  /** the unit of size: the frame's short side */
  u: number;
  /** the breath, 0 empty .. 1 full */
  e: number;
  /** seconds for the shimmer; 0 when motion is reduced */
  t: number;
  tone: RGB;
  /** a paler tone, for cores and edges */
  pale: RGB;
}
type Draw = (f: Frame) => void;

// A soft glow, wider and a little brighter as the breath fills.
const light: Draw = ({ g, cx, cy, u, e, t, tone, pale }) => {
  const r = u * (0.15 + 0.27 * e) * (1 + 0.012 * Math.sin(t * 0.37));
  const a = 0.1 + 0.16 * e;
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  glow.addColorStop(0, css(pale, a));
  glow.addColorStop(0.45, css(tone, a * 0.42));
  glow.addColorStop(1, css(tone, 0));
  g.fillStyle = glow;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
};

// Rings on water seen from the bank: they spread as the breath fills and gather as it empties.
const RINGS = 4;
const pond: Draw = ({ g, cx, cy, u, e, t, pale }) => {
  g.lineWidth = Math.max(1, u * 0.0028);
  for (let i = 0; i < RINGS; i++) {
    const r = u * (0.028 + (i + 1) * (0.022 + 0.05 * e)) * (1 + 0.008 * Math.sin(t * 0.5 - i * 1.3));
    // the outer rings are fainter, and come out as the breath fills
    const a = (0.34 - 0.06 * i) * (0.4 + 0.6 * cosEase(e * 1.6 - i * 0.2 + 0.4));
    g.strokeStyle = css(pale, a);
    g.beginPath();
    g.ellipse(cx, cy, r, r * 0.4, 0, 0, TAU);
    g.stroke();
  }
};

// Petals round a still centre: gathered upward as a bud when empty, opened to a flower when full.
// The middle two are the app's two leaves; they stay a little clearer than the rest.
const PETALS = 6;
const blossom: Draw = ({ g, cx, cy, u, e, t, tone, pale }) => {
  const sway = 0.02 * Math.sin(t * 0.31);
  for (let i = 0; i < PETALS; i++) {
    // -1 .. 1 across the fan; the outer petals open a little after the inner ones
    const side = (i - (PETALS - 1) / 2) / (PETALS / 2);
    const open = cosEase(e * 1.3 - 0.3 * Math.abs(side));
    const angle = side * Math.PI * (0.16 + 0.84 * open) + sway;
    const length = u * (0.05 + 0.075 * open);
    const half = length * (0.12 + 0.2 * open);
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const x0 = cx + dx * u * 0.012;
    const y0 = cy + dy * u * 0.012;
    const mx = x0 + dx * length * 0.5;
    const my = y0 + dy * length * 0.5;
    const leaf = Math.abs(side) < 0.4;
    g.fillStyle = css(leaf ? pale : tone, (leaf ? 0.3 : 0.2) * (0.55 + 0.45 * open));
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(mx - dy * half, my + dx * half, x0 + dx * length, y0 + dy * length);
    g.quadraticCurveTo(mx + dy * half, my - dx * half, x0, y0);
    g.fill();
  }
  g.fillStyle = css(pale, 0.5);
  g.beginPath();
  g.arc(cx, cy, u * 0.006, 0, TAU);
  g.fill();
};

// A ribbon of mist: it rises and bows as the breath fills, and settles flat as it empties.
const SPAN = 28;
const wave: Draw = ({ g, cx, cy, u, e, t, pale }) => {
  const half = u * 0.34;
  const base = cy + u * (0.05 - 0.085 * e);
  const bow = u * (0.012 + 0.04 * e);
  const thick = u * (0.008 + 0.02 * e);
  const y = (p: number, sign: number): number => {
    const arch = Math.sin(Math.PI * p);
    const drift = u * 0.005 * Math.sin(p * 7.5 + t * 0.28);
    return base - bow * arch + drift + sign * thick * arch;
  };
  const fade = g.createLinearGradient(cx - half, 0, cx + half, 0);
  const a = 0.14 + 0.2 * e;
  fade.addColorStop(0, css(pale, 0));
  fade.addColorStop(0.5, css(pale, a));
  fade.addColorStop(1, css(pale, 0));
  g.fillStyle = fade;
  g.beginPath();
  for (let i = 0; i <= SPAN; i++) g.lineTo(cx - half + (i / SPAN) * half * 2, y(i / SPAN, -1));
  for (let i = SPAN; i >= 0; i--) g.lineTo(cx - half + (i / SPAN) * half * 2, y(i / SPAN, 1));
  g.closePath();
  g.fill();
};

// A sphere of thin light: larger and more present as the breath fills, both together.
const orb: Draw = ({ g, cx, cy, u, e, t, tone, pale }) => {
  const r = u * (0.045 + 0.105 * e) * (1 + 0.01 * Math.sin(t * 0.43));
  const a = 0.14 + 0.28 * e;
  const body = g.createRadialGradient(cx - r * 0.28, cy - r * 0.32, r * 0.04, cx, cy, r);
  body.addColorStop(0, css(pale, a));
  body.addColorStop(0.55, css(tone, a * 0.5));
  body.addColorStop(0.9, css(tone, a * 0.36));
  body.addColorStop(1, css(tone, 0));
  g.fillStyle = body;
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.fill();
};

const DRAW: Record<BreathViz, Draw> = { light, pond, blossom, wave, orb };

/**
 * Draw one over the scene at the canvas's current alpha; prominence 0..1 scales how much it shows;
 * colour is the scene's light (or null for a neutral silvery tone). Nothing when
 * s.breath.expansion and prominence are ~0.
 */
export function drawBreathViz(
  g: CanvasRenderingContext2D,
  viz: BreathViz,
  s: Signals,
  prominence: number,
  colour: RGB | null,
): void {
  const e = Math.min(1, Math.max(0, s.breath.expansion));
  // with the breath empty it rests, fainter; it is gone only when prominence is
  const shown = Math.min(1, Math.max(0, prominence)) * (0.6 + 0.4 * e);
  const u = Math.min(s.W, s.H);
  if (shown < 0.004 || u <= 0) return;
  const tone = colour ?? SILVER;
  g.save();
  g.globalAlpha *= shown;
  DRAW[viz]({
    g,
    cx: s.W / 2,
    cy: s.H * CENTRE_Y,
    u,
    e,
    t: s.still ? 0 : s.now / 1000,
    tone: mix(tone, WHITE, 0.25),
    pale: mix(tone, WHITE, 0.6),
  });
  g.restore();
}
