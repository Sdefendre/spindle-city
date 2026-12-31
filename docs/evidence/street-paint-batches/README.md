# Reuse crosswalk paint batches

Each street junction looks up its paint tile when it adds the first stripe or stop bar, then fills that same batch. The order of materials, tiles and instances matches main.

## Street-detail build

Twelve paired Chromium passes per input measured the entire street-detail builder against main `bbb4ce8`.

| Input | Main | Candidate |
| --- | ---: | ---: |
| Desktop | 75.30 ms | 67.00 ms |
| Emulated touch | 76.50 ms | 66.85 ms |

The ordered checks covered geometry, material parameters, instance matrices, and collision records. Boston matched across 42,866 paint instances, Fall River across 40,740 and New Bedford across 34,017.

## Packed Boston startup

Each comparison used four cold visits in alternating order with 50 ms added latency. The desktop run used the project startup harness. The emulated touch run tapped Start on foot and moved with the game joystick.

| Input and simulated link | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| Desktop, 1.5 Mbps | 3981.5 → 3886.5 ms | 4418.5 → 4245.5 ms | 4929.5 → 4758 ms |
| Desktop, 10 Mbps | 1160 → 1127.5 ms | 1636.5 → 1593.5 ms | 2113.5 → 2080.5 ms |
| Emulated touch, 1.5 Mbps | 3822.5 → 3781 ms | 4189.5 → 4133 ms | 4881.5 → 4813.5 ms |
| Emulated touch, 10 Mbps | 1020.5 → 1015.5 ms | 1372 → 1398 ms | 2030.5 → 2070 ms |

## Boston quick chat

The game played Avery’s prerecorded approach, chat opening and typed food reply through the Web Audio graph. The next visit used the service worker after clearing Chromium’s HTTP cache. Both optional model downloads stayed off.

| Input | Build | Visit | Controls ready | Walking | First audible greeting | Typed reply after submit |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Desktop | Main | Fresh | 548 ms | 1349 ms | 1884 ms | 78 ms |
| Desktop | Main | Repeat | 482 ms | 1238 ms | 1770 ms | 65 ms |
| Desktop | Candidate | Fresh | 536 ms | 1308 ms | 1849 ms | 64 ms |
| Desktop | Candidate | Repeat | 473 ms | 1080 ms | 1540 ms | 85 ms |
| Emulated touch | Main | Fresh | 493 ms | 1326 ms | 1962 ms | 65 ms |
| Emulated touch | Main | Repeat | 436 ms | 1240 ms | 1859 ms | 65 ms |
| Emulated touch | Candidate | Fresh | 508 ms | 1239 ms | 1916 ms | 66 ms |
| Emulated touch | Candidate | Repeat | 418 ms | 1251 ms | 1876 ms | 81 ms |

## Driving in the full renderer

Four standard and four High roam runs followed the five-second warm-up. The High runs use the same harness with a quality override, shadows and postprocessing on, and a 900 m view distance.

- Standard forward-drive p95 in main, candidate, candidate, main order was 16.8, 16.8, 16.8, 16.8 ms.
- High forward-drive p95 in main, candidate, candidate, main order was 16.79, 16.8, 16.78, 16.7 ms.

| High, rainy night | Build | Drive FPS | Forward p95 | Moving traffic |
| --- | --- | ---: | ---: | ---: |
| Desktop | Main | 59.3 | 16.8 ms | 45 |
| Desktop | Candidate | 59.2 | 16.8 ms | 45 |
| Emulated touch | Main | 60 | 16.7 ms | 45 |
| Emulated touch | Candidate | 60 | 16.7 ms | 45 |

The night checks drove, exited and re-entered the vehicle. A separate actual packed-game capture walked to the State House tour and turned toward the Beacon Street crosswalk. The in-game WebGL camera drew the existing stripes in the viewport.

[Boston crosswalk gameplay](crosswalk.mp4)

A prior rotation-matrix experiment had no reliable whole-builder gain. The resumed run completed the paired startup checks after the previous run had stalled under host load.


Use the [scene comparison](street-detail-bench.cjs) with Playwright and `BROWSER_PATH` to reproduce the ordered checks. Serve the staged main and candidate builds on ports 8813 and 8814 with a blank `street-fixture.html` on both.

One browser launch stalled during the first roam block. The renewal began from the first sample and completed all four runs.
