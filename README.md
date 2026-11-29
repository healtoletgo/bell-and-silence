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

Bell & Silence is one HTML page with no server. The page itself has no runtime dependencies; it is
written in strict TypeScript and built with esbuild. You need Node 22.18 or later, which runs
TypeScript directly.

```sh
npm install
npm run build     # dist/bell-and-silence.html (the artifact) and dist/site/index.html (the site)
npm run dev       # rebuild on every change
open dist/site/index.html
```

Every push to main runs `npm run check`, builds the page and publishes it to GitHub Pages
(`.github/workflows/pages.yml`).

On iPhone and iPad, bells play with the silent switch on: from the first touch the page holds the
playback audio session.

## Checking it

```sh
npm run check     # types, lint, tests and the build, timed against a 2-minute budget
npm run typecheck # tsc, every strict option on
npm run lint      # Biome: TypeScript, CSS and the page's HTML; warnings fail
npm run format    # Biome's fixes and formatting
npm test          # node:test, about half a second
```

`check` runs in about a second. It says when it goes over its budget, and it fails if any check
fails.

The tests cover:
- **The engine:** the analytical solution, damping, beating, convolution, long-decay
  stability, stereo, Nyquist handling, determinism, and WAV round trips.
- **The bells:** a regression test that holds the built-in bells to their original sound.
- **The score model:**
  - live inheritance, Restore and Based on
  - copying an inherited list on its first edit
  - cycles, and "as many as fit" surviving being kept
  - the spec's 30-minute example (bells at 0:00, 6:30, 10:30, 14:30, 18:30, 22:30 and 30:00)
  - end anchoring, random lengths, and repeats inside repeats
- **The catalog:** every built-in derives from a kind, and every practice fits its length.
- **The page:** every element the code looks up by id is in the page once, with the right tag.

## How it is made

- `src/engine/`: the bell engine, with no DOM, so it runs in the page, in the render worker and
  under node. One module per job:
  - `types` names a bell, a mallet, shaping and a plan
  - `measure` reads a bell's characteristics
  - `compile` turns a patch into a plan
  - `render` is the modal renderer: one recursive complex oscillator per mode
  - `generate` makes bells from templates
  - also `room`, `residual`, `wav`, `zip` and `math`
- `src/score/`: the model.
  - Every piece is an object with a prototype. Properties inherit live, a local change
    overrides one property, and Restore removes the override.
  - Each property has one type, in every kind that has it (`types.ts`).
  - A score is an object whose contents are a list of objects; repetition is one of its
    properties: once, up to n times, or as many as fit.
  - Time is laid out like a page:
    1. Mandatory content is placed first.
    2. Repeats take whole iterations that fit.
    3. Fills share the rest.
    4. The closing content is anchored to the end.
- `src/catalog.ts` and `src/presets.ts`: the built-in bells, silences, texts, images and
  practices.
- `src/bells/`: the bell instrument and its Workshop:
  - `audio` (the context, the iOS unlock), `play` (the render worker, the cache, voices)
  - `state` (slots and the change pipeline)
  - `controls`, `views` (pictures and the mode table), `library` (kept bells, files, export)
  - `disc`, the strike disc
- `src/studio/`: the home page, the practice editor (`notation`), the catalog and property sheet
  (`sheet`), drag and drop, media, the player, and the store with undo.
- `src/dom.ts`: every element id in the page with its tag; `src/page.html` and
  `src/styles.css`.
- `scripts/build.ts` and `scripts/check.ts`: the build and the checks, in TypeScript too.
- `DESIGN.md`: the words, kinds and rules, and the reasons for them, including the brand.

## Brand

Forest, sage, leaf, gilded, plum, sand and cloud. Montserrat, with Lato for accents. The mark
is two leaves under a gilded sun.

## License

Bell & Silence is released under the [Peer Production License](LICENSE), a copyfarleft
licence. Commons-based and non-profit use is free. Commercial use is allowed for worker-owned
businesses and collectives, and others need permission.
