// A working drawing of the proposed Time. Nothing here is the app's code, and every session is made up.
'use strict';
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DAY = 864e5;
const now = new Date();
const TODAY = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
const NOWH = now.getHours() + now.getMinutes() / 60;
const NOON = 13.9; // “On retreat” is always looked at a little before two
const clock = (h) => { let m = Math.round(h * 60) % 1440; const H = Math.floor(m / 60); m %= 60; return `${H % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${H < 12 ? 'am' : 'pm'}`; };
const long = (min) => { min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h.toLocaleString('en')}h${m && h < 100 ? ` ${m}m` : ''}` : `${m}m`; };
const longSaid = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return [h && `${h} hour${h > 1 ? 's' : ''}`, m && `${m} minute${m > 1 ? 's' : ''}`].filter(Boolean).join(' '); };
const many = (n) => `${n.toLocaleString('en')} session${n === 1 ? '' : 's'}`;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const partOf = (h) => (h < 4 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night');

/* ---- made-up histories ---- */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const NOTES = ['Rain on the skylight the whole way through.', 'Restless, then quiet near the end.', 'Cold feet. Good sit all the same.', 'Heard the first birds.', 'Slept badly. Stayed with the breath.', 'Something let go in the shoulders.', 'Long exhale, and then no hurry at all.', 'The neighbour’s dog, and it did not matter.'];
const APPS = ['Insight Timer', 'Mindfulness', 'Calm', 'Waking Up', 'Headspace'];
function history(kind) {
  const out = [];
  const add = (ago, h, len, name, o = {}) => out.push({ day: TODAY - ago * DAY, h, len, name, ...o });
  // a retreat's day: from before dawn to nine at night, walking between
  const BELLS = [[4.5, 60], [5.75, 45], [8, 60], [9.25, 45], [10.25, 45], [11.25, 30], [13, 45], [14, 45], [15, 45], [16, 60], [18.25, 45], [20, 60]];
  const retreatDay = (ago, until, each) => { const r = rng(((TODAY - ago * DAY) / DAY) * 31), skip = Math.floor(r() * 3) ? 7 + Math.floor(r() * 4) : -1; BELLS.forEach(([h, len], i) => { const at = h + Math.floor(r() * 4) / 60; if (i !== skip && at + len / 60 <= until) each(at, len, i, r); }); };
  const onRetreat = (ago, until) => retreatDay(ago, until, (h, len, i, r) => add(ago, h, len, i === 10 ? 'Loving-kindness' : 'Sit', { notes: r() < 0.14 ? NOTES[Math.floor(r() * NOTES.length)] : undefined, rating: r() < 0.1 ? 3 + Math.floor(r() * 3) : undefined }));
  const in2021 = [...Array(10)].map((_, i) => (TODAY - Date.UTC(2021, 6, 9 + i)) / DAY);
  if (kind === 'none') return out;
  if (kind === 'odd') {
    add(9, 7, 20, 'Loving-kindness', { rating: 4, notes: 'Cold feet. Good sit all the same.' }); add(9, 20.5, 45, 'Loving-kindness', { rating: 5, notes: 'Long exhale, and then no hurry at all.' });
    for (let i = 0; i < 15; i++) add(7, 8 + i * 0.83, 2, 'Breathe');
    add(6, 23.67, 45, 'Sit', { notes: 'Into the new day.' });
    add(5, 0.2, 20, 'Sit'); add(5, 7, 20, 'Sit'); add(5, 23.5, 60, 'Sit');
    for (const [h, len, src, nm] of [[6.5, 30, 'Insight Timer'], [7.5, 20, 0, 'Sit'], [7.505, 20, 'Mindfulness'], [12.5, 10, 'Calm'], [12.51, 9, 'Mindfulness'], [18, 45, 0, 'Loving-kindness'], [18.5, 30, 'Insight Timer'], [21.5, 15, 'Calm']]) add(3, h, len, nm ?? src, src ? { src } : {});
    add(2, 7.1, 20, 'Sit'); add(2, 21, 26, 'Insight Timer', { src: 'Insight Timer' }); add(1, 7, 30, 'Sit', { rating: 4 });
    return out;
  }
  if (kind === 'three') { add(5, 19.5, 5, 'Breathe'); add(2, 7.25, 10, 'Sit', { notes: 'Shorter than I thought it would be.' }); add(1, 7.1, 20, 'Sit', { rating: 4 }); return out; }
  const mine = (from, p) => {
    for (let ago = from; ago >= 1; ago--) {
      const d = TODAY - ago * DAY, r = rng(d / DAY * 7919), yr = (d - TODAY) / DAY / 365;
      if (r() > p(yr, d)) continue;
      const am = r() < (yr < -6 ? 0.25 : yr < -3.5 ? 0.6 : 0.82), h = (am ? 6.6 : 20.2) + (r() - 0.5) * 1.6;
      const name = ['Sit', 'Sit', 'Sit', 'Sit', 'Loving-kindness', 'Breathe', 'Earth', 'Space'][Math.floor(r() * 8)];
      const len = [10, 15, 20, 20, 30, 30, 45][Math.floor(r() * 7)];
      add(ago, h, len, name, { notes: r() < 0.16 ? NOTES[Math.floor(r() * NOTES.length)] : undefined, rating: r() < 0.3 ? 2 + Math.floor(r() * 4) : undefined });
      if (r() < 0.12) add(ago, 20.8 + r(), 10, 'Breathe');
    }
  };
  if (kind === 'month') { mine(29, () => 0.72); return out; }
  if (kind === 'retreat') { mine(75, () => 0.8); const kept = out.filter((s) => s.day < TODAY - 6 * DAY); out.length = 0; out.push(...kept); for (let ago = 6; ago >= 0; ago--) onRetreat(ago, ago ? 24 : NOON); return out; }
  if (kind === 'mine') { mine(3640, (y, d) => in2021.includes((TODAY - d) / DAY) ? 0 : (y < -8.4 ? 0.3 : y > -6.2 && y < -5.6 ? 0.06 : 0.84)); add((TODAY - Date.UTC(2023, 3, 18)) / DAY, 19.17, 45, 'Loving-kindness', { rating: 5, notes: 'Rain on the skylight, and I forgave my brother for the boat.' }); for (const ago of in2021) onRetreat(ago, 24); return out; }
  // ten years, nearly all of it in five other apps: 1,045 records, some of them one sit kept by two or three apps
  const cand = [];
  for (let ago = 3640; ago >= 1; ago--) {
    const d = TODAY - ago * DAY, r = rng(d / DAY * 104729), yr = (d - TODAY) / DAY / 365, dt = new Date(d), y = dt.getUTCFullYear(), m = dt.getUTCMonth();
    const retreat = y === 2021 && m === 6 && dt.getUTCDate() >= 9 && dt.getUTCDate() <= 18;
    if (retreat) { retreatDay(ago, 24, (h, len) => cand.push({ rank: 0, day: d, h, len, src: 'Calm', more: [] })); continue; }
    const p = yr < -8.6 ? 0.5 : yr < -7.3 ? 1.1 : yr < -6.4 ? 0.1 : yr < -4 ? 0.9 : yr < -3 ? 1.3 : yr < -1.8 ? 0.35 : 0.85;
    const spring = m >= 2 && m <= 4 ? 1.5 : 1;
    {
      const morning = r() < (yr < -6 ? 0.18 : yr < -3.4 ? 0.5 : 0.8);
      const h = (morning ? 7 : 21) + (r() + r() - 1) * (morning ? 1.6 : 1.3);
      const app = yr < -7 ? 'Headspace' : yr < -4 ? (r() < 0.7 ? 'Calm' : 'Headspace') : yr < -1.6 ? 'Insight Timer' : r() < 0.6 ? 'Mindfulness' : r() < 0.6 ? 'Insight Timer' : 'Waking Up';
      cand.push({ rank: r() / (p * spring), day: d, h, len: [5, 10, 10, 15, 20, 20, 26, 31, 45][Math.floor(r() * 9)], src: app, more: r() < 0.14 ? APPS.filter((a) => a !== app).slice(0, r() < 0.2 ? 2 : 1) : [] });
    }
  }
  cand.sort((a, b) => a.rank - b.rank);
  let n = 0;
  for (const c of cand) { if (n + 1 + c.more.length > 1039) { if (n === 1039) break; c.more = []; } n += 1 + c.more.length; out.push({ day: c.day, h: c.h, len: c.len, name: c.src, src: c.src }); c.more.forEach((a, i) => out.push({ day: c.day, h: c.h + (i + 1) * 0.01, len: c.len - 1, name: a, src: a })); }
  const own = [[33, 7.2, 10, 'Breathe'], [30, 7.1, 20, 'Sit', { rating: 3 }], [26, 21, 20, 'Sit'], [22, 7.3, 30, 'Loving-kindness', { rating: 5, notes: 'Something let go in the shoulders.' }], [17, 7.1, 20, 'Sit'], [13, 20.6, 15, 'Earth'], [9, 7, 20, 'Sit', { notes: 'Restless, then quiet near the end.' }], [6, 7.2, 30, 'Sit', { rating: 4 }], [3, 7.1, 20, 'Loving-kindness', { rating: 4, notes: 'Heard the first birds.' }], [1, 7.15, 20, 'Sit']];
  for (const [a, h, l, nm, o] of own) { add(a, h, l, nm, o); if (a % 2) out.push({ day: TODAY - a * DAY, h: h + 0.005, len: l, name: 'Mindfulness', src: 'Mindfulness' }); }
  return out;
}
/** Records that mostly cover the same stretch are one session: yours if one is yours, else the longest. */
function sittings(records) {
  const byDay = new Map();
  for (const r of records) (byDay.get(r.day) ?? byDay.set(r.day, []).get(r.day)).push(r);
  const out = [];
  for (const [, list] of byDay) {
    list.sort((a, b) => !!a.src - !!b.src || b.len - a.len);
    const keep = [];
    for (const r of list) {
      const same = r.src && keep.find((k) => Math.min(k.h + k.len / 60, r.h + r.len / 60) - Math.max(k.h, r.h) > Math.min(k.len, r.len) / 120);
      if (same) same.also.push(r.src); else keep.push({ ...r, also: [] });
    }
    out.push(...keep);
  }
  out.sort((a, b) => a.day - b.day || a.h - b.h);
  for (const s of out) s.words = wordsOf(s);
  return out;
}
/** All that can be searched of a session, as one string of plain words. */
function wordsOf(s) {
    const d = new Date(s.day);
    return [s.name, s.notes ?? '', s.notes ? 'with notes' : '', s.rating ? `${s.rating} star${s.rating > 1 ? 's' : ''}` : '', ...s.also, MON[d.getUTCMonth()], d.getUTCDate(), d.getUTCFullYear(), WD[d.getUTCDay()], partOf(s.h), long(s.len), s.src ? '' : 'Bell & Silence'].join(' ').toLowerCase().replace(/’/g, "'");
}

const I = { back: 'M15 5l-7 7 7 7', find: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21', x: 'M6 6l12 12M18 6 6 18', down: 'M6 9l6 6 6-6', go: 'M9 5l7 7-7 7' };
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${I[n]}"/></svg>`;
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 3 1.1-6.1L3.2 9.6l6.1-.8z"/></svg>';
const SCALES = ['All', 'Year', 'Days'];
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

