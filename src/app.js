// The bell instrument and its Workshop (Bell & Silence). Reads BellEngine and BellPresets; owns playback, views and the library.
(function () {
  'use strict';
  const E = window.BellEngine, P = window.BellPresets;
  const $ = (id) => document.getElementById(id);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const fmtHz = (f) => (f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2) + ' kHz' : f.toFixed(f < 100 ? 2 : 1) + ' Hz');
  const fmtS = (s) => (s >= 10 ? s.toFixed(0) : s >= 1 ? s.toFixed(1) : s.toFixed(2)) + ' s';
  const minus = (s) => String(s).replace('-', '−');

  // ---------------- state ----------------
  const emptyAudition = () => ({ muted: [], solo: [], ablate: [] });
  const state = {
    slots: { A: clone(P.BUILT_IN[0]), B: clone(P.BUILT_IN[1]) },
    audition: { A: emptyAudition(), B: emptyAudition() },
    active: 'A',
    selected: null,        // mode id
    sort: 'frequency',
    varySeed: 1,
    scales: false,       // axes and dB scales on the pictures
  };
  const patch = () => state.slots[state.active];
  const audition = () => state.audition[state.active];

  // ---------------- controls: bell characteristics + mallet ----------------
  // Each control shows the bell's actual value: its target, or what the bell measures as built.
  const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  function noteName(f) {
    const m = 69 + 12 * Math.log2(f / 440), n = Math.round(m), c = Math.round((m - n) * 100);
    return `${NOTE[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${Math.abs(c) >= 5 ? ' ' + (c > 0 ? '+' : '−') + Math.abs(c) + '¢' : ''}`;
  }
  const BRIGHT = [[-12, 'dark'], [-8, 'mellow'], [-5, 'warm'], [-2, 'clear'], [1, 'bright'], [Infinity, 'brilliant']];
  const brightWord = (s) => BRIGHT.find(([t]) => s < t)[1];
  const DYN = [[-27, 'ppp'], [-21, 'pp'], [-15, 'p'], [-9, 'mp'], [-3, 'mf'], [1.5, 'f'], [4.5, 'ff'], [Infinity, 'fff']];
  const dynamic = (db) => DYN.find(([t]) => db <= t)[1];
  const malletName = (c) => Object.values(P.MALLETS).reduce((a, m) => (Math.abs(Math.log(m.contactDurationSeconds / c)) < Math.abs(Math.log(a.contactDurationSeconds / c)) ? m : a)).label.toLowerCase();
  const fmtMs = (c) => (c * 1000).toFixed(c < 0.001 ? 2 : 1) + ' ms';
  // hardness slider: 0 = very soft (25 ms contact) … 1000 = metal (0.1 ms)
  const SOFT = 0.025, HARD = 0.0001;
  const hardnessToContact = (x) => SOFT * Math.pow(HARD / SOFT, x / 1000);
  const contactToHardness = (c) => 1000 * Math.log(c / SOFT) / Math.log(HARD / SOFT);

  const pct = (v) => (v * 100).toFixed(0) + ' %';
  const CONTROLS = [
    { sec: 'Bell', key: 'pitch', label: 'Pitch', min: -24, max: 24, step: 0.1, rel: 'semitones', fmt: (v) => noteName(v) },
    { sec: 'Bell', key: 'ring', label: 'Ring', min: 0.3, max: 120, log: true, fmt: (v) => fmtS(v), hint: 'How long the strike note sounds (to −60 dB)' },
    { sec: 'Bell', key: 'highsRing', label: 'Highs ring', min: 0.1, max: 60, log: true, fmt: (v) => fmtS(v), hint: 'How long the partials two octaves up last. Left alone, it follows Ring.' },
    { sec: 'Bell', key: 'brightness', label: 'Brightness', min: -24, max: 6, step: 0.25, fmt: (v) => brightWord(v), hint: 'Dark to brilliant: how strong the upper partials are, before the mallet' },
    { sec: 'Bell', key: 'fullness', label: 'Fullness', min: -1, max: 0.9, step: 0.05, rel: 0, fmt: (v) => (v === 0 ? 'as built' : (v > 0 ? 'fuller ' : 'purer ') + pct(Math.abs(v))), hint: 'Brings the weak partials forward, or lets the strongest stand alone' },
    { sec: 'Bell', key: 'imperfection', label: 'Imperfection', min: 0, max: 60, step: 1, rel: 0, fmt: (v) => (v ? v.toFixed(0) + ' cents' : 'as built'), hint: 'Detunes each partial a little, as casting would' },
    { sec: 'Shimmer', key: 'shimmer', label: 'Shimmer', min: 0.02, max: 20, log: true, fmt: (v) => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} Hz · beats every ${fmtS(1 / v)}`, hint: 'Beat rate of the lowest beating partial; the others keep their proportions' },
    { sec: 'Shimmer', key: 'shimmerDepth', label: 'Shimmer depth', min: 0, max: 1, step: 0.01, fmt: (v) => pct(v), hint: 'How deeply the beats swell and fade' },
    { sec: 'Strike', key: 'strengthDb', label: 'Force', mallet: true, min: -30, max: 6, step: 0.5, fmt: (v) => dynamic(v), hint: 'How hard the bell is struck' },
    { sec: 'Strike', key: 'contactDurationSeconds', label: 'Hardness', mallet: true, hardness: true, fmt: (v) => `${malletName(v)} · ${fmtMs(v)}`, hint: 'Soft mallets touch longer and quiet the highs' },
    { sec: 'Space', key: 'clack', label: 'Clack', min: -60, max: 12, step: 1, rel: 0, fmt: (v) => (v <= -60 ? 'off' : v === 0 ? 'as built' : (v > 0 ? '+' : '') + v.toFixed(0) + ' dB'), hint: 'The noise of the strike itself' },
    { sec: 'Space', key: 'width', label: 'Width', min: 0, max: 2.5, step: 0.05, rel: 1, fmt: (v) => (v === 1 ? 'as built' : pct(v)) },
    { sec: 'Space', key: 'room', label: 'Room', options: [['dry', 'Dry'], ['small', 'Small room'], ['hall', 'Meditation hall'], ['temple', 'Temple']] },
    { sec: 'Space', key: 'roomAmount', label: 'Room amount', min: 0, max: 1, step: 0.01, fmt: (v) => pct(v) },
    { sec: 'Expert', key: 'shapeExponent', label: 'Pulse shape (sinᵖ)', mallet: true, min: 1, max: 4, step: 0.1, fmt: (v) => 'p = ' + v.toFixed(1), hint: 'p = 1 half-sine, p = 2 raised cosine' },
  ];
  const SEC_OPEN = { Bell: true, Shimmer: true, Strike: true, Space: false, Expert: false };
  const SEC_TITLE = { Bell: 'The bell', Shimmer: 'Shimmer', Strike: 'The strike', Space: 'The space around it', Expert: 'Fine points' };
  let measured = null;   // E.measure of the active bell
  // the control's actual value, in its own units
  function valueOf(c, p) {
    if (c.mallet) return p.mallet ? p.mallet[c.key] : null;
    const v = p.shaping[c.key];
    if (v != null) return v;
    if (c.rel != null && c.rel !== 'semitones') return c.rel;
    if (c.key === 'pitch') return measured.anchor;
    if (c.key === 'room') return 'dry';
    if (c.key === 'roomAmount') return E.DEFAULT_SHAPING.roomAmount;
    // left alone, highs ring follows ring
    if (c.key === 'highsRing' && measured.highsRing != null && p.shaping.ring != null) return measured.highsRing * p.shaping.ring / measured.ring;
    return measured[c.key];
  }
  const available = (c, p) => (c.mallet ? !!p.mallet : c.options || c.rel != null || c.key === 'roomAmount' || measured[c.key] != null);
  const isSet = (c, p) => (c.mallet ? (() => { const b = builtInOf(p); return b && b.mallet && p.mallet && Math.abs(b.mallet[c.key] - p.mallet[c.key]) > 1e-12; })() : p.shaping[c.key] != null);
  const toSlider = (c, v) => (c.hardness ? contactToHardness(v) : c.rel === 'semitones' ? 12 * Math.log2(v / measured.anchor) : c.log ? 1000 * Math.log(v / c.min) / Math.log(c.max / c.min) : v);
  const fromSlider = (c, x) => (c.hardness ? hardnessToContact(Number(x)) : c.rel === 'semitones' ? measured.anchor * Math.pow(2, Number(x) / 12) : c.log ? c.min * Math.pow(c.max / c.min, x / 1000) : Number(x));
  const builtInOf = (p) => P.BUILT_IN.find((b) => b.bell.id === p.bell.id.split('~')[0]);

  function buildControls() {
    const root = $('controls');
    root.textContent = '';
    const secs = {};
    for (const c of CONTROLS) {
      if (!secs[c.sec]) {
        const d = document.createElement('details');
        d.className = 'panel sec'; d.open = SEC_OPEN[c.sec];
        d.innerHTML = `<summary><span class="label">${SEC_TITLE[c.sec]}</span></summary>`;
        if (c.sec === 'Bell') d.insertAdjacentHTML('beforeend', '<div class="row size"><button class="btn small" id="smaller" title="A smaller bell: higher, shorter ring, harder strike">Smaller</button><button class="btn small" id="larger" title="A larger bell: lower, longer ring, softer strike">Larger</button></div>');
        if (c.sec === 'Strike') d.insertAdjacentHTML('beforeend', '<p class="disabled-note" id="malletNote" hidden>This bell is a recorded strike: its mallet is already in the sound, so force and hardness are off.</p>');
        root.appendChild(d); secs[c.sec] = d;
      }
      const w = document.createElement('div');
      w.className = 'ctl'; w.dataset.key = c.key;
      if (c.hint) w.title = c.hint;
      const id = 'c_' + c.key;
      if (c.options) {
        w.innerHTML = `<label for="${id}">${c.label}</label><output></output><select id="${id}">${c.options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
        w.querySelector('select').addEventListener('change', (e) => setControl(c, e.target.value));
      } else {
        const [lo, hi, st] = c.hardness || c.log ? [0, 1000, 1] : [c.min, c.max, c.step];
        w.innerHTML = `<label for="${id}">${c.label}</label><output></output><input id="${id}" type="range" min="${lo}" max="${hi}" step="${st}">`;
        const inp = w.querySelector('input');
        inp.addEventListener('input', () => setControl(c, fromSlider(c, inp.value), true));
        inp.addEventListener('change', () => changed());
        inp.addEventListener('dblclick', () => resetControl(c));
      }
      secs[c.sec].appendChild(w);
    }
    $('larger').addEventListener('click', () => resize(1.06));
    $('smaller').addEventListener('click', () => resize(1 / 1.06));
  }
  function syncControls() {
    const p = patch();
    measured = E.measure(p.bell);
    for (const c of CONTROLS) {
      const w = document.querySelector(`.ctl[data-key="${c.key}"]`);
      const ok = available(c, p), v = ok ? valueOf(c, p) : null;
      const el = w.querySelector('input,select');
      el.disabled = !ok;
      if (c.options) el.value = v;
      else if (v != null) { el.value = toSlider(c, v); w.querySelector('output').textContent = minus(c.fmt(v)); }
      else w.querySelector('output').textContent = c.key.startsWith('shimmer') ? 'no beating partials' : '—';
      w.classList.toggle('changed', ok && isSet(c, p));
    }
    $('malletNote').hidden = !!p.mallet;
    $('larger').disabled = $('smaller').disabled = false;
    drawPad();
  }
  function setControl(c, v, live) {
    const p = patch();
    if (c.mallet) { if (!p.mallet) return; p.mallet = Object.assign({}, p.mallet, { [c.key]: v }); }
    else p.shaping = Object.assign({}, p.shaping, { [c.key]: v });
    if (live) { syncControls(); liveChanged(); } else changed();
  }
  function resetControl(c) {
    const p = patch();
    if (c.mallet) { const b = builtInOf(p); if (b && p.mallet) p.mallet = Object.assign({}, p.mallet, { [c.key]: b.mallet[c.key] }); }
    else { const s = Object.assign({}, p.shaping); delete s[c.key]; p.shaping = s; }
    changed();
  }
  // Larger / Smaller: a verb on the patch. Lower pitch, longer ring, softer strike.
  function resize(k) {
    const p = patch(), m = E.measure(p.bell), s = Object.assign({}, p.shaping);
    s.pitch = (s.pitch || m.anchor) / k;
    s.ring = (s.ring || m.ring) * k;
    if (s.highsRing != null) s.highsRing *= k;
    p.shaping = s;
    if (p.mallet) p.mallet = Object.assign({}, p.mallet, { contactDurationSeconds: p.mallet.contactDurationSeconds * k });
    changed();
  }
  // only the characteristic keys survive; anything older is dropped
  function cleanShaping(sh) {
    const out = {};
    for (const k of Object.keys(E.DEFAULT_SHAPING)) if (sh && sh[k] != null && typeof sh[k] === typeof (E.DEFAULT_SHAPING[k] == null ? 0 : E.DEFAULT_SHAPING[k])) out[k] = sh[k];
    return out;
  }

  // ---------------- audio ----------------
  let ctx = null, master = null, analyser = null;
  const irCache = new Map();
  // iOS (every browser there is WebKit): Web Audio is silenced by the ring/silent switch unless the
  // page asks for the playback session, and a context starts suspended (or 'interrupted') until a
  // touch resumes it and something actually plays.
  function ensureAudio() {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') { try { navigator.audioSession.type = 'playback'; } catch (_) { /* older WebKit */ } }
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC({ latencyHint: 'interactive' });
      const blip = ctx.createBuffer(1, 1, ctx.sampleRate), src = ctx.createBufferSource();
      src.buffer = blip; src.connect(ctx.destination); src.start(0);
      master = ctx.createGain();
      analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
      master.connect(analyser); analyser.connect(ctx.destination);
      setMaster();
      updateFacts();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    return ctx;
  }
  function setMaster() {
    const db = Number($('master').value);
    $('masterOut').textContent = minus(db + ' dB');
    if (master) master.gain.setTargetAtTime(E.dbToLin(db), ctx.currentTime, 0.02);
  }
  function roomBuffer(name, rate) {
    const key = name + '@' + rate;
    if (!irCache.has(key)) {
      const ir = E.roomImpulse(name, rate);
      if (!ir) return null;
      const b = new AudioBuffer({ numberOfChannels: 2, length: ir[0].length, sampleRate: rate });
      b.copyToChannel(ir[0], 0); b.copyToChannel(ir[1], 1);
      irCache.set(key, b);
    }
    return irCache.get(key);
  }

  // render worker: the engine's own source plus a small loop
  const workerSrc = $('bell-engine').textContent + `
    let current = 0;
    self.onmessage = async (e) => {
      const m = e.data;
      if (m.type === 'cancel') { if (current === m.job) current = 0; return; }
      const job = m.job; current = job;
      let plan;
      try { plan = BellEngine.compile(m.patch, m.sampleRate, m.audition); }
      catch (err) { self.postMessage({ type: 'error', job, message: String(err.message || err) }); return; }
      self.postMessage({ type: 'begin', job, length: plan.length, channels: plan.channels, sampleRate: plan.sampleRate });
      const r = BellEngine.createRenderer(plan);
      let size = m.firstChunk || 4096;
      while (!r.done) {
        const L = new Float32Array(size), R = plan.channels === 2 ? new Float32Array(size) : null;
        const offset = r.position, n = r.next(L, R);
        const l = n < size ? L.slice(0, n) : L, rr = R ? (n < size ? R.slice(0, n) : R) : null;
        self.postMessage({ type: 'chunk', job, offset, L: l, R: rr }, rr ? [l.buffer, rr.buffer] : [l.buffer]);
        size = m.chunk || 24000;
        await new Promise((res) => setTimeout(res, 0));
        if (current !== job) { self.postMessage({ type: 'cancelled', job }); return; }
      }
      self.postMessage({ type: 'done', job });
    };`;
  const worker = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })));
  const jobs = new Map();
  let jobSeq = 0;
  worker.onmessage = (e) => {
    const m = e.data, j = jobs.get(m.job);
    if (!j) return;
    if (m.type === 'begin') {
      j.length = m.length; j.rate = m.sampleRate;
      j.L = new Float32Array(m.length); j.R = m.channels === 2 ? new Float32Array(m.length) : null;
      if (j.onBegin) j.onBegin(j);
    } else if (m.type === 'chunk') {
      j.L.set(m.L, m.offset); if (j.R) j.R.set(m.R, m.offset);
      j.rendered = m.offset + m.L.length;
      if (j.onChunk) j.onChunk(j, m);
      if (j.onProgress) j.onProgress(j.rendered / j.length);
    } else if (m.type === 'done') {
      jobs.delete(m.job); j.resolve(j);
    } else if (m.type === 'error' || m.type === 'cancelled') {
      jobs.delete(m.job); j.reject(new Error(m.type === 'error' ? m.message : 'cancelled'));
    }
  };
  function render(p, sampleRate, aud, hooks = {}) {
    const job = ++jobSeq;
    const j = Object.assign({ job }, hooks);
    const promise = new Promise((resolve, reject) => { j.resolve = resolve; j.reject = reject; });
    j.promise = promise; jobs.set(job, j);
    worker.postMessage({ type: 'render', job, patch: { bell: p.bell, shaping: p.shaping, mallet: p.mallet }, sampleRate, audition: aud, firstChunk: hooks.firstChunk, chunk: hooks.chunk });
    promise.catch(() => {});
    return j;
  }
  function cancel(j) { if (j && jobs.has(j.job)) worker.postMessage({ type: 'cancel', job: j.job }); }

  // cache of complete renders, keyed by everything that changes the sound
  const cache = new Map();
  // Rendering is linear in force, so renders are made at 0 dB and force is applied as gain.
  const atUnitForce = (p) => (p.mallet ? Object.assign({}, p, { mallet: Object.assign({}, p.mallet, { strengthDb: 0 }) }) : p);
  const forceGain = (p) => (p.mallet ? E.dbToLin(p.mallet.strengthDb) : 1);
  const keyOf = (p, aud, rate) => JSON.stringify([p.bell, p.shaping, p.mallet && Object.assign({}, p.mallet, { strengthDb: 0 }), aud.muted, aud.solo, aud.ablate, rate]);
  function remember(key, j) {
    cache.delete(key); cache.set(key, { L: j.L, R: j.R, rate: j.rate });
    while (cache.size > 24) cache.delete(cache.keys().next().value);
  }

  // voices
  const voices = new Set();
  let lastVoice = null;
  // Hush: the one way sound ends early, a 2 s fade. New strikes start fresh voices.
  const hush = () => stopAll(2);
  function stopAll(fade = 0.03) {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const v of voices) {
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setValueAtTime(v.gain.gain.value, t);
      v.gain.gain.linearRampToValueAtTime(0, t + fade);
      for (const s of v.sources) try { s.stop(t + fade + 0.02); } catch (_) {}
      if (v.job) cancel(v.job);
      v.stopped = true;
      setTimeout(() => { try { v.gain.disconnect(); } catch (_) {} }, (fade + 0.1) * 1000);
      voices.delete(v);
    }
  }
  function makeVoice(p, plan, opts = {}) {
    const v = { sources: [], stopped: false, gain: ctx.createGain(), t0: ctx.currentTime + 0.06 };
    // plan is at unit force; matching evens out bells, then force applies on top
    let g = forceGain(p);
    if (!opts.plain && $('match').checked && plan.rmsEstimate > 0) g *= Math.min(8, 0.05 / plan.rmsEstimate);
    v.gain.gain.value = g;
    const dry = ctx.createGain(); dry.gain.value = 1;
    v.gain.connect(dry); dry.connect(master);
    v.slot = opts.plain ? null : state.active;
    const roomName = !opts.plain && audition().ablate.includes('room') ? 'dry' : (p.shaping.room || 'dry');
    const ir = roomName !== 'dry' ? roomBuffer(roomName, ctx.sampleRate) : null;
    if (ir) {
      const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = p.shaping.roomAmount != null ? p.shaping.roomAmount : E.DEFAULT_SHAPING.roomAmount;
      v.gain.connect(conv); conv.connect(wet); wet.connect(master);
    }
    v.length = plan.length / plan.sampleRate;
    voices.add(v); lastVoice = v;
    return v;
  }
  function schedule(v, L, R, at) {
    if (v.stopped) return;
    const b = ctx.createBuffer(R ? 2 : 1, L.length, ctx.sampleRate);
    b.copyToChannel(L, 0); if (R) b.copyToChannel(R, 1);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(v.gain);
    let when = v.t0 + at / ctx.sampleRate;
    if (when < ctx.currentTime) { v.late = true; when = ctx.currentTime; }
    s.start(when);
    v.sources.push(s);
    s.onended = () => { v.sources = v.sources.filter((x) => x !== s); if (!v.sources.length && v.done) voices.delete(v); };
  }

  // strike: an effect. `touch` is a mallet for this one sound (from the pad), never stored.
  function strike(slot, touch, at) {
    ensureAudio();
    if (slot && slot !== state.active) setActive(slot);
    const stored = patch(), aud = audition();
    const p = touch && stored.mallet ? Object.assign({}, stored, { mallet: Object.assign({}, stored.mallet, touch) }) : stored;
    if (!$('overlap').checked) stopAll(0.04);
    const plan = compileView(atUnitForce(p), ctx.sampleRate);
    if (!plan) return;
    const v = makeVoice(p, plan);
    const key = keyOf(p, aud, ctx.sampleRate);
    const hit = cache.get(key);
    ringPad(touch, at);
    if (hit) { schedule(v, hit.L, hit.R, 0); v.done = true; return; }
    if (prefetchJob) { cancel(prefetchJob); prefetchJob = null; }
    v.job = render(atUnitForce(p), ctx.sampleRate, aud, {
      firstChunk: 2048, chunk: 24000,
      onChunk: (j, m) => schedule(v, m.L, m.R, m.offset),
    });
    v.job.promise.then((j) => { v.done = true; remember(key, j); if (!touch && p === patch()) showRender(j); }).catch(() => {});
  }

  // keep the views current without striking: render quietly after edits
  let prefetchJob = null, prefetchTimer = 0;
  function prefetch() {
    clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(() => {
      const rate = ctx ? ctx.sampleRate : 48000;
      const p = patch(), aud = audition(), key = keyOf(p, aud, rate);
      const hit = cache.get(key);
      if (hit) { showRender(hit); return; }
      if (prefetchJob) cancel(prefetchJob);
      const j = prefetchJob = render(atUnitForce(p), rate, aud, { firstChunk: 96000, chunk: 192000 });
      j.promise.then((r) => { remember(key, r); if (prefetchJob === j) { prefetchJob = null; showRender(r); } }).catch(() => {});
    }, 200);
  }

  // ---------------- compile for views ----------------
  let viewPlan = null, viewPCM = null;
  function compileView(p, rate) {
    try { return E.compile(p, rate, audition()); }
    catch (err) { toast(err.message); return null; }
  }
  function showRender(r) { viewPCM = r; drawDecay(); drawWave(); }

  // ---------------- change pipeline ----------------
  function changed(opts = {}) {
    const p = patch();
    // prune audition ids that left the bell
    const ids = new Set(p.bell.modes.map((m) => m.id));
    const aud = audition();
    aud.muted = aud.muted.filter((i) => ids.has(i)); aud.solo = aud.solo.filter((i) => ids.has(i));
    if (state.selected && !ids.has(state.selected)) state.selected = null;
    viewPlan = compileView(p, ctx ? ctx.sampleRate : 48000);
    viewPCM = null;
    if (opts.controls !== false) syncControls(); else drawPad();
    syncSlots(); updateFacts(); renderTable(); drawSpectrum(); drawDecay(); drawWave(); syncLibrary(); syncExport();
    prefetch();
  }
  function liveChanged() { changed({ controls: false }); }
  function setActive(slot) { state.active = slot; state.selected = null; changed(); }
  function setPatch(p, slot = state.active) {
    state.slots[slot] = clone(p);
    state.slots[slot].shaping = cleanShaping(p.shaping);
    state.audition[slot] = emptyAudition();
    if (slot === state.active) changed(); else syncSlots();
  }
  function setBell(bell) { const p = patch(); p.bell = bell; changed(); }

  // ---------------- slots, notes, facts ----------------
  function syncSlots() {
    for (const s of ['A', 'B']) {
      const p = state.slots[s];
      $('slot' + s).classList.toggle('active', s === state.active);
      const n = $('name' + s);
      if (document.activeElement !== n) n.value = p.bell.name;
      { const mm = E.measure(p.bell); $('meta' + s).textContent = `${p.bell.metadata.family || 'Bell'} · ${noteName(p.shaping.pitch || mm.anchor).split(' ')[0]} · rings ${fmtS(p.shaping.ring || mm.ring)}`; }
    }
    const p = patch(), m = E.measure(p.bell);
    $('bellName').textContent = p.bell.name;
    const pitch = p.shaping.pitch || m.anchor, ring = p.shaping.ring || m.ring;
    $('bellNote').textContent = `${noteName(pitch)} · rings ${fmtS(ring)}`;
    syncMallets();
  }
  // the mallet row: a view over the stored contact time, highlighting the nearest named mallet
  const MALLET_ORDER = Object.entries(P.MALLETS).sort((a, b) => b[1].contactDurationSeconds - a[1].contactDurationSeconds);
  function buildMallets() {
    const row = $('mallets');
    for (const [k, m] of MALLET_ORDER) {
      const b = document.createElement('button'); b.textContent = m.label.toLowerCase(); b.dataset.k = k;
      b.title = `${m.label} mallet (${fmtMs(m.contactDurationSeconds)} contact)`;
      b.addEventListener('click', () => {
        const p = patch(); if (!p.mallet) return;
        p.mallet = Object.assign({}, p.mallet, { contactDurationSeconds: m.contactDurationSeconds, shapeExponent: m.shapeExponent });
        changed();
      });
      row.appendChild(b);
    }
  }
  function syncMallets() {
    const p = patch(), near = p.mallet ? malletName(p.mallet.contactDurationSeconds) : null;
    for (const b of $('mallets').children) { b.disabled = !p.mallet; b.setAttribute('aria-pressed', near === b.textContent); }
  }
  function updateFacts() {
    const p = patch(), plan = viewPlan;
    $('bellNotes').textContent = p.bell.metadata.notes || '';
    const f = $('numbers'); f.textContent = '';
    if (!plan) return;
    const longest = plan.modeCount ? Math.max(...plan.t60) : 0;
    const items = [
      ['Anchor', fmtHz(plan.anchor)],
      ['Modes', String(plan.modeCount)],
      ['Longest T60', fmtS(longest)],
      ['Length', fmtS(plan.length / plan.sampleRate)],
      ['Response', p.bell.semantics.kind === 'impulse-response' ? 'Impulse' : 'Recorded strike'],
      ['Playback', ctx ? ctx.sampleRate + ' Hz' : 'not started'],
    ];
    for (const [k, v] of items) { const d = document.createElement('div'); d.innerHTML = `<span class="label"></span><span class="num"></span>`; d.children[0].textContent = k; d.children[1].textContent = v; f.appendChild(d); }
    // the same facts, said plainly
    const m = E.measure(p.bell), ring = p.shaping.ring || m.ring, groups = new Set(plan.groups).size;
    const kind = p.bell.semantics.kind === 'impulse-response' ? (p.bell.metadata.family || 'bell').toLowerCase() : 'recorded strike';
    const len = plan.length / plan.sampleRate;
    const about = len >= 90 ? `about ${Math.round(len / 60)} minutes` : len >= 50 ? 'about a minute' : `about ${Math.round(len)} seconds`;
    $('facts').textContent = `${p.bell.name} is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} at ${noteName(plan.anchor).split(' ')[0]}, with ${groups} partial${groups === 1 ? '' : 's'}. Its main note rings for ${fmtS(ring).replace(' s', ' seconds')}, and the whole sound lasts ${about}.`;
    const w = plan.warnings.slice();
    const env = p.bell.metadata.acousticEnvironment;
    if ((p.shaping.room || 'dry') !== 'dry' && (env === 'embedded' || env === 'unknown')) w.push('This bell may already contain its recording room; adding a room doubles it.');
    if (plan.anchor > 1000) w.push('High bells can sound louder than expected on headphones. Start quiet.');
    $('warnings').hidden = !w.length; $('warnings').textContent = w.join(' ');
  }

  // ---------------- library ----------------
  const STORE = 'bellsynth.library.v1';
  // Kept bells live wherever the host keeps objects (the score catalog); this file only views them.
  let library = {
    list: () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch (_) { return []; } },
    keep: (p) => { const l = library.list().filter((x) => x.bell.id !== p.bell.id); l.unshift(p); return storeSaved(l); },
    remove: (p) => { storeSaved(library.list().filter((x) => x.bell.id !== p.bell.id)); },
  };
  const loadSaved = () => library.list();
  function storeSaved(list) { try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch (_) { toast('This browser would not keep the library; export to a file instead.'); return false; } }
  function syncLibrary() {
    const cur = patch().bell.id;
    const row = $('bells'); row.textContent = '';
    const saved = loadSaved();
    const add = (p, kept) => {
      const btn = document.createElement('button');
      btn.textContent = p.bell.name; if (kept) btn.className = 'kept';
      btn.title = (p.bell.metadata.family || '') + (kept ? ' · kept' : '');
      btn.setAttribute('aria-pressed', cur === p.bell.id);
      btn.addEventListener('click', () => setPatch(p));
      row.appendChild(btn);
    };
    P.BUILT_IN.forEach((b) => add(b, false));
    saved.forEach((p) => add(p, true));
    const sl = $('savedList'); sl.textContent = '';
    if (!saved.length) sl.innerHTML = '<li class="empty">No kept bells yet. Keep saves this bell, with its shape, in this browser.</li>';
    saved.forEach((p, i) => {
      const li = document.createElement('li'), btn = document.createElement('button'), del = document.createElement('button');
      btn.className = 'open'; btn.textContent = p.bell.name;
      btn.addEventListener('click', () => setPatch(p));
      del.className = 'del'; del.textContent = '×'; del.title = 'Remove from kept bells'; del.setAttribute('aria-label', 'Remove ' + p.bell.name);
      del.addEventListener('click', () => { library.remove(p); syncLibrary(); toast('Removed ' + p.bell.name); });
      li.append(btn, del); sl.appendChild(li);
    });
  }
  function keep() {
    const p = clone(patch());
    if (!p.bell.id.startsWith('user-')) {
      p.bell.id = 'user-' + Date.now().toString(36);
      p.bell.metadata.source = Object.assign({}, p.bell.metadata.source, { kind: p.bell.metadata.source ? p.bell.metadata.source.kind : 'procedural' });
      state.slots[state.active].bell = clone(p.bell);
    }
    if (library.keep({ bell: p.bell, shaping: p.shaping, mallet: p.mallet })) toast('Kept ' + p.bell.name);
    syncLibrary();
  }

  // ---------------- files ----------------
  let downloads = null;
  if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { downloads = d; }).catch(() => {});
  async function saveFile(filename, blob) {
    if (downloads) {
      try { await downloads.save({ filename, data: blob }); toast('Saved ' + filename); }
      catch (e) { if (e && e.code !== 'declined') toast('Could not save: ' + (e.message || e.code)); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const patchJson = (p) => JSON.stringify({ format: 'bellsynth-patch', formatVersion: 2, bell: p.bell, shaping: p.shaping, mallet: p.mallet }, null, 2);
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bell';

  function importFile(file) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const doc = JSON.parse(fr.result);
        let p;
        if (doc.format === 'bellsynth-patch') p = { bell: doc.bell, shaping: cleanShaping(doc.shaping), mallet: doc.mallet || null };
        else if (doc.modes && doc.semantics) p = { bell: doc, shaping: {}, mallet: doc.semantics.kind === 'impulse-response' ? Object.assign({}, P.DEFAULT_MALLET) : null };
        else throw new Error('Not a bell or a Bellsynth patch');
        const errs = E.validateBell(p.bell);
        if (errs.length) throw new Error(errs.slice(0, 3).join('; '));
        if (p.bell.semantics.kind === 'strike-response') p.mallet = null;
        setPatch(p); toast('Imported ' + p.bell.name);
      } catch (e) { toast('Import failed: ' + e.message); }
    };
    fr.readAsText(file);
  }

  // ---------------- export ----------------
  function syncExport() {
    const p = patch();
    const n = $('exName');
    if (document.activeElement !== n) n.value = slug(p.bell.name);
    $('exGainWrap').hidden = $('exLevel').value !== 'fixed';
    const rate = Number($('exRate').value), bits = Number($('exBits').value), ch = Number($('exCh').value);
    let plan; try { plan = E.compile(Object.assign({}, p, { render: { maxSeconds: Number($('exMax').value) || 120 } }), rate); } catch (_) { return; }
    const room = $('exRoom').checked && (p.shaping.room || 'dry') !== 'dry' ? E.ROOMS[p.shaping.room].t60 * 1.1 : 0;
    const secs = plan.length / rate + room;
    const mb = secs * rate * ch * bits / 8 / 1e6;
    $('exInfo').textContent = `${secs >= 50 && secs < 90 ? 'about a minute' : secs >= 90 ? 'about ' + Math.round(secs / 60) + ' minutes' : 'about ' + Math.round(secs) + ' seconds'}, ${mb < 1 ? 'under 1 MB' : 'about ' + Math.round(mb) + ' MB'}${plan.truncated ? ', the very end cut short' : ''}`; $('exInfo').title = `${secs.toFixed(1)} s · ${mb.toFixed(1)} MB`;
  }
  async function exportWav() {
    const p = clone(patch());
    const rate = Number($('exRate').value), bits = Number($('exBits').value), ch = Number($('exCh').value);
    p.render = { maxSeconds: Number($('exMax').value) || 120 };
    const btn = $('exportWav'); btn.disabled = true;
    const label = btn.textContent;
    try {
      // export ignores audition; leaving out the residual is an export choice
      const aud = { muted: [], solo: [], ablate: $('exRes').checked ? [] : ['residual'] };
      const j = render(p, rate, aud, { firstChunk: 1 << 18, chunk: 1 << 18, onProgress: (f) => { btn.textContent = `Rendering ${(f * 100).toFixed(0)} %`; } });
      await j.promise;
      let chans = j.R ? [j.L, j.R] : [j.L];
      const room = $('exRoom').checked ? (p.shaping.room || 'dry') : 'dry';
      if (room !== 'dry') {
        btn.textContent = 'Adding room';
        const ir = E.roomImpulse(room, rate);
        const len = j.length + ir[0].length;
        const oc = new OfflineAudioContext(2, len, rate);
        const src = oc.createBufferSource(), buf = oc.createBuffer(chans.length, j.length, rate);
        chans.forEach((c, i) => buf.copyToChannel(c, i));
        src.buffer = buf;
        const conv = oc.createConvolver(); conv.normalize = false;
        const irb = oc.createBuffer(2, ir[0].length, rate); irb.copyToChannel(ir[0], 0); irb.copyToChannel(ir[1], 1); conv.buffer = irb;
        const wet = oc.createGain(); wet.gain.value = p.shaping.roomAmount != null ? p.shaping.roomAmount : E.DEFAULT_SHAPING.roomAmount;
        src.connect(oc.destination); src.connect(conv); conv.connect(wet); wet.connect(oc.destination);
        src.start();
        const out = await oc.startRendering();
        chans = [out.getChannelData(0), out.getChannelData(1)];
        // trim the room tail once it is below -90 dB of the peak
        let peak = 0; for (const c of chans) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
        let end = len; const floor = peak * Math.pow(10, -4.5);
        while (end > j.length && Math.abs(chans[0][end - 1]) < floor && Math.abs(chans[1][end - 1]) < floor) end--;
        chans = chans.map((c) => c.slice(0, end));
        const fl = Math.min(end, Math.round(0.05 * rate));
        for (const c of chans) for (let i = 0; i < fl; i++) c[end - fl + i] *= 0.5 + 0.5 * Math.cos(Math.PI * i / fl);
      }
      if (ch === 1 && chans.length === 2) { const m = new Float32Array(chans[0].length); for (let i = 0; i < m.length; i++) m[i] = 0.5 * (chans[0][i] + chans[1][i]); chans = [m]; }
      let peak = 0; for (const c of chans) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
      const policy = $('exLevel').value;
      const gain = policy === 'peak' ? E.dbToLin(-3) / Math.max(peak, 1e-9) : policy === 'fixed' ? E.dbToLin(Number($('exGain').value) || 0) : 1;
      if (gain !== 1) chans = chans.map((c) => { const o = new Float32Array(c.length); for (let i = 0; i < c.length; i++) o[i] = c[i] * gain; return o; });
      btn.textContent = 'Encoding';
      const { buffer, clipped } = E.encodeWav(chans, rate, bits);
      const name = slug($('exName').value || p.bell.name);
      const zipBlob = E.zip([
        { name: name + '.wav', data: new Uint8Array(buffer) },
        { name: name + '.json', data: new TextEncoder().encode(patchJson(p)) },
      ]);
      const peakOut = E.linToDb(peak * gain);
      toast(`${(chans[0].length / rate).toFixed(1)} s, peak ${minus(peakOut.toFixed(1))} dBFS` + (clipped ? `, ${clipped} samples clipped` : ''));
      await saveFile(name + '.zip', zipBlob);
    } catch (e) {
      if (e.message !== 'cancelled') toast('Export failed: ' + e.message);
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  // ---------------- mode editing ----------------
  const modeDb = (m) => E.linToDb(m.channelCoefficients.reduce((a, c) => a + E.cxMag(c), 0) / m.channelCoefficients.length);
  const modePhase = (m) => E.cxPhase(m.channelCoefficients[0]);
  function uniqueId(bell, base) {
    const ids = new Set(bell.modes.map((m) => m.id));
    if (!ids.has(base)) return base;
    for (let i = 2; ; i++) if (!ids.has(base + '-' + i)) return base + '-' + i;
  }
  function editMode(id, fn) {
    const bell = clone(patch().bell);
    const i = bell.modes.findIndex((m) => m.id === id);
    if (i < 0) return;
    const r = fn(bell.modes[i], bell, i);
    if (r === 'delete') bell.modes.splice(i, 1);
    else if (Array.isArray(r)) bell.modes.splice(i, 1, ...r);
    setBell(bell);
  }
  const rotateScale = (m, k, dphi) => { m.channelCoefficients = m.channelCoefficients.map((c) => E.cxMul(c, E.cxPolar(k, dphi))); };

  const COLS = [
    { key: 'solo', label: 'S' }, { key: 'mute', label: 'M' },
    { key: 'id', label: 'Mode' }, { key: 'group', label: 'Group' },
    { key: 'frequency', label: 'Frequency Hz', sort: (m) => m.frequencyHz },
    { key: 'ratio', label: 'Ratio' },
    { key: 'strength', label: 'Level dB', sort: (m) => -modeDb(m) },
    { key: 'phase', label: 'Phase °' },
    { key: 'decay', label: 'T60 s', sort: (m) => -m.decayT60Seconds },
    { key: 'heard', label: 'Heard' },
    { key: 'origin', label: 'Origin' }, { key: 'acts', label: '' },
  ];
  const groupColor = (g) => `hsl(${(E.hashString(g) % 360)} 45% 52%)`;
  function renderTable() {
    const p = patch(), bell = p.bell, aud = audition(), plan = viewPlan;
    const thead = $('modeTable').tHead, tbody = $('modeTable').tBodies[0];
    thead.innerHTML = '<tr>' + COLS.map((c) => `<th data-k="${c.key}" class="${c.sort && state.sort === c.key ? 'sorted' : ''}" title="${c.sort ? 'Sort' : ''}">${c.label}</th>`).join('') + '</tr>';
    const col = COLS.find((c) => c.key === state.sort);
    const modes = bell.modes.slice().sort((a, b) => col.sort(a) - col.sort(b));
    const anchor = bell.metadata.anchorFrequencyHz || modes[0].frequencyHz;
    const planIdx = new Map(plan ? plan.ids.map((id, i) => [id, i]) : []);
    const topEff = plan && plan.modeCount ? Math.max(...plan.effMag) : 1;
    $('modeCount').textContent = `${bell.modes.length} modes · ${new Set(bell.modes.map((m) => (m.metadata && m.metadata.groupId) || m.id)).size} groups`;
    tbody.textContent = '';
    for (const m of modes) {
      const tr = document.createElement('tr');
      tr.dataset.id = m.id;
      const muted = aud.muted.includes(m.id), solo = aud.solo.includes(m.id);
      tr.className = (state.selected === m.id ? 'sel ' : '') + ((muted || (aud.solo.length && !solo)) ? 'off' : '');
      const g = (m.metadata && m.metadata.groupId) || m.id;
      const pi = planIdx.get(m.id);
      const heard = pi != null ? minus(E.linToDb(plan.effMag[pi] / topEff).toFixed(1)) + ' dB' : '—';
      const origin = (m.metadata && m.metadata.origin) || 'generated';
      tr.innerHTML = `
        <td><button class="btn small" data-a="solo" aria-pressed="${solo}" title="Solo">S</button></td>
        <td><button class="btn small" data-a="mute" aria-pressed="${muted}" title="Mute">M</button></td>
        <td class="num"></td>
        <td class="num"><span class="grp" style="background:${groupColor(g)}"></span><span></span></td>
        <td><input class="num" data-f="frequency" type="number" step="0.01" value="${m.frequencyHz.toFixed(3)}" aria-label="Frequency of ${m.id}"></td>
        <td class="num">${(m.frequencyHz / anchor).toFixed(3)}</td>
        <td><input class="num" data-f="strength" type="number" step="0.5" value="${modeDb(m).toFixed(1)}" aria-label="Level of ${m.id}"></td>
        <td><input class="num" data-f="phase" type="number" step="5" value="${(modePhase(m) * 180 / Math.PI).toFixed(0)}" aria-label="Phase of ${m.id}"></td>
        <td><input class="num" data-f="decay" type="number" step="0.1" min="0.01" value="${m.decayT60Seconds.toFixed(2)}" aria-label="T60 of ${m.id}"></td>
        <td class="num">${heard}</td>
        <td><span class="origin ${origin}">${origin}</span></td>
        <td class="acts"><button class="btn small" data-a="dup" title="Duplicate as a new mode 1% higher">Duplicate</button><button class="btn small" data-a="split" title="Split into a beating doublet">Split</button><button class="btn small" data-a="del" title="Delete">Delete</button></td>`;
      tr.children[2].textContent = m.id + (m.metadata && m.metadata.label ? ' · ' + m.metadata.label : '');
      tr.children[3].children[1].textContent = g;
      tbody.appendChild(tr);
    }
  }
  function onTable(e) {
    const th = e.target.closest('th');
    if (th) { const c = COLS.find((x) => x.key === th.dataset.k); if (c && c.sort) { state.sort = c.key; renderTable(); } return; }
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    const id = tr.dataset.id, a = e.target.closest('button') && e.target.closest('button').dataset.a;
    const aud = audition();
    if (a === 'solo' || a === 'mute') {
      const list = a === 'solo' ? 'solo' : 'muted';
      aud[list] = aud[list].includes(id) ? aud[list].filter((x) => x !== id) : aud[list].concat(id);
      changed(); return;
    }
    if (a === 'del') { editMode(id, () => 'delete'); return; }
    if (a === 'dup') {
      editMode(id, (m, bell) => {
        const c = clone(m); c.id = uniqueId(bell, m.id + 'c'); c.frequencyHz *= 1.01;
        c.metadata = Object.assign({}, m.metadata, { groupId: c.id, origin: 'generated' });
        return [m, c];
      }); return;
    }
    if (a === 'split') {
      editMode(id, (m, bell) => {
        const g = (m.metadata && m.metadata.groupId) || m.id;
        const a1 = clone(m), b1 = clone(m);
        a1.id = uniqueId(bell, m.id + 'a'); b1.id = uniqueId(Object.assign({}, bell, { modes: bell.modes.concat(a1) }), m.id + 'b');
        a1.frequencyHz -= 0.2; b1.frequencyHz += 0.2;
        rotateScale(a1, Math.SQRT1_2, 0); rotateScale(b1, Math.SQRT1_2, 0);
        a1.metadata = Object.assign({}, m.metadata, { groupId: g }); b1.metadata = Object.assign({}, m.metadata, { groupId: g, origin: 'generated' });
        return [a1, b1];
      }); return;
    }
    if (!e.target.matches('input')) { state.selected = state.selected === id ? null : id; renderTable(); drawSpectrum(); drawDecay(); }
  }
  function onTableEdit(e) {
    const inp = e.target; if (!inp.matches('input[data-f]')) return;
    const id = inp.closest('tr').dataset.id, v = Number(inp.value), f = inp.dataset.f;
    if (!Number.isFinite(v)) return;
    editMode(id, (m) => {
      if (f === 'frequency' && v > 0) m.frequencyHz = v;
      if (f === 'decay' && v > 0) m.decayT60Seconds = v;
      if (f === 'strength') rotateScale(m, E.dbToLin(v - modeDb(m)), 0);
      if (f === 'phase') rotateScale(m, 1, v * Math.PI / 180 - modePhase(m));
    });
    state.selected = id;
  }
  function addMode() {
    const bell = clone(patch().bell);
    const top = bell.modes.reduce((a, m) => Math.max(a, m.frequencyHz), 0);
    const ref = bell.modes.reduce((a, m) => (modeDb(m) > modeDb(a) ? m : a), bell.modes[0]);
    const id = uniqueId(bell, 'u1');
    const mag = E.dbToLin(modeDb(ref) - 18);
    bell.modes.push({ id, frequencyHz: Math.min(top * 1.3, 18000), decayT60Seconds: 3, channelCoefficients: Array.from({ length: bell.channelCount }, () => E.cxPolar(mag, -Math.PI / 2)), metadata: { groupId: id, origin: 'generated' } });
    state.selected = id;
    setBell(bell);
  }

  const ABLATIONS = [['splitting', 'Splitting'], ['upper', 'Upper modes'], ['excitation', 'Mallet → impulse'], ['residual', 'Residual'], ['stereo', 'Stereo'], ['room', 'Room']];
  function buildAblate() {
    const root = $('ablate');
    for (const [k, l] of ABLATIONS) {
      const b = document.createElement('button'); b.className = 'btn small'; b.textContent = l; b.dataset.k = k;
      b.title = 'Hear the bell without this mechanism (not saved)';
      b.addEventListener('click', () => {
        const a = audition();
        a.ablate = a.ablate.includes(k) ? a.ablate.filter((x) => x !== k) : a.ablate.concat(k);
        changed();
      });
      root.appendChild(b);
    }
  }
  function syncAblate() { for (const b of $('ablate').children) b.setAttribute('aria-pressed', audition().ablate.includes(b.dataset.k)); }

  // ---------------- drawing ----------------
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function prep(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!cv.dataset.h) { cv.dataset.h = cv.getAttribute('height'); cv.style.height = cv.dataset.h + 'px'; }
    const w = cv.clientWidth, h = Number(cv.dataset.h);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.font = '10.5px ' + css('--f-mono'); g.textBaseline = 'middle';
    return { g, w, h };
  }

  // spectrum
  const spec = { lo: null, hi: null };
  function specRange(plan) {
    if (spec.lo) return [spec.lo, spec.hi];
    if (!plan || !plan.modeCount) return [50, 20000];
    return [Math.max(10, Math.min(...plan.freq) / 1.6), Math.min(24000, Math.max(...plan.freq) * 1.6)];
  }
  function pulseResponseDb(pulse, f, fs) {
    let re = 0, im = 0;
    for (let n = 0; n < pulse.length; n++) { const a = -2 * Math.PI * f * n / fs; re += pulse[n] * Math.cos(a); im += pulse[n] * Math.sin(a); }
    return E.linToDb(Math.hypot(re, im));
  }
const workshopOpen = () => !$('workshop').hidden;
  function drawSpectrum() {
    syncAblate();
    if (!workshopOpen()) return;
    const cv = $('spectrum'), { g, w, h } = prep(cv), plan = viewPlan;
    const sc = state.scales;
    const padL = sc ? 34 : 8, padB = 18, padT = 16, W = w - padL - 8, H = h - padB - padT;
    const [lo, hi] = specRange(plan);
    const X = (f) => padL + W * Math.log(f / lo) / Math.log(hi / lo);
    const top = plan && plan.modeCount ? Math.max(...plan.effMag) : 1;
    const dbMin = -72, Y = (db) => padT + H * Math.min(1, Math.max(0, db / dbMin));
    g.clearRect(0, 0, w, h);
    g.strokeStyle = css('--line'); g.fillStyle = css('--muted'); g.lineWidth = 1;
    if (sc) for (let db = 0; db >= dbMin; db -= 12) { g.beginPath(); g.moveTo(padL, Y(db) + 0.5); g.lineTo(w - 8, Y(db) + 0.5); g.stroke(); g.textAlign = 'right'; g.fillText(minus(db), padL - 5, Y(db)); }
    g.textAlign = 'center';
    if (!sc) { g.beginPath(); g.moveTo(padL, padT + H + 0.5); g.lineTo(w - 8, padT + H + 0.5); g.stroke(); }
    if (sc) for (const d of [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      if (d < lo || d > hi) continue;
      g.beginPath(); g.moveTo(X(d) + 0.5, padT); g.lineTo(X(d) + 0.5, padT + H); g.stroke();
      g.fillText(d >= 1000 ? d / 1000 + 'k' : String(d), X(d), h - 8);
    }
    if (!plan) return;
    // mallet response
    if (plan.pulse.length > 1) {
      const p0 = pulseResponseDb(plan.pulse, 0, plan.sampleRate);
      g.strokeStyle = css('--muted'); g.setLineDash([3, 3]); g.beginPath();
      for (let x = 0; x <= W; x += 2) { const f = lo * Math.pow(hi / lo, x / W); const y = Y(pulseResponseDb(plan.pulse, f, plan.sampleRate) - p0); x ? g.lineTo(padL + x, y) : g.moveTo(padL + x, y); }
      g.stroke(); g.setLineDash([]);
    }
    const selGroup = state.selected != null ? plan.groups[plan.ids.indexOf(state.selected)] : null;
    const order = Array.from(plan.effMag.keys()).sort((a, b) => plan.effMag[a] - plan.effMag[b]);
    // label the strongest member of the strongest groups, one label per group
    const seenG = new Set(), labelled = new Set();
    for (const i of Array.from(plan.effMag.keys()).sort((a, b) => plan.effMag[b] - plan.effMag[a])) {
      if (seenG.has(plan.groups[i])) continue; seenG.add(plan.groups[i]); labelled.add(i); if (labelled.size >= 8) break;
    }
    for (const i of order) {
      const f = plan.freq[i]; if (f < lo || f > hi) continue;
      const db = E.linToDb(plan.effMag[i] / top), x = Math.round(X(f)) + 0.5;
      const isSel = plan.ids[i] === state.selected, inGroup = selGroup && plan.groups[i] === selGroup;
      g.strokeStyle = isSel ? css('--ink') : plan.origins[i] === 'measured' ? css('--verdigris') : css('--accent');
      g.globalAlpha = isSel || inGroup || !selGroup ? 1 : 0.45;
      g.lineWidth = isSel ? 2.5 : 1.5;
      g.beginPath(); g.moveTo(x, padT + H); g.lineTo(x, Y(db)); g.stroke();
      g.beginPath(); g.arc(x, Y(db), isSel ? 3.5 : 2.2, 0, 7); g.fillStyle = g.strokeStyle; g.fill();
      if (labelled.has(i) || isSel) { g.fillStyle = css('--ink'); g.textAlign = 'left'; g.fillText(sc ? fmtHz(f) : noteName(f).split(' ')[0], Math.min(x + 4, w - 60), Y(db) - 6); }
    }
    g.globalAlpha = 1; g.lineWidth = 1;
  }
  function specPick(ev) {
    const plan = viewPlan; if (!plan) return null;
    const cv = $('spectrum'), r = cv.getBoundingClientRect(), x = ev.clientX - r.left;
    const [lo, hi] = specRange(plan), padL = 34, W = cv.clientWidth - padL - 8;
    let best = -1, bd = 8;
    for (let i = 0; i < plan.modeCount; i++) { const d = Math.abs(padL + W * Math.log(plan.freq[i] / lo) / Math.log(hi / lo) - x); if (d < bd) { bd = d; best = i; } }
    return best >= 0 ? plan.ids[best] : null;
  }
  function bindSpectrum() {
    const cv = $('spectrum');
    let drag = null;
    cv.addEventListener('wheel', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;   // plain scrolling scrolls the page
      ev.preventDefault();
      const [lo, hi] = specRange(viewPlan), r = cv.getBoundingClientRect(), padL = 34, W = cv.clientWidth - padL - 8;
      const u = Math.min(1, Math.max(0, (ev.clientX - r.left - padL) / W));
      const span = Math.log(hi / lo), at = Math.log(lo) + u * span, k = Math.exp(ev.deltaY * 0.0015);
      const ns = Math.max(Math.log(1.002), Math.min(Math.log(2400), span * k));
      spec.lo = Math.exp(at - u * ns); spec.hi = Math.exp(at + (1 - u) * ns);
      drawSpectrum();
    }, { passive: false });
    cv.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, moved: false, range: specRange(viewPlan) }; cv.setPointerCapture(ev.pointerId); });
    cv.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = ev.clientX - drag.x; if (Math.abs(dx) > 3) drag.moved = true;
      if (!drag.moved) return;
      const W = cv.clientWidth - 42, [lo, hi] = drag.range, sh = -dx / W * Math.log(hi / lo);
      spec.lo = lo * Math.exp(sh); spec.hi = hi * Math.exp(sh); drawSpectrum();
    });
    cv.addEventListener('pointerup', (ev) => {
      if (drag && !drag.moved) { const id = specPick(ev); state.selected = id; renderTable(); drawSpectrum(); drawDecay(); const row = id && document.querySelector(`tr[data-id="${CSS.escape(id)}"]`); if (row) row.scrollIntoView({ block: 'nearest' }); }
      drag = null;
    });
    cv.addEventListener('dblclick', () => { spec.lo = spec.hi = null; drawSpectrum(); });
  }

  // decay
  let envCache = null;
  function envelopeOf(r, px) {
    if (envCache && envCache.r === r && envCache.px === px) return envCache.env;
    const N = r.L.length, env = new Float32Array(px);
    for (let x = 0; x < px; x++) {
      const a = Math.floor(x * N / px), b = Math.max(a + 1, Math.floor((x + 1) * N / px));
      let m = 0;
      for (let i = a; i < b; i++) { const v = r.R ? Math.max(Math.abs(r.L[i]), Math.abs(r.R[i])) : Math.abs(r.L[i]); if (v > m) m = v; }
      env[x] = m;
    }
    envCache = { r, px, env };
    return env;
  }
  function drawDecay() {
    if (!workshopOpen()) return;
    const cv = $('decay'), { g, w, h } = prep(cv), plan = viewPlan, sc = state.scales;
    const padL = sc ? 34 : 8, padB = 18, padT = 8, W = w - padL - 8, H = h - padB - padT;
    g.clearRect(0, 0, w, h);
    if (!plan) return;
    const dur = plan.length / plan.sampleRate;
    const ref = plan.peakBound || 1;
    const dbMin = -96;
    const Y = (a) => padT + H * Math.min(1, Math.max(0, E.linToDb(a / ref) / dbMin));
    const X = (t) => padL + W * t / dur;
    g.strokeStyle = css('--line'); g.fillStyle = css('--muted'); g.lineWidth = 1;
    if (sc) for (let db = 0; db >= dbMin; db -= 24) { const y = Y(ref * E.dbToLin(db)); g.beginPath(); g.moveTo(padL, y + 0.5); g.lineTo(w - 8, y + 0.5); g.stroke(); g.textAlign = 'right'; g.fillText(minus(db), padL - 5, y); }
    const step = dur > 60 ? 15 : dur > 20 ? 5 : dur > 6 ? 2 : dur > 2 ? 0.5 : 0.1;
    g.textAlign = 'center';
    for (let t = 0; t <= dur + 1e-9; t += step) g.fillText(t.toFixed(step < 1 ? 1 : 0) + 's', X(t), h - 8);
    // rendered envelope
    if (viewPCM && viewPCM.rate === plan.sampleRate) {
      const env = envelopeOf(viewPCM, Math.round(W));
      g.beginPath(); g.moveTo(padL, padT + H);
      for (let x = 0; x < env.length; x++) g.lineTo(padL + x, Y(Math.max(env[x], 1e-9)));
      g.lineTo(padL + env.length, padT + H); g.closePath();
      g.fillStyle = css('--accent'); g.globalAlpha = 0.28; g.fill(); g.globalAlpha = 1;
    } else { g.fillStyle = css('--muted'); g.textAlign = 'left'; g.fillText('rendering…', padL + 8, padT + 10); }
    // per-mode decay lines: a e^-γt
    const idx = Array.from(plan.effMag.keys()).sort((a, b) => plan.effMag[b] - plan.effMag[a]).slice(0, 12);
    const sel = plan.ids.indexOf(state.selected);
    if (sel >= 0 && !idx.includes(sel)) idx.push(sel);
    for (const i of idx) {
      const gm = E.gammaFromT60(plan.t60[i]);
      g.strokeStyle = i === sel ? css('--ink') : css('--accent'); g.lineWidth = i === sel ? 2 : 1; g.globalAlpha = i === sel ? 1 : 0.6;
      g.beginPath();
      for (let x = 0; x <= W; x += 3) { const t = x / W * dur, y = Y(plan.effMag[i] * Math.exp(-gm * t)); x ? g.lineTo(padL + x, y) : g.moveTo(padL + x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
    if (sc) { g.setLineDash([2, 3]); g.strokeStyle = css('--muted'); const y = Y(ref * E.dbToLin(-90)); g.beginPath(); g.moveTo(padL, y); g.lineTo(w - 8, y); g.stroke(); g.setLineDash([]); }
    drawCursor(g, X, padT, H, plan);
  }

  // waveform
  let waveCache = null;
  function drawWave() {
    if (!workshopOpen()) return;
    for (const id of ['wave', 'onset']) {
      const cv = $(id), { g, w, h } = prep(cv);
      g.clearRect(0, 0, w, h);
      const mid = h / 2;
      g.strokeStyle = css('--line'); g.beginPath(); g.moveTo(0, mid + 0.5); g.lineTo(w, mid + 0.5); g.stroke();
      if (!viewPCM) { g.fillStyle = css('--muted'); g.textAlign = 'left'; g.fillText('rendering…', 8, 12); continue; }
      const r = viewPCM, N = id === 'wave' ? r.L.length : Math.min(r.L.length, Math.round(0.04 * r.rate));
      let peak = 1e-9; for (let i = 0; i < r.L.length; i += 7) peak = Math.max(peak, Math.abs(r.L[i]));
      const k = (h / 2 - 4) / peak;
      g.fillStyle = css('--accent'); g.strokeStyle = css('--accent');
      if (id === 'wave') {
        if (!waveCache || waveCache.r !== r || waveCache.w !== w) {
          const mm = new Float32Array(w * 2);
          for (let x = 0; x < w; x++) { const a = Math.floor(x * N / w), b = Math.max(a + 1, Math.floor((x + 1) * N / w)); let lo = 0, hi = 0; for (let i = a; i < b; i++) { const v = r.L[i]; if (v < lo) lo = v; if (v > hi) hi = v; } mm[2 * x] = lo; mm[2 * x + 1] = hi; }
          waveCache = { r, w, mm };
        }
        const mm = waveCache.mm;
        for (let x = 0; x < w; x++) g.fillRect(x, mid - mm[2 * x + 1] * k, 1, Math.max(1, (mm[2 * x + 1] - mm[2 * x]) * k));
        drawCursor(g, (t) => w * t * r.rate / N, 0, h, null);
      } else {
        g.beginPath();
        for (let x = 0; x < w; x++) { const i = Math.floor(x * N / w); const y = mid - r.L[i] * k; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.lineWidth = 1.2; g.stroke();
        g.fillStyle = css('--muted'); g.textAlign = 'right'; g.fillText('0–40 ms', w - 6, 10);
      }
    }
  }
  function drawCursor(g, X, top, H) {
    if (!ctx || !lastVoice || lastVoice.stopped || lastVoice.slot !== state.active) return;
    const t = ctx.currentTime - lastVoice.t0;
    if (t < 0 || t > lastVoice.length) return;
    g.strokeStyle = css('--ink'); g.lineWidth = 1; g.beginPath(); g.moveTo(X(t) + 0.5, top); g.lineTo(X(t) + 0.5, top + H); g.stroke();
  }

  // ---------------- strike disc ----------------
  // Tap: strike, firmer toward the rim (force for this sound only). Drag: set the bell's usual
  // force, drawn as a faint ring; Space and Enter strike with it. The glow follows the real
  // output level; a thin arc around the rim fills over the bell's length.
  const FMIN = -24, FMAX = 6;
  const forceAt = (u) => Math.round((FMIN + (FMAX - FMIN) * Math.min(1, Math.max(0, u))) * 2) / 2;
  const radiusOf = (db) => Math.min(1, Math.max(0, (db - FMIN) / (FMAX - FMIN)));
  let ripples = [], discDrag = null, peakLevel = 1e-9, smooth = 0;
  function discPoint(ev) {
    const r = $('padCanvas').getBoundingClientRect(), R = r.width / 2 - 6;
    const x = ev.clientX - r.left - r.width / 2, y = ev.clientY - r.top - r.height / 2;
    return { x, y, u: Math.hypot(x, y) / R, inside: Math.hypot(x, y) <= R + 4 };
  }
  function ringPad(touch, at) { ripples.push({ t: performance.now(), at: at || null }); peakLevel = 1e-9; }
  const levelBuf = new Float32Array(1024);
  function drawPad() {
    const cv = $('padCanvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1), side = cv.clientWidth;
    if (!side) return;
    if (cv.width !== Math.round(side * dpr)) { cv.width = cv.height = Math.round(side * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = side / 2, R = c - 6, p = patch();
    let level = 0;
    if (analyser) { analyser.getFloatTimeDomainData(levelBuf); let e = 0; for (const v of levelBuf) e += v * v; level = Math.sqrt(e / levelBuf.length); }
    peakLevel = Math.max(peakLevel, level);
    const target = level > 1e-7 ? Math.min(1, Math.max(0, (E.linToDb(level / peakLevel) + 60) / 60)) : 0;
    smooth += (target - smooth) * 0.25;
    g.clearRect(0, 0, side, side);
    // the bronze face
    const face = g.createRadialGradient(c * 0.82, c * 0.72, R * 0.05, c, c, R);
    face.addColorStop(0, css('--surface')); face.addColorStop(1, css('--sunk'));
    g.fillStyle = face; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
    // glow: the real sound, dimming along its decay
    if (smooth > 0.002) {
      const glow = g.createRadialGradient(c, c, 0, c, c, R);
      glow.addColorStop(0, css('--accent')); glow.addColorStop(1, 'transparent');
      g.globalAlpha = 0.5 * smooth * smooth; g.fillStyle = glow; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    // faint tool marks: concentric turning lines, as on a lathe-finished bowl
    g.strokeStyle = css('--accent'); g.lineWidth = 1;
    for (let k = 1; k <= 3; k++) { g.globalAlpha = 0.07; g.beginPath(); g.arc(c, c, R * k / 4, 0, 7); g.stroke(); }
    // the usual force
    if (p.mallet) { g.globalAlpha = discDrag && discDrag.moved ? 0.8 : 0.28; g.setLineDash([2, 5]); g.beginPath(); g.arc(c, c, Math.max(3, R * radiusOf(p.mallet.strengthDb)), 0, 7); g.stroke(); g.setLineDash([]); }
    g.globalAlpha = 1;
    // rim
    g.strokeStyle = css('--accent'); g.globalAlpha = 0.35 + 0.4 * smooth; g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, R, 0, 7); g.stroke(); g.globalAlpha = 1;
    // ripples from each strike
    const now = performance.now(), still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ripples = ripples.filter((r) => now - r.t < 3200);
    if (!still) for (const r of ripples) {
      const u = (now - r.t) / 3200, at = r.at || { x: 0, y: 0 };
      g.save(); g.beginPath(); g.arc(c, c, R, 0, 7); g.clip();
      g.strokeStyle = css('--accent'); g.lineWidth = 1.2;
      for (const k of [0, 0.12, 0.24]) { const uu = u - k; if (uu <= 0) continue; g.globalAlpha = (1 - uu) * 0.45; g.beginPath(); g.arc(c + at.x, c + at.y, R * 1.6 * Math.sqrt(uu), 0, 7); g.stroke(); }
      g.restore();
    }
    g.globalAlpha = 1;
    // the ring is the clock: an arc around the rim over the bell's length
    const v = lastVoice, t = ctx && v && !v.stopped ? ctx.currentTime - v.t0 : -1;
    const ringing = v && t >= 0 && t <= v.length && v.slot === state.active;
    if (ringing) {
      g.strokeStyle = css('--accent'); g.globalAlpha = 0.6; g.lineWidth = 2;
      g.beginPath(); g.arc(c, c, R + 3, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * t / v.length); g.stroke(); g.globalAlpha = 1;
      const s = Math.floor(t);
      $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    } else if ($('timer').textContent) $('timer').textContent = '';
  }
  function bindPad() {
    const cv = $('padCanvas');
    cv.addEventListener('pointerdown', (ev) => {
      const pt = discPoint(ev); if (!pt.inside) return;
      ev.preventDefault(); cv.focus({ preventScroll: true }); cv.setPointerCapture(ev.pointerId);
      discDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, pt };
    });
    cv.addEventListener('pointermove', (ev) => {
      if (!discDrag || ev.pointerId !== discDrag.id) return;
      if (!discDrag.moved && Math.hypot(ev.clientX - discDrag.x, ev.clientY - discDrag.y) < 6) return;
      const p = patch(); if (!p.mallet) return;
      discDrag.moved = true;
      p.mallet = Object.assign({}, p.mallet, { strengthDb: forceAt(discPoint(ev).u) });
      syncControls();
    });
    const end = (ev) => {
      if (!discDrag) return;
      const d = discDrag; discDrag = null;
      if (d.moved) { changed(); return; }
      if (ev.type === 'pointercancel') return;
      const p = patch();
      if (p.mallet) strike(null, { strengthDb: forceAt(d.pt.u) }, { x: d.pt.x, y: d.pt.y });
      else strike();
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); strike(); return; }
      const p = patch(); if (!p.mallet) return;
      const step = { ArrowUp: 1.5, ArrowDown: -1.5 }[ev.key];
      if (!step) return;
      ev.preventDefault();
      p.mallet = Object.assign({}, p.mallet, { strengthDb: Math.min(FMAX, Math.max(FMIN, p.mallet.strengthDb + step)) });
      changed();
    });
  }
  let lastCursorDraw = 0;
  function frame(now) {
    drawPad();
    if (workshopOpen() && lastVoice && !lastVoice.stopped && now - lastCursorDraw > 66) { lastCursorDraw = now; drawDecay(); drawWave(); }
    requestAnimationFrame(frame);
  }

  // ---------------- toast ----------------
  let toastTimer = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200); }

  // ---------------- wiring ----------------
  // ---------------- the room and the Workshop as overlays, for the score app ----------------
  let openWorkshop = null, workshopDone = null, roomDone = null;
  // mode 'player': one bell to strike (name, disc, X). mode 'room': the instrument, with mallets, bells and the Workshop.
  function openRoom(p, mode, done) {
    if (p) setPatch(p, 'A');
    if (state.active !== 'A') setActive('A');
    $('room').classList.toggle('player', mode === 'player');
    $('room').hidden = false; document.body.style.overflow = 'hidden';
    roomDone = done || null;
    requestAnimationFrame(() => { drawPad(); $('padCanvas').focus({ preventScroll: true }); });
  }
  function closeRoom() {
    hush();
    $('room').hidden = true; document.body.style.overflow = '';
    const done = roomDone; roomDone = null;
    if (done) done(clone(patch()));
  }
  // renders made ahead, then struck on the audio clock
  function prepare(p) {
    ensureAudio();
    const aud = emptyAudition(), key = keyOf(p, aud, ctx.sampleRate);
    const hit = cache.get(key);
    if (hit) return Promise.resolve(hit);
    const j = render(atUnitForce(p), ctx.sampleRate, aud, { firstChunk: 96000, chunk: 192000 });
    return j.promise.then((r) => { remember(key, r); return cache.get(key); });
  }
  function strikeAt(p, when) {
    ensureAudio();
    const hit = cache.get(keyOf(p, emptyAudition(), ctx.sampleRate));
    if (!hit) return null;
    let plan;
    try { plan = E.compile(atUnitForce(p), ctx.sampleRate, emptyAudition()); } catch (_) { return null; }
    const v = makeVoice(p, plan, { plain: true });
    v.t0 = Math.max(ctx.currentTime, when);
    schedule(v, hit.L, hit.R, 0); v.done = true;
    return v;
  }
  function level() {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(levelBuf); let e = 0; for (const x of levelBuf) e += x * x;
    return Math.sqrt(e / levelBuf.length);
  }
  // The silent switch mutes Web Audio ("ambient") but not media elements ("playback"). A silent
  // <audio> looping from the first touch moves the whole page to the playback session, so bells
  // sound with the switch on silent. It pauses while the page is hidden.
  let keepAlive = null;
  function silentWav() {
    const rate = 8000, n = rate / 2, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) v.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  function holdPlaybackSession() {
    if (!keepAlive) {
      keepAlive = document.createElement('audio');
      keepAlive.src = silentWav(); keepAlive.loop = true; keepAlive.preload = 'auto';
      keepAlive.setAttribute('playsinline', ''); keepAlive.setAttribute('x-webkit-airplay', 'deny');
      document.body.appendChild(keepAlive); keepAlive.hidden = true;
    }
    if (keepAlive.paused && document.visibilityState === 'visible') keepAlive.play().catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (keepAlive && document.visibilityState === 'hidden' && !document.querySelector('#player:not([hidden])')) keepAlive.pause(); });
  const unlock = () => { ensureAudio(); holdPlaybackSession(); };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach((t) => window.addEventListener(t, unlock, { capture: true, passive: true }));
  window.Bells = {
    openPlayer: (p, done) => openRoom(p, 'player', done),
    openRoom: () => openRoom(null, 'room'),
    workshop: (p, done) => { setPatch(p, 'A'); setActive('A'); workshopDone = done; openWorkshop(true); },
    setLibrary: (lib) => { library = lib; syncLibrary(); },
    prepare, strikeAt, level, hush, stopAll,
    audio: () => ensureAudio(),
    now: () => (ctx ? ctx.currentTime : 0),
    measure: (bell) => E.measure(bell),
    noteName, dynamic, malletName, fmtS, MALLETS: P.MALLETS,
    toast,
  };

  function init() {
    buildControls(); buildAblate(); bindSpectrum();
    bindPad(); buildMallets();
    openWorkshop = (open) => {
      $('workshop').hidden = !open;
      document.body.style.overflow = open || !$('room').hidden ? 'hidden' : '';
      if (open) { drawSpectrum(); drawDecay(); drawWave(); $('workshopClose').focus(); }
      else {
        if (!$('room').hidden) $('workshopOpen').focus();
        const done = workshopDone; workshopDone = null;
        if (done) done(clone(patch()));
      }
    };
    $('roomClose').addEventListener('click', closeRoom);
    $('workshopOpen').addEventListener('click', () => openWorkshop(true));
    $('workshopClose').addEventListener('click', () => openWorkshop(false));
    $('wsStrike').addEventListener('click', () => strike());
    document.querySelectorAll('details.look').forEach((d) => d.addEventListener('toggle', () => { drawSpectrum(); drawDecay(); drawWave(); }));
    document.querySelectorAll('[data-strike]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); strike(b.dataset.strike); }));
    document.querySelectorAll('.slot').forEach((el) => el.addEventListener('click', (e) => { if (!e.target.closest('input,button')) setActive(el.dataset.slot); }));
    for (const s of ['A', 'B']) {
      $('name' + s).addEventListener('focus', () => { if (state.active !== s) setActive(s); });
      $('name' + s).addEventListener('change', (e) => { const p = state.slots[s]; p.bell = Object.assign({}, p.bell, { name: e.target.value.trim() || p.bell.name }); changed(); });
    }
    $('hush').addEventListener('click', () => hush());
    $('master').addEventListener('input', setMaster);
    $('copyAB').addEventListener('click', () => { setPatch(state.slots.A, 'B'); toast('Copied A to B'); });
    $('copyBA').addEventListener('click', () => { setPatch(state.slots.B, 'A'); toast('Copied B to A'); });
    $('vary').addEventListener('click', () => {
      const bell = E.varyBell(patch().bell, state.varySeed++);
      setBell(bell); toast('Made ' + bell.name);
    });
    $('reset').addEventListener('click', () => {
      const p = patch(), b = builtInOf(p);
      p.shaping = {};
      if (b && p.mallet) p.mallet = Object.assign({}, b.mallet);
      changed(); toast('Shape reset');
    });
    $('keep').addEventListener('click', keep);
    $('importFile').addEventListener('change', (e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; });
    $('exportWav').addEventListener('click', exportWav);
    $('exportJson').addEventListener('click', () => { const p = patch(); saveFile(slug(p.bell.name) + '.json', new Blob([patchJson(p)], { type: 'application/json' })); });
    ['exRate', 'exBits', 'exCh', 'exLevel', 'exMax', 'exRoom'].forEach((id) => $(id).addEventListener('change', syncExport));
    $('scales').addEventListener('change', (e) => { state.scales = e.target.checked; drawSpectrum(); drawDecay(); });
    $('bench').addEventListener('toggle', () => { drawWave(); });
    $('modeTable').addEventListener('click', onTable);
    $('modeTable').addEventListener('change', onTableEdit);
    $('addMode').addEventListener('click', addMode);
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input,select,textarea')) return;
      if ($('room').hidden && $('workshop').hidden) return;      // the bells only listen while open
      if (e.code === 'Escape' && !$('workshop').hidden) { $('workshopClose').click(); return; }
      if (e.code === 'Escape' && !$('room').hidden) { closeRoom(); return; }
      if (e.code === 'Space') { e.preventDefault(); strike(); }
      if (e.code === 'Escape') hush();
      if (e.key === 'a' || e.key === 'A') strike('A');
      if (e.key === 'b' || e.key === 'B') strike('B');
    });
    const redraw = () => { drawSpectrum(); drawDecay(); drawWave(); };
    window.addEventListener('resize', redraw);
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
    new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    changed();
    requestAnimationFrame(frame);
  }
  init();
})();
