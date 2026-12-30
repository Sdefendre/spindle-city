# Compress four-corner building footprints

The release publisher predicts the fourth point of a four-corner building footprint by reversing the first edge. It saves the signed errors in a separate stream. The decoder restores every coordinate on the original grid, including irregular shapes and previously omitted closing points. The gameplay bundle and raw maps are byte-identical.

## Transfer size and decoded data

| Map | Main gzip | Candidate gzip | Reduction | Median JS evaluation, main → candidate |
| --- | ---: | ---: | ---: | ---: |
| Boston | 237,253 B | 234,115 B | 1.32% | 7.50 → 7.35 ms |
| Fall River | 282,884 B | 272,960 B | 3.51% | 8.10 → 8.60 ms |
| New Bedford | 200,721 B | 193,890 B | 3.40% | 7.05 → 6.90 ms |

Map sizes use the Pages publisher's gzip implementation. The browser samples used two fresh contexts per build and city. All decoded maps matched their raw source byte for byte after JSON serialization. Blocking the compact script also exercised the real raw-map fallback and walking in all three cities.

A predictor using the existing coordinate stream saved 2,685 bytes in Boston, 6,751 in Fall River and 4,788 in New Bedford. The separate residual stream saved additional bytes. Splitting the original streams by layer or axis increased transfer size.

## Boston startup and quick chat

The staged Pages harness used fresh profiles, 50 ms added latency and four runs per build at each connection speed and input. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1064.0 → 1061.0 ms | 1372.0 → 1368.0 ms | 1873.0 → 1880.5 ms |
| 10 Mbps, emulated touch | 978.5 → 972.0 ms | 1224.5 → 1221.5 ms | 1738.5 → 1736.5 ms |
| 1.5 Mbps, desktop | 3832.5 → 3816.5 ms | 4117.0 → 4098.5 ms | 4638.0 → 4623.5 ms |
| 1.5 Mbps, emulated touch | 3755.0 → 3736.5 ms | 3993.0 → 3974.5 ms | 4521.0 → 4498.5 ms |

Two 1.5 Mbps desktop runs per build also measured median controls-ready in Fall River 4528 → 4482 ms, New Bedford 3724 → 3690 ms. Candidate repeat controls were ready in 0.402–0.409 s on desktop and 0.333–0.347 s on emulated touch. Repeat visits used Cache Storage for the map and bundle. The touch test cleared the HTTP cache before reloading. Recorded replies reached the audio graph 51–68 ms after typed submission with both optional model downloads off and a silent audio sink.

## Frame times with full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving cars |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.3 | 59.3 | 16.7 ms | 45 |
| Emulated touch | 59.2 | 60.0 | 16.7 ms | 45 |

Both inputs drove, exited and re-entered the vehicle with shadows, postprocessing, a 900 m view distance and 45 detailed traffic cars. Eight Standard and High roam runs recorded 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Four uncapped High chase runs per build averaged 266.9 → 269.6 FPS, with median run p95 of 4.40 → 4.30 ms. Four baseline-only repeats ranged from 264.8 to 268.2 FPS. Touch used Chrome emulation.
