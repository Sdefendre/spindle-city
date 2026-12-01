## Summary

<!-- One or two sentences: what does this PR change, and why? -->

## What changed

<!-- Bullet list of the actual changes. Link files with path:line where useful. -->

-

## How I tested

<!-- Exact commands and manual steps. Say what you tried on desktop and on a phone. -->

```sh
node --test tests/*.mjs
```

## Proof

Screenshots are required for gameplay and UI changes. Capture Before (current `main`) and After at the
same view, from the real game, and commit them under `docs/evidence/<feature>/{before,after}/`. Embed
them with commit-SHA raw URLs so they survive future edits:

`https://github.com/Sdefendre/spindle-city/blob/<sha>/docs/evidence/<feature>/after/desktop.png?raw=true`

| View | Before | After |
| --- | --- | --- |
| Desktop 1280×800 | <!-- image --> | <!-- image --> |
| Mobile 390×844, touch | <!-- image --> | <!-- image --> |

Gameplay clip (mp4/webm, under 8 MB):

<!-- link -->

- [ ] The After screenshots clearly show the feature.
- [ ] Browser console has no new errors on either viewport.
- [ ] Mobile was actually tested (not just resized), with touch input.
- [ ] A short clip is linked for anything animated.

Docs-only PR: check this instead and skip the table above.

- [ ] No game code changed.

## Checklist

- [ ] `node --test tests/*.mjs` passes, and new pure logic has tests.
- [ ] `VERSION` in `dist/sw.js` is bumped if a shipped file changed.
- [ ] New costs scale with the quality preset; the mobile preset still works.
- [ ] Any new asset has its source, author and license recorded in `CREDITS.md` or `dist/assets/visual-sources.json`.
- [ ] No third-party trademarks, brand names or copied assets.
- [ ] No personal details beyond what is already public.
- [ ] I closed any dev servers or headless browsers I started.

## Not verified / known gaps

<!-- Be honest. What did you not test, and what could still break? -->
