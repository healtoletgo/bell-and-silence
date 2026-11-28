// Bell & Silence: home, the score editor, the catalog, the property sheet and the player.
// The model is BellScore (src/score.js); the bells are window.Bells (src/app.js). DESIGN.md, v4.
(function () {
  'use strict';
  const K = window.BellScore, C = window.BellCatalog, B = window.Bells, E = window.BellEngine;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const STORE = 'bellsynth.objects.v1';

  // ---------------- glyphs ----------------
  const G = {
    bell: '<path d="M6 17h12M8 17V11a4 4 0 0 1 8 0v6M12 5v2M11 20h2" />',
    bowl: '<path d="M4 11h16a8 7 0 0 1-16 0zM9 20h6M14 6l4-3" />',
    tingsha: '<circle cx="7" cy="14" r="4"/><circle cx="17" cy="14" r="4"/><path d="M7 10C8 5 16 5 17 10" />',
    chime: '<path d="M4 4h16M7 4v12M12 4v9M17 4v14" /><circle cx="12" cy="18" r="2"/>',
    text: '<path d="M7 7c-2 1-3 3-3 6h4v-4H5.5M17 7c-2 1-3 3-3 6h4v-4h-2.5" />',
    image: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5" />',
    sound: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2" />',
    score: '<path d="M8 4c-2 0-2 2-2 4s0 3-2 4c2 1 2 2 2 4s0 4 2 4M12 7h7M12 12h7M12 17h7" />',
    silence: '<path d="M12 4v16" />',
  };
  const glyphSvg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${G[name] || G.score}</svg>`;
  function glyphEl(id, extra) {
    const g = el('span', 'glyph');
    const k = K.kindOf(S, id);
    if (k !== 'bell') g.classList.add('media');
    g.innerHTML = glyphSvg(K.resolve(S, id, 'icon') || k);
    if (extra && extra.mod) g.classList.add('mod');
    return g;
  }

  // ---------------- the store, persistence, undo ----------------
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (_) { saved = null; }
  const S = K.createStore(C.builtins, saved && saved.user ? saved.user : {});
  const st = { view: 'home', root: saved && saved.root && K.get(S, saved.root) ? saved.root : null, sel: null, sheet: false, catalog: false, keeping: false };
  // sheet target: a path in the working tree, or an object edited directly (a kept prototype)
  let undo = [];
  function persist() {
    try {
      K.collect(S, st.root ? [st.root] : []);
      localStorage.setItem(STORE, JSON.stringify({ user: S.user, root: st.root }));
    } catch (_) { B.toast('This browser would not keep your scores.'); }
  }
  const snap = () => JSON.stringify({ user: S.user, seq: S.seq, root: st.root });
  function restoreSnap(j) { const x = JSON.parse(j); S.user = x.user; S.seq = x.seq; st.root = x.root; }
  // every change goes through here: snapshot, change, refuse cycles, keep, redraw
  function mutate(fn, label) {
    const before = snap();
    let out;
    try { out = fn(); } catch (err) { restoreSnap(before); B.toast(err.message); render(); return undefined; }
    if (st.root && K.hasCycle(S, st.root)) { restoreSnap(before); B.toast('That would put a score inside itself.'); render(); return undefined; }
    undo.push(before); if (undo.length > 80) undo.shift();
    persist(); render();
    if (label) toastUndo(label);
    return out;
  }
  function doUndo() { const j = undo.pop(); if (!j) return; restoreSnap(j); persist(); if (st.sel && !validPath(st.sel)) st.sel = null; render(); }
  function toastUndo(msg) {
    const t = $('toast'); t.textContent = msg + ' ';
    const u = el('button', 'quiet', 'Undo'); u.style.color = 'inherit'; u.style.textDecoration = 'underline';
    u.addEventListener('click', () => { doUndo(); t.classList.remove('show'); });
    t.appendChild(u); t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 5000);
  }
  function validPath(path) { try { const id = K.at(S, st.root, path); return !!(id && K.get(S, id)); } catch (_) { return false; } }

  // ---------------- bells as patches ----------------
  const SHAPING = Object.keys(E.DEFAULT_SHAPING);
  function patchOf(id) {
    const bell = clone(K.resolve(S, id, 'bell'));
    bell.name = K.displayName(S, id);
    const shaping = {};
    for (const k of SHAPING) { const v = K.resolve(S, id, k); shaping[k] = v === undefined ? E.DEFAULT_SHAPING[k] : v; }
    const m = K.resolve(S, id, 'mallet');
    return { bell, shaping, mallet: m ? { strengthDb: K.resolve(S, id, 'force'), contactDurationSeconds: m.contactDurationSeconds, shapeExponent: m.shapeExponent } : null };
  }
  // write a patch back as overrides: only what differs from the object's effective value
  function applyPatch(id, p) {
    const cur = patchOf(id);
    const strip = (b) => { const x = clone(b); delete x.name; return JSON.stringify(x); };
    if (strip(p.bell) !== strip(cur.bell)) { const b = clone(p.bell); delete b.name; b.name = cur.bell.name; K.set(S, id, 'bell', b); }
    if (p.bell.name && p.bell.name !== cur.bell.name) K.set(S, id, 'name', p.bell.name);
    for (const k of SHAPING) if (JSON.stringify(p.shaping[k]) !== JSON.stringify(cur.shaping[k])) K.set(S, id, k, p.shaping[k]);
    if (p.mallet && cur.mallet) {
      if (p.mallet.strengthDb !== cur.mallet.strengthDb) K.set(S, id, 'force', p.mallet.strengthDb);
      if (p.mallet.contactDurationSeconds !== cur.mallet.contactDurationSeconds || p.mallet.shapeExponent !== cur.mallet.shapeExponent) K.set(S, id, 'mallet', { contactDurationSeconds: p.mallet.contactDurationSeconds, shapeExponent: p.mallet.shapeExponent });
    }
  }
  function bellFromPatch(p) {
    const id = K.instantiate(S, 'bell');
    const own = S.user[id].own;
    own.bell = clone(p.bell); own.name = p.bell.name; own.icon = C.glyph((p.bell.metadata && p.bell.metadata.family) || '');
    for (const k of SHAPING) if (p.shaping[k] != null) own[k] = p.shaping[k];
    if (p.mallet) { own.force = p.mallet.strengthDb; own.mallet = { contactDurationSeconds: p.mallet.contactDurationSeconds, shapeExponent: p.mallet.shapeExponent }; } else own.mallet = null;
    S.user[id].catalog = true;
    return id;
  }
  // the Workshop's kept bells are the catalog's kept bells: one table
  B.setLibrary({
    list: () => Object.values(S.user).filter((o) => o.catalog && K.kindOf(S, o.id) === 'bell').map((o) => { const p = patchOf(o.id); p.bell.id = o.id; return p; }),
    keep: (p) => { mutate(() => { const id = bellFromPatch(p); if (S.user[p.bell.id] && S.user[p.bell.id].catalog) K.removeFromCatalog(S, p.bell.id); return id; }); return true; },
    remove: (p) => { if (S.user[p.bell.id]) mutate(() => K.removeFromCatalog(S, p.bell.id)); },
  });
  // v3 kept bells move into the catalog once
  if (!saved) {
    try {
      const old = JSON.parse(localStorage.getItem('bellsynth.library.v1') || '[]');
      old.forEach((p) => bellFromPatch(p));
      if (old.length) persist();
    } catch (_) { /* nothing to move */ }
  }

  // ---------------- formatting ----------------
  const clock = (t) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const fmtLen = K.fmtLen, fmtRange = K.fmtRange;
  function parseLen(text) {
    const s = String(text).trim().toLowerCase();
    let m;
    if ((m = s.match(/^(\d+):(\d{1,2})$/))) return Number(m[1]) * 60 + Number(m[2]);
    if ((m = s.match(/^([\d.]+)\s*(s|sec|secs|seconds?)$/))) return Number(m[1]);
    if ((m = s.match(/^([\d.]+)\s*(m|min|mins|minutes?)?$/))) return Number(m[1]) * 60;
    if ((m = s.match(/^([\d.]+)\s*(h|hours?)$/))) return Number(m[1]) * 3600;
    return null;
  }

  // ---------------- home ----------------
  function scoreLenText(id) {
    if (K.isElastic(S, id)) return fmtLen(K.resolve(S, id, 'length'));
    return fmtRange(K.range(S, id));
  }
  function renderHome() {
    const ol = $('practices'); ol.textContent = '';
    const row = (id, cls, open) => {
      const li = el('li', cls), b = el('button');
      b.append(el('span', 'pname', K.displayName(S, id)), el('span', 'plen', scoreLenText(id)));
      b.addEventListener('click', open);
      li.appendChild(b); ol.appendChild(li);
    };
    if (st.root && K.get(S, st.root) && !K.isCatalog(S, st.root) && K.isModified(S, st.root)) row(st.root, 'cont', () => openEditor(st.root));
    const scores = Object.values(S.user).filter((o) => o.catalog && K.kindOf(S, o.id) === 'score').map((o) => o.id)
      .concat(Object.values(S.builtin).filter((o) => o.catalog && K.kindOf(S, o.id) === 'score').map((o) => o.id));
    for (const id of scores) row(id, S.user[id] ? 'kept' : '', () => openEditor(K.instantiate(S, id)));
  }

  // ---------------- editor ----------------
  const landscape = window.matchMedia('(orientation: landscape) and (min-width: 760px)');
  function openEditor(rootId, direct) {
    st.root = rootId; st.direct = !!direct; st.sel = null; st.sheet = false; st.catalog = false; undo = [];
    st.view = 'editor'; persist(); render();
    $('canvas').scrollTo(0, 0);
  }
  function rootLength() { return K.resolve(S, st.root, 'length') || 1200; }
  function render() {
    $('home').hidden = st.view !== 'home';
    $('editor').hidden = st.view !== 'editor';
    if (st.view === 'home') { renderHome(); return; }
    if (!K.get(S, st.root)) { st.view = 'home'; render(); return; }
    renderHeader(); renderNotation(); renderCatalog(); renderSheet();
    $('plus').classList.toggle('open', st.catalog && !st.sheet);
    $('plus').setAttribute('aria-expanded', st.catalog && !st.sheet);
  }
  let lastLayout = null;
  function renderHeader() {
    const L = lastLayout = K.layout(S, st.root, rootLength());
    $('scoreName').textContent = K.displayName(S, st.root) + (st.direct ? ' ·  kept' : '');
    $('scoreName').classList.toggle('sel', !!(st.sel && st.sel.length === 0 && st.sheet));
    const inp = $('lengthIn');
    inp.hidden = $('lengthUnit').hidden = !L.elastic;
    $('lengthFixed').hidden = L.elastic;
    if (L.elastic) { if (document.activeElement !== inp) inp.value = Math.round(rootLength() / 60); }
    else $('lengthFixed').textContent = fmtRange(K.range(S, st.root));
    $('needs').hidden = L.fits;
    if (!L.fits) $('needs').textContent = `needs at least ${fmtLen(Math.ceil(L.required / 60) * 60)}`;
    $('play').disabled = !L.fits || !K.contents(S, st.root).length;
  }

  // the notation: rows along a main axis (down in portrait, across in landscape)
  let drops = [], geom = null;
  function renderNotation() {
    const L = lastLayout, box = $('notation');
    box.textContent = '';
    const land = landscape.matches;
    const rows = [], braces = [];
    drops = [];
    let maxDepth = 0;
    const k = land ? 1.5 : 1;
    const SIZE = { event: 74 * k, silence: 62 * k, fill: 92 * k, empty: 48 * k };
    let main = land ? 60 : 34;
    const walk = (items, scorePath, depth, inRep) => {
      maxDepth = Math.max(maxDepth, depth);
      items.forEach((it, i) => {
        drops.push({ score: scorePath, index: i, main, depth });
        const start = main;
        if (it.kind === 'score') {
          walk(it.children || [], it.path, depth + 1, inRep || it.repeat != null);
          if (!(it.children || []).length) { rows.push({ type: 'empty', it, main, size: SIZE.empty, depth: depth + 1 }); main += SIZE.empty; }
          braces.push({ it, start, end: main, depth, inRep });
        } else {
          const type = it.kind === 'fill' ? 'fill' : it.kind === 'silence' ? 'silence' : 'event';
          rows.push({ type, it, main, size: SIZE[type], depth, inRep });
          main += SIZE[type];
        }
      });
      drops.push({ score: scorePath, index: items.length, main, depth });
    };
    walk(L.item.children || [], [], 0, false);
    const endMain = main;
    main += 40;
    // cross-axis geometry
    const braceW = 16;
    const axis = land ? 120 + braceW * maxDepth : 104 + braceW * maxDepth;
    geom = { land, axis, braceW };
    const P = (m, c) => (land ? { x: m, y: c } : { x: c, y: m });
    const place = (node, m, c, anchor) => {
      const p = P(m, c);
      node.style.left = p.x + 'px'; node.style.top = p.y + 'px';
      node.style.transform = anchor || 'translate(-50%, -50%)';
      box.appendChild(node);
    };
    const width = land ? main : axis + 300, height = land ? axis + 120 : main;
    box.style.width = width + 'px'; box.style.height = height + 'px';
    if (land) { box.style.margin = Math.max(24, ($('canvas').clientHeight - height) / 2 - 40) + 'px auto 0'; } else { box.style.margin = '0 auto'; }

    // ink: the line, broken by fills into three dots; braces
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('class', 'ink');
    svg.setAttribute('width', width); svg.setAttribute('height', height);
    const line = (m1, m2, cls) => {
      const a = P(m1, axis), b = P(m2, axis), l = document.createElementNS(svgNS, 'line');
      l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', b.x); l.setAttribute('y2', b.y);
      l.setAttribute('stroke', cls === 'sel' ? 'var(--sage)' : 'var(--sage)'); l.setAttribute('stroke-width', cls === 'sel' ? 3.5 : 2); l.setAttribute('stroke-linecap', 'round');
      if (cls !== 'sel') l.setAttribute('opacity', '.75');
      svg.appendChild(l);
    };
    const dot = (m, r) => { const p = P(m, axis), c = document.createElementNS(svgNS, 'circle'); c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); c.setAttribute('r', r); c.setAttribute('fill', 'var(--sage)'); svg.appendChild(c); };
    if (!rows.length) {
      line(10, 70);
      const h = el('div', 'empty-hint', 'Tap + to add a bell.'); place(h, 40, axis + 30, land ? 'translate(-50%, 24px)' : 'translate(0, -50%)');
    }
    const first = rows[0], last = rows[rows.length - 1];
    const isSel = (it) => st.sel && st.sheet !== null && st.sel.length === it.path.length && st.sel.every((v, i) => v === it.path[i]);
    let lastStamp = null;
    const stamp = (m, t) => {
      if (t == null || lastStamp === Math.round(t)) return;
      lastStamp = Math.round(t);
      place(el('div', 'stamp', clock(t)), m, land ? axis - 62 - braceW * maxDepth - (maxDepth ? 26 : 0) : 60, land ? 'translate(-50%, -50%)' : 'translate(-100%, -50%)');
    };
    for (const r of rows) {
      const mid = r.main + r.size / 2;
      const sel = isSel(r.it);
      if (r.type === 'event' || r.type === 'empty') {
        // the line begins and ends at the outer events, never beyond them
        const a = r === first ? mid : r.main, z = r === last ? mid : r.main + r.size;
        if (z > a) line(a, z);
        if (r.type === 'empty') { const h = el('div', 'empty-hint', 'empty'); place(h, mid, axis + 20, land ? 'translate(-50%, 18px)' : 'translate(0, -50%)'); continue; }
        if (!r.inRep) stamp(mid, r.it.t);
        const n = el('div', 'nrow' + (sel ? ' sel' : ''));
        n.dataset.path = r.it.path.join('.');
        const mod = K.isModified(S, r.it.id);
        n.appendChild(glyphEl(r.it.id, { mod }));
        const ann = el('span', 'ann');
        const k = r.it.kind;
        if (k === 'text' || k === 'image' || k === 'sound') ann.textContent = r.it.known === false ? fmtRange(r.it.lenRange) : fmtLen(r.it.len);
        const word = mod ? K.displayName(S, r.it.id).split(' · ')[1] : null;
        if (word) ann.appendChild(el('span', 'sub', word));
        if (ann.textContent) { ann.style.marginLeft = land ? '0' : '16px'; n.appendChild(ann); }
        if (land) { n.style.flexDirection = 'column'; n.style.gap = '8px'; }
        n.title = K.displayName(S, r.it.id);
        place(n, mid, axis, land ? 'translate(-50%, -23px)' : 'translate(-23px, -50%)');
      } else if (r.type === 'silence') {
        line(r.main, r.main + r.size, sel ? 'sel' : '');
        const n = el('div', 'nrow' + (sel ? ' sel' : ''));
        n.dataset.path = r.it.path.join('.');
        const ann = el('span', 'ann', fmtRange(r.it.lenRange));
        if (K.isModified(S, r.it.id) && K.changedKeys(S, r.it.id).some((x) => x !== 'length')) ann.appendChild(el('span', 'sub', '·'));
        n.appendChild(ann);
        n.style.padding = land ? '18px 10px 4px' : '10px 10px 10px 34px';
        n.title = K.displayName(S, r.it.id);
        place(n, mid, axis, land ? 'translate(-50%, 0)' : 'translate(-10px, -50%)');
        n.style[land ? 'width' : 'height'] = r.size + 'px';
      } else if (r.type === 'fill') {
        line(r.main, r.main + 22, sel ? 'sel' : ''); line(r.main + r.size - 22, r.main + r.size, sel ? 'sel' : '');
        dot(mid - 16, sel ? 3.6 : 2.8); dot(mid, sel ? 3.6 : 2.8); dot(mid + 16, sel ? 3.6 : 2.8);
        if (!r.inRep) stamp(r.main + 6, r.it.t);
        const n = el('div', 'nrow' + (sel ? ' sel' : ''));
        n.dataset.path = r.it.path.join('.');
        const ann = el('span', 'ann', r.it.known !== false && r.it.len != null ? fmtLen(r.it.len) : '');
        n.appendChild(ann);
        n.style.padding = land ? '20px 10px 4px' : '10px 10px 10px 34px';
        n.style[land ? 'width' : 'height'] = r.size + 'px';
        n.title = K.displayName(S, r.it.id);
        place(n, mid, axis, land ? 'translate(-50%, 0)' : 'translate(-10px, -50%)');
      }
    }
    if (rows.length && last.type !== 'event') {
      const total = L.item.len;
      if (L.item.known !== false && total != null) stamp(endMain, total);
    }
    // braces: drawn beside the line, with the repeat count beside them
    for (const b of braces) {
      const off = braceW * (maxDepth - b.depth) + 22;
      const c = land ? axis - off - 6 : axis - off;
      const m1 = b.start + 8, m2 = b.end - 8, mm = (m1 + m2) / 2;
      const sel = isSel(b.it);
      const path = document.createElementNS(svgNS, 'path');
      const lip = 7;
      let d;
      if (land) d = `M${m1} ${c + lip} Q${m1} ${c} ${m1 + 10} ${c} L${mm - 8} ${c} Q${mm} ${c} ${mm} ${c - lip} Q${mm} ${c} ${mm + 8} ${c} L${m2 - 10} ${c} Q${m2} ${c} ${m2} ${c + lip}`;
      else d = `M${c + lip} ${m1} Q${c} ${m1} ${c} ${m1 + 10} L${c} ${mm - 8} Q${c} ${mm} ${c - lip} ${mm} Q${c} ${mm} ${c} ${mm + 8} L${c} ${m2 - 10} Q${c} ${m2} ${c + lip} ${m2}`;
      path.setAttribute('d', d); path.setAttribute('fill', 'none');
      path.setAttribute('stroke', sel ? 'var(--sage)' : 'var(--muted)'); path.setAttribute('stroke-width', sel ? 2.4 : 1.3); path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
      // the brace is the score's handle: a wide invisible target along it
      const hit = el('div', 'bracehit'); hit.dataset.path = b.it.path.join('.');
      hit.title = K.displayName(S, b.it.id);
      if (land) { hit.style.left = m1 + 'px'; hit.style.top = (c - 12) + 'px'; hit.style.width = (m2 - m1) + 'px'; hit.style.height = '26px'; }
      else { hit.style.left = (c - 14) + 'px'; hit.style.top = m1 + 'px'; hit.style.width = '22px'; hit.style.height = (m2 - m1) + 'px'; }
      box.appendChild(hit);
      const rep = K.repeatOf(S, b.it.id);
      if (rep != null || !b.inRep) {
        const label = rep == null ? (K.isModified(S, b.it.id) ? '·' : '') : rep === Infinity ? (b.it.iterations ? b.it.iterations + '×' : '…×') : rep + '×';
        if (!b.inRep && b.it.t != null) { lastStamp = null; stamp(b.start + 8, b.it.t); }
        if (label) {
          const lb = el('div', 'replabel', label); lb.dataset.path = b.it.path.join('.');
          lb.title = rep === Infinity ? 'As many times as fit' : rep != null ? `Up to ${rep} times` : K.displayName(S, b.it.id);
          place(lb, mm, land ? c - 12 : c - 10, land ? 'translate(-50%, -100%)' : 'translate(-100%, -50%)');
        }
      }
    }
    box.prepend(svg);
  }

  // ---------------- selection, sheet, catalog ----------------
  const pathOf = (node) => (node.dataset.path === '' ? [] : node.dataset.path.split('.').map(Number));
  function select(path) { st.sel = path; st.sheet = true; st.keeping = false; render(); }
  function clearSel() { st.sel = null; st.sheet = false; st.keeping = false; render(); }
  const selId = () => (st.sel ? K.at(S, st.root, st.sel) : null);

  function catalogIds() {
    const order = ['bell', 'silence', 'score', 'text', 'image', 'sound'];
    const all = Object.values(S.builtin).concat(Object.values(S.user)).filter((o) => o.catalog);
    const out = [];
    for (const k of order) {
      const ids = all.filter((o) => K.kindOf(S, o.id) === k).map((o) => o.id);
      ids.sort((a, b) => (S.user[a] ? 1 : 0) - (S.user[b] ? 1 : 0));
      if (ids.length) out.push(ids);
    }
    return out;
  }
  function renderCatalog() {
    $('catalog').hidden = !(st.catalog && !st.sheet);
    if ($('catalog').hidden) return;
    const strip = $('strip'); strip.textContent = '';
    catalogIds().forEach((group, gi) => {
      if (gi) strip.appendChild(el('span', 'sep'));
      for (const id of group) {
        const c = el('button', 'card' + (S.user[id] ? ' kept' : ''));
        c.dataset.proto = id;
        c.appendChild(glyphEl(id));
        c.appendChild(el('span', null, K.displayName(S, id)));
        c.title = 'Tap to add; drag to place';
        strip.appendChild(c);
      }
    });
  }
  // where a tap adds: into the selected score, else the whole score; before its last bell, else at its end
  function defaultInsert() {
    let scorePath = [];
    if (st.sel && st.sel.length && K.kindOf(S, selId()) === 'score') scorePath = st.sel;
    const list = K.contents(S, K.at(S, st.root, scorePath));
    const last = list[list.length - 1];
    const index = last && K.kindOf(S, last) === 'bell' ? list.length - 1 : list.length;
    return { scorePath, index };
  }
  function addFromCatalog(protoId, scorePath, index) {
    const where = scorePath ? { scorePath, index } : defaultInsert();
    mutate(() => K.insert(S, st.root, where.scorePath, where.index, protoId));
  }

  // the property sheet: Based on, Name, the kind's properties, actions
  function renderSheet() {
    const sh = $('sheet');
    sh.hidden = !st.sheet || !st.sel;
    if (sh.hidden) return;
    const id = selId();
    if (!id || !K.get(S, id)) { st.sel = null; st.sheet = false; sh.hidden = true; return; }
    const kind = K.kindOf(S, id), isRoot = st.sel.length === 0;
    const scroll = sh.scrollTop;
    sh.textContent = '';
    const head = el('div', 'shead');
    head.appendChild(glyphEl(id));
    head.appendChild(el('h3', null, K.displayName(S, id)));
    const x = el('button', 'iconbtn', '×'); x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => { st.sheet = false; render(); });
    head.appendChild(x);
    sh.appendChild(head);
    // every edit reaches the object through its path, so shared objects are never written
    const edit = (fn, label) => mutate(() => fn(K.reach(S, st.root, st.sel)), label);
    const own = () => K.get(S, id).own;
    const prop = (label, key, body, value) => {
      const d = el('div', 'prop'), h = el('div', 'ph');
      h.appendChild(el('span', 'pl', label));
      const keys = [].concat(key || []);
      if (keys.some((k) => Object.prototype.hasOwnProperty.call(own(), k))) {
        h.appendChild(el('span', 'mark', '•'));
        const r = el('button', 'quiet restore', 'Restore'); r.title = 'Use the value it is based on';
        r.addEventListener('click', () => edit((oid) => keys.forEach((k) => K.restore(S, oid, k))));
        if (value != null) h.appendChild(el('span', 'val', value));
        h.appendChild(r);
      } else if (value != null) h.appendChild(el('span', 'val', value));
      d.appendChild(h); if (body) d.appendChild(body); sh.appendChild(d);
      return d;
    };
    // 1. Based on
    {
      const sel = el('select');
      const base = K.basedOn(S, id);
      const ids = catalogIds().flat().filter((c) => K.kindOf(S, c) === kind && c !== id);
      if (!base) { const o = el('option', null, '—'); o.value = ''; o.selected = true; sel.appendChild(o); }
      for (const c of ids) { const o = el('option', null, K.displayName(S, c)); o.value = c; if (c === base) o.selected = true; sel.appendChild(o); }
      sel.addEventListener('change', () => { if (sel.value) edit((oid) => K.rebase(S, oid, sel.value), 'Now based on ' + K.displayName(S, sel.value) + '.'); });
      const d = prop('Based on', null, sel);
      if (base && S.user[base]) {
        const links = el('div', 'links');
        const open = el('button', 'quiet', 'Open ' + K.displayName(S, base));
        open.title = 'Change the kept one itself; everything based on it changes too';
        open.addEventListener('click', () => openEditor(base, true));
        if (kind !== 'score') open.hidden = true;
        const rm = el('button', 'quiet', 'Remove from catalog');
        rm.addEventListener('click', () => mutate(() => K.removeFromCatalog(S, base), 'Removed ' + K.displayName(S, base) + ' from the catalog.'));
        links.append(open, rm); d.appendChild(links);
      }
    }
    // 2. Name
    {
      const inp = el('input'); inp.type = 'text';
      inp.value = own().name || '';
      const o = K.get(S, id);
      inp.placeholder = (() => { const n = o.own.name; delete o.own.name; const d = K.displayName(S, id); if (n) o.own.name = n; return d; })();
      inp.addEventListener('change', () => edit((oid) => { const v = inp.value.trim(); if (v) K.set(S, oid, 'name', v); else K.restore(S, oid, 'name'); }));
      prop('Name', 'name', inp);
    }
    // 3. properties by kind
    if (kind === 'bell') bellProps(id, prop, edit);
    if (kind === 'silence') silenceProps(id, prop, edit);
    if (kind === 'text') { textProps(id, prop, edit); lengthProp(id, prop, edit); }
    if (kind === 'image') { imageProps(id, prop, edit); lengthProp(id, prop, edit); }
    if (kind === 'sound') soundProps(id, prop, edit);
    if (kind === 'score') scoreProps(id, prop, edit, isRoot);
    // 4. actions
    const acts = el('div', 'actions2');
    const act = (label, fn, cls) => { const b = el('button', 'quiet' + (cls ? ' ' + cls : ''), label); b.addEventListener('click', fn); acts.appendChild(b); return b; };
    act('Play', () => playObject(id, st.sel));
    if (kind === 'bell') act('Shape in the Workshop', () => {
      const path = st.sel.slice();
      B.workshop(patchOf(id), (p) => mutate(() => applyPatch(K.reach(S, st.root, path), p)));
    });
    if (!isRoot) {
      act('Duplicate', () => mutate(() => {
        const parent = st.sel.slice(0, -1), i = st.sel[st.sel.length - 1];
        const pid = K.reach(S, st.root, parent);
        const list = K.localize(S, pid).slice();
        list.splice(i + 1, 0, K.duplicate(S, list[i]));
        K.set(S, pid, 'contents', list);
      }, 'Duplicated.'));
      act('Delete', () => { const p = st.sel; st.sel = null; st.sheet = false; mutate(() => K.remove(S, st.root, p), 'Deleted.'); }, 'danger');
    }
    act('Keep', () => { st.keeping = !st.keeping; render(); });
    sh.appendChild(acts);
    if (st.keeping) {
      const f = el('form', 'keepform'), inp = el('input'), ok = el('button', 'quiet', 'Keep');
      inp.value = K.displayName(S, id); inp.setAttribute('aria-label', 'Name to keep it as');
      f.append(inp, ok);
      f.addEventListener('submit', (e) => { e.preventDefault(); keepSelected(inp.value.trim() || K.displayName(S, id)); });
      sh.appendChild(f);
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    }
    sh.scrollTop = scroll;
  }
  // Keep: the object becomes a catalog prototype; its place in the score gets a fresh instance of it
  function keepSelected(name) {
    const path = st.sel.slice();
    mutate(() => {
      const id = K.reach(S, st.root, path);
      K.set(S, id, 'name', name);
      S.user[id].catalog = true;
      if (!path.length) { st.root = K.instantiate(S, id); st.direct = false; return; }
      const pid = K.reach(S, st.root, path.slice(0, -1));
      const list = K.localize(S, pid).slice();
      list[path[path.length - 1]] = K.instantiate(S, id);
      K.set(S, pid, 'contents', list);
    });
    st.keeping = false; B.toast('Kept ' + name + '. It is in the catalog now.'); render();
  }

  // ---- property editors ----
  function seg(options, current, onPick) {
    const d = el('div', 'seg');
    for (const [label, value, disabled] of options) {
      const b = el('button', null, label); b.type = 'button';
      b.setAttribute('aria-pressed', value === current);
      b.disabled = !!disabled;
      b.addEventListener('click', () => onPick(value));
      d.appendChild(b);
    }
    return d;
  }
  function timeInput(seconds, onSet, label) {
    const i = el('input'); i.type = 'text'; i.value = fmtLen(seconds); i.setAttribute('aria-label', label || 'Length');
    i.addEventListener('change', () => { const v = parseLen(i.value); if (v == null || v < 0) { i.value = fmtLen(seconds); B.toast('Try "5 min", "30 s" or "2:30".'); return; } onSet(v); });
    return i;
  }
  function slider(min, max, step, value, onInput, onChange) {
    const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = value;
    r.addEventListener('input', () => onInput(Number(r.value)));
    r.addEventListener('change', () => onChange(Number(r.value)));
    return r;
  }
  function bellProps(id, prop, edit) {
    const m = K.resolve(S, id, 'mallet');
    if (m) {
      const f = K.resolve(S, id, 'force');
      const row = prop('Force', 'force', null, B.dynamic(f));
      const val = row.querySelector('.val');
      row.appendChild(slider(-30, 6, 0.5, f, (v) => { if (val) val.textContent = B.dynamic(v); }, (v) => edit((oid) => K.set(S, oid, 'force', v))));
      const near = B.malletName(m.contactDurationSeconds);
      const opts = Object.values(B.MALLETS).sort((a, b) => b.contactDurationSeconds - a.contactDurationSeconds).map((x) => [x.label.toLowerCase(), x.label.toLowerCase()]);
      prop('Mallet', 'mallet', seg(opts, near, (v) => {
        const x = Object.values(B.MALLETS).find((y) => y.label.toLowerCase() === v);
        edit((oid) => K.set(S, oid, 'mallet', { contactDurationSeconds: x.contactDurationSeconds, shapeExponent: x.shapeExponent }));
      }));
    }
    const bell = K.resolve(S, id, 'bell');
    if (bell) {
      const meas = B.measure(bell);
      const pitch = K.resolve(S, id, 'pitch') || meas.anchor;
      const st2 = 12 * Math.log2(pitch / meas.anchor);
      const row = prop('Pitch', 'pitch', null, B.noteName(pitch));
      const val = row.querySelector('.val');
      row.appendChild(slider(-12, 12, 0.1, st2, (v) => { if (val) val.textContent = B.noteName(meas.anchor * Math.pow(2, v / 12)); }, (v) => edit((oid) => K.set(S, oid, 'pitch', meas.anchor * Math.pow(2, v / 12)))));
      const ring = K.resolve(S, id, 'ring') || meas.ring;
      const toX = (s) => 1000 * Math.log(s / 1) / Math.log(180), fromX = (x) => Math.pow(180, x / 1000);
      const rr = prop('Ring', 'ring', null, 'rings ' + B.fmtS(ring));
      const rv = rr.querySelector('.val');
      rr.appendChild(slider(0, 1000, 1, toX(ring), (x) => { if (rv) rv.textContent = 'rings ' + B.fmtS(fromX(x)); }, (x) => edit((oid) => K.set(S, oid, 'ring', fromX(x)))));
    }
    const note = el('p', 'hint'); note.style.margin = '10px 0 0';
    note.textContent = 'Brightness, shimmer, the room and the bell’s partials are in the Workshop.';
    sh().appendChild(note);
  }
  const sh = () => $('sheet');
  function silenceProps(id, prop, edit) {
    const L = K.resolve(S, id, 'length');
    const mode = L === 'fill' ? 'fill' : L.min === L.max ? 'exact' : 'between';
    const body = el('div');
    body.appendChild(seg([['Exactly', 'exact'], ['Between', 'between'], ['Fill the time', 'fill']], mode, (v) => {
      if (v === mode) return;
      const cur = L === 'fill' ? { min: 300, max: 300 } : L;
      edit((oid) => K.set(S, oid, 'length', v === 'fill' ? 'fill' : v === 'exact' ? { min: cur.min, max: cur.min } : { min: cur.min, max: Math.max(cur.max, cur.min * 2.5) }));
    }));
    const row = el('div', 'inline');
    if (mode === 'exact') row.appendChild(timeInput(L.min, (v) => edit((oid) => K.set(S, oid, 'length', { min: v, max: v }))));
    if (mode === 'between') {
      row.appendChild(timeInput(L.min, (v) => edit((oid) => K.set(S, oid, 'length', { min: v, max: Math.max(v, L.max) })), 'Shortest'));
      row.appendChild(el('span', null, 'to'));
      row.appendChild(timeInput(L.max, (v) => edit((oid) => K.set(S, oid, 'length', { min: Math.min(v, L.min), max: v })), 'Longest'));
      row.appendChild(el('span', 'hint', 'chosen by chance each time'));
    }
    if (mode === 'fill') row.appendChild(el('span', 'hint', 'takes whatever time is left'));
    body.appendChild(row);
    prop('Length', 'length', body);
  }
  function lengthProp(id, prop, edit) {
    const L = Number(K.resolve(S, id, 'length')) || 0;
    const row = el('div', 'inline');
    row.appendChild(timeInput(L, (v) => edit((oid) => K.set(S, oid, 'length', v))));
    prop('Length', 'length', row);
  }
  function textProps(id, prop, edit) {
    const t = el('textarea');
    t.value = (K.resolve(S, id, 'texts') || []).join('\n');
    t.setAttribute('aria-label', 'Texts, one per line');
    t.addEventListener('change', () => edit((oid) => K.set(S, oid, 'texts', t.value.split('\n').map((x) => x.trim()).filter(Boolean))));
    const d = prop('Texts', 'texts', t);
    const n = (K.resolve(S, id, 'texts') || []).length;
    d.appendChild(el('p', 'hint', n > 1 ? `One of these ${n} is chosen each time. One per line.` : 'One per line. With several, one is chosen each time.'));
  }
  function imageProps(id, prop, edit) {
    const list = K.resolve(S, id, 'images') || [];
    const body = el('div');
    const th = el('div', 'thumbs');
    list.forEach((entry, i) => {
      const f = el('figure'), img = el('img'); img.alt = '';
      assetUrl(entry).then((u) => { img.src = u; });
      const x = el('button', null, '×'); x.setAttribute('aria-label', 'Remove this image');
      x.addEventListener('click', () => edit((oid) => K.set(S, oid, 'images', list.filter((_, j) => j !== i))));
      f.append(img, x); th.appendChild(f);
    });
    body.appendChild(th);
    const add = fileButton('Add images', 'image/*', true, async (files) => {
      const entries = [];
      for (const file of files) entries.push(await imageEntry(file));
      edit((oid) => K.set(S, oid, 'images', list.concat(entries)));
    });
    body.appendChild(add);
    const d = prop('Images', 'images', body);
    if (list.length > 1) d.appendChild(el('p', 'hint', `One of these ${list.length} is chosen each time.`));
  }
  function soundProps(id, prop, edit) {
    const list = K.resolve(S, id, 'sounds') || [];
    const body = el('div'), ul = el('ul', 'files');
    list.forEach((s, i) => {
      const li = el('li'); li.appendChild(el('span', null, s.name)); li.appendChild(el('span', 'hint', fmtLen(s.length)));
      const x = el('button', null, '×'); x.setAttribute('aria-label', 'Remove ' + s.name);
      x.addEventListener('click', () => edit((oid) => K.set(S, oid, 'sounds', list.filter((_, j) => j !== i))));
      li.appendChild(x); ul.appendChild(li);
    });
    if (!list.length) ul.appendChild(el('li', 'hint', 'No sounds yet. Add a recording from this device.'));
    body.appendChild(ul);
    body.appendChild(fileButton('Add sounds', 'audio/*', true, async (files) => {
      const entries = [];
      for (const file of files) { try { entries.push(await soundEntry(file)); } catch (_) { B.toast('Could not read ' + file.name + '.'); } }
      if (entries.length) edit((oid) => K.set(S, oid, 'sounds', list.concat(entries)));
    }));
    prop('Sounds', 'sounds', body);
  }
  function scoreProps(id, prop, edit, isRoot) {
    const rep = K.repeatOf(S, id);
    const body = el('div');
    body.appendChild(seg([['Once', 'once'], ['Up to…', 'upto'], ['As many as fit', 'all']], rep == null ? 'once' : rep === Infinity ? 'all' : 'upto', (v) => {
      edit((oid) => K.set(S, oid, 'repeat', v === 'once' ? null : v === 'all' ? Infinity : (rep && rep !== Infinity ? rep : 4)));
    }));
    if (rep != null && rep !== Infinity) {
      const row = el('div', 'inline'), n = el('input'); n.type = 'number'; n.min = 1; n.max = 999; n.value = rep;
      n.addEventListener('change', () => { const v = Math.max(1, Math.round(Number(n.value) || 1)); edit((oid) => K.set(S, oid, 'repeat', v)); });
      row.append(el('span', null, 'up to'), n, el('span', null, 'times, as time allows'));
      body.appendChild(row);
    }
    if (rep === Infinity) body.appendChild(el('p', 'hint', 'As many whole times as the time allows.'));
    prop('Repeat', 'repeat', body);
    if (!isRoot && K.isElastic(S, id)) {
      const row = el('div', 'inline');
      row.appendChild(timeInput(K.resolve(S, id, 'length'), (v) => edit((oid) => K.set(S, oid, 'length', v))));
      row.appendChild(el('span', 'hint', 'when played on its own'));
      prop('Length', 'length', row);
    }
    const n = K.contents(S, id).length;
    sh().appendChild(el('p', 'hint', n ? `${n} inside. Tap one to change it; drag to move.` : 'Empty. Close this, then tap + to add inside.'));
  }
  function fileButton(label, accept, multiple, onFiles) {
    const lab = el('label', 'quiet', label); lab.style.display = 'inline-block'; lab.style.marginTop = '8px';
    const inp = el('input'); inp.type = 'file'; inp.accept = accept; inp.multiple = multiple; inp.hidden = true;
    inp.addEventListener('change', () => { const f = [...inp.files]; inp.value = ''; if (f.length) onFiles(f); });
    lab.appendChild(inp);
    return lab;
  }

  // ---------------- media files: IndexedDB ----------------
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('bellsynth-assets', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function putAsset(blob) {
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const d = await db();
    await new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); });
    return id;
  }
  const urls = new Map();
  async function assetUrl(entry) {
    if (typeof entry === 'string') return entry;
    if (urls.has(entry.asset)) return urls.get(entry.asset);
    const d = await db();
    const blob = await new Promise((res) => { const r = d.transaction('files').objectStore('files').get(entry.asset); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
    if (!blob) return '';
    const u = URL.createObjectURL(blob); urls.set(entry.asset, u); return u;
  }
  async function imageEntry(file) {
    // keep images modest: at most 1600 px on the long side
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const blob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.88));
    return { asset: await putAsset(blob), name: file.name };
  }
  async function soundEntry(file) {
    const ctx = B.audio();
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    return { asset: await putAsset(file), name: file.name, length: buf.duration };
  }

  // ---------------- drag and drop ----------------
  let drag = null;
  function startDrag(source, ev, glyphNode) {
    const ghost = (glyphNode || el('span', 'glyph')).cloneNode(true);
    ghost.classList.add('ghost'); document.body.appendChild(ghost);
    drag = { source, ghost, drop: null, overTrash: false };
    if (source.path) $('trash').hidden = false;
    moveDrag(ev);
  }
  function moveDrag(ev) {
    drag.ghost.style.left = ev.clientX + 'px'; drag.ghost.style.top = ev.clientY + 'px';
    const tr = $('trash').getBoundingClientRect();
    drag.overTrash = !!drag.source.path && ev.clientX >= tr.left - 10 && ev.clientX <= tr.right + 10 && ev.clientY >= tr.top - 10 && ev.clientY <= tr.bottom + 10;
    $('trash').classList.toggle('over', drag.overTrash);
    const box = $('notation').getBoundingClientRect();
    const mainP = geom.land ? ev.clientX - box.left : ev.clientY - box.top;
    const crossP = geom.land ? ev.clientY - box.top : ev.clientX - box.left;
    const inside = ev.clientX >= box.left - 40 && ev.clientX <= box.right + 40 && ev.clientY >= box.top - 40 && ev.clientY <= box.bottom + 40;
    let best = null;
    if (inside && !drag.overTrash && drops.length) {
      let bd = Infinity;
      for (const d of drops) bd = Math.min(bd, Math.abs(d.main - mainP));
      const near = drops.filter((d) => Math.abs(d.main - mainP) <= bd + 14);
      // beside the braces means inside; beyond the line means outside
      const deep = geom.land ? crossP > geom.axis + 20 : crossP < geom.axis - 12;
      best = near.reduce((a, d) => (!a ? d : deep ? (d.depth > a.depth ? d : a) : (d.depth < a.depth ? d : a)), null);
      if (drag.source.path && best) {
        const sp = drag.source.path;
        const into = best.score.length >= sp.length && sp.every((v, i) => best.score[i] === v);
        if (into) best = null;
      }
    }
    drag.drop = best;
    let mark = $('notation').querySelector('.dropmark');
    if (best) {
      if (!mark) { mark = el('div', 'dropmark'); $('notation').appendChild(mark); }
      const len = 70 + 0, c = geom.axis;
      if (geom.land) { mark.style.left = (best.main - 2) + 'px'; mark.style.top = (c - len / 2) + 'px'; mark.style.width = '4px'; mark.style.height = len + 'px'; }
      else { mark.style.top = (best.main - 2) + 'px'; mark.style.left = (c - len / 2 - best.depth * 8) + 'px'; mark.style.height = '4px'; mark.style.width = len + 'px'; }
    } else if (mark) mark.remove();
  }
  function endDrag() {
    const d = drag; drag = null;
    d.ghost.remove(); $('trash').hidden = true; $('trash').classList.remove('over');
    const mark = $('notation').querySelector('.dropmark'); if (mark) mark.remove();
    if (d.overTrash && d.source.path) { st.sel = null; st.sheet = false; mutate(() => K.remove(S, st.root, d.source.path), 'Removed.'); return; }
    if (!d.drop) return;
    if (d.source.proto) addFromCatalog(d.source.proto, d.drop.score, d.drop.index);
    else {
      const sel = st.sel && st.sel.join('.') === d.source.path.join('.');
      const np = mutate(() => K.move(S, st.root, d.source.path, d.drop.score, d.drop.index));
      if (np && sel) { st.sel = np; render(); }
    }
  }
  // one pointer protocol for score items and catalog cards: tap selects or adds; moving drags
  function bindPointer(container, sourceOf, onTap) {
    container.addEventListener('pointerdown', (ev) => {
      const t = sourceOf(ev.target); if (!t) return;
      if (ev.button !== 0) return;
      const x0 = ev.clientX, y0 = ev.clientY, node = t.node;
      let dragging = false;
      const strip = container === $('strip');
      const move = (e) => {
        if (!dragging) {
          const dx = e.clientX - x0, dy = e.clientY - y0;
          if (Math.hypot(dx, dy) < 7) return;
          // in the catalog strip, moving along it scrolls; moving out of it drags
          if (strip && e.pointerType !== 'mouse') {
            const along = landscape.matches ? Math.abs(dy) : Math.abs(dx), across = landscape.matches ? Math.abs(dx) : Math.abs(dy);
            if (along > across) { cleanup(); return; }
          }
          dragging = true;
          try { node.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
          startDrag(t.source, e, node.querySelector('.glyph') || node);
        }
        moveDrag(e); e.preventDefault();
      };
      const up = (e) => { cleanup(); if (dragging) endDrag(); else if (e.type === 'pointerup') onTap(t); };
      const cleanup = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  }

  // ---------------- playing ----------------
  const rand = { draw: (id, r) => r.min + Math.random() * (r.max - r.min), pick: (id, n) => Math.floor(Math.random() * n) };
  function playObject(id, path) {
    const kind = K.kindOf(S, id);
    if (kind === 'bell') { B.openPlayer(patchOf(id), null); return; }
    const len = kind === 'score' ? (path && path.length === 0 ? rootLength() : K.resolve(S, id, 'length')) : 0;
    startPlayer(id, len);
  }
  let player = null;
  async function startPlayer(id, len) {
    const L = K.layout(S, id, len, rand);
    if (!L.fits) { B.toast(`This needs at least ${fmtLen(L.required)}.`); return; }
    const ctx = B.audio();
    stopPlayer(true);
    const p = player = { id, L, timers: [], sources: [], scheduled: new Set(), t0: 0, showTime: player ? player.showTime : true, peak: 1e-9, glow: 0, ripples: [] };
    $('player').hidden = false; document.body.style.overflow = 'hidden';
    $('pName').textContent = K.displayName(S, id);
    $('pTime').textContent = 'preparing';
    // snapshot the bells now: edits made while it plays never reach it
    const patches = new Map();
    for (const ev of L.events) if (ev.kind === 'bell' && !patches.has(ev.id)) patches.set(ev.id, patchOf(ev.id));
    p.patches = patches;
    try { await Promise.all([...patches.values()].map((x) => B.prepare(x))); } catch (err) { B.toast('A bell could not be prepared: ' + err.message); }
    if (player !== p) return;
    p.t0 = ctx.currentTime + 0.35;
    p.tick = setInterval(() => scheduleAhead(p), 250);
    scheduleAhead(p);
    requestAnimationFrame(drawPlayer);
  }
  function scheduleAhead(p) {
    const ctx = B.audio(), now = ctx.currentTime - p.t0;
    p.L.events.forEach((ev, i) => {
      if (p.scheduled.has(i) || ev.t > now + 2) return;
      p.scheduled.add(i);
      const when = p.t0 + ev.t;
      if (ev.kind === 'bell') {
        B.strikeAt(p.patches.get(ev.id), when);
        p.timers.push(setTimeout(() => { p.peak = 1e-9; p.ripples.push(performance.now()); }, Math.max(0, (when - ctx.currentTime) * 1000)));
      } else if (ev.kind === 'text' || ev.kind === 'image') {
        p.timers.push(setTimeout(() => showMedia(p, ev), Math.max(0, (when - ctx.currentTime) * 1000)));
      } else if (ev.kind === 'sound' && ev.choice) {
        assetUrl(ev.choice).then((u) => fetch(u)).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)).then((buf) => {
          if (player !== p) return;
          const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(Math.max(ctx.currentTime, when));
          p.sources.push(s);
        }).catch(() => {});
      }
    });
  }
  function showMedia(p, ev) {
    if (player !== p) return;
    const m = $('pMedia'); m.textContent = '';
    if (ev.kind === 'text') m.appendChild(el('p', null, ev.choice || ''));
    else if (ev.choice) { const img = el('img'); img.alt = ''; assetUrl(ev.choice).then((u) => { img.src = u; }); m.appendChild(img); }
    m.classList.add('show');
    clearTimeout(p.hideT);
    p.hideT = setTimeout(() => { if (player === p) m.classList.remove('show'); }, Math.max(1, ev.len) * 1000);
  }
  // the player: a sky, three hills, and the sun crossing its arc over the practice.
  // A bell sends sound arcs up from the sun, and the sun's halo follows the real output level.
  function drawPlayer(nowMs) {
    const p = player; if (!p || $('player').hidden) return;
    const cv = $('pRing'), dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const t = p.t0 ? Math.max(0, B.now() - p.t0) : 0, total = p.L.length || 0;
    const u = total > 0 ? Math.min(1, t / total) : 0;
    const lvl = B.level(); p.peak = Math.max(p.peak, lvl);
    const target = lvl > 1e-7 ? Math.min(1, Math.max(0, (E.linToDb(lvl / p.peak) + 60) / 60)) : 0;
    p.glow += (target - p.glow) * 0.2;
    // the sun's path: a shallow arc from the left horizon to the right
    const horizon = H * 0.7, cx = W / 2, rx = Math.min(W * 0.42, 520), ry = Math.min(H * 0.42, 340);
    const ang = Math.PI * (1 - u);
    const sx = cx + rx * Math.cos(ang), sy = horizon - ry * Math.sin(ang) * 0.92 - 6;
    const r = Math.max(12, Math.min(W, H) * 0.028);
    g.setLineDash([2, 7]); g.strokeStyle = css('--muted'); g.globalAlpha = 0.35; g.lineWidth = 1;
    g.beginPath(); g.ellipse(cx, horizon - 6, rx, ry * 0.92, 0, Math.PI, 2 * Math.PI); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    // halo with the sound
    if (p.glow > 0.003) {
      const gr = g.createRadialGradient(sx, sy, r, sx, sy, r * 9);
      gr.addColorStop(0, css('--gilded')); gr.addColorStop(1, 'transparent');
      g.globalAlpha = 0.35 * p.glow * p.glow; g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, r * 9, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    // sound arcs rising from the sun after each strike
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    p.ripples = p.ripples.filter((r0) => nowMs - r0 < 4200);
    if (!still) for (const r0 of p.ripples) {
      const k = (nowMs - r0) / 4200;
      g.strokeStyle = css('--accent'); g.lineWidth = 1.6; g.lineCap = 'round';
      for (const off of [0, 0.14, 0.28]) {
        const kk = k - off; if (kk <= 0) continue;
        g.globalAlpha = (1 - kk) * 0.55;
        g.beginPath(); g.arc(sx, sy, r * 1.8 + kk * Math.min(W, H) * 0.22, Math.PI * 1.18, Math.PI * 1.82); g.stroke();
      }
    }
    g.globalAlpha = 1;
    g.fillStyle = css('--gilded'); g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    // the hills, in front of the sun as it sets
    const hill = (y0, amp, phase, color, alpha) => {
      g.fillStyle = color; g.globalAlpha = alpha; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) g.lineTo(x, y0 + amp * Math.sin(x / W * Math.PI * 1.6 + phase) + amp * 0.4 * Math.sin(x / W * Math.PI * 3.3 + phase * 2));
      g.lineTo(W, H); g.closePath(); g.fill(); g.globalAlpha = 1;
    };
    hill(horizon - 4, H * 0.035, 0.6, css('--hill1'), 1);
    hill(horizon + H * 0.08, H * 0.03, 2.1, css('--hill2'), 1);
    hill(horizon + H * 0.17, H * 0.025, 4.0, css('--hill3'), 0.85);
    const left = Math.max(0, total - t);
    $('pTime').textContent = !p.t0 ? 'preparing' : !p.showTime ? '' : total > 0 && left > 0 ? clock(left) : total > 0 ? 'complete' : '';
    requestAnimationFrame(drawPlayer);
  }
  function stopPlayer(silent) {
    const p = player; if (!p) return;
    player = null;
    clearInterval(p.tick); p.timers.forEach(clearTimeout); clearTimeout(p.hideT);
    for (const s of p.sources) try { s.stop(); } catch (_) { /* already stopped */ }
    if (!silent) B.hush();
    $('pMedia').classList.remove('show');
  }
  function closePlayer() { stopPlayer(false); $('player').hidden = true; document.body.style.overflow = ''; }

  // ---------------- wiring ----------------
  function init() {
    $('openBells').addEventListener('click', () => B.openRoom());
    $('back').addEventListener('click', () => { st.view = 'home'; st.sel = null; st.sheet = false; st.catalog = false; render(); });
    $('scoreName').addEventListener('click', () => select([]));
    $('lengthIn').addEventListener('change', () => {
      const v = Math.max(1, Math.min(600, Math.round(Number($('lengthIn').value) || 0)));
      mutate(() => K.set(S, st.root, 'length', v * 60));
    });
    $('play').addEventListener('click', () => playObject(st.root, []));
    $('plus').addEventListener('click', () => {
      if (st.sheet) { st.sheet = false; st.catalog = true; } else st.catalog = !st.catalog;
      render();
    });
    $('pClose').addEventListener('click', closePlayer);
    $('pTime').addEventListener('click', () => { if (player) player.showTime = !player.showTime; });
    bindPointer($('notation'), (t) => {
      const n = t.closest('[data-path]'); if (!n) return null;
      return { node: n, source: { path: pathOf(n) } };
    }, (t) => select(t.source.path));
    $('canvas').addEventListener('click', (e) => { if (!e.target.closest('[data-path]') && st.sel) clearSel(); });
    bindPointer($('strip'), (t) => {
      const n = t.closest('[data-proto]'); if (!n) return null;
      return { node: n, source: { proto: n.dataset.proto } };
    }, (t) => addFromCatalog(t.source.proto));
    document.addEventListener('keydown', (e) => {
      if (!$('player').hidden && e.key === 'Escape') { closePlayer(); return; }
      if (st.view !== 'editor' || !$('room').hidden || !$('workshop').hidden || !$('player').hidden) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input,textarea')) { e.preventDefault(); doUndo(); return; }
      if (e.target.closest('input,select,textarea')) return;
      if (e.key === 'Escape') { if (st.sheet) { st.sheet = false; render(); } else if (st.catalog) { st.catalog = false; render(); } else if (st.sel) clearSel(); }
      if ((e.key === 'Backspace' || e.key === 'Delete') && st.sel && st.sel.length) { const p = st.sel; st.sel = null; st.sheet = false; mutate(() => K.remove(S, st.root, p), 'Deleted.'); }
    });
    landscape.addEventListener('change', render);
    render();
  }
  init();
})();
