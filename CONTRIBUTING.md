# Contributing to Spindle City

Thanks for taking a look. This is a small, static browser game, so the loop is short: edit a file in
`dist/`, reload the page, run the tests.

## Quick start

```sh
git clone https://github.com/Sdefendre/spindle-city.git
cd spindle-city
python3 -m http.server 8000 -d dist
# then open http://localhost:8000
```

`npx serve dist` works too. Local play requires no build or dependency installation. The source
in `dist/` is a complete static site. ES modules need an HTTP origin, so opening `index.html` directly
from disk will not work. WebGL 2 is required.

Tests use the Node.js built-in runner (Node 22):

```sh
node --test tests/*.mjs
```

## Preview the Pages release

Pages uses a pinned esbuild package under `scripts/release/` to reduce requests on a cold visit.
The release tool writes a content-hashed module and compact Boston map, then updates the staged
HTML. Chat and speech weights stay outside the bundle. CI checks the compressed size and compares
all decoded map data with the source. To preview the same packaging, run

```sh
stage=$(mktemp -d)
cp -R dist/. "$stage/"
npm ci --prefix scripts/release --ignore-scripts --no-audit --no-fund
node scripts/release/pack.mjs "$stage"
python3 -m http.server 8768 -d "$stage"
```

Rebuild compact characters with `python3 scripts/pack-characters.py` if the original rigs change.
It uses Pillow and cwebp. Rebuild the recorded speech with `scripts/voices/render.py` after changing
spoken lines. Both sets of generated assets are checked in.

## How the code is organised

The module map and the boot order are in the [README](README.md#architecture). Two rules matter most:

- **New features go in new modules.** `play3d.js` is dense one-line code shared by parallel work. Add
  your feature as its own module (see `extras.js`) and hook it through the context object on the last
  line of `play3d.js`, adding only small getters there if you need more state.
- **Bump `VERSION` in `dist/sw.js`** whenever you change a shipped file. The service worker only
  replaces its cache when the version changes, so an unbumped change can appear stale for players.

Datasets are generated offline by the scripts in `scripts/` from OSM API extracts in an ignored `data/`
directory. Do not hand-edit the generated map assets.

## Code style

- Plain ES modules, single quotes, semicolons, one-space indentation, no spaces inside braces:
  `{a,b}`. Match the file you are editing.
- Do not reformat a dense existing file inside a feature PR. It hides the real change and conflicts
  with parallel work.
- Prefer small, named functions in new modules and keep side effects at the edges.
- No frameworks and no dependencies unless there is no reasonable alternative. If you add one, vendor
  it under `dist/vendor/` with its license file and record it in the README tech stack.
- Keep accessibility in mind: buttons get labels, status text uses `role="status"`, and new overlays
  need keyboard focus handling.

## Performance budget

The game targets **60 fps on desktop** and **30+ fps on iPhone**, without regressing either. That is a
budget, not a measured claim.

- Respect the existing quality presets (`auto`, `high`, `balanced`, `mobile`) and scale any new cost
  per tier: fewer instances, smaller textures, shorter draw distance, no extra full-screen passes on
  mobile.
- Measure before you claim. Use the browser's performance tools, and use `?lights=off` to compare the
  night lamp pass. Report what you measured, on what device, and how.
- Do not add network requests to third-party hosts. Everything is served with the game.

## Asset and licensing rules

- No copyrighted or trademarked third-party content: no GTA names, assets, music or logos, no real
  police department branding, and no real brand names on new vehicles.
- Third-party assets must be CC0, CC-BY, MIT or equivalent, and you must record the source, author,
  license and any changes in `CREDITS.md` or `dist/assets/visual-sources.json`, next to the asset.
- Prefer procedural geometry and WebAudio-synthesized sound.
- No personal details about the repository owner in code, docs, commits or pull requests beyond what
  is already public.

## Tests

Every new piece of pure logic, especially a state machine (missions, wanted level, damage), needs a
`node:test` file under `tests/`. Tests must not need a browser or a network connection.

```sh
node --test tests/*.mjs
```

If you change a pure module, run the whole suite. Do not edit a test to make a failing behaviour pass
unless the test itself encodes the old behaviour.

## Pull requests

Small PRs get reviewed faster. One feature or fix per PR, a clear title, and a body that answers:

1. What changed and why.
2. How you tested it, with the exact commands.
3. What you did **not** verify.

### Proof for gameplay and UI changes

Screenshots are part of the change, not decoration.

- Capture **Before** (current `main`) and **After** at the same view, from the real game.
- Desktop at **1280×800** and mobile at **390×844** with touch emulation.
- Commit them under `docs/evidence/<feature>/{before,after}/` and embed them in the PR with
  commit-SHA raw URLs:
  `https://github.com/Sdefendre/spindle-city/blob/<sha>/docs/evidence/<feature>/after/desktop.png?raw=true`
- Add a short clip (mp4 or webm, under 8 MB) committed the same way.
- Confirm the browser console has no new errors on either viewport.
- If the After image does not clearly show the feature, fix it and re-shoot. Do not claim done without
  real proof.

Docs-only PRs skip the screenshots but still say "no game code changed".

## Reporting bugs and proposing work

Use the issue templates. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a
public issue. Be decent to each other; the [Code of Conduct](CODE_OF_CONDUCT.md) applies to every
space connected to this project.
