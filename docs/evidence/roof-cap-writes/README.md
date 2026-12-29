# Write roof triangle attributes directly

Roof caps use the existing triangulator and append each face's positions, colors and UVs directly. This removes the per-face position and UV arrays from both OpenCities and legacy architecture.

| Boston architecture CPU, median | Main | Candidate |
| --- | ---: | ---: |
| Full architecture build, desktop | 96.10 ms | 93.40 ms |
| Full architecture build, emulated touch | 99.40 ms | 97.25 ms |
| OpenCities mesh writes, desktop | 77.40 ms | 74.60 ms |
| OpenCities mesh writes, emulated touch | 80.35 ms | 78.15 ms |

The Chromium probe used six fresh contexts per build and viewport, alternating and reversing the order. Across Boston, Fall River and New Bedford, all 3,689 ordered architecture batches and 15,586,878 vertices had byte-identical positions, normals, colors and UVs. Bounds and material order matched. The Node fixture also matched transforms and unbatched architecture. The three map bundles were byte-identical and the staged game bundle grew by 63 gzip bytes.

A separate convex-quad triangulation shortcut moved desktop build time from 95.20 to 96.50 ms with mixed touch results. The direct writes use the same triangulator as main and were faster on both viewports.

## Pages startup and speech

Fresh staged browser profiles used 50 ms added latency and baseline, candidate, candidate, baseline order. Touch ran in Chromium emulation on the same Mac as desktop.

| Simulated link and input | Main controls | Candidate controls | Candidate walking | Candidate first speech |
| --- | ---: | ---: | ---: | ---: |
| 10 Mbps, desktop | 1.087–1.096 s | 1.085–1.092 s | 1.385–1.396 s | 2.011–2.014 s |
| 10 Mbps, emulated touch | 1.002–1.013 s | 1.000–1.010 s | 1.246–1.264 s | 1.858–1.874 s |
| 1.5 Mbps, desktop | 3.883–3.894 s | 3.869–3.888 s | 4.179–4.186 s | 4.785–4.806 s |
| 1.5 Mbps, emulated touch | 3.799–3.803 s | 3.797–3.805 s | 4.034–4.040 s | 4.656–4.665 s |

On cached desktop repeats, the candidate was ready in 0.434–0.435 s and the first non-silent greeting arrived at 1.518–1.767 s. On fresh desktop runs the typed answer began speaking 161–164 ms after submission. Both optional model downloads stayed off. The test sampled the browser audio graph with a silent sink.

## Roof views and traffic

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.3 | 16.8 ms | 45 |
| Emulated touch | 60 | 59.3 | 16.7 ms | 45 |

The rooftop screenshots use the packaged Boston game's Photo mode at about 54 m with High rendering and loaded scenery. The preview followed a normal start with 45 detailed traffic cars and returned to the game after the photograph. The [Boston driving clip](drive.webm) shows the rainy High cockpit and chase views.

Standard and High desktop roam tests measured 16.7–16.8 ms forward-driving p95 with zero page or asset errors. Eight uncapped High chase runs per build averaged 253.2 → 251.0 FPS with median-of-run p95 at 4.50 → 4.55 ms. Baseline-only repeats ranged from 251.7 to 255.9 FPS. The High cockpit test used 900 m view distance, shadows, postprocessing and 45 detailed cars.
