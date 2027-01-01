// One number says how near: All 0, Year 1, Month 2, Day 3, Session 4, and every picture between is drawn from it, so a
// press, a pinch, a slider and a held middle are the same thing. At every distance earlier is above and later below.
//   2 to 3: each day's hours swing from across to down about its midnight, as a hand does, and the days make a ribbon.
//   3 to 4: each session's mark is drawn out to a line, its bells left on it, and the sessions make a ribbon.
// Only what is on the screen, and a screen either side when it is at rest, is ever laid out in the page or drawn.
'use strict';
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const part = (u, a, b) => clamp((u - a) / (b - a), 0, 1);
const LIGHT = [[0, '--c0'], [0.17, '--c1'], [0.26, '--c2'], [0.38, '--c3'], [0.5, '--c4'], [0.66, '--c3'], [0.76, '--c5'], [0.86, '--c6'], [1, '--c0']];
const HOURS = [3, 4.08, 6, 6.24, 9, 9.12, 12, 15, 15.84, 18, 18.24, 20.64, 21];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.trim().slice(i, i + 2), 16));
const ruler = document.createElement('canvas').getContext('2d'), widths = new Map();
/** How wide some words are, without asking the page to lay itself out. */
const wide = (words, size, weight = 400, face = '"Alegreya Sans"') => { const key = `${weight}|${size}|${face}|${words}`; let w = widths.get(key); if (w === undefined) { ruler.font = `${weight} ${size}px ${face}`; w = ruler.measureText(words).width; widths.set(key, w); } return w; };

