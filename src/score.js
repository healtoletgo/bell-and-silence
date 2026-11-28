// Bellsynth scores: prototype objects, composition and time. No DOM; runs in the page and under node.
// See DESIGN.md, "v4: scores". The kernel is resolve, set, restore, rebase, instantiate, range, layout.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BellScore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KINDS = ['bell', 'silence', 'text', 'image', 'sound', 'score'];

  // A store is { builtin: {id: obj}, user: {id: obj}, seq }. Built-ins are never written.
  function createStore(builtins, user) {
    const S = { builtin: {}, user: user || {}, seq: 0 };
    for (const o of builtins) S.builtin[o.id] = o;
    for (const id of Object.keys(S.user)) { const n = parseInt(id.split(':').pop(), 36); if (n >= S.seq) S.seq = n + 1; }
    return S;
  }
  const get = (S, id) => S.user[id] || S.builtin[id] || null;
  const isBuiltin = (S, id) => !S.user[id] && !!S.builtin[id];
  function writable(S, id) {
    const o = S.user[id];
    if (!o) throw new Error('cannot change a built-in object: ' + id);
    return o;
  }

  // ---------- the kernel ----------
  function resolve(S, id, key) {
    for (let o = get(S, id), n = 0; o && n < 1000; o = get(S, o.proto), n++) {
      if (Object.prototype.hasOwnProperty.call(o.own, key)) return o.own[key];
    }
    return undefined;
  }
  // which object on the chain supplies a key (null when nothing does)
  function source(S, id, key) {
    for (let o = get(S, id), n = 0; o && n < 1000; o = get(S, o.proto), n++) if (Object.prototype.hasOwnProperty.call(o.own, key)) return o.id;
    return null;
  }
  function set(S, id, key, v) { writable(S, id).own[key] = v; }
  function restore(S, id, key) { delete writable(S, id).own[key]; }
  function rebase(S, id, protoId) { const o = writable(S, id); o.proto = protoId; o.own = {}; }
  function instantiate(S, protoId) {
    const id = 'o:' + (S.seq++).toString(36);
    S.user[id] = { id, proto: protoId, own: {} };
    return id;
  }

  // ---------- reading ----------
  function chain(S, id) { const out = []; for (let o = get(S, id), n = 0; o && n < 1000; o = get(S, o.proto), n++) out.push(o.id); return out; }
  function kindOf(S, id) { const c = chain(S, id); const r = c[c.length - 1]; return KINDS.includes(r) ? r : null; }
  const isCatalog = (S, id) => { const o = get(S, id); return !!(o && o.catalog); };
  // the nearest catalog prototype on the chain, skipping the object itself and implicit derivatives
  function basedOn(S, id) { for (const c of chain(S, id).slice(1)) if (isCatalog(S, c)) return c; return null; }
  const contents = (S, id) => resolve(S, id, 'contents') || [];

  // "modified" means own has keys; a contents list that is only a copy of the inherited one is unmodified
  function sameTree(S, a, b) {
    if (a === b) return true;
    const x = get(S, a), y = get(S, b);
    if (!x || !y || x.proto !== y.proto) return false;
    const kx = Object.keys(x.own).filter((k) => k !== 'contents'), ky = Object.keys(y.own).filter((k) => k !== 'contents');
    if (kx.length !== ky.length || kx.some((k) => JSON.stringify(x.own[k]) !== JSON.stringify(y.own[k]))) return false;
    const cx = x.own.contents, cy = y.own.contents;
    if (!cx && !cy) return true;
    const lx = contents(S, a), ly = contents(S, b);
    return lx.length === ly.length && lx.every((c, i) => sameTree(S, c, ly[i]));
  }
  function isModified(S, id) {
    const o = get(S, id);
    for (const k of Object.keys(o.own)) {
      if (k !== 'contents') return true;
      const inherited = o.proto ? contents(S, o.proto) : [];
      const mine = o.own.contents;
      if (mine.length !== inherited.length || mine.some((c, i) => !sameTree(S, c, inherited[i]))) return true;
    }
    return false;
  }
  function changedKeys(S, id) {
    const o = get(S, id);
    return Object.keys(o.own).filter((k) => k !== 'name' && (k !== 'contents' || isModified(S, id)));
  }

  // ---------- composition ----------
  // localize: a score's first edit gives it its own copy of the inherited list, children and all.
  // Every member of a list derives from a catalog prototype, so a copy keeps Based on and Restore honest,
  // and nothing in a working tree is shared with a prototype.
  function localize(S, id) {
    const o = writable(S, id);
    if (!Object.prototype.hasOwnProperty.call(o.own, 'contents')) o.own.contents = contents(S, id).map((c) => duplicate(S, c));
    return o.own.contents;
  }
  // the object at a path of list indices from a working root, localizing every score on the way
  function reach(S, rootId, path) {
    let id = rootId;
    for (const i of path) { const list = localize(S, id); id = list[i]; if (!id) throw new Error('no object at that path'); }
    return id;
  }
  // read-only: the object at a path without localizing
  function at(S, rootId, path) { let id = rootId; for (const i of path) id = contents(S, id)[i]; return id; }
  function insert(S, rootId, scorePath, index, protoId) {
    const sid = reach(S, rootId, scorePath);
    const list = localize(S, sid).slice();
    const id = instantiate(S, protoId);
    list.splice(Math.max(0, Math.min(index, list.length)), 0, id);
    set(S, sid, 'contents', list);
    return id;
  }
  function remove(S, rootId, path) {
    const sid = reach(S, rootId, path.slice(0, -1));
    const list = localize(S, sid).slice();
    const [id] = list.splice(path[path.length - 1], 1);
    set(S, sid, 'contents', list);
    return id;
  }
  // move an object (by path) into a score (by path) at an index; the object keeps its identity
  function move(S, rootId, from, toScore, index) {
    const fromParent = from.slice(0, -1), fi = from[from.length - 1];
    // moving into itself or its own descendants is meaningless
    if (toScore.length >= from.length && from.every((v, i) => toScore[i] === v)) return null;
    const id = reach(S, rootId, from);
    const sid = reach(S, rootId, fromParent);
    const list = localize(S, sid).slice(); list.splice(fi, 1); set(S, sid, 'contents', list);
    // indices after the removal point shift when the destination shares the parent
    let dest = toScore.slice();
    if (dest.length > fromParent.length && fromParent.every((v, i) => dest[i] === v) && dest[fromParent.length] > fi) dest[fromParent.length]--;
    let idx = index;
    if (dest.length === fromParent.length && dest.every((v, i) => fromParent[i] === v) && index > fi) idx--;
    const did = reach(S, rootId, dest);
    const dl = localize(S, did).slice(); dl.splice(Math.max(0, Math.min(idx, dl.length)), 0, id); set(S, did, 'contents', dl);
    return dest.concat([Math.max(0, Math.min(idx, dl.length - 1))]);
  }
  // duplicate: a new object with the same proto and a copy of own; owned children are duplicated too
  function duplicate(S, id) {
    const o = get(S, id);
    const nid = instantiate(S, o.proto);
    const own = JSON.parse(JSON.stringify(o.own));
    if (own.contents) own.contents = own.contents.map((c) => duplicate(S, c));
    S.user[nid].own = own;
    return nid;
  }
  // a cycle is a loop through proto and contents edges; edits that make one are refused
  function hasCycle(S, rootId) {
    const state = new Map();
    const visit = (id) => {
      const st = state.get(id);
      if (st === 1) return true;
      if (st === 2 || !get(S, id)) return false;
      state.set(id, 1);
      const o = get(S, id);
      if (o.proto && visit(o.proto)) return true;
      if (o.own.contents) for (const c of o.own.contents) if (visit(c)) return true;
      state.set(id, 2);
      return false;
    };
    return visit(rootId);
  }
  // retire a kept prototype: each derivative is rebased onto its proto with its own values merged in
  function removeFromCatalog(S, id) {
    const o = writable(S, id);
    for (const d of Object.values(S.user)) {
      if (d.proto !== id) continue;
      d.own = Object.assign(JSON.parse(JSON.stringify(o.own)), d.own);
      delete d.own.name; if (o.own.name && !d.own.name && d.catalog) d.own.name = o.own.name;
      d.proto = o.proto;
    }
    delete S.user[id];
  }
  // garbage: user objects not reachable from any root given (catalog objects are roots)
  function collect(S, roots) {
    const keep = new Set();
    const walk = (id) => {
      if (!id || keep.has(id) || !S.user[id]) return;
      keep.add(id); const o = S.user[id];
      walk(o.proto); if (o.own.contents) o.own.contents.forEach(walk);
    };
    roots.forEach(walk);
    for (const id of Object.keys(S.user)) if (S.user[id].catalog) walk(id);
    for (const id of Object.keys(S.user)) if (!keep.has(id)) delete S.user[id];
  }

  // ---------- time ----------
  // range(o) -> {min, max}; a strike is an instant, media blocks for its length
  const lengthOf = (S, id) => resolve(S, id, 'length');        // silence: {min,max} | 'fill'; text/image: seconds; score: seconds
  function isFill(S, id) { return kindOf(S, id) === 'silence' && lengthOf(S, id) === 'fill'; }
  const repeatOf = (S, id) => { const r = resolve(S, id, 'repeat'); return r == null ? null : r; };   // null | n | Infinity
  function isElastic(S, id) {
    const k = kindOf(S, id);
    if (k === 'silence') return isFill(S, id);
    if (k !== 'score') return false;
    if (repeatOf(S, id) != null) return true;
    return contents(S, id).some((c) => isElastic(S, c));
  }
  function mediaRange(S, id) {
    const k = kindOf(S, id);
    if (k === 'bell') return { min: 0, max: 0 };
    if (k === 'silence') { const L = lengthOf(S, id); return L === 'fill' ? { min: 0, max: Infinity } : { min: L.min, max: L.max }; }
    if (k === 'text' || k === 'image') { const L = Number(lengthOf(S, id)) || 0; return { min: L, max: L }; }
    if (k === 'sound') {
      const list = resolve(S, id, 'sounds') || [];
      if (!list.length) return { min: 0, max: 0 };
      const ls = list.map((s) => s.length || 0);
      return { min: Math.min(...ls), max: Math.max(...ls) };
    }
    return null;
  }
  // an iteration's fixed length range: fills take nothing, bounded inner repeats run to their limit, unbounded once
  function iterRange(S, id, depth = 0) {
    if (depth > 64) return { min: 0, max: 0 };
    let min = 0, max = 0;
    for (const c of contents(S, id)) {
      const r = kindOf(S, c) === 'score' ? fixedRange(S, c, depth + 1) : isFill(S, c) ? { min: 0, max: 0 } : mediaRange(S, c);
      min += r.min; max += r.max;
    }
    return { min, max };
  }
  function fixedRange(S, id, depth) {
    const it = iterRange(S, id, depth), rep = repeatOf(S, id);
    const n = rep == null ? 1 : rep === Infinity ? 1 : rep;
    return { min: it.min * n, max: it.max * n };
  }
  // required: mandatory time (max of random ranges unless `low`)
  function required(S, id, low, depth = 0) {
    const k = kindOf(S, id);
    if (k !== 'score') { if (isFill(S, id)) return 0; const r = mediaRange(S, id); return low ? r.min : r.max; }
    if (repeatOf(S, id) != null || depth > 64) return 0;
    return contents(S, id).reduce((a, c) => a + required(S, c, low, depth + 1), 0);
  }
  function range(S, id) {
    const k = kindOf(S, id);
    if (k !== 'score') return mediaRange(S, id);
    const rep = repeatOf(S, id);
    if (rep != null) {
      const it = iterRange(S, id);
      return { min: 0, max: rep === Infinity ? (it.max > 0 ? Infinity : 0) : it.max * rep };
    }
    let min = 0, max = 0;
    for (const c of contents(S, id)) { const r = range(S, c); min += r.min; max += r.max; }
    return { min, max };
  }

  // layout(S, id, length, opts) -> { item, events, length, fits, required, elastic }
  // One algorithm for the editor and the player. First every object is measured (lay), giving a
  // tree of lengths and offsets relative to its parent; then the tree is placed on the timeline.
  //   opts.draw(id, {min,max}) -> seconds   given only when playing: random lengths are drawn;
  //                                         without it the maximum is used and marked unknown
  //   opts.pick(id, n) -> index             random choice from a text/image/sound list (play)
  // item: {path, id, kind, len, known, at, t, children, runs, iterations}; t is null when undetermined.
  function layout(S, rootId, length, opts = {}) {
    const play = !!opts.draw;
    const EPS = 1e-9;
    let work = 0;
    const tick = () => { if (++work > 200000) throw new Error('this score repeats without end'); };

    function lay(id, path, A, iter, depth) {
      tick();
      if (depth > 64) throw new Error('this score is nested too deeply');
      const kind = kindOf(S, id);
      if (kind === 'score') {
        const rep = repeatOf(S, id);
        if (rep == null) return seq(id, path, iter ? null : A, iter, depth);
        // inside an iteration, or without an allocation: bounded repeats run to their limit, unbounded once
        if (iter || A == null) return runs(id, path, rep === Infinity ? 1 : rep, Infinity, depth);
        return runs(id, path, rep === Infinity ? Infinity : rep, A, depth);
      }
      if (isFill(S, id)) { const len = iter || A == null ? 0 : A; return { path, id, kind: 'fill', len, known: true }; }
      const r = mediaRange(S, id), fixed = r.min === r.max;
      const len = fixed ? r.min : play ? opts.draw(id, r) : r.max;
      return { path, id, kind, len, known: play || fixed, lenRange: r };
    }

    // a repeat: whole iterations while they fit the pool, up to lim; an iteration has a fixed length
    function runs(id, path, lim, pool, depth) {
      const out = [];
      let used = 0, known = true;
      while (out.length < lim) {
        const it = seq(id, path, null, true, depth + 1);
        if (it.len > EPS && used + it.len > pool + EPS) break;
        out.push(it); used += it.len; if (!it.known) known = false;
        if (it.len <= EPS && lim === Infinity) break;        // an empty iteration runs once
        if (out.length > 10000) break;
      }
      const shape = out[0] || seq(id, path, null, true, depth + 1);
      return { path, id, kind: 'score', len: used, known, repeat: repeatOf(S, id), iterations: out.length, runs: out, children: shape.children };
    }

    // a sequence: mandatory content first, then repeats greedily, then fills share, and the rest before the tail
    function seq(id, path, A, iter, depth) {
      const kids = contents(S, id);
      const elastic = kids.map((c) => !iter && A != null && isElastic(S, c));
      const out = new Array(kids.length);
      let need = 0, needKnown = true;
      kids.forEach((c, i) => {
        if (elastic[i]) { need += required(S, c, false, depth); return; }
        out[i] = lay(c, path.concat([i]), null, iter, depth + 1);
        need += out[i].len; if (!out[i].known) needKnown = false;
      });
      let slack = A != null ? Math.max(0, A - need) : 0;
      kids.forEach((c, i) => {
        if (!elastic[i] || kindOf(S, c) !== 'score' || repeatOf(S, c) == null) return;
        out[i] = lay(c, path.concat([i]), slack, false, depth + 1);
        slack -= out[i].len;
      });
      const fills = kids.map((c, i) => elastic[i] && !out[i]);
      const nFill = fills.filter(Boolean).length;
      const repKnown = out.every((o, i) => !o || !elastic[i] || o.known);
      kids.forEach((c, i) => {
        if (!fills[i]) return;
        out[i] = lay(c, path.concat([i]), slack / nFill + required(S, c, false, depth), false, depth + 1);
        if (!(needKnown && repKnown)) out[i].known = false;
      });
      let tail = kids.length;
      while (tail > 0 && !elastic[tail - 1]) tail--;
      const gap = A != null && elastic.some(Boolean) && !nFill ? slack : 0;
      // offsets: known until something unknown; the tail is anchored back from the end
      let at = 0, ok = true;
      out.forEach((o, i) => {
        if (i === tail) at += gap;
        o.at = at; o.atKnown = ok;
        at += o.len; if (!o.known) ok = false;
      });
      if (A != null && elastic.some(Boolean)) {
        let back = A;
        for (let i = kids.length - 1; i >= tail; i--) { if (!out[i].known) break; back -= out[i].len; out[i].at = back; out[i].atKnown = true; }
      }
      const known = A != null && elastic.some(Boolean) ? true : out.every((o) => o.known);
      return { path, id, kind: 'score', len: A != null && elastic.some(Boolean) ? Math.max(A, at) : at, known, repeat: null, children: out };
    }

    // place: absolute times; events for the player
    const events = [];
    function place(item, t) {
      item.t = t;
      if (play && t != null && item.kind !== 'score' && item.kind !== 'fill') {
        const ev = { t, kind: item.kind, id: item.id, len: item.len };
        if (item.kind === 'text' || item.kind === 'image' || item.kind === 'sound') {
          const list = resolve(S, item.id, item.kind + 's') || [];
          ev.choice = list.length ? list[opts.pick ? opts.pick(item.id, list.length) : 0] : null;
        }
        events.push(ev);
      }
      if (item.runs) {
        let off = t;
        item.runs.forEach((run, k) => {
          run.children.forEach((c) => place(c, off != null && c.atKnown ? off + c.at : null));
          if (k === 0) item.children = run.children;
          off = off != null && run.known ? off + run.len : null;
        });
        if (!item.runs.length) item.children.forEach((c) => place(c, null));
      } else if (item.children) item.children.forEach((c) => place(c, t != null && c.atKnown ? t + c.at : null));
    }

    const req = required(S, rootId, false), reqLow = required(S, rootId, true);
    const elastic = isElastic(S, rootId);
    const fits = !elastic || length + EPS >= req;
    let A;
    if (!elastic) A = null;
    else if (kindOf(S, rootId) === 'score') A = Math.max(length, req);
    else { const r = range(S, rootId); A = r.max < Infinity ? r.max : r.min; }
    const item = lay(rootId, [], A, false, 0);
    place(item, 0);
    events.sort((a, b) => a.t - b.t);
    return { item, events, length: item.len, fits, required: req, requiredLow: reqLow, elastic };
  }

  // ---------- names ----------
  function fmtLen(sec) {
    if (sec === Infinity) return '';
    if (sec < 60) return Math.round(sec) + ' s';
    const m = Math.floor(sec / 60), s = Math.round(sec - m * 60);
    return s ? (s === 60 ? (m + 1) + ' min' : `${m} min ${s} s`) : m + ' min';
  }
  function fmtRange(r) {
    if (r.min === r.max) return fmtLen(r.min);
    if (r.min >= 60 && r.max >= 60 && r.min % 60 === 0 && r.max % 60 === 0) return `${r.min / 60}–${r.max / 60} min`;
    return `${fmtLen(r.min)}–${fmtLen(r.max)}`;
  }
  // a word for one change; null when there is no short word
  function changeWord(S, id, key) {
    const v = resolve(S, id, key), inh = (() => { const o = get(S, id); return o.proto ? resolve(S, o.proto, key) : undefined; })();
    if (key === 'length') return v === 'fill' ? 'fill' : typeof v === 'object' ? fmtRange(v) : fmtLen(Number(v));
    if (key === 'repeat') return v == null ? 'once' : v === Infinity ? 'as many as fit' : v + '×';
    if (key === 'force' && typeof v === 'number' && typeof inh === 'number') return v < inh ? 'soft' : 'firm';
    if (key === 'pitch' && typeof v === 'number') return typeof inh === 'number' ? (v < inh ? 'deep' : 'high') : 'retuned';
    if (key === 'ring' && typeof v === 'number') return typeof inh === 'number' ? (v < inh ? 'short' : 'long') : null;
    if (key === 'texts' || key === 'images' || key === 'sounds') return 'own ' + key;
    return null;
  }
  function displayName(S, id) {
    const o = get(S, id);
    if (o.own.name) return o.own.name;
    const base = o.proto ? displayName(S, o.proto) : (o.id[0].toUpperCase() + o.id.slice(1));
    const ch = changedKeys(S, id);
    if (!ch.length) return base;
    const w = ch.length === 1 ? changeWord(S, id, ch[0]) : null;
    return `${base} · ${w || 'changed'}`;
  }

  return {
    KINDS, createStore, get, isBuiltin, resolve, source, set, restore, rebase, instantiate,
    chain, kindOf, isCatalog, basedOn, contents, isModified, changedKeys,
    localize, reach, at, insert, remove, move, duplicate, hasCycle, removeFromCatalog, collect,
    isFill, isElastic, repeatOf, range, required, iterRange, layout,
    fmtLen, fmtRange, displayName,
  };
});
