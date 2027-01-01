// The two not chosen, drawn small, each from one number as the chosen one is. The same day in all three.
'use strict';
const sitsOf = () => { const all = sittings(history('retreat')), days = [...new Set(all.map((s) => s.day))], d = days.length - 3; return [-2, -1, 0, 1, 2].map((i) => all.filter((s) => s.day === days[d + i])); };
class Other {
  constructor(el, kind) {
    this.kind = kind; this.cv = el.querySelector('canvas'); this.r = el.querySelector('input'); this.b = el.querySelector('button'); this.days = sitsOf(); this.u = 0; this.pan = 0;
    this.r.oninput = () => { cancelAnimationFrame(this.raf); this.u = +this.r.value; this.draw(); };
    this.b.onclick = () => this.play(this.u < 0.5 ? 1 : 0);
    let x0 = null; this.cv.onpointerdown = (e) => { x0 = [e.clientX, this.pan]; this.cv.setPointerCapture(e.pointerId); }; this.cv.onpointermove = (e) => { if (x0 && kind === 'wide') { this.pan = x0[1] + x0[0] - e.clientX; this.draw(); } }; this.cv.onpointerup = this.cv.onpointercancel = () => { x0 = null; };
  }
  play(z) { cancelAnimationFrame(this.raf); const a = this.u, s0 = performance.now(), T = 750 * (Other.slow ?? 1); const end = () => { this.u = z; this.r.value = z; this.draw(); }; if (still()) return end(); const f = (x) => { const q = clamp((x - s0) / T, 0, 1); if (q === 1) return end(); this.u = lerp(a, z, ease(q)); this.r.value = this.u; this.draw(); this.raf = requestAnimationFrame(f); }; this.raf = requestAnimationFrame(f); }
  draw() {
    const { cv, u, kind } = this, dpr = Math.min(3, devicePixelRatio), W = cv.clientWidth, H = cv.clientHeight; if (!W) return; if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'), cs = getComputedStyle(cv), v = (n) => cs.getPropertyValue(n).trim(); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const G = 68, wide = kind === 'wide', day = this.days[2], tall = wide ? 190 : day.length * 34 + 6, y0 = H / 2 - 23, top = lerp(y0, wide ? y0 - 70 : 24, u), ph0 = (W - G - 12) / 24, ph = wide ? ph0 * (1 + 5 * u) : ph0;
    const most = Math.max(0, 24 * ph - (W - G - 12)); this.pan = clamp(this.pan, -most * 0.36, most * 0.64); const slide = wide ? (8.8 * (ph - ph0) + this.pan * u) : 0, X = (h) => G + h * ph - slide;
    const l = g.createLinearGradient(X(0), 0, X(24), 0); for (const [f, n] of LIGHT) l.addColorStop(f, v(n)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    const text = (s, x, y, size, color, w = 400, right, scale = 1) => { if (scale < 0.3) return 0; g.font = `${w} ${size * scale}px "Alegreya Sans"`; g.fillStyle = color; g.textAlign = right ? 'right' : 'left'; g.textBaseline = 'middle'; g.fillText(s, x, y); return g.measureText(s).width; };
    const clipped = (f) => { g.save(); g.beginPath(); g.rect(wide ? G - 2 : 0, 0, W, H); g.clip(); f(); g.restore(); };
    const names = ['Sun 27', 'Mon 28', 'Tue 29', 'Yesterday', 'Today']; const row = 46;
    this.days.forEach((ss, i) => {
      const y = i < 2 ? top - (2 - i) * row : i === 2 ? top : top + row * (i - 2) + (tall - row) * u; if (y < -60 || y > H + 20) return;
      text(names[i], 10, y + 14, 15, v('--ink'));
      clipped(() => ss.forEach((s, j) => {
        let x = X(s.h), yy = y + 14, h = 14; const w = Math.max(3, (s.len / 60) * ph - (wide ? 1.5 : 0)); g.fillStyle = v('--mine');
        if (i === 2 && !wide) yy = lerp(y + 14, y + 17 + j * 34, u);
        g.beginPath(); g.roundRect(x, yy - h / 2, w, h, 3); g.fill();
        if (i !== 2) return;
        if (wide) { const k = part(u, 0.45, 1); text(s.name === 'Sit' ? 'Sit' : 'Loving-k…', x, yy + 24, 16, v('--ink'), 500, false, k); text(long(s.len), x, yy + 43, 15, v('--ink'), 400, false, k); text(clock(s.h), x, yy + 62, 14, v('--muted'), 400, false, k); if (s.notes) text(s.notes.slice(0, 7) + '…', x, yy + 81, 13, v('--muted'), 400, false, k); }
        else { const k = part(u, 0.45, 1), left = s.h > 13.5, a = left ? x - 7 : x + w + 7; g.font = `500 ${16 * k}px "Alegreya Sans"`; const n = `${s.name === 'Sit' ? 'Sit' : 'Loving-kindness'} ${long(s.len)}`; text(`${clock(s.h)}  ${n}`, a, yy, 15, v('--ink'), 400, left, k); }
      }));
      const k = i === 2 ? 1 - part(u, 0, 0.45) : 1; if (ss.length) text(`${ss.length} sessions`, G, y + 32, 14, v('--ink'), 500, false, k);
    });
    if (wide) for (const h of [6, 9, 12, 15, 18]) { const x = X(h); if (x > G && x < W - 20) text(clock(h), x, 12, 13, v('--muted')); } else for (const h of [6, 12, 18]) text(clock(h), X(h) - 10, 12, 13, v('--muted'));
  }
}
