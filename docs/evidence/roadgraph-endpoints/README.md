# Reuse road endpoints while building the street graph

Each mapped driveable street resolves its first point once. Each segment then carries its resolved endpoint into the next segment and looks up the new endpoint once. Boston resolves 13,406 points per graph build, down from 23,282.

| Boston startup graph build | Main | Candidate |
| --- | ---: | ---: |
| Desktop | 3.55 ms | 2.80 ms |
| Emulated touch | 3.35 ms | 2.90 ms |

These are medians of four fresh Chromium contexts per stage at each viewport, in alternating and reversed order. Instrumentation measured the first graph build as the game reached controls-ready. Three-city Node fixtures matched 27,360 ordered nodes, all 45,407 directed edges, 2,615 junctions, crossing maps and 45 seeded traffic starts per city. The edge comparisons included exact costs, original road references, rounded point collisions, repeated segments and one-way direction. Map files were byte-identical. The staged gzip game bundle gained eight bytes.

## Paired Pages startup and speech

Both stages used Pages packaging and fresh profiles with 50 ms added latency. Each viewport used baseline, candidate, candidate, baseline order.

| Simulated link and input | Main controls | Candidate controls | Candidate walking | Candidate first speech |
| --- | ---: | ---: | ---: | ---: |
| 10 Mbps, desktop | 1.098–1.105 s | 1.104–1.108 s | 1.419–1.424 s | 2.023–2.040 s |
| 10 Mbps, emulated touch | 1.024–1.026 s | 1.013–1.027 s | 1.262–1.279 s | 1.870–1.883 s |
| 1.5 Mbps, desktop | 3.914–3.915 s | 3.907–3.911 s | 4.222–4.240 s | 4.834–4.843 s |
| 1.5 Mbps, emulated touch | 3.798–3.808 s | 3.786–3.802 s | 4.011–4.035 s | 4.643–4.656 s |

The candidate was ready in 0.432–0.435 s on cached desktop repeats. Its first non-silent greeting arrived at 1.736–1.783 s. The fresh desktop typed replies began speaking in 159–162 ms. The test measured the browser audio graph with a silent sink. Both optional model downloads stayed off.

## Moving traffic and route behavior

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.5 | 59.1 | 16.8 ms | 45 |
| Emulated touch | 59.9 | 59.9 | 16.7 ms | 45 |

Standard and High desktop roam tests measured 16.7–16.8 ms forward-driving p95 with zero page or asset errors. The six uncapped High chase runs per stage averaged 251.7 → 253.6 FPS with median-of-run p95 at 4.50 → 4.50 ms. Baseline-only repeats ranged from 242.3 to 256.3 FPS. The High cockpit test used 45 detailed moving cars, 900 m view distance, shadows and postprocessing.

All 27 Boston route cases matched during movement in the raw browser route exercise, including all seven landmarks. The packaged route previews matched on desktop and emulated touch. Both ran Auto drive to Faneuil Hall, showed the navigation cue, and cancelled when the driver braked. The packages had 45 and 45 nearby cars observed moving during those desktop and touch drives. [Boston navigation clip](route.webm)
