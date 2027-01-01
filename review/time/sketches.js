// The directions tried: each drawn from the same made-up sessions as the page above, as quickly as a sketch should be.
'use strict';
function sketch(cv, how, list, years) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = 2, g = cv.getContext('2d'), c = getComputedStyle(cv), v = (n) => c.getPropertyValue(n).trim();
  cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const ink = v('--ink'), mine = v('--mine'), theirs = v('--theirs'), line = v('--line'), muted = v('--muted');
  g.font = '500 14px "Alegreya Sans"'; g.textBaseline = 'middle'; g.fillStyle = ink;
  const y0 = now.getFullYear(), start = Date.UTC(y0, 0, 1), days = 365, top = 12, h = H - 24;
  const col = (s) => (s.src ? theirs : mine);
  if (how === 'line') {
    const x = 62, one = list.filter((s) => s.day >= start); g.strokeStyle = muted; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    for (let m = 0; m < 12; m++) { const y = top + (h * m) / 12; g.fillStyle = ink; g.fillText(MON[m].slice(0, 3), 14, y); g.fillStyle = muted; g.fillRect(x - 4, y - 0.5, 8, 1); const n = one.filter((s) => new Date(s.day).getUTCMonth() === m).length; if (n) { g.fillStyle = ink; g.fillText(many(n), x + 24, y + h / 24); } }
    for (const s of one) { g.fillStyle = col(s); const y = top + (h * ((s.day - start) / DAY + s.h / 24)) / days; g.beginPath(); g.roundRect(s.src ? x + 8 : x - 5, y - 1, s.src ? 5 : 10, 2, 1); g.fill(); }
  } else if (how === 'calendar') {
    const has = new Map(); for (const s of list) if (!s.src || !has.has(s.day)) has.set(s.day, s);
    const cw = (W - 20) / 3, ch = (H - 30) / 4; g.fillText(String(y0), 12, 14);
    for (let m = 0; m < 12; m++) { const X = 12 + (m % 3) * cw, Y = 34 + Math.floor(m / 3) * ch, f = new Date(Date.UTC(y0, m, 1)).getUTCDay(), n = new Date(Date.UTC(y0, m + 1, 0)).getUTCDate(), u = (cw - 10) / 7; g.fillStyle = muted; g.fillText(MON[m].slice(0, 3), X, Y);
      for (let d = 0; d < n; d++) { const s = has.get(Date.UTC(y0, m, d + 1)), i = f + d; g.fillStyle = s ? col(s) : line; g.beginPath(); g.arc(X + 3 + (i % 7) * u, Y + 15 + Math.floor(i / 7) * u * 1.25, s ? (s.src ? 2.2 : 3) : 1, 0, 7); g.fill(); } }
  } else {
    const n = years, a = y0 - n + 1, gap = (H - 30) / n; const week = new Map(); for (const s of list) { const d = new Date(s.day), y = d.getUTCFullYear(), w = Math.floor((s.day - Date.UTC(y, 0, 1)) / DAY / 7); week.set(y * 100 + w, (week.get(y * 100 + w) ?? 0) + s.len); }
    const hill = v('--hill'), land = v('--land'), all = [...week.values()].sort((a, b) => a - b), mx = Math.max(all[Math.floor(all.length * 0.97)] ?? 0, 60);
    for (let i = 0; i < n; i++) { const y = a + i, base = 30 + gap * (i + 1) - 4; g.beginPath(); g.moveTo(0, base + gap); let px = 0, py = base; const top = (x) => Math.min(x, 1.15); g.lineTo(0, base); for (let w = 0; w < 53; w++) { const x = (W * w) / 52, yy = base - top((week.get(y * 100 + w) ?? 0) / mx) * Math.min(90, gap * 1.7); g.bezierCurveTo(px + W / 104, py, x - W / 104, yy, x, yy); px = x; py = yy; } g.lineTo(W, base + gap + 9); g.lineTo(0, base + gap + 9); g.fillStyle = `color-mix(in srgb, ${land} ${Math.round((100 * (i + 1)) / n)}%, ${hill})`; g.fill(); g.strokeStyle = v('--onland2'); g.lineWidth = 0.75; g.stroke(); }
    g.textAlign = 'left'; for (const i of n > 1 ? [0, n - 1] : [0]) { g.fillStyle = ink; g.fillText(n > 1 ? `${a} to ${y0}` : String(y0), 12, 14); break; }
  }
}
