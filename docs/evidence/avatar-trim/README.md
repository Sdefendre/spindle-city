# Share avatar torso, necklace and contact-shadow geometry

Procedural avatars share two torso geometries by detail tier, one necklace and one contact-shadow shape. Materials, transforms and animation still belong to each actor. The detailed rigs replace the procedural characters when the downloads complete.

| Boston measurement | Main | Shared geometry |
| --- | ---: | ---: |
| Desktop, build 25 avatars | 6.50 ms | 5.10 ms |
| Desktop, first-world-draw uploads from these shapes | 128,768 bytes | 32,736 bytes |
| Emulated touch, build 25 avatars | 7.15 ms | 5.20 ms |
| Emulated touch, first-world-draw uploads from these shapes | 108,096 bytes | 32,736 bytes |
| Geometry instances for 75 torso, necklace and contact-shadow meshes | 75 | 4 |
| Unique index and attribute arrays for those meshes | 521,536 bytes | 32,736 bytes |

Build times are medians of four fresh browser contexts per build per viewport, alternating and reversing the order. Separate WebGL instrumentation counted first-draw uploads for the changed shapes. The Node comparison checked parameters, indices, attributes, groups, bounds and eight poses for all 25 actors. It matched 1,483 mesh entries. A fixed WebGL scene matched all pixels and world matrices at eight points over 72 animated steps. The three map files were byte-identical. The staged gzip game bundle grew by 51 bytes.

## Startup and NPC speech

Both builds used staged Pages packages. The throttled runs used 50 ms added latency and baseline, candidate, candidate, baseline order. Touch used emulation on the same Mac.

| Simulated link and input | Main controls | Candidate controls | Candidate walking | Candidate first speech |
| --- | ---: | ---: | ---: | ---: |
| 10 Mbps, desktop | 1.079–1.106 s | 1.077–1.082 s | 1.404–1.413 s | 2.009–2.024 s |
| 10 Mbps, emulated touch | 1.000–1.003 s | 0.998–1.005 s | 1.263–1.270 s | 1.881–1.882 s |
| 1.5 Mbps, desktop | 3.876–3.880 s | 3.883–3.885 s | 4.192–4.200 s | 4.805–4.806 s |
| 1.5 Mbps, emulated touch | 3.789–3.792 s | 3.803–3.804 s | 4.059–4.062 s | 4.685–4.687 s |

A second 1.5 Mbps run reversed the build order. Median readiness was 3879.5 → 3889.0 ms on desktop and 3804.0 → 3797.5 ms on touch. Startup changes at this link speed were small, with a 13 ms touch slowdown in the first run and a faster touch median in the repeat.

On cached desktop repeats the candidate was ready in 0.427–0.428 s, with a first non-silent greeting at 1.497–1.771 s. Speech for the typed reply started 162–168 ms after the question on fresh desktop runs. Both optional model downloads stayed off. The tests sampled decoded speech from Web Audio with a silent sink.

The packaged fallback check held the player and pedestrian rigs while the player walked up to Avery and got a voiced answer. In the candidate run, the keyboard moved 1.600 m and the virtual joystick moved 1.574 m. Releasing the rig downloads installed 8 detailed rigs on desktop and 5 with emulated touch. The rainy scene showed the umbrellas and at least 44 moving cars. The [Boston walk clip](walk.webm) shows the transition on desktop.

## Traffic and full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.3 | 16.8 ms | 45 |
| Emulated touch | 59.9 | 59.3 | 16.8 ms | 45 |

The High cockpit test used 900 m view distance, shadows, postprocessing and 45 detailed moving cars. Both input tests exercised exiting and re-entering the truck. Standard and High desktop roam tests measured 16.7–16.8 ms forward-driving p95 and zero page or asset errors. Across eight uncapped High chase runs per build, mean FPS was 254.7 → 253.0 and median-of-run p95 was 4.45 → 4.50 ms. Baseline-only repeats spanned 252.7–255.8 FPS. Each build also had one lower uncapped sample and recovered on the next run.
