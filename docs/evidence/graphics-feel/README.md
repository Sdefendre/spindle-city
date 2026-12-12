# Graphics and driving comparison

Before: `5052a906b318b1b33a036e50c9cffdd6341efce5` (main). After: `e3472333d34456cc1e87d9f1f429a0d8415cc173`. The four original desktop baselines are unchanged. The other baselines were captured from a detached copy of main's `dist` verified against Git blobs.

## Replay

Fall River, South Main Street, stock SUV spawn, stationary for image pairs. Each run starts with a clean browser context, saved Fall River clock set before navigation, and a seeded `Math.random` (seed 405). Random consumption changes between builds, so incidental pedestrians and job distances can differ. Start driving, then switch from cockpit to chase except for rain. Capture at CSS resolution on 1280×800 desktop (DPR 1) and 390×844 mobile emulation (DPR 2, touch, coarse pointer). Desktop After lighting shots use High to show headlights. Mobile uses Auto. The base has no weather or frame-time overlay.

| Filename suffix | Scene |
| --- | --- |
| `day` | Clear, 15:31, chase |
| `night` | Clear, 21:21, chase |
| `rain` | `?weather=rain`, 15:21, cockpit |
| `fog` | `?weather=fog`, 08:36, chase |
| `perf` | Clear, 15:31, `?perf` on Auto |
| `settings` | Same afternoon drive, F3 to dismiss the counter, then Esc or tap pause |

[Driving clip](after/south-main-rain.mp4): hold forward, then use N twice to move from daylight into the evening rain and on to clear night. The clip is a desktop screencast, not a timing source.

## Timing

Headless Chrome 158.0.8127.108, ANGLE Metal on M4, no recording, service workers blocked. Sequential clean contexts on Auto, same parked chase view and `?hour=15.25&weather=clear&perf`, 3 s warm-up, then at least 10 s of `requestAnimationFrame` timestamps. Mean = elapsed time divided by completed intervals. The screenshots show separate, short HUD windows. The base has no HUD, so both revisions use the same external frame probe.

| View | Revision | Intervals | Mean ms | p95 ms | FPS | Final buffer |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | Before | 385 | 26.06 | 33.4 | 38.37 | 1280×800 |
| Desktop | After | 256 | 39.19 | 133.3 | 25.52 | 832×520 |
| Touch emulation | Before | 181 | 55.61 | 133.3 | 17.98 | 370×801 |
| Touch emulation | After | 161 | 62.21 | 133.3 | 16.07 | 316×685 |

Both means regressed in this run. Auto stepped down from Balanced to Mobile during desktop sampling. This measures the adaptive player experience, not a fixed graphics budget. Frame pacing varied across runs. Neither target was demonstrated; this is not a physical phone or Safari benchmark. No page or console errors were observed in the paired runs.
