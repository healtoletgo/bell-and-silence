# Bellsynth

Struck bells for meditation, synthesized in the browser.

Every sound Bellsynth makes is a sum of damped resonances, the modes of a bell. Each mode has a
frequency, a ring time and a level, and nearby pairs of modes beat against each other the way a
real bowl shimmers. There are no samples and no oscillators pretending to be bells: one modal
renderer plays every bell, and different bells are different sets of modes.

It is an experimental instrument rather than a finished timer. The point is to explore which
bells are beautiful enough to sit with.

## Bell & Silence

The page opens on **Bell & Silence**, a meditation app built on these bells. A practice is a
score: a thin line of bells, silences, texts, images and sounds, with braces around the parts
that repeat.

- **Open** a practice, set its length at the top, and press play. Silences marked to fill the
  time stretch or shrink so the closing bell lands at the end. Repeats run as many whole times
  as fit.
- **Add** pieces with +: tap one to add it, or drag it into place, including inside a brace.
- **Tap** anything to change it. Every piece is based on a catalog entry and remembers what you
  changed; Restore undoes one change. Drag a piece to move it, or onto the trash to remove it.
- **Keep** saves any piece, or the whole practice, to the catalog.
- **Bells** opens the bell instrument and its Workshop, as before.

`src/score.js` is the model: prototype objects with live inheritance, and the time layout.
`src/catalog.js` holds the built-in pieces, and `src/studio.js` is the editor and the player.

## Playing it

Bellsynth is a single HTML page with no server and no dependencies. Build it, then open the page:

```sh
./build.sh          # writes dist/bellsynth.html
open dist/bellsynth.html
```

The page opens as one bell: its name, a line about it, and a round disc to strike.

- **Strike** by tapping the disc. Tap nearer the rim to strike more firmly. Drag across the disc
  to set the bell's usual force, shown as a faint ring; Space strikes with it. While the bell
  rings, the disc glows with the real sound and dims as the sound fades, and a thin arc around
  the rim fills over the length of the ring.
- **Choose a mallet** (padded, felt, leather, soft wood, hard wood, metal) and a **bell**
  (Earth, Presence, Stillness, Mountain, Awakening, Breath, Sanctuary, Moonwater, and any you
  have kept).
- **Hush** lets the sound fade over two seconds.
- The **Workshop** holds everything else, in plain words first:
  - **Shape**: the bell in its own terms (pitch, ring, highs ring, brightness, fullness,
    imperfection, shimmer, shimmer depth, force, hardness, clack, width, room), with Larger,
    Smaller, "Make a related bell" and "Return to as built". Each control shows the bell's
    real value, such as "rings 34 s". Double-click a control to return it to the bell as built.
  - **Partials** and **The ring**: pictures of the bell's partials and of how it fades.
  - **Compare** two bells side by side.
  - **Kept bells**, kept in your browser, and bringing in a bell file.
  - **Recording**: a WAV of one strike, with the bell file beside it.
  - **Measurements and modes**, closed by default: the numbers, scales on the pictures, the
    waveform, and every mode, to edit, split, solo or mute, with "hear without" to switch off
    one mechanism at a time.

Keys: Space strikes, Esc hushes, A and B strike each slot.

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
