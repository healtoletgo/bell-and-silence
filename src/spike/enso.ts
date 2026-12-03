// The listener drawn as an ensō, the brush circle of Zen: what it hears, at a glance.
//
// A brush turns once a phrase, its stroke trailing behind it and running dry to a fine tip. Nothing
// heard: faint ink, stirred by the microphone's level. The bowl heard: the ink warms to gold and
// shimmers. From the bowl's strike the listener foretells the phrase's beat, so a faint dot is laid at
// the brush as each strike sounds, the opening first; read surely, it darkens and breathes a soft ring
// out; doubtful, it fades. The stroke reaches further round with each.
// The phrase heard: the stroke reaches round to just shy of the brush, and the dots breathe again.
// Lost: its dots grey and fade.
import { CLEAR_BY, type Listener, SURE, strikesOf, type Voice } from '../chime/modem.ts';

/** what of the listener the ensō draws (none: not listening yet) */
type Hearing = Pick<Listener, 'level' | 'bowl' | 'phrase' | 'clock' | 'beat'> | null;

const INK = [43, 53, 39] as const; // #2b3527
const GOLD = [184, 138, 53] as const; // #b88a35
const LEAF = [63, 83, 58] as const; // #3f533a
const PAPER = [251, 249, 244] as const; // #fbf9f4
/** how far behind the brush its stroke trails before it runs dry */
const TRAIL = Math.PI * 1.5;
/** the furthest it trails: its dry tip just shy of the brush */
const FULL = Math.PI * 2 - 0.22;
/** how long a dot laid as its strike is due waits to be read surely before it fades (ms) */
const UNREAD_MS = 600;
// (the opening is read only once its phrase is found, which may be after it has faded: it comes back)
/** how early a dot is laid as its strike is due, for the frame it takes to be drawn (s) */
const EARLY_S = 0.016;
/** a beat this much later (s) than the one being drawn is another phrase's */
const NEXT_RUN_S = 1;

const mix = (a: readonly number[], b: readonly number[], t: number): number[] =>
  a.map((x, i) => x + ((b[i] ?? 0) - x) * t);
const rgba = (c: readonly number[], a: number): string =>
  `rgba(${Math.round(c[0] ?? 0)},${Math.round(c[1] ?? 0)},${Math.round(c[2] ?? 0)},${Math.max(0, a).toFixed(3)})`;
const ease = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

interface Dot {
  angle: number;
  born: number;
  /** the phrase it belongs to (its run's id), and which of its strikes (0 the opening) */
  of: number;
  i: number;
  /** when its strike was read surely; null while it is only due */
  read: number | null;
  /** when its strike was heard doubtfully, or never came: it fades */
  gone: number | null;
}

