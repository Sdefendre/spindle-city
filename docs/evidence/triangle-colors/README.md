# Write architecture colors once per triangle during startup

Each flat-colored building triangle keeps a single color reference until its three RGB vertices are written alongside normals. Boston uses 442,484 intermediate color entries, down from 3,982,356. The final Float32 vertex attributes keep the same layout and bytes.

## Architecture timing and parity

Four fresh Chrome contexts per build and input alternated main and candidate in both orders. Cells show medians. Timing marks covered the local raw architecture module. The startup and roam tests below used unmodified staged Pages builds.

| Boston startup CPU | OpenCities mesh writing | Final attribute buffers | Entire architecture build |
| --- | ---: | ---: | ---: |
| Desktop | 73.60 → 64.55 ms | 17.05 → 17.45 ms | 92.05 → 83.70 ms |
| Emulated touch | 74.15 → 65.20 ms | 16.70 → 17.80 ms | 92.45 → 85.00 ms |

Browser checks compared every ordered position, RGB, UV and normal attribute by byte hash and checked bounding sphere values in Boston, Fall River and New Bedford. All 3,689 batches and 15,586,878 vertices matched. A separate Node fingerprint also matched material order, scene transforms, shadow flags, and unbatched meshes across the three cities.

## Boston startup and speech

The Pages startup harness used fresh profiles, 50 ms added latency, and four runs per build for each connection and input. Cells show medians. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1079.0 → 1071.5 ms | 1385.0 → 1382.0 ms | 1904.0 → 1895.0 ms |
| 10 Mbps, emulated touch | 992.0 → 980.0 ms | 1263.0 → 1241.5 ms | 1778.0 → 1751.0 ms |
| 1.5 Mbps, desktop | 3859.0 → 3839.5 ms | 4169.5 → 4141.0 ms | 4682.0 → 4670.5 ms |
| 1.5 Mbps, emulated touch | 3769.5 → 3753.0 ms | 4015.0 → 3994.5 ms | 4547.0 → 4528.5 ms |

Candidate repeat controls were ready in 0.408–0.426 s on desktop and 0.333–0.336 s with emulated touch. Both served the map and game bundle from Cache Storage. The touch test cleared the HTTP cache before reloading. Fresh candidate typed replies reached the audio graph after 164–167 ms. The tests sampled a silent sink and left both optional models off.

## Full rendering and traffic

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.3 | 16.8 ms | 45 |
| Emulated touch | 60 | 60 | 16.7 ms | 45 |

The rainy night cockpit used High with shadows, postprocessing and a 900 m view distance. Both inputs drove through moving traffic, exited the truck and re-entered it. Standard and High desktop roam measured 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 254.0 → 255.9 FPS, with median run p95 of 4.60 → 4.50 ms. Baseline-only repeats ranged from 247.6 to 261.1 FPS.

The before and after captures use the staged game’s daytime Boston photo mode, after checking moving traffic and High rendering from the cockpit. The scene tests matched the exact HTML, game bundle and map bytes.
