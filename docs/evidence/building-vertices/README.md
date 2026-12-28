# Speed up building geometry construction

Building triangles now append position, RGB and UV values directly. Repeated wall and quad writes reuse their existing vertex order and supply their texture coordinates as numbers. The writer uses a shared default UV pattern for the remaining triangles.

| Boston architecture step | Main median | Candidate median |
| --- | ---: | ---: |
| Desktop vertex generation | 126.70 ms | 88.25 ms |
| Touch-emulated vertex generation | 123.85 ms | 85.80 ms |
| Desktop complete architecture build | 156.40 ms | 117.60 ms |
| Touch-emulated complete architecture build | 153.90 ms | 116.50 ms |

Each viewport used four baseline and four candidate navigations in alternating order. The timings measured scoped work inside the game's architecture builder on the local staged site with Chrome and Metal on one Mac.

| City | Batches checked | Vertices |
| --- | ---: | ---: |
| Boston | 1,076 | 1,327,452 |
| Fall River | 1,610 | 10,213,959 |
| New Bedford | 1,003 | 4,045,467 |

Every position, color, UV and normal buffer matched byte for byte in all three cities. Batch order, bounding spheres, matrices and shadow flags also matched.

Paired staged Pages runs reached Boston controls in 1.166 s on the candidate and 1.190–1.205 s on main at 10 Mbps. At 1.5 Mbps the candidate took 4.086–4.113 s and main took 4.142–4.155 s. These timings used fresh browser profiles and 50 ms simulated latency.

Cold and cached dialogue tests walked up to Avery, played the recorded greeting and heard the typed reply without either optional model.

| Rainy Boston cockpit at 40 mph | Main | Candidate |
| --- | ---: | ---: |
| Desktop FPS | 59.1 | 59.2 |
| Touch-emulated FPS | 59.9 | 59.3 |
| Desktop p95 | 16.7 ms | 16.8 ms |
| Touch-emulated p95 | 16.7 ms | 16.7 ms |

All 45 detailed traffic vehicles moved in each 7.5-second sample. The comparisons used High rendering, shadows, mirrors, post-processing and a 900 m view distance. Repeated runs through the standard roaming benchmark and its High-render variant held a driving p95 of 16.7–16.8 ms. The paired screenshots and [driving clip](drive.webm) show the cockpit in the rain.