export class Enso {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private warm = 0; // the bowl's warmth, eased
  private stir = 0; // the level, eased
  private dots: Dot[] = [];
  /** how each phrase ended, and when */
  private ends = new Map<number, { how: 'heard' | 'lost'; at: number }>();
  private t0: number | null = null;
  /** the phrase being drawn: when it opens (the listener's beat), how many of its strikes (the opening
   *  first) have dots laid, how many of its strikes read have been taken, and whether it is found */
  private run: { id: number; beat: number; laid: number; taken: number; found: boolean } | null = null;
  /** how far round the stroke reaches, 0 (TRAIL) to 1 (FULL), eased */
  private reach = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('enso: no 2d context');
    this.g = g;
  }

  draw(l: Hearing, v: Voice, now: number): void {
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

    const bowl = l ? l.bowl : 0;
    const level = l ? l.level : 0;
    this.warm += (Math.min(1, bowl) - this.warm) * 0.2;
    this.stir += (Math.min(1, level * 30) - this.stir) * 0.2;

    // the brush: once round a phrase (its strikes and its opening)
    const strikes = strikesOf(v);
    const turn = (strikes + 1) * v.period * 1000;
    const head = -Math.PI / 2 + (2 * Math.PI * (now - this.t0)) / turn;

    // A phrase's strikes come a period apart from its opening, and the listener foretells when it opens
    // (its beat: from the bowl's strike, then from the opening), so each strike's dot is laid at the
    // brush as it sounds, faint, long before it can be read. Read surely, it darkens and breathes;
    // doubtfully, or not in time, it fades. The opening is read once the phrase is found
    const clock = l ? l.clock : 0;
    const beat = l ? l.beat : null;
    const p = l?.phrase ?? null;
    if (beat === null) this.run = null;
    else if (!this.run || beat - this.run.beat > NEXT_RUN_S)
      this.run = { id: now, beat, laid: 0, taken: 0, found: false };
    else this.run.beat = beat;
    const run = this.run;
    if (run && !this.ends.has(run.id)) {
      // where the brush was as strike j sounded
      const at = (j: number): number => head - ((clock - run.beat - j * v.period) * 1000 * 2 * Math.PI) / turn;
      const dot = (j: number): Dot | undefined => this.dots.find((d) => d.of === run.id && d.i === j);
      // lay each strike's dot as it sounds: the opening and the first few before the phrase is found
      while (
        run.laid <= strikes &&
        (run.found || run.laid <= CLEAR_BY) &&
        clock >= run.beat + run.laid * v.period - EARLY_S
      ) {
        this.dots.push({ angle: at(run.laid), born: now, of: run.id, i: run.laid, read: null, gone: null });
        run.laid++;
      }
      if (p) {
        // the phrase found: its opening is read; then each strike as it is
        if (!run.found) {
          run.found = true;
          const o = dot(0);
          if (o) {
            o.read = now;
            o.gone = null;
          }
        }
        for (; run.taken < p.sure.length; run.taken++) {
          const j = run.taken + 1;
          const sure = (p.sure[run.taken] ?? 0) >= SURE;
          const d = dot(j);
          if (d) {
            if (sure) d.read = now;
            else d.gone = now;
          } else if (sure) this.dots.push({ angle: at(j), born: now, of: run.id, i: j, read: now, gone: null });
        }
        if (p.end) this.ends.set(run.id, { how: p.end, at: now });
      }
    }
    // a phrase's dots stay while it is heard; once over, or once another is heard, they fade
    const current = run?.id;
    // a dot due but not read in time fades
    for (const d of this.dots)
      if (d.read === null && d.gone === null && now - d.born > UNREAD_MS) d.gone = d.born + UNREAD_MS;
    const life = (d: Dot): number => {
      if (d.gone !== null) return 1 - ease((now - d.gone) / 400);
      const end = this.ends.get(d.of);
      if (end) return 1 - ease((now - end.at - (end.how === 'heard' ? 3000 : 600)) / 1500);
      if (d.of !== current) return 1 - ease((now - d.born - turn) / 1200);
      return 1;
    };
    this.dots = this.dots.filter((d) => life(d) > 0);
    for (const [k, e] of this.ends) if (!this.dots.some((d) => d.of === k) && now - e.at > 6000) this.ends.delete(k);

    // the stroke reaches further round as strikes are heard surely, and nearly closes when the phrase is
    // heard; it always runs to a dry tip just shy of the brush
    const heard = [...this.ends.values()].some((e) => e.how === 'heard' && now - e.at < 3500);
    const sureNow =
      run && !this.ends.has(run.id) ? this.dots.filter((d) => d.of === run.id && d.read !== null).length : 0;
    const reachTo = heard ? 1 : Math.min(1, sureNow / (strikes + 1)) * 0.75;
    this.reach += (reachTo - this.reach) * 0.05;
    const trail = TRAIL + (FULL - TRAIL) * this.reach;

    // the stroke, trailing the brush; the bowl warms it and makes it shimmer
    const shimmer = this.warm * (0.5 + 0.5 * Math.sin(now / 420));
    const colour = mix(mix(INK, GOLD, this.warm), PAPER, 0.15 * shimmer);
    const alpha = 0.2 + 0.6 * this.warm;
    this.brush(cx, cy, R, head, trail, W, colour, alpha, now);

    // the dots, and the breath out of each sure one
    for (const d of this.dots) {
      const a = life(d);
      const x = cx + Math.cos(d.angle) * R;
      const y = cy + Math.sin(d.angle) * R;
      const end = this.ends.get(d.of);
      const lost = end?.how === 'lost' ? ease((now - end.at) / 500) : 0;
      if (!lost && d.read !== null) {
        // a soft ring breathed out of the dot as its strike is read surely, and again as its phrase is heard
        for (const t of end?.how === 'heard' ? [d.read, end.at] : [d.read]) {
          const q = (now - t) / 900;
          if (q < 0 || q > 1) continue;
          g.beginPath();
          g.arc(x, y, W * (0.02 + 0.09 * Math.sqrt(q)), 0, Math.PI * 2);
          g.fillStyle = rgba(GOLD, 0.24 * (1 - q) * a);
          g.fill();
        }
      }
      g.beginPath();
      // faint while only due, dark once read surely
      const dark = d.read === null ? 0 : ease((now - d.read) / 120);
      g.arc(x, y, W * 0.021 * ease((now - d.born) / 80), 0, Math.PI * 2);
      g.fillStyle = rgba(mix(LEAF, INK, lost * 0.6), (0.3 + 0.6 * dark - 0.5 * lost) * a);
      g.fill();
    }
  }

  /** the stroke: full at the brush, thinning behind it to a dry tail, its edge stirred by sound */
  private brush(
    cx: number,
    cy: number,
    R: number,
    head: number,
    trail: number,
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
    const span = trail / (2 * Math.PI);
    for (const [k, a0] of [
      [0, 1],
      [2.1, 0.35],
      [4.3, 0.25],
    ] as const) {
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const a = head - p * trail;
        const r = R * (1 + wob(a, k, p)) + width(p) / 2;
        if (i === 0) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      for (let i = steps; i >= 0; i--) {
        const p = i / steps;
        const a = head - p * trail;
        const r = R * (1 + wob(a, k + 1, p)) - width(p) / 2;
        g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      g.closePath();
      // the ink thins along the trail: faint at the dry end, full at the brush
      const grad = g.createConicGradient(head - trail, cx, cy);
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
