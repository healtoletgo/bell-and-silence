// The listener drawn as an ensō, the brush circle of Zen: what it hears, at a glance.
//
// A brush turns once a phrase, its stroke trailing behind it and running dry. Nothing heard: faint
// ink, stirred by the microphone's level. The bowl heard: the ink warms to gold and shimmers. Each
// strike of the chimes leaves a dot where the brush is as it is heard, so a phrase lays its dots
// around the circle one by one; a sure strike breathes a soft ring out of its dot, a doubtful one is
// a pale ring. The phrase heard: the circle completes and glows. Lost: its dots grey and fade.
import { type Phrase, SURE } from '../chime/modem.ts';

/** what the listener hears now */
export interface Heard {
  /** the microphone's level (RMS) */
  level: number;
  /** how surely the bowl is ringing, 0..1 */
  bowl: number;
  /** strikes in a phrase, and seconds from one to the next: the brush turns once a phrase */
  strikes: number;
  period: number;
  /** the phrase being heard: each strike's sureness so far, and how it ended */
  phrase: Phrase | null;
}

const INK = [43, 53, 39] as const; // #2b3527
const GOLD = [184, 138, 53] as const; // #b88a35
const LEAF = [63, 83, 58] as const; // #3f533a
const PAPER = [251, 249, 244] as const; // #fbf9f4
/** how far behind the brush its stroke trails before it runs dry */
const TRAIL = Math.PI * 1.7;

const mix = (a: readonly number[], b: readonly number[], t: number): number[] =>
  a.map((x, i) => x + ((b[i] ?? 0) - x) * t);
const rgba = (c: readonly number[], a: number): string =>
  `rgba(${Math.round(c[0] ?? 0)},${Math.round(c[1] ?? 0)},${Math.round(c[2] ?? 0)},${Math.max(0, a).toFixed(3)})`;
const ease = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

interface Dot {
  angle: number;
  sure: number;
  born: number;
  /** the phrase it belongs to (its sureness list) */
  of: readonly number[];
}

