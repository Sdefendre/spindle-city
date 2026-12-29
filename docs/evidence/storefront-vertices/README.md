# Write OpenCities storefront vertices directly

Boston writes each storefront pane through the existing scalar triangle writer and reuses the glass batch for the edge. This removes the temporary UV arrays and repeated batch lookups from 91,318 panes.

The OpenCities mesh-writing phase took 100.20 → 93.65 ms on desktop and 97.05 → 91.35 ms with touch emulation. These are medians of four fresh browser contexts per build at each viewport, with alternating and reversed ordering. The complete architecture build took 123.45 → 116.75 ms on desktop and 118.60 → 113.45 ms on touch. All 3,689 architecture batches and 15,586,878 vertices across Boston, Fall River and New Bedford matched in order and in position, UV, color, normal and sphere data. The three staged map files were byte-identical. The gzip game bundle gained 25 bytes.

## Boston startup and NPC speech

Both builds used staged GitHub Pages packages with fresh browser profiles, 50 ms added latency and baseline, candidate, candidate, baseline ordering. Touch ran on the same Mac with an emulated viewport and touch input.

| Simulated link and input | Main controls | Candidate controls | Candidate walking | Candidate first speech |
| --- | ---: | ---: | ---: | ---: |
| 10 Mbps, desktop | 1.115–1.120 s | 1.092–1.094 s | 1.396–1.409 s | 2.006–2.022 s |
| 10 Mbps, emulated touch | 1.012–1.027 s | 1.002–1.010 s | 1.252–1.264 s | 1.867–1.875 s |
| 1.5 Mbps, desktop | 3.899–3.901 s | 3.894–3.898 s | 4.204–4.207 s | 4.821–4.825 s |
| 1.5 Mbps, emulated touch | 3.803–3.805 s | 3.796 s | 4.025–4.026 s | 4.655 s |

On repeated desktop visits, the candidate map and bundle came from cache. Controls were ready in 0.413–0.414 s and the NPC's first non-silent greeting arrived in 1.685–1.749 s. The audible answer came 162–165 ms after the typed question on the fresh desktop runs. Both optional model downloads stayed off. The dialogue tests measured decoded voice in the browser audio graph with a silent sink.

## Traffic and full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.3 | 59.2 | 16.8 ms | 45 |
| Emulated touch | 59.9 | 59.9 | 16.8 ms | 45 |

The High cockpit test used 900 m view distance, shadows and postprocessing. It also exercised exiting and re-entering the truck. Standard and High desktop roam tests reported 16.7–16.8 ms forward-driving p95 with zero page or asset errors. The uncapped High chase across six runs per build averaged 255.4 → 257.4 FPS with median-of-run p95 at 4.45 → 4.40 ms. Baseline-only repeats ranged from 252.5 to 262.2 FPS. The moving chase kept 45 detailed traffic cars.

The street views show the real storefront atlas after it loaded. The cockpit views and [drive clip](drive.webm) show the High rainy scene.
