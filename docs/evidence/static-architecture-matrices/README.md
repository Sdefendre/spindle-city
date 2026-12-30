# Skip redundant matrix traversal of fixed buildings

Architecture has fixed transforms once its synchronous build finishes. A single scene branch propagates world matrices when installed and when an ancestor forces a refresh. Ordinary scene updates now skip the 1,128 static Boston meshes. A plain Three.js Object3D preserves renderer group order. Collision queries retain the original wall meshes.

## Scene matrix work

These runs used High with 45 moving traffic cars. Each cell is the median of two whole-scene matrix timing samples per build. The cockpit runs include main and rear mirror passes. The walk runs use the exterior camera.

| Boston whole-scene matrix update per pass | Main | Candidate |
| --- | ---: | ---: |
| Desktop, High cockpit | 0.253 ms | 0.195 ms |
| Emulated touch, High cockpit | 0.266 ms | 0.184 ms |
| Desktop, High walk | 0.226 ms | 0.184 ms |

In the same frozen candidate scene, alternating the original and guarded update methods reduced the median time for 600 scene updates from 47.20 to 38.35 ms on desktop and 46.85 to 38.40 ms on emulated touch. All architecture matrices and the rendered world and mirror pixels matched, with shadows enabled. A separate comparison matched the ordered mesh attributes, material properties, collision mesh counts, bounds and world matrices across all three cities.

## Frame times with full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.3 | 16.8 ms | 45 |
| Emulated touch | 60 | 60 | 16.8 ms | 45 |

Desktop and emulated touch drove, exited and re-entered the vehicle at night in rain with shadows, postprocessing, a 900 m view distance and 45 moving detailed cars. Standard and High desktop roam measured 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 254.8 → 256.4 FPS, with median run p95 of 4.50 → 4.50 ms. Baseline-only repeats ranged from 258.3 to 262.7 FPS.

## Boston startup and quick chat

The staged Pages startup harness used fresh profiles, 50 ms added latency and four runs per build for each connection and input. Cells show medians. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1063.5 → 1069.0 ms | 1373.5 → 1379.0 ms | 1891.5 → 1888.5 ms |
| 10 Mbps, emulated touch | 984.5 → 981.0 ms | 1242.0 → 1237.5 ms | 1759.5 → 1758.5 ms |
| 1.5 Mbps, desktop | 3843.5 → 3839.0 ms | 4135.0 → 4124.0 ms | 4660.0 → 4655.5 ms |
| 1.5 Mbps, emulated touch | 3761.0 → 3762.0 ms | 4006.0 → 4005.0 ms | 4541.5 → 4533.0 ms |

Candidate repeat controls were ready in 0.407–0.409 s on desktop and 0.334–0.336 s on emulated touch. Repeat visits served the map and game bundle from Cache Storage. The touch test cleared the HTTP cache before reloading. Fresh recorded coffee replies reached the audio graph 61–82 ms after submission. The test used a silent sink and left both optional downloads off.