export class Enso {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private warm = 0; // the bowl's warmth, eased
  private stir = 0; // the level, eased
  private dots: Dot[] = [];
  /** how each phrase ended, and when */
  private ends = new Map<readonly number[], { how: 'heard' | 'lost'; at: number }>();
  private t0: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('enso: no 2d context');
    this.g = g;
  }

  draw(h: Heard, now: number): void {
    const { canvas, g } = this;
    const dpr = window.devicePixelRatio || 1;
    const css = canvas.clientWidth;
    if (canvas.width !== Math.round(css * dpr)) {
      canvas.width = Math.round(css * dpr);
      canvas.height = Math.round(css * dpr);
      canvas.style.height = `${css}px`;
    }
    const W = canvas.width;
    const R = W * 0.36;
    const cx = W / 2;
    const cy = W / 2;
    g.clearRect(0, 0, W, W);
    this.t0 ??= now;

    this.warm += (Math.min(1, h.bowl) - this.warm) * 0.06;
    this.stir += (Math.min(1, h.level * 30) - this.stir) * 0.2;

    // the brush: once round a phrase (its strikes and its opening)
    const turn = (h.strikes + 1) * h.period * 1000;
    const step = (2 * Math.PI) / (h.strikes + 1);
    const head = -Math.PI / 2 + (2 * Math.PI * (now - this.t0)) / turn;

    // each strike heard leaves a dot where the brush is
    const p = h.phrase;
    if (p) {
      const mine = this.dots.filter((d) => d.of === p.sure).length;
      for (let i = mine; i < p.sure.length; i++) {
        // strikes heard together (a frame late) are laid back along the brush's path, a period apart
        const back = (p.sure.length - 1 - i) * step;
        this.dots.push({ angle: head - back, sure: p.sure[i] ?? 0, born: now, of: p.sure });
      }
      if (p.end && !this.ends.has(p.sure)) this.ends.set(p.sure, { how: p.end, at: now });
    }
    // a phrase's dots stay while it is heard; once over, or once another is heard, they fade
    const current = p?.sure;
    const life = (d: Dot): number => {
      const end = this.ends.get(d.of);
      if (end) return 1 - ease((now - end.at - (end.how === 'heard' ? 3000 : 600)) / 1500);
      if (d.of !== current) return 1 - ease((now - d.born - turn) / 1200);
      return 1;
    };
    this.dots = this.dots.filter((d) => life(d) > 0);
    for (const [k, e] of this.ends) if (!this.dots.some((d) => d.of === k) && now - e.at > 6000) this.ends.delete(k);

    let heardAt: number | null = null;
    for (const e of this.ends.values()) if (e.how === 'heard' && now - e.at < 4500) heardAt = e.at;
    const whole = heardAt === null ? 0 : ease((now - heardAt) / 700) * (1 - ease((now - heardAt - 3000) / 1500));

    // the glow of a phrase heard, and the circle it completes
    if (whole > 0) {
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.lineWidth = W * 0.07;
      g.strokeStyle = rgba(GOLD, 0.1 * whole);
      g.stroke();
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.lineWidth = W * 0.012;
      g.strokeStyle = rgba(mix(GOLD, LEAF, 0.4), 0.55 * whole);
      g.stroke();
    }

    // the stroke, trailing the brush; the bowl warms it and makes it shimmer
    const shimmer = this.warm * (0.5 + 0.5 * Math.sin(now / 420));
    const colour = mix(mix(INK, GOLD, this.warm), PAPER, 0.15 * shimmer);
    const alpha = 0.2 + 0.6 * this.warm;
    this.brush(cx, cy, R, head, W, colour, alpha, now);

    // the dots, and the breath out of each sure one
    for (const d of this.dots) {
      const a = life(d);
      const x = cx + Math.cos(d.angle) * R;
      const y = cy + Math.sin(d.angle) * R;
      const end = this.ends.get(d.of);
      const lost = end?.how === 'lost' ? ease((now - end.at) / 500) : 0;
      const good = d.sure >= SURE;
      if (good && !lost) {
        // a soft ring breathed out of the dot as it lands, and again as its phrase is heard
        for (const t of end?.how === 'heard' ? [d.born, end.at] : [d.born]) {
          const q = (now - t) / 1100;
          if (q < 0 || q > 1) continue;
          g.beginPath();
          g.arc(x, y, W * (0.02 + 0.09 * ease(q)), 0, Math.PI * 2);
          g.fillStyle = rgba(GOLD, 0.2 * (1 - q) * a);
          g.fill();
        }
      }
      const r = W * 0.021 * ease((now - d.born) / 300) * (good ? 1 : 0.8);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      if (good) {
        g.fillStyle = rgba(mix(LEAF, INK, lost * 0.6), (0.9 - 0.5 * lost) * a);
        g.fill();
      } else {
        g.fillStyle = rgba(PAPER, a);
        g.fill();
        g.lineWidth = W * 0.006;
        g.strokeStyle = rgba(mix(GOLD, INK, lost), 0.9 * a);
        g.stroke();
      }
    }
  }

  /** the stroke: full at the brush, thinning behind it to a dry tail, its edge stirred by sound */
  private brush(
    cx: number,
    cy: number,
    R: number,
    head: number,
    W: number,
    colour: readonly number[],
    alpha: number,
    now: number,
  ): void {
    const g = this.g;
    const steps = 160;
    // p: 0 at the brush, 1 at the dry end
    const width = (p: number): number => W * (0.005 + 0.05 * (1 - p) ** 1.2 * (0.7 + 0.3 * Math.sin(p * 6 + 1.1) ** 2));
    const wob = (a: number, k: number, p: number): number =>
      Math.sin(a * 7 + k) * 0.004 +
      Math.sin(a * 13 + k * 2 + now / 700) * 0.004 * (0.25 + this.stir + 0.5 * this.warm) +
      (k - 2) * 0.007 * p ** 2.5; // the bristles part as the brush runs dry
    const span = TRAIL / (2 * Math.PI);
    for (const [k, a0] of [
      [0, 1],
      [2.1, 0.35],
      [4.3, 0.25],
    ] as const) {
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const a = head - p * TRAIL;
        const r = R * (1 + wob(a, k, p)) + width(p) / 2;
        if (i === 0) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      for (let i = steps; i >= 0; i--) {
        const p = i / steps;
        const a = head - p * TRAIL;
        const r = R * (1 + wob(a, k + 1, p)) - width(p) / 2;
        g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      g.closePath();
      // the ink thins along the trail: faint at the dry end, full at the brush
      const grad = g.createConicGradient(head - TRAIL, cx, cy);
      grad.addColorStop(0, rgba(colour, 0));
      grad.addColorStop(0.25 * span, rgba(colour, alpha * a0 * 0.3));
      grad.addColorStop(0.6 * span, rgba(colour, alpha * a0 * 0.75));
      grad.addColorStop(span, rgba(colour, alpha * a0));
      grad.addColorStop(Math.min(1, span + 0.001), rgba(colour, 0));
      g.fillStyle = grad;
      g.fill();
    }
    // the brush itself: round, and fullest
    g.beginPath();
    // its forward half only, so it does not lie twice over the stroke
    g.arc(cx + Math.cos(head) * R, cy + Math.sin(head) * R, width(0) * 0.5, head, head + Math.PI);
    // as dark as the three layers of stroke under it together
    g.fillStyle = rgba(colour, 1 - (1 - alpha) * (1 - 0.35 * alpha) * (1 - 0.25 * alpha));
    g.fill();
  }
}