class Time {
  constructor(el) {
    this.el = el;
    el.innerHTML = `<div class="head"><button class="i back" aria-label="Back">${icon('back')}</button><div class="place"><h1 tabindex="-1"></h1><p></p></div>
      <input class="q" type="search" aria-label="Find a session" placeholder="Find a session" autocomplete="off" enterkeyhint="search" hidden><button class="i find" aria-label="Find">${icon('find')}</button></div>
      <div class="hours" aria-hidden="true"></div>
      <div class="field"><div class="light" aria-hidden="true"></div><div class="scroll" tabindex="-1"><div class="all"><canvas aria-hidden="true"></canvas><div class="rows" role="list"></div></div></div>
      <div class="at" aria-hidden="true" hidden><span></span></div><div class="ask" hidden></div><p class="none" role="status"></p></div>
      <div class="foot"><svg class="ridge" viewBox="0 0 390 30" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="M0 12C70 2 130 15 210 12S330 1 390 8V30H0Z"/><path class="b" d="M0 20C80 27 150 16 230 18S340 27 390 20V30H0Z"/></svg><div class="bar"><div class="scales" role="radiogroup" aria-label="How much to show"></div><button class="today">${icon('down')}Today</button></div></div>
      <section class="sheet" role="dialog" aria-label="Session"></section>`;
    for (const k of ['head', 'place', 'q', 'find', 'back', 'hours', 'field', 'light', 'scroll', 'all', 'rows', 'at', 'ask', 'none', 'foot', 'scales', 'today', 'sheet']) this[k] = el.querySelector('.' + k);
    this.cv = el.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.pool = new Map();
    this.query = '';
    this.picked = null;
    this.stats = {};
    this.scroll.addEventListener('scroll', () => { if (!this.moving) this.draw(); }, { passive: true });
    this.events();
    const ro = new ResizeObserver(() => this.fit()); ro.observe(el); ro.observe(this.field);
  }
  /* ---- what is shown ---- */
  load(kind) {
    this.kind = kind;
    this.hour = kind === 'retreat' ? NOON : NOWH;
    this.records = history(kind);
    this.every = sittings(this.records);
    this.shut(); this.closeSearch(true);
    this.take(this.every);
    this.t = 2;
    this.fit();
    this.scroll.scrollTop = 1e9;
    this.draw(true);
  }
  take(list) {
    this.list = list;
    const first = this.every[0]?.day ?? TODAY;
    this.first = first;
    this.N = Math.round((TODAY - first) / DAY) + 1;
    this.n = new Uint16Array(this.N);
    this.from = new Int32Array(this.N + 1);
    for (const s of list) { s.d = Math.round((s.day - first) / DAY); s.i = this.n[s.d]++; }
    for (let d = 0, c = 0; d <= this.N; d++) { this.from[d] = c; c += this.n[d] ?? 0; }
    // how much a day says: one session its own words beside it; two, a line each under the marks; more, one line for all
    this.form = this.n.map((n) => Math.min(n, 3));
    this.months = []; // {d, y, m}
    for (let d = 0; d < this.N; d++) { const x = new Date(first + d * DAY); if (!d || x.getUTCDate() === 1) this.months.push({ d, y: x.getUTCFullYear(), m: x.getUTCMonth() }); }
    this.months.forEach((a, i) => { a.end = this.months[i + 1]?.d ?? this.N; a.sum = this.sum(a.d, a.end); });
    this.years = [];
    for (const m of this.months) { const y = this.years.at(-1); if (y?.y === m.y) y.end = m.end; else this.years.push({ y: m.y, d: m.d, end: m.end }); }
    for (const y of this.years) y.sum = this.sum(y.d, y.end);
    this.least = this.N > 400 ? 0 : this.N > 45 ? 1 : 2;
  }
  of(d) { return this.list.slice(this.from[d], this.from[d + 1]); }
  sum(a, b) { let min = 0; for (let i = this.from[a]; i < this.from[b]; i++) min += this.list[i].len; return { n: this.from[b] - this.from[a], min }; }
  date(d) { return new Date(this.first + clamp(Math.floor(d), 0, this.N - 1) * DAY); }
  /* ---- where things are ---- */
  fit() {
    if (!this.list) return;
    this.el.classList.toggle('broad', this.el.clientWidth >= 700);
    this.k = this.el.classList.contains('large') ? 1.35 : 1;
    const keep = this.tops ? this.dayAt(this.scroll.scrollTop) : null, end = this.tops && this.atEnd();
    if (this.W !== this.field.clientWidth || this.ks !== this.k) { for (const el of this.pool.values()) el.remove(); this.pool.clear(); this.ks = this.k; }
    this.W = this.field.clientWidth; this.H = this.field.clientHeight;
    this.G = Math.round(82 * (this.k > 1 ? 1.25 : 1)); this.R = Math.max(14, Math.round((this.W - this.G) / 25));
    this.el.style.setProperty('--g', this.G + 'px'); this.el.style.setProperty('--r', this.R + 'px');
    this.hours.innerHTML = [0, 3, 6, 9, 12, 15, 18, 21].filter((h) => h && (this.W > 700 || h % 6 === 0)).map((h) => `<span style="left:${this.x(h)}px">${clock(h)}</span>`).join('');
    const dpr = Math.min(3, devicePixelRatio || 1);
    this.dpr = dpr; this.cv.width = this.W * dpr; this.cv.height = this.H * 3 * dpr; this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H * 3 + 'px';
    this.lay();
    if (end) this.scroll.scrollTop = 1e9; else if (keep !== null) this.scroll.scrollTop = this.y(keep);
    this.draw(true);
  }
  x(h) { return this.G + ((this.W - this.G - this.R) * h) / 24; }
  lay() {
    const { N, H, t, k } = this, f = clamp(t - 1, 0, 1);
    const zA = H / N, zY = H / clamp(N, 120, 366), zD = this.query ? 0 : 5;
    this.z = t <= 1 ? Math.exp(lerp(Math.log(Math.min(zA, zY)), Math.log(zY), t)) : lerp(zY, zD, f);
    this.rows_ = [0, 46, 66, 48].map((h) => h * k * f); this.headH = 50 * k * f;
    const tops = (this.tops = new Float64Array(N + 1));
    let y = this.query && this.months[0].sum.n ? this.headH : 0, m = 1;
    const next = this.months;
    for (let d = 0; d < N; d++) {
      if (next[m]?.d === d) { if (!this.query || next[m].sum.n || (m === next.length - 1 && !this.query)) y += this.headH; m++; }
      tops[d] = y;
      y += this.z + this.rows_[d === N - 1 && !this.query ? Math.max(1, this.form[d]) : this.form[d]];
    }
    tops[N] = y;
    this.full = y + (t > 1 ? 14 * f : 0);
    this.all.style.height = Math.max(this.full, 1) + (this.over ?? 0) + 'px';
  }
  y(d) { const i = clamp(Math.floor(d), 0, this.N - 1); return this.tops[i] + (d - i) * (this.tops[i + 1] - this.tops[i]); }
  dayAt(y) { let a = 0, b = this.N; while (a < b) { const c = (a + b) >> 1; if (this.tops[c + 1] <= y) a = c + 1; else b = c; } a = Math.min(a, this.N - 1); const h = this.tops[a + 1] - this.tops[a]; return a + clamp(h ? (y - this.tops[a]) / h : 0, 0, 0.999); }
  yOf(s) { const f = clamp(this.t - 1, 0, 1); return this.tops[s.d] + (this.z / 2) * (1 - f) + (this.form[s.d] === 1 ? 23 : 14) * this.k * f; }
  atEnd() { return this.scroll.scrollTop + this.H >= this.full - 60; }
  /* ---- drawing: one painter for the marks at every scale; words are HTML ---- */
  draw(force) {
    const s = this.scroll.scrollTop, H = this.H;
    if (force || this.moving || Math.abs(s - this.painted) > H * 0.7) this.paint(s);
    this.label(s); this.say(s);
  }
  paint(s) {
    const g = this.g, t0 = performance.now(), a = this.moving ? s - 20 : s - this.H, b = this.moving ? s + this.H + 20 : s + 2 * this.H, oy = Math.max(0, s - this.H);
    this.painted = s;
    this.cv.style.transform = `translateY(${oy}px)`;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.W, this.H * 3); g.translate(0, -oy);
    const cs = getComputedStyle(this.el), mine = cs.getPropertyValue('--mine'), theirs = cs.getPropertyValue('--theirs'), sel = cs.getPropertyValue('--select');
    const { t } = this, f = clamp(t - 1, 0, 1), hm = t < 1 ? lerp(2.5, 3.5, t) : lerp(3.5, 16 * this.k, f), ho = t < 1 ? lerp(1.25, 2, t) : lerp(2, 8 * this.k, f), least = t < 1 ? 6 + t : lerp(7, 4, f), ph = (this.W - this.G - this.R) / 24;
    const i0 = this.from[Math.floor(this.dayAt(Math.max(0, a)))], i1 = this.from[Math.floor(this.dayAt(b)) + 1];
    let n = 0;
    const one = (s) => { const y = this.yOf(s), h = s.src ? ho : hm, x = Math.min(this.x(s.h), this.W - 5), next = this.list[this.from[s.d] + s.i + 1];
      // as wide as it was long; where the least width would run into the next, a gap is kept
      let w = Math.max(s.src ? least * 0.86 : least, (s.len / 60) * ph); if (next && next.d === s.d && next.h >= s.h + s.len / 60 - 0.01) w = Math.min(w, Math.max(2, this.x(next.h) - x - 1.5)); w = Math.min(w, this.W - 1 - x);
      g.roundRect(x, y - h / 2, w, h, Math.min(h / 2, w / 2, 4)); n++; };
    // all of one colour is one shape
    const of = (colour, which) => { g.fillStyle = colour; g.beginPath(); for (let i = i0; i < i1; i++) { const s = this.list[i]; if (s !== this.picked && which(s)) one(s); } g.fill(); };
    of(theirs, (s) => s.src); of(mine, (s) => !s.src);
    if (this.picked && this.picked.d !== undefined) { g.fillStyle = sel; g.beginPath(); one(this.picked); g.fill(); }
    if (!this.query && t > 1.5) { const d = this.N - 1, y = this.tops[d] + (this.form[d] > 1 ? 14 : 23) * this.k; g.fillStyle = sel; g.fillRect(this.x(this.hour) - 1, y - 14 * this.k, 2, 28 * this.k); }
    this.stats = { marks: n, ms: performance.now() - t0 };
  }
  label(s) {
    const want = new Map(), { t, H } = this, a = s - H, b = s + 2 * H;
    if (t < 0.5) for (const y of this.years) want.set('y' + y.y, { k: 'year', top: this.y(y.d), h: this.y(y.end) - this.y(y.d), y });
    else if (t <= 1.5) for (const m of this.months) { const top = this.y(m.d), h = this.y(m.end) - top; if (top + h > a && top < b) want.set('m' + m.d, { k: 'month', top, h, m }); }
    if (t > 1.5) {
      for (const m of this.months) { const top = this.tops[m.d] - this.headH; if ((m.d || this.query) && top > a && top < b && (!this.query || m.sum.n)) want.set('h' + m.d, { k: 'mhead', top, h: this.headH, m }); }
      for (let d = Math.floor(this.dayAt(Math.max(0, a))), z = Math.floor(this.dayAt(b)); d <= z; d++) if (this.n[d]) want.set('d' + d, { k: 'sit', top: this.tops[d], h: this.rows_[this.form[d]], d });
      if (!this.query && !this.n[this.N - 1] && this.tops[this.N - 1] < b) want.set('today', { k: 'empty', top: this.tops[this.N - 1], h: this.rows_[1] });
    }
    for (const [key, el] of this.pool) if (!want.has(key)) { if (el.contains(document.activeElement) || this.held?.some((x) => el.contains(x))) { el.style.visibility = 'hidden'; continue; } el.remove(); this.pool.delete(key); }
    let before = null;
    for (const [key, w] of want) {
      let el = this.pool.get(key);
      if (!el) { el = this.make(w); this.pool.set(key, el); if (before) before.after(el); else this.rows.prepend(el); }
      el.style.visibility = ''; el.style.transform = `translateY(${w.top}px)`; el.style.height = w.h + 'px';
      if (w.k === 'sit') el.firstChild.classList.toggle('on', w.d === this.day);
      if (w.k === 'month') el.classList.toggle('tight', w.h < 17 * this.k);
      before = el;
    }
    this.rows.style.opacity = t > 1.5 ? clamp((t - 1.6) / 0.35, 0, 1) : t > 1 ? 1 - (t - 1) * 2 : t > 0.5 ? clamp((t - 0.6) * 2.8, 0, 1) : 1 - t * 2;
    this.stats.words = want.size;
  }
  make(w) {
    const el = document.createElement('div');
    el.className = 'it ' + w.k; el.setAttribute('role', 'listitem');
    if (w.k === 'year') el.innerHTML = `<button aria-label="${w.y.y}, ${many(w.y.sum.n)}, ${longSaid(w.y.sum.min)}"><span>${w.y.y}</span></button>`, (el.firstChild.go = () => this.to(1, w.y.d));
    else if (w.k === 'month') { const jan = w.m.m === 0 || w.m.d === 0; el.innerHTML = `<button aria-label="${MON[w.m.m]} ${w.m.y}, ${many(w.m.sum.n)}${w.m.sum.n ? ', ' + longSaid(w.m.sum.min) : ''}"><span>${MON[w.m.m].slice(0, 3)}</span></button>`; el.classList.toggle('jan', jan); el.firstChild.go = () => this.to(2, w.m.d); }
    else if (w.k === 'mhead') el.innerHTML = `<h2>${MON[w.m.m]} ${w.m.y}</h2><span>${w.m.sum.n ? `${many(w.m.sum.n)}, ${long(w.m.sum.min)}` : ''}</span>`;
    else if (w.k === 'empty') el.innerHTML = `<span class="d">Today</span>`;
    else {
      const all = this.of(w.d), s = all[0], n = all.length, name = this.dayName(s.day, 1);
      const line = (s) => `<b class="${s.src ? 'o' : ''}"><span>${esc(s.name)}</span><em>${long(s.len)}</em></b>`, said = (s) => { const st = s.rating ? `<i class="st" aria-hidden="true">${STAR.repeat(s.rating)}</i>` : ''; return st || s.notes ? `<small>${st}${s.notes ? esc(s.notes) : ''}</small>` : ''; };
      let words;
      if (n === 1) { const left = s.h + s.len / 120 > 12, x0 = this.x(s.h), x1 = Math.max(x0 + 4, this.x(s.h + s.len / 60)); words = `<span class="w ${left ? 'l' : ''}" style="${left ? `right:${this.W - x0 + 12}px;left:${this.G}px` : `left:${x1 + 12}px;right:14px`}">${line(s)}${said(s)}</span>`; }
      else if (n === 2) words = `<span class="w u">${all.map((s) => `<span class="ln">${line(s)}${said(s)}</span>`).join('')}</span>`;
      else { const notes = all.filter((s) => s.notes).length; words = `<span class="w u"><span class="ln"><b class="${all.every((s) => s.src) ? 'o' : ''}"><span>${many(n)}</span><em>${long(this.sum(w.d, w.d + 1).min)}</em></b>${notes ? `<small>${notes} with notes</small>` : ''}</span></span>`; }
      el.innerHTML = `<button class="${n > 1 ? 'full' : ''}" aria-label="${this.daySaid(w.d)}"><span class="d">${name}</span>${words}</button>`;
      el.firstChild.go = () => this.openDay(w.d);
    }
    return el;
  }
  /** A day as it is written: in the rows, short; on its own page, whole. */
  dayName(day, short) {
    const d = new Date(day), ago = Math.round((TODAY - day) / DAY), w = WD[d.getUTCDay()];
    if (ago < 2) return ago ? 'Yesterday' : 'Today';
    return short ? `${w.slice(0, 3)} ${d.getUTCDate()}` : `${w} ${MON[d.getUTCMonth()]} ${d.getUTCDate()}${d.getUTCFullYear() === now.getFullYear() ? '' : ' ' + d.getUTCFullYear()}`;
  }
  sitSaid(s) { return `${clock(s.h)}, ${esc(s.name)}, ${longSaid(s.len)}${s.src ? ', from another app' : ''}${s.rating ? `, ${s.rating} star${s.rating > 1 ? 's' : ''}` : ''}${s.notes ? ', ' + esc(s.notes) : ''}`; }
  daySaid(d) {
    const all = this.of(d), x = new Date(all[0].day), short = this.dayName(all[0].day, 1), date = `${/day$/.test(short) ? short + ', ' : ''}${WD[x.getUTCDay()]} ${MON[x.getUTCMonth()]} ${x.getUTCDate()} ${x.getUTCFullYear()}`;
    if (all.length === 1) return `${date}, ${this.sitSaid(all[0])}`;
    if (all.length === 2) return `${date}, 2 sessions. ${all.map((s) => this.sitSaid(s).replace(/\.$/, '')).join('. ')}`;
    const others = all.filter((s) => s.src).length, notes = all.filter((s) => s.notes).length, last = all.at(-1);
    return `${date}, ${many(all.length)}, ${longSaid(this.sum(d, d + 1).min)}, from ${clock(all[0].h)} to ${clock(last.h + last.len / 60)}${others ? `, ${others === all.length ? 'all' : others} from ${others === 1 ? 'another app' : 'other apps'}` : ''}${notes ? `, ${notes} with notes` : ''}`;
  }
  say(s) {
    const t = Math.round(this.t); let a, b, title;
    if (t === 2) { const d = this.dayAt(s + 4); const m = this.months.findLast((m) => m.d <= d); title = `${MON[m.m]} ${m.y}`; a = m.d; b = m.end; }
    else if (t === 1) {
      a = Math.round(this.dayAt(s + 1)); b = this.full <= this.H + 2 ? this.N : Math.round(this.dayAt(s + this.H - 1)) + 1;
      const A = this.date(a), B = this.date(b - 1), n = (x) => `${MON[x.getUTCMonth()].slice(0, 3)} ${x.getUTCFullYear()}`;
      const y = this.years.find((y) => Math.abs(y.d - a) < 4 && Math.abs(y.end - b) < 5);
      if (y) { a = y.d; b = y.end; title = String(y.y); } else title = `${n(A)} to ${n(B)}`;
    } else { a = 0; b = this.N; title = `${this.years[0].y} to ${this.years.at(-1).y}`; }
    if (this.query) { a = 0; b = this.N; title = 'Found'; }
    const sum = this.sum(a, b), h1 = this.place.firstElementChild, p = this.place.lastElementChild;
    if (h1.textContent !== title) h1.textContent = title;
    const line = this.every.length ? (sum.n ? `${many(sum.n)}, ${long(sum.min)}` : this.query ? '' : 'No sessions') : '';
    if (p.textContent !== line) p.textContent = line;
    this.none.textContent = !this.every.length ? 'Nothing yet. What you play is kept here.' : this.query && !this.list.length ? `Nothing with “${this.query}”.` : '';
    this.today.classList.toggle('on', !this.atEnd());
    const key = this.least + ':' + t;
    if (key !== this.scaleKey) {
      this.scaleKey = key;
      if (this.scales.children.length !== 3 - this.least || this.least === 2) this.scales.innerHTML = this.least === 2 ? '' : [2, 1, 0].filter((x) => x >= this.least).map((x) => `<button role="radio" data-t="${x}">${SCALES[x]}</button>`).join('');
      for (const b of this.scales.children) { const on = +b.dataset.t === t; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }
      this.scroll.style.touchAction = t === 0 ? 'none' : 'pan-y';
    }
    this.el.classList.toggle('bare', this.least === 2);
  }
  /* ---- moving ---- */
  /** Go to a scale, bringing day `d` to the top (or `at` px down); its month's first rows then follow the title. */
  to(t, d, at = 0, o = {}) {
    t = clamp(t, this.least, 2);
    const t0 = this.t, y0 = this.y(d) - this.scroll.scrollTop, quick = o.quick || still() || Math.abs(t - t0) < 0.001;
    const put = (k) => { this.t = lerp(t0, t, k); this.lay(); this.scroll.scrollTop = this.y(d) - lerp(y0, at, k); };
    cancelAnimationFrame(this.raf);
    this.moving = true;
    const done = () => { this.moving = false; this.t = t; put(1); this.draw(true); o.then?.(); };
    if (quick) return done();
    const T = 420 + 160 * Math.abs(t - t0), s0 = performance.now(); this.worst = 0; let last = s0;
    const step = (n) => { this.worst = Math.max(this.worst, n - last); last = n; const u = clamp((n - s0) / T, 0, 1), k = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2; if (u >= 1) return done(); put(k); this.draw(); this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
  /** The days round a place pointed at: its month from the top, or the day itself where the month is longer than the screen. */
  near(d) {
    const m = this.months.findLast((m) => m.d <= d), t = this.t; d = Math.floor(d);
    this.t = 2; this.lay(); const far = this.y(d) - this.y(m.d) > this.H * 0.75; this.t = t; this.lay();
    this.to(2, far ? d : m.d, far ? this.H * 0.4 : 0);
  }
  scale(t) {
    const end = this.atEnd(), top = this.dayAt(this.scroll.scrollTop + 4);
    if (end && t > 0 && this.t > 0) return this.to(t, this.N - 0.001, this.H);
    if (t === 2) return this.t < 0.5 ? this.to(2, this.N - 0.001, this.H) : this.near(this.dayAt(this.scroll.scrollTop + this.H * 0.4));
    if (t === 1) { if (this.t < 0.5) return this.to(1, this.N - 0.001, this.H); const y = this.date(top).getUTCFullYear(); return this.to(1, this.years.find((x) => x.y === y).d); }
    this.to(0, 0);
  }
  events() {
    const S = this.scroll, at = (e) => e.clientY - this.field.getBoundingClientRect().top;
    // a press: on a name by keyboard or VoiceOver (no place pointed at), that name; else the place
    S.addEventListener('click', (e) => {
      if (this.ate) { this.ate = false; return; }
      const b = e.target.closest('button');
      if (this.t > 1.5) { b?.go?.(); return; }
      if (e.detail === 0) { b?.go?.(); return; }
      this.near(this.dayAt(at(e) + S.scrollTop));
    });
    // the line under a finger or a pointer, naming the place: on All it can be slid before letting go
    const show = (y) => { const d = this.date(this.dayAt(y + S.scrollTop)), t = Math.round(this.t); this.at.hidden = false; this.at.style.transform = `translateY(${clamp(y, 0, this.H)}px)`; this.at.classList.toggle('low', y < 70); this.at.firstChild.textContent = t ? `${MON[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}` : `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
    const hide = () => { this.at.hidden = true; };
    S.addEventListener('pointerdown', (e) => { if (this.t < 0.5 && !this.moving && e.isPrimary) { show(at(e)); S.setPointerCapture(e.pointerId); this.slid = true; } });
    S.addEventListener('pointermove', (e) => { if (this.moving || this.t > 1.5 || this.pin) return hide(); if (this.slid || e.pointerType === 'mouse') show(at(e)); });
    S.addEventListener('pointerup', (e) => { if (this.slid) { this.slid = false; hide(); if (!this.pin) { this.ate = true; setTimeout(() => { this.ate = false; }, 400); this.near(this.dayAt(clamp(at(e), 0, this.H - 1) + S.scrollTop)); } } });
    for (const n of ['pointercancel', 'pointerleave']) S.addEventListener(n, () => { this.slid = false; hide(); });
    // nearer and further: two fingers, or the trackpad's pinch
    const gap = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), mid = (e) => (e.touches[0].clientY + e.touches[1].clientY) / 2 - this.field.getBoundingClientRect().top;
    S.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { e.preventDefault(); cancelAnimationFrame(this.raf); this.slid = false; hide(); this.pin = { g: gap(e), t: this.t, d: this.dayAt(mid(e) + S.scrollTop) }; this.moving = true;
      // a touch is told only to what it began on: that stays in the page until the fingers lift
      this.held = [...e.touches].map((x) => x.target); } }, { passive: false });
    S.addEventListener('touchmove', (e) => { if (this.pin && e.touches.length === 2) { e.preventDefault(); this.pinch(Math.log(gap(e) / this.pin.g) / Math.log(4), mid(e)); } }, { passive: false });
    const let_ = (e) => { if (this.pin && e.touches.length < 2) { this.ate = true; setTimeout(() => { this.ate = false; }, 400); this.settle(); } };
    S.addEventListener('touchend', let_); S.addEventListener('touchcancel', let_);
    S.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); if (!this.pin) { hide(); this.pin = { t: this.t, d: this.dayAt(at(e) + S.scrollTop), sum: 0 }; this.moving = true; } this.pin.sum -= e.deltaY * 0.012; this.pinch(this.pin.sum, at(e)); clearTimeout(this.wh); this.wh = setTimeout(() => this.settle(), 140); }, { passive: false });
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (this.sheet.classList.contains('on')) this.shut(true); else if (!this.q.hidden) this.closeSearch(); return; }
      if (e.target === this.q) return;
      if (e.key === '+' || e.key === '=') this.scale(clamp(Math.round(this.t) + 1, this.least, 2)); else if (e.key === '-') this.scale(clamp(Math.round(this.t) - 1, this.least, 2));
    });
    this.scales.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && +b.dataset.t !== this.t) this.scale(+b.dataset.t); });
    this.scales.addEventListener('keydown', (e) => { const n = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key], all = [...this.scales.children], i = all.indexOf(e.target); if (n && all[i + n]) { e.preventDefault(); all[i + n].focus(); all[i + n].click(); } });
    this.today.addEventListener('click', () => { if (this.query) this.closeSearch(); if (still()) S.scrollTop = 1e9; else if (Math.round(this.t) === 2 && this.full - S.scrollTop > this.H * 4) { S.scrollTop = this.full - this.H * 2; S.scrollTo({ top: this.full, behavior: 'smooth' }); } else S.scrollTo({ top: this.full, behavior: 'smooth' }); });
    this.find.addEventListener('click', () => (this.q.hidden ? this.openSearch() : this.closeSearch()));
    this.q.addEventListener('input', () => this.search(this.q.value));
    this.q.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.q.blur(); });
    this.ask.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.q.value = b.dataset.q; this.search(b.dataset.q); } });
    this.back.addEventListener('click', () => { if (!this.q.hidden) this.closeSearch(); });
  }
  pinch(by, y) { const p = this.pin; this.t = clamp(p.t + by, this.least, 2); this.lay(); this.scroll.scrollTop = this.y(p.d) - y; p.y = y; this.draw(); }
  settle() { const p = this.pin; this.pin = null; this.held = null; if (!p) return; const by = this.t - p.t, t = Math.abs(by) > 0.18 ? Math.round(p.t) + Math.sign(by) * Math.max(1, Math.round(Math.abs(by))) : p.t; this.to(t, p.d, p.y ?? this.H / 2); }
  /* ---- search ---- */
  openSearch() {
    this.shut(); this.was = this.dayAt(this.scroll.scrollTop + 4); this.q.hidden = false; this.place.classList.add('sr'); this.find.innerHTML = icon('x'); this.find.setAttribute('aria-label', 'Close Find');
    const count = (f) => { const m = new Map(); for (const s of this.every) for (const w of [f(s)].flat()) if (w) m.set(w, (m.get(w) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    const sets = [['Practices', count((s) => !s.src && s.name)], ['Notes and stars', [...count((s) => s.notes && 'With notes'), ...count((s) => s.rating && `${s.rating} star${s.rating > 1 ? 's' : ''}`).sort((a, b) => b[0].localeCompare(a[0]))]], ['Time of day', count((s) => partOf(s.h))], ['Other apps', count((s) => s.src)]];
    this.ask.innerHTML = this.every.length ? sets.filter((x) => x[1].length).map(([h, l]) => `<h2>${h}</h2>${l.map(([w, n]) => `<button data-q="${esc(w)}"><span>${esc(w)}</span><span>${n.toLocaleString('en')}</span></button>`).join('')}`).join('') : '';
    this.ask.hidden = false; this.ask.scrollTop = 0; this.el.classList.add('asking'); this.q.focus();
  }
  search(q) {
    q = q.trim(); this.query = q; this.ask.hidden = !!q; this.el.classList.toggle('asking', !q); this.el.classList.toggle('found', !!q); this.shut();
    const words = q.toLowerCase().replace(/’/g, "'").split(/\s+/).filter(Boolean);
    for (const el of this.pool.values()) el.remove(); this.pool.clear();
    this.take(words.length ? this.every.filter((s) => words.every((w) => (' ' + s.words).includes(' ' + w))) : this.every);
    if (q) this.t = 2; this.lay(); this.scroll.scrollTop = 1e9; this.draw(true);
  }
  closeSearch(quiet) {
    const mid = this.scroll.scrollTop + this.H / 2, s = this.picked ?? this.seen ?? (this.query ? this.list.find((x) => this.yOf(x) >= mid) ?? this.list.at(-1) : null), d = s ? s.day : null; this.seen = null;
    this.q.value = ''; this.q.hidden = true; this.place.classList.remove('sr'); this.find.innerHTML = icon('find'); this.find.setAttribute('aria-label', 'Find'); this.ask.hidden = true; this.el.classList.remove('asking', 'found');
    const had = this.query; this.query = '';
    if (quiet) return;
    if (had) { for (const el of this.pool.values()) el.remove(); this.pool.clear(); this.take(this.every); this.lay(); if (d !== null) this.to(2, Math.round((d - this.first) / DAY), this.H * 0.3, { quick: true }); }
    this.find.focus({ preventScroll: true });
  }
  /* ---- a session ---- */
  /** A day pressed: its one session's page, or its sessions, each with its time. */
  openDay(d) {
    const all = this.of(d); this.day = d;
    if (all.length === 1) return this.open(all[0]);
    this.picked = null;
    this.sheet.setAttribute('aria-label', 'A day');
    this.sheet.innerHTML = `<div class="sh"><h2 tabindex="-1">${this.dayName(all[0].day)}</h2><button class="i x" aria-label="Close">${icon('x')}</button></div><p class="when">${many(all.length)}, ${long(this.sum(d, d + 1).min)}</p><div class="sits">${all.map((s) => `<button class="${s.src ? 'o' : ''}" aria-label="${this.sitSaid(s)}"><time>${clock(s.h)}</time><span><b><span>${esc(s.name)}</span><em>${long(s.len)}</em></b>${s.rating || s.notes ? `<small>${s.rating ? `<i class="st">${STAR.repeat(s.rating)}</i>` : ''}${s.notes ? esc(s.notes) : ''}</small>` : ''}</span></button>`).join('')}</div>`;
    this.sheet.querySelectorAll('.sits button').forEach((b, i) => { b.onclick = () => { this.sheetAt = this.sheet.scrollTop; this.open(all[i]); }; });
    this.raise(this.back_ === d ? this.sheetAt : 0);
    if (this.back_ === d) this.sheet.querySelectorAll('.sits button')[this.backTo]?.focus({ preventScroll: true });
    this.back_ = null;
  }
  open(s) {
    this.picked = s; this.day = s.d; if (this.query) this.seen = s;
    const day = this.dayName(s.day), several = this.n[s.d] > 1;
    this.sheet.setAttribute('aria-label', 'Session');
    const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
    this.sheet.innerHTML = `<div class="sh">${several ? `<button class="i b" aria-label="Back to ${day}">${icon('back')}</button>` : ''}<h2 tabindex="-1">${esc(s.name)}</h2><button class="i x" aria-label="Close">${icon('x')}</button></div><p class="when">${day}, ${clock(s.h)} to ${clock(s.h + s.len / 60)}</p><p class="len">${long(s.len)}</p>` +
      (s.src ? `<p class="from">From ${esc(list([s.src, ...s.also]))}, through Apple Health. Change or delete it there.</p>`
        : `<div class="stars" role="radiogroup" aria-label="How it was">${[1, 2, 3, 4, 5].map((n) => `<button role="radio" aria-label="${n} star${n > 1 ? 's' : ''}" aria-checked="${s.rating === n}" class="${n <= (s.rating ?? 0) ? 'on' : ''}">${STAR}</button>`).join('')}</div><textarea aria-label="Notes" placeholder="Notes" rows="2">${esc(s.notes ?? '')}</textarea><svg class="played" viewBox="0 0 320 24" role="img" aria-label="What was played: a bell, silence, a bell"><path d="M8 12H312"/><circle cx="8" cy="12" r="5"/><circle cx="160" cy="12" r="5"/><circle cx="312" cy="12" r="5"/></svg>${s.also.length ? `<p class="from">Also in ${esc(list(s.also))}.</p>` : ''}<button class="openit">Open ${esc(s.name)} ${icon('go')}</button>`);
    const sh = this.sheet; const bk = sh.querySelector('.sh .b'); if (bk) bk.onclick = () => { this.back_ = s.d; this.backTo = s.i; this.openDay(s.d); };
    sh.querySelectorAll('.stars button').forEach((b, i) => { b.onclick = () => { s.rating = s.rating === i + 1 ? undefined : i + 1; sh.querySelectorAll('.stars button').forEach((c, j) => { c.className = j < (s.rating ?? 0) ? 'on' : ''; c.setAttribute('aria-checked', s.rating === j + 1); }); this.fresh(s); }; });
    const ta = sh.querySelector('textarea'); if (ta) ta.oninput = () => { s.notes = ta.value || undefined; this.fresh(s); };
    this.raise(0);
  }
  /** The sheet up, and its day's row in sight above it. */
  raise(top) {
    const sh = this.sheet; sh.querySelector('.sh .x').onclick = () => this.shut(true);
    sh.classList.add('on'); this.el.classList.add('opened'); sh.scrollTop = top ?? 0; sh.querySelector('h2').focus({ preventScroll: true });
    this.draw(true);
    this.over = this.el.clientWidth < 700 ? Math.max(0, sh.offsetHeight - this.foot.offsetHeight) : 0; this.lay();
    const y = this.tops[this.day] + this.rows_[this.form[this.day]] - this.scroll.scrollTop, room = this.H - this.over;
    if (y > room - 4) this.scroll.scrollTo({ top: this.scroll.scrollTop + y - room + 8, behavior: still() ? 'auto' : 'smooth' });
  }
/** What you wrote or rated, changed: the day's row says it at once. */
  fresh(s) { s.words = wordsOf(s); this.pool.get('d' + s.d)?.remove(); this.pool.delete('d' + s.d); this.draw(true); }
  shut(focus) { const d = this.day, was = this.sheet.classList.contains('on'); this.picked = null; this.day = null; this.sheet.classList.remove('on'); this.el.classList.remove('opened'); if (was && this.tops) { this.over = 0; this.lay(); this.draw(true); if (focus) this.pool.get('d' + d)?.firstChild.focus({ preventScroll: true }); } }
}
