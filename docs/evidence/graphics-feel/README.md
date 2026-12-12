# Graphics and driving comparison

Before: `5052a906b318b1b33a036e50c9cffdd6341efce5` (main). After screenshots and timings: `b75816750c8789151fce1d688a402553311ffc80`. [Recaptured evidence and interval data](https://github.com/Sdefendre/spindle-city/tree/bdda7176950ce1843f1e6aabfad092badeef982e/docs/evidence/graphics-feel) are pinned to `bdda7176950ce1843f1e6aabfad092badeef982e`. All 12 original Before images are unchanged. Both served `dist` directories were verified file by file against the corresponding Git blobs.

## Replay

Fall River, South Main Street, stock SUV spawn, stationary for image pairs. Each run starts with a clean browser context, saved Fall River clock set before navigation, and a seeded `Math.random` (seed 405). Random consumption changes between builds, so incidental pedestrians and job distances can differ. Start driving, then switch from cockpit to chase except for rain. Capture at CSS resolution on 1280×800 desktop (DPR 1) and 390×844 mobile emulation (DPR 2, touch, coarse pointer). Desktop day, night, rain and fog use fixed High (1280×800 drawing buffer). Desktop Auto reached Mobile with shadows off (1049×656) before the HUD and settings captures. Touch uses Auto throughout: Mobile at 316×685 for day, HUD and settings, 399×865 for night, rain and fog. The base has no weather or frame-time overlay.

| Filename suffix | Scene |
| --- | --- |
| `day` | Clear, 15:31, chase |
| `night` | Clear, 21:21, chase |
| `rain` | `?weather=rain`, 15:21, cockpit |
| `fog` | `?weather=fog`, 08:36, chase |
| `perf` | Clear, 15:31, `?perf` on Auto |
| `settings` | Same afternoon drive, F3 to dismiss the counter, then Esc or tap pause |

[Driving clip](after/south-main-rain.mp4): hold forward, then use N twice to move from daylight into the evening rain and on to clear night. The [original recording commit](https://github.com/Sdefendre/spindle-city/commit/85283f28d01c4ca4c1f7ad1d2dd8000f65778eba) predates the Auto revisions. The clip is unchanged. Neither it nor screenshot HUD values are used for timing.

## Raw frame times

**The feature had a higher raw mean in all four modes.** Fixed High and Mobile matched main at p95. Desktop Auto improved by 16.6 ms at p95, but two runs changed tiers and one included a 550.1 ms gap. These are not equal-quality runs. Touch Auto was slower in three of four pairs and averaged 17.73 ms more per interval when pooled, despite ending at a lower resolution. Its p95 rose by 0.1 ms: 49/525 feature intervals (9.33%) reached 133.4 ms versus 26/683 (3.81%) on main. The share at or above 100 ms rose from 29.7% to 45.9% on Auto touch and from 29.6% to 35.8% on fixed Mobile. The touch slowdown remains unresolved.

[All 6,501 raw intervals, drawing buffers and the probe](raf-intervals.json) are in acquisition order. Both builds used the same external `requestAnimationFrame` timestamp differences, **including all stalls**. No F3 samples, physics deltas, filtering, clipping, control subtraction or recording. Intervals are stored in milliseconds to 0.001 ms precision. Mean = sum / count. p95 = sorted interval at zero-based index `floor(0.95 × count)`. Pooled stats weight every interval equally, so faster runs count more. Run means and run p95s weight each run equally and include min–max. Differences are computed before rounding. All times below are milliseconds.

| Mode | Build | n | Pooled mean / p95 | Run means: avg (range) | Run p95s: avg (range) | ≥100 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| High | main | 870 | 46.11 / 133.3 | 46.57 (41.22–54.32) | 133.30 (133.2–133.4) | 173 |
| High | feature | 863 | 46.68 / 133.3 | 49.49 (37.72–63.12) | 125.00 (100.0–133.4) | 165 |
| Mobile | main | 662 | 60.85 / 133.4 | 61.10 (55.43–64.95) | 133.35 (133.3–133.4) | 196 |
| Mobile | feature | 628 | 64.28 / 133.4 | 66.44 (48.16–79.03) | 133.35 (133.3–133.4) | 225 |
| Auto desktop | main | 1052 | 38.21 / 133.3 | 39.79 (29.37–49.50) | 129.15 (116.7–133.3) | 140 |
| Auto desktop | feature | 947 | 42.47 / 116.7 | 44.12 (34.01–57.56) | 112.48 (83.3–133.3) | 127 |
| Auto touch | main | 683 | 58.90 / 133.3 | 60.42 (45.49–67.56) | 133.33 (133.3–133.4) | 203 |
| Auto touch | feature | 525 | 76.63 / 133.4 | 77.33 (66.33–86.32) | 133.40 (133.4–133.4) | 241 |
| Blank | control | 271 | 74.35 / 133.3 | 75.60 (65.90–85.31) | 133.35 (133.3–133.4) | 102 |

### Per-run mean / p95 (interval count)

| Mode | Build | 1 | 2 | 3 | 4 |
| --- | --- | ---: | ---: | ---: | ---: |
| High | main | 41.22 / 133.2 (243) | 45.81 / 133.3 (219) | 44.92 / 133.3 (223) | 54.32 / 133.4 (185) |
| High | feature | 37.75 / 100.0 (268) | 37.72 / 133.3 (266) | 63.12 / 133.4 (160) | 59.37 / 133.3 (169) |
| Mobile | main | 55.43 / 133.4 (181) | 59.27 / 133.3 (169) | 64.95 / 133.4 (156) | 64.74 / 133.3 (156) |
| Mobile | feature | 48.16 / 133.3 (208) | 79.03 / 133.4 (128) | 69.65 / 133.4 (145) | 68.93 / 133.3 (147) |
| Auto desktop | main | 29.37 / 116.7 (341) | 35.52 / 133.3 (282) | 44.76 / 133.3 (226) | 49.50 / 133.3 (203) |
| Auto desktop | feature | 39.04 / 116.6 (257) | 34.01 / 83.3 (295) | 57.56 / 116.7 (174) | 45.85 / 133.3 (221) |
| Auto touch | main | 45.49 / 133.3 (222) | 67.56 / 133.3 (149) | 64.01 / 133.3 (157) | 64.62 / 133.4 (155) |
| Auto touch | feature | 86.32 / 133.4 (117) | 66.33 / 133.4 (151) | 80.53 / 133.4 (125) | 76.13 / 133.4 (132) |
| Blank | control | 85.31 / 133.4 (118) | 65.90 / 133.3 (153) | n/a | n/a |

### Paired differences

Feature minus main, averaged across the four pairs (min–max). Negative is faster.

| Mode | Mean difference | p95 difference |
| --- | ---: | ---: |
| High | 2.92 (-8.09 to 18.21) | -8.30 (-33.20 to 0.10) |
| Mobile | 5.34 (-7.28 to 19.77) | 0.00 (-0.10 to 0.10) |
| Auto desktop | 4.33 (-3.65 to 12.80) | -16.68 (-50.00 to 0.00) |
| Auto touch | 16.91 (-1.23 to 40.83) | 0.08 (0.00 to 0.10) |

### Method

- Headless Chrome 158.0.8127.108, ANGLE Metal on Apple M4, one fresh context at a time, service workers blocked. Same parked South Main Street chase view, seed 405, `?hour=15.25&weather=clear&perf`, 3 s warm-up after changing view, then at least 10 s of timestamps per run. Chrome flags: `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --mute-audio --enable-gpu`. No console or page errors. Blank controls: new desktop contexts on `about:blank` before and after, 600 ms warm-up, same 10 s probe.
- Four rounds: High desktop, Mobile touch, Auto desktop, Auto touch. Main first in rounds 1 and 3 for High and Auto touch; feature first for Mobile and Auto desktop. Reverse those orders in rounds 2 and 4. No instrumented runs in this table.
- Fixed buffers: 1280×800 High and 487×1055 Mobile. Main normally rescales even on Mobile; the driver skipped only its `adapt(time)` call in that fixed case. Auto used both production scalers unchanged. The desktop buffer stayed at 1280×800, but the feature went from Balanced to Mobile in pair 1 and High to Balanced in pair 3. Both touch builds started at 487×1055; the feature finished at 316×685 in every pair, versus 370×801 once and 429×928 three times on main.
- Touch means Chrome emulation, not physical iPhone or Safari. These results do not demonstrate the 60 FPS desktop or 30+ FPS phone targets.

### Auto endpoints in the raw runs

Start is after warm-up. Main does not expose a tier label here. These are drawing buffers, not CSS viewport sizes. Intervals include tier changes; the uninstrumented probe cannot assign a cause to any individual gap.

| Mode | Build | Pair | Start | End | Longest interval (ms) |
| --- | --- | ---: | --- | --- | ---: |
| Auto desktop | feature | 1 | Balanced 1280×800 | Mobile 1280×800 | 550.1 |
| Auto desktop | main | 1 | 1280×800 | 1280×800 | 150.0 |
| Auto desktop | main | 2 | 1280×800 | 1280×800 | 216.6 |
| Auto desktop | feature | 2 | High 1280×800 | High 1280×800 | 216.7 |
| Auto desktop | feature | 3 | High 1280×800 | Balanced 1280×800 | 166.6 |
| Auto desktop | main | 3 | 1280×800 | 1280×800 | 149.9 |
| Auto desktop | main | 4 | 1280×800 | 1280×800 | 150.0 |
| Auto desktop | feature | 4 | High 1280×800 | High 1280×800 | 150.0 |
| Auto touch | main | 1 | 487×1055 | 370×801 | 149.9 |
| Auto touch | feature | 1 | Mobile 487×1055 | Mobile 316×685 | 133.4 |
| Auto touch | feature | 2 | Mobile 487×1055 | Mobile 316×685 | 299.9 |
| Auto touch | main | 2 | 487×1055 | 429×928 | 149.9 |
| Auto touch | main | 3 | 487×1055 | 429×928 | 133.4 |
| Auto touch | feature | 3 | Mobile 487×1055 | Mobile 316×685 | 150.0 |
| Auto touch | feature | 4 | Mobile 487×1055 | Mobile 316×685 | 150.0 |
| Auto touch | main | 4 | 487×1055 | 429×928 | 150.0 |

### Auto and stall diagnostics

The HUD and the adaptive decision use different windows. A single gap above 250 ms and at most 1000 ms stays in the HUD but does not add or clear pressure. Repeated gaps count. Late intervals must occupy at least 75% of measured time; pressure credit is bounded between half and all of that time. A steady 30 Hz cadence never earns recovery. It is protected until a focused pause or map shows faster delivery. Background frames do not calibrate refresh. In a fresh replay of each test pattern, the first drop came at frame 22 for continuous 300 ms frames, frame 69 for 45 ms frames with a 300 ms hitch every 45th frame, and frame 63 for seven 15 FPS frames per 16.7 ms frame. A 200 ms compile plus fifteen 20 ms frames per window produced no drops.

A fresh meter replayed against the two raw blank controls requested one and two drops respectively. These are simulated decisions, not observed changes in a blank tab. A long scheduling delay can look like sustained game load. Auto timings above use the actual game, including warm-up state and the cost of tier switches.

A separate browser check verified the active/idle flags while driving, paused, viewing the map, resuming and unfocused. All 122 solar updates in that check reused one output object.

#### Instrumented replays, separate from the raw runs

One 14.5 s replay per row with frame callback timing (entry through return from rendering), `EXT_disjoint_timer_query_webgl2` around rendering, program-link counts, long tasks and nonblocking GL fences. CPU and GPU columns are milliseconds. An early fence means a fence after the draw was already signaled at least 25 ms before the next callback in a gap of at least 100 ms. This bounds submitted GL work, not compositing or browser scheduling.

| Mode | Build | Frames / valid GPU queries | Callback / GPU p95 | Longest callback | Early fences / long gaps | Long tasks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Auto desktop | feature | 413 / 413 | 8.70 / 20.81 | 193.4 | 19 / 40 | 1 |
| Auto touch | feature | 222 / 222 | 9.50 / 7.66 | 18.8 | 44 / 69 | 0 |
| Auto touch | main | 257 / 257 | 14.50 / 13.41 | 101.5 | 26 / 59 | 1 |
| Mobile | feature | 168 / 168 | 10.70 / 4.72 | 22.9 | 37 / 88 | 0 |
| Mobile | main | 263 / 263 | 16.10 / 8.39 | 83.3 | 46 / 69 | 1 |
| High | feature | 469 / 469 | 7.40 / 21.09 | 19.3 | 17 / 29 | 0 |

- Desktop Auto changed from High to Balanced. The transition frame took 193.4 ms through rendering, linked 26 programs and used 11.97 ms of measured GPU time. Two more links followed on the next frame (69 → 97 total link calls). The cost of switching tiers is real. That replay was not the raw 550.1 ms gap in pair 1.
- Touch Auto reduced resolution twice without changing the Mobile tier. Those two callbacks took 11.7 and 6.5 ms, with zero program links in either. The feature had no long tasks in this replay, and 44 of 69 long gaps had early fences. Neither this nor the blank controls explains away the measured touch regression. No browser or GL errors were recorded.

[Earlier comparison at `c0328014`](https://github.com/Sdefendre/spindle-city/blob/1633df9da962214465e5e35b37567004dc595fdc/docs/evidence/graphics-feel/README.md#raw-frame-times) summarizes the earlier texture-upload and GPU diagnostics. Those runs are not pooled with this build.
