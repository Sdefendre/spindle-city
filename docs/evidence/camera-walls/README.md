# Check nearby wall batches before casting the chase-camera ray

The moving third-person camera uses a 64 m grid of the existing baked architecture bounds. A short ray checks overlapping grid cells, then performs the existing Three.js intersection on those meshes in their original order. The bounds include batch overhangs. Identical segments still reuse the previous hit, and the ordinary wall-probe API still accepts custom raycasts.

| Recorded and generated camera rays | Main raycast time | Indexed raycast time | Mesh raycast calls |
| --- | ---: | ---: | ---: |
| Boston | 307.8–313.5 ms | 258.1–258.3 ms | 1,680,632 → 17,958 |
| Fall River | 902.9–914.3 ms | 819.3–821.2 ms | 2,960,580 → 17,717 |
| New Bedford | 610.9–613.0 ms | 542.9–545.7 ms | 1,894,644 → 16,067 |

The replay used the actual mesh batches in each city. It included 643 captured camera segments, 5,400 short rays around the building batches and 1,389 queries shortened to the exact hit limit. All 7,432 results matched the original full scan. Replay timing used baseline, candidate, candidate, baseline order and excluded index construction. Boston's index took 1.4 ms to build.

| Cold Boston controls | Main | Candidate |
| --- | ---: | ---: |
| Desktop, 10 Mbps | 1.138–1.139 s | 1.137–1.145 s |
| Touch emulation, 10 Mbps | 1.048–1.055 s | 1.054–1.061 s |
| Desktop, 1.5 Mbps | 3.900–4.002 s | 3.923–3.932 s |
| Touch emulation, 1.5 Mbps | 3.833–3.842 s | 3.839–3.841 s |

The staged Pages runs used fresh profiles at 50 ms link latency. They started walking and played Avery's existing voiced greeting. Separate cold and repeat runs played a typed quick reply and loaded the packed files from Cache Storage after HTTP cache eviction.

The screenshots show the moving chase camera on rainy Park Street. The packaged High desktop comparisons drove with 45 moving cars at 60 FPS and a 16.7–16.8 ms frame p95. The touch-emulated Balanced pair used 28 moving cars and also held 60 FPS. The HDR wet-road pass, headlight probes and exposure readbacks were active.
