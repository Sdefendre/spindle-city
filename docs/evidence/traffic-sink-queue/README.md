# Walk backward from one-way traffic sinks

Ambient traffic has to avoid one-way streets that lead only to a dead end. Startup now propagates dead ends through incoming traffic edges. The shared player route graph remains intact.

## Traffic startup

Four fresh Chrome contexts per build alternated original and candidate in both orders. Boston traffic pruning and the final edge filter took a median of 8.05 → 0.70 ms. The full traffic graph call took 15.65 → 8.00 ms. The timer was injected in local raw modules. End-to-end startup below used unmodified Pages builds.

A separate Node check initialized the checked-in maps four times per build in fresh processes. Every directed edge, traffic edge in spawn order, dead-end flag, junction, reservation group and crossing matched across builds.

| City and checked graph | Directed edges | Pruned traffic edges | Main Node prune | Candidate Node prune |
| --- | ---: | ---: | ---: | ---: |
| Boston | 13,996 | 282 | 11.82 ms | 0.87 ms |
| Fall River | 17,861 | 4 | 2.15 ms | 0.77 ms |
| New Bedford | 13,550 | 63 | 6.11 ms | 0.59 ms |

## Boston startup and speech

The unchanged Pages startup harness used fresh profiles, 50 ms added latency, and four runs per build for each connection and input. Cells show medians. The first greeting combines source start with its decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1087.5 → 1081.0 ms | 1394.5 → 1402.5 ms | 1911.0 → 1908.5 ms |
| 10 Mbps, emulated touch | 995.0 → 994.5 ms | 1254.5 → 1267.0 ms | 1770.5 → 1775.0 ms |
| 1.5 Mbps, desktop | 3859.0 → 3861.5 ms | 4180.0 → 4174.0 ms | 4683.5 → 4689.5 ms |
| 1.5 Mbps, emulated touch | 3780.0 → 3760.0 ms | 4023.5 → 4010.5 ms | 4555.0 → 4542.5 ms |

Candidate repeat controls were ready in 0.421–0.425 s on desktop and 0.346–0.351 s with emulated touch. Both served the map and game bundle from Cache Storage on repeat. The touch run cleared the HTTP cache before reloading. Fresh candidate typed replies reached the audio graph after 161–167 ms. The test used a silent audio sink and left both optional model downloads off.

## Night driving and frame times

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.9 | 59.2 | 16.7 ms | 45 |
| Emulated touch | 60 | 59.3 | 16.8 ms | 45 |

The cockpit tests used High at night in rain with shadows, postprocessing and a 900 m view distance. Both inputs drove through moving traffic, exited the truck and re-entered it. Standard and High desktop roam measured 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 255.2 → 255.6 FPS, with median run p95 of 4.55 → 4.45 ms. Baseline-only repeats ranged from 255.2 to 262.9 FPS.
