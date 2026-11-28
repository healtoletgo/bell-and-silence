# Bell & Silence

**Meditation timer.** Open it at **https://shawn-vincent.github.io/bell-and-silence/**.

A practice is a score: a thin line of bells and silences, with texts,
images and sounds where you want them. Open one, choose how long, and press play.

Every bell is synthesized in the browser from its resonances. There are no recordings: each
bell is a set of damped modes that beat against each other the way a real bowl shimmers, and
one renderer plays them all.

## Practising

- **Open** a practice: Sit, Morning sit, Guided sit, Open eyes, or one you kept. Set its length
  at the top and press play.
- **Time bends around the bells.**
  - A silence set to *fill the time* stretches or shrinks, so the closing bell always lands at
    the end.
  - Reminders in a brace repeat as many whole times as fit, up to their count (5× means up to
    five).
  - A silence of *2–5 min* is chosen by chance each time.
- **Playing** shows a quiet sky. The sun crosses it over the length of the practice and sets
  behind the hills at the end. When a bell strikes, sound arcs rise from the sun. Close with ×.

## Composing

- **Add** with +: tap a piece to add it before the closing bell, or drag it to the exact place,
  including inside a brace.
- **Tap** any piece to change it. Every piece is *based on* one in the catalog and remembers
  only what you changed: a • marks a change, and Restore takes it back. Choose another *Based
  on* to start that piece afresh.
- **Move** a piece by dragging it. Drag it onto the trash to remove it.
- **Keep** saves any piece, or the whole practice, to the catalog, so other practices can use
  it.
- **Bells** opens the bell instrument: strike a bell on its disc, choose a mallet, and shape
  it in the Workshop (pitch, ring, brightness, shimmer, the room, and every partial).

## Running it

Bell & Silence is a single HTML page with no server and no dependencies.

```sh
./build.sh                  # writes dist/bell-and-silence.html
open dist/bell-and-silence.html
```

Every push to main runs the tests, builds the page and publishes it to GitHub Pages
(`.github/workflows/pages.yml`).

On iPhone and iPad, bells play with the silent switch on: the page asks for the playback audio
session.

## How it is made

- `src/score.js`: the model.
  - Every piece is an object with a prototype. Properties inherit live, a local change
    overrides one property, and Restore removes the override.
  - A score is an object whose contents are a list of objects; repetition is one of its
    properties.
  - Time is laid out like a page:
    1. Mandatory content is placed first.
    2. Repeats take whole iterations that fit.
    3. Fills share the rest.
    4. The closing content is anchored to the end.
- `src/catalog.js`: the built-in bells, silences, texts, images and practices.
- `src/studio.js`: the home page, the score editor, the catalog, the property sheet and the
  player.
- `src/engine.js`: the bell engine. It covers measurement, compilation, a modal renderer (one
  recursive complex oscillator per mode), bell generation, room impulses, and the WAV writer.
  It has no DOM, and it runs in the page, in a Worker and under node.
- `src/presets.js` and `src/app.js`: the built-in bells, and the bell instrument with its
  Workshop.
- `DESIGN.md`: the words, kinds and rules, and the reasons for them, including the brand.

## Tests

```sh
node --test tests/*.test.js
```

The suite runs in about half a second. It covers:
- **The engine:** the analytical solution, damping, beating, convolution, long-decay
  stability, stereo, Nyquist handling, determinism, and WAV round trips.
- **The bells:** a regression test that holds the built-in bells to their original sound.
- **The score model:**
  - live inheritance, Restore and Based on
  - copying an inherited list on its first edit
  - cycles
  - the spec's 30-minute example (bells at 0:00, 6:30, 10:30, 14:30, 18:30, 22:30 and 30:00)
  - end anchoring, random lengths, and repeats inside repeats

## Brand

Forest, sage, leaf, gilded, plum, sand and cloud. Montserrat, with Lato for accents. The mark
is two leaves under a gilded sun.

## License

Bell & Silence is released under the [Peer Production License](LICENSE), a copyfarleft
licence. Commons-based and non-profit use is free. Commercial use is allowed for worker-owned
businesses and collectives, and others need permission.
