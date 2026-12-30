# Skip matrix updates for hidden procedural walkers

The city already hides out-of-range procedural walkers. Unforced scene updates now skip those walkers' branches. Forced refreshes and explicit world-space queries still work, and the first visible frame updates the whole branch. The Boston sample had 16 hidden walker roots with 1,122 descendants.

## Matrix work and frame times

On the same paused browser scene, alternating the native and candidate methods reduced the median time for 600 scene matrix updates from 74.2 to 45.4 ms on desktop and from 72.1 to 43.3 ms with emulated touch. Visible world and hand matrices matched. An offscreen world render with shadows matched pixel for pixel on both viewports.

These active runs report the median whole-scene matrix-update time per pass from two samples per build. High ran with 45 moving vehicles. Mobile ran with 16.

| Boston scene matrix update | Main | Candidate |
| --- | ---: | ---: |
| Desktop, High walk | 0.347 ms | 0.219 ms |
| Emulated touch, Mobile walk | 0.324 ms | 0.215 ms |
| Desktop, High cockpit drive | 0.382 ms | 0.260 ms |

Six uncapped High chase runs per build averaged 250.0 → 256.9 FPS. The median run p95 was 4.55 → 4.50 ms. Baseline-only repeats ranged from 250.9 to 255.2 FPS. Standard and High desktop roam tests measured forward-drive p95 of 16.7–16.8 ms with zero page or asset errors.

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.1 | 59.1 | 16.7 ms | 45 |
| Emulated touch | 59.9 | 59.9 | 16.7 ms | 45 |

The rainy night cockpit tests used High with shadows, postprocessing, a 900 m view distance and moving traffic. Both inputs drove, exited and re-entered the truck.

## Boston startup, characters and speech

Fresh-profile runs used the staged Pages build, 50 ms added latency, and two runs per build, link and input. Cells show the main and candidate medians. The first greeting combines audio source start with its decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1091.0 → 1092.5 ms | 1409.5 → 1406.5 ms | 1916.5 → 1926.0 ms |
| 10 Mbps, emulated touch | 1005.5 → 1002.5 ms | 1261.5 → 1264.5 ms | 1771.0 → 1782.5 ms |
| 1.5 Mbps, desktop | 3855.5 → 3859.0 ms | 4159.5 → 4162.5 ms | 4675.5 → 4676.0 ms |
| 1.5 Mbps, emulated touch | 3769.0 → 3763.0 ms | 4006.5 → 4000.0 ms | 4534.0 → 4532.0 ms |

After clearing the HTTP cache, repeat visits loaded the Boston map and game bundle from Cache Storage. Candidate controls were ready in 0.440 s on desktop and 0.352 s on emulated touch. Fresh candidate typed replies became audible 164–165 ms after submission. The speech check sampled the Web Audio graph with a silent sink. Both optional model downloads stayed off.

With detailed character assets held, both builds presented the same 24 procedural walkers, player and visible geometry families. Walking and voiced conversation worked through the delay. A High to Mobile to High switch restored the original visibility count. Releasing the requests upgraded the cast and preserved the umbrellas. [Packaged Boston walkthrough](walk.webm)
