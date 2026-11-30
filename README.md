# Bell & Silence

**Meditation timer.** Open it at **https://shawn-vincent.github.io/bell-and-silence/**.

A practice is a score: a thin line of bells and silences, with texts,
images and sounds where you want them. Open one, choose how long, and press play.

Every bell is synthesized in the browser from its resonances. There are no recordings: each
bell is a set of damped modes that beat against each other the way a real bowl shimmers, and
one renderer plays them all.

## Practising

- **Open** a practice from Home: Sit, Breathe, Short reset, Sit with a halfway bell, Body scan,
  Loving-kindness, Mindfulness bell, Work and rest, Wind-down, Gazing, Sit with micropractices,
  or one of your own. Set its **Duration** at the top and press Play.
- **Duration** is one pill, − value ▾ +. Type `20m`, `1h 30m`, a range such as `20–30m`, or
  `fill`; or choose the form from ▾ (Exactly, Between, Fill). A practice of a range takes a
  duration between its ends, chosen each time it is played.
- **Time bends around the bells.**
  - A silence that *fills* stretches or shrinks, so the closing bell always lands at the end.
  - A repeat plays as many whole times as fit, up to its count (5× means up to five; ∞, as many
    as fit).
  - A silence of *2–5 min* is chosen by chance each time.
  - The timeline marks START and END with their times. A duration too short is drawn on the
    score: a red bar where it ends, what cannot do its job in red, and Play red and disabled.
- **Playing** shows a quiet sky, by day or by night. By day the sun crosses it over the practice
  and sets at the end; by night tonight's moon does. When a bell strikes, sound arcs rise from
  it. Close with ×.
- **Day and night:** the sun or moon at the top right of Home switches the app's colours and the
  sky a session plays under. Until it is used, the device decides.

## Composing

- **Add** with +: tap a piece to add it before the closing bell, or drag it to the exact place,
  including inside a score within the score.
- **Tap** any piece to open its sheet. Every piece is *based on* one in the catalog and keeps
  only what you change: a dot marks a changed property (tap it to restore that one), and the
  strip of its kin under the name chooses another to be based on.
- **More (…)**, beside Play on a practice and in every sheet, holds Save as your own, Restore,
  Duplicate and Delete. A built-in you change becomes a draft until you save it under a name.
- **Move** a piece by its grip (the six dots beside the selected one). Drag it onto the trash to
  delete it. Every change can be undone (Ctrl/⌘-Z, or Undo in its message).
- **Bells** are pieces too: a bell's sheet strikes it with Play, and its folds hold the rest (Tone,
  Room, Partials, Pictures, File). The Bells section's + imports a bell file.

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
npm run lint      # Biome: TypeScript, JSON, CSS and the HTML (linted, not formatted); warnings fail
npm run format    # Biome's fixes and formatting
npm test          # node:test, about a second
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
  - end anchoring, random durations, and repeats inside repeats
- **The catalog:** every built-in derives from a kind, and every practice fits its duration.
- **The page:** every element the code looks up by id is in the page once, with the right tag.
- **Failures:** no catch drops an error without a `quiet:` comment saying why (DESIGN.md, "When
  something goes wrong").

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
- `src/bells/`: the bells, shown and struck in a sheet:
  - `audio` (the context, the volumes, the iOS unlock), `play` (the render worker, the cache,
    voices), `worker` and `protocol` (the worker and its messages)
  - `state` (the bell shown and the change pipeline), `strike`
  - `controls`, `views` (pictures and the mode table), `files` (bell files in, recordings out)
- `src/physio/`: the simulated breath and heartbeat that a practice's breaths guide.
- `src/studio/`: Home, the practice editor (`notation`), the catalog and the sheet (`sheet`),
  drag and drop, media, the player with its scenes and sky, and the store with undo.
- `src/dom.ts`: every element id in the page with its tag, the toast, and `fail` (every failure's
  message); `src/uncaught.ts` the last resort for anything not caught; `src/page.html`,
  `src/head.html` and `src/styles.css`.
- `src/guide/`: the style guide, built from the app itself (dist/site/guide).
- `scripts/build.ts` and `scripts/check.ts`: the build and the checks, in TypeScript too.
- `DESIGN.md`: the words, kinds and rules, and the reasons for them, including the brand.

## Brand

Forest, sage, leaf, gilded, plum, sand and cloud. Montserrat, with Lato for accents. The mark
is two leaves under a gilded sun.

## License

Bell & Silence is released under the [Peer Production License](LICENSE), a copyfarleft
licence. Commons-based and non-profit use is free. Commercial use is allowed for worker-owned
businesses and collectives, and others need permission.
