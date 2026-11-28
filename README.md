# Bellsynth

Struck bells for meditation, synthesized in the browser.

Every sound Bellsynth makes is a sum of damped resonances, the modes of a bell. Each mode has a
frequency, a ring time and a level, and nearby pairs of modes beat against each other the way a
real bowl shimmers. There are no samples and no oscillators pretending to be bells: one modal
renderer plays every bell, and different bells are different sets of modes.

It is an experimental instrument rather than a finished timer. The point is to explore which
bells are beautiful enough to sit with.

## Playing it

Bellsynth is a single HTML page with no server and no dependencies. Build it, then open the page:

```sh
./build.sh          # writes dist/bellsynth.html
open dist/bellsynth.html
```

- Pick a bell from the library: Earth, Presence, Stillness, Mountain, Awakening, Breath,
  Sanctuary or Moonwater.
- **Strike pad.** Tap anywhere to strike: left to right runs from a soft mallet to a hard one,
  bottom to top from quiet to loud. Drag the ring to set the bell's own mallet, which is the
  one that Space and export use.
- **Shape the bell** in its own terms: pitch, ring, highs ring, brightness, fullness,
  imperfection, shimmer, shimmer depth, force, hardness, clack, width and room. Each control
  shows the bell's real value, such as "rings 34 s" or "beats every 2.9 s". Double-click a
  control to return it to the bell as built. **Larger** and **Smaller** resize the whole bell.
- **Modes.** The table below lists every resonance, so you can edit, split, solo or mute it.
  The spectrum, decay and waveform views follow your edits.
- **Compare** two bells in slots A and B. **Vary** makes a related bell from a seed. **Save**
  keeps the bell in your browser. **Export** writes a WAV, together with the bell as JSON.
- **Ablate** lets you hear a bell without one of its mechanisms (splitting, upper modes, the
  mallet, residual, stereo, room), so you can tell what each one adds.

Keys: Space strikes, Esc stops, A and B strike each slot.

## How it works

- `src/engine.js`: the bell model, measurement, compile, the renderer, generation, the room
  impulse response, and the WAV and zip writers. It has no DOM, and it runs in the page, in a
  Worker and under node.
- `src/presets.js`: the eight built-in bells, written in the same characteristic words as the
  controls.
- `src/app.js` and `src/page.html`: the instrument.
- `DESIGN.md`: the kinds, words and verbs, and the reasons for them.

A bell is compiled into a plan, and the plan is rendered with one recursive complex oscillator
per mode. The two stereo channels share each mode's state, and the mallet's pulse is injected
into it. Characteristics are targets measured against the bell's own modes: a shaped bell that
"rings 20 s" stays at 20 s after you edit its modes.

## Tests

```sh
node --test tests/*.test.js
```

The tests check the renderer against the analytical solution, damping, beating, excitation as
convolution, long-decay stability, stereo, Nyquist handling, determinism, WAV round trips and
the characteristic targets. A regression test holds the built-in bells to their original sound.
The suite runs in about 0.2 seconds.

## Status

The first milestone is in place. Recording analysis, which turns a real bell recording into
editable modes, is next.

## License

Bellsynth is released under the [Peer Production License](LICENSE), a copyfarleft licence.
Commons-based and non-profit use is free. Commercial use is allowed for worker-owned
businesses and collectives, and others need permission.
