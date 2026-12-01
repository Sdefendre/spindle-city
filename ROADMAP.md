# Roadmap

Spindle City is a browser game built in public. This page is the plan of record; each item below has
a GitHub issue with acceptance criteria, and items labelled `good first issue` are deliberately small.

Last reviewed: December 1, 2026.

## Where the project is

Already in the game on `main` (`15280c85`):

- A real OpenStreetMap map of two cities, Fall River and New Bedford, as separate bounded play spaces.
- On-foot third- and first-person movement, plus entering and leaving cars.
- A white electric SUV with a bicycle-model drive feel, boost and swept-box collisions.
- Ambient traffic and pedestrians, including knock-down physics.
- Minimap, full map and auto-drive GPS over a directed road graph.
- Courier jobs with cash, a day/night cycle and `N` to skip three hours (`extras.js`).
- Night streetlights as a deferred screen-space pass, with `?lights=off` for comparison.
- Gamepad support (Xbox and DualSense layouts via the W3C standard mapping) and touch controls.
- PWA manifest and service worker, plus quality presets (auto, high, balanced, mobile).

What is not there yet is listed below. Nothing in this file is a promise of a date.

## Wave 1 (now)

| # | Item | Done when |
| --- | --- | --- |
| 1 | **Open-source polish** | README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR templates, CI (syntax check plus `node:test`), roadmap issues. A separate PR proposes auto-deploying `main` to `gh-pages`; it needs the owner's approval before merge. |
| 2 | **Missions and objectives** | A mission framework and objective HUD, map waypoints by click or tap, three starter missions on real landmarks, rewards, and save/load. |
| 3 | **Wanted level and police** | Heat from crimes, a 1–5 star scale, police pursuit AI on the road graph, sirens and a lightbar, an evade/busted loop, and caps that keep mobile playable. |

Mission and police work is tracked in its own thread and does not wait on this roadmap.

## Wave 2

| # | Item | Notes |
| --- | --- | --- |
| 4 | **Performance and settings** | FPS and frame-time HUD (`F3` and `?perf`), adaptive quality tiers, and a settings menu for graphics, audio, controls and invert. Also fixes touch controls staying visible in cinematic (`C`) mode. |
| 5 | **Traffic and pedestrian AI** | Lanes, intersections and traffic lights, yielding, pedestrians that flee or react, and density tiers per quality preset. |
| 6 | **Vehicle damage and variety** | A damage model (smoke, light dents, a repair shop) and three or four original vehicle classes with per-class handling. No real brand names. |

## Wave 3

| # | Item | Notes |
| --- | --- | --- |
| 7 | **Audio** | Radio stations using CC0 or original music, engine and tyre synthesis, ambient city beds. |
| 8 | **Weather** | Rain, fog and wet roads tied to the day/night cycle. |
| 9 | **Photo mode** | Free camera, filters, and export to PNG. |
| 10 | **Side activities** | Taxi fares, time trials, and street races with local leaderboards. |

## Wave 4 (stretch)

| # | Item |
| --- | --- |
| 11 | Story mission chain with a cutscene camera |
| 12 | A few enterable interiors |
| 13 | Character customization |
| 14 | A continuous two-city road trip |
| 15 | Ghost-race sharing |
| 16 | A WebGPU renderer path behind a flag |

## Showcase extras

| Item | Notes |
| --- | --- |
| Devlog and CHANGELOG | Short, dated entries for what shipped. |
| Trailer clip and README GIF | Captured from the real build, committed under `docs/evidence/`. |
| Architecture diagram | A maintainable diagram of the module map in the README. |
| Lighthouse and performance notes | Measured on named hardware, with the method written down. Never invented. |

## Ground rules for every thread

These apply to contributions and to parallel work on this repo.

- **The repo is public and MIT.** The game is a static Three.js/WebGL2 site and `dist/` is the source: there is no `package.json` and no bundler. Tests run with `node --test tests/*.mjs`. The live site is served from the separate `gh-pages` branch.
- **Phones matter.** It must keep working on iPhone Safari with touch controls and on desktop browsers with keyboard, touch and gamepad. Target 60 fps on desktop and 30+ fps on iPhone, and scale any new cost per quality tier instead of breaking mobile.
- **Bump `VERSION` in `dist/sw.js`** whenever shipped files change.
- **New features go in new modules.** `play3d.js` is dense, shared by parallel work, and gets only minimal edits, for example getters added to the context passed to `extras.js`. Expect to rebase on `main`.
- **No third-party trademarks or copyrighted content.** No GTA names, assets, music or logos; no real police branding; no real brand names on new vehicles. Third-party assets must be CC0, CC-BY or MIT, with source and license recorded in `CREDITS.md` or `dist/assets/visual-sources.json`.
- **No personal details** about the owner in code, docs, commits or pull requests beyond what is already public in the repo.
- **Never invent results.** Report only what was measured, and say how.
- **Add unit tests** (`node:test`) for new pure logic such as state machines.
- **Gameplay and UI PRs need proof in the body:** labeled Before/After screenshots at matching views on desktop (1280×800) and mobile (390×844, touch emulation), captured from the real game. Commit them under `docs/evidence/<feature>/{before,after}/` and embed them with commit-SHA raw URLs, plus a short clip under 8 MB. Check the console for new errors on both viewports.
- **Close any local dev servers and headless browsers** you start.

## How to pick something up

1. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, style and the PR checklist.
2. Comment on the issue you want so two people do not build the same thing.
3. Keep the change small enough to review, and bring the screenshots.
