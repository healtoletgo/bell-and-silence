// biome-ignore-all lint/correctness/noUndeclaredVariables: it runs in the explorer's page, after the script that declares these
// Runs inside the Human Form explorer (docs/human-form/explorer.html), after its own script, and sends what the scene needs:
// the default body at rest, its rig, every labelled pose, and every route between two of them as the explorer plays it,
// sampled. It reads the explorer's own state (BODY, REST, POS, CLOTH, POSES, routes); it changes nothing the explorer keeps.
// Run by scripts/phylomorph-body.ts; the output is folded into docs/phylomorph/body.bin.
void (async () => {
  const log = (m) => fetch('/log', { method: 'POST', body: m });
  window.addEventListener('error', (e) => log(`error: ${e.message} @${e.lineno}`));
  await log('started');
  try {
    for (let n = 0; typeof ready === 'undefined' || !ready; n++) {
      if (n % 40 === 0) await log(`waiting: ${document.getElementById('loading')?.textContent ?? ''}`);
      await new Promise((r) => setTimeout(r, 50));
    }
    await log('ready');
    render = () => {};
    const FPS = 10;
    const keys = Object.keys(POSES).filter((k) => POSES[k].label);
    // a pose as the scene keeps it: the root's place, and each bone's turn in its parent's frame as fk left it (the shoulder's rhythm,
    // its helper and the face's bones included, so the scene's fk is plain)
    const take = () => {
      fk();
      const out = [WP[0][0], WP[0][1], WP[0][2]];
      for (let i = 0; i < NB; i++) {
        const p = BONES[i].parent;
        const q = p < 0 ? WQ[i] : qmul(qconj(WQ[p]), WQ[i]);
        out.push(q[0], q[1], q[2], q[3]);
      }
      return out;
    };
    const rows = { fingers: state.fingers, toes: state.toes, eyes: state.eyes, mouth: state.mouth };
    const settle = (k) => Object.assign(state, rows, POSES[k].rows || {});
    const poses = {};
    for (const k of keys) {
      settle(k);
      pose = clonePose(built(k).pose);
      poses[k] = take();
    }
    // routes: from each pose to each other, the explorer's own route, played on a clock of our own
    let clock = 0;
    performance.now = () => clock;
    const routes = {};
    for (const a of keys)
      for (const b of keys) {
        if (a === b) continue;
        route = null;
        settle(a);
        state.poseName = a;
        pose = clonePose(built(a).pose);
        fk();
        clock += 1000;
        selectPose(b);
        const frames = [take()];
        for (let n = 0; route && n < 60 * FPS; n++) {
          clock += 1000 / FPS;
          routeStep(clock);
          frames.push(take());
        }
        routes[`${a}>${b}`] = frames;
        await log(`${a}>${b} ${frames.length}`);
      }
    const arr = (a) => Array.from(a);
    const C = CLOTH.ok
      ? { pos: arr(CLOTH.pos), skin_i: arr(CLOTH.skin_i), skin_w: arr(CLOTH.skin_w), part: arr(CLOTH.part), N: CLOTH.N }
      : null;
    const out = {
      fps: FPS,
      bones: BONES.map((b) => b.name),
      parents: BONES.map((b) => b.parent),
      rest: REST.map((p) => p.slice()),
      tail: TAIL.map((p) => p.slice()),
      nbody: BODY.NBODY,
      pos: arr(POS.subarray(0, BODY.NBODY * 3)),
      skin_i: arr(BODY.skin_i.subarray(0, BODY.NBODY * 4)),
      skin_w: arr(BODY.skin_w.subarray(0, BODY.NBODY * 4)),
      part: arr(BODY.part.subarray(0, BODY.NBODY)),
      parts: BODY.H.parts,
      tri: arr(BODY.tri.subarray(0, BODY.NBT * 3)),
      cloth: C,
      labels: Object.fromEntries(keys.map((k) => [k, POSES[k].label])),
      poses,
      routes,
    };
    await fetch('/out', { method: 'POST', body: JSON.stringify(out) });
    document.title = 'BAKED';
  } catch (e) {
    await fetch('/out', { method: 'POST', body: JSON.stringify({ error: String(e?.stack ?? e) }) });
  }
})();
