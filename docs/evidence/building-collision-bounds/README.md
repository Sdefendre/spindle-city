# Building collision bounds

Calculate each static building's bounds while indexing its footprint. Skip the exact polygon test when those bounds and the car's four corners rule out intersection. The check retains the polygon test's (10^{-8}) metre edge tolerance, including contacts between collinear edges. The game still uses the same building polygons, tunnel exceptions, scenery collisions and vehicle collisions.

## Collision replay

The Node 22 replay used real building footprints and street segment midpoints from all three shipped maps. It compared results for 250,990 footprint and grid-seam probes plus 30,152 street poses. Every result matched. Boston also included captured fixed street props and signal poles. Each timing is a median of four samples per revision.

| City | Main setup | Candidate setup | Main street replay | Candidate street replay |
| --- | ---: | ---: | ---: | ---: |
| Boston | 4.68 ms | 2.39 ms | 22.55 ms | 16.29 ms |
| Fall River | 5.29 ms | 1.88 ms | 15.61 ms | 11.62 ms |
| New Bedford | 3.83 ms | 1.17 ms | 10.88 ms | 7.72 ms |

The replay isolates the collision world. The full browser route also exercised the map's blocked-area and tunnel rules.

## Boston at night

The 22:00 desktop drive used Chrome with Metal, High settings, a 900 m draw distance, shadows and post-processing. All 45 traffic cars moved on each revision. Four fresh 7.5-second forward runs reached 40 mph.

| Desktop measurement | Main | Candidate |
| --- | ---: | ---: |
| Total CPU in car collision checks | 12.7–13.2 ms | 10.3–10.4 ms |
| Driving FPS | 59.2 | 59.2–59.5 |
| Driving p95 frame time | 16.8 ms | 16.7–16.8 ms |

## Startup and NPC audio

The staged Pages builds ran the project startup benchmark in ABBA order. Chrome used fresh desktop profiles and 50 ms simulated latency. At 10 Mbps, median controls time was 1.218 s on main and 1.213 s on the candidate. Median walking time was 1.554 s and 1.542 s. The audible greeting began at 2.010 s and 1.995 s. At 1.5 Mbps controls took 4.116–4.139 s on main and 4.141–4.143 s on the candidate. Walking and greeting times overlapped. These small differences fall within normal startup variability.

On the local HTTP desktop repeat, controls returned in 525–527 ms on main and 519–522 ms on the candidate. The emulated touch pair took 441 ms and 448 ms. The non-silent recorded reply to the typed coffee question began 5–17 ms after submission across the desktop and touch runs. Neither optional model was requested.

## Rendered evidence

The full 390 × 844 touch runs also had 45 moving cars and reached 40 mph. The car collision interval fell from 13.0 ms to 12.1 ms across the 7.5-second driving sample. Driving averaged 59.9 and 60.0 FPS, with 16.7 ms p95 on both. The separate High-preset roam test kept forward p95 at 16.7–16.8 ms and sampled the cockpit and exterior as well.

The paired screenshots show the same cockpit view at night, and the [recording](drive.webm) continues driving in the exterior view. Chrome on an Apple M4 Pro and touch emulation were tested. Physical phones, Safari and sustained thermal performance were outside this comparison.
