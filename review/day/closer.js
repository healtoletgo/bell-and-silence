// Nearer than Days: a day, and one session of it. Distance goes on past Days (2): a day is 3, a session 4, and every
// picture between is drawn from that one number, so a pinch, a press, a slider and a held middle are the same thing.
//   2 to 3: the day's hours swing from across to down about its midnight, as a hand does. Other days are pushed off.
//   3 to 4: the session's mark is drawn out to the height of the page, thins to a line, and its bells are left on it.
'use strict';
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
const part = (u, a, b) => clamp((u - a) / (b - a), 0, 1);
const LIGHT = [[0, '--c0'], [0.17, '--c1'], [0.26, '--c2'], [0.38, '--c3'], [0.5, '--c4'], [0.66, '--c3'], [0.76, '--c5'], [0.86, '--c6'], [1, '--c0']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.trim().slice(i, i + 2), 16));

Object.assign(Time.prototype, {
  latest() { for (let d = this.N - 1; d >= 0; d--) if (this.n[d]) return d; return null; },
  /** The day with a session in it nearest to a place in the list. */
  under(d) { d = Math.floor(d); for (let i = 0; i < 40; i++) for (const x of [d - i, d + i]) if (this.n[x]) return x; return null; },
  beside(d, by) { for (let x = d + by; x >= 0 && x < this.N; x += by) if (this.n[x]) return x; return null; },
  sitAt(y) { const L = this.dl, c = y + 24 * this.k + this.closeup.scrollTop; let best = 0; L.sits.forEach((m, i) => { if (Math.abs(m.mid - c) < Math.abs(L.sits[best].mid - c)) best = i; }); return this.from[this.D] + best; },

  /* ---- a day down the page: every session has room to be read, and the empty hours share what is left ---- */
  layDay() {
    const k = this.k, all = this.of(this.D), before = this.beside(this.D, -1), after = this.beside(this.D, 1), top = (before === null ? 22 : 48) * k, foot = (after === null ? 26 : 62) * k;
    const pv = 44 * k, rows = all.map((s) => Math.max(46 * k, (s.len / 60) * pv + 8 * k));
    let busy = 0, until = 0; for (const s of all) { const b = s.h + s.len / 60; busy += Math.max(0, b - Math.max(until, s.h)); until = Math.max(until, b); }
    const end = Math.max(24, until), empty = Math.max(0.1, end - busy), hour = Math.max(6 * k, (this.Vh - top - foot - rows.reduce((a, b) => a + b, 0)) / empty);
    const knots = [[0, 0]]; let y = 0; until = 0;
    const ph = (this.W - this.G - this.R) / 24;
    const sits = all.map((s, i) => {
      y += Math.max(0, s.h - until) * hour; until = Math.max(until, s.h + s.len / 60);
      const len = Math.max(4, (s.len / 60) * pv), a = y + (rows[i] - len) / 2, b = a + len; y += rows[i];
      if (s.h > knots.at(-1)[0]) knots.push([s.h, a]); if (s.h + s.len / 60 > knots.at(-1)[0]) knots.push([s.h + s.len / 60, b]);
      const x = Math.min(this.x(s.h), this.W - 5), w = this.wide(s, all[i + 1] && { ...all[i + 1], d: s.d }, x, 4, ph);
      return { s, i, a, b, a0: x - this.G, b0: x - this.G + w, th: (s.src ? 8 : 16) * k, mid: top + (a + b) / 2, row: rows[i] };
    });
    knots.push([end, y + Math.max(0, end - until) * hour]);
    const total = knots.at(-1)[1];
    this.dl = { D: this.D, top, foot, knots, sits, before, after, total, full: Math.max(this.Vh, top + total + foot), X: this.G + 14 * k, ph };
    this.dl.room = Math.max(0, this.dl.full - this.Vh);
  },
  /** How far down the day an hour is. */
  down(h) { const K = this.dl.knots; let i = 1; while (i < K.length - 1 && K[i][0] < h) i++; const [h0, y0] = K[i - 1], [h1, y1] = K[i]; return y0 + ((y1 - y0) * (h - h0)) / (h1 - h0 || 1); },

  /* ---- the words, made once for a day ---- */
  makeDay() {
    const L = this.dl, k = this.k; this.words.textContent = this.hits.textContent = '';
    for (const m of L.sits) {
      const s = m.s, el = document.createElement('div'); el.className = `lab${s.src ? ' o' : ''}`;
      const st = s.rating ? `<i class="st">${STAR.repeat(s.rating)}</i>` : '';
      el.innerHTML = `<b><span>${esc(s.name)}</span><em>${long(s.len)}</em></b>${st || s.notes ? `<small>${st}<span>${esc(s.notes ?? '')}</span></small>` : ''}`;
      const clk = document.createElement('div'); clk.className = 'clk'; clk.textContent = clock(s.h);
      this.words.append(el, clk); m.el = el; m.clk = clk; m.A = el.firstChild; m.B = el.children[1];
      m.Aw = m.A.offsetWidth; m.Bw = m.B?.offsetWidth ?? 0;
      const b = document.createElement('button'); b.className = 'go'; b.setAttribute('aria-label', this.sitSaid(s)); b.style.top = `${m.mid - m.row / 2}px`; b.style.height = `${m.row}px`;
      b.onclick = () => { if (!this.ate) this.into(this.D, this.from[this.D] + m.i); }; const li = document.createElement('div'); li.setAttribute('role', 'listitem'); li.append(b); this.hits.append(li); m.hit = b;
    }
    L.hrs = [6, 12, 18].map((h) => { const el = document.createElement('div'); el.className = 'hr'; el.textContent = clock(h); this.words.append(el); const y = this.down(h); return { el, h, clear: L.sits.every((m) => Math.abs(m.mid - L.top - y) > 26 * k) }; });
    L.end = document.createElement('div'); L.end.className = 'clk'; this.words.append(L.end);
    for (const [d, where] of [[L.before, 0], [L.after, 1]]) if (d !== null) {
      const b = document.createElement('button'), day = this.first + d * DAY; b.className = 'by'; b.innerHTML = `${icon('down')}<span>${this.dayName(day, 1)}</span>`; if (!where) b.firstChild.style.transform = 'rotate(180deg)';
      b.setAttribute('aria-label', `${where ? 'Later' : 'Earlier'}: ${this.daySaid(d)}`); b.style.height = `${44 * k}px`; b.style.top = `${where ? L.full - (16 + 44) * k : 0}px`; b.onclick = () => this.beyond(d, where ? 1 : -1); where ? this.hits.append(b) : this.hits.prepend(b); (L.by ??= []).push(b);
    }
    this.nc.width = this.W * this.dpr; this.nc.height = Math.ceil(L.full * this.dpr); this.nc.style.width = `${this.W}px`; this.nc.style.height = `${L.full}px`;
    this.sky.width = Math.ceil(this.W); this.sky.height = Math.ceil(this.Vh); this.sky.style.width = `${this.W}px`; this.sky.style.height = `${this.Vh}px`;
    const cs = getComputedStyle(this.el); this.ink = { mine: cs.getPropertyValue('--mine'), theirs: cs.getPropertyValue('--theirs'), sel: cs.getPropertyValue('--select'), light: LIGHT.map(([f, v]) => [f * 24, rgb(cs.getPropertyValue(v))]) };
  },
  /** The page of one session: the same words, larger, and what is written of it. */
  makePage() {
    const s = this.list[this.S], L = this.dl, pg = this.page, k = this.k, list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
    pg.innerHTML = `<h2 class="${s.src ? 'o' : ''}" tabindex="-1">${esc(s.name)}</h2><p class="len">${long(s.len)}</p>` + (s.src ? `<p class="from">From ${esc(list([s.src, ...s.also]))}, through Apple Health. Change or delete it there.</p>` : `<div class="stars" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-label="${n} star${n > 1 ? 's' : ''}" aria-checked="${s.rating === n}" class="${n <= (s.rating ?? 0) ? 'on' : ''}">${STAR}</button>`).join('')}</div><textarea aria-label="Notes" placeholder="Notes" rows="4">${esc(s.notes ?? '')}</textarea>${s.also.length ? `<p class="from">Also in ${esc(list(s.also))}.</p>` : ''}<button class="openit">Open ${esc(s.name)} ${icon('go')}</button>`);
    const stars = [...pg.querySelectorAll('.stars button')];
    stars.forEach((b, i) => { b.onclick = () => { s.rating = s.rating === i + 1 ? undefined : i + 1; stars.forEach((c, j) => { c.className = j < (s.rating ?? 0) ? 'on' : ''; c.setAttribute('aria-checked', s.rating === j + 1); }); this.wrote(s); }; });
    const ta = pg.querySelector('textarea'); if (ta) ta.oninput = () => { s.notes = ta.value || undefined; this.wrote(s); };
    const X = L.X + 20 * k; pg.style.left = `${X}px`; pg.style.top = `${34 * k - 15 * k}px`; pg.style.width = `${Math.min(560, this.W - X - 16)}px`;
    this.P = { S: this.S, X, top: 19 * k, kids: [...pg.children].map((el) => ({ el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight })), stars, full: 19 * k + pg.offsetHeight + 24 * k };
  },
  wrote(s) { s.words = wordsOf(s); this.pool.get('d' + s.d)?.remove(); this.pool.delete('d' + s.d); this.stale = true; },

  /* ---- one picture, at any distance from 2 to 4 ---- */
  set(t, moving = false) {
    if (this.D === null || this.D === undefined) this.D = this.latest();
    if (this.D === null) return;
    const new_ = !this.dl || this.dl.D !== this.D || this.closeup.hidden || this.stale || this.dl.H !== this.Vh;
    if (new_) { this.stale = false; this.closeup.hidden = false; this.el.classList.add('closer'); this.layDay(); this.dl.H = this.Vh; this.makeDay(); this.P = null; this.y0 = 24 * this.k + this.tops[this.D] - this.scroll.scrollTop + (this.form[this.D] === 1 ? 23 : 14) * this.k; if (this.sig === null || this.sig === undefined) this.sig = this.D === this.N - 1 ? this.dl.room : 0; }
    if (this.t === 3 && !this.moving) this.sig = this.closeup.scrollTop;
    this.t = t; this.moving = moving;
    const u = clamp(t - 2, 0, 1), w = clamp(t - 3, 0, 1);
    if (w > 0 && (this.S === null || this.S < this.from[this.D] || this.S >= this.from[this.D + 1])) { const top = this.sig + 30 * this.k, seen = this.dl.sits.filter((m) => m.mid > top && m.mid < this.sig + this.Vh - 50 * this.k); this.S = this.from[this.D] + (seen.at(-1)?.i ?? 0); }
    if (w > 0 && this.P?.S !== this.S) this.makePage();
    const rest = t === 3 && !moving; this.closeup.classList.toggle('between', !rest && !(t === 4 && this.P.full > this.Vh));
    this.in.style.height = `${rest ? this.dl.full : t === 4 ? Math.max(this.Vh, this.P.full) : this.Vh}px`;
    this.hits.style.display = rest ? '' : 'none'; this.words.style.display = '';
    this.closeup.scrollTop = rest ? this.sig : t === 4 && !moving ? this.closeup.scrollTop : 0;
    this.off = rest ? 0 : this.sig * u;
    this.picture(u, w); this.say(this.scroll.scrollTop);
  },
  picture(u, w) {
    const t0 = performance.now(), L = this.dl, k = this.k, th = (u * Math.PI) / 2, c = Math.cos(th), n = Math.sin(th), dpr = this.dpr, { off } = this;
    const px = lerp(this.G, L.X, u), py = lerp(this.y0, L.top, 1 - (1 - u) ** 1.6) - off, along = (a, b) => lerp(a, b, (1 - c) ** 1.5); // the hand grows to the day's length as it comes down, never past the page's side
    // one session drawn out: what is above it goes up, what is below goes down
    const S = w > 0 ? L.sits[this.S - this.from[this.D]] : null, Y0 = 34 * k, Y1 = this.Vh - 40 * k, clear = this.clear = S ? 48 * k * w + Math.max(0, this.P.full - Y1) * part(w, 0, 0.5) : 0; // what is below goes clear of the line and of what is written by it
    const sa = S && py + S.a, sb = S && py + S.b, out = (y) => { if (!S) return y; if (y <= sa) return y + (lerp(sa, Y0, w) - sa) - 44 * k * w; if (y >= sb) return y + (lerp(sb, Y1, w) - sb) + clear; return lerp(lerp(sa, Y0, w), lerp(sb, Y1, w), (y - sa) / (sb - sa)); };
    const at = (s) => [px + s * c, out(py + s * n)];
    // the days above go up with its midnight; those below are pushed by its last session
    const last = L.sits.reduce((m, x) => Math.max(m, along(x.b0, x.b)), 0), edge = this.y0 - (this.form[this.D] === 1 ? 23 : 14) * k, under = edge + this.rows_[this.form[this.D]];
    this.part = u > 0 ? { up: this.y0 - py + (L.top + 20 * k) * u, down: Math.max(0, py + last * n + 38 * k * Math.min(1, u * 4) - under, this.form[this.D] === 2 ? py + along(L.sits[1].a0 + L.sits[1].b0, L.sits[1].a + L.sits[1].b) / 2 * n + 34 * k * Math.sqrt(Math.sin(Math.PI * u)) + 40.3 * k * (1 - u) + 14 * k - under : 0, (this.Vh - under + 20) * u) } : null;
    if (u < 1) { this.paint(this.scroll.scrollTop); this.label(this.scroll.scrollTop); this.field.style.visibility = ''; } else this.field.style.visibility = 'hidden';
    this.hours.style.translate = `0 ${-26 * k * part(u, 0, 0.6)}px`;
    // the light goes with the hours
    const q = this.sky.getContext('2d'), sy = this.closeup.classList.contains('between') || w ? 0 : this.closeup.scrollTop, marks = [...new Set([...this.ink.light.map((x) => x[0]), ...L.knots.map((x) => x[0]), 3, 9, 15, 21])].filter((h) => h <= 24).sort((a, b) => a - b);
    const far = w ? 0 : along(24 * L.ph, L.total), tone = (h) => { const a = this.ink.light; let i = 1; while (a[i][0] < h && i < a.length - 1) i++; const f = (h - a[i - 1][0]) / (a[i][0] - a[i - 1][0]); return `rgb(${a[i][1].map((x, j) => Math.round(lerp(a[i - 1][1][j], x, f))).join()})`; };
    let g;
    if (w) { const ys = marks.map((h) => out(py + this.down(h))), a = ys[0], z = ys.at(-1); g = q.createLinearGradient(0, a, 0, z); marks.forEach((h, i) => g.addColorStop(clamp((ys[i] - a) / (z - a), 0, 1), tone(h))); }
    else { g = q.createLinearGradient(px, py - sy, px + far * c, py - sy + far * n); for (const h of marks) g.addColorStop(clamp(along(h * L.ph, this.down(h)) / far, 0, 1), tone(h)); }
    q.fillStyle = g; q.fillRect(0, 0, this.W, this.Vh);
    // the marks: each turns with the hand, and grows or shrinks to its length there
    const G = this.nc.getContext('2d'); G.setTransform(dpr, 0, 0, dpr, 0, 0); G.clearRect(0, 0, this.W, L.full);
    for (const m of L.sits) {
      const a = along(m.a0, m.a), b = along(m.b0, m.b), mine = m === S; m.len = b - a; const [x, y] = at((a + b) / 2); m.x = x; m.y = y;
      G.fillStyle = m.s.src ? this.ink.theirs : this.ink.mine;
      if (mine) {
        const top = lerp(sa, Y0, w), foot = lerp(sb, Y1, w), W = m.s.src ? m.th : lerp(m.th, 2.5, ease(part(w, 0.1, 0.9))), r = Math.min(7 * k, lerp(Math.min((sb - sa) / 2, 7 * k), 7 * k, part(w, 0, 0.5)));
        G.beginPath(); G.roundRect(x - W / 2, top, W, foot - top, Math.min(W / 2, 4)); G.fill(); m.top = top; m.foot = foot;
        if (!m.s.src) { G.beginPath(); const bells = m.s.name === 'Breathe' ? [0, 1] : [0, 0.5, 1]; for (const f of bells) { const Y = lerp(top + r * (1 - w), foot - r * (1 - w), f); G.moveTo(x + r, Y); G.arc(x, Y, r, 0, 7); } G.fill(); }
        continue;
      }
      if (y < -60 || y > L.full + 60) continue;
      G.save(); G.translate(x, y); G.rotate(th); G.beginPath(); G.roundRect(-m.len / 2, -m.th / 2, m.len, m.th, Math.min(m.len / 2, m.th / 2, 4)); G.fill(); G.restore();
    }
    if (this.D === this.N - 1 && !this.query) { const [x, y] = at(along(this.hour * L.ph, this.down(this.hour))); G.save(); G.translate(x, y); G.rotate(th); G.fillStyle = this.ink.sel; G.fillRect(-1, -14 * k, 2, 28 * k); G.restore(); }
    this.say_(u, w, c, n, S);
    this.stats.near = performance.now() - t0;
  },
  /** The words: each has as much room as there is between its mark and the next, and grows with it. */
  say_(u, w, c, n, S) {
    const L = this.dl, k = this.k, form = this.form[this.D], lift = 34 * k * Math.sqrt(Math.sin(Math.PI * u)), X1 = L.X + 20 * k, edge = this.W - 14;
    const place = (el, x, y, s, right) => { s = s < 0.36 ? 0 : s; el.style.visibility = s && y > -40 && y < L.full + 40 ? '' : 'hidden'; el.style.transform = `translate(${x}px,${y}px) translate(${right ? '-100%' : '0'},-50%) scale(${s})`; };
    // one size for all of them, the largest at which no line meets another or a neighbour's mark
    let even = 1; if (form === 3) L.sits.forEach((m, i) => { const o = L.sits[i + 1]; if (!o) return; const gap = Math.abs(o.y - m.y), tall = (q) => (q.B ? 41 : 21) * k, reach = (q) => (q.len / 2) * n + (q.th / 2) * c; even = Math.min(even, gap / ((tall(m) + tall(o)) / 2), (2 * (gap - reach(o))) / tall(m), (2 * (gap - reach(m))) / tall(o)); });
    even = Math.max(0, even) * part(u, 0.3, 0.9);
    L.sits.forEach((m, i) => {
      const ex = (m.len / 2) * c + (m.th / 2) * n, two = !!m.B; let x = m.x + ex + 12 * k * n + 12 * (1 - n), y = m.y, sc = 1, clk = part(u, 0.55, 1), A = [0, two ? -8.6 * k : 0, 1], B = [0, 10.9 * k];
      if (form === 3) {
        sc = Math.min(even, Math.max(0.1, (edge - x) / m.Aw)); if (sc < 0.36) sc = 0; clk = sc;
      } else if (form === 1 && m.s.h + m.s.len / 120 > 12) { // words that stood left of the mark: it passes under them
        const Bw = m.Bw, bw = Math.max(m.Aw, Bw); x = lerp(this.G + m.a0 - 12 - bw, x, u); y = m.y - lift; A[0] = (bw - m.Aw) * (1 - u); B[0] = (bw - Bw) * (1 - u);
      } else if (form === 2) { // the two lines under the marks go ahead of them
        x = lerp(this.G, x, u); y = m.y + (i ? 40.3 : 20.8) * k * (1 - u) + lift; A = [0, lerp(0, two ? -8.6 * k : 0, u), lerp(0.9, 1, u)]; B = [(m.Aw * lerp(0.9, 1, u) + 8) * (1 - ease(part(u, 0.3, 0.9))), 10.9 * k * part(u, 0, 0.35)]; if (two) A[1] = -8.6 * k * part(u, 0, 0.35);
      }
      const show = m === S ? 0 : sc;
      m.el.style.visibility = show > 0.02 && y > -50 && y < L.full + 50 ? '' : 'hidden'; m.el.style.transform = `translate(${x}px,${y}px) scale(${Math.max(show, 0.001)})`;
      m.A.style.transform = `translate(${A[0]}px,${A[1]}px) translateY(-50%) scale(${A[2]})`; m.A.style.maxWidth = form === 3 && u < 1 ? '' : `${Math.max(40, (edge - x - A[0]) / A[2])}px`;
      if (two) { m.B.style.transform = `translate(${B[0]}px,${B[1]}px) translateY(-50%)`; m.B.style.maxWidth = `${Math.max(0, (edge - x - B[0]) / (form === 3 && u < 1 ? sc || 1 : 1))}px`; }
      const cy = m === S ? m.top + ((m.b - m.a) / 2) * (1 - w) : m.y; place(m.clk, m.x - ex - 8 * k, cy, clk, true);
      if (m === S) { m.el.style.visibility = 'hidden'; this.flip(m, w, X1); }
    });
    for (const h of L.hrs) place(h.el, L.X - 16 * k + lerp(h.h * L.ph, this.down(h.h), (1 - c) ** 1.5) * c, S ? this.hrY(h.h, S, w) : lerp(this.y0, L.top, 1 - (1 - u) ** 1.6) - this.off + lerp(h.h * L.ph, this.down(h.h), (1 - c) ** 1.5) * n, h.clear && !S ? part(u, 0.82, 1) : h.clear ? 1 : 0, true);
    if (S) { L.end.textContent = clock(S.s.h + S.s.len / 60); place(L.end, L.X - 16 * k, S.foot, part(w, 0.4, 1), true); } else L.end.style.visibility = 'hidden';
    if (!S) this.page.classList.remove('on');
  },
  hrY(h, S, w) { const y = this.dl.top + this.down(h) - this.off; if (!S) return y; const a = this.dl.top + S.a - this.off, b = this.dl.top + S.b - this.off; return y <= a ? y + S.top - a - 44 * this.k * w : y >= b ? y + S.foot - b + this.clear : y; },
  /** A session's words on their way from its row to its page: the same words, moved and made larger. They ride with
   * the name; the note goes first, then the stars, and the length slips into the room they leave. */
  flip(m, w, X1) {
    const k = this.k, P = this.P, y = this.dl.top + (m.a + m.b) / 2 - this.off, two = !!m.B, a = y + (two ? -8.6 * k : 0), b = y + 10.9 * k, e = ease(w), nameW = m.A.firstChild.offsetWidth; this.page.classList.add('on');
    const h2 = P.kids[0], end = P.top + h2.y + h2.h / 2, name = lerp(a, end, w);
    // from `x`, `top` at scale `s` in the row; `vx`, `vy`: how far it has gone across, and down from the name
    const put = (kid, x, top, s, vx, vy) => { const Y = name + lerp(top - a, P.top + kid.y - end, vy), X = lerp(x, P.X + kid.x, vx); kid.el.style.transform = w === 1 ? '' : `translate(${X - P.X - kid.x}px,${Y - P.top - kid.y}px) scale(${lerp(s, 1, e)})`; };
    for (const kid of P.kids) {
      const el = kid.el, mid = (cy, s) => cy - (kid.h * s) / 2;
      if (el === h2.el) { const s = 19 / 27; el.style.transform = w === 1 ? '' : `translate(${(X1 - P.X) * (1 - e)}px,${name - (kid.h * lerp(s, 1, e)) / 2 - P.top - kid.y}px) scale(${lerp(s, 1, e)})`; }
      else if (el.className === 'len') put(kid, X1 + nameW * lerp(1, 27 / 19, e) + 5, mid(a + 0.6 * k, 17 / 36), 17 / 36, ease(part(e, 0.72, 1)), part(e, 0.45, 0.95));
      else if (el.className === 'stars') {
        put(kid, X1, mid(b, 1), 1, e, part(e, 0.18, 0.65)); const r = m.s.rating ?? 0, late = part(w, 0.45, 1);
        P.stars.forEach((star, i) => { const has = i < r; star.style.transform = w === 1 ? '' : `translateX(${has ? (i * 12 * k + 6 * k - 22 - i * 44) * (1 - e) : 0}px) scale(${has ? lerp((12 * k) / 26, 1, e) : late < 0.28 ? 0 : late})`; });
      } else if (el.tagName === 'TEXTAREA' && m.s.notes) {
        const s = 15 / 17, lh = 23 * k, left = X1 + (m.s.rating ? m.s.rating * 12 * k + 6 : 0); put(kid, left, b - (9 + lh / 2) * s, s, e, part(e, 0, 0.5));
        el.style.color = w === 1 ? '' : `color-mix(in srgb,var(--ink) ${e * 100}%,var(--muted))`; el.style.clipPath = w === 1 ? '' : `inset(${9 * (1 - e)}px 0 ${(kid.h - 9 - lh) * (1 - e)}px 0)`;
      } else { const g = part(w, 0.45, 1), s = g < 0.28 ? 0 : g; el.style.transform = w === 1 ? '' : `translate(0px,${name - end}px) scale(${s})`; }
    }
  },

  /* ---- going ---- */
  /** To `t`, by time; with reduced motion, at once. */
  glide(t, then) {
    cancelAnimationFrame(this.raf); const from = this.t, d = this.D, s0 = performance.now(), T = (300 + 420 * Math.abs(t - from)) * (this.slow ?? 1); let last = s0; this.worst = 0; this.late = 0;
    const done = () => { if (t <= 2) { this.far(); this.t = 2; this.moving = false; this.lay(); this.draw(true); if (!this.pin) this.pool.get('d' + d)?.firstChild?.focus({ preventScroll: true }); } else { this.set(t); (t === 3 && this.S !== null && from > 3 ? this.dl.sits[this.S - this.from[this.D]]?.hit : this.place.firstElementChild)?.focus({ preventScroll: true }); } then?.(); };
    if (still() || from === t) return done();
    const step = (x) => { if (x - last > 20) this.late++; this.worst = Math.max(this.worst, x - last); last = x; const f = clamp((x - s0) / T, 0, 1); if (f >= 1) return done(); const at = lerp(from, t, ease(f)); this.set(at, true); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  },
  /** Into a day, or into one session of the day one is in. */
  into(d, s) { if (this.moving && this.raf && this.t !== Math.round(this.t) && !this.held_) return; this.held_ = false; if (s !== undefined) { this.S = s; return this.glide(4); } this.D = d; this.S = null; this.sig = null; this.glide(3); },
  out() { this.held_ = false; this.glide(this.t > 3 ? 3 : 2); },
  /** The next day there is: this one goes on past its midnight, and that one comes out of the same night. */
  beyond(d, way) {
    const go = (from, to, then) => { const s0 = performance.now(), T = 300 * (this.slow ?? 1); if (still()) return then(); const step = (x) => { const f = clamp((x - s0) / T, 0, 1), y = lerp(from, to, from ? 1 - (1 - f) ** 2 : f * f) * this.Vh; this.in.style.translate = `0 ${y}px`; this.sky.style.translate = `0 ${y}px`; f < 1 ? requestAnimationFrame(step) : then(); }; requestAnimationFrame(step); };
    this.moving = true; this.view.style.background = `rgb(${this.ink.light[0][1].join()})`;
    go(0, -way, () => { this.far(); this.t = 2; this.moving = false; this.lay(); this.D = d; this.S = null; this.sig = way > 0 ? 0 : 1e9; this.scroll.scrollTop = this.y(d) - this.H * 0.4; this.draw(true); this.layDay(); this.sig = Math.min(this.sig, this.dl.room); this.set(3); if (!still()) { this.in.style.translate = this.sky.style.translate = `0 ${way * this.Vh}px`; } go(way, 0, () => { this.in.style.translate = this.sky.style.translate = ''; this.place.firstElementChild.focus({ preventScroll: true }); }); });
  },
  /** Everything of the day put away: the days are as they were. */
  far() { cancelAnimationFrame(this.raf); this.closeup.hidden = true; this.el.classList.remove('closer'); this.part = null; this.dl = null; this.P = null; this.field.style.visibility = ''; this.hours.style.translate = ''; this.page.classList.remove('on'); for (const el of this.pool.values()) el.style.translate = ''; },
  /** Held anywhere from All (0) to a session (4): what the slider does. */
  hold(t) {
    cancelAnimationFrame(this.raf); t = clamp(t, this.least, 4); this.held_ = true; this.D ??= this.latest(); if (this.D === null) return;
    if (t > 2) { if (this.t <= 2) { this.moving = true; this.t = 2; this.lay(); this.scroll.scrollTop = this.y(this.D) - this.H * 0.55; this.sig = null; } return this.set(t, t !== 3 && t !== 4); }
    if (this.t > 2) this.far(); this.t = t; this.moving = t !== Math.round(t); this.lay(); this.scroll.scrollTop = this.y(this.D) - this.H * 0.55; this.draw(true);
  },
});
Time.prototype.installCloser = function () { this.closeup.addEventListener('scroll', () => { if (this.t === 3 && !this.moving) this.picture(1, 0); }, { passive: true }); };