Object.assign(Time.prototype, {
  /* ---- which day, which session ---- */
  latest() { for (let d = this.N - 1; d >= 0; d--) if (this.n[d]) return d; return null; },
  /** The day with a session in it nearest to a day. */
  under(d) { d = Math.floor(d); for (let i = 0; i < this.N; i++) for (const x of [d - i, d + i]) if (this.n[x]) return x; return null; },
  /** The day and session one goes to. A day already held keeps its session; another day begins with its first. */
  choose(d, s) { d = this.under(d); if (d === null) return; if (s !== undefined) { this.D = d; this.S = s; } else if (d !== this.D) { this.D = d; this.S = this.from[d]; } },
  /** At rest: the day held stays held while it can be seen; then it is the one at the middle. */
  hold_() { if (this.query || this.D === null) return; const s = this.scroll.scrollTop, y = this.y(this.D) - s; if (y < -12 || y > this.H - (this.t === 2 ? 24 : 0)) { const was = this.D; this.choose(this.dayAt(s + this.H * 0.45)); if (was !== this.D) this.kept = []; } },
  /** The same at rest in the two ribbons: the day, or the session, a third of the way down. */
  held_(sc) {
    const N = this.ribbon(), y = sc + this.Vh * 0.35;
    if (this.t === 3) { const d = this.dayIn(y); if (d !== this.D) { this.D = d; this.S = -1; } const L = N.days[d], on = (m) => { const p = L.hinge + m.mid - sc; return p > 20 && p < this.Vh - 30; }, mine = L.sits[this.S - this.from[d]]; if (!mine || !on(mine)) { let best = L.sits[0]; for (const m of L.sits) if (Math.abs(L.hinge + m.mid - y) < Math.abs(L.hinge + best.mid - y)) best = m; this.S = best.j; } }
    else { this.S = this.sitIn(y); this.D = this.list[this.S].d; }
  },

  /* ---- where everything is in the two ribbons ---- */
  ribbon() {
    if (this.near_) return this.near_;
    const k = this.k, { Vh } = this, HEAD = 44 * k, TAIL = 12 * k, ph = (this.W - this.G - this.R) / 24, pv = 44 * k, N = { days: new Map(), list: [], runs: [], HEAD, TAIL, ph, X: this.G + 14 * k, LAB: 44 * k, sits: new Array(this.list.length) };
    const days = (N.days = new Array(this.N)), full = Math.max(150 * k, Vh - 84 * k - N.LAB - 24 * k); let y3 = 0, y4 = 0, run = null;
    for (let d = 0; d < this.N; d++) {
      if (!this.n[d]) { if (!run || d === this.N - 1) { run = { run: true, a: d, b: d, top: y3, h: 44 * k, top4: y4 }; N.runs.push(run); N.list.push(run); y3 += run.h; y4 += run.h; } run.b = d; days[d] = run; continue; }
      run = null;
      const all = this.of(d), rows = all.map((s) => Math.max(46 * k, (s.len / 60) * pv + 8 * k)), L = { d, top: y3, hinge: y3 + HEAD, top4: y4, sits: [], segs: [] };
      let busy = 0, until = 0; for (const s of all) { const b = s.h + s.len / 60; busy += Math.max(0, b - Math.max(until, s.h)); until = Math.max(until, b); }
      // every session has room to be read and pressed; the empty hours share what is left of a screen
      const end = Math.max(24, until), hour = Math.max(6 * k, (Vh - 56 * k - HEAD - TAIL - rows.reduce((a, b) => a + b, 0)) / Math.max(0.1, end - busy));
      let y = 0, h0 = 0, p0 = 0, q0 = y4; until = 0;
      all.forEach((s, i) => {
        y += Math.max(0, s.h - until) * hour; until = Math.max(until, s.h + s.len / 60);
        const len = Math.max(4, (s.len / 60) * pv), a = y + (rows[i] - len) / 2, b = a + len; y += rows[i];
        const x = Math.min(this.x(s.h), this.W - 5), w = this.wide(s, this.list[this.from[d] + i + 1], x, 4, ph), h1 = s.h + s.len / 60;
        // as long as it was, up to three quarters of an hour, which is a screen
        const long4 = Math.max(90 * k, Math.min(1, s.len / 45) * full), says = (s.src ? 130 * k : 160 * k + 125) + (s.also.length ? 34 * k : 0), A = y4 + N.LAB, B = A + long4;
        const m = { s, j: this.from[d] + i, d, a, b, a0: x - this.G, b0: x - this.G + w, th: (s.src ? 8 : 16) * k, mid: (a + b) / 2, row: rows[i], top4: y4, A, B, two: !!(s.rating || s.notes) };
        y4 += N.LAB + Math.max(long4, says) + 24 * k; m.end4 = y4; L.sits.push(m); N.sits[m.j] = m;
        L.segs.push({ h0, h1: s.h, p0, p1: a, q0, q1: A }, { h0: s.h, h1, p0: a, p1: b, q0: A, q1: B }); h0 = h1; p0 = b; q0 = B;
      });
      L.total = y + Math.max(0, end - until) * hour; L.segs.push({ h0, h1: end, p0, p1: L.total, q0, q1: y4 });
      L.h = HEAD + L.total + TAIL; L.end4 = y4; y3 += L.h; days[d] = L; N.list.push(L);
    }
    N.list.forEach((x, i) => { x.i = i; });
    const last = N.sits.at(-1), D = days[this.latest()];
    N.full3 = D ? Math.max(y3, D.top + Vh) : Vh; N.full4 = last ? Math.max(y4, last.top4 + Vh) : Vh;
    return (this.near_ = N);
  },
  dayIn(y) { const l = this.ribbon().list; let a = 0, b = l.length - 1; while (a < b) { const c = (a + b + 1) >> 1; if (l[c].top <= y) a = c; else b = c - 1; } for (let i = 0; i < l.length; i++) for (const x of [l[a - i], l[a + i]]) if (x && !x.run) return x.d; return null; },
  sitIn(y) { const l = this.ribbon().sits; let a = 0, b = l.length - 1; while (a < b) { const c = (a + b + 1) >> 1; if (l[c].top4 <= y) a = c; else b = c - 1; } return a; },
  /** How far down its day an hour is, from that midnight. */
  down(L, h, key = 'p') { const g = L.segs.find((g) => h <= g.h1 && g.h1 > g.h0) ?? L.segs.at(-1); return lerp(g[key + 0], g[key + 1], clamp((h - g.h0) / (g.h1 - g.h0 || 1), 0, 1)); },

  /* ---- where each distance comes to rest for the day and session held ---- */
  at_(t, f) { const was = this.t; if (was === t) return f(); this.asking_ = true; this.t = t; this.lay(); const r = f(); this.t = was; this.lay(); this.asking_ = false; return r; }, // asked only: the page is not touched
  land(l) {
    const { D, S, H, Vh } = this, kept = this.kept[l];
    if (l <= 2) return this.at_(l, () => {
      const most = Math.max(0, this.full - H), y = this.y(D);
      if (kept !== undefined && y - kept > -4 && y - kept < H - 30) return clamp(kept, 0, most);
      if (l === 0) return 0;
      if (l === 1) return y > this.full - H && D >= this.N - 1 - 366 ? most : clamp(this.y(this.years.findLast((x) => x.d <= D).d), 0, most);
      const m = this.months.findLast((m) => m.d <= D), top = this.y(m.d); return clamp(y - top > H * 0.75 ? y - H * 0.4 : top, 0, most);
    });
    const N = this.ribbon(), L = N.days[D], m = N.sits[S];
    if (l === 4) return clamp(m.top4, 0, N.full4 - Vh);
    const seen = (sc) => { const y = L.hinge + m.mid - sc; return y > 40 * this.k && y < Vh - 50 * this.k; };
    if (kept !== undefined && seen(kept)) return clamp(kept, 0, N.full3 - Vh);
    return clamp(seen(L.top) ? L.top : L.hinge + m.mid - Vh * 0.6, 0, N.full3 - Vh);
  },
  /** Before a movement: where each distance will rest. The one being left stays as it is, and is kept to come back to. */
  plan() {
    const l = this.t, sc = l > 2 ? this.closeup.scrollTop : this.scroll.scrollTop; this.stops_ = [];
    if (Number.isInteger(l) && this.near_open !== undefined) { this.kept[l] = sc; }
    for (const x of [0, 1, 2, 3, 4]) this.stops_[x] = x === l ? sc : this.land(x);
  },
  /** Where on the screen the day held is, at a whole distance up to 2. */
  yAt(l) { return this.at_(l, () => this.y(this.D) - this.stops_[l]); },

  /* ---- one picture, at any distance ---- */
  frame(t, y) {
    if (t <= 2) {
      if (!this.closeup.hidden) this.far();
      this.t = t; this.moving = true; this.lay(); this.scroll.scrollTop = this.y(this.D) - y; this.draw(); return;
    }
    if (this.t <= 2 || this.closeup.hidden) { this.t = 2; this.lay(); this.scroll.scrollTop = this.stops_[2]; this.open(); }
    this.t = t; this.moving = true; this.picture(); this.say(this.stops_[2]);
  },
  open() {
    this.closeup.hidden = false; this.el.classList.add('closer'); this.ribbon();
    if (this.nc.width !== Math.round(this.W * this.dpr) || this.ncH !== this.Vh) { this.ncH = this.Vh; this.nc.width = Math.round(this.W * this.dpr); this.nc.height = Math.round(this.Vh * 3 * this.dpr); this.nc.style.width = `${this.W}px`; this.nc.style.height = `${this.Vh * 3}px`; }
    const cs = getComputedStyle(this.el); this.ink = { mine: cs.getPropertyValue('--mine'), theirs: cs.getPropertyValue('--theirs'), sel: cs.getPropertyValue('--select'), light: LIGHT.map(([f, v]) => [f * 24, rgb(cs.getPropertyValue(v))]) };
  },
  /** At rest at a whole distance: the page's own scroll takes over, and what can be pressed is there to press. */
  rest(l) {
    this.goal = null; this.raf = 0; this.t = l;
    if (l <= 2) { this.far(); this.lay(); this.scroll.scrollTop = this.stops_[l]; this.moving = false; this.el.classList.remove('going'); this.draw(true); return; }
    if (this.closeup.hidden) this.open();
    this.moving = false; this.el.classList.remove('going'); this.in.style.height = `${l === 3 ? this.near_.full3 : this.near_.full4}px`; this.closeup.classList.remove('between'); this.closeup.scrollTop = this.stops_[l];
    this.picture(); this.hours.style.translate = `0 ${-26 * this.k}px`; this.say(0);
  },
  scrolled() {
    if (this.moving || this.t < 3 || this.closeup.hidden || this.t % 1) return; const sc = this.closeup.scrollTop;
    this.held_(sc); if (Math.abs(sc - this.drawn) > this.Vh * 0.6) this.picture(); this.say(0);
  },

  tone(h) { const a = this.ink.light; let i = 1; while (a[i][0] < h && i < a.length - 1) i++; const f = clamp((h - a[i - 1][0]) / (a[i][0] - a[i - 1][0]), 0, 1); return `rgb(${a[i][1].map((x, j) => Math.round(lerp(a[i - 1][1][j], x, f))).join()})`; },
  picture() {
    const t0 = performance.now(), N = this.ribbon(), { k, t, Vh, D, dpr } = this, u = clamp(t - 2, 0, 1), w = clamp(t - 3, 0, 1), still_ = !this.moving, th = (u * Math.PI) / 2, c = u === 1 ? 0 : Math.cos(th), n = Math.sin(th), grow = (1 - c) ** 1.5;
    const sc = still_ ? this.closeup.scrollTop : 0, lo = still_ ? -Vh : 0, hi = still_ ? 2 * Vh : Vh; this.drawn = sc;
    if (!still_) { this.in.style.height = `${Vh}px`; this.closeup.classList.add('between'); this.closeup.scrollTop = 0; }
    const R3 = still_ && t === 3 ? sc : this.stops_[3], R4 = still_ && t === 4 ? sc : this.stops_[4];
    const px = lerp(this.G, N.X, u), along = (a, b) => lerp(a, b, grow);
    // the days that can be seen, and where each one's midnight is
    const seen = [], row = (d) => this.rows_[d === this.N - 1 ? Math.max(1, this.form[d]) : this.form[d]], mid = (d) => (this.form[d] > 1 ? 14 : 23) * k, heads = [];
    if (u === 1) {
      const top = (x) => lerp(x.top - R3, x.top4 - R4, w), end = (x) => (N.list[x.i + 1] ? top(N.list[x.i + 1]) : 1e9);
      let i = N.days[D].i; while (i > 0 && top(N.list[i]) > lo) i--; while (end(N.list[i]) < lo) i++;
      for (; i < N.list.length && top(N.list[i]) < hi; i++) seen.push({ L: N.list[i], y: top(N.list[i]), e: end(N.list[i]) });
    } else {
      const tall = (d) => { const L = N.days[d]; if (L.run) return lerp(this.z + (d === this.N - 1 ? row(d) : 0), L.h / (L.b - L.a + 1), u); return lerp(mid(d), N.HEAD, u) + along(24 * N.ph, L.total) * n + lerp(row(d) + this.z - mid(d), N.TAIL, u); };
      const month = new Map(this.months.map((m) => [m.d, m])), head = (d) => (d && month.has(d) ? this.headH * (1 - u) : 0);
      const y0 = lerp(this.tops[D] - this.stops_[2] + 24 * k, N.days[D].top - R3, 1 - (1 - u) ** 1.6); let y = y0, d = D;
      while (d > 0 && y > lo - 20) { if (head(d)) { y -= head(d); heads.push([month.get(d), y, head(d)]); } d--; y -= tall(d); }
      const before = y; if (head(d) && !heads.some((x) => x[0].d === d)) heads.push([month.get(d), y - head(d), head(d)]);
      for (y = before; d < this.N && y < hi; d++) { if (d > D && head(d)) { heads.push([month.get(d), y, head(d)]); y += head(d); } const h = tall(d), L = N.days[d], was = seen.at(-1); if (L.run && was?.L === L) was.e = y + h; else seen.push({ L, y, e: y + h }); y += h; if (d < D && head(d + 1)) y += head(d + 1); }
    }
    for (const x of seen) if (!x.L.run) x.hinge = x.y + lerp(mid(x.L.d), N.HEAD, u);
    this.hours.style.translate = `0 ${-26 * k * part(u, 0, 0.6)}px`;

    // the light goes with the hours: one light along the day held, and the days before and after it come up to its midnights
    const g = this.nc.getContext('2d'), oy = still_ ? Math.max(0, sc - Vh) : 0; this.nc.style.transform = `translateY(${oy}px)`; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const base = still_ ? sc - oy : 0, H0 = still_ ? Vh * 3 : Vh; // what is at y on the screen is at y + base on the canvas
    const stops = [];
    if (w || still_) {
      for (const x of seen) { if (x.L.run) { stops.push([x.y, 0], [Math.min(x.e, x.y + 44 * k), 0]); continue; } for (const s of x.L.segs) { const a = lerp(x.L.hinge - R3 + s.p0, s.q0 - R4, w), b = lerp(x.L.hinge - R3 + s.p1, s.q1 - R4, w); stops.push([a, s.h0]); if (s.h1 > s.h0) for (const h of HOURS) if (h > s.h0 && h < s.h1) stops.push([lerp(a, b, (h - s.h0) / (s.h1 - s.h0)), h]); stops.push([b, s.h1]); } }
    } else {
      const L0 = N.days[D]; for (const x of seen) { const L = x.L; if (L.run) continue; const off = L === L0 ? 0 : L.hinge - L0.hinge + Math.sign(L.d - D) * (1 - u) * 5000, at = (h) => off + along(h * N.ph, this.down(L, h)); for (const h of [0, ...[...HOURS, ...L.sits.flatMap((m) => [m.s.h, m.s.h + m.s.len / 60])].filter((h) => h < 24).sort((a, b) => a - b), 24]) stops.push([at(h), h]); }
    }
    if (stops.length) {
      let prev = -1e9; for (const s of stops) { s[0] = Math.max(prev, s[0]); prev = s[0]; } const a = stops[0][0], z = Math.max(a + 1, stops.at(-1)[0]), hx = seen.find((x) => x.L.d === D && !x.L.run);
      const l = w || still_ ? g.createLinearGradient(0, a + base, 0, z + base) : g.createLinearGradient(px + a * c, hx.hinge + a * n, px + z * c, hx.hinge + z * n);
      for (const [y, h] of stops) l.addColorStop(clamp((y - a) / (z - a), 0, 1), this.tone(h % 24)); g.fillStyle = l;
    } else g.fillStyle = this.tone(0);
    g.fillRect(0, 0, this.W, H0);

    /* the marks and the words of each */
    this.turn = (this.turn ?? 0) + 1; this.base = sc; const X1 = N.X + 20 * k, edge = this.W - 14, span = [lo - 60 * k, hi + 60 * k], marks = { o: new Path2D(), m: new Path2D() }, r7 = 7 * k;
    for (const [m, y, h] of heads) { const q = 1 - u * 2.2; if (q > 0.3) this.word('M' + m.d, 'mh', () => `<h3>${MON[m.m]} ${m.y}</h3><span>${m.sum.n ? `${many(m.sum.n)}, ${long(m.sum.min)}` : ''}</span>`, 0, y + this.headH - (this.headH - h) - h / 2, q); }
    for (const x of seen) {
      const L = x.L;
      if (L.run) { // days with nothing in them close up to one line, as the empty hours do
        const today = L.b === this.N - 1 && L.a === L.b, s = today ? 1 : part(u, 0.55, 1); if (s > 0.3) this.word('R' + L.a, 'run' + (today ? ' today_' : ''), () => this.runName(L), 16, today ? lerp(x.y + 23 * k, x.y + 22 * k, u) : x.y + (u === 1 ? 22 * k : (x.e - x.y) / 2), s);
        if (today) this.now(g, lerp(this.x(this.hour), N.X, u), x.y + lerp(23, 22, u) * k + base, th, w); continue;
      }
      const d = L.d, form = this.form[d]; this.word('D' + d, 'day', () => this.dayName(this.first + d * DAY, 1), 16, x.y + lerp(mid(d), 22 * k, u), 1).classList.toggle('here', d === D && u < 0.5);
      if (form === 3 && u < 0.4) this.word('S' + d, 'sum', () => { const all = this.of(d), notes = all.filter((s) => s.notes).length; return `<b class="${all.every((s) => s.src) ? 'o' : ''}">${many(all.length)}</b><em>${long(this.sum(d, d + 1).min)}</em>${notes ? `<small>${notes} with notes</small>` : ''}`; }, this.G, x.e - lerp(row(d) + this.z, N.TAIL, u) + 35.2 * k * (1 - u), 1 - part(u, 0.05, 0.45));
      const from = [];
      for (const m of L.sits) {
        if (u < 1) { const a = along(m.a0, m.a), b = along(m.b0, m.b), s = (a + b) / 2; m.len = b - a; m.x = px + s * c; m.y = x.hinge + s * n; }
        else { m.ya = lerp(L.hinge + m.a - R3, m.A - R4, w); m.yb = lerp(L.hinge + m.b - R3, m.B - R4, w); m.len = m.yb - m.ya; m.x = N.X; m.y = (m.ya + m.yb) / 2; }
        from.push(m);
      }
      // one size for all of a day's words, the largest at which no line meets another or a neighbour's mark
      let even = 1; if (form === 3 && u < 1) { from.forEach((m, i) => { const o = from[i + 1]; if (!o) return; const gap = o.y - m.y, tall = (q) => (q.two ? 41 : 21) * k, reach = (q) => (q.len / 2) * n + (q.th / 2) * c; even = Math.min(even, gap / ((tall(m) + tall(o)) / 2), (2 * (gap - reach(o))) / tall(m), (2 * (gap - reach(m))) / tall(o)); }); even = Math.max(0, even) * part(u, 0.3, 0.9); }
      const lift = 34 * k * Math.sin(Math.PI * u) ** 0.35;
      for (const m of from) {
        const top = m.y - m.len / 2, bot = m.y + m.len / 2; if (bot < span[0] || top > span[1]) { if (w === 0 || m.end4 - R4 < span[0] || m.top4 - R4 > span[1]) continue; }
        const P = m.s.src ? marks.o : marks.m, s = m.s, i = m.j - this.from[d];
        if (w > 0) {
          const W = s.src ? m.th : lerp(m.th, 2.5, ease(part(w, 0.1, 0.9))), r = Math.min(r7, lerp(Math.min(m.len / 2, r7), r7, part(w, 0, 0.5)));
          P.roundRect(m.x - W / 2, m.ya + base, W, m.len, Math.min(W / 2, 4));
          if (!s.src) for (const f of s.name === 'Breathe' ? [0, 1] : [0, 0.5, 1]) { const Y = lerp(m.ya + r * (1 - w), m.yb - r * (1 - w), f) + base; P.moveTo(m.x + r, Y); P.arc(m.x, Y, r, 0, 7); }
        } else { const q = new Path2D(); q.roundRect(-m.len / 2, -m.th / 2, m.len, m.th, Math.min(m.len / 2, m.th / 2, 4)); P.addPath(q, new DOMMatrix([c, n, -n, c, m.x, m.y + base])); }
        // its words: beside the mark, and with as much room as there is
        const ex = (m.len / 2) * c + (m.th / 2) * n, bold = wide(s.name, 19 * k, s.src ? 400 : 500), Aw = bold + 5 + wide(long(s.len), 17 * k); let X = m.x + ex + 12 * k * n + 12 * (1 - n), y = m.y, q = 1, clk = part(u, 0.55, 1), A = [0, m.two ? -8.6 * k : 0, 1], B = [0, 10.9 * k];
        if (form === 3 && u < 1) { q = Math.min(even, Math.max(0.1, (edge - X) / Aw)); if (q < 0.36) q = 0; clk = q; }
        else if (form === 1 && s.h + s.len / 120 > 12 && u < 1) { const Bw = m.two ? (s.rating ? s.rating * 12 * k + 6 : 0) + wide(s.notes ?? '', 15 * k) : 0, room = m.x - ex - 12 - this.G, bw = Math.min(room, Math.max(Aw, Bw)); X = lerp(m.x - ex - 12 - bw, X, u); y = m.y - lift * part(u, 0, 0.1); A[0] = (bw - Math.min(bw, Aw)) * (1 - u); B[0] = (bw - Math.min(bw, Bw)) * (1 - u); m.cap = lerp(bw, edge - X, u); }
        else if (form === 2 && u < 1) { X = lerp(this.G, X, u); y = m.y + (i ? 40.3 : 20.8) * k * (1 - u) + lift * part(u, 0, 0.1); A = [0, m.two ? -8.6 * k * part(u, 0, 0.35) : 0, lerp(0.9, 1, u)]; B = [(Aw * lerp(0.9, 1, u) + 8) * (1 - ease(part(u, 0.3, 0.9))), 10.9 * k * part(u, 0, 0.35)]; }
        if (w < 0.02 && q > 0) {
          const el = this.word('L' + m.j, `lab${s.src ? ' o' : ''}`, () => { const st = s.rating ? `<i class="st">${STAR.repeat(s.rating)}</i>` : ''; return `<b><span>${esc(s.name)}</span><em>${long(s.len)}</em></b>${m.two ? `<small>${st}<span>${esc(s.notes ?? '')}</span></small>` : ''}`; }, X, y, q, 'free');
          const most = form === 1 && m.cap && u < 1 ? m.cap : edge - X, [p1, p2] = el.children; p1.style.transform = `translate(${A[0]}px,${A[1]}px) translateY(-50%) scale(${A[2]})`; p1.style.maxWidth = form === 3 && u < 1 ? '' : `${Math.max(40, (most - A[0]) / A[2])}px`;
          if (p2) { p2.style.transform = `translate(${B[0]}px,${B[1]}px) translateY(-50%)`; p2.style.maxWidth = `${Math.max(0, (most - B[0]) / (form === 3 && u < 1 ? q : 1))}px`; }
        }
        if (clk > 0.36) this.word('C' + m.j, 'clk', () => clock(s.h), m.x - ex - 8 * k, w ? m.ya + ((m.b - m.a) / 2) * (1 - w) : m.y, clk, 'right');
        if (w > 0) {
          const q = part(w, 0.4, 1); if (q > 0.36) this.word('E' + m.j, 'clk', () => clock(s.h + s.len / 60), N.X - 16 * k, m.yb, q, 'right');
          if (i && q > 0.36) this.word('G' + m.j, 'gap', () => { const a = L.sits[i - 1].s, gap = Math.round((s.h - a.h) * 60 - a.len); return gap < 0 ? 'Overlapping' : gap ? `${long(gap)} later` : 'Straight after'; }, N.X - 2 + 22 * k, m.ya - 27 * k, q);
          if (w >= 0.02) this.sheet(m, w, X1, m.y, bold);
        } else if (still_) { const b = this.hit(m, i); b.style.top = `${sc + m.y - m.row / 2}px`; b.style.height = `${m.row}px`; }
      }
      const q = part(u, 0.82, 1) * (1 - w * 2.5); if (q > 0.36) for (const h of [6, 12, 18]) { const y = this.down(L, h); if (L.sits.every((m) => Math.abs(m.mid - y) > 26 * k)) { const s = along(h * N.ph, y); this.word(`H${d}|${h}`, 'hr', () => clock(h), N.X - 16 * k + s * c, x.hinge + s * n, q, 'right'); } }
      if (d === this.N - 1) { const s = along(this.hour * N.ph, this.down(L, this.hour)); this.now(g, px + s * c, w ? lerp(L.hinge + this.down(L, this.hour) - R3, this.down(L, this.hour, 'q') - R4, w) + base : x.hinge + s * n + base, th, w); }
    }
    g.fillStyle = this.ink.theirs; g.fill(marks.o); g.fillStyle = this.ink.mine; g.fill(marks.m);
    this.tidy(still_); this.stats.near = performance.now() - t0;
  },
  now(g, x, y, th, w) { if (w > 0.95) return; this.after = () => { g.save(); g.translate(x, y); g.rotate(th); g.fillStyle = this.ink.sel; g.fillRect(-1, -14 * this.k * (1 - w), 2, 28 * this.k * (1 - w)); g.restore(); }; },

  /* ---- words in the page: made when first seen, moved after ---- */
  word(key, kind, says, x, y, q, how) {
    let el = this.said_.get(key); if (!el) { el = document.createElement('div'); el.className = kind; el.innerHTML = says(); this.said_.set(key, el); this.words.append(el); }
    el.turn = this.turn; if (el.off) { el.off = false; el.style.visibility = ''; }
    el.style.transform = `translate(${x}px,${y + this.base}px) ${how === 'free' ? '' : `translate(${how === 'right' ? '-100%' : '0'},-50%) `}scale(${q})`; return el;
  },
  hit(m, i) {
    const key = 'B' + m.j; let b = this.said_.get(key);
    if (!b) { const li = document.createElement('div'); li.setAttribute('role', 'listitem'); li.j = m.j; b = document.createElement('button'); b.className = 'go'; b.setAttribute('aria-label', (i ? '' : `${this.dayName(m.s.day)}. `) + this.sitSaid(m.s)); li.append(b); this.sorted(this.hits, li); this.said_.set(key, b); b.onclick = () => { if (this.ate) return; this.choose(m.d, m.j); this.glide(4, { focus: true }); }; }
    b.turn = this.turn; if (b.off) { b.off = false; b.style.visibility = ''; } return b;
  },
  sorted(box, el) { let at = box.lastElementChild; while (at && at.j > el.j) at = at.previousElementSibling; if (at) at.after(el); else box.prepend(el); },
  tidy(rest) {
    this.after?.(); this.after = null; this.hits.style.visibility = rest && this.t === 3 ? '' : 'hidden'; this.pages.inert = !(rest && this.t === 4);
    for (const [key, el] of this.said_) if (el.turn !== this.turn) { if (rest && !el.contains(document.activeElement) && !this.touched?.some((x) => el.contains(x))) { (key[0] === 'B' ? el.parentElement : el).remove(); this.said_.delete(key); } else if (!el.off) { el.off = true; el.style.visibility = 'hidden'; } }
  },
  runName(L) {
    if (L.a === L.b) return this.dayName(this.first + L.a * DAY, 1);
    const [a, b] = [L.a, L.b].map((d) => new Date(this.first + d * DAY)), at = (x, y) => `${MON[x.getUTCMonth()].slice(0, 3)} ${x.getUTCDate()}${y ? ' ' + x.getUTCFullYear() : ''}`, year = a.getUTCFullYear() !== b.getUTCFullYear();
    return a.getUTCMonth() === b.getUTCMonth() && !year ? `${this.dayName(+a, 1)} to ${this.dayName(+b, 1)}` : `${at(a, year)} to ${at(b, year)}`;
  },

  /** What is written of a session, beside its line. On the way its words are the row's own, moved and made larger: they
   * ride with the name; the note goes first, then the stars, and the length slips into the room they leave. */
  sheet(m, w, X1, y, nameW) {
    const key = 'P' + m.j, k = this.k, s = m.s, list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)); let el = this.said_.get(key);
    if (!el) {
      el = document.createElement('section'); el.className = 'page'; el.j = m.j; el.setAttribute('aria-label', `${this.dayTitle(s.day)}, ${clock(s.h)}`);
      el.innerHTML = `<h2 class="${s.src ? 'o' : ''}" tabindex="-1">${esc(s.name)}</h2><p class="len">${long(s.len)}</p>` + (s.src ? `<p class="from">From ${esc(list([s.src, ...s.also]))}, through Apple Health. Change or delete it there.</p>` : `<div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-label="${n} star${n > 1 ? 's' : ''}" aria-checked="${s.rating === n}" class="${n <= (s.rating ?? 0) ? 'on' : ''}">${STAR}</button>`).join('')}</div><textarea aria-label="Notes" placeholder="Notes" rows="3">${esc(s.notes ?? '')}</textarea>${s.also.length ? `<p class="from">Also in ${esc(list(s.also))}.</p>` : ''}<button class="openit">Open ${esc(s.name)} ${icon('go')}</button>`);
      el.style.width = `${Math.min(560, this.W - X1 - 16)}px`; const stars = (el.stars = [...el.querySelectorAll('.stars button')]), wrote = () => { s.words = wordsOf(s); this.pool.get('d' + s.d)?.remove(); this.pool.delete('d' + s.d); for (const a of 'LB') { const q = this.said_.get(a + m.j); (a === 'B' ? q?.parentElement : q)?.remove(); this.said_.delete(a + m.j); } m.two = !!(s.rating || s.notes); };
      stars.forEach((b, i) => { b.onclick = () => { s.rating = s.rating === i + 1 ? undefined : i + 1; stars.forEach((c, j) => { c.className = j < (s.rating ?? 0) ? 'on' : ''; c.setAttribute('aria-checked', s.rating === j + 1); }); wrote(); }; });
      const ta = el.querySelector('textarea'); if (ta) ta.oninput = () => { s.notes = ta.value || undefined; wrote(); };
      this.sorted(this.pages, el); this.said_.set(key, el); el.was = {};
    }
    // every page of a kind has its parts at the same places: measured once
    const kind = `${s.src ? 'o' : 'm'}${s.also.length ? 1 : 0}|${k}|${this.W}`; const at = (this.parts[kind] ??= [...el.children].map((c) => ({ x: c.offsetLeft, y: c.offsetTop, h: c.offsetHeight })));
    el.turn = this.turn; if (el.off) { el.off = false; el.style.visibility = ''; }
    const e = ease(w), a = y + (m.two ? -8.6 * k : 0), b = y + 10.9 * k, end = at[0].h / 2; // the name's middle, in its page
    const name = lerp(m.y + (m.two ? -8.6 * k : 0), m.ya + 2 * k, 1 - (1 - w) ** 1), top = name - end; el.style.transform = `translate(${X1}px,${top + this.base}px)`;
    const rel = (from, kid, v) => end + lerp(from - a, kid.y - end, v), r = s.rating ?? 0, late = part(w, 0.45, 1), pop = late < 0.36 ? 0 : late;
    [...el.children].forEach((c, i) => {
      const kid = at[i]; if (w === 1) { if (!c.plain) { c.style.transform = c.style.clipPath = c.style.color = ''; c.plain = true; } return; } c.plain = false;
      const put = (x, cy, q, vx, v) => { c.style.transform = `translate(${lerp(x, kid.x, vx) - kid.x}px,${rel(cy, kid, v) - kid.y}px) scale(${lerp(q, 1, e)})`; };
      if (!i) { const q = lerp(19 / 27, 1, e); c.style.transform = `translate(0,${end - (kid.h * q) / 2}px) scale(${q})`; }
      else if (c.className === 'len') put(nameW * lerp(1, 27 / 19, e) + 5, a + 0.6 * k - (kid.h * 17) / 72, 17 / 36, ease(part(e, 0.72, 1)), part(e, 0.45, 0.95));
      else if (c.className === 'stars') { put(0, b - kid.h / 2, 1, e, part(e, 0.18, 0.65)); }
      else if (c.tagName === 'TEXTAREA' && s.notes) { const q = 15 / 17, lh = 23 * k; put(r ? r * 12 * k + 6 : 0, b - (9 + lh / 2) * q, q, e, part(e, 0, 0.5)); c.style.color = `color-mix(in srgb,var(--ink) ${e * 100}%,var(--muted))`; c.style.clipPath = `inset(${9 * (1 - e)}px 0 ${(kid.h - 9 - lh) * (1 - e)}px 0)`; }
      else c.style.transform = `translate(0,${(end - kid.y) * (1 - e)}px) scale(${pop})`;
    });
    el.stars.forEach((star, i) => { const has = i < r; star.style.transform = w === 1 ? '' : `translateX(${has ? (i * 12 * k + 6 * k - 22 - i * 44) * (1 - e) : 0}px) scale(${has ? lerp((12 * k) / 26, 1, e) : pop})`; });
  },

  /* ---- going ---- */
  /** To a distance, through whatever lies between; stopped by the next press, by a finger, or by a pinch. */
  glide(to, o = {}) {
    if (this.query || this.D === null) return;
    const on = o.on || (this.moving && this.stops_); if (!on) { if (to === this.t) return; this.plan(); }
    cancelAnimationFrame(this.raf); this.raf = 0; const t0 = this.t, y0 = t0 < 2 ? this.y(this.D) - this.scroll.scrollTop : 0, y2 = this.yAt(2), y1 = to < 2 ? (o.y ?? this.yAt(to)) : y2, R = [...this.stops_], most = (l) => (l === 3 ? this.ribbon().full3 - this.Vh : this.ribbon().full4 - this.Vh);
    const ends = R.map((r, l) => (l > 2 ? clamp(r, 0, most(l)) : r)), done = () => { this.stops_ = ends; if (o.y !== undefined) this.stops_[to] = this.at_(to, () => this.y(this.D) - o.y); this.rest(to); if (o.focus) this.focus_(to); };
    this.goal = to; if (still() || Math.abs(to - t0) < 0.0005) return done();
    this.moving = true; this.el.classList.add('going'); this.say(0);
    const yAt = (t) => (t0 < 2 ? (to < 2 ? lerp(y0, y1, (t - t0) / (to - t0)) : lerp(y0, y2, (t - t0) / (2 - t0))) : lerp(y2, y1, (2 - t) / (2 - to)));
    const T = (o.quick ? 200 : 340 + 140 * Math.abs(to - t0)) * (this.slow ?? 1), s0 = performance.now(); let last = s0; this.worst = this.late = 0;
    const step = (x) => { if (x - last > 20) this.late++; this.worst = Math.max(this.worst, x - last); last = x; const f = clamp((x - s0) / T, 0, 1); if (f >= 1) return done(); const e = ease(f), t = lerp(t0, to, e); for (const l of [3, 4]) this.stops_[l] = lerp(R[l], ends[l], e); this.frame(t, t <= 2 ? yAt(t) : 0); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  },
  focus_(t) { (t === 4 ? this.said_.get('P' + this.S)?.firstElementChild : t === 3 ? this.said_.get('B' + this.S) : this.pool.get('d' + this.D)?.firstChild)?.focus({ preventScroll: true }); },
  /** A press on a day goes into it. What was found is left for the day it was in. */
  into(d) {
    if (this.query) { const s = this.list[this.from[d]], one = this.n[d] === 1; this.seen = s; this.closeSearch(); this.choose(s.d, this.list.indexOf(s)); return this.glide(one ? 4 : 3, { focus: true }); }
    this.choose(d); this.glide(3, { focus: true });
  },
  /** The whole picture, up or down under a hand while it is part way. */
  shift(dy) { this.stops_ = this.stops_.map((r) => r - dy); if (this.t <= 2) { this.scroll.scrollTop -= dy; this.draw(); } else this.frame(this.t, 0); },
  grab(y, g) {
    const going = this.moving && this.stops_; cancelAnimationFrame(this.raf); this.raf = 0; this.goal = null;
    if (!going) {
      if (this.D === null) return;
      if (this.t <= 2) this.choose(this.dayAt(y + this.scroll.scrollTop)); else { const c = this.closeup.scrollTop + y + 24 * this.k; if (this.t === 4) { const j = this.sitIn(c); this.choose(this.list[j].d, j); } else { const d = this.dayIn(c), L = this.ribbon().days[d]; let best = L.sits[0]; for (const m of L.sits) if (Math.abs(L.hinge + m.mid - c) < Math.abs(L.hinge + best.mid - c)) best = m; this.choose(d, best.j); } }
      this.plan(); if (this.t < 2) this.stops_[2] = this.at_(2, () => clamp(this.y(this.D) - y, 0, Math.max(0, this.full - this.H)));
    }
    this.pin = { g, t: this.t, sum: 0, y, at: this.t <= 2 ? this.y(this.D) - this.scroll.scrollTop - y : null }; this.moving = true;
  },
  pinch(by, y) {
    const p = this.pin; if (!p) return; const t = clamp(p.t + by, 0, 4); p.to = t; if (still()) return; p.y = y; // with reduced motion nothing follows the fingers: letting go cuts
    if (t > 2) { if (this.t <= 2 && p.at !== null) { const top = p.at + y; this.stops_[2] = this.at_(2, () => clamp(this.y(this.D) - top, 0, Math.max(0, this.full - this.H))); } p.at = null; return this.frame(t, 0); }
    p.at ??= this.yAt(2) - y; this.frame(t, p.at + y); // up to Month, the day stays under the fingers
  },
  settle() {
    const p = this.pin; this.pin = null; this.held = this.touched = null; if (!p) return; const t = p.to ?? p.t, by = t - p.t;
    const to = Number.isInteger(p.t) ? (Math.abs(by) > 0.18 ? p.t + Math.sign(by) * Math.max(1, Math.round(Math.abs(by))) : p.t) : Math.round(t); this.glide(clamp(to, 0, 4), { on: true, quick: Math.abs(to - this.t) < 0.5, y: to < 2 && this.t <= 2 && !still() ? this.y(this.D) - this.scroll.scrollTop : undefined });
  },
  /** Everything nearer than Month put away. */
  far() { this.closeup.hidden = true; this.el.classList.remove('closer'); this.hours.style.translate = ''; for (const [key, el] of this.said_) (key[0] === 'B' ? el.parentElement : el).remove(); this.said_.clear(); },
  /** Held anywhere: what the slider does. */
  hold(t) {
    if (this.query || this.D === null) return; cancelAnimationFrame(this.raf); this.raf = 0; this.goal = null; t = clamp(t, 0, 4);
    if (!this.moving || !this.stops_) this.plan(); if (Number.isInteger(t)) return this.rest(t);
    const l = Math.floor(t); this.frame(t, t < 2 ? lerp(this.yAt(l), this.yAt(l + 1), t - l) : 0);
  },
  toToday() {
    if (this.query) return; const d = this.latest(); if (d === null) return; const far = this.t > 2, box = far ? this.closeup : this.scroll; if (this.moving) return;
    if (far) { this.kept = []; this.choose(d, this.list.length - 1); } const to = far ? this.land(this.t) : Math.max(0, this.full - this.H), room = (far ? this.Vh : this.H) * 1.6;
    if (still()) { box.scrollTop = to; return; } if (to - box.scrollTop > room) box.scrollTop = to - room; else if (box.scrollTop - to > room) box.scrollTop = to + room; box.scrollTo({ top: to, behavior: 'smooth' });
  },

  /* ---- the day in the head, as long as there is room for the longest ---- */
  fits(words) { return wide(words, 25 * this.k, 500, 'Alegreya') <= this.place.clientWidth - 4; },
  dayTitle(day) {
    const d = new Date(day), ago = Math.round((TODAY - day) / DAY), y = d.getUTCFullYear(), old = y !== now.getFullYear(); if (ago < 2) return ago ? 'Yesterday' : 'Today';
    const say = (w, m) => `${w ? WD[d.getUTCDay()].slice(0, w) + ' ' : ''}${MON[d.getUTCMonth()].slice(0, m)} ${d.getUTCDate()}${old ? ' ' + y : ''}`, end = old ? ' 30 2026' : ' 30';
    return this.fits('Wednesday September' + end) ? say(9, 9) : this.fits('Wed September' + end) ? say(3, 9) : this.fits('Wed Sep' + end) ? say(3, 3) : say(0, 3);
  },
});
Time.prototype.installCloser = function () { this.said_ = new Map(); this.parts = {}; this.kept = []; this.near_open = true; this.closeup.addEventListener('scroll', () => this.scrolled(), { passive: true }); };
