// Earth: the planet's disc low in the frame against the deep (space.ts), broad land and water under
// slow clouds, a soft halo of air round it. Night crosses the disc over the practice. The breath
// swells the halo, a bell sends a ripple of light round the air, and the heart lifts the halo a little.

import type { Light, Signals } from '../scene.ts';
import { css, mix, type RGB, rgb } from '../sky.ts';
import { seeded } from './day.ts';
import { drawDeep } from './space.ts';

const AIR = rgb('#a9d4ff');
const SEA = [rgb('#3a7fb5'), rgb('#173d6b')] as const;
const NIGHT = rgb('#03040c');
/** Broad land: where on the disc (in radii from its centre), how wide and tall, its turn, its colour. */
const LAND: readonly { x: number; y: number; rx: number; ry: number; turn: number; colour: RGB }[] = [
  { x: -0.45, y: -0.5, rx: 0.42, ry: 0.22, turn: 0.5, colour: rgb('#6f9060') },
  { x: -0.2, y: -0.12, rx: 0.2, ry: 0.34, turn: -0.3, colour: rgb('#7d9a62') },
  { x: 0.5, y: -0.62, rx: 0.36, ry: 0.17, turn: -0.4, colour: rgb('#9c9166') },
  { x: 0.72, y: -0.2, rx: 0.24, ry: 0.3, turn: 0.35, colour: rgb('#74935f') },
  { x: 1.25, y: -0.5, rx: 0.3, ry: 0.2, turn: 0.2, colour: rgb('#8f8c62') },
];
/** The same clouds every time: where along their drift, how high on the disc, size, flatness, speed. */
const CLOUDS = (() => {
  const next = seeded(31);
  return Array.from({ length: 8 }, () => ({
    x: next(),
    y: -0.9 + next() * 0.9,
    r: 0.22 + next() * 0.22,
    flat: 0.22 + next() * 0.16,
    speed: 0.0012 + next() * 0.0012,
  }));
})();
/** Where on the limb the light stands (the day side, right of the top): bells ripple out from here. */
const LIT = -Math.PI / 2 + 0.6;

export function drawEarth(g: CanvasRenderingContext2D, s: Signals): Light {
  const { W, H } = s;
  const a0 = g.globalAlpha;
  const e = s.breath.expansion;
  const dark = drawDeep(g, s);
  const cx = W / 2;
  const cy = H * 0.82;
  const R = Math.min(W * 0.46, H * 0.46);

  // the air: a halo whose reach and brightness swell with the breath (and a little with the heart
  // and the sound), dimming as night comes
  const reach = R * (1.1 + 0.09 * e + 0.015 * s.heart.pulse);
  const bright = (0.32 + 0.26 * e + 0.1 * s.heart.pulse + 0.15 * s.level * s.level) * (1 - 0.35 * s.progress);
  const halo = g.createRadialGradient(cx, cy, R * 0.96, cx, cy, reach);
  halo.addColorStop(0, css(AIR, Math.min(1, bright)));
  halo.addColorStop(1, css(AIR, 0));
  g.fillStyle = halo;
  g.fillRect(cx - reach, cy - reach, reach * 2, reach * 2);

  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, 7);
  g.clip();
  const sea = g.createRadialGradient(cx + R * 0.25, cy - R * 0.45, 0, cx, cy, R);
  sea.addColorStop(0, css(SEA[0]));
  sea.addColorStop(1, css(SEA[1]));
  g.fillStyle = sea;
  g.fillRect(cx - R, cy - R, R * 2, R * 2);
  // the land turns slowly under us with the practice
  const turned = -0.3 * s.progress;
  for (const l of LAND) {
    g.fillStyle = css(l.colour, 0.9);
    g.beginPath();
    g.ellipse(cx + (l.x + turned) * R, cy + l.y * R, l.rx * R, l.ry * R, l.turn, 0, 7);
    g.fill();
  }
  // clouds: soft, flat, drifting; each comes and goes beyond the disc's edge
  const seconds = s.still ? 0 : s.now / 1000;
  for (const c of CLOUDS) {
    const along = c.x + seconds * c.speed;
    const u = along - Math.floor(along);
    const r = c.r * R;
    g.save();
    g.translate(cx + (u * 3.2 - 1.6) * R, cy + c.y * R);
    g.scale(1, c.flat);
    const cloud = g.createRadialGradient(0, 0, 0, 0, 0, r);
    cloud.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
    cloud.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = cloud;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  }
  // the air seen edge-on: light gathering toward the limb
  const rim = g.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
  rim.addColorStop(0, css(AIR, 0));
  rim.addColorStop(1, css(AIR, 0.38));
  g.fillStyle = rim;
  g.fillRect(cx - R, cy - R, R * 2, R * 2);
  // night: its soft edge crosses the disc from the left, leaving a crescent of day at the end
  const at = R * (-1.5 + 2.4 * s.progress);
  const soft = R * 0.36;
  const dx = Math.cos(-0.3);
  const dy = Math.sin(-0.3);
  const night = g.createLinearGradient(
    cx + dx * (at - soft),
    cy + dy * (at - soft),
    cx + dx * (at + soft),
    cy + dy * (at + soft),
  );
  night.addColorStop(0, css(NIGHT, 0.88));
  night.addColorStop(1, css(NIGHT, 0));
  g.fillStyle = night;
  g.fillRect(cx - R, cy - R, R * 2, R * 2);
  g.restore();

  // a bell: a ripple of light running round the air, both ways from where the light stands
  if (!s.still) {
    g.strokeStyle = css(AIR);
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (const t of s.strikes) {
      const k = (s.now - t) / 5200;
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off;
        if (kk <= 0 || kk >= 1) continue;
        g.globalAlpha = a0 * (1 - kk) * 0.6 * Math.min(1, kk * 12);
        for (const side of [-1, 1]) {
          const a = LIT + side * kk * Math.PI;
          g.beginPath();
          g.arc(cx, cy, R * (1.015 + 0.02 * kk), a - 0.16, a + 0.16);
          g.stroke();
        }
      }
    }
  }
  g.globalAlpha = a0;
  return { x: cx + R * Math.cos(LIT), y: cy + R * Math.sin(LIT), colour: AIR, muted: mix(AIR, dark, 0.4) };
}
